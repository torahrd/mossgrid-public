"use client";

// anon/AnonHeader.tsx — 匿名の画面の上の帯(ロゴ・4 つの項目・三本線)。
// 4 つの項目を帯に出すのは 48rem 以上。それより狭い幅は、ロゴと三本線だけ(項目はメニューの中)。
// 帯は固定しない。寸法は 1920 幅のデザインの比(高さ 205・左右 80・ロゴ 301x45)。
// 今の画面の項目に下線を付けるため usePathname を使う → 'use client'。

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SERVICE } from "@/components/hf";
import { cn } from "@/lib/utils";

import { AnonMenu } from "./AnonMenu";
import { BAR_LINKS } from "./links";
import { LOGO_SRC } from "./media";
import { SectionLink } from "./SectionLink";

export function AnonHeader() {
  const pathname = usePathname();
  return (
    <header className="flex h-16 flex-none items-center justify-between bg-band px-5 font-anon text-bar font-normal text-ink md:h-[clamp(82px,10.677vw,205px)] md:px-[clamp(32px,4.167vw,80px)]">
      <Link
        href="/"
        className="relative ml-1.5 flex-none before:absolute before:-inset-x-1 before:-inset-y-4 md:ml-0 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        <Image
          src={LOGO_SRC}
          alt={SERVICE}
          width={301}
          height={45}
          loading="eager"
          className="h-[13px] w-auto md:h-[clamp(18px,2.344vw,45px)]"
        />
      </Link>

      <div className="flex items-center gap-block">
        {/* デザインの字は、ロゴと三本線の中心より少し下(1920 幅で 10px)。 */}
        <nav aria-label="サイト" className="hidden gap-nav-gap md:mt-[clamp(4px,1.042vw,20px)] md:flex">
          {BAR_LINKS.map(({ label, href }) => {
            const current = pathname === href;
            return (
              <SectionLink
                key={href}
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative leading-[1.28] before:absolute before:-inset-x-1 before:-inset-y-3.5 before:content-['']",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                  current && "underline underline-offset-[0.15em]",
                )}
              >
                {label}
              </SectionLink>
            );
          })}
        </nav>
        <AnonMenu pathname={pathname} />
      </div>
    </header>
  );
}
