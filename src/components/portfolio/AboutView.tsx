"use client";

// portfolio/AboutView.tsx — About の本体(読むだけ。訪問者のページと、作家画面のプレビュー)。編集は `workspace/AboutPanel.tsx`。
//
// デザインの見本と mock `#s-about`(spec §19.3 / §20.2 / §20.5)。
//   - 円形アバター(clamp(110px,13vw,250px)・リングなし・`data-avatar`)。avatarUrl は IG から
//     リアルタイム取得済み(§11)。next/image unoptimized + 円クリップ。null なら同寸の空円。
//   - 名前: 和(text-name・300)+ 英字(Inter 400 の別の行。無ければ出さない)。肩書は出さない。
//   - 本文 = bio の段落(splitStatementParagraphs)。経歴 = 年 + 内容の 2 列。リンク = 縦に並べた下線リンク。
//   - 見出しは見せない。`<h2>`(ABOUT / STATEMENT / 経歴 — SELECTED / LINKS)は sr-only で残す
//     (損: 消すと読み上げで経歴やリンクへ見出しで飛べなくなる)。
//
// `"use client"` は、丸い画像の `MediaBox` が右クリックなどの受け口を持つため(外すと、訪問者の about が 500 になる)。
// 画像バイナリは IG CDN へ直リンク(unoptimized、§11)。token はここに渡らない(SEC-2)。

import Image from "next/image";
import { Fragment } from "react";
import type { ReactNode } from "react";

import { Label } from "@/components/hf";
import { MediaBox } from "@/components/portfolio/MediaBox";
import { splitStatementParagraphs } from "@/lib/about/about";

/** アバターの実寸(13vw、110〜250px)。next/image の sizes に渡す。 */
const AVATAR_SIZES = "(min-width: 1923px) 250px, 13vw";

export interface AboutIdentity {
  displayName: string;
  displayNameEn: string | null;
}

export interface AboutBiographyItem {
  /** 数にならない字は、作家画面で打っている途中の年(打った字のまま出す)。 */
  year: number | string | null;
  content: string;
}

export interface AboutLinkItem {
  label: string;
  url: string;
}

interface AboutViewProps {
  identity: AboutIdentity;
  avatarUrl: string | null;
  statement: string | null;
  biography: AboutBiographyItem[];
  links: AboutLinkItem[];
}

export function AboutView({ identity, avatarUrl, statement, biography, links }: AboutViewProps) {
  const paragraphs = splitStatementParagraphs(statement);

  return (
    <div className="flex-1 px-side pt-main-top">
      <Avatar url={avatarUrl} />
      <h2 className="sr-only">ABOUT</h2>
      <div className="mt-[clamp(24px,2.6vw,50px)] font-ui text-name font-light leading-[1.5] tracking-[0.08em] text-ink">
        {identity.displayName}
        {identity.displayNameEn && (
          <span className="block font-latin font-normal tracking-name">
            {identity.displayNameEn}
          </span>
        )}
      </div>

      {/* STATEMENT */}
      <Section label="STATEMENT">
        {paragraphs.length === 0 ? (
          <EmptyHint>まだステートメントがありません</EmptyHint>
        ) : (
          <div className="flex max-w-[56em] flex-col gap-[1.2em]">
            {paragraphs.map((p, i) => (
              <div
                key={i}
                className="font-ui text-body leading-[2.1] tracking-jp whitespace-pre-wrap text-ink"
              >
                {p}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* 経歴 — SELECTED */}
      <Section label="経歴 — SELECTED">
        {biography.length === 0 ? (
          <EmptyHint>まだ経歴がありません</EmptyHint>
        ) : (
          <div className="grid grid-cols-1 font-ui text-body leading-[2.1] tracking-jp text-ink md:grid-cols-[max-content_1fr] md:gap-x-[2.5em]">
            {biography.map((b, i) => (
              <Fragment key={i}>
                <span className="mt-[.8em] font-latin font-normal tracking-latin md:mt-0">
                  {b.year ?? ""}
                </span>
                <span>{b.content}</span>
              </Fragment>
            ))}
          </div>
        )}
      </Section>

      {/* LINKS */}
      <Section label="LINKS">
        {links.length === 0 ? (
          <EmptyHint>まだリンクがありません</EmptyHint>
        ) : (
          <div className="flex flex-col items-start gap-[.6em] font-latin text-body font-normal tracking-latin">
            {links.map((l, i) => (
              <a
                key={i}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="relative border-b border-line pb-0.5 text-ink no-underline before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                {l.label}
              </a>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/** 円形アバター: IG 取得画像を円にクリップ。リングなし。null は空円。 */
function Avatar({ url }: { url: string | null }) {
  return (
    <MediaBox
      data-avatar=""
      className="relative size-[clamp(110px,13vw,250px)] flex-none overflow-hidden rounded-full bg-surface"
    >
      {url && (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          sizes={AVATAR_SIZES}
          draggable={false}
          className="rounded-full object-cover"
        />
      )}
    </MediaBox>
  );
}

/** 見出しは見せない(sr-only で残す)。 */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mt-block">
      <Label as="h2" className="sr-only">
        {label}
      </Label>
      {children}
    </section>
  );
}

function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <span className="font-ui text-body text-ink-faint">{children}</span>
  );
}
