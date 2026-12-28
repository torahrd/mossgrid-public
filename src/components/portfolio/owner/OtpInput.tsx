"use client";

// portfolio/owner/OtpInput.tsx — 実 6 桁 OTP 入力(B9 モーダル共通)。
// SetupForm の実入力(hf の OTP PREVIEW を置換したもの)を共有化したもの。
// 数字以外を除去し 6 桁に丸める。失敗時は error 枠 + 「失敗 n/5」を併記する。

import { cn } from "@/lib/utils";

interface OtpInputProps {
  /** 入力中の 6 桁(親が保持)。 */
  value: string;
  /** 入力変更(数字のみ・最大 6 桁に丸めた値が渡る)。 */
  onChange: (next: string) => void;
  /** エラー文言(あれば error 枠 + 文言併記)。 */
  error?: string | null;
  /** 失敗回数(/5)。 */
  fails?: number;
  /**
   * メッセージ行を live region(`role="alert"`)にするか。
   *
   * この行が**そのモーダル内で唯一のエラー面**のときだけ true を渡す
   * (DeleteModal の otp / reg-otp、SetupForm の step1)。ContactPanel は同じ文言を
   * ErrorBanner と併記する既存意匠なので**渡さない** —— 両方を live にすると二重に読み上げる。
   */
  announce?: boolean;
}

export function OtpInput({
  value,
  onChange,
  error,
  fails = 0,
  announce = false,
}: OtpInputProps) {
  return (
    <div className="flex flex-col gap-3">
      <input
        aria-label="確認コード"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="000000"
        className={cn(
          "w-full border-[1.5px] bg-paper px-3 py-3.5 text-center",
          "font-latin text-name tracking-[0.5em] text-ink outline-none",
          "focus-visible:ring-2 focus-visible:ring-ink",
          error ? "border-error" : "border-line",
        )}
      />
      {(error || fails > 0) && (
        <div
          // announce のときだけ live region にする(二重読み上げ回避)。
          role={announce ? "alert" : undefined}
          className="text-center font-latin text-small text-error-deep"
        >
          {error ? `${error} ・ 失敗 ${fails}/5` : `失敗 ${fails}/5`}
        </div>
      )}
    </div>
  );
}
