/**
 * 監視の判定。DB・時刻・外への発信に触れない純粋関数だけ。
 *
 * - `parseSnapshot`: `private.ops_health_snapshot()` の返り値を型に落とす(型の外の値は null)。
 * - `judgeHealth`: 状態の口(`/api/ops/health-check`)。`cron`・`login`・`mail`・`turnstile` を ok / ng にする。
 * - `judgeCapacity`: 長く続く物の口(`/api/ops/capacity-check`)。`token`・`resend`・`db` を ok / ng にする。
 *
 * 知らせは Google Cloud の Uptime check が口を叩いて行う(通知の重複抑制は Cloud Monitoring の仕事)。
 * 閾値は案 A(第三者が起こせるエラーは条件に入れない)。値を変えるときは、`OPS_THRESHOLDS` と、その値を引くテストの境目の期待値だけを変える。
 *
 * 件数は UTC の 1 日ごと。当日と前日を別々に判定し、どちらかが条件に当たれば ng にする
 * (当日は起きてから短い時間で知らせるため・前日は日付の変わる直前の失敗を落とさないため)。
 *
 * 判定に使わない件数: `oauth_fail_exchange`(code の交換の 4xx。外から誰でも増やせる)・
 * `oauth_fail_return`(ログインの戻りが `?error=` で、断りでない物。`/auth/callback?error=…` を開くだけで誰でも増やせる)・
 * `contact_fail_config`(宛先の無い公開。作家の登録をした者が起こせる見込み)は、数えるだけで ng にしない
 * (外から増やせる件数を条件に入れると、知らせを出しっぱなしにされる。週 1 回の目視で見る)。
 *
 * SEC-2: 返す物は項目ごとの ok / ng だけ。snapshot の自由な文字列は、期待の 8 本の名前に一致する物しか使わない。
 */

/** 件数を数える 11 種類(migration の CHECK 制約と一致させる)。 */
export const OPS_EVENT_KINDS = [
  "oauth_ok",
  "oauth_fail_exchange",
  "oauth_fail_return",
  "oauth_fail_server",
  "callback_exception",
  "contact_ok",
  "contact_fail_send",
  "contact_fail_config",
  "contact_turnstile_unavailable",
  "otp_send_ok",
  "otp_send_fail",
] as const;
export type OpsEventKind = (typeof OPS_EVENT_KINDS)[number];

/** 期待する pg_cron の 8 本(`supabase/migrations/*.sql` の `cron.schedule` の名前と一致。テスト H-3・OH-6)。 */
export const EXPECTED_CRON_JOBS = [
  "cleanup_expired_reserved_slugs",
  "cleanup_expired_pending_actions",
  "refresh_instagram_tokens",
  "collect_instagram_token_refreshes",
  "collect_instagram_token_refreshes_retry",
  "purge_deauthorized_profiles",
  "cleanup_expired_deletion_requests",
  "cleanup_expired_contact_held_messages",
] as const;

/**
 * 閾値(案 A。値はここ 1 か所)。
 * 窓の「26 時間」は migration の `interval '26 hours'` と対(DB 側にある。ここでは値を持たない)。
 */
export const OPS_THRESHOLDS = {
  /** `cron`: 直近 26 時間の失敗がこの回数以上で ng。 */
  cronFailedNg: 1,
  /** `login`: callback の内部エラー(`callback_exception`)がこの回数以上で ng。 */
  callbackExceptionNg: 1,
  /** `login`: サーバ側の原因の失敗(`oauth_fail_server`)がこの回数以上かつ割合がこの % 以上で ng。 */
  oauthServerFailCount: 3,
  oauthServerFailRatePct: 20,
  /** `login`: サーバ側の原因の失敗がこの回数以上で、成功が 0 回なら ng。 */
  oauthServerFailNoSuccessCount: 2,
  /** `mail`: 送信の失敗がこの回数以上かつ割合がこの % 以上で ng。 */
  mailSendFailCount: 3,
  mailSendFailRatePct: 20,
  /** `mail`: 送信の失敗がこの回数以上で、成功が 0 回なら ng。 */
  mailSendFailNoSuccessCount: 2,
  /** `turnstile`: Turnstile に届かない(`contact_turnstile_unavailable`)がこの回数以上で ng。 */
  turnstileUnavailableNg: 3,
  /** `token`: 期限まで、この日数を切った token が 1 つ以上で ng(期限の切れた token は数えない)。 */
  tokenNearExpiryDays: 7,
  /** `resend`: 1 日の送信がこの通数以上で ng(無料枠 100 通/日)。 */
  resendDailyNg: 80,
  /** `resend`: 直近 30 日の送信がこの通数以上で ng(無料枠 3,000 通/月)。 */
  resendMonthlyNg: 2400,
  /** `db`: DB の大きさがこのバイト数以上で ng(Free の枠 500 MB)。 */
  dbSizeBytesNg: 400 * 1024 * 1024,
  /** `held`(W19): 直近 60 分に預かった問い合わせがこの件数以上で ng(預かりが出たら直ちに知らせる)。 */
  heldRecentNg: 1,
  /** `held`: 預かりの中身(氏名・メール・件名・本文)の大きさがこのバイト数以上で ng(仮 100 MB。知らせが開いたままになる)。 */
  heldBytesNg: 100 * 1024 * 1024,
  /** `held`: 作家へ送れる預かりのうち、いちばん古い物がこの秒数以上で ng(26 時間。配送が止まっている・量が多くて送り切れていない)。 */
  heldOldestNgSeconds: 26 * 3600,
} as const;

export type OpsThresholds = typeof OPS_THRESHOLDS;

export type CheckValue = "ok" | "ng";

/** 状態の口の応答の項目。 */
export const HEALTH_ITEMS = ["cron", "login", "mail", "turnstile"] as const;
/** 長く続く物の口の応答の項目。 */
export const CAPACITY_ITEMS = ["token", "resend", "db"] as const;
/** 預かりの口(`/api/ops/hold-check`)の応答の項目。 */
export const HOLD_ITEMS = ["held"] as const;
export type HoldResult = Record<(typeof HOLD_ITEMS)[number], CheckValue>;
export type HealthResult = Record<(typeof HEALTH_ITEMS)[number], CheckValue>;
export type CapacityResult = Record<(typeof CAPACITY_ITEMS)[number], CheckValue>;

export interface CronJobSnapshot {
  name: string;
  active: boolean;
  runs26h: number;
  failed26h: number;
}

export type EventCounts = Readonly<Record<OpsEventKind, number>>;

export interface HealthSnapshot {
  cronJobs: CronJobSnapshot[];
  tokens: { minExpiresInS: number | null; total: number };
  eventsToday: EventCounts;
  eventsYesterday: EventCounts;
  sends30d: number;
  dbSizeBytes: number;
}

/** `private.contact_hold_snapshot()` の返り値(W19)。件数・バイト数・秒数だけ(内容は入らない)。 */
export interface HoldSnapshot {
  held60m: number;
  heldTotal: number;
  heldBytes: number;
  /** 作家へ送れる預かりのうち最古の経過秒。送れる行が無ければ null。 */
  oldestAgeS: number | null;
}

/** 監視の窓口が DB の rpc を待つ上限(ミリ秒)。DB が返事をしない障害でも、Vercel の上限まで待たずに「読めない」を返す。 */
export const OPS_RPC_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------------------
// snapshot の型検査
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

function parseEvents(raw: unknown): EventCounts | null {
  if (!isRecord(raw)) return null;
  const events = {} as Record<OpsEventKind, number>;
  for (const kind of OPS_EVENT_KINDS) {
    const v = raw[kind];
    if (v === undefined) {
      events[kind] = 0;
      continue;
    }
    const n = num(v);
    if (n === null) return null;
    events[kind] = n;
  }
  return events;
}

/**
 * `ops_health_snapshot()` の返り値を型に落とす。形が違えば null(呼び出し側は「DB の状態を読めない」に倒す)。
 */
export function parseSnapshot(raw: unknown): HealthSnapshot | null {
  if (!isRecord(raw)) return null;
  const jobsRaw = raw.cron_jobs;
  const tokensRaw = raw.tokens;
  if (!Array.isArray(jobsRaw) || !isRecord(tokensRaw)) return null;

  const cronJobs: CronJobSnapshot[] = [];
  for (const j of jobsRaw) {
    if (!isRecord(j)) return null;
    const runs = num(j.runs_26h);
    const failed = num(j.failed_26h);
    if (typeof j.name !== "string" || typeof j.active !== "boolean" || runs === null || failed === null) {
      return null;
    }
    cronJobs.push({ name: j.name, active: j.active, runs26h: runs, failed26h: failed });
  }

  const minRaw = tokensRaw.min_expires_in_s;
  const minExpiresInS = minRaw === null ? null : num(minRaw);
  const total = num(tokensRaw.total);
  if (minRaw === undefined || (minRaw !== null && minExpiresInS === null) || total === null) return null;

  const eventsToday = parseEvents(raw.events_today);
  const eventsYesterday = parseEvents(raw.events_yesterday);
  if (eventsToday === null || eventsYesterday === null) return null;

  const sends30d = num(raw.sends_30d);
  const dbSizeBytes = num(raw.db_size_bytes);
  if (sends30d === null || dbSizeBytes === null) return null;

  return { cronJobs, tokens: { minExpiresInS, total }, eventsToday, eventsYesterday, sends30d, dbSizeBytes };
}

/** `contact_hold_snapshot()` の返り値を型に落とす。形が違えば null(呼び出し側は「DB の状態を読めない」に倒す)。 */
export function parseHoldSnapshot(raw: unknown): HoldSnapshot | null {
  if (!isRecord(raw)) return null;
  const held60m = num(raw.held_60m);
  const heldTotal = num(raw.held_total);
  const heldBytes = num(raw.held_bytes);
  const oldestRaw = raw.oldest_age_s;
  const oldestAgeS = oldestRaw === null ? null : num(oldestRaw);
  if (held60m === null || heldTotal === null || heldBytes === null) return null;
  if (oldestRaw === undefined || (oldestRaw !== null && oldestAgeS === null)) return null;
  return { held60m, heldTotal, heldBytes, oldestAgeS };
}

// ---------------------------------------------------------------------------
// 判定
// ---------------------------------------------------------------------------

const value = (ng: boolean): CheckValue => (ng ? "ng" : "ok");

/** 失敗 ≥ 件数 かつ 失敗の割合 ≥ pct(整数で比べる)。 */
function failRateAtLeast(fail: number, ok: number, minCount: number, pct: number): boolean {
  return fail >= minCount && fail * 100 >= pct * (fail + ok);
}

/** 失敗の割合の条件、または「失敗 N 回以上で成功 0 回」の条件に当たるか。 */
function failing(fail: number, ok: number, minCount: number, pct: number, noSuccessCount: number): boolean {
  return failRateAtLeast(fail, ok, minCount, pct) || (fail >= noSuccessCount && ok === 0);
}

function cronNg(snapshot: HealthSnapshot, t: OpsThresholds): boolean {
  return EXPECTED_CRON_JOBS.some((job) => {
    const entry = snapshot.cronJobs.find((j) => j.name === job);
    if (entry === undefined) return true; // 登録なし
    if (!entry.active) return true; // 停止
    if (entry.runs26h === 0) return true; // 起動 0 回
    return entry.failed26h >= t.cronFailedNg;
  });
}

function loginNg(ev: EventCounts, t: OpsThresholds): boolean {
  return (
    ev.callback_exception >= t.callbackExceptionNg ||
    failing(ev.oauth_fail_server, ev.oauth_ok, t.oauthServerFailCount, t.oauthServerFailRatePct, t.oauthServerFailNoSuccessCount)
  );
}

function mailNg(ev: EventCounts, t: OpsThresholds): boolean {
  return failing(
    ev.contact_fail_send + ev.otp_send_fail,
    ev.contact_ok + ev.otp_send_ok,
    t.mailSendFailCount,
    t.mailSendFailRatePct,
    t.mailSendFailNoSuccessCount,
  );
}

/**
 * 状態の口の判定。同じ入力なら同じ出力。
 * `login`・`mail`・`turnstile` は当日と前日を別々に見て、どちらかが当たれば ng。
 */
export function judgeHealth(snapshot: HealthSnapshot, t: OpsThresholds = OPS_THRESHOLDS): HealthResult {
  const days = [snapshot.eventsToday, snapshot.eventsYesterday];
  return {
    cron: value(cronNg(snapshot, t)),
    login: value(days.some((ev) => loginNg(ev, t))),
    mail: value(days.some((ev) => mailNg(ev, t))),
    turnstile: value(days.some((ev) => ev.contact_turnstile_unavailable >= t.turnstileUnavailableNg)),
  };
}

/** 長く続く物の口の判定。 */
export function judgeCapacity(snapshot: HealthSnapshot, t: OpsThresholds = OPS_THRESHOLDS): CapacityResult {
  const days = [snapshot.eventsToday, snapshot.eventsYesterday];
  const min = snapshot.tokens.minExpiresInS;
  return {
    token: value(min !== null && min < t.tokenNearExpiryDays * 86_400),
    resend: value(
      days.some((ev) => ev.contact_ok + ev.otp_send_ok >= t.resendDailyNg) || snapshot.sends30d >= t.resendMonthlyNg,
    ),
    db: value(snapshot.dbSizeBytes >= t.dbSizeBytesNg),
  };
}

/**
 * 預かりの口の判定(W19)。次のどれかで ng:
 * - 直近 60 分に預かった行が 1 件以上(預かりが出たら直ちに知らせる)。
 * - 預かりの中身の大きさが `heldBytesNg` 以上(量が大きい間は知らせが開いたままになる)。
 * - 作家へ送れる預かりのうち、いちばん古い物が 26 時間以上(配送が止まっている・量が多くて送り切れていない)。
 * 外から増やせる件数を条件に入れるので、状態の口とは別の口にしている(仕様 §21.3)。
 */
export function judgeHold(snapshot: HoldSnapshot, t: OpsThresholds = OPS_THRESHOLDS): HoldResult {
  return {
    held: value(
      snapshot.held60m >= t.heldRecentNg ||
        snapshot.heldBytes >= t.heldBytesNg ||
        (snapshot.oldestAgeS !== null && snapshot.oldestAgeS >= t.heldOldestNgSeconds),
    ),
  };
}
