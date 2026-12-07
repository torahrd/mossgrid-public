// 公開ポートフォリオ `/[slug]` の訪問者シェル(Server Component)。
//
// spec §19.1(2 ルート完全分離): 訪問者ポートフォリオは PortfolioHeader + PortfolioFooter で
// 構成する。サインアップ候補 anon 用の AnonNav / AnonFooter は混在させない。
//
// 本人/訪問者兼用(§19.1 L429): ヘッダー右上のハンバーガーは本人時のみ表示(isOwner)。
// フッターの「MossGrid でつくる →」は訪問者だけ(§19.1 唯一の転換点)。
// 表示用プロフィール(display_name 等)は profiles_public を anon 経路で取得(§2)。
// slug が存在しなければ notFound()(404 = §19.3)。

import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { REAUTH_FAILED_COOKIE } from "@/lib/auth/account-deletion-reauth";
import { OwnerDeliveryNotice } from "@/components/portfolio/OwnerDeliveryNotice";
import { PortfolioFooter } from "@/components/portfolio/PortfolioFooter";
import { PortfolioHeader } from "@/components/portfolio/PortfolioHeader";
import { loadOwnerSettings } from "@/lib/portfolio/load-owner-settings";
import { loadPortfolioHeader, whenOwner } from "@/lib/portfolio/load-portfolio";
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

  // ヘッダーの読みと「本人の判定 → 本人メニュー設定」を同時に始める(待ちを重ねる。2026-12-07 response-speed-2)。
  // 本人メニュー設定は **owner 時のみ** 取得(非 owner では本人 RLS 読取を一切しない = `whenOwner` が守る)。
  const [header, ownerPart] = await Promise.all([
    loadPortfolioHeader(slug),
    whenOwner(slug, () => loadOwnerSettings(slug)),
  ]);
  if (header === null) notFound();

  const owner = ownerPart.owner;
  const ownerSettings = ownerPart.value;

  // 退会の再確認が失敗して戻ったか(本人のときだけ読む。cookie は Max-Age=30 で消える。LP のトーストと同じ扱い)。
  const deletionReauthFailed =
    owner && (await cookies()).get(REAUTH_FAILED_COOKIE)?.value !== undefined;

  // display_name は handle_new_user 後・setup 完了済なら非 NULL。公開 VIEW に行があれば
  // setup 済の前提だが、防御的に空文字へ畳む(© / 作家名表記が壊れないように)。
  const displayName = header.display_name ?? "";
  // ヘッダーの名前と © は同じ(英字名があればそれ、無ければ和名)。
  const footerName = header.display_name_en || displayName;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-paper">
      <PortfolioHeader
        slug={slug}
        displayName={displayName}
        displayNameEn={header.display_name_en}
        owner={owner}
        deletionReauthFailed={deletionReauthFailed}
        {...(ownerSettings ? { ownerSettings } : {})}
      />
      {/* 連絡先のアドレスにメールが届かなくなった本人にだけ、ヘッダーの下に帯を出す。訪問者には出さない。 */}
      {owner && ownerSettings?.contactDeliveryBlocked === true && (
        <OwnerDeliveryNotice />
      )}
      <div className="flex flex-1 flex-col">{children}</div>
      <PortfolioFooter name={footerName} owner={owner} />
    </div>
  );
}
