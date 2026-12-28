// About(訪問者と、作家画面のプレビュー)`/[slug]/about`(Server Component)。
//
// spec §19.3 / §20.5:作家ステートメント(profiles.bio)・経歴(profile_biography)・
// リンク(profile_links)はテキストを公開 VIEW(anon)で、プロフィール画像(アバター)は
// 表示のときに IG から取得する(同じ作家への取得はサーバのメモリに最長 60 秒持った結果を使い回す。`ig-memo.ts`・§11)。
// よって動的レンダリング固定(B6 page.tsx 準拠)。
//
// - loadAboutData(slug) が null(存在しない slug)→ notFound()(layout でも 404 だが防御)。
// - 作家画面(本人が `preview` でなく開いた時)では、読む前に返す。編集は作家画面の右の枠が持つ。
// - ヘッダー/フッターは layout が描画するので page では出さない(B6 シェル)。

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AboutView } from "@/components/portfolio/AboutView";
import { PreviewAbout } from "@/components/portfolio/preview/PreviewPages";
import { OwnerShellRefresh } from "@/components/portfolio/workspace/OwnerShellRefresh";
import { isPreview } from "@/lib/portfolio/is-preview";
import { loadAboutData } from "@/lib/portfolio/load-about";
import { loadOwnerWorkspace } from "@/lib/portfolio/load-owner-settings";
import { SHARE_COPY } from "@/lib/portfolio/share-copy";
import { portfolioMetadata } from "@/lib/portfolio/share-metadata";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

// アバターの IG 取得の呼び出し + 本人 claim 判定を毎回通すため動的固定(§11)。
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return portfolioMetadata(slug, "about", SHARE_COPY);
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!validateSlugFormat(slug).ok || isReservedSlug(slug)) notFound();

  const preview = await isPreview();
  // 本人には layout が作家画面を返し、page の子は出ない。それでも Next は page を走らせるので、読む前に返す。
  if (!preview && (await loadOwnerWorkspace(slug)) !== null) return <OwnerShellRefresh />;

  const data = await loadAboutData(slug);
  if (data === null) notFound();

  const View = preview ? PreviewAbout : AboutView;
  return (
    <View
      identity={{
        displayName: data.identity.displayName,
        displayNameEn: data.identity.displayNameEn,
      }}
      avatarUrl={data.avatarUrl}
      statement={data.statement}
      biography={data.biography}
      links={data.links}
    />
  );
}
