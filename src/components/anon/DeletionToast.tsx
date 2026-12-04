"use client";

// anon/DeletionToast.tsx — アカウント削除完了トースト(LP 上、spec §8 / §19.2)。
// LP が短命 Cookie `account-deletion-toast` を Server 検出した時のみ描画する。
// マウント時に一度きり表示し、一定時間後にフェードアウト。Cookie 自体の消去は行わない
// (spec §8: HttpOnly + maxAge=30 で自然消滅に委ねる)。

import { useEffect, useState } from "react";

import { Toast } from "@/components/hf";

/** トースト表示時間(裁量値)。Cookie の maxAge=30 とは独立した UI 表示秒数。 */
const VISIBLE_MS = 4200;

export function DeletionToast() {
  const [show, setShow] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setShow(false), VISIBLE_MS);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;
  // top 固定の中央トースト(spec §19.2「削除完了時『アカウントを削除しました』」)。
  return <Toast top>アカウントを削除しました</Toast>;
}
