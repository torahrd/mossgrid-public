"use client";

// portfolio/use-open-motion.ts — 一覧の作品を押して開く時の動き(白くなる → 1 枚目だけが出る → 周りが出る)。
//
// 正本 = docs/specification.md §20.2(開閉)。時間と緩急は globals.css の `html[data-work-opening]` の節が持ち、ここは印の付け外しと取り消しだけ。
//
//   · 一覧が白くなる所だけ、同じ文書の View Transition(`root` だけ)を使う。1 枚目と周りは、開いた後の本物の要素の CSS アニメーション。
//     損: 1 枚目に view-transition-name を付ける形だと、WebKit で動きの間 1 枚目が描かれず、終わりに急に出る。
//   · 画像の decode は待たない。1 枚目は一覧で読んだ画像と同じ URL で、待つと押したのに固まって見えるだけになる。
//   · View Transition が無いブラウザと prefers-reduced-motion では、動き無しで今のとおり同期で開く。

import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";

/** `<html>` に付ける印。動きの CSS は全てこの印の下にある(付けるのは `start` だけ)。 */
const OPENING_ATTRIBUTE = "data-work-opening";
/** 周りが出るアニメーションの名前。これが終わると動きの終わり。 */
const LAST_ANIMATION = "work-rest";

interface Run {
  /** `startViewTransition` の callback が呼ばれたか。 */
  called: boolean;
  /** callback の前に開くのをやめた(戻る・ページを離れる)。 */
  abandoned: boolean;
  /** callback の前に押された(開くが、動きは付けない)。 */
  skipped: boolean;
  transition: ViewTransition | null;
  unlisten: () => void;
}

/**
 * @param closeRef 作品の画面の close のボタン。その箱の透け具合で、周りがもう見えているかを判定する。
 * @returns `start(update)` = 動きを付けて `update`(作品の画面を出す処理)を呼ぶ。`cancel()` = 残りを飛ばして片付ける(何度呼んでもよい)。どちらも参照は変わらない。
 */
export function useOpenMotion(closeRef: RefObject<HTMLElement | null>): {
  start: (update: () => void) => void;
  cancel: () => void;
} {
  const running = useRef<Run | null>(null);
  /** 次の click の飲み込みを外す(置いていない時は null)。 */
  const releaseClick = useRef<(() => void) | null>(null);

  const cancel = useCallback(() => {
    const run = running.current;
    if (run === null) return;
    running.current = null;
    run.unlisten();
    if (!run.called) run.abandoned = true;
    document.documentElement.removeAttribute(OPENING_ATTRIBUTE);
    run.transition?.skipTransition();
  }, []);

  // 続く click を 1 回だけ捨てる。損: 捨てないと、まだ見えていない close や並びのリンクを押した事になり、開いた途端に一覧へ戻る。
  // キーボードの click(detail 0)は通す。次に押した時(pointerdown)は、前の飲み込みを外す(指でなぞっただけで click が来なかった時に残さない)。
  // `cancel` では外さない(押した時に、置いてから `cancel` を呼ぶため)。
  const swallowNextClick = useCallback(() => {
    releaseClick.current?.();
    const release = () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("pointerdown", release, true);
      releaseClick.current = null;
    };
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      release();
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("pointerdown", release, true);
    releaseClick.current = release;
  }, []);

  const start = useCallback(
    (update: () => void) => {
      // 動きが走っている間は無視する。損: 連打で履歴が 2 つ積まれ、戻るを 2 回押す事になる。
      if (running.current !== null) return;
      if (
        typeof document.startViewTransition !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        update();
        return;
      }

      const onPointerDown = () => {
        if (!run.called) {
          // 作品の画面はまだ無い。開くのはやめず、動きだけを飛ばす。損: やめると、素早く 2 回押した時に作品が開かない。
          run.skipped = true;
          swallowNextClick();
          run.transition?.skipTransition();
          return;
        }
        const box = closeRef.current?.parentElement;
        if (box && Number(getComputedStyle(box).opacity) === 0) swallowNextClick();
        cancel();
      };
      const onAnimationEnd = (e: AnimationEvent) => {
        if (e.animationName === LAST_ANIMATION) cancel();
      };
      const run: Run = {
        called: false,
        abandoned: false,
        skipped: false,
        transition: null,
        unlisten: () => {
          window.removeEventListener("pointerdown", onPointerDown, true);
          window.removeEventListener("animationend", onAnimationEnd, true);
        },
      };
      running.current = run;
      window.addEventListener("pointerdown", onPointerDown, true);
      window.addEventListener("animationend", onAnimationEnd, true);

      run.transition = document.startViewTransition(() => {
        run.called = true;
        if (run.abandoned) return;
        if (run.skipped) {
          flushSync(update);
          cancel();
          return;
        }
        // 印は update より先。損: 後だと、作品の画面が 1 度全部見えてから消える。
        document.documentElement.setAttribute(OPENING_ATTRIBUTE, "");
        flushSync(update);
      });
      // 飛ばした時の失敗の知らせを受ける。損: 受けないと、捕まえていない例外がコンソールに出る。
      run.transition.ready.catch(() => {});
    },
    [cancel, closeRef, swallowNextClick],
  );

  useEffect(
    () => () => {
      cancel();
      releaseClick.current?.();
    },
    [cancel],
  );

  return { start, cancel };
}
