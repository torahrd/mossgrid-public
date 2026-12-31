// 利用規約とプライバシーポリシーの変更の掲示(規約・ポリシーの第 14 条・spec §19.3)。Server Component。
// トップページと、2 つのページの冒頭に出す。次の改定では、文をその改定の物に替える。

import Link from "next/link";

import { Notice } from "@/components/hf";

/** 改定の効力が生じる日(公開する日)。2 つのページの最終改定日と掲示の日付は、ここだけで決まる。 */
export const LEGAL_REVISED_ON = "2026.12.31";

const EFFECTIVE = `変更後の内容は、${LEGAL_REVISED_ON} に効力が生じました。`;

const TEXT = {
  top: ["プライバシーポリシーを変更しました。", EFFECTIVE].join(""),
  privacy: [
    "プライバシーポリシーを変更しました。",
    EFFECTIVE,
    "案内ページの閲覧を集計するために、Google アナリティクスの利用を始めたこと(第 1 条、第 4 条、第 5 条、第 6 条、第 8 条)と、変更を掲載する時期の定めを改めたこと(第 14 条)が、変更の内容です。",
  ].join(""),
  terms: [
    "利用規約を変更しました。",
    EFFECTIVE,
    "変更を掲載する時期の定めを改めたこと(第 14 条)が、変更の内容です。",
  ].join(""),
};

export function PolicyChangeNotice({ place }: { place: keyof typeof TEXT }) {
  return (
    <div
      className={
        place === "top" ? "mx-auto w-full max-w-[1920px] px-5 pt-5 md:px-[min(4.167vw,80px)]" : "mb-6"
      }
    >
      <Notice tone="quiet" mark="tight" testId="policy-change-notice">
        {TEXT[place]}
        {place === "top" && (
          <Link
            href="/privacy"
            className="underline underline-offset-[0.2em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            プライバシーポリシー
          </Link>
        )}
      </Notice>
    </div>
  );
}
