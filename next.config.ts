import type { NextConfig } from "next";

/**
 * Next.js 設定(Next 16.2.6)。
 *
 * - images.remotePatterns: Instagram CDN 直リンク(§11)。投稿画像・プロフィール画像は
 *   クライアントが直接 IG CDN へ取得する前提。`next/image` の最適化を使う場合に備え
 *   allow-list を設定する(投稿/アバターは per-Image `unoptimized`)。グローバル
 *   `images.unoptimized` は設定しない。
 *   ホスト名は IG CDN の `scontent*.cdninstagram.com` 系(投稿画像)と、プロフィール画像で
 *   観測される `*.fbcdn.net` 系(B7・About アバター)を、ワイルドカード
 *   `**.cdninstagram.com` / `**.fbcdn.net`(Next の `**` = 先頭サブドメイン任意段数)で網羅する。
 *   実 CDN ホスト形の最終確定は実際の token を使った確認で行う。
 * - headers(): 全ルートに以下を付与(§11/§12)。
 *   - Referrer-Policy(§11)。CSP はここに置かない: `src/proxy.ts`(`src/lib/security/csp.ts`)が
 *     request ごとの nonce で付ける。ここにも置くと応答に CSP が 2 本並ぶ。
 *   - baseline セキュリティヘッダは計4ヘッダ = 常時3点 + 本番のみ HSTS。
 *     これとは別に `Cross-Origin-Opener-Policy: same-origin` を足す(spec §12 の 4 ヘッダ定義の外。
 *     XS-Leaks / tabnabbing 対策。OAuth は popup でなく全画面遷移、Turnstile は iframe なので衝突しない)。
 *   - 常時3点(env 不問): `X-Content-Type-Options: nosniff` /
 *     `X-Frame-Options: DENY`(被 iframe 埋め込み拒否)/
 *     `Permissions-Policy`(camera/microphone/geolocation を空 allowlist で全無効)。
 *   - 4つ目の `Strict-Transport-Security`(HSTS)は**本番のみ**(`NODE_ENV==="production"`)付与。
 *     preload は不可逆ゆえ付けない。dev では出さない。
 *   よって常時3 + 本番時 +1(HSTS)= spec の「4ヘッダ」と一致。
 */
const nextConfig: NextConfig = {
  // 全 UA に blocking metadata を使う(= noindex を最初の HTML の <head> に入れる)。
  // 既定の bot 一覧に無い crawler では metadata が <body> へストリームされ、noindex を読まれない
  // 恐れがある。「既定で検索に出さない」方針を crawler 任せにしないため。
  // 公式: nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots (型は RegExp・`/.*/` で streaming metadata 無効)。
  htmlLimitedBots: /.*/,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.cdninstagram.com",
      },
      {
        protocol: "https",
        hostname: "**.fbcdn.net",
      },
    ],
  },
  async headers() {
    return [
      {
        // 全ルート。
        source: "/:path*",
        headers: [
          {
            // 外部(IG CDN 等)へ自サイトの完全 URL を漏らさない(§11 (c))。
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            // MIME スニッフィング無効化。
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            // 被 iframe 埋め込みを全面拒否(clickjacking 防御)。
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            // 強力機能は未使用ゆえ全無効(空 allowlist `feature=()` 構文)。
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=()",
          },
          {
            // 別 origin の window 参照を断つ(spec §12)。COEP は足さない(IG CDN を止める)。
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          // HSTS は本番のみ(preload は付けない・dev では出さない)。
          ...(process.env.NODE_ENV === "production"
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
