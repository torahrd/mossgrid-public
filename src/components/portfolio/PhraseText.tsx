// portfolio/PhraseText.tsx — 日本語の文を、文ごとに改行し、文の中は句(読点「、」まで)の間で先に折る。
//
// 文は block、句と文節は inline-block にする(削除の状況の画面 DeletionStatusView と同じ形)。
// 行は先に句の間で折れる。句が 1 行に入らない時だけ、句の中の文節の間で折れる。語の途中では折れない。
// 1 つの文節が行の幅より長い時だけ、その文節の中で折れる(max-w-full・はみ出さない)。
// 文節の終わりの空白は残す(whitespace-pre-wrap。無いと、inline-block の端の空白が消えて前後の字がくっつく)。
// CSS の `word-break: auto-phrase` は Safari(iOS を含む)が未対応のため使わない。
// 区切りは文言の定数の側で持つ(`@/lib/portfolio/delivery-block-copy`)。

import type { Phrased } from "@/lib/portfolio/delivery-block-copy";

/** 文節の並びを、読点「、」で終わる文節までの句に分ける。 */
function clausesOf(sentence: readonly string[]): string[][] {
  const clauses: string[][] = [];
  let current: string[] = [];
  for (const phrase of sentence) {
    current.push(phrase);
    if (phrase.endsWith("、")) {
      clauses.push(current);
      current = [];
    }
  }
  if (current.length > 0) clauses.push(current);
  return clauses;
}

// `inline-block` のクラスは幅も var(--spacing-block) に固定する。
const UNIT = "[display:inline-block] max-w-full whitespace-pre-wrap";

export function PhraseText({ phrases }: { phrases: Phrased }) {
  return (
    <>
      {phrases.map((sentence, i) => (
        <span key={i} className="block">
          {clausesOf(sentence).map((clause, j) => (
            <span key={j} className={UNIT}>
              {clause.map((phrase, k) => (
                <span key={k} className={UNIT}>
                  {phrase}
                </span>
              ))}
            </span>
          ))}
        </span>
      ))}
    </>
  );
}
