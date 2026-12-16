"use client";

// portfolio/use-header-layout.ts — 作家ページのヘッダー(帯 + 並び)の固定のための、DOM の測定。
//
// 正本 = docs/specification.md §20.1(ヘッダーの固定)。判定と状態の移りは
// src/lib/portfolio/header-layout.ts の純関数に委ね、ここは DOM を読んで渡し、結果を state に入れるだけ。
//
//   · 入口は 3 つ: ResizeObserver(帯・名前の h1・並び。名前のリンクはインラインなので見ず、入れ物の h1 を見る。幅の変化・名前の変更・フォントの差し替えが届く)・
//     window の resize(画面の高さの変化)・window の scroll(passive。並びが全部隠れたかの判定)。
//   · observe() の直後の最初の通知で 1 回目を測る(effect の本体では setState しない)。
//   · 測った結果が前と違う時だけ flushSync で state に入れる。
//     損: 既定の更新だと描画が 1 枚遅れ、作品の画面から戻って一番上へ跳んだ直後に、並びが 1 枚だけ消えて見える。
//   · ResizeObserver が無い環境では何もしない(未判定のまま = 並びは流れて、帯だけ固定の安全な側)。
//   · 帯の高さを `<html>` の --hdr-fixed-h に入れる(固定した帯の下に貼り付く物と scroll-margin-top(globals.css「ヘッダーの固定」)が読む)。
//     unmount と、固定しない状態(tall)の時は外す。

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  computeAnchors,
  decideMode,
  isNavHidden,
  shouldCloseOpenNav,
  type HeaderMode,
} from "@/lib/portfolio/header-layout";

const FIXED_HEIGHT_PROPERTY = "--hdr-fixed-h";

export interface HeaderLayoutState {
  /** 未判定(測る前・測れない)は null。 */
  mode: HeaderMode | null;
  /** `overlap` で、並びの元の位置が全部帯の下に隠れたか。 */
  hidden: boolean;
  /** 帯の上端から、`fits` で並びが止まる位置(px)。未判定は null。 */
  navTop: number | null;
  /** 帯の上端から、開いた並びが止まる位置(px)。未判定は null。 */
  openTop: number | null;
}

const INITIAL: HeaderLayoutState = {
  mode: null,
  hidden: false,
  navTop: null,
  openTop: null,
};

const round = (n: number): number => Math.round(n * 100) / 100;
const px = (v: string): number => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

function same(a: HeaderLayoutState, b: HeaderLayoutState): boolean {
  return (
    a.mode === b.mode &&
    a.hidden === b.hidden &&
    a.navTop === b.navTop &&
    a.openTop === b.openTop
  );
}

/**
 * @param pathname 今のパス。変わったら開いた並びを閉じる。
 * @returns 各部品に付ける ref と、測った状態・開閉。
 */
export function useHeaderLayout(pathname: string) {
  const headerRef = useRef<HTMLElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const nameRef = useRef<HTMLAnchorElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const markerRef = useRef<HTMLDivElement | null>(null);
  const chevronRef = useRef<HTMLButtonElement | null>(null);

  const [layout, setLayout] = useState<HeaderLayoutState>(INITIAL);
  const [open, setOpen] = useState(false);

  // パスが変わったら閉じる(描画中の調整。effect で setState しない)。
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpen(false);
  }

  // 測る側が最新の値を読むための写し(描画の後に合わせる)。
  const layoutRef = useRef(layout);
  const openRef = useRef(open);
  useLayoutEffect(() => {
    layoutRef.current = layout;
    openRef.current = open;
  });

  useEffect(() => {
    const header = headerRef.current;
    const row = rowRef.current;
    const name = nameRef.current;
    const nav = navRef.current;
    const marker = markerRef.current;
    if (!header || !row || !name || !nav || !marker) return;
    if (typeof ResizeObserver === "undefined") return;

    const root = document.documentElement;

    const measure = () => {
      const links = nav.querySelectorAll("a");
      const first = links[0];
      const last = links[links.length - 1];
      if (!first || !last) return;

      const headerRect = header.getBoundingClientRect();
      const headerCs = getComputedStyle(header);
      const navCs = getComputedStyle(nav);
      const rowCs = getComputedStyle(row);
      const side = px(headerCs.paddingLeft);

      const mode = decideMode({
        bandHeight: headerRect.height,
        innerHeight: window.innerHeight,
        nameLineCount: name.getClientRects().length,
        nameRight: name.getBoundingClientRect().right,
        rowGap: px(rowCs.columnGap),
        bandInnerRight: headerRect.right - px(headerCs.paddingRight),
        navShift: px(navCs.marginRight) + px(navCs.paddingRight) - side,
        linksWidth: last.getBoundingClientRect().right - first.getBoundingClientRect().left,
      });

      let next: HeaderLayoutState = INITIAL;
      let close = false;
      if (mode !== null) {
        const rowRect = row.getBoundingClientRect();
        const navHeight = first.getBoundingClientRect().height;
        const chevron = chevronRef.current;
        const anchors = computeAnchors({
          rowTop: rowRect.top - headerRect.top,
          rowHeight: rowRect.height,
          navHeight,
          chevronBottom: chevron ? chevron.getBoundingClientRect().bottom - headerRect.top : NaN,
          bandPaddingBottom: px(headerCs.paddingBottom),
          bandHeight: headerRect.height,
        });
        const markerTop = marker.getBoundingClientRect().top;
        next = {
          mode,
          hidden: mode === "overlap" && isNavHidden(markerTop, headerRect.bottom),
          navTop: round(anchors.navTop),
          openTop: round(anchors.openTop),
        };
        // 並びの元の上端 = 印(元の下端)− 並びの高さ。開いて動いていても、印は元の位置にある。
        close =
          openRef.current &&
          shouldCloseOpenNav({
            mode,
            navOriginTop: markerTop - navHeight,
            openTop: headerRect.top + anchors.openTop,
          });
      } else {
        close = openRef.current;
      }

      // 固定した帯の高さ。固定しない時(tall)と未判定は外す。
      if (mode === "fits" || mode === "overlap") {
        const h = `${round(headerRect.height)}px`;
        if (root.style.getPropertyValue(FIXED_HEIGHT_PROPERTY) !== h) {
          root.style.setProperty(FIXED_HEIGHT_PROPERTY, h);
        }
      } else if (root.style.getPropertyValue(FIXED_HEIGHT_PROPERTY) !== "") {
        root.style.removeProperty(FIXED_HEIGHT_PROPERTY);
      }

      const changed = !same(layoutRef.current, next);
      if (!changed && !close) return;
      flushSync(() => {
        if (changed) {
          layoutRef.current = next;
          setLayout(next);
        }
        if (close) {
          openRef.current = false;
          setOpen(false);
        }
      });
    };

    const observer = new ResizeObserver(measure);
    observer.observe(header);
    // 名前のリンク(<a>)はインライン要素で、ResizeObserver は大きさが変わっても通知しない(仕様)。
    // 入れ物の h1(flex の子で block)を見る。損: 名前が 1 行のまま伸びて並びに掛かっても、測り直しが走らず fits のまま重なる。
    observer.observe(name.closest("h1") ?? name);
    observer.observe(nav);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      root.style.removeProperty(FIXED_HEIGHT_PROPERTY);
    };
  }, []);

  // 開いている間、focus が並びと「∨」の外へ移ったら閉じる(並びのリンクからでも「∨」からでも)。
  // 損: 開いた並び(z-21・白地)の下にある次の focus(編集の帯・タイル)の輪が隠れる。
  // macOS の Safari は既定でリンクを Tab で飛ばすので、「∨」から直に外へ出る道がある。
  useEffect(() => {
    if (!open) return;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (navRef.current?.contains(target) || chevronRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [open]);

  return {
    headerRef,
    rowRef,
    nameRef,
    navRef,
    markerRef,
    chevronRef,
    layout,
    open,
    toggle: () => setOpen((o) => !o),
    close: () => setOpen(false),
  };
}
