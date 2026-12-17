/**
 * Instagram の待ちの内訳のログ(response-speed-3・Server 専用)。本番のログで、1 ページ目の件数・時間・失敗の種類を見るための物。
 *
 * 2 種の行を、固定の語と数だけで書く(`[タグ] key=value`)。
 * - 1 回の IG の呼び出しごとに 1 行(`logIgCall`):
 *   `[ig-timing] call=<first|retry|next|avatar> limit=<10|50|none> status=<数> result=<…> works=<数> ms=<数>`
 * - 1 回の閲覧の処理ごとに 1 行(`logIgOp`):
 *   `[ig-timing] op=<media|media_page|avatar> resolve_ms=<数> total_ms=<数> memo=<fresh|reused|none> result=<…>`
 *
 * SEC-2: 引数は列挙の値と数だけ(文字列の自由な欄を持たない)。token・URL・cursor・slug・利用者の id は、型の上で入らない。
 * 数は整数に丸めて範囲を絞る(NaN・負の数・巨大な数は出さない)。
 *
 * 段: `result=ok` は `console.info`・ほかは `console.warn`(Vercel のログで段で絞れる)。
 *
 * いつ要らなくなるか: 初回表示 0.5 秒の判定を終えた時に、残すか消すかを決める(spec §11 P-2「待ちの内訳のログ」)。
 */

import "server-only";

export type IgCallKind = "first" | "retry" | "next" | "avatar";

/** `limit` の値。`null` は付けていない(`none`)。 */
export type IgLimit = 10 | 50 | null;

export type IgCallResult =
  | "ok"
  | "client_error"
  | "throttled"
  | "http_error"
  | "redirect"
  | "timeout"
  | "network"
  | "bad_body";

export type IgOpKind = "media" | "media_page" | "avatar";
export type IgOpMemo = "fresh" | "reused" | "none";
export type IgOpResult = "ok" | "revoked" | "upstream_error" | "stale" | "not_found";

/** 数を 0 以上の整数に丸める(NaN・無限大は 0)。 */
function toCount(n: number, max: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(0, Math.round(n)));
}

/**
 * 通信の例外を `timeout` か `network` に畳む。例外の `name` だけを見る(message は見ない・出さない)。
 * `AbortSignal.timeout` の失敗は `TimeoutError`。
 */
export function classifyThrown(error: unknown): "timeout" | "network" {
  if (typeof error === "object" && error !== null && (error as { name?: unknown }).name === "TimeoutError") {
    return "timeout";
  }
  return "network";
}

/** 1 回の IG の呼び出しの行を書く。 */
export function logIgCall(e: {
  call: IgCallKind;
  limit: IgLimit;
  /** IG の HTTP の status。通信の失敗・タイムアウトは 0。 */
  status: number;
  result: IgCallResult;
  /** 正規化した作品の数(失敗は 0。アバターは URL が取れたら 1)。 */
  works: number;
  /** fetch を出す前から本文を読み終えるまでの ms。 */
  ms: number;
}): void {
  const line =
    `[ig-timing] call=${e.call} limit=${e.limit === null ? "none" : e.limit}` +
    ` status=${toCount(e.status, 999)} result=${e.result} works=${toCount(e.works, 100_000)} ms=${toCount(e.ms, 3_600_000)}`;
  if (e.result === "ok") console.info(line);
  else console.warn(line);
}

/** 1 回の閲覧の処理の行を書く(`console.info`)。 */
export function logIgOp(e: {
  op: IgOpKind;
  /** slug → 行 → token の読み(DB)にかかった ms。 */
  resolveMs: number;
  /** 関数の入口から戻るまでの ms。 */
  totalMs: number;
  memo: IgOpMemo;
  result: IgOpResult;
}): void {
  console.info(
    `[ig-timing] op=${e.op} resolve_ms=${toCount(e.resolveMs, 3_600_000)} total_ms=${toCount(e.totalMs, 3_600_000)}` +
      ` memo=${e.memo} result=${e.result}`,
  );
}
