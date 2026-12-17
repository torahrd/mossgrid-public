// ログイン `/login`(spec §19.3 / §10 / §19.6)。Server Component。
// design/handoff/project/hf-anon.jsx の Login() を逐語移植(Frame 除外)。
// AuthShell(eyebrow LOG IN)+ バナー + IgButton(client)+ /signup 誘導。
//
// バナー 2 系統(いずれも error 枠の hf-anon バナー意匠):
//  1. `?error=<code>`(OAuth callback 失敗由来、spec §10 L463)→ loginErrorMessage で文言写像。
//  2. `?next=<path>`(JWT 期限切れ・refresh 失敗で middleware が付与、spec §19.6 L462 + §4 L205)
//     →「セッションが切れました」。§19.6 は「ログイン画面 +『セッションが切れました』、?next= に
//     元 path 保持」と明記しており、next 受領 = セッション切れ復帰導線。spec 明示のため実装する。
//     next は IgButton → signInWithInstagram(next) → cookie `login-next` → callback で、ログインし直した後の戻り先になる。
//
// Next.js 16: searchParams は Promise → await する。SEC-2: 内部詳細は文言に出さない。

import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/anon/AuthShell";
import { IgButton } from "@/components/anon/IgButton";
import { Notice } from "@/components/hf";
import { sanitizeNext } from "@/lib/auth/auth-flow";
import { loginErrorMessage } from "@/lib/anon/login-error";

// 題は見出し(おかえりなさい)と別の語にする。
export const metadata: Metadata = { title: "ログイン" };

interface LoginPageProps {
  searchParams: Promise<{ error?: string; next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { error, next } = await searchParams;

  // ?next= 受領(かつ安全な相対パス)= セッション切れ復帰導線(spec §19.6)。
  // 安全な値は IgButton が開始の窓口へ渡し、ログインし直した後の戻り先になる(spec §4 Step7)。
  const safeNext = sanitizeNext(next);
  const sessionExpired = safeNext !== null;
  // ?error= 由来のバナー文言(未知 / 空 / undefined は null)。
  const errorMessage = loginErrorMessage(error);

  return (
    <AuthShell
      eyebrow="LOG IN"
      title="おかえりなさい"
      sub="Instagram のアカウントで続けます。"
    >
      {/* エラーバナー。色は装飾ではなく state なので Quiet Signal の --state-error(vermilion)。 */}
      {errorMessage && (
        <Notice tone="error" mark="regular">
          {errorMessage}
        </Notice>
      )}
      {sessionExpired && (
        <Notice tone="error" mark="regular">
          セッションが切れました。もう一度ログインしてください。
        </Notice>
      )}

      <IgButton next={safeNext ?? undefined} />

      {/* 規約同意文(初めての人は /signup を経ずにここから登録する) */}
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

      {/* サインアップ誘導 */}
      <div className="border-t border-line-soft pt-6 font-ui text-small tracking-jp text-ink">
        はじめての方は{" "}
        <Link
          href="/signup"
          className="text-ink underline decoration-line-strong underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          サインアップ
        </Link>
      </div>
    </AuthShell>
  );
}
