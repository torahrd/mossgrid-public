"use client";

// portfolio/workspace/use-leave-guard.ts — 作家画面から離れる所(spec §19.6)。
//
// - 離れる道は全部 `depart(run, undo)` を通す。`leaving` は、親の URL を枠に合わせるのを止める為だけの印で、
//   窓を出すかは `dirty`(保存していない変更があるか)だけで決める。
// - run が失敗して画面に残る時は、渡された `back()` を呼ぶ(印を下ろし、「保存せずに進む」で捨てた文を戻す)。
// - 閉じる・読み込み直す・別の文書への「戻る」は、ブラウザの確かめ(`beforeunload`)。
// - サイトの中の「戻る」は、Next より先に受けて(`leave-guard.ts`)元の所へ戻し、窓を出す。

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { setLeaveGuard } from "@/lib/portfolio/leave-guard";
import { pageOf } from "@/lib/portfolio/pages";

/** 離れる動き。失敗して画面に残る時は `back()` を呼ぶ。 */
export type Leave = (back: () => void) => void;
/** 離れる前に聞く口。変更が無ければすぐ run する。 */
export type AskLeave = (run: Leave) => void;

export function useDepart() {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    // ブラウザの「戻る」で画面がそのまま戻った時。
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  // flushSync: 捨てた文・保存した値と印を、run が離れ始める前に画面へ反映する(無いと、続けてブラウザの確かめも出る)。
  const depart = useCallback((run: Leave, undo?: () => void) => {
    flushSync(() => setLeaving(true));
    run(() => {
      setLeaving(false);
      undo?.();
    });
  }, []);
  return { leaving, depart };
}

export function useLeaveGuard({
  slug,
  dirty,
  depart,
}: {
  slug: string;
  dirty: boolean;
  depart: (run: Leave) => void;
}) {
  /** 出している窓(null = 出していない)。 */
  const [leave, setLeave] = useState<{ run: Leave } | null>(null);

  // 「戻る」を打ち消す時に戻す所(Next の履歴の state と URL)。
  const keep = useRef<{ state: unknown; url: string } | null>(null);
  useEffect(() => {
    if (pageOf(slug, window.location.pathname) !== null) {
      keep.current = { state: window.history.state, url: window.location.pathname };
    }
  });

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onPopState = (event: PopStateEvent) => {
      if (keep.current === null || pageOf(slug, window.location.pathname) !== null) return;
      event.stopImmediatePropagation();
      const to = window.location.href;
      window.history.pushState(keep.current.state, "", keep.current.url);
      setLeave({ run: () => window.location.replace(to) });
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    setLeaveGuard(onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      setLeaveGuard(null);
    };
  }, [dirty, slug]);

  const ask: AskLeave = (run) => {
    if (dirty) setLeave({ run });
    else depart(run);
  };

  return { leave, setLeave, ask };
}
