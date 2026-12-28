// portfolio/HeaderIconButton.tsx — 右上のアイコンだけのボタン(並びの「∨」と、作家の三本線)。

import type { ReactNode, Ref } from "react";

import { cn } from "@/lib/utils";

/**
 * アイコンだけのボタン(作家画面の三本線・並びの「∨」)。44px の箱・focus の輪は共通で、
 * 中の印と属性(aria-expanded・aria-controls)だけ違う。`invisible` の間は Tab でも読み上げでも飛ばされる。
 */
export function HeaderIconButton({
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
