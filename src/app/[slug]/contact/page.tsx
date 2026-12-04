// Contact(訪問者)`/[slug]/contact`(Server Component)。
//
// spec §19.3 / §9:訪問者(anon/authenticated)向けの問い合わせフォーム。
// - 公開可否 `is_contact_form_enabled` を anon 公開 VIEW(profiles_public)で取得。
// - slug 行なし → notFound()(layout でも 404 だが防御)。
// - 公開 OFF(false)、または連絡先のアドレスにメールを送れなくなった止めの印がある→ リダイレクトせず同画面に
//   受付停止メッセージ + フォーム非表示(§19.3)。どちらも `loadContactEnabled` が 1 つの真偽 false で返す。
// - 公開 ON(true)→ ContactView(フォーム + Turnstile + submitContactForm)。
//
// 本人特有の編集モードは無い(Contact は訪問者フォーム)。よって isOwner は page で呼ばない
// (ハンバーガーは layout 側の PortfolioHeader が本人時に担保)。Header/Footer は layout 所有。

import { headers } from "next/headers";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ClosedView, ContactView } from "@/components/portfolio/ContactView";
import { loadContactEnabled } from "@/lib/contact/load-contact-settings";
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

  const enabled = await loadContactEnabled(slug);
  if (enabled === null) notFound();

  if (!enabled) return <ClosedView />;

  // CSP の nonce(src/proxy.ts が request ヘッダ x-nonce に置く)。Turnstile の <Script> に渡す。
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return <ContactView slug={slug} nonce={nonce} />;
}
