/**
 * OTP コア基盤(docs/specification.md §7 正本)。
 *
 * 削除フロー(§8)と Contact メアド検証(§9)は同一 `pending_management_actions`
 * を `purpose` で分岐共有する。本ファイルが OTP の発行 `issueOTP` / 検証 `verifyOTP`
 * を集約し、各 Server Action(B5/B8/B9)は認可確認 + 呼出 + 後処理に専念する。
 *
 * 契約:
 * - `pending_management_actions` への直接 SQL は **本ファイルのみ**(他ファイルに当該
 *   表名が出現しない)。
 * - これは `'use server'` の Server Action ではなく内部 core。先頭で `import "server-only"`
 *   し、Service Role(`createAdminClient`)のクライアントバンドル混入を遮断する。
 *
 * セキュリティ(SEC-2 / §12):
 * - OTP 平文コード・token・メールアドレスを `console.*` / 例外 message に出さない。
 * - OTP は sha256 ハッシュで保管。比較は `crypto.timingSafeEqual`。
 * - テーブルは完全閉鎖(authenticated / anon に GRANT/policy なし)。Service Role でのみ
 *   到達するが、内部で必ず引数 `userId` と `auth.getUser()` を照合(本人の OTP のみ扱う)。
 *
 * 設計:DB / Resend / 乱数に触れない純粋判定を分離 export し(Vitest で検証)、
 * 副作用本体は「純粋判定 + I/O の薄いオーケストレーション」に保つ。
 */

import "server-only";

import { createHash, randomInt, timingSafeEqual } from "node:crypto";

import { Resend } from "resend";

import { MAIL_SUBJECT_PREFIX } from "@/lib/contact/mail-subject";
import { env } from "@/lib/env";
import { recordOpsEvent } from "@/lib/ops/events";
import { isUncountedMailFailure } from "@/lib/ops/mail-error";
import { type ActionResult, err, ok } from "@/lib/result";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * OTP の用途。`pending_management_actions.purpose` の CHECK 制約値に一致。
 * - `account_deletion`: 削除フロー(§8)。`target_email` は null(CHECK 制約)。
 * - `contact_email_verification`: Contact メアド検証(§9)。`target_email` 必須。
 */
export type OtpPurpose = "account_deletion" | "contact_email_verification";

/**
 * OTP コア関連のエラーコード(spec §6 15 種の部分集合 / `@/lib/result`)。
 * 想定外(DB 接続不能等)は throw して `error.tsx`(§6)を発火させる。
 */
export type OtpErrorCode =
  | "auth_required"
  | "forbidden"
  | "rate_limited"
  | "external_service_failed"
  | "otp_no_pending"
  | "otp_expired"
  | "otp_invalid"
  | "otp_too_many_attempts";

// ---------------------------------------------------------------------------
// 定数(spec §7 逐語)
// ---------------------------------------------------------------------------

/** OTP 桁数(6 桁)。`randomInt(100000, 1000000)` の範囲下限/上限を導く。 */
const OTP_RANGE_MIN = 100_000;
const OTP_RANGE_MAX_EXCLUSIVE = 1_000_000;

/** OTP 有効期間(15 分)。 */
const OTP_TTL_MS = 15 * 60 * 1000;

/** レート判定:直近行のクールダウン(60 秒)。 */
const RATE_COOLDOWN_MS = 60 * 1000;

/** レート判定:24h ウィンドウ。 */
const RATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** レート判定:24h ウィンドウ内の上限件数(これ以上で拒否)。 */
const RATE_MAX_IN_WINDOW = 10;

/** 検証失敗の許容回数(これに到達で行 DELETE)。 */
const MAX_ATTEMPTS = 5;

// ---------------------------------------------------------------------------
// 純粋ロジック(DB / Resend / 乱数に触れない。Vitest で検証)
// ---------------------------------------------------------------------------

/**
 * OTP 平文コードを sha256(hex)化する純粋関数。
 *
 * @param code - 6 桁の OTP 平文(例 `"123456"`)。
 * @returns 小文字 hex の sha256 ダイジェスト。
 */
export function hashOtpCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

/**
 * 6 桁の OTP コードを生成する(`randomInt` 注入可能)。
 *
 * 範囲は `[100000, 1000000)`(= 100000〜999999)で常に 6 桁。
 *
 * @param rand - `[min, max)` の整数を返す関数(既定 `crypto.randomInt`)。テスト注入用。
 * @returns 6 桁の数値文字列。
 */
export function generateOtpCode(
  rand: (min: number, max: number) => number = randomInt,
): string {
  return String(rand(OTP_RANGE_MIN, OTP_RANGE_MAX_EXCLUSIVE));
}

/** {@link evaluateRateLimit} が参照する行の最小形(created_at のみ)。 */
export interface RateLimitRow {
  created_at: string;
}

/**
 * レート判定の純粋関数(spec §7 ① / user 単位 purpose 横断)。
 *
 * 拒否条件(いずれか):
 * - 24h ウィンドウ内の行が {@link RATE_MAX_IN_WINDOW} 件以上。
 * - 直近行の作成からの経過が {@link RATE_COOLDOWN_MS}(60s)未満。
 *
 * 境界:60s ちょうど・24h ちょうど・10 件ちょうどは「許可しない」(>= で拒否)。
 *
 * @param rows - 当該 user の全 purpose 行(created_at のみ要)。順不同で可。
 * @param now  - 現在時刻(ms epoch)。
 * @returns `true` = 発行拒否(rate_limited)、`false` = 許可。
 */
export function evaluateRateLimit(rows: readonly RateLimitRow[], now: number): boolean {
  let countInWindow = 0;
  let mostRecentMs = Number.NEGATIVE_INFINITY;

  for (const row of rows) {
    const ts = Date.parse(row.created_at);
    if (Number.isNaN(ts)) continue;
    if (now - ts < RATE_WINDOW_MS) countInWindow += 1;
    if (ts > mostRecentMs) mostRecentMs = ts;
  }

  if (countInWindow >= RATE_MAX_IN_WINDOW) return true;
  if (mostRecentMs !== Number.NEGATIVE_INFINITY && now - mostRecentMs < RATE_COOLDOWN_MS) {
    return true;
  }
  return false;
}

/** {@link decideVerification} が参照する pending 行の最小形。 */
export interface VerificationRow {
  expires_at: string;
  code_hash: string;
  attempts: number;
}

/**
 * 検証判定の結果(副作用は呼び出し側が実行する)。
 * - `expired`: 期限切れ。attempts は増やさない。
 * - `mismatch`: hash 不一致。`nextAttempts` を行へ書き戻す(< MAX_ATTEMPTS)。
 * - `too_many`: hash 不一致かつ `nextAttempts` が上限到達。行を DELETE する。
 * - `match`: 一致。行を consume(consumed_at=now)する。
 */
export type VerificationDecision =
  | { kind: "expired" }
  | { kind: "mismatch"; nextAttempts: number }
  | { kind: "too_many" }
  | { kind: "match" };

/**
 * pending 行 1 件に対する検証判定の純粋関数(spec §7 ③④⑤)。
 *
 * hash 比較は `crypto.timingSafeEqual`(hex 文字列長一致前提。不一致長は即 mismatch)。
 *
 * @param row       - 検証対象の pending 行(consumed_at IS NULL を満たす最新行)。
 * @param inputHash - 入力コードの sha256(hex)。
 * @param now       - 現在時刻(ms epoch)。
 * @returns 実行すべき副作用を表す判定。
 */
export function decideVerification(
  row: VerificationRow,
  inputHash: string,
  now: number,
): VerificationDecision {
  if (Date.parse(row.expires_at) < now) {
    return { kind: "expired" };
  }

  if (!timingSafeEqualHex(row.code_hash, inputHash)) {
    const nextAttempts = row.attempts + 1;
    if (nextAttempts >= MAX_ATTEMPTS) return { kind: "too_many" };
    return { kind: "mismatch", nextAttempts };
  }

  return { kind: "match" };
}

/**
 * 2 つの hex 文字列を定数時間比較する(長さ不一致は false)。
 *
 * `timingSafeEqual` は等長 Buffer を要求するため、長さが異なる場合は先に false を返す。
 * sha256 hex は常に 64 文字だが、防御的に長さチェックを行う。
 */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------------------
// メール文面(core が purpose 別に最小日本語文面を保持)
// ---------------------------------------------------------------------------

/**
 * purpose 別の OTP メール文面を生成する純粋関数。
 *
 * 後でブランド調整可能な最小日本語。本文に 6 桁コードと 15 分有効を明記する。
 * SEC-2:コードは引数経由でのみ埋め込み、ログには出さない(本関数は文字列を返すのみ)。
 *
 * @param purpose - OTP 用途。
 * @param code    - 6 桁 OTP 平文(本文へ埋め込む)。
 * @returns 件名と HTML 本文。
 */
export function buildOtpEmail(
  purpose: OtpPurpose,
  code: string,
): { subject: string; html: string } {
  const heading =
    purpose === "account_deletion" ? "アカウント削除の確認" : "メールアドレスの確認";
  const lead =
    purpose === "account_deletion"
      ? "アカウント削除を続行するための確認コードです。"
      : "Contact 用メールアドレスを確認するためのコードです。";

  const subject = `${MAIL_SUBJECT_PREFIX} ${heading}`;
  const html = [
    `<p>${heading}</p>`,
    `<p>${lead}</p>`,
    `<p>確認コード: <strong style="font-size:20px;letter-spacing:2px">${code}</strong></p>`,
    `<p>このコードは 15 分間有効です。心当たりがない場合はこのメールを破棄してください。</p>`,
  ].join("\n");

  return { subject, html };
}

// ---------------------------------------------------------------------------
// I/O オーケストレーション
// ---------------------------------------------------------------------------

/** 本人ガードの結果。通過時は照合済み userId を保持。 */
type AuthGuard =
  | { ok: true }
  | { ok: false; error: Extract<OtpErrorCode, "auth_required" | "forbidden"> };

/**
 * 本人ガード(spec §7):
 * anon+Cookie の `createClient()` で `auth.getUser()` を取り、user なし=auth_required /
 * `user.id !== userId`=forbidden を返す。通過時のみ DB 操作へ進む。
 */
async function guardSelf(userId: string): Promise<AuthGuard> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user === null) return { ok: false, error: "auth_required" };
  if (user.id !== userId) return { ok: false, error: "forbidden" };
  return { ok: true };
}

/** pending_management_actions の表(Service Role)。 */
function pendingTable() {
  return createAdminClient().schema("private").from("pending_management_actions");
}
type PendingTable = ReturnType<typeof pendingTable>;

/**
 * 当該 user・purpose の未消費行を一括失効する(consumed_at=now。物理削除しない=案 X)。
 * `issueOTP` ② と `discardPendingOTP` が共有する。DB error は返す(呼び出し側が throw を決める)。
 */
async function expireUnconsumed(
  table: PendingTable,
  userId: string,
  purpose: OtpPurpose,
): Promise<{ message: string } | null> {
  const { error } = await table
    .update({ consumed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("purpose", purpose)
    .is("consumed_at", null);
  return error;
}

/** `issueOTP` の引数。 */
export interface IssueOtpArgs {
  /** 操作主体(`auth.getUser()` と照合する本人 ID)。 */
  userId: string;
  /** OTP 用途。 */
  purpose: OtpPurpose;
  /**
   * DB の `target_email`(検証成功時に返却される値)。
   * - `contact_email_verification`: 必須(検証対象メアド)。
   * - `account_deletion`: 渡さない(CHECK 制約で null 固定)。
   */
  targetEmail?: string;
  /** 実際の OTP メール送信先(Resend `to`)。purpose に依らず必須。 */
  destinationEmail: string;
}

/** OTP 発行のテスト用 DI。乱数を差し替えて決定的にする(I/O 本体は実物)。 */
export interface IssueOtpDeps {
  rand?: (min: number, max: number) => number;
}

/**
 * OTP を発行する(spec §7 ①〜⑤)。
 *
 * ① レート判定(user 単位 purpose 横断、60s/24h10 件)→ 拒否なら新行を作らず rate_limited。
 * ② 既存未失効行(consumed_at IS NULL)を一括失効(consumed_at=now、物理削除しない=案 X)。
 * ③ 6 桁生成 → sha256。
 * ④ 新行 INSERT(expires_at=now+15min、target_email は purpose 分岐)。
 * ⑤ Resend 送信(宛先=destinationEmail)。失敗時は ④ の挿入行を id 指定で物理 DELETE し
 *    external_service_failed(旧行の失効は巻き戻さない)。
 *
 * @returns 成功時 `{ ok:true }`、想定内失敗は `{ ok:false, error }`。
 * @throws DB 接続不能等の想定外は throw(§6)。token/コード/メアドは message に載せない。
 */
export async function issueOTP(
  args: IssueOtpArgs,
  deps: IssueOtpDeps = {},
): Promise<ActionResult<Record<string, never>, OtpErrorCode>> {
  const { userId, purpose, targetEmail, destinationEmail } = args;

  const guard = await guardSelf(userId);
  if (!guard.ok) return err(guard.error);

  // 呼出側契約違反の早期検出(DB 非接触):`contact_email_verification` は
  // `target_email` 必須(CHECK 制約)。targetEmail が未指定/空なら、本来 CHECK 制約
  // 違反として INSERT 段階で初めて DB エラー throw に落ちるが、それは呼出側 Server
  // Action がユーザー入力メアドを検証してから core を呼ぶ契約の破れ(プログラマ契約
  // 違反=想定外)。§6 の throw/return 規律に従い、core の return 契約(OtpErrorCode
  // 15 種部分集合)に適合コードが無いため静的メッセージで throw する(user 由来値・
  // メアドは載せない=SEC-2)。
  if (
    purpose === "contact_email_verification" &&
    (targetEmail === undefined || targetEmail === null || targetEmail === "")
  ) {
    throw new Error("issueOTP: targetEmail is required for contact_email_verification");
  }

  const table = pendingTable();

  // ① レート:user 単位で全 purpose 横断に created_at を読む。
  const { data: rateRows, error: rateError } = await table
    .select("created_at")
    .eq("user_id", userId);
  if (rateError !== null) {
    // 想定外(DB 障害)。message に user 由来値を載せない。
    throw new Error("issueOTP: failed to read rate window");
  }
  if (evaluateRateLimit(rateRows, Date.now())) {
    return err("rate_limited");
  }

  // ② 既存未失効行を一括失効(物理削除しない)。
  const expireError = await expireUnconsumed(table, userId, purpose);
  if (expireError !== null) {
    throw new Error("issueOTP: failed to expire previous rows");
  }

  // ③ 6 桁生成 → sha256。
  const code = generateOtpCode(deps.rand);
  const codeHash = hashOtpCode(code);

  // ④ 新行 INSERT。target_email は purpose 分岐(CHECK 制約整合)。
  const targetEmailValue: string | null =
    purpose === "contact_email_verification" ? (targetEmail ?? null) : null;
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

  const { data: inserted, error: insertError } = await table
    .insert({
      user_id: userId,
      purpose,
      code_hash: codeHash,
      target_email: targetEmailValue,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (insertError !== null || inserted === null) {
    throw new Error("issueOTP: failed to insert pending row");
  }

  // ⑤ Resend 送信。失敗時は挿入行を物理 DELETE してレート枠を返す。
  const { subject, html } = buildOtpEmail(purpose, code);
  const resend = new Resend(env.RESEND_API_KEY);

  let sendFailed: boolean;
  // 監視: Resend の速さの上限(429 rate_limit_exceeded)と入力の不正(400・422)は、外から増やせるので数えない。
  let countFailure = true;
  try {
    const { error: sendError } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      to: destinationEmail,
      subject,
      html,
    });
    sendFailed = sendError !== null;
    if (sendError !== null && isUncountedMailFailure(sendError)) countFailure = false;
  } catch {
    // ネットワーク例外等。message に宛先/コードを載せないため握りつぶす。
    sendFailed = true;
  }

  if (sendFailed) {
    // 挿入した新行のみ物理 DELETE(旧行の失効は巻き戻さない)。
    await table.delete().eq("id", inserted.id);
    // 監視の件数。記録の失敗は結果を変えない。
    if (countFailure) await recordOpsEvent("otp_send_fail");
    return err("external_service_failed");
  }

  await recordOpsEvent("otp_send_ok");
  return ok({});
}

/** `verifyOTP` の引数。 */
export interface VerifyOtpArgs {
  /** 操作主体(`auth.getUser()` と照合する本人 ID)。 */
  userId: string;
  /** OTP 用途。 */
  purpose: OtpPurpose;
  /** 利用者が入力した 6 桁コード。 */
  inputCode: string;
}

/**
 * OTP を検証する(spec §7 ①〜⑤)。
 *
 * ① 該当行 `consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`。
 * ② 行なし → otp_no_pending。
 * ③ expires_at < now → otp_expired(attempts は増やさない)。
 * ③' attempts >= MAX_ATTEMPTS → 照合せず行 DELETE + otp_too_many_attempts。
 * ④ 照合の前に attempts を compare-and-set で予約(attempts+1。`attempts` が読んだ値のまま・
 *    上限未満・未消費のときだけ更新)。0 行なら他の要求が先に動いたので読み直す。
 *    予約が通った要求だけが hash を照合する(並行に誤りを投げて 5 回の上限を越えさせない)。
 *    不一致 → 予約で attempts は増えているので、上限到達で行 DELETE + otp_too_many_attempts、
 *    未満で otp_invalid。
 * ⑤ 一致 → `consumed_at IS NULL` の compare-and-set で consume(attempts は予約の前の値に戻す =
 *    列の役割「不一致の回数」を保つ)。0 行なら他の要求が先に消費したので一致として扱わない
 *    (otp_no_pending)。成功なら `{ targetEmail }` 返却(account_deletion は null)。
 *
 * @returns 成功時 `{ ok:true, data:{ targetEmail } }`、想定内失敗は `{ ok:false, error }`。
 * @throws DB 接続不能等の想定外は throw(§6)。
 */
export async function verifyOTP(
  args: VerifyOtpArgs,
): Promise<ActionResult<{ targetEmail: string | null }, OtpErrorCode>> {
  const { userId, purpose, inputCode } = args;

  const guard = await guardSelf(userId);
  if (!guard.ok) return err(guard.error);

  const table = pendingTable();
  const inputHash = hashOtpCode(inputCode);

  // 予約の競合(0 行)は読み直してやり直す。上限は MAX_ATTEMPTS + 1 回(超えたら otp_invalid)。
  for (let round = 0; round <= MAX_ATTEMPTS; round += 1) {
    // ① 該当 pending 行の最新 1 件。
    const { data: row, error: selectError } = await table
      .select("id, expires_at, code_hash, attempts, target_email")
      .eq("user_id", userId)
      .eq("purpose", purpose)
      .is("consumed_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (selectError !== null) {
      throw new Error("verifyOTP: failed to read pending row");
    }

    // ② 行なし。
    if (row === null) return err("otp_no_pending");

    // ③ 期限切れ(attempts は増やさない)。
    if (Date.parse(row.expires_at) < Date.now()) return err("otp_expired");

    // ③' 上限に達した行は照合しない(5 回目の予約の commit から DELETE までの間に読んだ要求)。
    if (row.attempts >= MAX_ATTEMPTS) {
      const { error } = await table.delete().eq("id", row.id);
      if (error !== null) throw new Error("verifyOTP: failed to delete row");
      return err("otp_too_many_attempts");
    }

    // ④ attempts を compare-and-set で予約。
    const { data: reserved, error: reserveError } = await table
      .update({ attempts: row.attempts + 1 })
      .eq("id", row.id)
      .eq("attempts", row.attempts)
      .lt("attempts", MAX_ATTEMPTS)
      .is("consumed_at", null)
      .select("id");
    if (reserveError !== null) {
      throw new Error("verifyOTP: failed to reserve attempt");
    }
    if (reserved === null || reserved.length === 0) continue;

    // 予約が通った要求だけが照合する(純関数は予約の前の attempts で判定する)。
    const decision = decideVerification(
      { expires_at: row.expires_at, code_hash: row.code_hash, attempts: row.attempts },
      inputHash,
      Date.now(),
    );

    switch (decision.kind) {
      case "expired":
        return err("otp_expired");

      case "mismatch":
        // 予約で attempts は増えている。書込なし。
        return err("otp_invalid");

      case "too_many": {
        const { error } = await table.delete().eq("id", row.id);
        if (error !== null) throw new Error("verifyOTP: failed to delete row");
        return err("otp_too_many_attempts");
      }

      case "match": {
        const { data: consumed, error } = await table
          .update({ consumed_at: new Date().toISOString(), attempts: row.attempts })
          .eq("id", row.id)
          .is("consumed_at", null)
          .select("id");
        if (error !== null) throw new Error("verifyOTP: failed to consume row");
        // 0 行 = 他の要求が先に消費した。一致として扱わない。
        if (consumed === null || consumed.length === 0) return err("otp_no_pending");
        return ok({ targetEmail: row.target_email });
      }
    }
  }

  return err("otp_invalid");
}

/**
 * 未消費の OTP を即時に失効する(spec §19.6「モーダルを閉じたら OTP 即時失効」)。
 *
 * 行は消さず `consumed_at=now` を入れる(案 X。消すと閉じる→開くでレート枠を回避できる)。
 * 本人ガード(`guardSelf`)の後、当該 user・purpose の未消費行だけに触れる。
 *
 * @returns 成功時 `{ ok:true }`、本人ガード失敗は `{ ok:false, error }`。
 * @throws DB error は throw(§6)。
 */
export async function discardPendingOTP(args: {
  userId: string;
  purpose: OtpPurpose;
}): Promise<ActionResult<Record<string, never>, "auth_required" | "forbidden">> {
  const guard = await guardSelf(args.userId);
  if (!guard.ok) return err(guard.error);

  const error = await expireUnconsumed(pendingTable(), args.userId, args.purpose);
  if (error !== null) throw new Error("discardPendingOTP: failed to expire rows");
  return ok({});
}
