// anon/BackToTop.tsx — LP へ戻るリンク(404・エラー・サインアップで共通。文言は下の 1 か所だけ)。
// 見た目と行き先を 1 か所に持つ(同じ役目の部品は 1 つにまとめる)。
// state なし → Server / Client どちらからも使える。

import Link from "next/link";

export function BackToTop() {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 w-fit items-center font-ui text-body text-ink underline decoration-line-strong underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      トップへ戻る
    </Link>
  );
}
