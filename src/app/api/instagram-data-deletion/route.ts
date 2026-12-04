/**
 * Instagram Data Deletion Request callback — Route Handler。
 *
 * docs/specification.md §6 Route Handler #3 / H4〜H6:
 *   POST。signed_request 検証 → profile を引く → 照合で outcome を決める →
 *   台帳 `private.deletion_requests` へ INSERT → outcome が deleted のときだけ
 *   `deleteUser()`(CASCADE)→
 *   `{ url: '…/deletion-status?code=<confirmation_code>', confirmation_code: <uuid> }`。
 *   台帳は confirmation_code(主キー)・outcome(deleted / not_found / superseded)・
 *   deleted_asid(deleted のみ・7 日で NULL)を持つ。INSERT 失敗は 500(何も消さない)。400 / 200 / 500。
 *
 * 本人が Meta(Facebook/Instagram)の設定からデータ削除を要求した際に Meta が POST する。
 * Deauthorize(token のみ削除)とは異なり、ここでは `auth.users` を削除し
 * `profiles` / 経歴 / リンク / contact / Vault token まで CASCADE で消す(§8)。
 *
 * 戻り URL のベースは信頼 env `APP_PUBLIC_URL`(headers() 由来にしない=外部へ返す
 * 正規 URL を偽装ホストから組ませない)。`?code=` の値は
 * `load-deletion-status.ts` が台帳を引くキー(ASID は URL に載せない)。
 *
 * 流儀:`force-dynamic` / `runtime="nodejs"` / POST のみ。
 *
 * 鮮度(spec §6 B11 H6): 署名の後に `issued_at` を窓(24 時間 / 未来 60 秒)に掛け、
 * 窓の外・不正は 400(DB に触れない)。旧窓(300 秒)超えの受理は warn で 1 行ログ。
 * 照合: 要求より後に作り直された状態は消さず 200 冪等(`auth.admin.getUserById`)。
 *
 * SEC-2(YOU MUST):
 * - signed_request 生値・app_secret・ASID・payload を console / 例外 / レスポンスに載せない。
 *   confirmation_code はログ可(削除要求の追跡用・本人秘匿情報ではない)。
 * - 台帳 INSERT の error(details に行の値 = ASID を含み得る)はログ・応答に出さない。
 * - 本人 Cookie に一切触れない(Meta 経由 = cookie 非依存。admin 経路のみ)。
 */

import { randomUUID } from "node:crypto";

import {
  isStateSupersededAfter,
  parseSignedRequest,
} from "@/lib/instagram/signed-request";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";

// Meta が毎回 POST する callback。キャッシュ・静的化を無効化し Node ランタイムを固定。
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 台帳 `private.deletion_requests.outcome` の 3 値(CHECK 制約と一致)。 */
type DeletionOutcome = "deleted" | "not_found" | "superseded";

/** エラー応答の安定コード(内部詳細・ASID を一切含めない固定値)。 */
const ERROR_BODY = {
  badRequest: { error: "bad_request" },
  internalError: { error: "internal_error" },
} as const;

/**
 * POST /api/instagram-data-deletion
 *
 * signed_request を検証し、対応 profile があれば `deleteUser`(CASCADE)で本人を削除する。
 * Meta が要求する `{ url, confirmation_code }` を 200 で返す。
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const form = await request.formData();
    const signedRequest = form.get("signed_request");
    if (typeof signedRequest !== "string" || signedRequest.length === 0) {
      // フィールド欠如・非文字列(File 等)→ 400。
      return Response.json(ERROR_BODY.badRequest, { status: 400 });
    }

    const parsed = parseSignedRequest(
      signedRequest,
      env.INSTAGRAM_APP_SECRET,
      Date.now(),
    );
    if (!parsed.ok) {
      // 鮮度の拒否だけ理由と経過秒を 1 行ログ(窓が実際の送り方と合うかを後で見る)。
      // SEC-2: ASID・signed_request・secret・payload は出さない。
      if (parsed.reason === "invalid_issued_at") {
        console.warn(
          `[instagram-data-deletion] rejected signed_request: reason=${parsed.reason}`,
        );
      } else if (
        parsed.reason === "stale" ||
        parsed.reason === "issued_in_future"
      ) {
        console.warn(
          `[instagram-data-deletion] rejected signed_request: reason=${parsed.reason} age_s=${parsed.ageSeconds}`,
        );
      }
      // 署名不正・構造不正・非対応アルゴリズム・鮮度不正 → 400。reason は応答に出さない(SEC-2)。
      return Response.json(ERROR_BODY.badRequest, { status: 400 });
    }

    if (parsed.late) {
      // 旧窓(300 秒)を超えて受理。DB より前に出す(DB 障害でも遅れの実測を残す)。SEC-2: 固定語と数のみ。
      console.warn(
        `[instagram-data-deletion] accepted late signed_request: reason=late age_s=${parsed.ageSeconds}`,
      );
    }

    const admin = createAdminClient();

    // ASID(= private.profiles.instagram_user_id)で本人 profile を特定する。
    const { data: profile, error: lookupError } = await admin
      .schema("private")
      .from("profiles")
      .select("id")
      .eq("instagram_user_id", parsed.userId)
      .maybeSingle();

    if (lookupError !== null) {
      // 想定外(DB 障害)。SEC-2: ASID / 詳細は載せない。
      return Response.json(ERROR_BODY.internalError, { status: 500 });
    }

    // 照合: 要求より後に作り直された状態(再登録)は消さない。
    // 読む列は auth.users(private.profiles.created_at は service_role に権限が無い)。
    // outcome を先に決め、台帳へ INSERT してから(deleted のときだけ)deleteUser する。
    let outcome: DeletionOutcome = "not_found";
    if (profile !== null) {
      const { data: userData, error: userError } =
        await admin.auth.admin.getUserById(profile.id);
      if (userError !== null || !userData.user) {
        // SEC-2: profile.id / 詳細は載せない。読めないときは消さない。
        return Response.json(ERROR_BODY.internalError, { status: 500 });
      }
      if (isStateSupersededAfter(parsed.issuedAt, userData.user)) {
        // SEC-2: 固定語と数のみ(ASID・profile id・時刻の値・メールは出さない)。
        console.warn(
          `[instagram-data-deletion] skipped superseded signed_request: reason=superseded age_s=${parsed.ageSeconds}`,
        );
        outcome = "superseded";
      } else {
        outcome = "deleted";
      }
    }

    // confirmation_code は台帳の主キー兼 Meta への応答用の追跡 ID。
    const confirmationCode = randomUUID();

    // 台帳へ INSERT(deleteUser の前)。失敗したら何も消さず 500(Meta の再送は無害)。
    // SEC-2: error(message / details / hint)はログにも応答にも出さない。
    // check 違反の details は「Failing row contains (…)」で行の値(= deleted_asid の ASID)を含む。
    const { error: ledgerError } = await admin
      .schema("private")
      .from("deletion_requests")
      .insert({
        confirmation_code: confirmationCode,
        outcome,
        deleted_asid: outcome === "deleted" ? parsed.userId : null,
      });
    if (ledgerError !== null) {
      return Response.json(ERROR_BODY.internalError, { status: 500 });
    }

    if (outcome === "deleted" && profile !== null) {
      // auth.users 削除(CASCADE + Vault BEFORE DELETE trigger・§8)。
      const { error: deleteError } = await admin.auth.admin.deleteUser(
        profile.id,
      );
      if (deleteError !== null) {
        // SEC-2: profile.id / 詳細は message に載せない。code も出さない(誰も照会できない)。
        return Response.json(ERROR_BODY.internalError, { status: 500 });
      }
    }

    // ASID / payload / secret は出さず、confirmation_code のみログ(追跡用に許容)。成功の後だけ。
    console.info(
      `[instagram-data-deletion] processed deletion request: confirmation_code=${confirmationCode}`,
    );

    // 戻り URL は信頼 env ベース + confirmation_code(ASID を URL に載せない)。
    const url = `${env.APP_PUBLIC_URL}/deletion-status?code=${confirmationCode}`;

    return Response.json(
      { url, confirmation_code: confirmationCode },
      { status: 200 },
    );
  } catch {
    // 想定外例外(formData parse 不能等)。API ルートに error.tsx は効かないため 500 に畳む。
    // 例外 message は signed_request を含み得るため一切ログ・露出しない(SEC-2)。
    return Response.json(ERROR_BODY.internalError, { status: 500 });
  }
}
