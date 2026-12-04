"use client";

// anon/LpCta.tsx — LP の CTA。Instagram でログインを始める部品 IgButton を、LP 用の文言と
// 規約同意文つきで置く(hero / 末尾 CTA で再利用)。処理・失敗の文言は IgButton が持つ。
// 規約同意文はボタンの下に置く: LP の CTA は /signup を経由しないため(spec §19.3)。

import Link from "next/link";

import { IgButton } from "./IgButton";

export function LpCta() {
  return (
    <div className="w-full max-w-[320px]">
      <IgButton
        label="Instagram ではじめる"
        footer={
          <div className="mt-1 text-left font-ui text-small leading-[1.9] tracking-jp text-ink-muted">
            続けることで、
            <Link href="/terms" className="text-ink underline underline-offset-2">
              利用規約
            </Link>{" "}
            と{" "}
            <Link href="/privacy" className="text-ink underline underline-offset-2">
              プライバシーポリシー
            </Link>{" "}
            に同意したものとみなされます。
          </div>
        }
      />
    </div>
  );
}
