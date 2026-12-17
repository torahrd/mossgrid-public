"use client";

// portfolio/PortfolioHeader.tsx — 公開ポートフォリオ共通ヘッダー(訪問者 + 本人兼用)。
//
// mock `.hdr` の形。スクロールの前の形は 1 つ(幅で切り替えない)。
// - 帯(`<header>`)= 1 行目。`<h1>`(中に gallery へのリンク)= 英字名(display_name_en)があればそれ、無ければ和名。
//   右に「∨」(並びが重なる時だけ見える)と、本人のときだけハンバーガー(44px)。
//   帯は `sticky top-0`。下の余白(`pb-hdr-nav`)は帯が持つ。
// - 並び(`<nav>`)= 2 行目。帯の兄弟(帯の中に入れない)。右寄せの `gallery / about / contact`
//   (Inter 400・現在地は 1px の ink の下線)。固定の形は `use-header-layout.ts` が測り、`globals.css`
//   「ヘッダーの固定」が持つ(帯の箱の中では、並びだけ上がって止まる動きが作れない)。
// - OwnerMenu は帯の外(帯の重なりの文脈にドロワーを閉じ込めない)。
// - 外したもの: 区切り線・肩書(headline)・訪問者 CTA(フッターへ移した)。
//
// - 押した直後の下線(spec §19.4「押した直後」):
//   並びのリンクを押すと、サーバーの返事を待たずに、押したリンクへ今の現在地と同じ 1px の ink の下線を移す
//   (今の現在地の下線は同時に消える)。「読み込んでいます…」は出さず、作品が届くまで中身は前のページのまま。
//   `aria-current` は実際に移るまで今のページのまま。移りが終われば、いつもどおり `usePathname` で下線が決まる。
//   押したリンクの `pending` は `useLinkStatus`(Link の子の部品の中でだけ使える)で取り、子の `data-pending` を
//   CSS の `:has()` で見て下線を替える(箱の大きさ・位置・タップの領域・hover・focus は変えない)。
//
// 'use client': usePathname / ドロワー開閉 state を持つため。

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState, type CSSProperties, type ReactNode, type Ref } from "react";

import { OwnerMenu } from "@/components/portfolio/OwnerMenu";
import { useHeaderLayout } from "@/components/portfolio/use-header-layout";
import { cn } from "@/lib/utils";

interface PortfolioHeaderProps {
  /** URL slug(各 nav リンクの base path 構成に使う)。 */
  slug: string;
  /** 作家名(和)。display_name。 */
  displayName: string;
  /** 英字名。display_name_en(無ければ非表示)。 */
  displayNameEn: string | null;
  /** ログイン中かつ当該 slug の本人か。 */
  owner: boolean;
  /** 退会の再確認が失敗して戻ったか(owner 時のみ layout が cookie から渡す)。 */
  deletionReauthFailed?: boolean;
  /** 本人メニュー設定(owner 時のみ layout が注入。非 owner では undefined)。 */
  ownerSettings?: {
    /** 現在の url_slug(URL 変更/コピー対象)。 */
    currentSlug: string;
    /** URL 変更モーダルの prefix 表示用 host(APP_PUBLIC_URL 由来)。 */
    publicHost: string;
    /** Contact 公開 ON/OFF の現在値。 */
    contactEnabled: boolean;
    /** contact_email のマスク済み文字列(例 `r****@example.com`)。未登録は null。 */
    contactEmailMasked: string | null;
    /** 英字名(display_name_en)の今の値。未設定は空文字(名前(英字)モーダルの初期値)。 */
    displayNameEn: string;
    /** 連絡先のアドレスにメールが届かなくなったか(真偽だけ)。 */
    contactDeliveryBlocked: boolean;
  };
}

type NavKey = "gallery" | "about" | "contact";

/** 並びの id(「∨」の aria-controls が指す)。ヘッダーは 1 ページに 1 つ。 */
const NAV_ID = "portfolio-nav";
/** 並びのどれかが移り待ちの間、現在地(`aria-current=page`)のうち、移り待ちでないリンクの下線を消す(下線を 2 本にしない)。 */
const NAV_PENDING_CLEARS_CURRENT =
  "[&:has([data-pending])_[aria-current=page]:not(:has([data-pending]))]:border-transparent";
/** 「∨」の読み上げの名前(開閉の状態は aria-expanded が伝えるので、開閉で替えない)。 */
const NAV_TOGGLE_LABEL = "ページの一覧";

export function PortfolioHeader({
  slug,
  displayName,
  displayNameEn,
  owner,
  deletionReauthFailed = false,
  ownerSettings,
}: PortfolioHeaderProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const base = `/${slug}`;
  const items: { key: NavKey; href: string }[] = [
    { key: "gallery", href: base },
    { key: "about", href: `${base}/about` },
    { key: "contact", href: `${base}/contact` },
  ];

  // 現在 nav: gallery は base 完全一致、about/contact は接尾辞で判定。
  const activeKey: NavKey =
    pathname === `${base}/about`
      ? "about"
      : pathname === `${base}/contact`
        ? "contact"
        : "gallery";

  // ヘッダーとフッターの © は同じ名前: 英字名があればそれ、無ければ和名。
  const name = displayNameEn || displayName;

  const h = useHeaderLayout(pathname);
  const { headerRef, rowRef, nameRef, navRef, markerRef, chevronRef } = h;
  const { mode, hidden, navTop, openTop } = h.layout;
  const isOverlap = mode === "overlap";
  const navOpen = isOverlap && h.open;
  // 「∨」は並びが全部隠れた時(開いている間は「∧」として残す)だけ見える。場所は常に取る。
  const chevronVisible = isOverlap && (hidden || h.open);
  const navStyle =
    navTop !== null && openTop !== null
      ? ({
          "--hdr-nav-top": `${navTop}px`,
          "--hdr-open-top": `${openTop}px`,
        } as CSSProperties)
      : undefined;

  return (
    <>
      <header
        ref={headerRef}
        data-hdr-tall={mode === "tall" ? "" : undefined}
        className="sticky top-0 z-20 flex-none bg-paper px-side pt-hdr-top pb-hdr-nav"
      >
        <div ref={rowRef} className="flex items-center justify-between gap-3">
          {/* wrap-anywhere: 空白の無い長い名前でも h1 の幅で折り返し、右のボタンに重ならない */}
          <h1 className="min-w-0 font-latin text-name font-normal tracking-name text-ink wrap-anywhere">
            <Link
              ref={nameRef}
              href={base}
              onClick={h.close}
              className="relative no-underline before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              {name}
            </Link>
          </h1>
          <div className="-mr-2.5 flex flex-none items-center">
            {/* 高さ 0 の入れ物: 44px のボタンが行の高さを変えない(行の縦の中央に置く) */}
            <span className="flex h-0 items-center">
              <HeaderIconButton
                ref={chevronRef}
                label={NAV_TOGGLE_LABEL}
                expanded={navOpen}
                controls={NAV_ID}
                invisible={!chevronVisible}
                onClick={h.toggle}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 12"
                  className="h-3 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  data-dir={navOpen ? "up" : "down"}
                >
                  <polyline points={navOpen ? "1,11 10,2 19,11" : "1,1 10,10 19,1"} />
                </svg>
              </HeaderIconButton>
            </span>
            {owner && (
              <HeaderIconButton
                label="メニューを開く"
                onClick={() => setDrawerOpen((o) => !o)}
                className="flex-col gap-1.5"
              >
                {[0, 1, 2].map((i) => (
                  <span key={i} className="block h-px w-[22px] bg-ink" />
                ))}
              </HeaderIconButton>
            )}
          </div>
        </div>
      </header>

      <nav
        ref={navRef}
        id={NAV_ID}
        aria-label="ポートフォリオ"
        data-hdr-mode={mode ?? undefined}
        data-hdr-open={navOpen ? "" : undefined}
        style={navStyle}
        className={cn(
          "hdr-nav flex gap-nav-gap self-end font-latin text-nav font-normal tracking-latin",
          // 押したリンクが移り待ちの間は、今の現在地の下線を消す(押したのが今の現在地自身なら消さない)。
          NAV_PENDING_CLEARS_CURRENT,
          // 本人の並びは、ハンバーガー(の左の「∨」)の左に寄せる(スクロールの前から)。
          owner ? "[--hdr-shift:46px]" : "[--hdr-shift:0px]",
          isOverlap && hidden && !navOpen && "invisible",
        )}
      >
        {items.map(({ key, href }) => {
          const active = key === activeKey;
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              onClick={h.close}
              className={cn(
                // タップ領域 44px: 見える箱は縦 padding 6px のまま、before で当たり判定だけ広げる。
                "relative border-b border-transparent py-1.5 no-underline",
                "before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']",
                "hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                // 押した直後(移り待ち)は、現在地と同じ下線を先に付ける。
                "has-[[data-pending]]:border-ink",
                active && "border-ink",
              )}
            >
              {key}
              <NavPendingMark />
            </Link>
          );
        })}
      </nav>

      {/* 並びの元の下端の位置を測る印(高さ 0)。並びが動いても元の位置に残る。 */}
      <div ref={markerRef} aria-hidden="true" className="h-0" />

      {/* 本人メニュー(ドロワー + モーダル4 + トースト)。owner かつ設定がある時のみ mount。
          帯の外に置く(帯の重なりの文脈にドロワーが閉じ込められない)。 */}
      {owner && ownerSettings && (
        <OwnerMenu
          slug={ownerSettings.currentSlug}
          publicHost={ownerSettings.publicHost}
          contactEnabled={ownerSettings.contactEnabled}
          contactEmailMasked={ownerSettings.contactEmailMasked}
          contactDeliveryBlocked={ownerSettings.contactDeliveryBlocked}
          displayNameEn={ownerSettings.displayNameEn}
          deletionReauthFailed={deletionReauthFailed}
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
        />
      )}
    </>
  );
}

/**
 * 並びのリンクの子に置く、移り待ちの印(見えない・読み上げない・箱を持たない)。
 * `useLinkStatus` は Link の子孫の部品の中でだけ使える。押したリンクの `pending` が `true` の間だけ `data-pending` を出す。
 */
export function NavPendingMark() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden aria-hidden="true" data-pending="" /> : null;
}

/**
 * ヘッダーの右のアイコンだけのボタン(本人のハンバーガー・並びの「∨」)。44px の箱・focus の輪は共通で、
 * 中の印と属性(aria-expanded・aria-controls)だけ違う。`invisible` の間は Tab でも読み上げでも飛ばされる。
 */
function HeaderIconButton({
  ref,
  label,
  onClick,
  expanded,
  controls,
  invisible = false,
  className,
  children,
}: {
  ref?: Ref<HTMLButtonElement>;
  label: string;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
  invisible?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
      className={cn(
        "flex size-11 flex-none items-center justify-center",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
        invisible && "invisible",
        className,
      )}
    >
      {children}
    </button>
  );
}
