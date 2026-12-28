// anon/AuthShell.tsx — /signup・/login の器(Server Component)。帯とフッターは AnonShell。
// デザインに見出しの字は無いので、h1 は見えない形で置く(1 ページに h1 は 1 つ。spec §20.1c)。
// 本文の書体と色をここで当てる。relative は、使う側が置く四角の飾り(Squares)の位置の基準。

import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { AnonShell } from "./AnonShell";

interface AuthShellProps {
  /** 見えない見出し。 */
  title: string;
  /** 本文の上下の余白。 */
  className?: string;
  children: ReactNode;
}

export function AuthShell({ title, className, children }: AuthShellProps) {
  return (
    <AnonShell>
      <div
        className={cn(
          "relative flex flex-1 flex-col items-center px-6 text-center font-anon text-anon font-normal text-anon-ink",
          className,
        )}
      >
        <h1 className="sr-only">{title}</h1>
        {children}
      </div>
    </AnonShell>
  );
}

/** かぎ括弧の語と、続く助詞の 1 字。Safari は break-keep でも括弧の内側と助詞の前で折るので、1 つの折らない句にする。 */
const QUOTED = /(「[^」]*」[^、。]?)/;

/** 「|」で区切った文を、区切り・空白・句読点でだけ折る(語の途中で折らない)。1 行に入る幅では普通の文のまま。
 * 文ごと・句ごとに改行する `portfolio/PhraseText` とは、出る並びが違うので分ける。 */
export function Breakable({ children }: { children: string }) {
  return (
    <span className="break-keep [overflow-wrap:break-word]">
      {children.split("|").map((phrase, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {phrase.split(QUOTED).map((part, j) =>
            j % 2 === 1 ? (
              <span key={j} className="whitespace-nowrap">
                {part}
              </span>
            ) : (
              part
            ),
          )}
        </Fragment>
      ))}
    </span>
  );
}
