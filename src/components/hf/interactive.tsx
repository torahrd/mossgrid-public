"use client";

// hf/interactive.tsx — HF primitives that hold state / event handlers.
//
// DESIGN-IMPL:
//   · hover は React state ではなく CSS（hover: / focus-visible:）で表現する
//   · クリックできるものは div ではなく native button にする（44px 以上のヒット領域つき）
//   · 色・寸法は Tailwind ユーティリティ経由で @theme トークンだけを見る
//   · dead だった Dropdown / SimLink / OTP / PortfolioHeader は削除（外部参照ゼロを実測）

import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { StepDots, TextButton } from "./primitives";
import { useDialogA11y } from "./use-dialog-a11y";

// ── Field ──
//
// 字の入力はこの 1 つ(初期設定・訪問者の contact・作家画面の右の枠)。違いは引数で持つ。
// - boxed: 作家画面の右の枠の白い箱(欄名 13px・左右 13px)。既定は下線だけ。
// - area: 何行も打つ欄(高さは手で変えられる)。
// - 欄名は `<label>` で入力欄に結ぶ。欄名を見せない行は `ariaLabel` を渡す。
// - 誤りの文(`error` と、✕×! で始まる `status`)は `aria-describedby` と `aria-invalid` で入力欄に結ぶ。
interface FieldProps {
  label?: string;
  /** 欄名を見せない行の、読み上げの名前(`label` がある時は渡さない)。 */
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** 先頭が ○✓ なら達成、✕×! なら不達として色が変わる。 */
  status?: string;
  /** 誤りの文(欄の線も誤りの色になる)。 */
  error?: string;
  prefix?: string;
  /** 欧文の字。"spaced" は字間も空ける(訪問者の contact)。 */
  mono?: boolean | "spaced";
  area?: boolean;
  rows?: number;
  boxed?: boolean;
  disabled?: boolean;
}
export function Field({
  label,
  ariaLabel,
  value,
  onChange,
  placeholder,
  status,
  error,
  prefix,
  mono,
  area,
  rows = 5,
  boxed,
  disabled,
}: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const ok = status ? /^[○✓]/.test(status) : false;
  const bad = status ? /^[✕×!]/.test(status) : false;
  const invalid = Boolean(error) || bad;
  const control = {
    id,
    value,
    placeholder,
    disabled,
    "aria-label": label ? undefined : ariaLabel,
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? messageId : undefined,
  };
  const controlClass = cn(
    "min-w-0 flex-1 border-none bg-transparent text-body text-ink outline-none",
    "placeholder:text-ink-faint disabled:cursor-not-allowed",
    mono ? "font-latin" : "font-ui",
    mono === "spaced" && "tracking-latin",
  );
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className={cn(
            "block font-latin font-normal tracking-latin text-ink",
            boxed ? "mb-[5px] text-[13px]" : "mb-1.5 text-body",
          )}
        >
          {label}
        </label>
      )}
      <div
        className={cn(
          "flex gap-px focus-within:border-ink",
          area ? "min-h-[120px] items-start py-2.5" : "min-h-12 items-center",
          boxed ? "border px-3.25" : "border-b px-0",
          error ? "border-error" : boxed ? "border-transparent" : "border-line",
          disabled ? "bg-surface" : boxed ? "bg-paper" : "bg-transparent",
        )}
      >
        {prefix && (
          <span className="font-latin text-small text-ink-faint">{prefix}</span>
        )}
        {area ? (
          <textarea
            {...control}
            rows={rows}
            onChange={(e) => onChange(e.target.value)}
            className={cn(controlClass, "resize-y p-0 leading-[2.1]")}
          />
        ) : (
          <input
            {...control}
            onChange={(e) => onChange(e.target.value)}
            className={cn(controlClass, "px-0 py-2.5")}
          />
        )}
      </div>
      {status && (
        <div
          id={bad && !error ? messageId : undefined}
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
      {error && (
        <div id={messageId} className="mt-2 font-ui text-small text-error-deep">
          {error}
        </div>
      )}
    </div>
  );
}

// ── Buttons ──
//
// 有限状態はすべて class の列挙で持つ（文字列連結で class 名を作らない。
// Tailwind の scanner が拾えなくなるため）。
//
// 形は 1 つ(灰の丸・白い字・字は真ん中)。違いは大きさだけ(spec §20.1「ボタン」)。
// 重ねた時の色は hover のある機械だけで出るので、押している間(active)も同じ色にする。
// 条件は not-disabled: で書く(enabled: は、同じ class をリンクの <a> に使った時に当たらない)。

/** 帯やタブの行に置く丸の寸法(高さ約 38px。押せる範囲は `::before` で上下に広げ、44px を超える)。作家画面の切り替えの丸も使う。 */
export const PILL_XS =
  "relative px-4.5 py-1.75 text-[14px] leading-[1.7] tracking-jp whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";

const btn = cva(
  [
    "inline-flex items-center justify-center gap-3 select-none whitespace-nowrap rounded-full",
    "bg-button text-paper not-disabled:hover:bg-button-hover not-disabled:active:bg-button-hover",
    "font-latin font-normal tracking-latin transition-colors duration-[180ms] ease-paper",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
    "focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
    "disabled:cursor-default disabled:opacity-60",
  ],
  {
    variants: {
      size: {
        xs: PILL_XS,
        // タップ領域 44px 以上
        sm: "text-small min-h-11 px-4.5 py-2",
        md: "text-body min-h-12 px-6 py-3",
        // 匿名の画面の、枠の中の小さい方(1920 幅で高さ 61px)
        lg: "font-anon text-anon tracking-normal min-h-[clamp(44px,3.18vw,61px)] px-6 py-2",
        // 匿名の画面のデザインの大きさと書体(1920 幅で高さ 84px・左右の余白 58px)
        xl: "font-anon text-name tracking-normal min-h-[clamp(54px,4.375vw,84px)] min-w-60 px-[clamp(24px,3.02vw,58px)] py-2",
      },
      full: { true: "w-full", false: "" },
    },
    defaultVariants: { size: "md", full: false },
  },
);

// ラベルの折り返し。ボタンは whitespace-nowrap だが、幅が足りない時はラベルだけが縮んで折れる。
// 折るのは空白の所だけ(日本語の語の途中では折らない)。空白の無い長い語が 1 行に入らない時だけ、最後の手でその中で折る。
// 最後の手は anywhere でなく break-word にする: anywhere は最小の幅を 1 字にするので、横に並ぶ子で幅が余らない時に、ボタンまで縮められて語の途中で折れ得る(break-word は最小の幅を変えない)。
const LABEL = "min-w-0 whitespace-normal text-center [word-break:keep-all] [overflow-wrap:break-word]";

interface BtnProps {
  label: ReactNode;
  /** ラベルの前に置く印(IG の公式グリフなど)。 */
  icon?: ReactNode;
  size?: VariantProps<typeof btn>["size"];
  full?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  onClick?: () => void;
  className?: string;
}
export function Btn({
  label,
  icon,
  size,
  full,
  disabled,
  type = "button",
  onClick,
  className,
}: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(btn({ size, full }), className)}
    >
      {/* 幅が足りない時は、ラベルだけが縮んで折れる(印は縮めない)。 */}
      {icon ? (
        <span className="inline-flex min-w-0 items-center gap-3 [&>svg]:shrink-0">
          {icon}
          <span className={LABEL}>{label}</span>
        </span>
      ) : (
        <span className={LABEL}>{label}</span>
      )}
    </button>
  );
}

/** 行き先への移動に使う、`Btn` と同じ見た目のリンク。class は `btn` の 1 つだけ(別に書かない)。external は外のサイト(新しいタブで開く)。 */
export function BtnLink({
  label,
  href,
  size,
  full,
  className,
  external,
}: Pick<BtnProps, "label" | "size" | "full" | "className"> & { href: string; external?: boolean }) {
  return (
    <Link
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={cn(btn({ size, full }), className)}>
      <span className={LABEL}>{label}</span>
    </Link>
  );
}

// ── Modal ──
interface ModalProps {
  title: ReactNode;
  step?: number;
  steps?: number;
  onClose?: () => void;
  /**
   * 画面を開いただけで出る知らせの窓。右上は「閉じる」の字でなく ×(読み上げの名前は同じ「閉じる」)。
   * 始めの focus は × でなく窓そのもの(何も押していないのに × に focus の枠が出ない様に)。
   */
  notice?: boolean;
  children: ReactNode;
  className?: string;
}
export function Modal({
  title,
  step = 0,
  steps = 0,
  onClose,
  notice = false,
  children,
  className,
}: ModalProps) {
  // ダイアログ名は title の見出しに委ねる（aria-labelledby）。id は SSR/CSR で一致させる
  // 必要があるので useId で生成する。
  const titleId = useId();
  // 初期フォーカス / Tab の循環 / Esc / 背景 inert / スクロールロック / フォーカス復帰。
  // Esc は「閉じる」と同一の onClose を通る（閉じる経路を 2 つにしない。spec §19.6）。
  const { ref } = useDialogA11y(onClose, notice);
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
          notice && "outline-none",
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
          <TextButton variant={notice ? "dialogMark" : "dialogClose"} onClick={onClose} ariaLabel="閉じる">
            {notice ? "×" : "閉じる"}
          </TextButton>
        </div>
        <div className="px-6 pt-6 pb-7">{children}</div>
      </div>
    </div>
  );
}
