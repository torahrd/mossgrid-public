// 初期セットアップ `/setup`(初回ログイン後、spec §19.3 L436 / §6 #3-5)。Server Component。
// design/handoff/project/hf-setup.jsx を逐語移植(Frame アートボード枠は除外)。
//
// アクセス制御は proxy(src/proxy.ts)が担う(未認証 → /login、セットアップ済 →
// /[slug])。本ページは Server Action と整合する防御的 getUser() を行い、
// profiles の既存 url_slug を初期値として Client フォームに渡す(サンプル定数 ARTIST は
// 使わない = 本人実データ画面)。動的部分(入力・利用可否・モーダル)は SetupForm(client)。

import { redirect } from "next/navigation";

import { SetupForm } from "@/components/setup/SetupForm";
import { Wordmark } from "@/components/hf";
import { env } from "@/lib/env";
import { publicHostOf } from "@/lib/portfolio/public-host";
import { createClient } from "@/lib/supabase/server";

export default async function SetupPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  // proxy が未認証を弾く前提だが、Server Component 側でも防御する(SEC-2: 詳細は出さない)。
  if (user === null) redirect("/login");

  // 既存 url_slug を初期値に(handle_new_user は url_slug=NULL 行を作成済。NULL は空文字へ)。
  const { data: profile } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug")
    .eq("id", user.id)
    .single();

  const initialSlug = profile?.url_slug ?? "";

  return (
    <div className="flex flex-1 flex-col bg-paper">
      {/* ヘッダー(hf-setup の上部バー) */}
      <div className="flex flex-none items-baseline bg-paper px-side pt-hdr-top">
        <Wordmark />
        <span className="ml-auto font-latin text-small font-normal tracking-latin text-ink-muted">
          初期セットアップ
        </span>
      </div>

      <div className="flex flex-1 justify-center px-5 pb-16 pt-[clamp(60px,10vw,200px)]">
        <div className="flex w-[520px] max-w-full flex-col gap-8">
          <SetupForm initialSlug={initialSlug} host={publicHostOf(env.APP_PUBLIC_URL)} />
        </div>
      </div>
    </div>
  );
}
