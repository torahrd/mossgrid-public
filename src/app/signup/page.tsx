// サインアップ `/signup`(spec §19.3 / §10)。Server Component。
// design/handoff/project/hf-anon.jsx の Signup() を逐語移植(Frame 除外)。
// AuthShell(eyebrow SIGN UP)+ IgButton(client)+ 注意書き 3 点 + 規約同意文(チェックボックス
// ではなく文言下リンク = /terms /privacy への実リンク、spec §19.3)+ /login 誘導。

import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/anon/AuthShell";
import { BackToTop } from "@/components/anon/BackToTop";
import { IgButton } from "@/components/anon/IgButton";

/** 注意書き 3 点(spec §19.3: Business・Creator 限定 / 投稿とプロフィールの情報のみ / いつでも解除可)。 */
const NOTES = [
  "Business・Creator アカウント限定でご利用いただけます。",
  "取得するのは、投稿とプロフィールの情報のみです。",
  "連携はいつでも解除できます。",
] as const;

/** 見出しと題で同じ字を使う。 */
const TITLE = "はじめる";

export const metadata: Metadata = { title: TITLE };

export default function SignupPage() {
  return (
    <AuthShell eyebrow="SIGN UP" title={TITLE} sub="Instagram のアカウントで続けます。">
      <IgButton />

      {/* 注意書き 3 点 */}
      <div className="flex flex-col gap-3">
        {NOTES.map((n, i) => (
          <div key={n} className="flex items-start gap-3">
            <span className="mt-1 font-latin text-small font-normal tracking-latin text-ink-muted">
              {`0${i + 1}`}
            </span>
            <span className="font-ui text-small leading-[1.9] tracking-jp text-ink">
              {n}
            </span>
          </div>
        ))}
      </div>

      {/* 規約同意文(文言下リンク。チェックボックスではない) */}
      <div className="font-ui text-small leading-[1.9] tracking-jp text-ink-muted">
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

      {/* ログイン誘導 */}
      <div className="border-t border-line-soft pt-6 font-ui text-small tracking-jp text-ink">
        アカウントをお持ちの方は{" "}
        <Link
          href="/login"
          className="text-ink underline decoration-line-strong underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          ログイン
        </Link>
      </div>

      {/* 戻り導線(spec §19.3): 下に LP へ戻るリンク */}
      <BackToTop />
    </AuthShell>
  );
}
