// LP `/`(spec §19.3 / §10 / §19.1)。Server Component。
// 見出し → 3D の枠(HeroStage) → 誘い → サンプル → 料金。寸法は 1920 幅のデザインの比で、
// それより広い画面では大きくしない。48rem 未満も、デザインの 1 行が 1 行に入る字の大きさにする。
// 帯・メニュー・フッターの「サンプル」「プラン」「料金」は、区画の id(sample・pricing)へ移る。
// サンプルの絵は実体ポートフォリオへリンクしない(spec §19.1「静的イメージ・実体へリンクしない」)。
// 削除完了 Cookie を cookies() で Server 検出し、存在時のみ DeletionToast を一度きり描画(§8/§19.2)。

import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { AnonShell } from "@/components/anon/AnonShell";
import { Breakable } from "@/components/anon/AuthShell";
import { ConsentNote } from "@/components/anon/ConsentNote";
import { DeletionToast } from "@/components/anon/DeletionToast";
import { HeroStage } from "@/components/anon/HeroStage";
import { CircleArrow, DownArrow, MarkBadge } from "@/components/anon/icons";
import {
  SAMPLE_PAGE_SMALL_SRC,
  SAMPLE_PAGE_SRC,
  WASH_BLUE_SMALL_SRC,
  WASH_BLUE_SRC,
  WASH_GRAY_SMALL_SRC,
  WASH_GRAY_SRC,
} from "@/components/anon/media";
import { PolicyChangeNotice } from "@/components/anon/PolicyChangeNotice";
import { SiteAnalytics } from "@/components/anon/SiteAnalytics";
import { Squares } from "@/components/anon/Squares";
import { BtnLink, SERVICE } from "@/components/hf";
import { cn } from "@/lib/utils";

/** 検索結果・共有カードの題と説明の字。画面の見出しとは別に持つ。 */
const TITLE_HEADING = "作品を、ひとつの場所に。";
const DESCRIPTION = "Instagram とつないで、あなたの作品をまとめて公開する。";

// 題は root の template を使わず「MossGrid | 見出し」を組んで渡す(同じ階層の root layout には template が効かない)。
export const metadata: Metadata = {
  title: { absolute: `${SERVICE} | ${TITLE_HEADING}` },
  description: DESCRIPTION,
};

/** 削除完了 Cookie 名(spec §8: `account-deletion-toast`、HttpOnly/maxAge=30)。 */
const DELETION_TOAST_COOKIE = "account-deletion-toast";

/** 画面の見出し。外がデザインの行・中が、入らない幅で折ってよい句。 */
const HEADING: ReadonlyArray<readonly [string, string]> = [
  ["Instagramを", "そのままWebサイトに、"],
  ["Instagramアカウントと", "Webサイトが連動!!"],
];

/** 注意書き(spec §19.3)。「|」は行を折ってよい所。 */
const NOTES: ReadonlyArray<string> = [
  "Business・Creator |アカウント限定で|ご利用いただけます。",
  "取得するのは、|投稿と|プロフィールの|情報のみです。",
  "連携は|いつでも|解除できます。",
];

/** 料金の 2 つの枠。 */
const PRICING: ReadonlyArray<{ price: string; lines: readonly [string, string]; label: string; href: string }> = [
  {
    price: "¥0",
    lines: ["はじめの2週間はトライアル期間で、", "無料でご利用いただけます。"],
    label: "はじめる",
    href: "/signup",
  },
  {
    price: "¥800",
    lines: ["全機能をご利用いただけます。", "追加料金などは一切ありません。"],
    label: "ログイン",
    href: "/login",
  },
];

/** 水彩の地。使う側は relative にする。 */
function Wash({ src, small, className }: { src: string; small: string; className?: string }) {
  return (
    <picture>
      <source media="(width < 48rem)" srcSet={small} />
      <img src={src} alt="" loading="lazy" className={cn("absolute inset-0 size-full object-cover", className)} />
    </picture>
  );
}

/** デザインの 1 行。入らない幅では、中の句(Phrase)の間でだけ折る。 */
function Line({ children }: { children: ReactNode }) {
  return <span className="block">{children}</span>;
}

/** 途中で折らない句。 */
function Phrase({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap">{children}</span>;
}

export default async function Home() {
  const cookieStore = await cookies();
  const showDeletionToast =
    cookieStore.get(DELETION_TOAST_COOKIE)?.value !== undefined;

  return (
    <AnonShell>
      {showDeletionToast && <DeletionToast />}
      <PolicyChangeNotice place="top" />

      <h1 className="mx-auto w-full max-w-[1920px] px-5 pt-9 pb-5 font-anon text-display font-bold leading-[1.25] text-ink md:px-[min(4.167vw,80px)] md:pt-[min(7.917vw,152px)] md:pb-[min(4.323vw,83px)]">
        {HEADING.map((line) => (
          <Line key={line[0]}>
            {line.map((part) => (
              <Phrase key={part}>{part}</Phrase>
            ))}
          </Line>
        ))}
      </h1>

      <HeroStage />

      {/* 誘い。四角の飾りは、上の 3D の枠と下の区画に少し重なる。 */}
      <section className="relative overflow-x-clip font-anon font-normal text-ink">
        <Wash src={WASH_BLUE_SRC} small={WASH_BLUE_SMALL_SRC} />
        <Squares edge="left" className="absolute -top-[clamp(14px,3.386vw,65px)] left-0" />
        <Squares edge="right" className="absolute right-0 -bottom-[clamp(14px,3.386vw,65px)]" />
        <div className="relative flex flex-col items-center pt-14 pb-16 md:pt-[min(8.229vw,158px)] md:pb-[min(11.59vw,222.5px)]">
          <h2 className="text-center text-display font-bold leading-[1.25]">
            <Line>
              <Phrase>今すぐ1clickで</Phrase>
            </Line>
            <Line>
              <Phrase>あなたの</Phrase>
              <Phrase>ポートフォリオサイトを！</Phrase>
            </Line>
          </h2>

          <Link
            href="/signup"
            className="relative mt-10 flex items-start gap-2 whitespace-nowrap text-cta font-bold leading-none text-moss-deep focus-visible:outline-2 focus-visible:outline-offset-[0.1em] focus-visible:outline-ink md:mt-[min(8.05vw,154.5px)]"
          >
            <CircleArrow className="mt-[0.14em] size-[0.577em] flex-none md:absolute md:top-[0.153em] md:right-full md:mt-0 md:mr-[0.206em] md:size-[0.5em]" />
            <span className="underline decoration-[0.05em] underline-offset-[0.1em]">Create Now!!</span>
          </Link>

          <div className="mt-9.5 flex flex-col items-center px-5 text-center text-anon-ink md:mt-[min(11.15vw,214px)]">
            <ConsentNote />
            <ol className="mt-6.5 text-left text-note leading-[1.75] text-ink md:mt-[min(6.17vw,118.5px)] md:leading-[1.815]">
              {NOTES.map((note) => (
                <li
                  key={note}
                  className="relative pl-[1.78em] [counter-increment:note] before:absolute before:left-0 before:content-[counter(note)]"
                >
                  <Breakable>{note}</Breakable>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* サンプル。左に 3 行・右に印。絵は、48rem 以上は印の下、未満は全体の下。 */}
      <section
        id="sample"
        tabIndex={-1}
        aria-labelledby="sample-title"
        className="focus:outline-none mx-auto grid w-full max-w-[1920px] grid-cols-[auto_1fr] px-5 pt-14 pb-12.5 md:grid-cols-[minmax(0,1fr)_min(52.24vw,1003px)] md:px-[min(4.167vw,80px)] md:pt-[min(8.229vw,158px)] md:pb-[min(5.885vw,113px)]"
      >
        <div className="whitespace-nowrap font-[family-name:var(--font-noto-sans-jp)] text-sample font-medium leading-[1.82] text-ink">
          <h2 id="sample-title">Sample:</h2>
          <p>Instagram account</p>
          <DownArrow className="mt-2 mb-2.5 ml-2.5 h-[22px] md:mt-[min(2.396vw,46px)] md:mb-[min(2.8vw,53.5px)] md:ml-[min(2.135vw,41px)] md:h-[min(4.27vw,82px)]" />
          <p>Portfolio site</p>
        </div>
        <div className="contents md:mt-[min(15.31vw,294px)] md:flex md:flex-col md:items-center">
          <div className="flex flex-col items-center self-end md:self-auto">
            <MarkBadge className="size-[72px] md:size-[clamp(96px,10.21vw,196px)]" />
            <DownArrow className="mt-3.5 mb-4 h-[22px] md:mt-[min(5.78vw,111px)] md:mb-[min(6.82vw,131px)] md:h-[min(2.552vw,49px)]" />
          </div>
          {/* スマホの幅は作家ページのスマホの形(1 列)。広い所で縦に伸びすぎないよう、幅に上限を置く。 */}
          <picture className="col-span-2 mt-3 ml-auto block w-full max-w-[420px] md:mt-0 md:max-w-none">
            <source media="(width < 48rem)" srcSet={SAMPLE_PAGE_SMALL_SRC} width={1206} height={3174} />
            <img
              src={SAMPLE_PAGE_SRC}
              alt={`${SERVICE} で作ったポートフォリオサイトの例`}
              width={1772}
              height={1207}
              loading="lazy"
              className="h-auto w-full border-[0.5px] border-card-line bg-sunk"
            />
          </picture>
        </div>
      </section>

      {/* 料金。1 文 1 要素で縦に積む(文を足しても下へ続く)。 */}
      <section
        id="pricing"
        tabIndex={-1}
        aria-labelledby="pricing-title"
        className="focus:outline-none relative overflow-x-clip px-5 pt-11.5 pb-11.5 text-center font-anon text-plan font-bold leading-[1.6] text-anon-ink md:pt-[min(3.57vw,68.5px)] md:pb-[min(4.688vw,90px)]"
      >
        <Wash src={WASH_GRAY_SRC} small={WASH_GRAY_SMALL_SRC} className="object-top" />
        <div className="relative flex flex-col items-center">
          <h2 id="pricing-title">
            <Line>
              <Phrase>無料のトライアル期間あり、</Phrase>
            </Line>
            <Line>
              <Phrase>シンプルな料金プランで、</Phrase>
              <Phrase>全機能がご利用できます！</Phrase>
            </Line>
          </h2>
          <p className="mt-6 whitespace-nowrap md:mt-[min(3.62vw,69.5px)]">
            はじめの
            <span className="mx-[0.28em] text-plan-big leading-none">Free</span>
            2週間
          </p>
          <p className="mt-3 md:mt-[min(1.9vw,36.5px)]">
            <Phrase>
              <span className="mr-[0.14em] text-plan-big leading-none">800</span>
              円／月で、
            </Phrase>
            <Phrase>全機能がご利用できます。</Phrase>
          </p>
          <p className="mt-2 md:mt-[min(1.094vw,21px)]">
            <Phrase>複雑な追加料金などは、</Phrase>
            <Phrase>一切ありません。</Phrase>
          </p>

          <div className="mt-6 flex w-full flex-col items-center gap-4 md:mt-[min(2.526vw,48.5px)] md:flex-row md:justify-center md:gap-[clamp(24px,6.146vw,118px)]">
            {PRICING.map(({ price, lines, label, href }) => (
              <div
                key={price}
                className="flex w-full max-w-[310px] flex-col items-center rounded-[clamp(32px,2.76vw,53px)] bg-paper px-3.5 pt-5.5 pb-6 text-anon leading-[1.7] md:w-[clamp(300px,23.9vw,459px)] md:max-w-none md:pt-[clamp(20px,1.823vw,35px)] md:pb-[clamp(20px,1.146vw,22px)] md:leading-[1.4]"
              >
                <p className="text-price leading-none">
                  {price}
                  <span className="text-[0.43em]">／月</span>
                </p>
                <p className="mt-3.5 mb-4 md:mt-[clamp(14px,1.854vw,35.5px)] md:mb-[clamp(16px,2vw,38.5px)]">
                  {lines.map((line) => (
                    <Line key={line}>
                      <Phrase>{line}</Phrase>
                    </Line>
                  ))}
                </p>
                <BtnLink label={label} href={href} size="lg" className="min-w-[clamp(150px,9.115vw,175px)]" />
              </div>
            ))}
          </div>

          <p className="mt-6 text-consent font-normal leading-[1.7] text-ink md:mt-[min(2.578vw,49.5px)]">
            <Phrase>料金などの内容は、</Phrase>
            <Phrase>公開までに変更する可能性があります。</Phrase>
          </p>
          <ConsentNote
            lead="ご利用の前に "
            particle=" を、"
            rest="必ずご確認ください。"
            className="mt-1 font-normal text-ink"
          />
        </div>
      </section>
      <SiteAnalytics title={metadata.title} />
    </AnonShell>
  );
}
