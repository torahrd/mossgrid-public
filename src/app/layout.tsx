import type { Metadata } from "next";
import { Inter, Noto_Sans_JP } from "next/font/google";
import { connection } from "next/server";

import { SERVICE } from "@/components/hf/tokens";
import { env } from "@/lib/env";

import "./globals.css";

// 書体は 2 本（Quiet Signal の 4 本から置き換え）:
//   欧文（名前・ナビ・ラベル）= Inter       （--font-latin / --font-ui の先頭）
//   和文・本文                 = Noto Sans JP （--font-ui）
// 太さは mock の割り当て: body 300、欧文ラベル 400。匿名の画面の見出しは PT Sans の太字(anon/fonts.ts)。
//
// Inter は可変フォント。CJK の Noto Sans JP は unicode-range でオンデマンド配信
// されるため subsets 不要で、巨大なので preload:false。
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoSansJP = Noto_Sans_JP({
  weight: "variable",
  variable: "--font-noto-sans-jp",
  display: "swap",
  preload: false,
});

// 全ページの既定の題・共有カード・印。
// - metadataBase: 共有カードの画像の絶対 URL の基点。信頼 env の APP_PUBLIC_URL から作り、
//   Host ヘッダ由来にしない（spec §1・§15）。
// - title: 既定は正式名称（spec §1 / §20.3）。各ページの題は「<名> | MossGrid」になる。
//   LP は title.absolute、初期設定・削除の状況・404・エラーは何も書かず既定のまま。
// - description は置かない（説明の文を持つのは LP だけ）。og:url も置かない（全ページ同じ URL になるため）。
// - openGraph・twitter: 画像は同じ階層の opengraph-image.png から入る。作家ページ（portfolio の
//   share-metadata）は openGraph・twitter を自分で持つので、これらは丸ごと置き換わり、
//   画像・site_name・大きいカードは作家ページには出ない。
// - icons: 48px より大きい印。favicon.ico は同じ階層のファイルから入る。app/icon.png の形は、
//   /icon.png を slug「icon.png」の作家ページより先に取ってしまうため使わない。
export const metadata: Metadata = {
  metadataBase: new URL(env.APP_PUBLIC_URL),
  title: { default: SERVICE, template: `%s | ${SERVICE}` },
  openGraph: { siteName: SERVICE, type: "website" },
  twitter: { card: "summary_large_image" },
  icons: {
    icon: [{ url: "/icon-192.png", type: "image/png", sizes: "192x192" }],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // 全ページを動的描画にする。静的に描かれたページには CSP の nonce が入らず、
  // script が全部止まるため、ページごとではなく root layout で 1 回だけ opt-in する。
  await connection();
  return (
    <html
      lang="ja"
      className={`${inter.variable} ${notoSansJP.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
