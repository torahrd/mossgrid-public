"use client";

// portfolio/OwnerMenu.tsx — 作家画面の三本線のメニュー(板 + 「URL を変更」「アカウントを削除」の窓。spec §19.2)。
//
// 板と窓の開閉は作家画面(OwnerWorkspace)が持つ。項目(§19.2): URL を変更 / URL をコピー / アカウントを削除 /
//   ログアウト / 利用規約 / プライバシーポリシー。
// 画面から離れる項目は `guard` を通す(保存していない変更がある時だけ、離れる前の窓で聞く)。
// 背景を押しても閉じない(閉じる経路は「閉じる」と Esc の 2 つ。spec §19.6・§20.1c)。

import { unstable_rethrow, useRouter } from "next/navigation";
import { useTransition } from "react";

import { Drawer } from "@/components/hf";
import { signOut } from "@/lib/server-actions/owner";
import { cn } from "@/lib/utils";

import { DeleteModal } from "./owner/DeleteModal";
import { UrlModal } from "./owner/UrlModal";
import type { AskLeave } from "./workspace/use-leave-guard";

/** メニューから開く窓。 */
export type OwnerMenuModal = "url" | "delete";

interface OwnerMenuProps {
  /** 現在の url_slug(URL コピーと「URL を変更」の初期値)。 */
  slug: string;
  /** 「URL を変更」の窓の prefix に出す host(`APP_PUBLIC_URL` 由来)。 */
  publicHost: string;
  /** 退会の再確認(Instagram での再ログイン)が失敗して戻ったか。true なら削除の窓に失敗の文を出す。 */
  deletionReauthFailed?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 開いている窓。 */
  modal: OwnerMenuModal | null;
  onModalChange: (modal: OwnerMenuModal | null) => void;
  onToast: (message: string) => void;
  /** 離れる前に聞く口。 */
  guard: AskLeave;
}

type DrawerKey = "url" | "copy" | "delete" | "logout" | "terms" | "privacy";

/** メニューの項目(3 つ目は破壊的な物の印)。 */
const DRAWER_ITEMS: ReadonlyArray<readonly [DrawerKey, string, boolean?]> = [
  ["url", "URL を変更"],
  ["copy", "URL をコピー"],
  ["delete", "アカウントを削除", true],
  ["logout", "ログアウト"],
  ["terms", "利用規約"],
  ["privacy", "プライバシーポリシー"],
];

export function OwnerMenu({
  slug,
  publicHost,
  deletionReauthFailed = false,
  open,
  onOpenChange,
  modal,
  onModalChange,
  onToast,
  guard,
}: OwnerMenuProps) {
  const router = useRouter();
  const [, startLogout] = useTransition();
  const closeDrawer = () => onOpenChange(false);
  const closeModal = () => onModalChange(null);

  const onSelect = (k: DrawerKey) => {
    closeDrawer();
    switch (k) {
      case "url":
      case "delete":
        onModalChange(k);
        return;
      case "copy":
        void copyUrl();
        return;
      case "logout":
        guard((back) =>
          startLogout(async () => {
            try {
              await signOut();
            } catch (e) {
              unstable_rethrow(e); // 成功の移り(redirect)も例外で来る。
              back();
            }
          }),
        );
        return;
      case "terms":
      case "privacy":
        guard(() => router.push(`/${k}`));
        return;
    }
  };

  const copyUrl = async () => {
    const url = `${location.protocol}//${location.host}/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      onToast("URL をコピーしました");
    } catch {
      // clipboard 不可(権限なし等)。SEC 上問題なし、控えめに失敗を通知。
      onToast("URL をコピーできませんでした");
    }
  };

  if (!open && modal === null) return null;

  return (
    // hf の Drawer は `absolute inset-0`(全面)なので、画面に固定した層に載せる。
    <div className="fixed inset-0 z-50">
      {open && <OwnerDrawer onSelect={onSelect} onClose={closeDrawer} />}
      {modal === "url" && (
        <UrlModal currentSlug={slug} host={publicHost} onClose={closeModal} guard={guard} />
      )}
      {modal === "delete" && (
        <DeleteModal reauthFailed={deletionReauthFailed} onClose={closeModal} guard={guard} />
      )}
    </div>
  );
}

/** ドロワーの項目(枠は hf の Drawer。onSelect は実処理)。 */
function OwnerDrawer({
  onSelect,
  onClose,
}: {
  onSelect: (k: DrawerKey) => void;
  onClose: () => void;
}) {
  return (
    <Drawer onClose={onClose}>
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
    </Drawer>
  );
}
