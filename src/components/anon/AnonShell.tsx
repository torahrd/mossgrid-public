// anon/AnonShell.tsx — 匿名の画面の器(上の帯・本文・フッター)。Server Component。
// PT Sans は帯・メニュー・フッターと AuthShell が font-anon で当てる。ここでは変数を渡すだけで、本文の書体は変えない。
// relative は、本文に置く知らせ(DeletionToast)の位置の基準。

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { AnonFooter } from "./AnonFooter";
import { AnonHeader } from "./AnonHeader";
import { ptSans } from "./fonts";

export function AnonShell({ children }: { children: ReactNode }) {
  return (
    <div className={cn(ptSans.variable, "relative flex flex-1 flex-col bg-paper")}>
      <AnonHeader />
      <div className="flex flex-1 flex-col">{children}</div>
      <AnonFooter />
    </div>
  );
}
