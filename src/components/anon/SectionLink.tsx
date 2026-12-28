"use client";

// anon/SectionLink.tsx — 匿名の画面の帯・メニュー・フッターの項目のリンク(トップページの区画 `/#sample`・`/#pricing` を含む)。
// next/link は、今の URL と同じ `#` の行き先を押しても画面を送らない(Next.js 16.4.6 で実測)。
// 区画へ移った後に離れてから同じ項目を押しても、もう一度その区画へ移るように、ここで送る。
// キーボードと読み上げの位置も next/link は移さないので、同じ画面の区画へ移る時に、ここで移す。

import Link from "next/link";
import type { ComponentProps } from "react";

type SectionLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string };

export function SectionLink({ href, ...rest }: SectionLinkProps) {
  return (
    <Link
      {...rest}
      href={href}
      onNavigate={() => {
        const [path, id] = href.split("#");
        if (!id || path !== window.location.pathname) return;
        const section = document.getElementById(id);
        if (window.location.hash === `#${id}`) section?.scrollIntoView();
        // メニューの板は、閉じる時に三本線へ focus を戻す。その後に移す。
        setTimeout(() => section?.focus({ preventScroll: true }));
      }}
    />
  );
}
