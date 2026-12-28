"use client";

// anon/AnonMenu.tsx — 匿名の画面の三本線と、押すと開くメニュー。
// 板の枠・閉じ方(「閉じる」と Esc)・focus の戻りは hf の Drawer(作家の画面のメニューと同じ)。
// 項目を押したら板を閉じる。同じ画面の中へ移る時(/#sample など)は画面が作り直されないため。

import { useState } from "react";

import { Drawer } from "@/components/hf";
import { cn } from "@/lib/utils";

import { BAR_LINKS, MENU_SUB_LINKS, type AnonLink } from "./links";
import { SectionLink } from "./SectionLink";

export function AnonMenu({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const item = ({ label, href, external }: AnonLink, muted: boolean) => {
    const current = pathname === href;
    return (
      <SectionLink
        key={href}
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        aria-current={current ? "page" : undefined}
        onClick={close}
        className={cn(
          "flex min-h-11 items-center py-2.5 transition-colors hover:text-ink",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
          muted ? "text-ink-muted" : "text-ink",
          current && "underline underline-offset-[0.15em]",
        )}
      >
        {label}
      </SectionLink>
    );
  };

  return (
    <>
      <button
        type="button"
        aria-label="メニューを開く"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="relative flex h-11 w-[clamp(30px,3.257vw,62.5px)] flex-none flex-col justify-center gap-[clamp(9px,1.068vw,20.5px)] before:absolute before:-inset-x-2 before:inset-y-0 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        {[0, 1, 2].map((i) => (
          <span key={i} className="block h-px w-full flex-none bg-ink" />
        ))}
      </button>

      {/* 板は absolute inset-0 なので、画面の全面の層の中に置く(層が無いと帯の高さに閉じ込められる)。 */}
      {open && (
        <div className="fixed inset-0 z-50">
          <Drawer onClose={close}>
            <nav aria-label="メニュー" className="font-anon text-bar font-normal">
              {BAR_LINKS.map((link) => item(link, false))}
              <div className="my-2.5 h-px bg-line" />
              {MENU_SUB_LINKS.map((link) => item(link, true))}
            </nav>
          </Drawer>
        </div>
      )}
    </>
  );
}
