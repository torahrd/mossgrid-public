/**
 * 包括 CSP の組み立て。
 *
 * `src/proxy.ts` が request ごとに nonce を作り、この純関数で組んだポリシーを request(Next が
 * 描画中に nonce を読む)と応答の両方へ付ける。`next.config.ts` には CSP を置かない(2 本並ぶのを避ける)。
 *
 * 要点(根拠は docs/specification.md §12):
 * - script-src は nonce + 'strict-dynamic'。'unsafe-inline' は入れない。
 * - style-src は 'self' 'unsafe-inline'(nonce にすると同ディレクティブの 'unsafe-inline' が無視され、
 *   React の SSR の style 属性が止まる)。
 * - media-src は img-src と同じ IG CDN(動画の再生)。'self' は default-src の既存範囲を保つため。
 * - connect-src に Supabase は足さない(ブラウザから Supabase へ繋がる経路が無い)。
 * - img-src と connect-src の ANALYTICS は、案内ページの計測の送り先(spec §12)。計測の script は 'strict-dynamic' で通る。
 * - frame-src の 'self' は、作家画面が左に出す自分のページ(プレビュー)のため。
 * - report-to / report-uri / upgrade-insecure-requests は置かない。
 * - dev だけ 'unsafe-eval'(React のデバッグ)と ws: wss:(HMR)。
 */

/** 案内ページの訪問の計測の送り先。 */
const ANALYTICS = "https://www.googletagmanager.com https://*.google-analytics.com";

/** request ごとの nonce(base64 の UUID。Next の手引きと同じ形)。 */
export function createNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

/**
 * CSP の値(ディレクティブは `; ` 区切りの 1 行)。
 * `frameable` = 同じサイトの枠に出してよい応答か(作家画面のプレビューだけ。proxy が決める)。
 */
export function buildContentSecurityPolicy({
  nonce,
  isDev,
  frameable = false,
}: {
  nonce: string;
  isDev: boolean;
  frameable?: boolean;
}): string {
  const scriptSrc = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`;
  const connectSrc = `connect-src 'self' ${ANALYTICS}${isDev ? " ws: wss:" : ""}`;
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://*.cdninstagram.com https://*.fbcdn.net ${ANALYTICS}`,
    "media-src 'self' https://*.cdninstagram.com https://*.fbcdn.net",
    "font-src 'self'",
    connectSrc,
    "frame-src 'self' https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://www.instagram.com",
    `frame-ancestors ${frameable ? "'self'" : "'none'"}`,
  ].join("; ");
}
