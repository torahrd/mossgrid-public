// anon/AnonFooter.tsx — LP `/` 共通フッターの slim anon 版(Server Component)。
//
// spec §19.2(共通フッター構成)+ mock `.ftr`:
//   POWERED BY MossGrid(リンクなし・サービス名は SERVICE 定数)+ 利用規約 + プライバシーポリシー
//   + 運営者への連絡(運営者 = 開発者本人の X への外部リンク。アプリ内 route/メールフォームなし)。
// anon LP は作家名が無いため **© + 作家名を外した slim 変種**。
//
// 配線範囲: §19.3 で footer を列挙するのは LP のみ。本コンポーネントは LP `/` 専用に配線し、
// 他 anon 画面(login/signup/terms/privacy)には付けない(spec 逐語)。
// B6 の PortfolioFooter(作家名/©あり版・§20.3)とは別物として共存・再利用する(過剰抽象化しない)。
//
// state/handler なし → Server Component。色・書体は @theme トークン経由。

import Link from "next/link";

import { SERVICE } from "@/components/hf";

/** 運営者(開発者本人)の X(spec §19・§20)。 */
const OWNER_X_URL = "https://x.com/HToranosuke";

// タップ領域 44px: 見える箱は縦 padding 6px のまま、before: で当たり判定だけ広げる。
const LINK_CLASS =
  "relative inline-flex items-center py-1.5 font-latin text-small font-normal tracking-latin text-ink-muted no-underline before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink";

export function AnonFooter() {
  return (
    <footer className="mt-ftr-top flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 bg-paper px-side pb-8 font-latin text-small font-normal tracking-latin text-ink-muted">
      <span>{SERVICE}</span>

      <nav
        aria-label="フッター"
        className="flex flex-wrap items-center gap-x-6 gap-y-2"
      >
        <Link href="/terms" className={LINK_CLASS}>
          利用規約
        </Link>
        <Link href="/privacy" className={LINK_CLASS}>
          プライバシーポリシー
        </Link>
        <a
          href={OWNER_X_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CLASS}
        >
          運営者への連絡
        </a>
        <span className="py-1.5">POWERED BY {SERVICE}</span>
      </nav>
    </footer>
  );
}
