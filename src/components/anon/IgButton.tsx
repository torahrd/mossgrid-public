"use client";

// anon/IgButton.tsx — Instagram でログインを始めるボタン(/signup・/login と、作家のページの知らせで共用の 1 部品)。
// onClick で signInWithInstagram Server Action を起動。成功時は Action 側 redirect で遷移
// (本コンポーネントには戻らない)。開始失敗(external_service_failed)時のみ下部に
// インラインエラー文言を表示(spec §19.6「Supabase ダウン → 同画面内でエラー文言」)。
// SEC-2: token は本経路で扱わない(Action は IG 認可 URL のみ返す)。
//
// control を渡すと、自分では Action を呼ばず、押した事だけを伝える(作家画面。プレビューの枠の中でログインを始めず、
// 離れる前の窓を通してから、親の画面が始めるため)。
//
// 見た目は Btn(full)+ IG の公式グリフ(印を別に置く画面は glyph={false} で外す)。画面ごとに別の部品を持たない
// (印や文言の直しが片方にしか入らない事故の再発防止)。
// 並びは ボタン → footer → 失敗の文言。footer は規約の同意の文(spec §19.3)。縦に積むので、文が増えてもそのまま下へ続く。

import { useState, useTransition, type ComponentProps, type ReactNode } from "react";

import { Btn } from "@/components/hf";
import { signInWithInstagram } from "@/lib/server-actions/auth";
import { cn } from "@/lib/utils";
import { IgGlyph } from "./icons";

export interface IgButtonControl {
  pending: boolean;
  failed: boolean;
  onClick: () => void;
}

export function IgButton({
  label = "Instagram で続ける",
  footer,
  next,
  size,
  glyph = true,
  control,
}: {
  label?: string;
  footer?: ReactNode;
  /** ログインし直した後に戻る absolute path(/login だけが渡す。Action が cookie に置く)。 */
  next?: string;
  /** Btn の大きさ。 */
  size?: ComponentProps<typeof Btn>["size"];
  /** ボタンの中に白いグリフを付けるか。 */
  glyph?: boolean;
  /** ログインの始め方と状態を、呼ぶ側が持つ時だけ渡す。 */
  control?: IgButtonControl;
}) {
  const [ownFailed, setFailed] = useState(false);
  const [ownPending, startTransition] = useTransition();
  const failed = control ? control.failed : ownFailed;
  const pending = control ? control.pending : ownPending;
  // xl(/signup・/login)は字の幅のボタンを真ん中に置き、ほかは親の幅いっぱい。
  const centered = size === "xl";

  const onClick = () => {
    if (pending) return;
    if (control) {
      control.onClick();
      return;
    }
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
    <div className={cn("flex flex-col gap-2", centered && "items-center")}>
      <Btn
        label={pending ? "接続しています…" : label}
        icon={glyph ? <IgGlyph size={18} /> : undefined}
        size={size}
        full={!centered}
        disabled={pending}
        onClick={onClick}
      />
      {footer}
      {failed && (
        <div className="text-left font-ui text-small font-light leading-[1.7] text-error-deep">
          接続に失敗しました。時間をおいて、もう一度お試しください。
        </div>
      )}
    </div>
  );
}
