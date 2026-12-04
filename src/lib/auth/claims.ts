/**
 * JWT custom claim のキー定数と抽出ヘルパ。
 *
 * Custom Access Token Hook(`private.custom_access_token_hook`、schema L714-738)が
 * JWT に埋め込む 2 つの custom claim:
 * - `display_name_set`(boolean): `display_name IS NOT NULL`(schema L731-732)。
 * - `url_slug`(string): `coalesce(url_slug::text, '')`(schema L733-734、空文字フォールバック)。
 *
 * middleware / callback は claim の参照に**必ず本モジュールの定数経由**でアクセスし、
 * 文字列リテラルの散在を防ぐ(契約 §6: claim 定数経由)。
 *
 * 本モジュールは副作用ゼロ・依存ゼロの純粋ロジック(`@supabase/ssr` の型にも依存しない)。
 * `getClaims()` の戻り(`claims` は緩い `Record<string, unknown>` 相当の JWT payload)から
 * 型ガードで安全に値を取り出す。`any` を使わず `unknown` + 型ガードで検証する。
 */

/** `display_name_set` claim のキー(schema L731)。 */
export const CLAIM_DISPLAY_NAME_SET = "display_name_set" as const;

/** `url_slug` claim のキー(schema L733)。 */
export const CLAIM_URL_SLUG = "url_slug" as const;

/**
 * middleware / callback が認証ガードに使う、JWT から抽出した最小の認証状態。
 *
 * - `displayNameSet`: セットアップ完了済か(`display_name IS NOT NULL`)。
 * - `urlSlug`: 確定済 slug。未確定や Hook の空文字フォールバック時は `""`。
 */
export interface AuthClaims {
  displayNameSet: boolean;
  urlSlug: string;
}

/**
 * `getClaims()` が返した `claims`(JWT payload。`unknown` として扱う)から
 * `display_name_set` / `url_slug` を型安全に抽出する純粋関数。
 *
 * Hook は両 claim を常に埋め込むが(schema L731-734)、JWT が Hook 適用前/欠損の
 * 場合に備え、型不一致・欠如は防御的に既定値へ畳む:
 * - `display_name_set` が boolean でなければ `false`。
 * - `url_slug` が string でなければ `""`。
 *
 * @param claims `getClaims()` の `data.claims`(または任意の unknown)。
 * @returns 正規化済みの {@link AuthClaims}。`claims` が非オブジェクトでも既定値を返す。
 */
export function extractAuthClaims(claims: unknown): AuthClaims {
  if (typeof claims !== "object" || claims === null || Array.isArray(claims)) {
    return { displayNameSet: false, urlSlug: "" };
  }

  const record = claims as Record<string, unknown>;

  const displayNameSetRaw = record[CLAIM_DISPLAY_NAME_SET];
  const displayNameSet =
    typeof displayNameSetRaw === "boolean" ? displayNameSetRaw : false;

  const urlSlugRaw = record[CLAIM_URL_SLUG];
  const urlSlug = typeof urlSlugRaw === "string" ? urlSlugRaw : "";

  return { displayNameSet, urlSlug };
}
