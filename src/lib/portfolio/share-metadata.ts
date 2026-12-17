/**
 * ポートフォリオ 3 画面の共有メタデータ。
 *
 * - **文言を持たない**: 題の形・bio が空のときの文・検索の既定は `ShareCopy`(`copy`)で受け取る
 *   (実体は段 B の `share-copy.ts`)。ここは組み立てだけ。
 * - 作家名はヘッダーと同じ規則 `display_name_en || display_name`(`[slug]/layout.tsx` の footerName と同じ)。
 * - `title: { absolute }`: `title.template` は同じ segment の page に効かないので、組み立て済みの題を渡す。
 * - og:url の基点 `metadataBase` は root layout の metadata(信頼 env `APP_PUBLIC_URL`・Host ヘッダ由来にしない・
 *   spec §1・§15)を継ぐ。ここでは持たない。
 * - root layout の `openGraph`・`twitter`(画像・site_name・大きいカード)は、ここの `openGraph`・`twitter` が
 *   丸ごと置き換える。画像は入れない(`twitter:card = summary`)。404 の題は足さない(root の `MossGrid` + Next の自動 noindex)。
 */

import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

import { loadPortfolioHeader, type PortfolioHeaderData } from "./load-portfolio";

export type ShareView = "gallery" | "about" | "contact";

export type ShareCopy = {
  title(view: ShareView, name: string): string;
  emptyBioDescription(name: string): string;
  indexable: boolean;
};

const DESCRIPTION_MAX = 120;

const VIEW_PATH: Record<ShareView, string> = {
  gallery: "",
  about: "/about",
  contact: "/contact",
};

/** 空白(改行を含む)を 1 つの空白へ畳み、120 コードポイントを超えたら 119 + `…`。空なら null。 */
function bioToDescription(bio: string | null): string | null {
  if (bio === null) return null;
  const folded = bio.replace(/\s+/g, " ").trim();
  if (folded === "") return null;
  const points = Array.from(folded);
  if (points.length <= DESCRIPTION_MAX) return folded;
  return `${points.slice(0, DESCRIPTION_MAX - 1).join("")}…`;
}

export function buildPortfolioMetadata(args: {
  slug: string;
  view: ShareView;
  profile: Pick<
    PortfolioHeaderData,
    "display_name" | "display_name_en" | "bio"
  >;
  copy: ShareCopy;
}): Metadata {
  const { slug, view, profile, copy } = args;
  const name = profile.display_name_en || profile.display_name || "";
  const title = copy.title(view, name);
  const description =
    bioToDescription(profile.bio) ?? copy.emptyBioDescription(name);

  return {
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      url: `/${slug}${VIEW_PATH[view]}`,
      type: "website",
    },
    twitter: { card: "summary" },
    ...(copy.indexable ? {} : { robots: { index: false } }),
  };
}

/** page の `generateMetadata` から呼ぶ。形式違反・予約・行なしは `notFound()`(layout と同じ判定)。 */
export async function portfolioMetadata(
  slug: string,
  view: ShareView,
  copy: ShareCopy,
): Promise<Metadata> {
  if (!validateSlugFormat(slug).ok || isReservedSlug(slug)) notFound();
  const profile = await loadPortfolioHeader(slug);
  if (profile === null) notFound();
  return buildPortfolioMetadata({
    slug,
    view,
    profile,
    copy,
  });
}
