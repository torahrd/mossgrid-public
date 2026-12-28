/**
 * 作家の 3 ページ(gallery・about・contact)の一覧と、URL との対応。
 *
 * proxy(枠の許可)・作家画面・プレビューの橋が同じ物を使う(ページを足す時はここだけを直す)。
 */

import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

export const PAGES = ["gallery", "about", "contact"] as const;
export type Page = (typeof PAGES)[number];

/** 作家のページの path。 */
export function hrefOf(slug: string, page: Page): string {
  return page === "gallery" ? `/${slug}` : `/${slug}/${page}`;
}

/** path がこの作家の 3 ページのどれか。違えば null。 */
export function pageOf(slug: string, path: string): Page | null {
  return PAGES.find((page) => hrefOf(slug, page) === path) ?? null;
}

/** path が、どれかの作家の 3 ページか(slug の形が正しく、予約語でない)。枠に出してよい path の判定に使う。 */
export function previewPath(path: string): boolean {
  const slug = path.split("/")[1] ?? "";
  return validateSlugFormat(slug).ok && !isReservedSlug(slug) && pageOf(slug, path) !== null;
}
