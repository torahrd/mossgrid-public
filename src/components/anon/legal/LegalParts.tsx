// anon/legal/LegalParts.tsx — /terms・/privacy・/commercial-transactions の本文を組む部品(Server Component のみ)。
// 色と字の大きさは globals.css のトークンだけを使う。state / handler なし → 'use client' なし。
// 本文は LegalShell の children(font-ui text-body leading-[2.1] tracking-jp text-ink)に入るので、
// ここでは字の大きさ・行間は足さず、要素ごとの上下の余白と、表・リストの形だけを決める。

import { Children, type ReactNode } from "react";

import { Heading } from "@/components/hf";
import { cn } from "@/lib/utils";

import { OPERATOR } from "./operator";

/** 節の見出し(h2)。`Heading` は h1・h2・h3 が同じ見た目なので、上の余白だけ足す。 */
export function LegalH2({ children }: { children: ReactNode }) {
  return (
    <Heading as="h2" className="mt-14 first:mt-0">
      {children}
    </Heading>
  );
}

/** 冒頭の最終改定日の行。本文の頭に余白を足さないよう、上の余白は 0 にする。 */
export function LegalRevised({ date }: { date: string }) {
  return <p>{`最終改定日 ${date}`}</p>;
}

/**
 * 小見出し(h3。本文の太字だけの行)。`Heading as="h3"` は h2 と同じ大きさで節と区別が付かないので、
 * 本文と同じ大きさで太さだけ 1 段上げる。
 */
export function LegalH3({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-8 font-ui text-body font-medium leading-[2.1] tracking-jp text-ink">
      {children}
    </h3>
  );
}

/**
 * 段落。1 文 = 1 つの文字列の配列で書く(JSX の改行は、行と行の間に空白を入れてしまうため)。
 * 途中に要素(リンクなど)を挟むときは、その要素に `key` を付ける。
 */
export function P({ children }: { children: ReactNode }) {
  return <p className="mt-4">{Children.toArray(children)}</p>;
}

export function UL({ children }: { children: ReactNode }) {
  return <ul className="mt-4 list-disc space-y-1 pl-6">{children}</ul>;
}

export function OL({ children }: { children: ReactNode }) {
  return <ol className="mt-4 list-decimal space-y-1 pl-6">{children}</ol>;
}

/** 外の URL へのリンク(利用者のブラウザが開くだけ。サーバからは発信しない)。 */
export function LegalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="break-all underline"
    >
      {children}
    </a>
  );
}

interface LegalTableProps {
  /** 枠の読み上げの名前(region)。表の題。 */
  label: string;
  head: ReadonlyArray<string>;
  rows: ReadonlyArray<ReadonlyArray<string>>;
  /** 狭い画面で表の幅を保ち、枠の中だけ横に動かす。2 列の表は false にして幅を畳む。 */
  minWidth?: boolean;
}

/**
 * 表。狭い画面では、ページでなく枠の中だけが横に動く。
 * 枠はキーボードで動かせるよう tabIndex={0} の region にする。
 */
export function LegalTable({
  label,
  head,
  rows,
  minWidth = true,
}: LegalTableProps) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="mt-4 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      <table
        className={cn(
          "w-full border-collapse text-left leading-[1.8]",
          minWidth && "min-w-[640px]",
        )}
      >
        <thead>
          <tr>
            {head.map((cell, c) => (
              <th
                key={`${c}:${cell}`}
                scope="col"
                className="border border-line bg-surface px-3 py-2 align-top font-normal"
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={`${r}:${row[0]}`}>
              {row.map((cell, c) => (
                <td
                  key={`${c}:${cell}`}
                  className="border border-line px-3 py-2 align-top"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 項目名と中身の行(見出し行の無い表)。狭い画面では、項目名の下に中身を置く。 */
export function LegalRows({
  rows,
}: {
  rows: ReadonlyArray<{ label: string; value: ReactNode }>;
}) {
  return (
    <dl className="border-b border-line leading-[1.8]">
      {rows.map(({ label, value }) => (
        <div
          key={label}
          className="border-t border-line px-2 py-3 md:grid md:grid-cols-[12.5em_1fr] md:gap-x-4"
        >
          <dt className="font-medium">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 窓口へのリンク。`OPERATOR.contact` だけを見る。 */
export function OperatorContactLink() {
  const { text, href } = OPERATOR.contact;
  return (
    <a href={href} className="break-all underline">
      {text}
    </a>
  );
}

/** 窓口(規約 第 16 条・プライバシー 第 13 条)。 */
export function OperatorContact() {
  return <P>{[<OperatorContactLink key="contact" />]}</P>;
}
