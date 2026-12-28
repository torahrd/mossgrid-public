"use client";

// hf/Drawer.tsx — 三本線のメニューの板(mock `.drawer`。右から白いパネル・背景は白 70%)。
// 作家の画面と匿名の画面のメニューが、同じ枠を使う。中の項目は children で渡す。
//
// `role="dialog"` を持つ部品は Modal とこの 2 つだけ(spec §20.1c)。
// 背景を押しても閉じない(閉じる経路は「閉じる」と Esc の 2 つ。spec §19.6・§20.1c)。
// 項目が画面の高さに入らない時(スマホを横にした時など)は、板の中だけが縦に動く。
// 背景は absolute inset-0 なので、画面の全面に出すには、使う側で `fixed inset-0` の層の中に置く。

import { useId, type ReactNode } from "react";

import { TextButton } from "./primitives";
import { useDialogA11y } from "./use-dialog-a11y";

interface DrawerProps {
  onClose: () => void;
  children: ReactNode;
}
export function Drawer({ onClose, children }: DrawerProps) {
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
        className="absolute inset-y-0 right-0 flex w-[min(360px,88vw)] flex-col overflow-y-auto border-l border-line bg-paper animate-[hfSlideIn_.24s_var(--ease-paper)]"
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
        <div className="px-10 pt-6">{children}</div>
      </div>
    </div>
  );
}
