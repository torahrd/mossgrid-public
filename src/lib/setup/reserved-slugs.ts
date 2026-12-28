/**
 * 公開 slug と衝突する静的ルート名・メタデータファイル名。
 * 作家の URL に使える字だけの名前は必ずここへ追加する。robots.txt、sitemap.xml、opengraph-image も先に予約する。
 * DB の写しは supabase/migrations/20260922000000_is_slug_available_reserved_words.sql。
 * 語を追加するときは新規 additive migration も作り、reserved-slugs.test.ts で集合一致を確かめる。
 */
export const RESERVED_SLUGS = [
  "login", "signup", "setup", "terms", "privacy", "deletion-status",
  "api", "auth", "portfolio", "_next", "favicon.ico", "robots.txt",
  "sitemap.xml", "opengraph-image", "icon", "apple-icon",
  "twitter-image", "manifest.webmanifest",
] as const;

const reserved = new Set<string>(RESERVED_SLUGS);

/** normalizeSlug 済みの値を受け取る。 */
export function isReservedSlug(normalized: string): boolean {
  return reserved.has(normalized);
}
