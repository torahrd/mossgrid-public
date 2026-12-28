// anon/AnonFooter.tsx — 匿名の画面の共通フッター(ロゴと 3 つの列)。Server Component。
//
// 寸法は 1920 幅のデザインの比(高さ 653・ロゴの左 160・列の左 726 / 1019 / 1312・行 60)。
// 行は、狭くしても押す所の 44px を下回らない。48rem 未満はロゴを上に置き、列はデザインと同じ横に 3 つ。
// 列の見出しは h2 にしない(規約などの本文の節の見出しの並びに混ざるため)。<ul> の名前として結ぶ。
// 作家のページのフッター(PortfolioFooter)とは別物(作家名と © があり、列が無い)。

import Image from "next/image";
import { useId } from "react";

import { SERVICE } from "@/components/hf";

import { FOOTER_COLUMNS } from "./links";
import { LOGO_SRC } from "./media";
import { SectionLink } from "./SectionLink";

export function AnonFooter() {
  const id = useId();
  return (
    <footer className="flex-none bg-band px-6 pt-10 pb-11 font-anon text-note font-normal text-footer-ink md:flex md:text-bar md:min-h-[clamp(261px,34.01vw,653px)] md:pt-[clamp(56px,8.4375vw,162px)] md:pr-5 md:pl-[min(8.333vw,160px)]">
      <div className="flex-none md:mt-[min(0.52vw,10px)] md:w-[min(29.48vw,566px)]">
        <Image
          src={LOGO_SRC}
          alt={SERVICE}
          width={301}
          height={45}
          className="h-3.5 w-auto md:h-[clamp(18px,2.344vw,45px)]"
        />
      </div>
      <nav
        aria-label="フッター"
        className="mt-5 grid grid-cols-[auto_auto_auto] justify-between md:mt-0 md:flex-1 md:justify-normal md:grid-cols-[min(15.26vw,293px)_min(15.26vw,293px)_1fr]"
      >
        {FOOTER_COLUMNS.map(({ title, links }, i) => (
          <div key={title}>
            <p id={`${id}-${i}`} className="leading-[clamp(44px,3.125vw,60px)] md:mb-[min(3.125vw,60px)]">
              {title}
            </p>
            <ul aria-labelledby={`${id}-${i}`}>
              {links.map(({ label, href, external }) => (
                <li key={href} className="leading-[clamp(44px,3.125vw,60px)]">
                  <SectionLink
                    href={href}
                    target={external ? "_blank" : undefined}
                    rel={external ? "noopener noreferrer" : undefined}
                    className="inline-flex min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                  >
                    {label}
                  </SectionLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </footer>
  );
}
