// はじめる `/signup`(spec §19.3 / §10)。Server Component。
// Instagram の公式の印・ボタン(IgButton)・同意の文・/login への誘導・アカウントの種類を変える手順。
// 寸法は 1920 幅のデザインの比。48rem 未満は縦 1 列で、四角の飾りは右上の 1 つだけ。

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { AuthShell, Breakable } from "@/components/anon/AuthShell";
import { ComingSoonDialog } from "@/components/anon/ComingSoonDialog";
import { ConsentNote } from "@/components/anon/ConsentNote";
import { IgButton } from "@/components/anon/IgButton";
import { INSTAGRAM_GLYPH_SRC } from "@/components/anon/media";
import { SiteAnalytics } from "@/components/anon/SiteAnalytics";
import { Squares } from "@/components/anon/Squares";

/** 見出しと題で同じ字を使う。 */
const TITLE = "はじめる";

export const metadata: Metadata = { title: TITLE };

/** 「設定方法を確認する。」の行き先。 */
const STEPS_ID = "account-type";

/** 手順(項目の名前は Instagram のヘルプの日本語の表示と同じ)。2 つの違いは、選ぶ種類の所だけ。「|」は行を折ってよい所。
 * 助詞が行の頭に来ない様に、空きの後の助詞は、折れない空き(\u00a0)でつなぐ(かぎ括弧の後の助詞は Breakable がつなぐ)。 */
const STEPS: ReadonlyArray<{ title: string; items: ReadonlyArray<string> }> = [
  {
    title: "ビジネスアカウントに|変更する手順",
    items: [
      "Instagramアプリの|プロフィールから、|設定とアクティビティ\u00a0を開きます。",
      "アカウントの種類とツール\u00a0から、|アカウントタイプの|「プロアカウントに切り替える」を|タップします。",
      "画面の案内に従って 次へ\u00a0を進み、|ビジネス内容に合う カテゴリ\u00a0を選びます。",
      "アカウントタイプの|選択画面で ビジネス\u00a0を選び、|次へ\u00a0をタップします。",
      "表示される|連絡先情報を確認・入力し|「次へ」をタップします。|連絡先を|非表示にして|先へ進むこともできます。",
      "必要に応じて|Facebookページを連携し、|案内を完了します。",
    ],
  },
  {
    title: "クリエイターアカウントに|変更する手順",
    items: [
      "Instagramアプリの|プロフィールから、|設定とアクティビティ\u00a0を開きます。",
      "アカウントの種類とツール\u00a0から、|アカウントタイプの|「プロアカウントに切り替える」を|タップします。",
      "画面の案内に従って 次へ\u00a0を進み、|活動内容に合う カテゴリ\u00a0を選びます。",
      "アカウントタイプの|選択画面で クリエイター\u00a0を選び、|次へ\u00a0をタップします。",
      "表示される|連絡先情報を確認・入力し|「次へ」をタップします。|連絡先を|非表示にして|先へ進むこともできます。",
    ],
  },
];

const LINK = "underline underline-offset-[0.2em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink";

export default function SignupPage() {
  return (
    <AuthShell
      title={TITLE}
      className="pt-16 pb-15 md:pt-[clamp(88px,11.458vw,220px)] md:pb-[clamp(140px,19.4vw,372px)]"
    >
      <ComingSoonDialog />
      <Squares edge="top" className="absolute top-0 right-0" />
      <Squares edge="left" className="absolute top-[min(40.99vw,787px)] left-0 max-md:hidden" />

      {/* 公式の印。周りは、印の幅の半分以上を空ける(33px / 63px)。 */}
      <Image
        src={INSTAGRAM_GLYPH_SRC}
        alt="Instagram"
        width={378}
        height={378}
        loading="eager"
        className="size-[clamp(66px,6.5625vw,126px)]"
      />

      <div className="mt-[clamp(33px,5.104vw,98px)]">
        <IgButton label="Instagramを連携" size="xl" glyph={false} footer={<ConsentNote />} />
      </div>

      <p className="mt-5.5 text-balance leading-[1.75] md:mt-[clamp(14px,1.09vw,21px)]">
        <Breakable>すでに|MossGridアカウントを|お持ちですか？</Breakable>{" "}
        <Link href="/login" className={LINK}>
          ログイン
        </Link>
      </p>
      <p className="text-balance leading-[1.75]">
        <Breakable>登録の際に|Instagramを|ビジネスアカウントか|クリエイターアカウントに|する|必要があります。</Breakable>
      </p>
      <a
        href={`#${STEPS_ID}`}
        className={`${LINK} relative mt-5 leading-[1.75] before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-[''] md:mt-[clamp(20px,3vw,57px)] md:text-[1.2em]`}
      >
        <Breakable>ビジネスアカウントか|クリエイターアカウントの|設定方法を|確認する。</Breakable>
      </a>

      <div id={STEPS_ID} className="w-full max-w-[1002px] md:mt-[clamp(20px,4.58vw,88px)]">
        {STEPS.map(({ title, items }) => (
          <section key={title} className="mt-13.5 md:mt-[clamp(80px,11.67vw,224px)]">
            <h2 className="text-lead leading-[1.5]">
              <Breakable>{title}</Breakable>
            </h2>
            <ol className="mt-4.5 list-decimal space-y-3.5 pl-5.5 text-left leading-[1.8] md:-mr-[clamp(0px,100vw-1100px,38px)] md:mt-[clamp(18px,4.11vw,79px)] md:space-y-[clamp(14px,1.667vw,32px)]">
              {items.map((item) => (
                <li key={item}>
                  <Breakable>{item}</Breakable>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <SiteAnalytics title={metadata.title} />
    </AuthShell>
  );
}
