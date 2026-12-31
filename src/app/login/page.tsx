// ログイン `/login`(spec §19.3 / §10 / §19.6)。Server Component。
// 動く犬の印・バナー・ボタン(IgButton)・同意の文・/signup への誘導。寸法は 1920 幅のデザインの比。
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

import { AuthShell, Breakable } from "@/components/anon/AuthShell";
import { ComingSoonDialog } from "@/components/anon/ComingSoonDialog";
import { ConsentNote } from "@/components/anon/ConsentNote";
import { IgButton } from "@/components/anon/IgButton";
import { LoopVideo } from "@/components/anon/LoopVideo";
import { MARK_MOTION_SRC, MARK_STILL_SRC } from "@/components/anon/media";
import { SiteAnalytics } from "@/components/anon/SiteAnalytics";
import { Squares } from "@/components/anon/Squares";
import { Notice, SERVICE } from "@/components/hf";
import { sanitizeNext } from "@/lib/auth/auth-flow";
import { loginErrorMessage } from "@/lib/anon/login-error";

/** 見えない見出しと題で同じ字を使う。 */
const TITLE = "ログイン";

export const metadata: Metadata = { title: TITLE };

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
      title={TITLE}
      className="pt-11 pb-27.5 md:pt-[clamp(95px,12.4vw,238px)] md:pb-[clamp(110px,11.8vw,227px)]"
    >
      {/* 失敗・期限切れの知らせがある時は、それを隠さないため出さない。 */}
      {!errorMessage && !sessionExpired && <ComingSoonDialog />}
      <Squares edge="right" className="absolute top-30 right-0 md:top-[min(17.76vw,341px)]" />
      <Squares edge="bottom" className="absolute bottom-0 left-6 md:left-[min(5.99vw,115px)]" />

      {/* 動く印。動画の上下は白い余白なので、下のボタンとの間は詰める。 */}
      <LoopVideo
        src={MARK_MOTION_SRC}
        poster={MARK_STILL_SRC}
        label={SERVICE}
        className="size-[clamp(120px,12.083vw,232px)]"
      />

      {/* エラーバナー。色は装飾ではなく状態なので、文言とセットの状態色を使う。 */}
      <div className="relative mb-6 flex w-full max-w-[520px] flex-col gap-4 text-left font-light empty:hidden md:mb-0">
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
      </div>

      {/* 規約の同意の文は、初めての人が /signup を経ずにここから登録することもあるため置く。 */}
      <div className="mt-0 md:mt-[min(2.29vw,44px)]">
        <IgButton
          label="Instagramでログイン"
          size="xl"
          glyph={false}
          next={safeNext ?? undefined}
          footer={<ConsentNote />}
        />
      </div>

      <p className="mt-5.5 text-balance leading-[1.75] md:mt-[clamp(14px,1.09vw,21px)]">
        <Breakable>MossGridアカウントの|ご利用は|はじめてですか？</Breakable>
      </p>
      <Link
        href="/signup"
        className="relative leading-[1.75] underline underline-offset-[0.2em] before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        はじめての方はこちら！
      </Link>
      <SiteAnalytics title={metadata.title} />
    </AuthShell>
  );
}
