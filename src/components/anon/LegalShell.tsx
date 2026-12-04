// anon/LegalShell.tsx — /terms /privacy の最小 anon シェル(Server Component)。
// 意匠未定義のため AnonNav + Caption + Heading + プレースホルダ本文に留める。
// 正式文言は App Review 時に入れる(spec §17)。mock `.narrow` の形。state/handler なし → Server。

import type { ReactNode } from "react";

import { AnonNav, Caption, Heading } from "@/components/hf";

interface LegalShellProps {
  eyebrow: string;
  title: ReactNode;
  children: ReactNode;
}

export function LegalShell({ eyebrow, title, children }: LegalShellProps) {
  return (
    <div className="flex flex-1 flex-col bg-paper">
      <AnonNav />
      <div className="flex-1 px-5 pb-16 pt-[clamp(60px,10vw,200px)]">
        <div className="mx-auto flex max-w-[720px] flex-col gap-6">
          <Caption tone="muted">{eyebrow}</Caption>
          <Heading as="h1" size="h3">
            {title}
          </Heading>
          <div className="font-ui text-body leading-[2.1] tracking-jp text-ink">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
