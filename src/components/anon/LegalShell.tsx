// anon/LegalShell.tsx — /terms・/privacy・/commercial-transactions の器(Server Component)。
// 帯とフッターは AnonShell。ここは Caption + Heading + 本文の幅だけを持つ。
// 本文は呼び出し側(src/app の各 page.tsx)が anon/legal/LegalParts.tsx の部品で組む。
// mock `.narrow` の形。state/handler なし → Server。

import type { ReactNode } from "react";

import { Caption, Heading } from "@/components/hf";

import { AnonShell } from "./AnonShell";

interface LegalShellProps {
  /** 見出しの上の小さい字(無い画面もある)。 */
  eyebrow?: string;
  title: ReactNode;
  children: ReactNode;
}

export function LegalShell({ eyebrow, title, children }: LegalShellProps) {
  return (
    <AnonShell>
      <div className="flex-1 px-5 pb-16 pt-[clamp(60px,10vw,200px)]">
        <div className="mx-auto flex max-w-[720px] flex-col gap-6">
          {eyebrow && <Caption tone="muted">{eyebrow}</Caption>}
          <Heading as="h1" size="h3">
            {title}
          </Heading>
          <div className="font-ui text-body leading-[2.1] tracking-jp text-ink">
            {children}
          </div>
        </div>
      </div>
    </AnonShell>
  );
}
