// 日本時間の日付・日時の整形(本人の画面だけが使う)。
//
// DB の時刻(PostgREST の文字列)を読み、日本時間(UTC+9。夏時間なし)の「2027年1月1日」「2026年12月1日 3:00」に整える。
// 月・日・時に 0 を付けない。分は 2 桁。時刻が読めない時は null を返す側(`parseTime`)で弾く。

/** 日本時間の時差(ms)。 */
export const JST_OFFSET_MS = 9 * 3_600_000;

/** DB の時刻の文字列を ms にする。空・読めない・文字列でない時は null。 */
export function parseTime(value: string | null | undefined): number | null {
  if (typeof value !== "string" || value === "") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** 日本時間の「2027年1月1日」。月と日に 0 を付けない。 */
export function formatJstDate(ms: number): string {
  const d = new Date(ms + JST_OFFSET_MS);
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

/** 日本時間の「2026年12月1日 3:00」。月・日・時に 0 を付けず、分は 2 桁。 */
export function formatJstDateTime(ms: number): string {
  const d = new Date(ms + JST_OFFSET_MS);
  const minute = String(d.getUTCMinutes()).padStart(2, "0");
  return `${formatJstDate(ms)} ${d.getUTCHours()}:${minute}`;
}
