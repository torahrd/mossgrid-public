// hf/primitives.tsx — pure-display HF primitives (Server Components).
// No useState / no event handlers held internally → no 'use client'.
//
// 色・書体・寸法は Tailwind ユーティリティ経由で globals.css の @theme トークンだけを見る。
// inline style は使わない —— hex をコンポーネントへ散らさないため。

import type { ReactNode, Ref } from "react";

import { cn } from "@/lib/utils";

import { SERVICE } from "./tokens";

// ── Caption: 欧文の小さなラベル(Inter 400)。罫線の飾りは持たない ──
interface CaptionProps {
  children: ReactNode;
  /** ink = 既定。muted = 静かなメタ表示(年・ラベル)。accent は黒白のため ink と同じ。 */
  tone?: "accent" | "muted";
  /**
   * そのセクションに他の見出しが無いときだけ見出し要素にする(既定は span＝装飾の eyebrow)。
   * Heading と併記される箇所では span のままにする —— 同じ内容の見出しが 2 つ並ぶ方が
   * 読み上げでは邪魔になる。
   */
  as?: "span" | "h2" | "h3";
  className?: string;
}
export function Caption({
  children,
  tone = "accent",
  as: Tag = "span",
  className,
}: CaptionProps) {
  return (
    <Tag
      className={cn(
        "inline-flex items-center font-latin text-small font-normal uppercase tracking-latin",
        tone === "accent" ? "text-ink" : "text-ink-muted",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

// ── Small latin label ──
interface LabelProps {
  children: ReactNode;
  /** Caption の as と同じ契約（既定は span＝装飾）。セクション見出しに使うときだけ渡す。 */
  as?: "span" | "h2" | "h3";
  className?: string;
}
export function Label({ children, as: Tag = "span", className }: LabelProps) {
  return (
    <Tag
      className={cn(
        "font-latin text-small font-normal uppercase tracking-latin text-ink-muted",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

// ── Heading + optional whisper sub ──
//
// **意味づけ(as)と見た目の段(size)を分ける。** 旧 API は `level` 1 本で両方を兼ね、
// しかも <div> を描いていたため、アプリ全体の <h1>〜<h6> が 0 個だった(実測)。
// as に既定値は置かない —— 既定があると「レベルを決めていない呼び出し」が黙って通り、
// 同じ欠落が静かに戻ってくる。
// 文字の段は text-name の 1 つに畳んだ(h1・h2・h3 は同じ見た目)。size は契約として残す。
interface HeadingProps {
  children: ReactNode;
  sub?: ReactNode;
  /** 文書構造上の見出しレベル。1 ページに h1 はちょうど 1 つ、段は飛ばさない。 */
  as: "h1" | "h2" | "h3";
  /** 見た目の段。全段が同じ(契約として残す)。 */
  size?: "h1" | "h2" | "h3";
  className?: string;
}

export function Heading({ children, sub, as: Tag, className }: HeadingProps) {
  return (
    <div className={className}>
      <Tag className="font-ui text-name font-light leading-[1.5] tracking-[0.08em] text-ink">
        {children}
      </Tag>
      {/* sub は見出しの一部ではない(読み上げの見出しに混ぜない)ので兄弟の段落に置く。 */}
      {sub && (
        <p className="mt-3 font-ui text-body leading-[2.1] tracking-jp text-ink">
          {sub}
        </p>
      )}
    </div>
  );
}

// ── Step dots (used inside Modal header; pure display) ──
interface StepDotsProps {
  step: number;
  steps: number;
}
export function StepDots({ step, steps }: StepDotsProps) {
  return (
    <div className="flex items-center gap-1 font-latin text-small text-ink-muted">
      {Array.from({ length: steps }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "size-1.5 rounded-full",
            i <= step ? "bg-ink" : "bg-line",
          )}
        />
      ))}
      <span className="ml-1 tracking-[0.06em]">
        {step + 1}/{steps}
      </span>
    </div>
  );
}

// ── Toast ──
interface ToastProps {
  children: ReactNode;
  top?: boolean;
  /** 画面に固定する(無ければ、位置の基準になる親の中)。 */
  fixed?: boolean;
}
export function Toast({ children, top, fixed }: ToastProps) {
  return (
    <div
      // 短時間で消えるので live region で読み上げる(暗黙 aria-live="polite")。
      // 背景 inert の免除対象 —— 根拠は src/lib/a11y/inert-scope.ts の
      // INERT_EXEMPT_SELECTOR の JSDoc が正本。ここに写経しない。
      role="status"
      className={cn(
        fixed ? "pointer-events-none fixed" : "absolute",
        "left-1/2 z-60 -translate-x-1/2 bg-ink px-6 py-3",
        "font-ui text-small tracking-[0.02em] whitespace-nowrap text-paper shadow-float",
        "animate-[hfToast_.26s_var(--ease-paper)]",
        top ? "top-7" : "bottom-7",
      )}
    >
      {children}
    </div>
  );
}

// ── Wordmark ──
interface WordmarkProps {
  /** 契約として残す(どちらも同じ text-name)。 */
  size?: "lead" | "h3";
}
export function Wordmark({ size = "h3" }: WordmarkProps) {
  void size;
  return (
    <span className="font-latin text-name font-normal leading-none tracking-name text-ink">
      {SERVICE}
    </span>
  );
}

// ── Notice: 「!」と文の枠(ログインの帯・確認コードの段の誤り・作家への知らせ) ──
//
// 同じ役目・同じ形の枠をここ 1 か所に持つ。枠・印・文の class は、使う所ごとの違い(tone・mark・compact)を
// 名前つきの引数で持ち、呼ぶ側は class を書かない(直しが片方にしか入らない事故を防ぐ)。
// - tone: error(赤い線と淡い地)・warning(黄の線と淡い地)・quiet(線なし・地は surface。印は warning の濃い色)。
// - mark: 「!」の太さ。どちらも太さは 400(spec §20.1)。regular は行間そのまま、tight は行間 1.4(文の 1 行目と「!」の高さを揃える)。
// - compact: 狭い余白(幅 640px 未満で 8px・それ以上は通常)。action とは併せない。true は上下 12px、
//   "tight" は上下 10px(横は true と同じ)。
// - text: 文の字と行間。small(既定。字 small・行間 1.7)・smallLoose(字 small・行間 1.9)・bodyLoose(字 body・行間 1.9)。
// - action: 枠の中の、文の下に置く物(ボタンなど)。
// - role は渡された時だけ付ける。後から現れる知らせだけが live region(status / alert)にする。
// - close: 右上に × を置く。この時の role は文だけに付け、× はその外に置く(読み上げの知らせにボタンを混ぜない)。
// class は Tailwind が文字列として拾えるよう、全部をリテラルで持つ(組み立てない)。
const NOTICE_TONE = {
  error: {
    frame: "border border-error bg-error-quiet",
    mark: "text-error-deep",
  },
  warning: {
    frame: "border border-warning bg-warning-quiet",
    mark: "text-warning-deep",
  },
  quiet: {
    frame: "bg-surface",
    mark: "text-warning-deep",
  },
} as const;

const NOTICE_TEXT = {
  small: "font-ui text-small leading-[1.7] text-ink",
  smallLoose: "font-ui text-small leading-[1.9] text-ink",
  bodyLoose: "font-ui text-body leading-[1.9] text-ink",
} as const;

const NOTICE_COMPACT_PAD = {
  default: "px-2 py-3 sm:gap-3 sm:px-4",
  tight: "px-2 py-2.5 sm:gap-3 sm:px-4",
} as const;

type NoticeBaseProps = {
  tone: keyof typeof NOTICE_TONE;
  mark: "regular" | "tight";
  /** 文の字と行間。渡さなければ small。 */
  text?: keyof typeof NOTICE_TEXT;
  /** 枠の role(status / alert)。渡さなければ属性ごと付けない。 */
  role?: "status" | "alert";
  testId?: string;
  /** 文の入れ物の data-testid。 */
  textTestId?: string;
  /** 右上の ×。label は読み上げの名前。 */
  close?: { label: string; onClick: () => void };
  children: ReactNode;
};
type NoticeProps = NoticeBaseProps &
  (
    | { compact?: boolean | "tight"; action?: undefined }
    | { compact?: false; action: ReactNode }
  );

export function Notice({
  tone,
  mark,
  compact = false,
  text = "small",
  role,
  action,
  testId,
  textTestId,
  close,
  children,
}: NoticeProps) {
  const t = NOTICE_TONE[tone];
  const markNode = (
    <span
      className={
        mark === "tight"
          ? `font-latin font-normal leading-[1.4] ${t.mark}`
          : `font-latin font-normal ${t.mark}`
      }
      aria-hidden="true"
    >
      !
    </span>
  );
  const textNode = (
    <span
      role={close && role}
      data-testid={textTestId}
      className={close ? `min-w-0 flex-1 ${NOTICE_TEXT[text]}` : NOTICE_TEXT[text]}
    >
      {children}
    </span>
  );
  const frameRole = close ? undefined : role;
  const closeNode = close && (
    <TextButton variant="noticeClose" onClick={close.onClick} ariaLabel={close.label}>
      ×
    </TextButton>
  );

  if (action === undefined) {
    // 枠 1 つに「!」と文が並ぶ形。
    const gap = compact ? "gap-2" : "gap-3";
    const pad = compact
      ? NOTICE_COMPACT_PAD[compact === "tight" ? "tight" : "default"]
      : tone === "quiet"
        ? "px-4 py-4"
        : "px-4 py-3";
    return (
      <div
        role={frameRole}
        data-testid={testId}
        className={`flex items-start ${gap} ${t.frame} ${pad}`}
      >
        {markNode}
        {textNode}
        {closeNode}
      </div>
    );
  }

  // 枠の中の下に action がある形。「!」と文の行と action の間は 16px。
  return (
    <div
      role={frameRole}
      data-testid={testId}
      className={`flex flex-col gap-4 ${t.frame} ${tone === "quiet" ? "px-4 py-4" : "px-4 py-3"}`}
    >
      <div className="flex items-start gap-3">
        {markNode}
        {textNode}
        {closeNode}
      </div>
      {action}
    </div>
  );
}

// ── TextButton: 枠・地の無い文字だけのボタン ──
//
// 同じ役目・同じ形の文字だけのボタンをここ 1 か所に持つ。class は variant ごとのリテラルで持ち、
// 呼ぶ側は class を書かない(直しが片方にしか入らない事故を防ぐ)。見た目の違いは名前つきの variant で持つ。
// - ink: 字 text-ink・下線 decoration-ink(連絡先メールの「変更」・離れる前の窓の「保存せずに進む」)。
// - muted: 字 text-ink-muted・下線 decoration-line(「コードを再送」「← 設定に戻る」)。
// - mutedPlain: 字 text-ink-muted・下線なし(「← メール入力へ戻る」)。
// - drawerClose: 本人メニューのドロワーの「閉じる」(右の余白 -mr-2.5)。
// - dialogClose: モーダルの「閉じる」(右の余白 -mr-2・flex-none)。
// - dialogMark: 開いただけで出る知らせの窓の右上の ×(箱は 44px)。
// - noticeClose: 知らせの枠の右上の ×。44px の箱を枠の余白へはみ出させ、枠の高さを変えない。
// - workClose: 作品の専用の画面の「close」(英字・下線は hover の時だけ・当たり判定は before の見えない箱で広げる。スマホは並びのリンクと同じ行・同じ字の大きさ、パソコンは本文の字の大きさ)。
// onClick を受けるので、client の部品から使う。属性は type・disabled・aria-label・data-testid・class の順で出す。
const TEXT_BUTTON = {
  ink: "inline-flex min-h-11 flex-none items-center font-ui text-small text-ink underline decoration-ink underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  muted:
    "inline-flex min-h-11 items-center font-latin text-small tracking-[0.04em] text-ink-muted underline decoration-line underline-offset-[3px] hover:text-ink disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  mutedPlain:
    "inline-flex min-h-11 items-center font-latin text-small text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  drawerClose:
    "-mr-2.5 flex min-h-11 min-w-11 items-center justify-center px-2 font-ui text-small tracking-jp text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  dialogClose:
    "-mr-2 flex min-h-11 min-w-11 flex-none items-center justify-center px-2 font-ui text-small tracking-jp text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  noticeClose:
    "-my-2.5 -mr-2 flex size-11 flex-none items-center justify-center text-name font-light leading-none text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  dialogMark:
    "-my-1 -mr-3 flex size-11 flex-none items-center justify-center text-[30px] font-light leading-none text-ink hover:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
  workClose:
    "relative border-b border-transparent py-1.5 font-latin text-nav font-normal tracking-latin text-ink before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] md:pt-0 md:pb-2 md:text-body md:before:-top-1.5 md:before:-bottom-3 hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
} as const;

export type TextButtonVariant = keyof typeof TEXT_BUTTON;

export function TextButton({
  variant,
  type = "button",
  onClick,
  disabled,
  ariaLabel,
  testId,
  ref,
  children,
}: {
  variant: TextButtonVariant;
  type?: "button" | "submit";
  onClick?: () => void;
  disabled?: boolean;
  /** 見える字と別の読み上げの名前が要る時だけ渡す。 */
  ariaLabel?: string;
  testId?: string;
  /** focus を移す先に使う時だけ渡す(React 19 は関数の部品が ref を props で受ける)。 */
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={ref}
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={testId}
      className={TEXT_BUTTON[variant]}
    >
      {children}
    </button>
  );
}
