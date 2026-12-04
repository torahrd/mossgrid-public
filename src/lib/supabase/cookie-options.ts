/**
 * セッション cookie(`sb-*-auth-token*`)の属性。
 *
 * - `httpOnly: true`: ページの JavaScript(XSS を含む)からセッションを読ませない。
 *   `@supabase/ssr` の既定は `httpOnly: false`(ブラウザ client が読む前提)。この製品はブラウザ側の
 *   Supabase client を使わない(`client.ts` はどこからも import されない)ので閉じてよい。
 * - `secure: true`: 最初の `http://` の要求でセッションが平文で流れるのを防ぐ。環境で切り替えない
 *   (本番と違う設定を測ることになる)。
 * - `sameSite: "lax"`・`path: "/"`: 既定どおり(OAuth の戻りの top-level 遷移で cookie が届く)。
 *
 * `createServerClient` を呼ぶ 3 か所(server.ts の `createClient`・`src/proxy.ts`・
 * `src/lib/supabase/middleware.ts`)の `cookieOptions` に同じ値を渡す。`@supabase/ssr` は
 * `{...既定, ...cookieOptions}` で書く(`dist/main/cookies.js`)。maxAge は既定(400 日)のまま。
 */
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;
