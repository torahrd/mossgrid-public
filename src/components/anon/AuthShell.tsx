// anon/AuthShell.tsx — signup / login 共通の狭い認証シェル(Server Component)。
// mock `.narrow`(幅 520px・上余白 clamp(60px,10vw,200px))。state/handler なし → Server。

import type { ReactNode } from "react";

import { AnonNav, Caption, Heading } from "@/components/hf";

interface AuthShellProps {
  /** 上部の小見出し(SIGN UP / LOG IN)。 */
  eyebrow: string;
  /** 見出し。 */
  title: ReactNode;
  /** 補足文(任意)。 */
  sub?: ReactNode;
  children: ReactNode;
}

export function AuthShell({ eyebrow, title, sub, children }: AuthShellProps) {
  return (
    <div className="flex flex-1 flex-col bg-paper">
      <AnonNav />
      <div className="mx-auto w-full max-w-[520px] px-5 pt-[clamp(60px,10vw,200px)] pb-16">
        <div className="flex flex-col gap-3">
          <Caption tone="muted">{eyebrow}</Caption>
          <Heading as="h1" size="h3">
            {title}
          </Heading>
          {sub && (
            <div className="font-ui text-body leading-[2.1] tracking-jp text-ink-muted">
              {sub}
            </div>
          )}
        </div>
        <div className="mt-8 flex flex-col gap-8">{children}</div>
      </div>
    </div>
  );
}
