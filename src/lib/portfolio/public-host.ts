/**
 * `APP_PUBLIC_URL`(例 `https://mossgrid.app`)から表示用 host を作る純関数。
 *
 * ポートがあれば含める(`localhost:3100`)。env は読まない(呼出側が渡す)ため
 * `server-only` は付けない。コードにドメイン名を持たない方針(spec §1)。
 */
export function publicHostOf(url: string): string {
  return new URL(url).host;
}
