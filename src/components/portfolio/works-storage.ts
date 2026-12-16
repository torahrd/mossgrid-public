// portfolio/works-storage.ts — 作品の一覧を、訪問者のブラウザーのタブの中(sessionStorage)に置く・読む(works-no-limit §1.8 の 2)。
//
// 目的: 再読み込み・ブラウザーの戻る進むで、見ていた作品と位置を元の位置にすぐ出す(流れ図 `q-reload/flow-4.png` の 1・2)。
//   sessionStorage は、タブごとに分かれ、再読み込みをまたいで残り、タブを閉じると消える(MDN)。origin ごとに 5 MiB まで。
// 置く物(1 つの一覧だけ。別の `mgListKey` を書く時に、前の `mg:works:` の鍵を消す):
//   - `mg:works:<mgListKey>:meta` = StoredMeta(ページごとの続きの印・作品の数・取得の時刻・受け取った時刻・最後の `next`・`broken`・一覧の位置 `y`)。
//   - `mg:works:<mgListKey>:p<k>` = ページ k の作品(Work[])。
// 中に token・`paging.next`・IG の利用者 ID の欄は入らない(作品と、IG のカーソルの文字列は入る)。サーバーへ送るのは、続きを求める時の URL の印 `c` だけ。
// 書けない時: `QuotaExceededError` なら作品の鍵(`:p<k>`)を全部消して meta だけを書き直す(読む時は「作品の欠けた時」になる)。
//   meta も書けなければ `mg:works:` の鍵を全部消す。`sessionStorage` に触れない(`SecurityError`・保存を止めている時など)なら、置かずに続ける。
//   どれも外へ投げない。
// `sessionStorage` に触るのはこのファイルだけ。

import type { Work } from "@/lib/portfolio/instagram-media";
import { parseStoredMeta, parseStoredPage, type StoredMeta } from "@/lib/portfolio/works-page";

const PREFIX = "mg:works:";
const metaKey = (listKey: string) => `${PREFIX}${listKey}:meta`;
const pageKey = (listKey: string, i: number) => `${PREFIX}${listKey}:p${i}`;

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

/** この一覧以外の `mg:works:` の鍵を消す(タブに置く一覧は 1 つだけ)。 */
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

/** meta を書く。書けなければ全部消す。 */
function writeMetaOrClear(s: Storage, listKey: string, meta: StoredMeta): void {
  const r = set(s, metaKey(listKey), JSON.stringify(meta));
  if (r === "quota") remove(s, keysWithPrefix(s, PREFIX));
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

/** meta だけを書く(一覧の位置 `y` の更新)。 */
export function writeMeta(listKey: string, meta: StoredMeta): void {
  const s = store();
  if (s === null) return;
  writeMetaOrClear(s, listKey, meta);
}
