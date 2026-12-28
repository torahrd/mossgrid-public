"use client";

// 500 / 不明エラー(spec §19.3 / §10)。'use client'(error / reset props を受ける)。
// 「エラーが発生しました」+ 再試行(reset)+ LP リンク。
// SEC-2(YOU MUST):error.message / error.digest を画面に出さない(静的文言のみ)。

import { BackToTop } from "@/components/anon/BackToTop";
import { Btn } from "@/components/hf";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: ErrorProps) {
  // SEC-2: error はクライアントに渡るが、token 等を含み得るため画面・ログに露出しない。
  void error;

  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col gap-6 bg-paper px-5 pt-[clamp(60px,10vw,200px)]">
      <span className="font-latin text-small font-normal uppercase tracking-latin text-error-deep">
        ERROR
      </span>
      <h1 className="font-ui text-name font-light leading-[1.5] tracking-[0.08em] text-ink">
        エラーが発生しました
      </h1>
      <div className="max-w-[420px] font-ui text-body leading-[2.1] tracking-jp text-ink">
        時間をおいて、もう一度お試しください。
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Btn label="再試行" onClick={() => reset()} />
        <BackToTop />
      </div>
    </div>
  );
}
