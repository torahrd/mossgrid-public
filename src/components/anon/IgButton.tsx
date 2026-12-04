"use client";

// anon/IgButton.tsx — Instagram でログインを始めるボタン(LP の CTA・signup・login 共用の 1 部品)。
// onClick で signInWithInstagram Server Action を起動。成功時は Action 側 redirect で遷移
// (本コンポーネントには戻らない)。開始失敗(external_service_failed)時のみ下部に
// インラインエラー文言を表示(spec §19.6「Supabase ダウン → 同画面内でエラー文言」)。
// SEC-2: token は本経路で扱わない(Action は IG 認可 URL のみ返す)。
//
// 見た目は Btn(hairline・full)+ IG の公式グリフ。画面ごとに別の部品を持たない
// (印や文言の直しが片方にしか入らない事故の再発防止)。
// 並びは ボタン → footer → 失敗の文言。footer は LP の規約同意文(spec §19.3)。

import { useState, useTransition, type ReactNode } from "react";

import { Btn } from "@/components/hf";
import { signInWithInstagram } from "@/lib/server-actions/auth";
import { IgGlyph } from "./icons";

export function IgButton({
  label = "Instagram で続ける",
  footer,
  next,
}: {
  label?: string;
  footer?: ReactNode;
  /** ログインし直した後に戻る absolute path(/login だけが渡す。Action が cookie に置く)。 */
  next?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const onClick = () => {
    if (pending) return;
    setFailed(false);
    startTransition(async () => {
      // 成功時は Action 内 redirect が遷移を起こすため、ここへは戻らない。
      // 戻ってきた = 開始失敗(external_service_failed を return)。
      const result = next === undefined ? await signInWithInstagram() : await signInWithInstagram(next);
      if (result && result.ok === false) {
        setFailed(true);
      }
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <Btn
        label={pending ? "接続しています…" : label}
        icon={<IgGlyph size={18} />}
        variant="hairline"
        full
        disabled={pending}
        onClick={onClick}
      />
      {footer}
      {failed && (
        <div className="text-left font-ui text-small leading-[1.7] text-error-deep">
          接続に失敗しました。時間をおいて、もう一度お試しください。
        </div>
      )}
    </div>
  );
}
