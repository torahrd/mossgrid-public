/**
 * Instagram Deauthorize callback — Route Handler。
 *
 * docs/specification.md §10 Route Handler #2(L303):
 *   POST。signed_request HMAC-SHA256 検証 → `instagram_tokens` 行 + Vault 行削除。
 *   400 / 200(対象なし冪等)/ 500。
 *
 * 本人が IG 側でアプリ連携を解除した際に Meta が POST する。処理は **token のみ削除**で、
 * `auth.users` / `profiles` / 経歴 / リンク / `url_slug` / `contact_email` は残す
 * (§5 L234・再 OAuth で復旧)。データ削除(Data Deletion callback)とは別処理。
 *
 * 流儀:`force-dynamic` / `runtime="nodejs"` / POST のみ /
 * `Response.json` の最小固定エラーボディ。
 *
 * 鮮度(spec §6 B11 H6): 署名の後に `issued_at` を窓(24 時間 / 未来 60 秒)に掛け、
 * 窓の外・不正は 400(DB に触れない)。旧窓(300 秒)超えの受理は warn で 1 行ログ。
 * 照合: 要求より後に作り直された状態は消さず 200 冪等(`auth.admin.getUserById`)。
 * 照合: 同じアカウントで許可し直した(callback の Step5 が後)場合も消さない。時刻は
 *   `private.instagram_authorizations.authorized_at`。照合と削除は DB の 1 関数
 *   `private.deauthorize_unless_reauthorized` の中で profiles の行を先に lock して行う
 *   (照合と削除の間に callback が新しい token を書く競合を閉じる)。
 *
 * SEC-2(YOU MUST):
 * - signed_request 生値・app_secret・ASID を console / 例外 message / レスポンスに載せない。
 * - 本人 Cookie に一切触れない(Meta 経由 = cookie 非依存。admin 経路のみ)。
 */

import {
  isStateSupersededAfter,
  parseSignedRequest,
} from "@/lib/instagram/signed-request";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";

// Meta が毎回 POST する callback。キャッシュ・静的化を無効化し Node ランタイムを固定。
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** エラー応答の安定コード(内部詳細・ASID を一切含めない固定値)。 */
const ERROR_BODY = {
  badRequest: { error: "bad_request" },
  internalError: { error: "internal_error" },
} as const;

/**
 * POST /api/instagram-deauthorize
 *
 * signed_request を検証し、対応 profile の IG token(行 + Vault)を削除する。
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
          `[instagram-deauthorize] rejected signed_request: reason=${parsed.reason}`,
        );
      } else if (
        parsed.reason === "stale" ||
        parsed.reason === "issued_in_future"
      ) {
        console.warn(
          `[instagram-deauthorize] rejected signed_request: reason=${parsed.reason} age_s=${parsed.ageSeconds}`,
        );
      }
      // 署名不正・構造不正・非対応アルゴリズム・鮮度不正 → 400。reason は応答に出さない(SEC-2)。
      return Response.json(ERROR_BODY.badRequest, { status: 400 });
    }

    if (parsed.late) {
      // 旧窓(300 秒)を超えて受理。DB より前に出す(DB 障害でも遅れの実測を残す)。SEC-2: 固定語と数のみ。
      console.warn(
        `[instagram-deauthorize] accepted late signed_request: reason=late age_s=${parsed.ageSeconds}`,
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

    // 対象なし(既に削除済 / 未登録 ASID)は冪等成功扱い → 200。
    if (profile === null) {
      return Response.json({ ok: true }, { status: 200 });
    }

    // 照合: 要求より後に再登録された状態は消さない(200 冪等)。
    // 読む列は auth.users の created_at。読めないときは消さずに 500。
    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(profile.id);
    if (userError !== null || !userData.user) {
      return Response.json(ERROR_BODY.internalError, { status: 500 });
    }
    if (isStateSupersededAfter(parsed.issuedAt, userData.user)) {
      // SEC-2: 固定語と数のみ(ASID・profile id・時刻の値・メールは出さない)。
      console.warn(
        `[instagram-deauthorize] skipped superseded signed_request: reason=superseded age_s=${parsed.ageSeconds}`,
      );
      return Response.json({ ok: true }, { status: 200 });
    }

    // 照合 + token 行 + Vault 行の削除を、DB の 1 関数で同一トランザクションに行う
    // (§5 L229・SECURITY DEFINER)。profiles の行を先に lock するので、callback の Step5 と競合しない。
    // 返り値: 'deleted' / 'not_found' / 'superseded'(許可し直した = 消さない)。
    const { data: outcome, error: deleteError } = await admin
      .schema("private")
      .rpc("deauthorize_unless_reauthorized", {
        p_profile_id: profile.id,
        p_issued_at: parsed.issuedAt,
      });

    if (deleteError !== null) {
      return Response.json(ERROR_BODY.internalError, { status: 500 });
    }
    if (outcome === "superseded") {
      // SEC-2: 固定語と数のみ(ASID・profile id・時刻の値・メールは出さない)。
      console.warn(
        `[instagram-deauthorize] skipped superseded signed_request: reason=reauthorized age_s=${parsed.ageSeconds}`,
      );
      return Response.json({ ok: true }, { status: 200 });
    }
    if (outcome !== "deleted" && outcome !== "not_found") {
      // 想定外の値は成功扱いにしない。
      return Response.json(ERROR_BODY.internalError, { status: 500 });
    }

    return Response.json({ ok: true }, { status: 200 });
  } catch {
    // 想定外例外(formData parse 不能等)。API ルートに error.tsx は効かないため 500 に畳む。
    // 例外 message は signed_request を含み得るため一切ログ・露出しない(SEC-2)。
    return Response.json(ERROR_BODY.internalError, { status: 500 });
  }
}
