import type { NextConfig } from "next";

/**
 * Next.js 設定(Next 16.4.6)。
 *
 * - images.unoptimized: 画像は IG CDN への直リンクで、画像最適化の口(`/_next/image`)は使わないので
 *   閉じる(外のホストの画像を変換・取得させない)。`<Image>` 側の `unoptimized` も残す。
 *   CDN のホストを許す所は CSP の img-src・media-src(`src/lib/security/csp.ts`)だけ。
 * - headers(): 全ルートに以下を付与(§11/§12)。
 *   - Referrer-Policy(§11)。CSP はここに置かない: `src/proxy.ts`(`src/lib/security/csp.ts`)が
 *     request ごとの nonce で付ける。ここにも置くと応答に CSP が 2 本並ぶ。
 *   - baseline セキュリティヘッダは計4ヘッダ = 常時3点 + 本番のみ HSTS。
 *     これとは別に `Cross-Origin-Opener-Policy: same-origin` を足す(spec §12 の 4 ヘッダ定義の外。
 *     XS-Leaks / tabnabbing 対策。OAuth は popup でなく全画面遷移、Turnstile は iframe なので衝突しない)。
 *   - 常時3点(env 不問): `X-Content-Type-Options: nosniff` /
 *     `X-Frame-Options: DENY`(被 iframe 埋め込み拒否。`?preview=1` の時だけここでは出さず、`src/proxy.ts` の 1 本に任せる)/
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
  // 製品は画像の最適化を使わず、`<Image>` は全部 IG CDN への直リンク。最適化の口(`/_next/image`)を
  // 閉じて、外から変換と取得をさせない。remotePatterns は置かない(最適化を使わないので要らない)。
  images: { unoptimized: true },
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
      {
        // 被 iframe 埋め込みの拒否(clickjacking 防御)。`?preview=1` の応答は、出してよい path かを見る proxy だけが出す
        // (2 つの層が違う値を出すと、どちらが勝つかが配備の先で変わる)。
        source: "/:path*",
        missing: [{ type: "query", key: "preview", value: "1" }],
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
    ];
  },
};

export default nextConfig;
