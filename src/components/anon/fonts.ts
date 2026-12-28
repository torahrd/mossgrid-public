// anon/fonts.ts — 匿名の画面だけで読む書体。
// root layout には置かない(置くと、作家のページにも preload が付く)。
// 当てる所は globals.css の --font-anon(font-anon)で、ここは CSS 変数を作るだけ。

import { PT_Sans } from "next/font/google";

export const ptSans = PT_Sans({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-pt-sans",
  display: "swap",
});
