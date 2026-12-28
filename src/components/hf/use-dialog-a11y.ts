"use client";

// hf/use-dialog-a11y.ts — ダイアログ(Modal / 本人ドロワー)のキーボード・フォーカス契約。
//
// 正本 = docs/specification.md §20.1c。
// マウント = 開、アンマウント = 閉。現行のダイアログ面はすべて条件付きレンダリングなので
// この写像で足りる(`open && <Drawer/>` / `modal === "url" && <UrlModal/>` 等)。
//
// 判断(算術・選別・参照カウント)は src/lib/a11y/* の純関数に委ね、ここは DOM への作用だけを持つ。
// 純関数側は Vitest(node)で測る。実ブラウザでの実効(Tab が本当に止まるか / inert が本当に
// 効くか / 横ずれしないか)は、ログイン後の E2E 基盤が入るまで測れない。
//
// native <dialog> + showModal() には寄せない —— top layer へ載ると z-index の重なり順
// (z-30 / z-40 / z-50 / z-60)と backdrop の意匠が動くため(意匠は変えない)。

import { useLayoutEffect, useRef, type RefObject } from "react";

import {
  FOCUSABLE_SELECTOR,
  computeScrollGutter,
  nextFocusIndex,
} from "@/lib/a11y/focus-order";
import {
  INERT_EXEMPT_SELECTOR,
  type InertLevel,
  selectInertSiblings,
  selectNewlyInert,
} from "@/lib/a11y/inert-scope";
import { createScrollLock } from "@/lib/a11y/scroll-lock";

/** `<html>` に載せる gutter 幅の custom property(globals.css の規則と対)。 */
const GUTTER_PROPERTY = "--dialog-scroll-gutter";
/** `<html>` に立てるロック印(globals.css の規則と対)。 */
const OPEN_ATTRIBUTE = "data-dialog-open";

/**
 * 開いているダイアログの container(モジュールレベル)。
 * キー処理は**最上位(末尾)だけ**が行う。重ねて開いても Esc が下のダイアログまで閉じない。
 */
const openDialogs: HTMLElement[] = [];

/**
 * スクロールロックはページに 1 つ。参照カウントは `createScrollLock` が持つ。
 * host のコールバックは acquire/release 時にしか呼ばれないので、SSR でも評価されない。
 */
const scrollLock = createScrollLock({
  apply(gutterPx: number): void {
    const root = document.documentElement;
    root.style.setProperty(GUTTER_PROPERTY, `${gutterPx}px`);
    root.setAttribute(OPEN_ATTRIBUTE, "");
  },
  release(): void {
    const root = document.documentElement;
    root.removeAttribute(OPEN_ATTRIBUTE);
    root.style.removeProperty(GUTTER_PROPERTY);
  },
});

/** 親の子要素のうち HTMLElement だけを DOM 順に返す。 */
function htmlChildren(parent: Element): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (const child of Array.from(parent.children)) {
    if (child instanceof HTMLElement) result.push(child);
  }
  return result;
}

/**
 * container から `<body>` へ向かって階層情報を組む。
 * `<body>` 自身で打ち切るので `<head>` は決して対象にならない。
 */
function buildInertLevels(container: HTMLElement): InertLevel<HTMLElement>[] {
  const levels: InertLevel<HTMLElement>[] = [];
  let node: HTMLElement = container;
  while (node !== document.body) {
    const parent = node.parentElement;
    if (parent === null) break;
    levels.push({ children: htmlChildren(parent), onPath: node });
    node = parent;
  }
  return levels;
}

function focusablesIn(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
}

/** 復帰先として使えるか。消えている / 無効化されているなら諦める(例外を出さない)。 */
function canRestoreFocus(element: HTMLElement | null): element is HTMLElement {
  if (element === null) return false;
  if (!element.isConnected) return false;
  return !element.matches("[disabled]");
}

/**
 * ダイアログのフォーカストラップ・背景 inert・スクロールロック・Esc を 1 箇所で引き受ける。
 *
 * @param onClose Esc で呼ぶ閉じる関数。**× ボタンと同一の関数を渡すこと**
 *   (閉じる経路を 2 つにしない。spec §19.6 の「モーダルを閉じる」が両方に効く)。
 * @param focusContainer 始めのフォーカスを窓そのものに置く(画面を開いただけで出る窓。利用者が押して開いた窓では渡さない)。
 *   Tab で「閉じる」へ進む。
 * @returns ダイアログ本体(dialog ロールを持つ要素)に付ける ref。
 */
export function useDialogA11y(
  onClose?: () => void,
  focusContainer = false,
): {
  ref: RefObject<HTMLDivElement | null>;
} {
  const ref = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  // 呼び出し側は毎レンダーで新しいクロージャを渡す(`onClose={() => setModal(null)}`)。
  // 依存に入れると開いている間ずっと effect が張り直され、フォーカスが初期位置へ戻り続ける。
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const container = ref.current;
    if (container === null) return;

    // 1. スタックへ積む(キー処理は最上位だけ)。
    openDialogs.push(container);

    // 2. 開く直前のフォーカス位置を覚える(閉じたら戻す)。
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    // 3. 初期フォーカス = ダイアログ内 DOM 順で最初のフォーカス可能要素
    //    (現行 5 面はすべて「閉じる」ボタン。破壊的ボタンを初期フォーカスにしないため
    //     本文の最初の入力欄には当てない)。皆無か focusContainer なら container 自身へ。
    const firstFocusable = focusContainer ? undefined : focusablesIn(container)[0];
    if (firstFocusable !== undefined) {
      firstFocusable.focus();
    } else {
      container.tabIndex = -1;
      container.focus();
    }

    // 4. 背景 inert。自分が立てたものだけを cleanup で戻す。
    const candidates = selectInertSiblings(buildInertLevels(container), (el) =>
      el.matches(INERT_EXEMPT_SELECTOR),
    );
    const owned = selectNewlyInert(candidates, (el) => el.inert);
    for (const el of owned) el.inert = true;

    // 5. スクロールロック(横ずれは gutter で補う)。
    scrollLock.acquire(
      computeScrollGutter(
        window.innerWidth,
        document.documentElement.clientWidth,
      ),
    );

    // 6. キー処理。container ではなく document で拾う —— モーダル内のステップ遷移で
    //    フォーカス要素が消え `body` へ落ちても掴み直せるようにするため。
    const onKeyDown = (event: KeyboardEvent): void => {
      if (openDialogs[openDialogs.length - 1] !== container) return;

      // IME 変換中のキーは素通しする —— 変換を確定する Enter、候補を送る Tab、変換を
      // 取り消す Esc は「入力中の文字」への操作であって、ダイアログへの操作ではない。
      // ここで拾うと日本語入力の途中で Esc がモーダルを閉じ、入力内容と発行済 OTP が
      // 失われる(§19.6 = モーダルを閉じると OTP は自動破棄)。
      // `keyCode === 229` は deprecated だが**消してはいけない** —— `isComposing` を
      // 立てずに keyCode 229 だけを送る IME / ブラウザが実在するため、両方で判定する。
      if (event.isComposing || event.keyCode === 229) return;

      if (event.key === "Escape") {
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;

      // 既定のタブ順を止めて、ダイアログ内で循環させる。
      event.preventDefault();
      const focusables = focusablesIn(container);
      const active = document.activeElement;
      const current =
        active instanceof HTMLElement ? focusables.indexOf(active) : -1;
      const next = nextFocusIndex(focusables.length, current, event.shiftKey);
      focusables[next]?.focus();
    };
    document.addEventListener("keydown", onKeyDown);

    // 7. 逆順に解除する。cleanup は無条件に走らせる —— redirect() による unmount でも
    //    <html> は生き残るので、ここを飛ばすと遷移先でスクロールが固まる。
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      scrollLock.release();
      for (const el of owned) el.inert = false;
      const index = openDialogs.indexOf(container);
      if (index !== -1) openDialogs.splice(index, 1);
      // preventScroll: 復帰先が画面外にある場合でも、閉じた瞬間にスクロールを飛ばさない。
      if (canRestoreFocus(previouslyFocused))
        previouslyFocused.focus({ preventScroll: true });
    };
  }, [focusContainer]);

  return { ref };
}
