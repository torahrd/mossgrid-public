/**
 * 作家ページの Instagram 取得結果を、サーバのメモリに短く持つ(同じ作家への取得の使い回し)。
 *
 * 目的: 公開ページは表示のたびに Graph API を呼ぶ。外の者が同じページを開き続けると、作家 1 人分の
 * API の枠(24 時間で 4800 × その作家の表示回数)を使い切らせ、本物の訪問者のページが「更新中」になる。
 * 作家ごとに最長 60 秒に 1 回の取得へ抑える(1 ページ目 = `memoizeIgResult`)。
 *
 * 続きのページ(`memoizeIgPage`・works-no-limit §1.4): 鍵は `(profiles.id, l, カーソル)` で、IG に渡す値と同じ。
 * 同じ 1 ページ目から同じカーソルの列を辿る訪問者は、下へ送る人の数で IG を呼ばせない。作家ごとの回数の枠は置かない
 * ので、外の者が別のカーソルを送れば、そのたびに 1 回呼ぶ(spec §11 P-5)。
 * 入れ物は 1 ページ目とは別で、全部の作家で `IG_PAGE_MEMO.maxEntries`(1,000 ページ)と、値の大きさの合計
 * `IG_PAGE_MEMO.maxChars`(作品の JSON の字数で 100,000,000 字。UTF-16 で約 200 MB)のどちらかまで。作家は 1 作品の
 * 説明文・子の枚数を大きくできる(IG の上限で 1 ページ約 1〜1.5 MB)ので、件数だけではメモリの上限にならない。
 * 溢れたら、期限切れ → 失敗の値 → 古い成功の値の順に消す(損: 関数のメモリを超えると、その台の全部の要求が落ちる)。
 *
 * 保存の約束(変えないこと):
 * - 持つのは、この関数が動くプロセスのメモリの中だけ。DB・ファイル・Next.js の Data Cache・外の保持には書かない。
 *   インスタンスが消えれば消える。
 * - 鍵は `kind` と `profileId`(`private.profiles.id`)だけ。slug は変えられるので鍵にしない。
 * - 値は取得の関数の戻り値(作品の一覧・失敗の種類・アバターの URL)。token・`paging.next`(次のページの URL)・IG の利用者 ID の欄は入らない。
 *   token は `fill` が閉じ込め、この関数は受け取らない。
 * - 続きのページの鍵と値には、IG のカーソルの文字列が入る(中身は Meta の文書に無く、確かめていない)。ASID を受ける口
 *   (deauthorize・data-deletion)は signed_request の照らしが要る(spec §6 H1・H5)ので、中身に入っていても使えない。
 * - 取得を始めた時刻から、成功は 60 秒未満・失敗は 10 秒未満のときだけ返す。返す時は、値と一緒に、その取得を始めた時刻
 *   `fetchedAt` を返す(使い回しの値ならその値を取った時。60 秒の数え方は変えない。再読み込みの差し替えの判定に使う。works-no-limit §1.8 の 1)。
 *
 * 残る物: インスタンスの数だけ取得が増える。token を持つ作家が 200 人を超えると、古い物から追い出される。
 */

import "server-only";

export const IG_MEMO = { okTtlMs: 60_000, failTtlMs: 10_000, maxEntries: 200 } as const;

/**
 * 続きのページの入れ物(全部の作家で 1,000 ページ、かつ値の大きさの合計 `maxChars` まで。TTL は 1 ページ目と同じ)。
 * `maxChars` = 作品の JSON の字数の合計の上限(UTF-16 で約 200 MB。関数のメモリ 512 MB の内に、物の分の余りを残す。works-no-limit 計画 1.4 の 3)。
 */
export const IG_PAGE_MEMO = {
  okTtlMs: 60_000,
  failTtlMs: 10_000,
  maxEntries: 1_000,
  maxChars: 100_000_000,
} as const;

interface Entry {
  /** 取得を始めた時刻(ms)。期限はここから数える。 */
  startedAt: number;
  /** 取得中は未解決の Promise。解決した後は値で置き換える。 */
  promise: Promise<unknown>;
  /** 取得が終わっていれば真(終わるまでは期限を数えない)。 */
  settled: boolean;
  /** 終わった値が成功か。 */
  ok: boolean;
  /** 終わった値(`settled` が真のとき)。 */
  value: unknown;
  /** 値の大きさ(作品の JSON の字数)。取得中と失敗は 0。 */
  size: number;
}

const store = new Map<string, Entry>();
/** 続きのページの入れ物(1 ページ目の `store` とは別)。 */
const pageStore = new Map<string, Entry>();

function isExpired(entry: Entry, now: number): boolean {
  if (!entry.settled) return false;
  const ttl = entry.ok ? IG_MEMO.okTtlMs : IG_MEMO.failTtlMs;
  return now - entry.startedAt >= ttl;
}

/** 期限の過ぎた物を消し、それでも上限を超えるなら古い物(取得を始めた順)から消す。 */
function prune(now: number): void {
  for (const [key, entry] of store) {
    if (isExpired(entry, now)) store.delete(key);
  }
  if (store.size <= IG_MEMO.maxEntries) return;
  const byAge = [...store.entries()].sort((a, b) => a[1].startedAt - b[1].startedAt);
  for (const [key] of byAge) {
    if (store.size <= IG_MEMO.maxEntries) break;
    store.delete(key);
  }
}

/**
 * 続きの入れ物の掃除: 期限切れ → 失敗の値 → 古い成功の値(取得を始めた順)の順に、上限まで消す。
 * 取得中の物は成功の値と同じ扱い(失敗が先に消える)。
 */
function prunePages(now: number): void {
  for (const [key, entry] of pageStore) {
    if (isExpired(entry, now)) pageStore.delete(key);
  }
  const total = () => {
    let s = 0;
    for (const e of pageStore.values()) s += e.size;
    return s;
  };
  if (pageStore.size <= IG_PAGE_MEMO.maxEntries && total() <= IG_PAGE_MEMO.maxChars) return;
  const rank = (e: Entry) => (e.settled && !e.ok ? 0 : 1);
  const order = [...pageStore.entries()].sort(
    (a, b) => rank(a[1]) - rank(b[1]) || a[1].startedAt - b[1].startedAt,
  );
  let sum = total();
  for (const [key, e] of order) {
    if (pageStore.size <= IG_PAGE_MEMO.maxEntries && sum <= IG_PAGE_MEMO.maxChars) break;
    pageStore.delete(key);
    sum -= e.size;
  }
}

/** 使い回しの戻り。`fetchedAt` = Instagram から取り始めた時刻(サーバの時計の ms。使い回しの値ならその値を取った時)。 */
export interface Memoized<T> {
  value: T;
  fetchedAt: number;
}

/**
 * 入れ物 `map` に鍵で持つ共通の動き: 期限内なら持っている値(`fetchedAt` は取り始めた時刻のまま)・取得中なら同じ取得・
 * 無ければ `fill` で取って持つ。投げた値は持たず、鍵を消して投げ直す。`prune` は入れた後に呼ぶ。
 */
function memoize<T>(
  map: Map<string, Entry>,
  key: string,
  startedAt: number,
  isOk: (value: T) => boolean,
  sizeOf: (value: T) => number,
  fill: () => Promise<T>,
  prune: (now: number) => void,
): Promise<Memoized<T>> {
  const existing = map.get(key);
  if (existing !== undefined) {
    if (!existing.settled) return existing.promise as Promise<Memoized<T>>;
    if (!isExpired(existing, startedAt)) {
      return Promise.resolve({ value: existing.value as T, fetchedAt: existing.startedAt });
    }
    map.delete(key);
  }

  const entry: Entry = {
    startedAt,
    promise: Promise.resolve(),
    settled: false,
    ok: false,
    value: undefined,
    size: 0,
  };
  const promise = fill().then(
    (value): Memoized<T> => {
      // 取り直しや追い出しで入れ替わっていなければ、値を持つ。
      if (map.get(key) === entry) {
        entry.settled = true;
        entry.ok = isOk(value);
        entry.value = value;
        entry.size = entry.ok ? sizeOf(value) : 0;
        prune(startedAt);
      }
      return { value, fetchedAt: startedAt };
    },
    (error: unknown) => {
      // 投げた値は持たず、鍵を消して投げ直す。
      if (map.get(key) === entry) map.delete(key);
      throw error;
    },
  );
  entry.promise = promise;
  map.set(key, entry);
  prune(startedAt);
  return promise;
}

export function memoizeIgResult<T>(args: {
  kind: "media" | "avatar";
  /** `private.profiles.id`(uuid)。 */
  profileId: string;
  /** 値が成功か(成功は 60 秒・失敗は 10 秒持つ)。 */
  isOk: (value: T) => boolean;
  /** 取得。token は呼び出し側が閉じ込める。この関数は token を受け取らない。 */
  fill: () => Promise<T>;
  /** テスト用の時計(ms)。 */
  now?: () => number;
}): Promise<Memoized<T>> {
  const clock = args.now ?? Date.now;
  return memoize(store, `${args.kind}:${args.profileId}`, clock(), args.isOk, () => 0, args.fill, prune);
}

/**
 * 続きのページの使い回し。鍵は `(profileId, l, カーソル)`(`l` = 1 ページ目で `limit` を付けたか。IG に渡す値と同じ)。
 * 成功 60 秒・失敗 10 秒・同時の取得は 1 回にまとめる。`fill` は引数なし(token は呼び出し側が閉じ込める)。
 * 回数の枠は置かない(別のカーソルは別の鍵なので、どれも拒まない)。
 */
export function memoizeIgPage<T>(args: {
  /** `private.profiles.id`(uuid)。 */
  profileId: string;
  /** 1 ページ目で `limit` を付けて通ったか。 */
  limited: boolean;
  /** IG のカーソルの文字列(呼び出し側が形を照らした物)。 */
  cursor: string;
  isOk: (value: T) => boolean;
  /** 成功の値の大きさ(作品の JSON の字数)。入れ物の大きさの上限(`IG_PAGE_MEMO.maxChars`)に数える。 */
  sizeOf: (value: T) => number;
  fill: () => Promise<T>;
  now?: () => number;
}): Promise<Memoized<T>> {
  const clock = args.now ?? Date.now;
  const key = `${args.profileId}:${args.limited ? "1" : "0"}:${args.cursor}`;
  return memoize(pageStore, key, clock(), args.isOk, args.sizeOf, args.fill, prunePages);
}

/** テスト用: 持っている物を全部消す。 */
export function resetIgMemoForTest(): void {
  store.clear();
  pageStore.clear();
}
