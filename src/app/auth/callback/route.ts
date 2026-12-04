/**
 * OAuth callback(`/auth/callback`、Route Handler、GET)。
 *
 * spec §4 「OAuth callback」L174-188 の成功/失敗パスを実装する。
 *
 * 成功パス(spec §4 L176-184):
 *   1. `?code=` 受領。
 *   2. `exchangeCodeForSession(code)`(anon + cookie。createClient()。cookie 自動設定)。
 *   3. `getSession()` で `provider_token`(IG short-lived)取得。
 *   4. IG Long-Lived 交換(`buildLongLivedExchangeUrl` + `parseLongLivedResponse`)→ 60 日 token。
 *   5. `private.set_instagram_token_on_login(profile_id, long_lived, 'long_lived', expires_at)` を
 *      Service Role(createAdminClient)で呼出 → profiles を lock・許可し直した時刻
 *      (`private.instagram_authorizations`)を記録・Vault 保存 + instagram_tokens upsert
 *      (遅れた Meta の連携解除に新しい token を消されないため)。
 *   6. 本人セッション(authenticated)で `private.profiles` から display_name + url_slug 取得
 *      (service_role は display_name の SELECT GRANT を持たない=最小権限。他用途の列限定
 *      GRANT は 20260612000000 で付与済。本人の SELECT GRANT + RLS で参照)。
 *   7. `decideAuthedRedirect`(display_name=null→/setup、有&slug 有→/<slug>、
 *      ?next= 検証後上書き)で NextResponse.redirect。
 *
 * 失敗パス(spec §4 L186-188):`classifyCallbackError` で 5 コード + 巻き戻し要否を
 *   判定し、`deleteUser` 巻き戻し(Step3 含む。下記コメント)→ `/login?error=<code>` へ redirect。
 *   巻き戻し自体の失敗はログのみで redirect 続行(throw しない。spec §4 L188)。
 *
 * クライアント取り違え(YOU MUST / §12):
 *   - Step2(exchangeCodeForSession)/ Step3(getSession)は **anon + cookie**(createClient)。
 *     OAuth セッション cookie を確立する経路のため Service Role を使ってはならない。
 *   - Step5(set_instagram_token_on_login)/ deleteUser は **Service Role**(createAdminClient)。
 *     private スキーマ SECURITY DEFINER 関数 / Vault / auth.admin は service_role 専用。
 *   - Step6(profiles 取得)は **本人セッション(authenticated・createClient)**。service_role
 *     は本 lookup に必要な display_name の SELECT GRANT を持たず 42501(最小権限・実機で確認。
 *     列限定 GRANT は 20260612000000 だが display_name 非付与)。本人は
 *     SELECT GRANT + 本人行 RLS を持つため自データ参照が設計どおり成立する。
 *
 * SEC-2(YOU MUST):provider_token / long_lived / app secret を console / logger / 例外
 *   message / redirect URL に一切出さない。エラーログは code / status のみ。
 *
 * 注記:確定(工程6 層1 Step7・2026-06-11 の実ログイン)。exchangeCodeForSession の戻り・provider_token の有無・
 *   IG Long-Lived 応答形状は、公開 URL での実際のログイン(GoTrue が server-to-server で呼ぶ)で確かめ済み(§16 #2・#3)。
 */

import { NextResponse, type NextRequest } from "next/server";

import {
  buildLongLivedExchangeUrl,
  classifyCallbackError,
  classifyReturnError,
  decideAuthedRedirect,
  parseLongLivedResponse,
  sanitizeNext,
  type CallbackStage,
} from "@/lib/auth/auth-flow";
import {
  codeChallengeFromVerifierCookie,
  consumeReauthNonce,
  DELETION_TOAST_COOKIE,
  DELETION_TOAST_MAX_AGE_SECONDS,
  exchangeCodeWithoutSession,
  isUncommittedUser,
  LOGIN_NEXT_COOKIE,
  pkceVerifierCookieName,
  REAUTH_COOKIE,
  REAUTH_FAILED_COOKIE,
  REAUTH_FAILED_MAX_AGE_SECONDS,
  SHORT_COOKIE_OPTIONS,
} from "@/lib/auth/account-deletion-reauth";
import { env } from "@/lib/env";
import { recordOpsEvent } from "@/lib/ops/events";
import { classifyExchangeError, isOAuthSession } from "@/lib/ops/exchange-error";
import type { OpsEventKind } from "@/lib/ops/health";
import { createAdminClient, createClient } from "@/lib/supabase/server";

// 毎リクエスト異なる token / code を扱うため静的化を無効化(キャッシュ禁止)。
export const dynamic = "force-dynamic";
// fetch + AbortSignal.timeout を確実に使うため Node ランタイムを明示。
export const runtime = "nodejs";

/** IG Long-Lived 交換のタイムアウト(`supabase/functions/instagram-userinfo/index.ts` の 8 秒の timeout と同方針、裁量値)。 */
const LONG_LIVED_TIMEOUT_MS = 8000;

/** 巻き戻してよいか: `isUncommittedUser` が true のときだけ。例外は false(消さない)に倒す。 */
async function isRollbackTarget(userId: string): Promise<boolean> {
  try {
    return (await isUncommittedUser(userId)) === true;
  } catch {
    console.error("[auth/callback] rollback guard threw: not rolling back");
    return false;
  }
}

/**
 * 監視で数える種類。利用者か外からの操作で起きる失敗(oauth_denied・code 無しの直叩き)は数えない(null)。
 * `return_error`(戻りの `?error=` のうち断り以外)は、`/auth/callback?error=…` を開くだけで誰でも起こせるので、
 * 鳴らす条件に入らない `oauth_fail_return` に数える(`callback_exception` に数えると外から鳴らせる)。
 * `unexpected` は route の `catch` が畳んだ例外で、利用者の操作では起きないので `callback_exception` に数える。
 */
function defaultOpsKind(stage: CallbackStage): OpsEventKind | null {
  switch (stage) {
    case "provider_token_missing":
    case "long_lived_exchange":
    case "profile_lookup":
      return "oauth_fail_server";
    case "unexpected":
      return "callback_exception";
    case "return_error":
      return "oauth_fail_return";
    case "oauth_denied":
    case "state_mismatch":
      return null;
  }
}

/**
 * 失敗時の共通処理:分類 → 件数の記録 → 巻き戻し(必要時)→ `/login?error=<code>` redirect。
 *
 * @param request 受信リクエスト(redirect 先 URL の base に使う)。
 * @param stage   失敗 stage。
 * @param userId  Step2 で確立済の user.id(未確立時 null)。巻き戻し対象。
 * @param opsKind 監視で数える種類(省略時は stage から決める。記録の失敗は結果を変えない)。
 */
async function failTo(
  request: NextRequest,
  stage: CallbackStage,
  userId: string | null,
  opsKind: OpsEventKind | null = defaultOpsKind(stage),
): Promise<NextResponse> {
  const { code, rollback } = classifyCallbackError(stage, {
    hasUserId: userId !== null,
  });

  if (opsKind !== null) await recordOpsEvent(opsKind);

  // 巻き戻し: Step2 で作成済の auth.users(+ trigger の profiles/profile_contacts)を
  // Service Role で削除し CASCADE(spec §4 L188)。
  // spec §4 の Step4〜6 を、Step3(provider_token 欠落)含む
  // 「IG 連携未完了」全般に拡張する(孤児 auth.users 防止)。classifyCallbackError が
  // Step3 を rollback=true に分類するため、ここでは rollback フラグに従うのみ。
  //
  // 巻き戻すのは「この callback で作られた未完了の利用者」だけ。ログインし直した既存の作家
  // (作家の状態が登録の途中でない = 使える・ログインし直し待ち・許可の取り消し)は消さない。判定が失敗(例外・false)したら消さず、戻り先へ戻すだけ。
  if (rollback && userId !== null && (await isRollbackTarget(userId))) {
    try {
      const admin = createAdminClient();
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) {
        // 巻き戻し失敗はログのみで redirect 続行(throw しない。spec §4 L188)。
        // SEC-2: token を含み得る値は出さない。code/status のみ。
        console.error(
          `[auth/callback] rollback deleteUser failed: stage=${stage} status=${error.status ?? "unknown"}`,
        );
      }
    } catch {
      // deleteUser 自体が例外(ネットワーク等)でも redirect は続行する。
      console.error(
        `[auth/callback] rollback deleteUser threw: stage=${stage}`,
      );
    }
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/login";
  redirectUrl.search = "";
  redirectUrl.searchParams.set("error", code);
  // 戻り先 cookie が安全な path なら /login に載せる(押し直しても next が残る。spec §19.3 の両方の帯)。
  // どの失敗でも cookie は消す。
  const loginNext = sanitizeNext(request.cookies.get(LOGIN_NEXT_COOKIE)?.value);
  if (loginNext !== null) redirectUrl.searchParams.set("next", loginNext);
  const response = NextResponse.redirect(redirectUrl);
  response.cookies.set(LOGIN_NEXT_COOKIE, "", { ...SHORT_COOKIE_OPTIONS, maxAge: 0 });
  return response;
}

/**
 * 退会の再確認の戻り(cookie `account-deletion-reauth` があるとき)。
 *
 * 通常のログインの Step2〜7 と巻き戻し(`failTo`)は **通らない**(再確認の失敗で既存の作家を消さない)。
 *
 * 1. 今のセッション(cookie)の `getUser()` で U を得る(無ければ U = なし)。
 * 2. verifier の cookie(固定の名前)から code_challenge を作り、U があれば nonce を「その challenge つきで」
 *    消費する(1 文の delete。開始の窓口が作ったフローの challenge と一致しなければ消費できない)。
 * 3. `?code=` があれば、U の有無・nonce の結果にかかわらず、今のセッションを替えない別 client(2 で読んだ
 *    verifier の cookie 1 つだけを渡す)で交換して
 *    利用者 X を得る(PKCE では IG から GoTrue へ戻った時点で GoTrue が利用者を作るため、交換しないと
 *    その人が分からず残る)。
 * 4. 成功 = U あり・nonce 消費済み・X = U・`?error=` なし のときだけ: X の新しいセッションを失効 →
 *    `deleteUser(U)` → トースト cookie → セッション cookie を消して `/` へ。
 * 5. 成功でないときに X があれば X のセッションを失効させる。X ≠ U で、X が「この交換で今できた
 *    未完了の利用者」のときだけ `deleteUser(X)`。U は消さない。
 * 6. 失敗: U があれば `account-deletion-reauth-failed` を付けて `/<U の url_slug>`、無ければ `/login`。
 * 7. どの結果でも `account-deletion-reauth` cookie は消す。
 *
 * SEC-2: nonce・code・token・id をログ・redirect URL に出さない。
 */
async function handleAccountDeletionReauthReturn(
  request: NextRequest,
  nonce: string,
): Promise<NextResponse> {
  const code = request.nextUrl.searchParams.get("code");
  const oauthError = request.nextUrl.searchParams.get("error");

  // 監視: 戻りの `?error=` のうち断り以外は、鳴らさない件数 `oauth_fail_return` に数える(通常のログインと同じ分け方)。
  // 行き先・cookie・削除の判定は変えない(記録の失敗は結果を変えない)。値は比べるだけで、ログ・URL に写さない。
  if (
    oauthError !== null &&
    classifyReturnError(oauthError, request.nextUrl.searchParams.get("error_code")) === "failure"
  ) {
    await recordOpsEvent("oauth_fail_return");
  }

  // 1. 今のセッションの利用者 U。
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null;
  let current: string | null = null;
  try {
    supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    current = user?.id ?? null;
  } catch {
    current = null;
  }

  // 2'. verifier の cookie(固定の名前)を 1 つ取り、そこから code_challenge を作る。nonce は、この challenge が
  //     開始の窓口が作ったフローの challenge と一致するときだけ消費できる。
  const verifierCookie = request.cookies.get(pkceVerifierCookieName())?.value ?? null;
  const challenge = codeChallengeFromVerifierCookie(verifierCookie);
  let consumed = false;
  if (current !== null && challenge !== null) {
    try {
      consumed = await consumeReauthNonce(current, nonce, challenge);
    } catch {
      consumed = false;
    }
  }

  // 3'. code の交換(cookie に書かない別 client。渡す cookie は 2' で読んだ verifier の 1 つだけ = 照合と交換で同じ verifier)。
  let exchanged: string | null = null;
  let exchangedToken: string | null = null;
  if (code !== null) {
    try {
      const result = await exchangeCodeWithoutSession(verifierCookie, code);
      if (result.error === null) {
        exchanged = result.data.user?.id ?? null;
        exchangedToken = result.data.session?.access_token ?? null;
      }
    } catch {
      exchanged = null;
    }
  }

  const revokeExchangedSession = async () => {
    if (exchangedToken === null) return;
    try {
      await createAdminClient().auth.admin.signOut(exchangedToken, "local");
    } catch {
      // 失効の失敗は続行する(deleteUser が走れば全セッションも消える)。
    }
  };
  const removeUser = async (id: string): Promise<boolean> => {
    try {
      const { error } = await createAdminClient().auth.admin.deleteUser(id);
      return error === null;
    } catch {
      return false;
    }
  };

  // 4./5. 判定と後始末。
  const verified =
    current !== null && consumed && exchanged !== null && exchanged === current && oauthError === null;
  let deleted = false;
  if (verified && current !== null) {
    await revokeExchangedSession();
    deleted = await removeUser(current);
  } else if (exchanged !== null) {
    await revokeExchangedSession();
    if (exchanged !== current && (await isUncommittedUser(exchanged))) {
      await removeUser(exchanged);
    }
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.search = "";

  let response: NextResponse;
  if (deleted) {
    redirectUrl.pathname = "/";
    response = NextResponse.redirect(redirectUrl);
    response.cookies.set(DELETION_TOAST_COOKIE, "1", {
      ...SHORT_COOKIE_OPTIONS,
      maxAge: DELETION_TOAST_MAX_AGE_SECONDS,
    });
    // 削除した利用者のセッション cookie を消す。
    for (const { name } of request.cookies.getAll()) {
      if (name.startsWith("sb-")) {
        response.cookies.set(name, "", { ...SHORT_COOKIE_OPTIONS, maxAge: 0 });
      }
    }
  } else if (current !== null) {
    let slug: string | null = null;
    try {
      const { data } = await supabase!
        .schema("private")
        .from("profiles")
        .select("url_slug")
        .eq("id", current)
        .maybeSingle();
      slug = data?.url_slug ?? null;
    } catch {
      slug = null;
    }
    if (slug !== null) {
      redirectUrl.pathname = `/${slug}`;
      response = NextResponse.redirect(redirectUrl);
      response.cookies.set(REAUTH_FAILED_COOKIE, "1", {
        ...SHORT_COOKIE_OPTIONS,
        maxAge: REAUTH_FAILED_MAX_AGE_SECONDS,
      });
    } else {
      redirectUrl.pathname = "/login";
      response = NextResponse.redirect(redirectUrl);
    }
  } else {
    redirectUrl.pathname = "/login";
    response = NextResponse.redirect(redirectUrl);
  }

  // 7. 再確認の cookie はどの結果でも消す。
  response.cookies.set(REAUTH_COOKIE, "", { ...SHORT_COOKIE_OPTIONS, maxAge: 0 });
  return response;
}

/**
 * GET /auth/callback
 *
 * route の外まで抜けた例外(= 5xx)は `callback_exception` に数えて、同じ例外を投げ直す。
 * 内側の `catch` が畳んだ例外は `failTo(…, "unexpected")` が数える。
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    return await handleCallback(request);
  } catch (caught) {
    await recordOpsEvent("callback_exception");
    throw caught;
  }
}

/**
 * GET /auth/callback の本体。
 *
 * Next.js 16.2.6 では Route Handler は Web `Request`/`NextRequest` を使う。
 * cookie への書き戻しは createClient()(@supabase/ssr)が `next/headers` の cookies()
 * 経由で行う(Route Handler は cookie 書き込み可)。
 */
async function handleCallback(request: NextRequest): Promise<NextResponse> {
  // Step1: ?code= / ?error= 受領。
  const code = request.nextUrl.searchParams.get("code");
  const oauthError = request.nextUrl.searchParams.get("error");
  // 戻り先: `?next=` があればそれ、無ければ開始の窓口が置いた cookie `login-next`。どちらも decideAuthedRedirect が
  // sanitizeNext を通す。再確認の枝(下)は next を読まない。
  const next = request.nextUrl.searchParams.get("next") ?? request.cookies.get(LOGIN_NEXT_COOKIE)?.value ?? null;

  // 退会の再確認の戻り(cookie の有無だけで判定)。通常のログインの処理と巻き戻しは通らない。
  const reauthNonce = request.cookies.get(REAUTH_COOKIE)?.value;
  if (reauthNonce !== undefined) {
    return handleAccountDeletionReauthReturn(request, reauthNonce);
  }

  // 戻りの ?error=(Step2 未到達、user 未作成)。Instagram の断り(`access_denied` で `error_code` 無し)だけが
  // キャンセルの文になる。GoTrue が途中の失敗(UserInfo の失敗など)を返した物は、汎用の失敗の文で、
  // 鳴らさない件数に数える。
  if (oauthError !== null) {
    const kind = classifyReturnError(oauthError, request.nextUrl.searchParams.get("error_code"));
    return failTo(request, kind === "denied" ? "oauth_denied" : "return_error", null);
  }
  if (code === null) {
    // code も error も無い不正アクセス。state_mismatch 相当(user 未確立)で扱う。
    return failTo(request, "state_mismatch", null);
  }
  // 監視: 制御文字や表示できない文字を含む code は、GoTrue が 500 を返し(NUL で実測)、
  // oauth_fail_server に数えられてしまう。GoTrue の code は UUID の文字列なので、
  // 表示できる ASCII 以外を含む code は交換に送らず、数えずに同じ戻り先へ返す。
  if (!/^[\x21-\x7e]{1,512}$/.test(code)) {
    return failTo(request, "state_mismatch", null, null);
  }

  // この時点までで作成済の user.id を追跡(巻き戻し対象)。Step2 成功で確定。
  let userId: string | null = null;

  try {
    const supabase = await createClient();

    // Step2: code → session(cookie 自動設定)。anon + cookie 経路(Service Role 不可)。
    const exchange = await supabase.auth.exchangeCodeForSession(code);
    if (exchange.error !== null) {
      // exchangeCodeForSession 400 = state 不一致 / supabase/auth#2519(spec §4 L186)。
      // user は未確立とみなす(交換失敗のため session 無し)。監視では、Supabase の認証側の障害(5xx・通信の失敗)を
      // oauth_fail_server、外から起こせる失敗(4xx など)を oauth_fail_exchange に分けて数える(戻り先は同じ)。
      return failTo(request, "state_mismatch", null, classifyExchangeError(exchange.error));
    }
    userId = exchange.data.user?.id ?? null;

    // Step3: getSession() で provider_token(IG short-lived)取得。
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const providerToken = session?.provider_token ?? null;
    if (providerToken === null) {
      // Step3 失敗でも巻き戻す(token_exchange_failed / rollback=true)。
      // 監視: OAuth の戻りでない code(メールの付け替えなど。作家が自分で作れる)は数えない。
      return failTo(
        request,
        "provider_token_missing",
        userId,
        isOAuthSession(session?.access_token) ? "oauth_fail_server" : null,
      );
    }

    // Step4: IG Long-Lived 交換(short → 60 日)。SSRF 防御は buildLongLivedExchangeUrl 側。
    // SEC-2: 交換 URL(token/secret 含む)も応答生ボディもログしない。
    const exchangeUrl = buildLongLivedExchangeUrl(
      providerToken,
      env.INSTAGRAM_APP_SECRET,
    );
    let longLived: { token: string; expiresAt: Date };
    try {
      const igResponse = await fetch(exchangeUrl, {
        method: "GET",
        // 3xx を追従しない(client secret 付きの発信先を固定ホストの外へ出さない。spec §12)。
        // 3xx は下の !igResponse.ok で long_lived_exchange に畳まれる。
        redirect: "manual",
        signal: AbortSignal.timeout(LONG_LIVED_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!igResponse.ok) {
        return failTo(request, "long_lived_exchange", userId);
      }
      let igJson: unknown;
      try {
        igJson = await igResponse.json();
      } catch {
        // 非 JSON 応答(生ボディはログしない)。
        return failTo(request, "long_lived_exchange", userId);
      }
      const parsed = parseLongLivedResponse(igJson);
      if ("error" in parsed) {
        return failTo(request, "long_lived_exchange", userId);
      }
      longLived = parsed;
    } catch {
      // ネットワーク失敗・タイムアウト等。例外 message は token を含み得るため伝播させない。
      return failTo(request, "long_lived_exchange", userId);
    }

    if (userId === null) {
      // 通常ここには来ない(Step2 成功で userId 確定)が、型・防御として profile_lookup 扱い。
      return failTo(request, "profile_lookup", null);
    }

    // Step5: set_instagram_token_on_login を Service Role で呼出(profiles を lock → 許可し直した時刻を記録 →
    // Vault 保存 + instagram_tokens upsert)。
    // private スキーマの SECURITY DEFINER 関数。引数順は spec §4 L182:
    //   (profile_id, long_lived, 'long_lived', expires_at)。
    const admin = createAdminClient();
    const setTokenResult = await admin
      .schema("private")
      .rpc("set_instagram_token_on_login", {
        p_profile_id: userId,
        p_token: longLived.token,
        p_token_type: "long_lived",
        p_expires_at: longLived.expiresAt.toISOString(),
      });
    if (setTokenResult.error !== null) {
      // SEC-2: error.message は token を含まない想定だが、安全側に code のみログ。
      console.error(
        `[auth/callback] set_instagram_token_on_login failed: code=${setTokenResult.error.code ?? "unknown"}`,
      );
      return failTo(request, "profile_lookup", userId);
    }

    // Step6: 本人セッション(authenticated)で profiles から display_name + url_slug 取得。
    // 実機で確認: service_role は最小権限設計により本 lookup に
    // 必要な display_name の SELECT GRANT を持たず、Service Role 直参照は 42501 になる
    // (PostgREST ログで確認。※他用途の列限定 GRANT は 20260612000000 で付与済だが
    // display_name は非付与のまま)。authenticated は private.profiles の SELECT GRANT +
    // 本人行 RLS を持つため、exchangeCodeForSession で確立した本人セッションで
    // 自分の display_name / url_slug を参照するのが設計どおり成立する経路。
    // Step6 用に service_role へ GRANT を足す案は最小権限設計に反するため不採用。
    const profileResult = await supabase
      .schema("private")
      .from("profiles")
      .select("display_name, url_slug")
      .eq("id", userId)
      .single();
    if (profileResult.error !== null || profileResult.data === null) {
      console.error(
        `[auth/callback] profile lookup failed: code=${profileResult.error?.code ?? "no-row"}`,
      );
      return failTo(request, "profile_lookup", userId);
    }

    // Step7: redirect 先決定(display_name/url_slug/next を decideAuthedRedirect に委譲)。
    const to = decideAuthedRedirect({
      displayName: profileResult.data.display_name,
      urlSlug: profileResult.data.url_slug,
      next,
    });

    const redirectUrl = request.nextUrl.clone();
    const [pathPart, searchPart] = to.split("?", 2);
    redirectUrl.pathname = pathPart ?? to;
    redirectUrl.search = searchPart !== undefined ? `?${searchPart}` : "";
    await recordOpsEvent("oauth_ok");
    const response = NextResponse.redirect(redirectUrl);
    // 戻り先 cookie は使い終わったので消す。
    response.cookies.set(LOGIN_NEXT_COOKIE, "", { ...SHORT_COOKIE_OPTIONS, maxAge: 0 });
    return response;
  } catch (caught) {
    // 想定外例外。可能なら巻き戻す(userId 確立済なら deleteUser)。
    // SEC-2: caught(message に token を含み得る)はログ・露出しない。
    void caught;
    return failTo(request, "unexpected", userId);
  }
}
