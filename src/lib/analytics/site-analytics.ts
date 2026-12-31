// 案内ページの訪問の計測(spec §19.3・§12)。定数と純粋関数だけを持つ。

/** 計測の宛先(GA4 の測定 ID。公開される値)。 */
export const GA_MEASUREMENT_ID = "G-FPQVX58EZC";

/** 計測する案内ページ。ポリシー第 1 条の 6 つと同じ。 */
export const PUBLIC_PAGES: ReadonlyArray<string> = [
  "/",
  "/signup",
  "/login",
  "/terms",
  "/privacy",
  "/commercial-transactions",
];

/** 計測するのは本番だけ。 */
export const analyticsEnabled = (vercelEnv: string | undefined): boolean => vercelEnv === "production";

/** 送ってよい形の URL。query は `utm_` で始まる値だけを残し、`#` は落とす。 */
export function pageLocation(href: string): string {
  const url = new URL(href);
  const kept = new URLSearchParams([...url.searchParams].filter(([key]) => key.startsWith("utm_"))).toString();
  return `${url.origin}${url.pathname}${kept && `?${kept}`}`;
}

/** 送ってよい形の来訪元。外のサイトはそのまま、案内ページは上の形、それ以外の自分のページは空。 */
export function pageReferrer(referrer: string, origin: string): string {
  if (!referrer) return "";
  const url = new URL(referrer);
  if (url.origin !== origin) return referrer;
  return PUBLIC_PAGES.includes(url.pathname) ? pageLocation(referrer) : "";
}
