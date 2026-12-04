"use client";

// portfolio/OwnerMenu.tsx — 本人メニュー(ハンバーガードロワー + モーダル4種 + トースト)の統合(B9)。
//
// design/handoff/project/hf-owner.jsx の ProductsOwner / Drawer を逐語移植し、
//   - HF.* トークン → var(--*)(globals.css)
//   - window.* グローバル → import
//   - SimLink / ダミー → 実 Action(signOut)・next 遷移・clipboard
// へ置換する。モーダル本体(URL / Contact / Delete)は owner/ 配下の独立コンポーネントへ委譲。
//
// 開閉状態は PortfolioHeader が持つ(ハンバーガーが open を立てる)。本コンポーネントは
// `open` / `onOpenChange` で制御される。ドロワー/モーダル/トーストは position:absolute の
// オーバーレイ(ポートフォリオシェルの相対親に対して全面)として描画する。
//
// ドロワー項目(§19.2):URL を変更 / 名前(英字)を変更 / Contact 設定 / URL をコピー / アカウントを削除 /
//   ログアウト / 利用規約 / プライバシーポリシー。
// 背景を押しても閉じない(閉じる経路は「閉じる」と Esc の 2 つ。spec §19.6・§20.1c)。

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { TextButton, Toast, useDialogA11y } from "@/components/hf";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/server-actions/owner";

import { ContactModal } from "./owner/ContactModal";
import { DeleteModal } from "./owner/DeleteModal";
import { NameEnModal } from "./owner/NameEnModal";
import { UrlModal } from "./owner/UrlModal";

interface OwnerMenuProps {
  /** 現在の url_slug(URL コピー / nav リンク base に使う)。 */
  slug: string;
  /** URL 変更モーダルの prefix 表示用 host(`APP_PUBLIC_URL` 由来)。 */
  publicHost: string;
  /** Contact 公開 ON/OFF の現在値(Contact モーダルの初期状態)。 */
  contactEnabled: boolean;
  /**
   * contact_email のマスク済み文字列(例 `r****@example.com`)。未登録は null。
   * Contact モーダルの初期 step / RegisteredRow 表示、Delete モーダルの分岐(`!== null`)に使う。
   */
  contactEmailMasked: string | null;
  /** 連絡先のアドレスにメールが届かなくなったか。Contact モーダルの RegisteredRow の表示に使う。 */
  contactDeliveryBlocked: boolean;
  /** 英字名(display_name_en)の今の値。未設定は空文字(名前(英字)モーダルの初期値)。 */
  displayNameEn: string;
  /** 退会の再確認(Instagram での再ログイン)が失敗して戻ったか。true なら削除モーダルを開いた状態で始める。 */
  deletionReauthFailed?: boolean;
  /** ドロワーを開いているか(PortfolioHeader が制御)。 */
  open: boolean;
  /** ドロワー開閉の更新。 */
  onOpenChange: (open: boolean) => void;
}

type ModalKind = "url" | "nameEn" | "contact" | "delete" | null;

/** ドロワー項目(hf-owner DRAWER_ITEMS 逐語。破壊的なのは削除のみ)。 */
type DrawerKey =
  | "url"
  | "nameEn"
  | "contact"
  | "copy"
  | "delete"
  | "logout"
  | "terms"
  | "privacy";

const DRAWER_ITEMS: ReadonlyArray<readonly [DrawerKey, string, boolean?]> = [
  ["url", "URL を変更"],
  ["nameEn", "名前(英字)を変更"],
  ["contact", "Contact 設定"],
  ["copy", "URL をコピー"],
  ["delete", "アカウントを削除", true],
  ["logout", "ログアウト"],
  ["terms", "利用規約"],
  ["privacy", "プライバシーポリシー"],
];

/** トースト自動消去(裁量値)。 */
const TOAST_MS = 2400;

export function OwnerMenu({
  slug,
  publicHost,
  contactEnabled,
  contactEmailMasked,
  contactDeliveryBlocked,
  displayNameEn,
  deletionReauthFailed = false,
  open,
  onOpenChange,
}: OwnerMenuProps) {
  const router = useRouter();
  const [modal, setModal] = useState<ModalKind>(deletionReauthFailed ? "delete" : null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) clearTimeout(toastTimer.current);
    };
  }, []);

  const fireToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current !== null) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  };

  const closeDrawer = () => onOpenChange(false);

  const onSelect = (k: DrawerKey) => {
    closeDrawer();
    switch (k) {
      case "url":
      case "nameEn":
      case "contact":
      case "delete":
        setModal(k);
        return;
      case "copy":
        void copyUrl();
        return;
      case "logout":
        void signOut();
        return;
      case "terms":
        router.push("/terms");
        return;
      case "privacy":
        router.push("/privacy");
        return;
    }
  };

  const copyUrl = async () => {
    const url = `${location.protocol}//${location.host}/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      fireToast("URL をコピーしました");
    } catch {
      // clipboard 不可(権限なし等)。SEC 上問題なし、控えめに失敗を通知。
      fireToast("URL をコピーできませんでした");
    }
  };

  // hf の Drawer/Modal は `position:absolute; inset:0`(全面オーバーレイ)を前提とするが、
  // ポートフォリオシェルには positioned 祖先が無い(root layout の body は flex のみ)。
  // そこで OwnerMenu のオーバーレイ群を `position:fixed; inset:0` のレイヤに載せ、
  // 内部の absolute をビューポート全面に確実にアンカーする(スクロール位置に依らず全面)。
  const hasOverlay = open || modal !== null || toast !== null;
  if (!hasOverlay) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* レイヤ自身はクリックを素通しし、各オーバーレイ要素のみが受ける */}
      <div className="pointer-events-none absolute inset-0">
        <div className="pointer-events-auto absolute inset-0">
          {open && <Drawer onSelect={onSelect} onClose={closeDrawer} />}

          {modal === "url" && (
            <UrlModal currentSlug={slug} host={publicHost} onClose={() => setModal(null)} />
          )}
          {modal === "nameEn" && (
            <NameEnModal
              currentValue={displayNameEn}
              onClose={() => setModal(null)}
              onToast={fireToast}
            />
          )}
          {modal === "contact" && (
            <ContactModal
              contactEnabled={contactEnabled}
              contactEmailMasked={contactEmailMasked}
              contactDeliveryBlocked={contactDeliveryBlocked}
              onClose={() => setModal(null)}
              onToast={fireToast}
            />
          )}
          {modal === "delete" && (
            <DeleteModal
              reauthFailed={deletionReauthFailed}
              onClose={() => setModal(null)}
            />
          )}

          {toast && <Toast>{toast}</Toast>}
        </div>
      </div>
    </div>
  );
}

/** ハンバーガードロワー(mock `.drawer`。右から白いパネル・背景は白 70%。onSelect は実処理)。 */
function Drawer({
  onSelect,
  onClose,
}: {
  onSelect: (k: DrawerKey) => void;
  onClose: () => void;
}) {
  // ドロワーは実質ダイアログ。見出し(MENU)で名前を付ける。
  const titleId = useId();
  // Modal と同じ契約(初期フォーカス / Tab の循環 / Esc / 背景 inert /
  // スクロールロック / 閉じた後のハンバーガーへの復帰)を共有フックから受ける。
  const { ref } = useDialogA11y(onClose);
  return (
    <div className="absolute inset-0 z-30 bg-backdrop animate-[hfFade_.2s_ease]">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-y-0 right-0 flex w-[min(360px,88vw)] flex-col border-l border-line bg-paper animate-[hfSlideIn_.24s_var(--ease-paper)]"
      >
        <div className="flex items-center justify-between px-10 pt-hdr-top">
          <h2
            id={titleId}
            className="font-latin text-small font-normal tracking-latin text-ink-muted"
          >
            MENU
          </h2>
          <TextButton variant="drawerClose" onClick={onClose} ariaLabel="閉じる">
            閉じる
          </TextButton>
        </div>
        <div className="px-10 pt-6">
          {DRAWER_ITEMS.map(([k, label, danger]) => (
            <div key={k}>
              {(k === "logout" || k === "terms") && (
                <div className="my-2.5 h-px bg-line" />
              )}
              <button
                type="button"
                onClick={() => onSelect(k)}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between gap-3 py-2.5 text-left",
                  "font-ui text-body tracking-jp transition-colors hover:text-ink",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                  danger ? "text-error-deep" : "text-ink",
                  (k === "terms" || k === "privacy") && "text-ink-muted",
                )}
              >
                <span>{label}</span>
                {danger && (
                  <span className="font-latin text-small tracking-latin text-error-deep">
                    注意
                  </span>
                )}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
