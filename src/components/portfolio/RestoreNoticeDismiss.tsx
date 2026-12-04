"use client";

// portfolio/RestoreNoticeDismiss.tsx — 復元の後の知らせ(`OwnerAccountNotice` の restored)の「閉じる」。
//
// 押すと Server Action `dismissRestoreNotice` を呼ぶ(待つ間は disabled)。成功すると、Action の
// `revalidatePath` で知らせが消える。押したボタンが消えると focus が文書の先頭へ戻り、キーボードや読み上げで使う
// 作家がヘッダーから辿り直すことになるので、返りが ok の時に、作品の欄の入れ物(`PRODUCTS_VIEW_ID`)へ focus を移す
// (次の Tab は最初の作品へ進む)。`preventScroll: true` で、見えている位置を動かさない(付けないと、作品の欄が見える位置まで
// 画面が下へ送られる)。未認証(セッション切れ)の返りは `router.refresh()` で、訪問者の画面になり知らせは出ない。
// 本人の操作(メニュー・ログインのボタン・各モーダル)と同じく JS が要る。新しい文言は足さない。
// 行は枠の下・右寄せ。`-mt-2.5` で、押せる高さ(44px)を保ったまま、字の上が枠の下から約 6.5px になる。

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { TextButton } from "@/components/hf";
import { PRODUCTS_VIEW_ID } from "@/components/portfolio/ProductsView";
import { RESTORED_NOTICE_CLOSE_LABEL } from "@/lib/portfolio/account-notice-copy";
import { dismissRestoreNotice } from "@/lib/server-actions/owner";

export function RestoreNoticeDismiss() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const onClick = () => {
    startTransition(async () => {
      const result = await dismissRestoreNotice();
      if (result.ok) {
        document.getElementById(PRODUCTS_VIEW_ID)?.focus({ preventScroll: true });
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="-mt-2.5 flex justify-end">
      <TextButton
        variant="ink"
        onClick={onClick}
        disabled={pending}
        testId="owner-restore-notice-close"
      >
        {RESTORED_NOTICE_CLOSE_LABEL}
      </TextButton>
    </div>
  );
}
