"use client";

// portfolio/PortfolioHeader.tsx — 公開ポートフォリオ共通ヘッダー(訪問者 + 本人兼用)。
//
// mock `.hdr` の形。ヘッダーの形は 1 つ(幅で切り替えない)。
// - 1 行目 = `<h1>`(中に gallery へのリンク)= 英字名(display_name_en)があればそれ、無ければ和名。
//   本人のときだけ右にハンバーガー(44px)。
// - 2 行目 = 右寄せの `gallery / about / contact`(Inter 400・現在地は 1px の ink の下線)。
// - 外したもの: 区切り線・肩書(headline)・訪問者 CTA(フッターへ移した)。
//
// 'use client': usePathname / ドロワー開閉 state を持つため。

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { OwnerMenu } from "@/components/portfolio/OwnerMenu";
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

  return (
    <header className="flex-none bg-paper px-side pt-hdr-top">
      <div className="flex items-center justify-between gap-3">
        {/* wrap-anywhere: 空白の無い長い名前でも h1 の幅で折り返し、右の本人メニューのボタンに重ならない */}
        <h1 className="min-w-0 font-latin text-name font-normal tracking-name text-ink wrap-anywhere">
          <Link
            href={base}
            className="relative no-underline before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            {name}
          </Link>
        </h1>
        {owner && (
          <HamburgerButton onClick={() => setDrawerOpen((o) => !o)} />
        )}
      </div>

      <nav
        aria-label="ポートフォリオ"
        className="mt-hdr-nav flex justify-end gap-nav-gap font-latin text-nav font-normal tracking-latin"
      >
        {items.map(({ key, href }) => {
          const active = key === activeKey;
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                // タップ領域 44px: 見える箱は縦 padding 6px のまま、before で当たり判定だけ広げる。
                "relative border-b border-transparent py-1.5 no-underline",
                "before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']",
                "hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                active && "border-ink",
              )}
            >
              {key}
            </Link>
          );
        })}
      </nav>

      {/* 本人メニュー(ドロワー + モーダル4 + トースト)。owner かつ設定がある時のみ mount */}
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
    </header>
  );
}

/** 本人時のハンバーガーボタン(ドロワー本体は OwnerMenu)。44px。 */
function HamburgerButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="メニューを開く"
      onClick={onClick}
      className={cn(
        "-mr-2.5 flex size-11 flex-none flex-col items-center justify-center gap-1.5",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
      )}
    >
      {[0, 1, 2].map((i) => (
        <span key={i} className="block h-px w-[22px] bg-ink" />
      ))}
    </button>
  );
}
