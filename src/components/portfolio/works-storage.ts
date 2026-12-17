// portfolio/works-storage.ts — 作品の一覧を、訪問者のブラウザーのタブの中(sessionStorage)に置く・読む(works-no-limit §1.8 の 2)。
//
// 目的: 再読み込み・ブラウザーの戻る進むで、見ていた作品と位置を元の位置にすぐ出す(流れ図 `q-reload/flow-4.png` の 1・2)。
//   sessionStorage は、タブごとに分かれ、再読み込みをまたいで残り、タブを閉じると消える(MDN)。origin ごとに 5 MiB まで。
// 置く物(続きのある一覧(meta・作品の鍵・`:r`)は 1 つだけ、比だけの一覧(`:r` だけ)は 1 つだけ。
//   続きのある一覧を新しく置く時は、前の `mg:works:` の鍵を全部消す(`clearOtherLists`。比だけの一覧の `:r` も)。
//   比だけの一覧を書く時は、ほかの比だけの一覧(meta の無い `:r`・`:y`。片方だけが残った物も)だけを消し、続きのある一覧には触れない):
//   - `mg:works:<mgListKey>:meta` = StoredMeta(ページごとの続きの印・作品の数・取得の時刻・受け取った時刻・最後の `next`・`broken`・一覧の位置 `y`)。
//   - `mg:works:<mgListKey>:p<k>` = ページ k の作品(Work[])。
//   - `mg:works:<mgListKey>:r` = StoredRatios(作品の id → [naturalWidth, naturalHeight] の整数。reload-column-ratio)。続きの無い一覧(10 件以下)でも置く。
//     再読み込みの後、画像の URL が変わって画面より上の画像が読まれなくても、列を前と同じにするために使う。
//   - `mg:works:<mgListKey>:y` = `{"v":1,"y":<scrollY>}`。続きの無い一覧(meta を置かない)だけが置く、再読み込みの位置(続きのある一覧は meta の `y`)。
//     ブラウザーが位置を戻すのは hydrate の前(比が入る前の並び)なので、比が入った後に、置いた位置へ送り直すために使う。
//     書くのは hidden・pagehide の時で、見える状態に戻った時と、読んだ時に消す(`takeY`・`clearY`)。
// 中に token・`paging.next`・IG の利用者 ID の欄は入らない(作品と、IG のカーソルの文字列は入る)。サーバーへ送るのは、続きを求める時の URL の印 `c` だけ。
// 書けない時: `QuotaExceededError` なら作品の鍵(`:p<k>`)を全部消して meta だけを書き直す(読む時は「作品の欠けた時」になる)。
//   meta も書けなければ `mg:works:` の鍵を全部消す。`sessionStorage` に触れない(`SecurityError`・保存を止めている時など)なら、置かずに続ける。
//   どれも外へ投げない。`:r`・`:y` の書き込みが失敗した時は、その鍵だけを消す(比は一覧より後回し。無くても今の動きに戻るだけ)。
//   meta の書き込みが容量で失敗して `mg:works:` を全部消した時は、`:r` を書かない。
// `sessionStorage` に触るのはこのファイルだけ。

import type { Work } from "@/lib/portfolio/instagram-media";
import {
  parseStoredMeta,
  parseStoredPage,
  parseStoredRatios,
  parseStoredY,
  type StoredMeta,
  type StoredRatios,
} from "@/lib/portfolio/works-page";

const PREFIX = "mg:works:";
const metaKey = (listKey: string) => `${PREFIX}${listKey}:meta`;
const pageKey = (listKey: string, i: number) => `${PREFIX}${listKey}:p${i}`;
const RATIOS_SUFFIX = ":r";
const ratiosKey = (listKey: string) => `${PREFIX}${listKey}${RATIOS_SUFFIX}`;
const Y_SUFFIX = ":y";
const yKey = (listKey: string) => `${PREFIX}${listKey}${Y_SUFFIX}`;

/** sessionStorage を返す。触れない(`SecurityError`)なら null。 */
function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function keysWithPrefix(s: Storage, prefix: string): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k !== null && k.startsWith(prefix)) keys.push(k);
    }
  } catch {
    // 触れない時は何もしない。
  }
  return keys;
}

function remove(s: Storage, keys: readonly string[]): void {
  for (const k of keys) {
    try {
      s.removeItem(k);
    } catch {
      // 外へ投げない。
    }
  }
}

/** 書く。`ok` / `quota`(容量・その他の失敗)/ `denied`(触れない)。 */
function set(s: Storage, key: string, value: string): "ok" | "quota" | "denied" {
  try {
    s.setItem(key, value);
    return "ok";
  } catch (e) {
    if (e instanceof DOMException && e.name === "SecurityError") return "denied";
    return "quota";
  }
}

/** この一覧の作品の鍵(`:p<k>`)を全部消す。 */
function removePages(s: Storage, listKey: string): void {
  const prefix = `${PREFIX}${listKey}:p`;
  remove(s, keysWithPrefix(s, prefix));
}

/** `mg:works:` の鍵を全部消す(今の一覧も、ほかの一覧も)。 */
export function clearAllWorks(): void {
  const s = store();
  if (s === null) return;
  remove(s, keysWithPrefix(s, PREFIX));
}

/** この一覧の鍵を全部消す。 */
export function clearList(listKey: string): void {
  const s = store();
  if (s === null) return;
  remove(s, keysWithPrefix(s, `${PREFIX}${listKey}:`));
}

/** この一覧以外の `mg:works:` の鍵を消す(続きのある一覧は 1 つだけ。比だけの一覧の `:r` も消す)。 */
export function clearOtherLists(listKey: string): void {
  const s = store();
  if (s === null) return;
  const own = `${PREFIX}${listKey}:`;
  remove(
    s,
    keysWithPrefix(s, PREFIX).filter((k) => !k.startsWith(own)),
  );
}

/** 読んだ結果。`pages[k]` が null = 作品の鍵が無い・形の外れ(作品の欠けた時)。 */
export interface StoredList {
  meta: StoredMeta;
  pages: (Work[] | null)[];
}

/**
 * タブに置いた物を読む。無い・形(`v`・slug・型・`n` と作品の数)が合わない meta は null(合わない物は消す)。投げない。
 * 作品の鍵だけが無い・形の外れの時は、`pages[k]` が null の `StoredList` を返す(呼び出し側が欠けたページを求める)。
 */
export function readStoredList(listKey: string, slug: string): StoredList | null {
  const s = store();
  if (s === null) return null;
  let raw: string | null;
  try {
    raw = s.getItem(metaKey(listKey));
  } catch {
    return null;
  }
  if (raw === null) return null;
  let meta: StoredMeta | null = null;
  try {
    meta = parseStoredMeta(JSON.parse(raw), slug);
  } catch {
    meta = null;
  }
  if (meta === null) {
    clearList(listKey);
    return null;
  }
  const pages: (Work[] | null)[] = meta.pages.map((m, i) => {
    let rawPage: string | null;
    try {
      rawPage = s.getItem(pageKey(listKey, i));
    } catch {
      return null;
    }
    if (rawPage === null) return null;
    try {
      const page = parseStoredPage(JSON.parse(rawPage), m.n);
      if (page === null) remove(s, [pageKey(listKey, i)]);
      return page;
    } catch {
      remove(s, [pageKey(listKey, i)]);
      return null;
    }
  });
  return { meta, pages };
}

/** meta を書く。書けなければ全部消す。戻り: `ok` = 書けた・`cleared` = 容量で全部消した・`denied` = 触れない。 */
function writeMetaOrClear(s: Storage, listKey: string, meta: StoredMeta): "ok" | "cleared" | "denied" {
  const r = set(s, metaKey(listKey), JSON.stringify(meta));
  if (r === "quota") {
    remove(s, keysWithPrefix(s, PREFIX));
    return "cleared";
  }
  return r === "denied" ? "denied" : "ok";
}

/** 比を書く。空なら何も書かない。書けなければ `:r` だけを消す(作品の鍵と meta は残す)。触れなければ何もしない。 */
function writeRatiosRaw(s: Storage, listKey: string, ratios: StoredRatios): void {
  if (Object.keys(ratios).length === 0) return;
  const r = set(s, ratiosKey(listKey), JSON.stringify({ v: 1, r: ratios }));
  if (r === "quota") remove(s, [ratiosKey(listKey)]);
}

/**
 * 比だけの一覧(meta の無い一覧の `:r`・`:y`。片方だけが残った物も)のうち、この一覧以外を消す。
 * meta のある一覧(続きのある一覧)の鍵には触れない。損(`:y` だけの一覧を探さないと): タブを閉じるまで積み上がる。
 */
function removeOtherRatioOnlyLists(s: Storage, listKey: string): void {
  const stale = keysWithPrefix(s, PREFIX).filter((k) => {
    const suffix = k.endsWith(RATIOS_SUFFIX) ? RATIOS_SUFFIX : k.endsWith(Y_SUFFIX) ? Y_SUFFIX : null;
    if (suffix === null) return false;
    const other = k.slice(PREFIX.length, k.length - suffix.length);
    if (other === listKey) return false;
    try {
      return s.getItem(metaKey(other)) === null;
    } catch {
      return false;
    }
  });
  remove(s, stale);
}

/**
 * ページの作品を書いて、meta を書く(続きを 1 本足すたび・差し替えを済ませた時)。`pages` は書くページ(番号と作品)。
 * ページの鍵が `QuotaExceededError` なら、作品の鍵を全部消して meta だけを書く。
 * `truncateFrom` を渡すと、その番号以降の作品の鍵を消す(ページが減った時)。
 */
export function writeList(
  listKey: string,
  pages: ReadonlyArray<{ i: number; works: readonly Work[] }>,
  meta: StoredMeta,
  truncateFrom?: number,
): void {
  const s = store();
  if (s === null) return;
  if (truncateFrom !== undefined) {
    remove(
      s,
      keysWithPrefix(s, `${PREFIX}${listKey}:p`).filter((k) => {
        const n = Number(k.slice(`${PREFIX}${listKey}:p`.length));
        return Number.isInteger(n) && n >= truncateFrom;
      }),
    );
  }
  for (const p of pages) {
    const r = set(s, pageKey(listKey, p.i), JSON.stringify(p.works));
    if (r === "denied") return;
    if (r === "quota") {
      removePages(s, listKey);
      break;
    }
  }
  writeMetaOrClear(s, listKey, meta);
}

/**
 * meta だけを書く(一覧の位置 `y` の更新)。`ratios` を渡すと、meta が書けた後に `:r` も書く(続きのある一覧)。
 * meta が容量で書けず `mg:works:` を全部消した時は `:r` を書かない。
 */
export function writeMeta(listKey: string, meta: StoredMeta, ratios?: StoredRatios): void {
  const s = store();
  if (s === null) return;
  const result = writeMetaOrClear(s, listKey, meta);
  if (result === "ok" && ratios !== undefined) writeRatiosRaw(s, listKey, ratios);
}

/**
 * 比だけを書く。`alone` = 一覧をタブに置いていない時(続きの無い一覧): ほかの比だけの一覧を消してから書く(meta のある一覧には触れない)。
 * 損: 消さないと、10 件以下の作家のページを開くたびに、履歴の項目ごとの `:r` が積み上がる。
 */
export function writeRatios(listKey: string, ratios: StoredRatios, opts: { alone: boolean }): void {
  const s = store();
  if (s === null) return;
  if (Object.keys(ratios).length === 0) return;
  if (opts.alone) removeOtherRatioOnlyLists(s, listKey);
  writeRatiosRaw(s, listKey, ratios);
}

/**
 * 置いた比を読む。無ければ空。形(`v`・`r`)が外れていれば `:r` を消して空を返す。`r` の中の外れた 1 件はその 1 件だけ捨てる。投げない。
 */
export function readRatios(listKey: string): StoredRatios {
  const empty: StoredRatios = {};
  const s = store();
  if (s === null) return empty;
  let raw: string | null;
  try {
    raw = s.getItem(ratiosKey(listKey));
  } catch {
    return empty;
  }
  if (raw === null) return empty;
  let parsed: StoredRatios | null = null;
  try {
    parsed = parseStoredRatios(JSON.parse(raw));
  } catch {
    parsed = null;
  }
  if (parsed === null) {
    remove(s, [ratiosKey(listKey)]);
    return empty;
  }
  return parsed;
}

/**
 * 続きの無い一覧の位置 `y` を書く(`:y`)。ほかの比だけの一覧を消してから書く。書けなければ `:y` だけを消す。触れなければ何もしない。
 * 続きのある一覧(meta を置く)は書かない(meta の `y` がある)。
 */
export function writeAloneY(listKey: string, y: number): void {
  const s = store();
  if (s === null) return;
  if (!Number.isFinite(y) || y < 0) return;
  removeOtherRatioOnlyLists(s, listKey);
  const r = set(s, yKey(listKey), JSON.stringify({ v: 1, y }));
  if (r === "quota") remove(s, [yKey(listKey)]);
}

/** `:y` を読んで消す。無い・形の外れは null(形の外れも消す)。投げない。 */
export function takeY(listKey: string): number | null {
  const s = store();
  if (s === null) return null;
  let raw: string | null;
  try {
    raw = s.getItem(yKey(listKey));
  } catch {
    return null;
  }
  if (raw === null) return null;
  remove(s, [yKey(listKey)]);
  try {
    return parseStoredY(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** `:y` を消す(見える状態に戻った時・bfcache から戻った時)。無ければ何もしない。 */
export function clearY(listKey: string): void {
  const s = store();
  if (s === null) return;
  remove(s, [yKey(listKey)]);
}
