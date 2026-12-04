// 作家に知らせる「消える日」の式(本人の画面だけ)。
//
// 期限 = max(deauthorized_at, restored_backup_at) + 30 日。表示は期限の日本時間の日付(「2027年1月1日」)。
// 期限の日付が今日(日本時間)より前の時だけ、今から最初の purge の回(毎日 19:00 UTC)の日本時間の日付にする
// (過ぎた日付で「消えます」と出ると、作家が手遅れと読んでログインし直さないため)。
// 時刻が読めない時は null(知らせを出さない。誤った日を出さない)。
//
// purge は期限を過ぎた後の回でしか消さないので、実際に消える時刻は必ず期限より後で、表示の日より前に消えることは無い。
//
// DB の purge(`private.purge_deauthorized_profiles`)の条件と cron の時刻と同じ値をここに持つ。
// 変える時は `supabase/tests/owner_account_notice.test.sql` と一緒に直す(そちらが境界と時刻を固定している)。
// 日本時間の時差・時刻の読み取り・日付の字は `./jst-date` が持つ。

import { formatJstDate, JST_OFFSET_MS, parseTime } from "./jst-date";

/** 取り消してから、または復元してから、消えるまでの日数。 */
const KEEP_DAYS = 30;
/** purge の cron の実行時(UTC の時)。 */
const RUN_HOUR_UTC = 19;

const DAY_MS = 86_400_000;

/** 日本時間の日付の通し番号(日本時間の 0 時で切る)。 */
function jstDayNumber(ms: number): number {
  return Math.floor((ms + JST_OFFSET_MS) / DAY_MS);
}

/** now の次の purge の回の時刻(ms)。now が今日の回の時刻以後なら、翌日の回。 */
function nextRunAt(nowMs: number): number {
  const todayRun = Math.floor(nowMs / DAY_MS) * DAY_MS + RUN_HOUR_UTC * 3_600_000;
  return nowMs < todayRun ? todayRun : todayRun + DAY_MS;
}

/**
 * @param deauthorizedAt 許可を取り消した時刻(DB の値のまま)。
 * @param restoredBackupAt バックアップから戻した時刻。無ければ null。
 * @param now 今。
 * @returns 日本時間の日付の文字列。時刻が読めない時は null。
 */
export function purgeDisplayDate(
  deauthorizedAt: string | null | undefined,
  restoredBackupAt: string | null | undefined,
  now: Date,
): string | null {
  const deauthorized = parseTime(deauthorizedAt);
  if (deauthorized === null) return null;
  const hasRestored = restoredBackupAt !== null && restoredBackupAt !== undefined;
  const restored = hasRestored ? parseTime(restoredBackupAt) : deauthorized;
  if (restored === null) return null;
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return null;

  const dueMs = Math.max(deauthorized, restored) + KEEP_DAYS * DAY_MS;
  if (jstDayNumber(dueMs) >= jstDayNumber(nowMs)) return formatJstDate(dueMs);
  return formatJstDate(nextRunAt(nowMs));
}
