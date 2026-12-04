/**
 * Meta(Instagram)`signed_request` の検証ロジック(純粋関数)。
 *
 * 背景(docs/specification.md §10 / §12 / §17):
 * Meta は Deauthorize callback / Data Deletion Request callback を呼ぶ際、
 * `application/x-www-form-urlencoded` の `signed_request` フィールドで本人を通知する。
 * 値は Meta 公式仕様の signed_request 形式:
 *
 *   signed_request = base64url(signature) + "." + base64url(payload)
 *
 * - `signature` = HMAC-SHA256(app_secret, <payload の base64url 文字列・ASCII 生値>)
 * - `payload`   = JSON。`algorithm`("HMAC-SHA256")/ `user_id`(IG ASID)/ `issued_at` 等。
 *
 * 検証は **payload の base64url 文字列(デコード前の生 ASCII)** に対して HMAC を計算し、
 * 受信 signature と **timingSafeEqual** で照合する(`===` 比較しない=タイミング攻撃防御)。
 *
 * 設計方針(`supabase/functions/instagram-userinfo/index.ts` の DI / 純粋関数スタイル踏襲):
 * - env / Supabase / DB / Service Role に一切依存しない(`appSecret` は引数注入)。
 * - HTTP ステータスへの写像はしない。判別可能な結果型を返すのみ(Route Handler の責務)。
 *
 * 鮮度検証(docs/specification.md §6 B11 H6):
 * 署名が正しいと確かめた後に `issued_at` を窓に掛ける(署名前の payload の中身では分岐しない)。
 * `issued_at` は Meta が署名した時刻(`expires` は oauth_token の失効時刻で鮮度に使わない)。
 * 現在時刻は呼出側が `nowMs` で渡す(関数内で `Date.now()` を呼ばない)。
 * 窓は過去側 24 時間。旧窓(300 秒)を超えて受理した要求は `late` で知らせる。
 * 再登録の後の再送は窓ではなく {@link isStateSupersededAfter}(`created_at`)の照合で塞ぐ。
 * 同じアカウントで許可し直した後の再送は、deauthorize だけ DB の関数
 * (`private.deauthorize_unless_reauthorized`)が `private.instagram_authorizations` と照合して消さない。
 * data-deletion は許可し直しても消す。
 *
 * SEC-2(YOU MUST):
 * - 例外 message / 戻り値に signed_request 生値・app_secret・payload・署名を一切載せない。
 * - 失敗時は安定した `reason` コードのみを返す。
 */

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * 過去側の窓(秒・24 時間)。経過ちょうどこの値は受理、超えたら `stale`。
 * 5 分では Meta の callback が遅れたとき正規の要求が 400 で落ちる。
 */
export const SIGNED_REQUEST_MAX_AGE_SECONDS = 86400;
/**
 * 旧窓(秒)。経過がこの値を超えて受理した要求は `late: true`(呼出側が 1 行ログする)。
 * ちょうどこの値は `late: false`。実際の遅れを見て窓を直す根拠にする。
 */
export const SIGNED_REQUEST_LATE_LOG_AFTER_SECONDS = 300;
/** 未来側の許容(秒)。ちょうどこの値は受理、超えたら `issued_in_future`。 */
export const SIGNED_REQUEST_MAX_FUTURE_SKEW_SECONDS = 60;

/**
 * signed_request payload の最小型。
 * Meta は `algorithm` / `user_id` / `issued_at` を返す。`user_id` は防御的に
 * 文字列 or 数値の両方を許容し、検証後に String 化する。
 */
export interface SignedRequestPayload {
  algorithm: string;
  user_id?: string | number;
  issued_at?: number;
}

/**
 * `parseSignedRequest` の結果。
 * - `ok`: 署名検証に成功し、`user_id` を ASID 文字列として取り出せた。
 * - `malformed`: 構造不正(`.` 欠如/過多・base64url デコード不能・非オブジェクト
 *   payload・`user_id` 欠如/空)。
 * - `bad_signature`: 構造は妥当だが HMAC 署名が一致しない(改竄/誤った app_secret)。
 * - `unsupported_algorithm`: `algorithm` が `HMAC-SHA256` 以外。
 * - `invalid_issued_at`: 署名は正しいが `issued_at` が欠落/型違い/非有限。
 * - `stale` / `issued_in_future`: `issued_at` が窓の外(過去/未来)。
 */
export type SignedRequestResult =
  | {
      ok: true;
      userId: string;
      issuedAt: number;
      payload: SignedRequestPayload;
      /** `Math.round(nowSec - issued_at)`(拒否側と同じ丸め)。 */
      ageSeconds: number;
      /** `nowSec - issued_at > SIGNED_REQUEST_LATE_LOG_AFTER_SECONDS`(丸める前の値で比べる)。 */
      late: boolean;
    }
  | {
      ok: false;
      reason:
        | "malformed"
        | "bad_signature"
        | "unsupported_algorithm"
        | "invalid_issued_at";
    }
  | {
      ok: false;
      reason: "stale" | "issued_in_future";
      /** `Math.round(nowSec - issued_at)`。未来は負。 */
      ageSeconds: number;
    };

/**
 * payload の `unknown` を {@link SignedRequestPayload} に型ガードする。
 * 非オブジェクト・配列・null・`algorithm` 非文字列は拒否する(`any` 不使用)。
 */
function isSignedRequestPayload(value: unknown): value is SignedRequestPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  if (!("algorithm" in value)) return false;
  const algorithm = (value as { algorithm: unknown }).algorithm;
  return typeof algorithm === "string";
}

/**
 * `issued_at`(検証前は `unknown`)を数に直す。数値(有限)と `/^[0-9]{1,12}$/` の文字列のみ許す。
 * それ以外は `undefined`(= invalid_issued_at)。
 */
function readIssuedAt(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string" && /^[0-9]{1,12}$/.test(value)) {
    return Number(value);
  }
  return undefined;
}

/**
 * Meta の `signed_request` 文字列を検証し、ASID(`user_id`)を取り出す純粋関数。
 *
 * @param signedRequest - フォームフィールド `signed_request` の生値。
 * @param appSecret     - `INSTAGRAM_APP_SECRET`(呼出側が env から渡す)。
 * @param nowMs         - 現在時刻(ミリ秒・呼出側が `Date.now()` を渡す)。
 * @returns 判別可能な {@link SignedRequestResult}。
 */
export function parseSignedRequest(
  signedRequest: string,
  appSecret: string,
  nowMs: number,
): SignedRequestResult {
  // `.` で 2 分割。欠如(0 個)/過多(2 個以上)は malformed。
  const parts = signedRequest.split(".");
  if (parts.length !== 2) {
    return { ok: false, reason: "malformed" };
  }
  const encodedSig = parts[0];
  const encodedPayload = parts[1];
  // noUncheckedIndexedAccess: undefined ガード(length===2 で保証されるが型のため)。
  if (
    encodedSig === undefined ||
    encodedPayload === undefined ||
    encodedSig.length === 0 ||
    encodedPayload.length === 0
  ) {
    return { ok: false, reason: "malformed" };
  }

  // base64url デコード(Node 24 は "base64url" エンコーディングを標準サポート)。
  let signature: Buffer;
  let payloadRaw: Buffer;
  try {
    signature = Buffer.from(encodedSig, "base64url");
    payloadRaw = Buffer.from(encodedPayload, "base64url");
  } catch {
    // SEC-2: 生値を載せない。
    return { ok: false, reason: "malformed" };
  }

  // payload は JSON。非オブジェクト/配列/null/algorithm 非文字列は malformed。
  let payloadJson: unknown;
  try {
    payloadJson = JSON.parse(payloadRaw.toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!isSignedRequestPayload(payloadJson)) {
    return { ok: false, reason: "malformed" };
  }
  const payload = payloadJson;

  // アルゴリズムは HMAC-SHA256 のみ受理(Meta 仕様。それ以外は検証不能 → 拒否)。
  if (payload.algorithm !== "HMAC-SHA256") {
    return { ok: false, reason: "unsupported_algorithm" };
  }

  // HMAC は **payload の base64url 文字列(ASCII 生値)** に対して計算する。
  // デコード後のバイト列ではない点に注意(Meta 公式 signed_request 仕様)。
  const expected = createHmac("sha256", appSecret)
    .update(encodedPayload, "ascii")
    .digest();

  // 長さ不一致は timingSafeEqual が throw するため先に弾く(= bad_signature)。
  if (expected.length !== signature.length) {
    return { ok: false, reason: "bad_signature" };
  }
  if (!timingSafeEqual(expected, signature)) {
    return { ok: false, reason: "bad_signature" };
  }

  // 鮮度: 署名が正しいと確かめた後にだけ issued_at を見る。
  const issuedAt = readIssuedAt((payload as { issued_at?: unknown }).issued_at);
  if (issuedAt === undefined) {
    return { ok: false, reason: "invalid_issued_at" };
  }
  const nowSec = nowMs / 1000;
  if (issuedAt < nowSec - SIGNED_REQUEST_MAX_AGE_SECONDS) {
    return {
      ok: false,
      reason: "stale",
      ageSeconds: Math.round(nowSec - issuedAt),
    };
  }
  if (issuedAt > nowSec + SIGNED_REQUEST_MAX_FUTURE_SKEW_SECONDS) {
    return {
      ok: false,
      reason: "issued_in_future",
      ageSeconds: Math.round(nowSec - issuedAt),
    };
  }

  // user_id(ASID)を防御的に String 化。欠如/空は malformed。
  const rawUserId = payload.user_id;
  if (rawUserId === undefined || rawUserId === null) {
    return { ok: false, reason: "malformed" };
  }
  const userId = String(rawUserId);
  if (userId.length === 0) {
    return { ok: false, reason: "malformed" };
  }

  return {
    ok: true,
    userId,
    issuedAt,
    payload,
    ageSeconds: Math.round(nowSec - issuedAt),
    late: nowSec - issuedAt > SIGNED_REQUEST_LATE_LOG_AFTER_SECONDS,
  };
}

/**
 * 要求(`issuedAt`・秒)より後に作り直された状態かを判定する(spec H6 の照合)。
 * `stateTimestamp` は GoTrue の ISO 8601 文字列。`null` / `undefined` / 解釈不能は
 * `false`(照合できないときは要求どおり消す)。同時刻は `false`(本人の要求を優先)。
 */
export function isSupersededAfter(
  issuedAt: number,
  stateTimestamp: string | null | undefined,
): boolean {
  if (stateTimestamp === null || stateTimestamp === undefined) return false;
  const ms = Date.parse(stateTimestamp);
  if (Number.isNaN(ms)) return false;
  return ms / 1000 > issuedAt;
}

/** `auth.admin.getUserById` が返す User のうち、照合に使う時刻だけ。 */
export interface SupersedeUserTimestamps {
  created_at?: string | null;
}

/**
 * 照合に使う `auth.users` の時刻の選び方(両 route 共通。`created_at` はここ 1 か所)。
 * 許可し直した時刻の照合はここではなく DB の関数の中(競合を閉じるため)。
 * `auth.users.created_at` だけを見る(再登録の後の再送・遅れを消さない)。
 * `last_sign_in_at` は GoTrue がセッションの refresh のたびに進める
 * (supabase/auth `internal/models/refresh_token.go` の `createRefreshToken` →
 * `UpdateLastSignInAt`)ので、再ログインの印に使えない。
 * 読む列は `auth.users`。`private.profiles.created_at` は service_role に権限が無い。
 */
export function isStateSupersededAfter(
  issuedAt: number,
  user: SupersedeUserTimestamps,
): boolean {
  return isSupersededAfter(issuedAt, user.created_at);
}
