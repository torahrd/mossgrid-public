// portfolio/PortfolioFooter.tsx — 公開ポートフォリオ共通フッター(作家名/©あり版・§20.3)。
//
// mock `.ftr`。
//   左 = 「© {ヘッダーと同じ名前}」。
//   右 = [訪問者だけ]「MossGrid でつくる →」(/signup。§19.1 唯一の転換点)・利用規約・
//        プライバシーポリシー・運営者への連絡(運営者 = 開発者本人の X への外部リンク)・
//        「POWERED BY MossGrid」(リンクなし)。
// AnonFooter(LP 専用・slim・作家名/©なし)とは別物として共存する(§20.3・過剰抽象化しない)。
//
// リンクは 44px 以上のタップ領域を持つ(見える箱は縦 padding 6px のまま、before で当たり判定を広げる)。
// 折り返した行どうしは当たり判定が重なり、後ろの行が勝つので、行の送り(箱 + gap-y)が 44px 以上になるよう gap-y-4。
// state/handler なし → Server Component。色・書体は @theme トークン経由。

import Link from "next/link";

import { SERVICE } from "@/components/hf";

/** 運営者(開発者本人)の X(spec §19・§20)。 */
const OWNER_X_URL = "https://x.com/HToranosuke";

const LINK_CLASS =
  "relative inline-flex items-center py-1.5 no-underline before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink";

interface PortfolioFooterProps {
  /** ヘッダーと同じ名前(英字名があればそれ、無ければ和名)。© 表記に使う。 */
  name: string;
  /** 本人か。本人には「MossGrid でつくる」を出さない。 */
  owner: boolean;
}

export function PortfolioFooter({ name, owner }: PortfolioFooterProps) {
  return (
    <footer data-portfolio-footer="" className="mt-ftr-top flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 bg-paper px-side pb-[clamp(28px,3.1vw,60px)] font-latin text-small font-normal tracking-latin text-ink-muted">
      <span>© {name}</span>

      <nav
        aria-label="フッター"
        className="flex flex-wrap items-center gap-x-6 gap-y-4"
      >
        {!owner && (
          <Link href="/signup" className={`${LINK_CLASS} text-ink`}>
            {SERVICE} でつくる →
          </Link>
        )}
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
