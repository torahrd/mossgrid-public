"use client";

// hf/interactive.tsx — HF primitives that hold state / event handlers.
//
// DESIGN-IMPL:
//   · hover は React state ではなく CSS（hover: / focus-visible:）で表現する
//   · クリックできるものは div ではなく native button にする（44px 以上のヒット領域つき）
//   · 色・寸法は Tailwind ユーティリティ経由で @theme トークンだけを見る
//   · dead だった Dropdown / SimLink / OTP / PortfolioHeader は削除（外部参照ゼロを実測）

import { cva, type VariantProps } from "class-variance-authority";
import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { StepDots, TextButton } from "./primitives";
import { useDialogA11y } from "./use-dialog-a11y";

// ── Field ──
interface FieldProps {
  label?: string;
  value?: string;
  placeholder?: string;
  /** 先頭が ○✓ なら達成、✕×! なら不達として色が変わる。 */
  status?: string;
  prefix?: string;
  mono?: boolean;
  onChange?: (value: string) => void;
}
export function Field({
  label,
  value,
  placeholder,
  status,
  prefix,
  mono,
  onChange,
}: FieldProps) {
  const ok = status ? /^[○✓]/.test(status) : false;
  const bad = status ? /^[✕×!]/.test(status) : false;
  const textFont = mono ? "font-latin" : "font-ui";
  return (
    <div className="w-full">
      {label && (
        <div className="mb-1.5 font-latin text-body font-normal tracking-latin text-ink">
          {label}
        </div>
      )}
      <div className="flex min-h-12 items-center gap-px border-b border-line px-0 focus-within:border-ink">
        {prefix && (
          <span className="font-latin text-small text-ink-faint">{prefix}</span>
        )}
        {onChange ? (
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={cn(
              "min-w-0 flex-1 border-none bg-transparent py-2.5 text-body text-ink outline-none",
              "placeholder:text-ink-faint",
              textFont,
            )}
          />
        ) : (
          <span
            className={cn(
              "text-body",
              textFont,
              value ? "text-ink" : "text-ink-faint",
            )}
          >
            {value || placeholder}
          </span>
        )}
      </div>
      {status && (
        <div
          className={cn(
            "mt-2 flex items-center gap-2 font-ui text-small",
            bad ? "text-error-deep" : ok ? "text-ink" : "text-ink-muted",
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              bad ? "bg-error" : ok ? "bg-success" : "bg-ink-faint",
            )}
          />
          {status}
        </div>
      )}
    </div>
  );
}

// ── Buttons ──
//
// 有限状態はすべて class の列挙で持つ（文字列連結で class 名を作らない。
// Tailwind の scanner が拾えなくなるため）。
const btn = cva(
  [
    "inline-flex items-center gap-3 select-none whitespace-nowrap",
    "font-latin font-normal tracking-latin transition-colors duration-[180ms] ease-paper",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
    "focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
    "disabled:cursor-default disabled:opacity-60",
  ],
  {
    variants: {
      variant: {
        // mock `.btn`: 1px の ink の枠、hover で反転。
        hairline:
          "justify-between bg-transparent text-ink border border-ink hover:bg-ink hover:text-paper disabled:hover:bg-transparent disabled:hover:text-ink",
        ghost:
          "bg-transparent text-ink border border-line-strong hover:border-ink",
        solid: "bg-ink text-paper border border-ink hover:bg-paper hover:text-ink",
        link: "bg-transparent text-ink underline underline-offset-[3px] decoration-line-strong hover:decoration-ink",
      },
      size: {
        // Quiet Signal: タップ領域 44px 以上
        md: "text-body min-h-12",
        sm: "text-small min-h-11",
      },
      full: { true: "w-full", false: "" },
      centered: { true: "justify-center", false: "" },
    },
    compoundVariants: [
      { variant: "hairline", size: "md", class: "px-7 py-3.5" },
      { variant: "hairline", size: "sm", class: "px-4 py-2" },
      { variant: "ghost", size: "md", class: "px-6 py-3" },
      { variant: "ghost", size: "sm", class: "px-4 py-2" },
      { variant: "solid", size: "md", class: "px-6 py-3" },
      { variant: "solid", size: "sm", class: "px-4 py-2" },
      { variant: "link", size: "md", class: "min-h-11 px-0 py-0.5" },
      { variant: "link", size: "sm", class: "min-h-11 px-0 py-0.5" },
    ],
    defaultVariants: { variant: "hairline", size: "md", full: false },
  },
);

// ラベルの折り返し。ボタンは whitespace-nowrap だが、幅が足りない時はラベルだけが縮んで折れる。
// 折るのは空白の所だけ(日本語の語の途中では折らない)。空白の無い長い語が 1 行に入らない時だけ、最後の手でその中で折る。
// 最後の手は anywhere でなく break-word にする: anywhere は最小の幅を 1 字にするので、横に並ぶ子で幅が余らない時に、ボタンまで縮められて語の途中で折れ得る(break-word は最小の幅を変えない)。
const LABEL = "min-w-0 whitespace-normal text-left [word-break:keep-all] [overflow-wrap:break-word]";

interface BtnProps
  extends Omit<VariantProps<typeof btn>, "size" | "centered" | "full"> {
  label: ReactNode;
  /** ラベルの前に置く印(IG の公式グリフなど)。無いときは DOM は従来と同じ。 */
  icon?: ReactNode;
  arrow?: boolean;
  full?: boolean;
  sm?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  onClick?: () => void;
  className?: string;
}
export function Btn({
  label,
  icon,
  variant = "hairline",
  arrow = true,
  full,
  sm,
  disabled,
  type = "button",
  onClick,
  className,
}: BtnProps) {
  // hairline は常に両端揃え。他は矢印がないときだけ中央寄せ。
  const centered = variant !== "hairline" && !arrow;
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        btn({
          variant,
          size: sm ? "sm" : "md",
          full: full ?? false,
          centered,
        }),
        className,
      )}
    >
      {/* 幅が足りない時は、ラベルだけが縮んで折れる(印と矢印は縮めない)。足りている時の見た目は変わらない。 */}
      {icon ? (
        <span className="inline-flex min-w-0 items-center gap-3 [&>svg]:shrink-0">
          {icon}
          <span className={LABEL}>{label}</span>
        </span>
      ) : (
        <span className={LABEL}>{label}</span>
      )}
      {arrow && (
        <span
          className={cn(
            "flex-none font-latin font-normal",
            sm ? "text-small" : "text-body",
          )}
          aria-hidden="true"
        >
          →
        </span>
      )}
    </button>
  );
}

// ── Modal ──
interface ModalProps {
  title: ReactNode;
  step?: number;
  steps?: number;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
}
export function Modal({
  title,
  step = 0,
  steps = 0,
  onClose,
  children,
  className,
}: ModalProps) {
  // ダイアログ名は title の見出しに委ねる（aria-labelledby）。id は SSR/CSR で一致させる
  // 必要があるので useId で生成する。
  const titleId = useId();
  // 初期フォーカス / Tab の循環 / Esc / 背景 inert / スクロールロック / フォーカス復帰。
  // Esc は「閉じる」と同一の onClose を通る（閉じる経路を 2 つにしない。spec §19.6）。
  const { ref } = useDialogA11y(onClose);
  return (
    // viewport 基準に固定する（旧実装は absolute で、親が relative でない画面では
    // ヘッダーの内側に閉じ込められていた）。
    // 背景を押しても閉じない（閉じる経路は「閉じる」と Esc の 2 つ。spec §19.6・§20.1c）。
    // 右の padding に --dialog-scroll-gutter(スクロールロックで消えたバー幅)を足すと、
    // 窓の横の中心が開く前の本文領域の中心に合う(spec §20.1c 契約 6)。
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-backdrop p-5 pr-[calc(1.25rem+var(--dialog-scroll-gutter,0px))] animate-[hfFade_.2s_ease]">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          "w-[470px] max-w-[calc(100vw-40px)] max-h-[calc(100dvh-40px)] overflow-y-auto",
          "border border-line bg-paper",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line-soft px-6 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <h2 id={titleId} className="font-ui text-body font-normal text-ink">
              {title}
            </h2>
            {steps > 0 && <StepDots step={step} steps={steps} />}
          </div>
          <TextButton variant="dialogClose" onClick={onClose} ariaLabel="閉じる">
            閉じる
          </TextButton>
        </div>
        <div className="px-6 pt-6 pb-7">{children}</div>
      </div>
    </div>
  );
}
