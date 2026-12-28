// Contact(訪問者と、作家画面のプレビュー)`/[slug]/contact`(Server Component)。
//
// spec §19.3 / §9:訪問者(anon/authenticated)向けの問い合わせフォーム。
// - 公開可否 `is_contact_form_enabled` を anon 公開 VIEW(profiles_public)で取得。
// - slug 行なし → notFound()(layout でも 404 だが防御)。
// - 公開 OFF(false)、または連絡先のアドレスにメールを送れなくなった止めの印がある→ リダイレクトせず同画面に
//   受付停止メッセージ + フォーム非表示(§19.3)。どちらも `loadContactEnabled` が 1 つの真偽 false で返す。
// - 公開 ON(true)→ ContactView(フォーム + Turnstile + submitContactForm)。
//
// 本人の設定は作家画面の右の枠が持つ(本人が `preview` でなく開いた時は、読む前に返す)。Header/Footer は layout 所有。

import { headers } from "next/headers";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ClosedView, ContactView } from "@/components/portfolio/ContactView";
import { PreviewContact } from "@/components/portfolio/preview/PreviewPages";
import { OwnerShellRefresh } from "@/components/portfolio/workspace/OwnerShellRefresh";
import { loadContactEnabled } from "@/lib/contact/load-contact-settings";
import { isPreview } from "@/lib/portfolio/is-preview";
import { loadOwnerWorkspace } from "@/lib/portfolio/load-owner-settings";
import { SHARE_COPY } from "@/lib/portfolio/share-copy";
import { portfolioMetadata } from "@/lib/portfolio/share-metadata";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

// 公開可否は本人のトグルで即時に変わりうるため動的固定(about/page.tsx 準拠)。
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return portfolioMetadata(slug, "contact", SHARE_COPY);
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!validateSlugFormat(slug).ok || isReservedSlug(slug)) notFound();

  const preview = await isPreview();
  // 本人には layout が作家画面を返し、page の子は出ない。それでも Next は page を走らせるので、読む前に返す。
  if (!preview && (await loadOwnerWorkspace(slug)) !== null) return <OwnerShellRefresh />;

  const enabled = await loadContactEnabled(slug);
  if (enabled === null) notFound();

  // CSP の nonce(src/proxy.ts が request ヘッダ x-nonce に置く)。Turnstile の <Script> に渡す。
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  // プレビューは、作家画面の切り替えで受付の形が変わるので、どちらの時も両方を描ける部品にする。
  if (preview) return <PreviewContact open={enabled} slug={slug} nonce={nonce} />;
  if (!enabled) return <ClosedView />;
  return <ContactView slug={slug} nonce={nonce} />;
}
