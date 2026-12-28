// 作家のページ `/[slug]` の外枠(Server Component)。
//
// spec §19.1(2 ルート完全分離): 作家のページは PortfolioHeader + PortfolioFooter で
// 構成する。サインアップ候補 anon 用の AnonHeader / AnonFooter は混在させない。
//
// 開いた人で 3 つに分かれる:
// - 本人: 作家画面(左にプレビューの枠・右に編集)だけを返す。page は子を出さない(`OwnerShellRefresh`)。
// - `?preview=1`(作家画面の左の枠。だれが開いても同じ): 訪問者の形 + 親との橋(`PreviewShell`)。
// - 訪問者: 訪問者の形。
// 表示用プロフィール(display_name 等)は profiles_public を anon 経路で取得(§2)。
// slug が存在しなければ notFound()(404 = §19.3)。

import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { PortfolioFooter } from "@/components/portfolio/PortfolioFooter";
import { PortfolioHeader } from "@/components/portfolio/PortfolioHeader";
import { PreviewShell } from "@/components/portfolio/preview/PreviewShell";
import { OwnerWorkspace } from "@/components/portfolio/workspace/OwnerWorkspace";
import { REAUTH_FAILED_COOKIE } from "@/lib/auth/account-deletion-reauth";
import { isPreview } from "@/lib/portfolio/is-preview";
import { loadOwnerWorkspace } from "@/lib/portfolio/load-owner-settings";
import { loadPortfolioHeader } from "@/lib/portfolio/load-portfolio";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

export default async function PortfolioLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!validateSlugFormat(slug).ok || isReservedSlug(slug)) notFound();

  const preview = await isPreview();
  // ヘッダーの読みと、本人の時の作家画面の読みを同時に始める(待ちを重ねる。2026-12-07 response-speed-2)。
  const [header, workspace] = await Promise.all([
    loadPortfolioHeader(slug),
    preview ? null : loadOwnerWorkspace(slug),
  ]);
  if (header === null) notFound();

  if (workspace !== null) {
    // 退会の再確認が失敗して戻ったか(cookie は Max-Age=30 で消える。LP のトーストと同じ扱い)。
    const deletionReauthFailed = (await cookies()).get(REAUTH_FAILED_COOKIE)?.value !== undefined;
    return (
      <OwnerWorkspace
        key={slug}
        slug={slug}
        {...workspace}
        deletionReauthFailed={deletionReauthFailed}
      />
    );
  }

  // display_name は handle_new_user 後・setup 完了済なら非 NULL。公開 VIEW に行があれば
  // setup 済の前提だが、防御的に空文字へ畳む(© / 作家名表記が壊れないように)。
  const names = { displayName: header.display_name ?? "", displayNameEn: header.display_name_en };

  if (preview) {
    return (
      <PreviewShell slug={slug} {...names}>
        {children}
      </PreviewShell>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-paper">
      <PortfolioHeader slug={slug} {...names} />
      <div className="flex flex-1 flex-col">{children}</div>
      {/* ヘッダーの名前と © は同じ(英字名があればそれ、無ければ和名)。 */}
      <PortfolioFooter name={names.displayNameEn || names.displayName} />
    </div>
  );
}
