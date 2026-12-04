/**
 * 作家ページの Instagram 取得結果を、サーバのメモリに短く持つ(同じ作家への取得の使い回し)。
 *
 * 目的: 公開ページは表示のたびに Graph API を呼ぶ。外の者が同じページを開き続けると、作家 1 人分の
 * API の枠(24 時間で 4800 × その作家の表示回数)を使い切らせ、本物の訪問者のページが「更新中」になる。
 * 作家ごとに最長 60 秒に 1 回の取得へ抑える。
 *
 * 保存の約束(変えないこと):
 * - 持つのは、この関数が動くプロセスのメモリの中だけ。DB・ファイル・Next.js の Data Cache・外の保持には書かない。
 *   インスタンスが消えれば消える。
 * - 鍵は `kind` と `profileId`(`private.profiles.id`)だけ。slug は変えられるので鍵にしない。
 * - 値は取得の関数の戻り値(作品の一覧・失敗の種類・アバターの URL)。token・次のページの URL・IG の利用者 ID は入らない。
 *   token は `fill` が閉じ込め、この関数は受け取らない。
 * - 取得を始めた時刻から、成功は 60 秒未満・失敗は 10 秒未満のときだけ返す。
 *
 * 残る物: インスタンスの数だけ取得が増える。token を持つ作家が 200 人を超えると、古い物から追い出される。
 */

import "server-only";

export const IG_MEMO = { okTtlMs: 60_000, failTtlMs: 10_000, maxEntries: 200 } as const;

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
}

const store = new Map<string, Entry>();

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
}): Promise<T> {
  const clock = args.now ?? Date.now;
  const key = `${args.kind}:${args.profileId}`;
  const startedAt = clock();

  const existing = store.get(key);
  if (existing !== undefined) {
    if (!existing.settled) return existing.promise as Promise<T>;
    if (!isExpired(existing, startedAt)) return Promise.resolve(existing.value as T);
    store.delete(key);
  }

  const entry: Entry = {
    startedAt,
    promise: Promise.resolve(),
    settled: false,
    ok: false,
    value: undefined,
  };
  const promise = args.fill().then(
    (value) => {
      // 取り直しや追い出しで入れ替わっていなければ、値を持つ。
      if (store.get(key) === entry) {
        entry.settled = true;
        entry.ok = args.isOk(value);
        entry.value = value;
      }
      return value;
    },
    (error: unknown) => {
      // 投げた値は持たず、鍵を消して投げ直す。
      if (store.get(key) === entry) store.delete(key);
      throw error;
    },
  );
  entry.promise = promise;
  store.set(key, entry);
  prune(startedAt);
  return promise;
}

/** テスト用: 持っている物を全部消す。 */
export function resetIgMemoForTest(): void {
  store.clear();
}
