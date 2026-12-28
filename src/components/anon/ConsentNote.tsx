// anon/ConsentNote.tsx — 規約とポリシーを開くリンクの入った文。既定は同意の文で、/signup・/login では Instagram のボタンの下、
// トップページでは「Create Now!!」の下に置く。トップページの料金の下の文も、文を替えて同じ部品で出す。
// チェックボックスではなく、文の中のリンクで規約とポリシーを開く(spec §19.3)。字の色は、リンクが黒・ほかはまわりの本文と同じ。pure-display。
// デザインは 1 行。入らない幅では句の間でだけ折り、助詞はリンクの行の終わりに置く。

import Link from "next/link";

import { cn } from "@/lib/utils";

const LINK = "text-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink";

/** 途中で折らない句。入る幅では次の句と同じ行に続く。 */
const PHRASE = "whitespace-nowrap";

export function ConsentNote({
  lead = "続けることで、",
  particle = " に",
  rest = "同意したものとみなされます。",
  className,
}: {
  lead?: string;
  particle?: string;
  rest?: string;
  className?: string;
}) {
  return (
    <div className={cn("mt-2.5 text-consent leading-[1.7]", className)}>
      <span className={PHRASE}>{lead}</span>
      <span className={PHRASE}>
        <Link href="/terms" className={LINK}>
          利用規約
        </Link>{" "}
        と{" "}
        <Link href="/privacy" className={LINK}>
          プライバシーポリシー
        </Link>
        {particle}
      </span>
      <span className={PHRASE}>{rest}</span>
    </div>
  );
}
