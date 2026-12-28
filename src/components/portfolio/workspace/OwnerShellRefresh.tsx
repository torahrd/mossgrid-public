"use client";

// 訪問者の layout が残ったまま本人の page が来た時だけ mount され、layout から取り直す
// (匿名で開いたままの画面でログイン済みになり、並びを押した時。無いと中身が真っ白のままになる)。
// 作家画面では layout が子を出さないので mount されない。

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function OwnerShellRefresh() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return null;
}
