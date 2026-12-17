"use client";

// portfolio/use-more-works.ts — 作品の一覧の続き(1 ページ目より後)を取る・再読み込みと戻りで元の位置に出す(works-no-limit §1.6〜§1.8)。
//
// 普段の続き(§1.7):
//   - 続きの欄(`tailRef`)を IntersectionObserver(`rootMargin: "0px 0px 200% 0px"` = 画面の高さ 2 つ分手前)で見る。交わったら
//     `/api/works/<slug>?c=<続きの印>` を 1 本だけ取る(同時に 1 本・同じ印を 2 度取らない・返った `next` がもう取った印なら失敗)。
//     取れたら見張りを作り直し、まだ交わっていれば続けて取る。IntersectionObserver が無い環境は scroll(passive)と resize で、
//     欄の `getBoundingClientRect().top` が画面の高さ 3 つ分より上に来たかを見る。
//   - 終わりは `next: null` の時だけ。失敗(503・404・400・20 秒で返らない・通信の失敗・形の違う 200・`broken`)は「もう一度読み込む」。
//     409(印が使えない)は自動で取り直し(1 ページ目から順にたどり、持っている最後の作品の後だけを足す)。
//     ページの再読み込み(`location.reload`)は使わない。
// 再読み込みと戻り(§1.8。流れ図 `q-reload/flow-4.png`):
//   - 一覧の入れ物の mount の commit で、タブに置いた物(`works-storage.ts`)を読み、あれば元の位置に出す(`restoreOnMount`)。
//   - 出した後、裏で、取得から 60 秒を過ぎたページだけを `/api/works/<slug>?c=<印>` で求める(同時に 20 本まで・20 秒は `fetch` を出した時から数える)。
//     全部の求めが済んでから 1 回で差し替える(`reconcilePage`)。境が合わない時はそのページから先を、印が使えない(409)時は 1 ページ目から、
//     置いた作品の数に届くか終わりまで順に読み直す。失敗したページは置いた物のまま。差し替えの前後で、画面の上の端のタイルの位置を保つ。
//   - 作品の鍵が欠けた時(容量の超過)は、1 ページ目を出したまま、欠けたページを同時に求め、揃ったら元の位置へ送る(揃う前に利用者が触れたら送らない)。
//   - 読み直しの間は、続きの欄の見張りで取らない(重なりと順の乱れを出さない)。
// 画像の縦横比(reload-column-ratio): 列は縦横比で決まり、縦横比は画像の読み込み(onLoad)で分かる。再読み込みで画像の URL が変わると、画面より
//   上の `loading="lazy"` の画像は読まれず、比が分からないまま(1 として)並んで列が入れ替わる。そこで、読めた比を `:r`(works-storage.ts)に置き、
//   一覧の mount の commit で `host.seedRatios` へ渡す。続きの無い一覧(10 件以下)でも置く。書く時機は `visibilitychange`(hidden)・`pagehide`・
//   一覧の unmount で、前に書いてから比が変わった時(`host.takeRatios` が返した時)だけ。
// 続きの無い一覧の位置(reload-column-ratio の 5b): 続きの無い一覧は meta を置かないので位置も置かず、ブラウザーが hydrate の前(比が入る前の
//   正方形の並び)に位置を戻したまま、比が入って並びが伸びても誰も直さなかった。そこで `:y`(works-storage.ts)に hidden・pagehide で毎回 `y` を置き、
//   次の文書の mount の commit で読んで(`takeAloneY`)、比の入った後に元の位置へ送り直す。見える状態に戻った時(`visibilitychange` の visible と
//   bfcache から戻った時の `pageshow`)に消す。bfcache から戻った時は、`:r` もほかの文書に消されたかもしれないので、次の書く時機に全部を書き直す(`markRatiosDirty`)。損(消さないと): タブを切り替えて戻り、さらに送ってから about へ行って戻ると、古い `:y` へ送ってしまう。
// 置く物にも送る物にも、token・`paging.next`・IG の利用者 ID の欄は入らない(SEC-2)。

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Work } from "@/lib/portfolio/instagram-media";
import {
  appendWorksPage,
  composePages,
  isOlderThanFresh,
  mergeResync,
  parseWorksPage,
  reconcilePage,
  resyncStart,
  type StoredMeta,
  type StoredRatios,
  type WorksPage,
} from "@/lib/portfolio/works-page";

import * as storage from "./works-storage";

/** 同時に飛ばす求めの数の上限(再読み込みの裏の読み直し)。 */
export const REFRESH_CONCURRENCY = 20;
/** 1 本の求めの打ち切り(`fetch` を出した時から数える)。 */
export const FETCH_TIMEOUT_MS = 20_000;
/** 見張りの rootMargin(画面の高さ 2 つ分手前)。 */
export const TAIL_ROOT_MARGIN = "0px 0px 200% 0px";

/** サーバーから渡された 1 ページ目(SSR)。 */
export interface InitialPage {
  works: Work[];
  next: string | null;
  broken: boolean;
  fetchedAt: number;
  ageMs: number;
}

/** 1 ページ分の記録。`c` はそのページを求めた続きの印(1 ページ目は null)。 */
interface PageRec {
  c: string | null;
  works: Work[];
  fetchedAt: number;
  ageMs: number;
  receivedAt: number;
}

interface ListState {
  pages: PageRec[];
  /** 最後のページの `next`・`broken`。 */
  next: string | null;
  broken: boolean;
}

export type TailStatus = "idle" | "loading" | "failed";

/** 一覧(`ProductsView`)が持つ口: 差し替えの前後で位置を保つ・タイルの要素を引く・元の位置へ送る。 */
export interface MoreWorksHost {
  /** 差し替えの直前に、画面の上の端にかかる最初のタイル(id)と位置を覚える。 */
  capture: () => unknown;
  /** 差し替えの後(描画の前)に、覚えたタイルが同じ位置に来るよう直す。 */
  apply: (anchor: unknown) => void;
  /** 一覧の今の scrollY(作品の画面を開いている間は戻り先)。 */
  getY: () => number;
  /** 作品の id からタイルの要素を引く(フォーカスの移し先)。 */
  getTile: (id: string) => HTMLElement | undefined;
  /** 作品の鍵が欠けた時、揃って並べた後に呼ぶ(元の位置へ送る・作品の画面を開く)。 */
  onAssembled: (outcome: RestoreOutcome) => void;
  /**
   * タブに置いた比(作品の id → [naturalWidth, naturalHeight])を、まだ比の無い作品に入れる。一覧の mount の commit で呼ぶ。
   * 置いてある物と同じなので、書き直しの印(`takeRatios`)は付けない。
   */
  seedRatios: (ratios: StoredRatios) => void;
  /** 前に書いてから比が変わっていれば、覚えている比の全部(種と画像の onLoad の和)を返して印を下ろす。変わっていなければ null。 */
  takeRatios: () => Record<string, [number, number]> | null;
  /** タブの `:r` がほかの文書に消されたかもしれない時(bfcache から戻った時)に、次の書く時機で比の全部を書き直す(覚えている比が 1 件以上ある時だけ印を上げる)。 */
  markRatiosDirty: () => void;
}

/** 置いた一覧から元の位置に出す時の戻り(開き直しと位置合わせは呼び出し側)。 */
export interface RestoreOutcome {
  works: Work[];
  y: number;
}

export interface UseMoreWorksOptions {
  slug: string;
  initial: InitialPage;
  /** 開いている作品の id(null = 一覧)。作品の画面を開いている間(一覧は hidden)は、続きを取らない。 */
  openId: string | null;
  host: MoreWorksHost;
}

type FetchResult = { kind: "ok"; page: WorksPage } | { kind: "stale" } | { kind: "error" };

/**
 * 1 本の求め。`c` が null なら 1 ページ目。20 秒の打ち切りは、この関数が呼ばれた(= `fetch` を出した)時から数える。
 * `registry` に入れた controller は、呼び出し側が捨てる時に `abort()` する。
 */
async function fetchWorks(
  slug: string,
  c: string | null,
  registry: Set<AbortController>,
): Promise<FetchResult> {
  const ctrl = new AbortController();
  registry.add(ctrl);
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const url =
      `/api/works/${encodeURIComponent(slug)}` + (c === null ? "" : `?c=${encodeURIComponent(c)}`);
    const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
    if (res.status === 409) return { kind: "stale" };
    if (!res.ok) return { kind: "error" };
    const page = parseWorksPage(await res.json());
    return page === null ? { kind: "error" } : { kind: "ok", page };
  } catch {
    return { kind: "error" };
  } finally {
    clearTimeout(timer);
    registry.delete(ctrl);
  }
}

function sameWorks(a: readonly Work[], b: readonly Work[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && JSON.stringify(a[i]) !== JSON.stringify(b[i])) return false;
  }
  return true;
}

/** 上限つきで順に出す(1 本返るたびに次を出す)。 */
async function runPool(
  tasks: readonly number[],
  limit: number,
  worker: (k: number) => Promise<void>,
): Promise<void> {
  let idx = 0;
  const runners = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (idx < tasks.length) {
      const k = tasks[idx++]!;
      await worker(k);
    }
  });
  await Promise.all(runners);
}

/** 再読み込みの裏の読み直しの仕事(1.8 の 3〜5)。 */
interface RefreshJob {
  placed: PageRec[];
  next: string | null;
  broken: boolean;
  /** サーバーから渡された 1 ページ目(流れ図の 0)。 */
  ssr: WorksPage;
  /** 1 ページ目の古さの記録(戻る・進むで使い回された時は古くなる)。 */
  ssrRec: PageRec;
}

/** 作品の鍵が欠けた時の仕事。 */
interface MissingJob {
  meta: StoredMeta;
  ssrRec: PageRec;
  ssrNext: string | null;
  ssrBroken: boolean;
}

export function useMoreWorks(options: UseMoreWorksOptions) {
  const { slug, initial, openId } = options;
  const optsRef = useRef(options);
  useLayoutEffect(() => {
    optsRef.current = options;
  });

  const [list, setList] = useState<ListState>(() => ({
    pages: [
      {
        c: null,
        works: initial.works,
        fetchedAt: initial.fetchedAt,
        ageMs: initial.ageMs,
        receivedAt: 0,
      },
    ],
    next: initial.next,
    broken: initial.broken,
  }));
  const listRef = useRef(list);
  const [tail, setTailState] = useState<TailStatus>(initial.broken ? "failed" : "idle");
  const [refreshing, setRefreshingState] = useState(false);
  const [startSeq, setStartSeq] = useState(0);
  const [swapSeq, setSwapSeq] = useState(0);

  const works = useMemo(() => composePages(list.pages.map((p) => p.works)), [list]);
  // 作品の画面が開いている間(開いた作品が一覧に残っている間)は取らない。
  const enabled = openId === null || !works.some((w) => w.id === openId);

  const tailEl = useRef<HTMLDivElement | null>(null);
  /** 続きの欄に付ける callback ref(呼び出し側は ref の値を描画の中で読まない)。 */
  const setTailEl = useCallback((el: HTMLDivElement | null) => {
    tailEl.current = el;
  }, []);
  const alive = useRef(true);
  const inflight = useRef(false);
  const refreshingRef = useRef(false);
  const taken = useRef<Set<string>>(new Set());
  const registry = useRef<Set<AbortController>>(new Set());
  /** 失敗の後の「もう一度読み込む」の形: retry = 同じ印をもう一度・resync = 1 ページ目から取り直し。 */
  const failKind = useRef<"retry" | "resync">(initial.broken ? "resync" : "retry");
  const failedMarkC = useRef<string | null>(null);
  const listKeyRef = useRef<string | null>(null);
  const persisted = useRef(false);
  /** 続きの無い一覧の置いた位置(`restoreOnMount` が読む。`takeAloneY` が 1 回だけ返す)。 */
  const aloneY = useRef<number | null>(null);
  /** 作品の欠けた時(`runMissing`)の、2 ページ目より後を並べ終えるまで true。その間は、比を今の一覧の id で絞らずに書く。 */
  const assembling = useRef(false);
  const pendingFocus = useRef<{ id: string } | "button" | null>(null);
  const pendingJob = useRef<{ refresh?: RefreshJob; missing?: MissingJob } | null>(null);
  const pendingSwap = useRef<{
    anchor: unknown;
    pages: number[];
    truncateFrom?: number;
  } | null>(null);

  useEffect(() => {
    alive.current = true;
    // registry の Set は作り替えない(中身だけを足し引きする)ので、effect の中で取った参照を後始末でも使える。
    const pending = registry.current;
    return () => {
      alive.current = false;
      // 外れた後は、出している求めを打ち切る(捨てる答えの分だけ関数と作家の IG の呼び出しが増えるのを止める)。
      // 開発の StrictMode の付け外し(後始末の直後に付け直す)では打ち切らない: 付け直しで alive が戻っていれば何もしない。
      setTimeout(() => {
        if (alive.current) return;
        for (const c of pending) c.abort();
        pending.clear();
      }, 0);
    };
  }, []);

  const commit = useCallback((next: ListState) => {
    listRef.current = next;
    setList(next);
  }, []);
  const setTail = useCallback((s: TailStatus) => setTailState(s), []);
  const setRefreshing = useCallback((v: boolean) => {
    refreshingRef.current = v;
    setRefreshingState(v);
  }, []);

  // ── タブに置く ──

  const metaOf = useCallback(
    (l: ListState): StoredMeta => ({
      v: 1,
      slug,
      pages: l.pages.map((p) => ({
        c: p.c,
        n: p.works.length,
        fetchedAt: p.fetchedAt,
        ageMs: p.ageMs,
        receivedAt: p.receivedAt,
      })),
      next: l.next,
      broken: l.broken,
      y: optsRef.current.host.getY(),
    }),
    [slug],
  );

  /** 変わったページ(番号)と meta を 1 回ずつ書く。まだ置いていなければ、前の一覧の鍵を消して全ページを書く。 */
  const persist = useCallback(
    (l: ListState, changed: readonly number[], truncateFrom?: number) => {
      const key = listKeyRef.current;
      if (key === null) return;
      let pages = changed;
      if (!persisted.current) {
        storage.clearOtherLists(key);
        pages = l.pages.map((_, i) => i);
        persisted.current = true;
      }
      storage.writeList(
        key,
        pages.filter((i) => i < l.pages.length).map((i) => ({ i, works: l.pages[i]!.works })),
        metaOf(l),
        truncateFrom,
      );
    },
    [metaOf],
  );

  // サーバーから新しい 1 ページ目が渡された時(`router.refresh` など)、続きをまだ足していなければ 1 ページ目を替える(今までと同じ)。
  // 足した後は、開き直すまで前のまま(開いたままのページは今も同じ)。
  const initialSeen = useRef(initial);
  useEffect(() => {
    if (initialSeen.current === initial) return;
    initialSeen.current = initial;
    const cur = listRef.current;
    if (cur.pages.length !== 1 || inflight.current || refreshingRef.current) return;
    commit({
      pages: [
        {
          c: null,
          works: initial.works,
          fetchedAt: initial.fetchedAt,
          ageMs: initial.ageMs,
          receivedAt: Date.now(),
        },
      ],
      next: initial.next,
      broken: initial.broken,
    });
  }, [initial, commit]);

  /**
   * 前に書いてから変わった比を取り(`host.takeRatios`)、今の一覧にある id で絞る。変わっていなければ null。
   * 絞るのは、消えた作品の分を置き続けないため。ただし作品の欠けた時の、2 ページ目より後を並べ終えるまでは絞らない
   * (損: 絞ると、揃う前に hidden が来た時に、まだ一覧に無い 2 ページ目より後の比が消える)。
   */
  const takeRatiosToWrite = useCallback((): Record<string, [number, number]> | null => {
    const taken = optsRef.current.host.takeRatios();
    if (taken === null) return null;
    if (assembling.current) return taken;
    const ids = new Set<string>();
    for (const p of listRef.current.pages) for (const w of p.works) ids.add(w.id);
    return Object.fromEntries(Object.entries(taken).filter(([id]) => ids.has(id)));
  }, []);

  // 一覧の位置 `y` と比を、`visibilitychange`(hidden)と `pagehide` で書く。scroll のたびには書かない。
  // 一覧を置いた時は meta と `:r`、置いていない時(続きの無い一覧)は `:r` と `:y`(位置)。
  // 見える状態に戻った時(`visibilitychange` の visible・bfcache から戻った時の `pageshow`)は `:y` を消す。
  useEffect(() => {
    const write = () => {
      const key = listKeyRef.current;
      if (key === null) return;
      const ratios = takeRatiosToWrite();
      if (persisted.current) {
        storage.writeMeta(key, metaOf(listRef.current), ratios ?? undefined);
      } else {
        if (ratios !== null) storage.writeRatios(key, ratios, { alone: true });
        storage.writeAloneY(key, optsRef.current.host.getY());
      }
    };
    const clearY = () => {
      const key = listKeyRef.current;
      if (key !== null) storage.clearY(key);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") write();
      else if (document.visibilityState === "visible") clearY();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      clearY();
      // 同じタブのほかの文書(別の作家のページなど)が、この文書の `:r` を消したかもしれない。次の書く時機に全部を書き直す。
      optsRef.current.host.markRatiosDirty();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", write);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", write);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [metaOf, takeRatiosToWrite]);

  // 一覧の unmount で、変わった比だけ `:r` に書く(Next の画面の移動では `pagehide` が来ない。about へのリンクから 60 秒を過ぎて戻る時も、
  // 同じ `restoreOnMount` を通るため)。meta は書かない。
  useEffect(
    () => () => {
      const key = listKeyRef.current;
      if (key === null) return;
      const ratios = takeRatiosToWrite();
      if (ratios !== null) storage.writeRatios(key, ratios, { alone: !persisted.current });
    },
    [takeRatiosToWrite],
  );

  // ── 普段の続き(1.7) ──

  /** 取り直し(印が使えない時・`broken` の時): `c` なしで 1 ページ目から順にたどり、持っている最後の作品の後だけを足す。 */
  const resync = useCallback(
    async (focus: boolean) => {
      if (inflight.current || refreshingRef.current) return;
      inflight.current = true;
      setTail("loading");
      const l = listRef.current;
      const have = composePages(l.pages.map((p) => p.works));
      const maxFetch = l.pages.length + 1;
      let traversed: Work[] = [];
      let cur: string | null = null;
      let last: { c: string | null; page: WorksPage } | null = null;
      let failed = false;
      const seen = new Set<string>();
      for (let i = 0; i < maxFetch; i++) {
        const res = await fetchWorks(slug, cur, registry.current);
        if (!alive.current) {
          inflight.current = false;
          return;
        }
        if (res.kind !== "ok") {
          failed = true;
          break;
        }
        traversed = traversed.concat(res.page.works);
        last = { c: cur, page: res.page };
        if (res.page.broken || res.page.next === null) break;
        if (resyncStart(have, traversed) !== null) break;
        if (seen.has(res.page.next)) {
          failed = true;
          break;
        }
        seen.add(res.page.next);
        cur = res.page.next;
      }
      inflight.current = false;
      if (failed || last === null) {
        failKind.current = "resync";
        if (focus) pendingFocus.current = "button";
        setTail("failed");
        return;
      }
      const added = mergeResync(have, traversed);
      const lastPage = last.page;
      if (lastPage.next !== null && taken.current.has(lastPage.next)) {
        failKind.current = "resync";
        if (focus) pendingFocus.current = "button";
        setTail("failed");
        return;
      }
      const now = Date.now();
      const pages =
        added.length === 0
          ? l.pages
          : [
              ...l.pages,
              {
                c: last.c,
                works: added,
                fetchedAt: lastPage.fetchedAt,
                ageMs: lastPage.ageMs,
                receivedAt: now,
              },
            ];
      const nextList: ListState = { pages, next: lastPage.next, broken: lastPage.broken };
      commit(nextList);
      persist(nextList, added.length === 0 ? [] : [pages.length - 1]);
      if (added[0] !== undefined && focus) pendingFocus.current = { id: added[0].id };
      if (lastPage.broken) {
        failKind.current = "resync";
        if (focus) pendingFocus.current = "button";
        setTail("failed");
      } else {
        setTail("idle");
      }
    },
    [slug, commit, persist, setTail],
  );

  const loadNext = useCallback(
    async (focus = false) => {
      if (inflight.current || refreshingRef.current || !alive.current) return;
      const l = listRef.current;
      const c = l.next;
      if (c === null) return;
      if (taken.current.has(c)) {
        failKind.current = "retry";
        failedMarkC.current = c;
        setTail("failed");
        return;
      }
      inflight.current = true;
      taken.current.add(c);
      setTail("loading");
      const res = await fetchWorks(slug, c, registry.current);
      inflight.current = false;
      if (!alive.current) return;
      if (res.kind === "stale") {
        taken.current.delete(c);
        await resync(focus);
        return;
      }
      if (res.kind === "error") {
        taken.current.delete(c);
        failKind.current = "retry";
        if (focus) pendingFocus.current = "button";
        setTail("failed");
        return;
      }
      const merged = appendWorksPage(
        composePages(l.pages.map((p) => p.works)),
        res.page,
        taken.current,
      );
      if (!merged.ok) {
        taken.current.delete(c);
        failKind.current = "retry";
        if (focus) pendingFocus.current = "button";
        setTail("failed");
        return;
      }
      const nextList: ListState = {
        pages: [
          ...l.pages,
          {
            c,
            works: res.page.works,
            fetchedAt: res.page.fetchedAt,
            ageMs: res.page.ageMs,
            receivedAt: Date.now(),
          },
        ],
        next: res.page.next,
        broken: res.page.broken,
      };
      commit(nextList);
      persist(nextList, [nextList.pages.length - 1]);
      if (focus && merged.added[0] !== undefined) pendingFocus.current = { id: merged.added[0].id };
      if (res.page.broken) {
        failKind.current = "resync";
        if (focus) pendingFocus.current = "button";
        setTail("failed");
      } else {
        setTail("idle");
      }
    },
    [slug, commit, persist, resync, setTail],
  );

  /** 「もう一度読み込む」。続きの欄へフォーカスを移してから取り直す(押したボタンが消えるため)。 */
  const retry = useCallback(() => {
    tailEl.current?.focus({ preventScroll: true });
    if (failKind.current === "resync" || listRef.current.next === null) void resync(true);
    else void loadNext(true);
  }, [loadNext, resync]);

  // 見張り(IntersectionObserver。無ければ scroll と resize)。取れたら(`list` が変わると)作り直す。
  useEffect(() => {
    const el = tailEl.current;
    if (!enabled || refreshing || tail !== "idle" || list.next === null || el === null) return;
    const trigger = () => {
      void loadNext();
    };
    if (typeof window.IntersectionObserver === "function") {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) trigger();
        },
        { rootMargin: TAIL_ROOT_MARGIN },
      );
      io.observe(el);
      return () => io.disconnect();
    }
    const check = () => {
      if (el.getBoundingClientRect().top < window.innerHeight * 3) trigger();
    };
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    check();
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [enabled, refreshing, tail, list, loadNext]);

  // フォーカス: 取れたら最初に足したタイルへ・失敗したらボタンへ(「もう一度読み込む」を押した時だけ)。
  useLayoutEffect(() => {
    const f = pendingFocus.current;
    if (f === null) return;
    if (f === "button") {
      if (tail !== "failed") return;
      pendingFocus.current = null;
      tailEl.current?.querySelector("button")?.focus({ preventScroll: true });
      return;
    }
    const tile = optsRef.current.host.getTile(f.id);
    if (tile !== undefined && tile.isConnected) {
      pendingFocus.current = null;
      tile.focus({ preventScroll: true });
    }
  }, [list, tail]);

  // ── 再読み込みと戻り(1.8) ──

  /** 1 回で差し替える。差し替えの前に画面の上の端のタイルを覚え、描画の後に同じ位置へ直す(`swapSeq` の layout effect)。 */
  const swapIn = useCallback(
    (nextList: ListState, changedPages: number[], truncateFrom?: number) => {
      const old = listRef.current;
      const worksChanged =
        old.pages.length !== nextList.pages.length ||
        nextList.pages.some((p, i) => !sameWorks(p.works, old.pages[i]!.works));
      const metaChanged =
        worksChanged ||
        old.next !== nextList.next ||
        old.broken !== nextList.broken ||
        nextList.pages.some((p, i) => {
          const o = old.pages[i];
          return o === undefined || o.c !== p.c || o.fetchedAt !== p.fetchedAt || o.receivedAt !== p.receivedAt;
        });
      if (!metaChanged) return;
      if (!worksChanged && old.next === nextList.next && old.broken === nextList.broken) {
        // 描画は変わらない(取得の時刻・続きの印だけ)。meta だけ書く。
        listRef.current = nextList;
        persist(nextList, []);
        return;
      }
      pendingSwap.current = {
        anchor: optsRef.current.host.capture(),
        pages: changedPages,
        truncateFrom,
      };
      commit(nextList);
      setSwapSeq((n) => n + 1);
    },
    [commit, persist],
  );

  useLayoutEffect(() => {
    const s = pendingSwap.current;
    if (s === null) return;
    pendingSwap.current = null;
    if (s.anchor !== null) optsRef.current.host.apply(s.anchor);
    persist(listRef.current, s.pages, s.truncateFrom);
  }, [swapSeq, persist]);

  /** `from` ページ以降を、`first` から順に(同時に 1 本)読み直す。置いた作品の数に届くか終わりまで。失敗したら、読めた物と、その先の置いた物。 */
  const rereadFrom = useCallback(
    async (
      job: RefreshJob,
      from: number,
      first: WorksPage,
      /** 最初のページが求めずに持っていた物(置いた古さ)の時、その受け取った時刻。無ければ今。 */
      firstReceivedAt?: number,
    ): Promise<{ pages: PageRec[]; next: string | null; broken: boolean }> => {
      const target = job.placed.slice(from).reduce((n, p) => n + p.works.length, 0);
      const recs: PageRec[] = [];
      let page = first;
      let c: string | null = from === 0 ? null : job.placed[from]!.c;
      let got = 0;
      const seen = new Set<string>();
      for (;;) {
        recs.push({
          c,
          works: page.works,
          fetchedAt: page.fetchedAt,
          ageMs: page.ageMs,
          receivedAt: recs.length === 0 ? (firstReceivedAt ?? Date.now()) : Date.now(),
        });
        got += page.works.length;
        if (page.broken) return { pages: recs, next: null, broken: true };
        if (page.next === null) return { pages: recs, next: null, broken: false };
        if (got >= target) return { pages: recs, next: page.next, broken: false };
        if (seen.has(page.next)) break;
        seen.add(page.next);
        const nextC: string = page.next;
        const res = await fetchWorks(slug, nextC, registry.current);
        if (res.kind !== "ok" || !alive.current) break;
        page = res.page;
        c = nextC;
      }
      // 失敗: 読めた物と、その先の置いた物。
      return {
        pages: [...recs, ...job.placed.slice(from + recs.length)],
        next: job.next,
        broken: job.broken,
      };
    },
    [slug],
  );

  const refreshBody = useCallback(
    async (job: RefreshJob) => {
      const n = job.placed.length;
      const answers: (WorksPage | undefined)[] = new Array<WorksPage | undefined>(n).fill(undefined);
      const answeredAt: number[] = new Array<number>(n).fill(0);
      const verdicts: (ReturnType<typeof reconcilePage> | undefined)[] = new Array<
        ReturnType<typeof reconcilePage> | undefined
      >(n).fill(undefined);
      let cutoff = Number.POSITIVE_INFINITY;
      let stale = false;
      const ctrls = new Map<number, AbortController>();
      const abortAfter = (k: number) => {
        for (const [j, ctrl] of ctrls) if (j > k) ctrl.abort();
      };
      const onAnswer = (k: number, page: WorksPage) => {
        answers[k] = page;
        answeredAt[k] = Date.now();
        if (page.broken) {
          // 続きがあるのに印を作れない答えは、照らさない(置いた物のまま)。
          answers[k] = undefined;
          return;
        }
        const v = reconcilePage(job.placed[k]!.works, page);
        verdicts[k] = v;
        if (v.kind === "mismatch") {
          cutoff = Math.min(cutoff, k);
          abortAfter(cutoff);
        }
      };

      const now0 = Date.now();
      const tasks: number[] = [];
      if (isOlderThanFresh(job.ssrRec, now0)) tasks.push(0);
      else {
        // 求めなかった 1 ページ目は、置いた古さと受け取った時刻を引き継ぐ(今の時刻に戻すと、古い物がいつまでも新しく見える)。
        onAnswer(0, { ...job.ssr, ageMs: job.ssrRec.ageMs });
        answeredAt[0] = job.ssrRec.receivedAt;
      }
      for (let k = 1; k < n; k++) {
        const rec = job.placed[k]!;
        if (rec.c !== null && isOlderThanFresh(rec, now0)) tasks.push(k);
      }

      await runPool(tasks, REFRESH_CONCURRENCY, async (k) => {
        if (!alive.current || stale || k > cutoff) return;
        const c = k === 0 ? null : job.placed[k]!.c;
        // 出す時に controller を登録する(20 秒は fetch を出した時から数える)。外れた時に打ち切れるよう registry にも入れる。
        const myRegistry = new Set<AbortController>();
        const p = fetchWorks(slug, c, myRegistry);
        const ctrl = [...myRegistry][0];
        if (ctrl !== undefined) {
          ctrls.set(k, ctrl);
          registry.current.add(ctrl);
        }
        const res = await p;
        ctrls.delete(k);
        if (ctrl !== undefined) registry.current.delete(ctrl);
        if (!alive.current || stale || k > cutoff) return;
        if (res.kind === "stale") {
          stale = true;
          for (const cc of ctrls.values()) cc.abort();
          return;
        }
        if (res.kind === "ok") onAnswer(k, res.page);
      });

      if (!alive.current) return;

      let outPages: PageRec[];
      let outNext = job.next;
      let outBroken = job.broken;

      const recFor = (k: number): PageRec => {
        const placed = job.placed[k]!;
        const a = answers[k];
        const v = verdicts[k];
        if (a === undefined || v === undefined || v.kind !== "ok") return placed;
        return {
          c: placed.c,
          works: v.works,
          fetchedAt: a.fetchedAt,
          ageMs: a.ageMs,
          receivedAt: answeredAt[k]!,
        };
      };

      // 1 ページ分ずつ、前のページの答えの `next` で `c` を書き替えながら並べる(range の中だけ)。
      const assemble = (end: number): { pages: PageRec[]; ended: boolean } => {
        const pages: PageRec[] = [];
        for (let k = 0; k < end; k++) {
          let rec = recFor(k);
          if (k > 0) {
            const prevAnswered = verdicts[k - 1]?.kind === "ok" && answers[k - 1] !== undefined;
            if (prevAnswered) {
              const nx = answers[k - 1]!.next;
              // 前のページの答えが「この後は無い」なら、その先のページは無い。
              if (nx === null) return { pages, ended: true };
              rec = { ...rec, c: nx };
            }
          }
          pages.push(rec);
        }
        return { pages, ended: false };
      };

      if (stale) {
        const first = answers[0] ?? { ...job.ssr, ageMs: job.ssrRec.ageMs };
        const r = await rereadFrom(job, 0, first, answers[0] === undefined ? job.ssrRec.receivedAt : answeredAt[0]);
        outPages = r.pages;
        outNext = r.next;
        outBroken = r.broken;
      } else if (Number.isFinite(cutoff)) {
        const k = cutoff;
        const head = assemble(k);
        if (head.ended) {
          outPages = head.pages;
          outNext = null;
          outBroken = false;
        } else {
          // 境が合わなかった答え自身を、読み直しの最初のページに使う(同じ印をもう一度求めない)。
          const r = await rereadFrom(job, k, answers[k]!, answeredAt[k]);
          outPages = [...head.pages, ...r.pages];
          outNext = r.next;
          outBroken = r.broken;
        }
      } else {
        const a = assemble(n);
        outPages = a.pages;
        const lastAnswered = verdicts[outPages.length - 1]?.kind === "ok" ? answers[outPages.length - 1] : undefined;
        if (a.ended) {
          outNext = null;
          outBroken = false;
        } else if (lastAnswered !== undefined) {
          outNext = lastAnswered.next;
          outBroken = false;
        }
      }

      if (!alive.current) return;
      const old = listRef.current;
      const changed: number[] = [];
      outPages.forEach((p, i) => {
        const o = old.pages[i];
        if (o === undefined || !sameWorks(o.works, p.works)) changed.push(i);
      });
      const truncateFrom = outPages.length < old.pages.length ? outPages.length : undefined;
      swapIn({ pages: outPages, next: outNext, broken: outBroken }, changed, truncateFrom);
      // 続きの印の取り直しの状態(失敗の表示)を整える。
      if (outBroken) {
        failKind.current = "resync";
        setTail("failed");
      }
    },
    [slug, rereadFrom, swapIn, setTail],
  );

  const runRefresh = useCallback(
    async (job: RefreshJob) => {
      setRefreshing(true);
      try {
        await refreshBody(job);
      } finally {
        if (alive.current) setRefreshing(false);
      }
    },
    [refreshBody, setRefreshing],
  );

  /** 作品の鍵が欠けた時: 1 ページ目(SSR)を出したまま、欠けたページを同時に求め、揃ったら並べる。 */
  const runMissing = useCallback(
    async (job: MissingJob) => {
      setRefreshing(true);
      let touched = false;
      const onTouch = () => {
        touched = true;
      };
      const events = ["wheel", "touchstart", "touchmove", "pointerdown", "mousedown", "keydown", "click"] as const;
      for (const e of events) window.addEventListener(e, onTouch, { capture: true, passive: true });
      const results: (WorksPage | undefined)[] = new Array<WorksPage | undefined>(job.meta.pages.length).fill(
        undefined,
      );
      const tasks: number[] = [];
      for (let k = 1; k < job.meta.pages.length; k++) if (job.meta.pages[k]!.c !== null) tasks.push(k);
      await runPool(tasks, REFRESH_CONCURRENCY, async (k) => {
        if (!alive.current) return;
        const res = await fetchWorks(slug, job.meta.pages[k]!.c, registry.current);
        if (res.kind === "ok") results[k] = res.page;
      });
      for (const e of events) window.removeEventListener(e, onTouch, { capture: true });
      if (!alive.current) return;

      const recs: PageRec[] = [job.ssrRec];
      let next = job.ssrNext;
      let broken = job.ssrBroken;
      for (let k = 1; k < job.meta.pages.length; k++) {
        const page = results[k];
        if (page === undefined) break;
        recs.push({
          c: job.meta.pages[k]!.c,
          works: page.works,
          fetchedAt: page.fetchedAt,
          ageMs: page.ageMs,
          receivedAt: Date.now(),
        });
        next = page.next;
        broken = page.broken;
      }
      const nextList: ListState = { pages: recs, next, broken };
      commit(nextList);
      // 並べ終えた(利用者が触れたかに関わらず)。これからの書く時機は、今の一覧の id で絞る。
      assembling.current = false;
      pendingSwap.current = { anchor: null, pages: recs.map((_, i) => i) };
      setSwapSeq((n) => n + 1);
      setRefreshing(false);
      if (broken) {
        failKind.current = "resync";
        setTail("failed");
      }
      if (!touched) {
        optsRef.current.host.onAssembled({
          works: composePages(recs.map((r) => r.works)),
          y: job.meta.y,
        });
      }
    },
    [slug, commit, setRefreshing, setTail],
  );

  // mount の commit の後に、裏の仕事を始める。
  useEffect(() => {
    const job = pendingJob.current;
    if (job === null) return;
    pendingJob.current = null;
    if (job.refresh !== undefined) void runRefresh(job.refresh);
    else if (job.missing !== undefined) void runMissing(job.missing);
  }, [startSeq, runRefresh, runMissing]);

  /**
   * 一覧の入れ物の mount の commit(描画の前)で 1 回だけ呼ぶ。タブに置いた物があれば、置いた作品をページの順に並べて出し
   * (`works` と `y` を返す)、裏の読み直しを始める。無ければ null(SSR の 1 ページ目のまま)。
   */
  const restoreOnMount = useCallback(
    (listKey: string): RestoreOutcome | null => {
      const mountedAt = Date.now();
      listKeyRef.current = listKey;
      const ssrRec: PageRec = {
        c: null,
        works: initial.works,
        fetchedAt: initial.fetchedAt,
        ageMs: initial.ageMs,
        receivedAt: mountedAt,
      };
      const base: ListState = { pages: [ssrRec], next: initial.next, broken: initial.broken };
      listRef.current = base;

      const stored = storage.readStoredList(listKey, slug);
      // 置いた比は、置いた一覧の有無(続きの無い一覧・作品の欠けた時を含む)に関わらず読んで渡す。meta が形の外れで消された時は、
      // `:r` も消えているので空。一覧と同じ commit で比が入るので、置いた位置へ送る時は比の入った後の高さになる。
      const ratios = storage.readRatios(listKey);
      if (Object.keys(ratios).length > 0) optsRef.current.host.seedRatios(ratios);
      // 続きの無い一覧の置いた位置(読んで消す)。使うのは置いた一覧が無い時だけ(置いた一覧がある時は meta の `y` を使う)。
      const placedY = storage.takeY(listKey);
      if (stored === null) {
        aloneY.current = placedY;
        // 初めて開いた・置いた物が無い: 1 ページ目から(今の SSR のまま)。続きがある時だけ、1 ページ目を置いておく。
        if (initial.next !== null) persist(base, [0]);
        return null;
      }
      persisted.current = true;

      if (stored.pages.some((p) => p === null)) {
        // 作品の欠けた時。2 ページ目より後を並べ終える(`runMissing`)まで、比を今の一覧の id で絞らずに書く。
        assembling.current = true;
        pendingJob.current = {
          missing: { meta: stored.meta, ssrRec, ssrNext: initial.next, ssrBroken: initial.broken },
        };
        setStartSeq((n) => n + 1);
        return null;
      }

      const meta0 = stored.meta.pages[0]!;
      const sameFetch = meta0.fetchedAt === initial.fetchedAt;
      const placed: PageRec[] = stored.meta.pages.map((m, i) => ({
        c: m.c,
        works: stored.pages[i]!,
        fetchedAt: m.fetchedAt,
        ageMs: m.ageMs,
        receivedAt: m.receivedAt,
      }));
      commit({ pages: placed, next: stored.meta.next, broken: stored.meta.broken });
      if (stored.meta.broken) {
        failKind.current = "resync";
        setTailState("failed");
      } else {
        setTailState("idle");
      }
      pendingJob.current = {
        refresh: {
          placed,
          next: stored.meta.next,
          broken: stored.meta.broken,
          ssr: {
            works: initial.works,
            next: initial.next,
            broken: initial.broken,
            fetchedAt: initial.fetchedAt,
            ageMs: initial.ageMs,
          },
          // 同じ取得の値なら置いた古さ・受け取った時刻を使い、違えば mount した時刻を受け取った時刻にする。
          ssrRec: sameFetch
            ? { ...ssrRec, ageMs: meta0.ageMs, receivedAt: meta0.receivedAt }
            : ssrRec,
        },
      };
      setStartSeq((n) => n + 1);
      return { works: composePages(placed.map((p) => p.works)), y: stored.meta.y };
    },
    [initial, slug, commit, persist],
  );

  /** 続きの無い一覧の置いた位置を、1 回だけ返す(`restoreOnMount` が null の後に呼ぶ。無ければ null)。 */
  const takeAloneY = useCallback((): number | null => {
    const y = aloneY.current;
    aloneY.current = null;
    return y;
  }, []);

  const visible = list.next !== null || list.broken || tail === "failed";

  return {
    works,
    /** 続きの欄を出すか(続きがある間・失敗の間)。 */
    tailVisible: visible,
    tail,
    tailRef: setTailEl,
    retry,
    restoreOnMount,
    takeAloneY,
    /** 次のページの印(テスト・欄の描画用)。 */
    hasMore: list.next !== null,
    pageCount: list.pages.length,
  };
}
