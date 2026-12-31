/**
 * 認証ゲートウェイの純粋ロジック。
 *
 * 副作用ゼロ・依存ゼロ(env / Supabase / DB / NextRequest に非依存)。
 * `supabase/functions/instagram-userinfo/index.ts` の DI スタイルを踏襲し、HTTP / cookie / redirect の発行は呼び出し側
 * (middleware / Route Handler)の責務とする。本モジュールは「どう判断するか」のみを担う。
 *
 * 正本:
 * - path × auth マトリクス: spec §4 L200-206。
 * - OAuth callback 成功/失敗パス: spec §4 L174-188。
 * - IG Long-Lived 交換: spec §4 L181 / §5。
 *
 * SEC-2: 本モジュールは token を引数に取らない関数では token に触れない。
 * Long-Lived 交換系(`buildLongLivedExchangeUrl` / `parseLongLivedResponse`)は token を
 * 扱うが、戻り値・例外・ログのいずれにも token を露出させない設計とする。
 */

import { extractAuthClaims } from "./claims";

// ---------------------------------------------------------------------------
// sanitizeNext — open redirect 防御
// ---------------------------------------------------------------------------

/**
 * `?next=` の値を検証し、安全な相対パスのみを通す純粋関数(open redirect 防御)。
 *
 * 許可条件(spec §4 L206「absolute path のみ」):
 * - 先頭が `/` で始まる。
 * - `//`(プロトコル相対 URL = 外部誘導)で始まらない。
 * - `/\`(バックスラッシュ。一部ブラウザが `//` 相当に解釈)で始まらない。
 *
 * 拒否例: `//evil.com` / `https://evil` / `http://x` / `\evil` / `/\evil` / null / `""`。
 *
 * @param next 検証対象(URL クエリ由来の任意文字列、または null)。
 * @returns 安全な相対パス、または不正時 null。
 */
export function sanitizeNext(next: string | null | undefined): string | null {
  if (next === null || next === undefined || next === "") return null;

  // 先頭は必ず `/`。`//` と `/\` は外部誘導になり得るため拒否。
  if (next[0] !== "/") return null;
  if (next.startsWith("//")) return null;
  if (next.startsWith("/\\")) return null;

  // バックスラッシュ始まり(`\evil`)は上の `/` 始まり要件で既に弾かれるが、明示しておく。
  if (next.startsWith("\\")) return null;

  return next;
}

// ---------------------------------------------------------------------------
// decideRedirect — middleware の path × auth マトリクス(spec §4 L200-206)
// ---------------------------------------------------------------------------

/**
 * middleware ガード判断の入力。
 *
 * - `method`: `request.method`。画面の移動(GET / HEAD)だけを振り分ける。
 * - `pathname`: `request.nextUrl.pathname`(クエリ・ホストを含まない path のみ)。
 * - `isAuthenticated`: `getUser()` がユーザーを返したか(= 非 anon)。
 * - `claims`: `getClaims()` の `data.claims`(unknown。{@link extractAuthClaims} で正規化)。
 */
export interface DecideRedirectInput {
  method: string;
  pathname: string;
  isAuthenticated: boolean;
  claims: unknown;
}

/** middleware ガードの判断結果(通過 or redirect 先)。 */
export type RedirectDecision =
  | { type: "pass" }
  | { type: "redirect"; to: string };

/** `/login` `/signup`: 認証済の遷移先(display_name 状態で分岐)。 */
const AUTH_ENTRY_PATHS = new Set(["/login", "/signup"]);

/**
 * 常時通過するパス(spec §4 L204、user 状態に依らず素通し)。
 * `/api/*` と `/auth/callback` はプレフィックス判定で別途扱う。
 */
const ALWAYS_PASS_EXACT = new Set([
  "/",
  "/terms",
  "/privacy",
  "/deletion-status",
]);

/**
 * 認証済ユーザーの「正しい居場所」を返す。
 * - display_name 未設定 → `/setup`。
 * - display_name 設定済 & slug 有 → `/<slug>`。
 * - display_name 設定済 & slug 空 → `/setup`(整合性違反の最終フォールバック、spec §4 L206)。
 */
function authedHome(displayNameSet: boolean, urlSlug: string): string {
  if (!displayNameSet) return "/setup";
  if (urlSlug === "") return "/setup";
  return `/${urlSlug}`;
}

/**
 * path × auth マトリクス(spec §4 L200-206 正本)に基づき、通過 or redirect を判断する。
 *
 * | path | anon | display_name_set=false | display_name_set=true |
 * |---|---|---|---|
 * | `/login` `/signup` | 通過 | `/setup` | `/<slug>` |
 * | `/setup` | `/login?next=/setup` | 通過 | `/<slug>` |
 * | `/` `/[slug]` `/[slug]/about` `/[slug]/contact` `/terms` `/privacy` `/api/*` `/auth/callback` `/deletion-status` | 通過 | 通過 | 通過 |
 *
 * 未列挙 path は安全側に「通過」とする(本マトリクスは保護対象を列挙する allowlist 型で、
 * 未知 path をブロックしない方針。保護が要る path は明示追加する)。
 *
 * @param input {@link DecideRedirectInput}。
 * @returns 通過なら `{type:'pass'}`、リダイレクトなら `{type:'redirect', to}`。
 */
export function decideRedirect(input: DecideRedirectInput): RedirectDecision {
  const { pathname, isAuthenticated } = input;
  const { displayNameSet, urlSlug } = extractAuthClaims(input.claims);

  // --- 振り分けは画面の移動(GET / HEAD)だけ -----------------
  // Server Action は使われた route への POST。ここで 307 にすると Action が実行されない
  // (初期設定の submitSetup 2 回目・連絡先 OTP)。POST の認可は各 Action の getUser() + RLS が持つ
  // (Next.js proxy 文書「Server Function の中で認証と認可を確かめる」/ spec §4・§12)。
  if (input.method !== "GET" && input.method !== "HEAD") {
    return { type: "pass" };
  }

  // --- 常時通過パス(user 状態に依らない) -------------------------------
  if (
    ALWAYS_PASS_EXACT.has(pathname) ||
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/auth/callback"
  ) {
    return { type: "pass" };
  }

  // --- /login /signup --------------------------------------------------
  if (AUTH_ENTRY_PATHS.has(pathname)) {
    if (!isAuthenticated) return { type: "pass" };
    // 認証済はエントリ画面に留まらせず、正しい居場所へ送る。
    return { type: "redirect", to: authedHome(displayNameSet, urlSlug) };
  }

  // --- /setup ----------------------------------------------------------
  if (pathname === "/setup") {
    if (!isAuthenticated) {
      // 未認証は /login へ。元の行き先(/setup)を next で保持。
      return { type: "redirect", to: "/login?next=/setup" };
    }
    if (!displayNameSet) return { type: "pass" };
    // 既に display_name 設定済なら setup 不要 → 居場所へ。
    return { type: "redirect", to: authedHome(displayNameSet, urlSlug) };
  }

  // --- 未列挙 path -----------------------------------------------------
  // allowlist 型マトリクスの方針に従い、保護対象として列挙していない path は通過。
  return { type: "pass" };
}

// ---------------------------------------------------------------------------
// classifyCallbackError — OAuth callback の失敗分類(spec §4 L186-188)
// ---------------------------------------------------------------------------

/**
 * callback の失敗 stage。各 stage を 5 エラーコードと巻き戻し要否に写像する。
 *
 * - `oauth_denied`: ユーザーが IG 認可を拒否(`?error=access_denied` で `error_code` 無し。Step1 前)。
 * - `return_error`: 戻りの `?error=` のうち、断り以外(GoTrue が途中の失敗を返した物。Step1 前)。
 * - `state_mismatch`: `exchangeCodeForSession` が 400(state 不一致 / supabase/auth#2519)。Step2。
 * - `provider_token_missing`: `getSession()` に `provider_token` が無い。Step3。
 * - `long_lived_exchange`: IG Long-Lived 交換失敗。Step4。
 * - `profile_lookup`: `set_instagram_token` / profiles 取得失敗。Step5〜6。
 * - `unexpected`: 想定外例外。
 */
export type CallbackStage =
  | "oauth_denied"
  | "return_error"
  | "state_mismatch"
  | "provider_token_missing"
  | "long_lived_exchange"
  | "profile_lookup"
  | "unexpected";

/** callback 失敗時に `/login?error=<code>` で返す 5 エラーコード(spec §4 L186)。 */
export type CallbackErrorCode =
  | "oauth_denied"
  | "oauth_state_mismatch"
  | "token_exchange_failed"
  | "profile_lookup_failed"
  | "unexpected";

/** {@link classifyCallbackError} の追加文脈。 */
export interface ClassifyCallbackContext {
  /**
   * Step2 で `auth.users` が既に作成済か(= `user.id` を取得済か)。
   * `unexpected` の巻き戻し要否判断に用いる(spec §4 L186「可能なら deleteUser」)。
   */
  hasUserId: boolean;
}

/** {@link classifyCallbackError} の結果: redirect 用 code + 巻き戻し要否。 */
export interface CallbackErrorClassification {
  code: CallbackErrorCode;
  rollback: boolean;
}

/**
 * callback 失敗 stage を、`/login?error=<code>` の code と `deleteUser` 巻き戻し要否に
 * 写像する純粋関数。
 *
 * 巻き戻しの正本は spec §4 L186-188(Step4〜6 失敗時に巻き戻し)だが、**設計判断**で
 * Step3(`provider_token` 欠落)も巻き戻し対象に拡張する:
 *   spec §4 の Step4〜6 を、Step3 含む「IG 連携未完了」全般に拡張する(孤児 auth.users 防止)。
 *   Step2 で auth.users は作成済のため、Step3 で打ち切ると
 *   IG token を持たない孤児 user が残る。これを防ぐため Step3 も rollback=true とする。
 *   error code は `token_exchange_failed`(provider_token 欠落は token 取得失敗クラス)。
 *
 * 写像:
 * - `oauth_denied`             → `oauth_denied` / rollback=false(Step2 未到達、user 未作成)。
 * - `return_error`            → `unexpected` / rollback=false(Step2 未到達、user 未作成。承認済みの汎用の文)。
 * - `state_mismatch`          → `oauth_state_mismatch` / rollback=false(交換失敗、user 未確定)。
 * - `provider_token_missing`  → `token_exchange_failed` / rollback=true。
 * - `long_lived_exchange`     → `token_exchange_failed` / rollback=true(Step4)。
 * - `profile_lookup`          → `profile_lookup_failed` / rollback=true(Step5〜6)。
 * - `unexpected`              → `unexpected` / rollback = hasUserId(user 作成済なら巻き戻す)。
 *
 * @param stage 失敗が起きた段階。
 * @param context user 作成済か等の文脈(`unexpected` の巻き戻し判断に使用)。
 */
export function classifyCallbackError(
  stage: CallbackStage,
  context: ClassifyCallbackContext,
): CallbackErrorClassification {
  switch (stage) {
    case "oauth_denied":
      return { code: "oauth_denied", rollback: false };
    case "return_error":
      // 戻りの `?error=` のうち断り以外。user は未確立なので巻き戻さない(hasUserId は見ない)。
      return { code: "unexpected", rollback: false };
    case "state_mismatch":
      return { code: "oauth_state_mismatch", rollback: false };
    case "provider_token_missing":
      // Step3 失敗でも孤児 auth.users を残さない(token 取得失敗クラス)。
      return { code: "token_exchange_failed", rollback: true };
    case "long_lived_exchange":
      return { code: "token_exchange_failed", rollback: true };
    case "profile_lookup":
      return { code: "profile_lookup_failed", rollback: true };
    case "unexpected":
      return { code: "unexpected", rollback: context.hasUserId };
  }
}

// ---------------------------------------------------------------------------
// classifyReturnError — 戻りの `?error=` の分け方
// ---------------------------------------------------------------------------

/** 戻りの `?error=` の分類。`denied` = 利用者が Instagram の認可を断った。`failure` = それ以外。 */
export type ReturnErrorKind = "denied" | "failure";

/**
 * 戻りの `?error=` を「断り」と「戻りの失敗」に分ける純粋関数。
 *
 * 断り: `error` が `access_denied` と完全に一致し、`error_code` が無いか空。
 * 戻りの失敗: それ以外の全部(`server_error` など・空の値・大文字小文字や空白の違い・
 * `access_denied` で `error_code` つき)。
 *
 * 根拠: GoTrue(supabase/auth の `getErrorQueryString`)は、`signup_disabled`・`user_banned` などを
 * `error=access_denied` で返すが、その場合は必ず `error_code` を付ける。Instagram の断りは
 * `OAuthError` として `error=access_denied` のまま通り、`error_code` は付かない。
 *
 * 値は比べるだけで、ログ・件数・戻り先の URL に写さない。
 *
 * @param error `?error=` の値(無ければ null)。
 * @param errorCode `?error_code=` の値(無ければ null)。
 */
export function classifyReturnError(
  error: string | null,
  errorCode: string | null,
): ReturnErrorKind {
  if (error === "access_denied" && (errorCode === null || errorCode === "")) {
    return "denied";
  }
  return "failure";
}

// ---------------------------------------------------------------------------
// decideAuthedRedirect — Step7 の成功時 redirect 先(spec §4 L184)
// ---------------------------------------------------------------------------

/** {@link decideAuthedRedirect} の入力。 */
export interface DecideAuthedRedirectInput {
  /** `private.profiles.display_name`(NULL なら未設定)。 */
  displayName: string | null;
  /** `private.profiles.url_slug`(未設定なら NULL / 空文字)。 */
  urlSlug: string | null;
  /** callback で受領した `?next=`(検証前の生値、未指定可)。 */
  next?: string | null;
}

/**
 * callback 成功パス Step7 の redirect 先を決める純粋関数(spec §4 L184)。
 *
 * 基本分岐:
 * - `display_name IS NULL` → `/setup`(セットアップ未完了)。
 * - `display_name` 有 & `url_slug` 有 → `/<slug>`。
 * - `display_name` 有 & `url_slug` 空/NULL → `/setup`(整合性違反の防御フォールバック)。
 *
 * `?next=` 上書き(spec §4 L184「`?next=` 受領時は検証後上書き」):
 * - {@link sanitizeNext} を通った安全な相対パスのみ採用。
 * - **ただしセットアップ未完了(display_name=NULL or slug 空)では next を無視する**:
 *   未セットアップのまま任意ページへ送ると middleware が再び `/setup` へ戻し、
 *   かつ setup を飛ばす経路を与えないため。next 上書きは「正規の居場所がある=
 *   セットアップ済」場合に限る。
 *
 * @param input {@link DecideAuthedRedirectInput}。
 * @returns redirect 先の相対パス。
 */
export function decideAuthedRedirect(input: DecideAuthedRedirectInput): string {
  const { displayName, urlSlug } = input;

  // セットアップ未完了 → /setup(next で飛ばさせない)。
  if (displayName === null) return "/setup";
  if (urlSlug === null || urlSlug === "") return "/setup";

  // セットアップ済: next が有効なら上書き、なければ自身のポートフォリオへ。
  const safeNext = sanitizeNext(input.next);
  if (safeNext !== null) return safeNext;

  return `/${urlSlug}`;
}

// ---------------------------------------------------------------------------
// IG Long-Lived 交換(spec §4 L181 / §5)
// ---------------------------------------------------------------------------

/**
 * Long-Lived 交換ホスト。spec §5(L228)由来の `graph.instagram.com`。
 *
 * 確定(工程6 層1 Step7・2026-06-11 の実ログイン): ホスト・パス・応答形状は実際のログインで確かめ済み
 *   (短期 token → 60 日 token 交換。spec §16 #2・#3)。spec §4 L181 は path を `/access_token` と記す。
 */
const LONG_LIVED_EXCHANGE_HOST = "https://graph.instagram.com";

/**
 * IG Long-Lived token 交換 URL を組み立てる純粋関数(spec §4 L181)。
 *
 * SSRF 防御(`supabase/functions/instagram-userinfo/index.ts` と同方針):ホスト・パス・固定 query はリテラル固定。
 * リクエスト由来の動的値で**ホストを組み立てない**。`client_secret`(app secret)と
 * `access_token`(short-lived)のみを query param に付与する。
 *
 * SEC-2: 本関数は URL 文字列を返すが、呼び出し側はこの URL(token / secret を含む)を
 * ログ出力してはならない(`supabase/functions/instagram-userinfo/index.ts` と同じ不変条件)。本関数自身はログしない。
 *
 * @param shortToken `getSession()` の `provider_token`(IG short-lived)。
 * @param appSecret `INSTAGRAM_APP_SECRET`(`@/lib/env` 経由のみ)。
 * @returns 交換先 URL 文字列。
 */
export function buildLongLivedExchangeUrl(
  shortToken: string,
  appSecret: string,
): string {
  const url = new URL("/access_token", LONG_LIVED_EXCHANGE_HOST);
  url.searchParams.set("grant_type", "ig_exchange_token");
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("access_token", shortToken);
  return url.toString();
}

/** Long-Lived 交換成功時の抽出結果(token 本体 + 失効時刻)。 */
export interface LongLivedToken {
  token: string;
  expiresAt: Date;
}

/**
 * IG Long-Lived 交換応答(JSON)を検証し、`access_token` と失効時刻を抽出する純粋関数。
 *
 * 期待形状(spec §5 / IG 仕様、実際のログインで最終確認):
 *   `{ "access_token": "<long>", "token_type": "bearer", "expires_in": <秒数> }`。
 * - `access_token` が非空文字列、かつ `expires_in` が有限の正数のときのみ成功。
 * - `expiresAt` は「現在時刻 + expires_in 秒」。基準時刻は DI 可能(テスト決定性)。
 *
 * `any` を使わず `unknown` + 型ガードで検証する。型不一致・欠如・非 JSON 由来の値は
 * すべて `{ error: true }` に畳む(呼び出し側で `token_exchange_failed` に写像)。
 *
 * SEC-2: 失敗時に token / 生 JSON を戻り値やログに載せない(`{ error: true }` のみ)。
 *
 * @param json 応答 JSON(`response.json()` の結果。unknown として受ける)。
 * @param now 失効時刻計算の基準(省略時 `new Date()`。テストで固定可)。
 * @returns 成功時 {@link LongLivedToken}、失敗時 `{ error: true }`。
 */
export function parseLongLivedResponse(
  json: unknown,
  now: Date = new Date(),
): LongLivedToken | { error: true } {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return { error: true };
  }

  const record = json as Record<string, unknown>;

  const token = record["access_token"];
  if (typeof token !== "string" || token.length === 0) {
    return { error: true };
  }

  const expiresIn = record["expires_in"];
  if (typeof expiresIn !== "number" || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    return { error: true };
  }

  const expiresAt = new Date(now.getTime() + expiresIn * 1000);
  return { token, expiresAt };
}

// ---------------------------------------------------------------------------
// withWebLinkFragment — 認可の URL を iPhone のアプリに渡さない印
// ---------------------------------------------------------------------------

/**
 * Instagram の認可へ向かう URL の末尾に `#weblink` を付ける(元の fragment があれば置き換える)。
 *
 * 付けないと、Instagram のアプリを入れた iPhone では認可の URL がアプリで開かれ、ログインできない。
 * アプリの対応表は、fragment が `weblink` の URL をアプリに渡さない。
 * fragment はサーバへ送られず、Location に fragment が無い転送ではブラウザが次の URL へ引き継ぐので、
 * 認証サーバを経由しても、Instagram の URL に付いたまま届く。
 */
export function withWebLinkFragment(authorizeUrl: string): string {
  const url = new URL(authorizeUrl);
  url.hash = "weblink";
  return url.href;
}
