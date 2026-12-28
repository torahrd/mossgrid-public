// Products(訪問者と、作家画面のプレビュー)`/[slug]`(Server Component)。
//
// spec §11 / §19.3 / §20.2:投稿は DB 非保存。表示のときに IG Graph API から取得し、同じ作家への取得は
// サーバのメモリに最長 60 秒(失敗は 10 秒)持った結果を使い回す(`ig-memo.ts`。DB・ファイル・外の保持には書かない)。
// ここで取るのは 1 ページ目(10 件。続きは 50 件ずつ)だけ。続きは、下へ送ったときに Route Handler `GET /api/works/[slug]` から取る(works-no-limit)。
// 本人の判定と公開の切り替えを毎回見るため、動的レンダリング固定(ページ自体はキャッシュしない)。media 取得は Service Role 経路(§2)。
//
// 状態:
// - ok            → 作品グリッド(0 件で続きも無ければ控えめメッセージ、S-4。続きがあれば続きの欄が取りに行く)。
// - revoked       → γ「現在作品を更新中です」(IG token 失効、§19.4)。
// - upstream_error→ 同 γ(5xx/network/非JSON/parse 失敗、S-3。UI 文言は revoked と同一)。
// - 本人の時は、作品が取れているかに関わらず、作家の状態を本人の行から読む(訪問者・他人のセッションは読まない)。
//   reauth_required(作品が取れない時) → γ の代わりに知らせとボタン。ほかの状態の知らせは作家画面が出す(`OwnerNotices`)。
// - 作家画面(本人が `preview` でなく開いた時)では、作品を読む前に返す(無いと、使わない作品のデータが応答に載る)。
// - slug 行なし   → notFound()(layout でも 404 になるが、念のため page でも防御)。

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProductsView } from "@/components/portfolio/ProductsView";
import { OwnerShellRefresh } from "@/components/portfolio/workspace/OwnerShellRefresh";
import { isPreview } from "@/lib/portfolio/is-preview";
import { loadOwnerAccountNotice } from "@/lib/portfolio/load-owner-account-notice";
import { loadOwnerWorkspace } from "@/lib/portfolio/load-owner-settings";
import { loadPortfolioMedia, whenOwner } from "@/lib/portfolio/load-portfolio";
import { galleryStateFor } from "@/lib/portfolio/owner-account-notice";
import { SHARE_COPY } from "@/lib/portfolio/share-copy";
import { portfolioMetadata } from "@/lib/portfolio/share-metadata";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

// 本人の判定・公開の切り替え・IG 取得の呼び出しを毎回通すため動的固定(§11)。
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return portfolioMetadata(slug, "gallery", SHARE_COPY);
}

export default async function ProductsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!validateSlugFormat(slug).ok || isReservedSlug(slug)) notFound();

  // 本人には layout が作家画面を返し、page の子は出ない。それでも Next は page を走らせるので、読む前に返す。
  if (!(await isPreview()) && (await loadOwnerWorkspace(slug)) !== null) return <OwnerShellRefresh />;

  // 作品の読みと「本人の判定 → 本人の知らせ」を同時に始める(待ちを重ねる。2026-12-07 response-speed-2)。
  // 本人かは claim を見るだけで DB へ行かない。本人の時だけ状態を読む(訪問者・他人のセッションは読まない = `whenOwner` が守る)。
  const [media, ownerPart] = await Promise.all([
    loadPortfolioMedia(slug),
    whenOwner(slug, () => loadOwnerAccountNotice()),
  ]);
  if (media === null) notFound();

  const owner = ownerPart.owner;
  const notice = ownerPart.value;

  // revoked / upstream_error は同一 γ(updating)に畳む(S-3)。本人で reauth_required の時だけ reauth。
  const state = galleryStateFor(media, owner, notice);

  return <ProductsView state={state} slug={slug} />;
}
