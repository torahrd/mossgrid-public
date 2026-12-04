import type { Metadata } from "next";
import { Inter, Noto_Sans_JP } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

// 書体は 2 本（Quiet Signal の 4 本から置き換え）:
//   欧文（名前・ナビ・ラベル）= Inter       （--font-latin / --font-ui の先頭）
//   和文・本文                 = Noto Sans JP （--font-ui）
// 太さは mock の割り当て: body 300、欧文ラベル 400、LP の大見出し 100。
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

export const metadata: Metadata = {
  // 正式名称（spec §1 / §20.3）。
  title: "MossGrid",
  description: "Instagram 連動のポートフォリオ共有",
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
