"use client";

// anon/ComingSoonDialog.tsx — 近日公開の知らせの窓。/signup・/login を開くたびに、画面の前に重ねる。
// 窓の枠と閉じ方(× と Esc)は hf の Modal。閉じると、下の画面を今までどおり使える。

import { useState } from "react";

import { BtnLink, Modal } from "@/components/hf";

import { Breakable } from "./AuthShell";
import { OWNER_X_URL } from "./links";

/** 「|」は行を折ってよい所。 */
const LINES: ReadonlyArray<string> = [
  "MossGridは、|公開の|準備を|しています。",
  "現在は、|ログインなどを|しても、|エラー画面が|表示されます。",
  "公開の日などの|詳細は、|開発者のXで|お知らせします。",
  "機能や|料金などの|内容は、|変更する|可能性があります。",
];

export function ComingSoonDialog() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    // 幅の広い画面では字が大きくなるので、窓も広げて、4 つの文を 1 行ずつに保つ。
    <Modal
      title={<span className="font-anon text-name">近日公開</span>}
      notice
      className="w-[clamp(470px,calc(37vw-62px),627px)]"
      onClose={() => setOpen(false)}
    >
      <div className="text-center font-anon text-anon leading-[1.75] text-anon-ink">
        {LINES.map((line) => (
          <p key={line} className="text-balance">
            <Breakable>{line}</Breakable>
          </p>
        ))}
        <BtnLink label="Xで詳細を見る" href={OWNER_X_URL} external size="lg" className="mt-6 w-60 max-w-full" />
      </div>
    </Modal>
  );
}
