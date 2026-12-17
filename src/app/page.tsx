// LP `/`(spec §19.3 / §10 / §19.1)。Server Component。
// mock `#s-lp`(.lp-hero / .lp-feat)の形。構成と文言は従来どおり。
// CTA(hero / 末尾)は signInWithInstagram を起動する LpCta(client)。
// 静的サンプルは実体ポートフォリオへリンクしない(spec §19.1「静的イメージ・実体へリンクしない」)。
// 削除完了 Cookie を cookies() で Server 検出し、存在時のみ DeletionToast を一度きり描画(§8/§19.2)。

import type { Metadata } from "next";
import { cookies } from "next/headers";

import { AnonFooter } from "@/components/anon/AnonFooter";
import { DeletionToast } from "@/components/anon/DeletionToast";
import { LpCta } from "@/components/anon/LpCta";
import { AnonNav, Img, SERVICE } from "@/components/hf";

/** 見出しと説明の字(画面と、検索結果・共有カードの題・説明で同じ字を使う)。 */
const HEADING = "作品を、ひとつの場所に。";
const LEAD = "Instagram とつないで、あなたの作品をまとめて公開する。";

// 題は root の template を使わず「MossGrid | 見出し」を組んで渡す(同じ階層の root layout には template が効かない)。
export const metadata: Metadata = {
  title: { absolute: `${SERVICE} | ${HEADING}` },
  description: LEAD,
};

/** 削除完了 Cookie 名(spec §8: `account-deletion-toast`、HttpOnly/maxAge=30)。 */
const DELETION_TOAST_COOKIE = "account-deletion-toast";

/** 特徴 3 点(spec §19.3 の 3 要素)。hf-anon LP の feats 逐語。 */
const FEATS: ReadonlyArray<readonly [string, string, string]> = [
  [
    "01",
    "Instagram から自動同期",
    "Business・Creator アカウントの投稿を取り込み、新しい作品も自動で並びます。",
  ],
  [
    "02",
    "作品が主役の静かなデザイン",
    "余白を広くとった構成。装飾を抑え、写真とテキストだけが残ります。",
  ],
  [
    "03",
    "固有 URL で共有",
    `${SERVICE} 上の自分だけのアドレスで、作品とプロフィールをひとつにまとめて届けます。`,
  ],
];

/** 完成イメージの箱(2 列・縦横比が違う。実体の画像は使わない)。[番号, aspect クラス] */
const SAMPLE_COLUMNS: ReadonlyArray<ReadonlyArray<readonly [string, string]>> = [
  [
    ["001", "aspect-[657/1170]"],
    ["003", "aspect-[1659/1173]"],
  ],
  [
    ["002", "aspect-[657/1170]"],
    ["004", "aspect-[1176/1170]"],
  ],
];

export default async function Home() {
  const cookieStore = await cookies();
  const showDeletionToast =
    cookieStore.get(DELETION_TOAST_COOKIE)?.value !== undefined;

  return (
    <div className="relative flex flex-1 flex-col bg-paper">
      {showDeletionToast && <DeletionToast />}

      <AnonNav login />

      {/* hero(mock .lp-hero: 左 = 見出し・説明・CTA / 右 = 完成イメージ) */}
      <div className="grid grid-cols-1 items-end gap-gap px-side pt-[clamp(60px,11.45vw,220px)] md:grid-cols-2">
        <div>
          <h1 className="break-keep font-ui text-display font-thin leading-[1.5] tracking-[0.08em] text-ink">
            {/* break-keep: 句読点でだけ折り返す(「に。」だけが次の行に落ちるのを防ぐ) */}
            {HEADING}
          </h1>
          <div className="mt-8 max-w-[460px] font-ui text-body leading-[2.1] tracking-jp text-ink">
            {LEAD}
          </div>
          <div className="mt-8 flex w-full">
            <LpCta />
          </div>
        </div>

        {/* 完成イメージ(静的・実体へリンクしない、spec §19.1)。2 列・縦横比の違う箱。 */}
        <div
          className="grid grid-cols-2 items-start gap-[clamp(10px,1.5vw,28px)]"
          aria-hidden="true"
        >
          {SAMPLE_COLUMNS.map((col, ci) => (
            <div
              key={ci}
              className="flex flex-col gap-[clamp(10px,1.5vw,28px)]"
            >
              {col.map(([n, ratio]) => (
                <Img key={n} no={n} className={`w-full ${ratio}`} />
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* 特徴 3 点(mock .lp-feat) */}
      <div className="grid grid-cols-1 gap-gap px-side pt-[clamp(60px,10vw,200px)] md:grid-cols-3">
        {FEATS.map(([n, t, d]) => (
          <div
            key={n}
            className="font-ui text-body leading-[2.1] tracking-jp text-ink"
          >
            <span className="font-latin font-normal tracking-latin text-ink-muted">
              {n}
            </span>
            <h2 className="mb-[.4em] mt-[.6em] font-ui text-feature font-light tracking-jp text-ink">
              {t}
            </h2>
            {d}
          </div>
        ))}
      </div>

      {/* 末尾 CTA */}
      <div className="flex flex-col items-center gap-7 px-side pt-[clamp(60px,10vw,200px)] text-center">
        <h2 className="font-ui text-name font-light leading-[1.5] tracking-[0.08em] text-ink">
          あなたの作品を、いま並べる。
        </h2>
        <div className="flex w-full justify-center">
          <LpCta />
        </div>
      </div>

      {/* 共通フッター(slim anon 版・§19.3 LP 必須要素) */}
      <AnonFooter />
    </div>
  );
}
