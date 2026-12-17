/**
 * 作品の一覧の「続き」(2 ページ目以降)の、サーバとブラウザが共有する純粋関数(works-no-limit §1.3・§1.7・§1.8)。
 *
 * - 続きの印 `<l>.<カーソル>`(`formatNext`・`parseNext`)。`l` は 1 ページ目で `limit` を付けたか(`1` / `0`)。
 *   カーソルは IG が決める文字列(1〜512 字・0x21〜0x7E)。0x2E(`.`)を含みうるので、最初の `.` だけで分ける。
 * - Route Handler の応答の型とブラウザの照らし(`parseWorksPage`)。
 * - 後ろに足す(`appendWorksPage`)・取り直しの合わせ(`mergeResync`)。
 * - 再読み込みと戻り(§1.8): 古さ(`ageNow`)・ページごとの差し替え(`reconcilePage`)・並べ直し(`composePages`)・
 *   タブに置く物の形の照らし(`parseStoredMeta`・`parseStoredPage`)。
 *
 * 暗号・署名・期限は置かない(spec §11 P-2)。token と `paging.next` はここに来ない(SEC-2)。
 */

import { CURSOR_MAX_LENGTH, isValidCursor, type MediaType, type Slide, type Work } from "./instagram-media";

/** 続きの印の長さの上限(`<l>` 1 字 + `.` 1 字 + カーソル 512 字)。 */
export const NEXT_MAX_LENGTH = 2 + CURSOR_MAX_LENGTH;
/** Route Handler が受ける `c` の長さの上限。これを超えたら 400。 */
export const C_PARAM_MAX_LENGTH = 1024;

/** 取得から 60 秒未満なら、タブに置いた物をそのまま使う(spec §11 P-5 の数え方と同じ)。 */
export const FRESH_MS = 60_000;

/** Route Handler の 200 の本文。 */
export interface WorksPage {
  works: Work[];
  /** 続きの印。null = もう無い(IG の応答に `paging.next` が無い)。 */
  next: string | null;
  /** `paging.next` はあるのに続きの印を作れない。 */
  broken: boolean;
  /** サーバーが Instagram から取り始めた時刻(サーバーの時計の ms。使い回しの値ならその値を取った時)。同じ取得の値かの見分けにだけ使う。 */
  fetchedAt: number;
  /** 応答を作った時の now − `fetchedAt`(0 以上)。ブラウザーは受け取った時刻と合わせて古さを数える({@link ageNow})。 */
  ageMs: number;
}

/**
 * 作家のページ(1 ページ目)の取得結果(サーバ → 画面)。ok の `next` は続きの印(null = もう無い)・
 * `broken` は `paging.next` はあるのに印を作れない。`fetchedAt`・`ageMs` は {@link WorksPage} と同じ。
 * token・`paging.next`・IG の利用者 ID は持たない。
 */
export type PortfolioMedia =
  | { kind: "ok"; works: Work[]; next: string | null; broken: boolean; fetchedAt: number; ageMs: number }
  | { kind: "revoked" }
  | { kind: "upstream_error" };

/** 続きの印を作る。`cursor` は {@link isValidCursor} を通った物。 */
export function formatNext(limited: boolean, cursor: string): string {
  return `${limited ? "1" : "0"}.${cursor}`;
}

/** 続きの印を読む。形・字・長さの外れは null(投げない)。最初の `.` で分け、残りは全部カーソル。 */
export function parseNext(value: unknown): { limited: boolean; cursor: string } | null {
  if (typeof value !== "string" || value.length > NEXT_MAX_LENGTH) return null;
  if (value.length < 3 || value[1] !== ".") return null;
  const l = value[0];
  if (l !== "0" && l !== "1") return null;
  const cursor = value.slice(2);
  if (!isValidCursor(cursor)) return null;
  return { limited: l === "1", cursor };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isSlide(v: unknown): v is Slide {
  if (!isRecord(v)) return false;
  if (v.kind === "IMAGE") {
    return typeof v.imageUrl === "string" && v.imageUrl.length > 0 && v.videoUrl === null;
  }
  if (v.kind === "VIDEO") {
    const img = v.imageUrl;
    const vid = v.videoUrl;
    return (
      (img === null || typeof img === "string") &&
      (vid === null || typeof vid === "string") &&
      (img !== null || vid !== null)
    );
  }
  return false;
}

function isMediaType(v: unknown): v is MediaType {
  return v === "IMAGE" || v === "VIDEO" || v === "CAROUSEL_ALBUM";
}

export function isWork(v: unknown): v is Work {
  if (!isRecord(v)) return false;
  return (
    typeof v.id === "string" &&
    v.id.length > 0 &&
    Array.isArray(v.slides) &&
    v.slides.length > 0 &&
    v.slides.every(isSlide) &&
    typeof v.year === "string" &&
    typeof v.ts === "string" &&
    typeof v.caption === "string" &&
    isMediaType(v.mediaType)
  );
}

/** Route Handler の応答(`unknown`)を照らし、形が合えば {@link WorksPage}、外れなら null。 */
export function parseWorksPage(json: unknown): WorksPage | null {
  if (!isRecord(json)) return null;
  const { works, next, broken, fetchedAt, ageMs } = json;
  if (!Array.isArray(works) || !works.every(isWork)) return null;
  if (typeof broken !== "boolean") return null;
  if (next !== null && parseNext(next) === null) return null;
  if (typeof fetchedAt !== "number" || !Number.isFinite(fetchedAt)) return null;
  if (typeof ageMs !== "number" || !Number.isFinite(ageMs) || ageMs < 0) return null;
  return { works, next: next as string | null, broken, fetchedAt, ageMs };
}

/** `appendWorksPage` の結果。 */
export type AppendResult =
  | { ok: true; works: Work[]; added: Work[]; next: string | null; broken: boolean }
  | { ok: false };

/**
 * 返ってきた 1 ページを、持っている作品の後ろに足す。
 * - id が重複する作品は足さない(損: 同じ key でタイルの参照と開閉が壊れる)。
 * - 返った `next` が、もう取った印(`taken`)と同じなら失敗(輪の守り)。
 * 終わりは `next: null` の時だけ(件数の上限は置かない)。
 */
export function appendWorksPage(
  current: readonly Work[],
  page: WorksPage,
  taken: ReadonlySet<string>,
): AppendResult {
  if (page.next !== null && taken.has(page.next)) return { ok: false };
  const seen = new Set(current.map((w) => w.id));
  const added: Work[] = [];
  for (const w of page.works) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    added.push(w);
  }
  return {
    ok: true,
    works: added.length === 0 ? [...current] : [...current, ...added],
    added,
    next: page.next,
    broken: page.broken,
  };
}

/**
 * 取り直し(409 の後)で、`traversed`(1 ページ目から持っている深さまでたどり直した作品。新しい順)のどこから足すかを決める。
 * - 持っている最後の作品(id)が見つかれば、その次。
 * - 消されていたら、その `ts` より古い最初の作品。
 * - どちらも決められなければ(`ts` が読めない・古い物がまだ無い)null(まだ決められない = もう 1 ページたどる)。
 * `have` が空なら 0(全部)。
 */
export function resyncStart(have: readonly Work[], traversed: readonly Work[]): number | null {
  const last = have[have.length - 1];
  if (last === undefined) return 0;
  const byId = traversed.findIndex((w) => w.id === last.id);
  if (byId >= 0) return byId + 1;
  const lastMs = tsMs(last.ts);
  if (lastMs === null) return null;
  const byTs = traversed.findIndex((w) => {
    const t = tsMs(w.ts);
    return t !== null && t < lastMs;
  });
  return byTs >= 0 ? byTs : null;
}

/**
 * 取り直し(409 の後)の合わせ。`traversed` は 1 ページ目から持っている深さまでたどり直した作品(新しい順)。
 * - 持っている最後の作品(id)が見つかれば、その後だけを足す。
 * - 消されていたら、その `ts` より古い最初の作品から後を足す(新しい投稿は足さない = 一覧の順を崩さない)。
 * - どちらも決められなければ(`ts` が空・古い物が無い)何も足さない。
 * 既に持っている id は足さない。
 */
export function mergeResync(have: readonly Work[], traversed: readonly Work[]): Work[] {
  const start = resyncStart(have, traversed);
  if (start === null) return [];
  if (have.length === 0) return [...traversed];
  const haveIds = new Set(have.map((w) => w.id));
  return traversed.slice(start).filter((w) => !haveIds.has(w.id));
}

/** IG の `timestamp`(例 `2025-08-31T12:00:00+0000`)を ms にする。読めなければ null(`Date.parse` は Safari で `+0000` を読めないので使わない)。 */
export function tsMs(ts: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.exec(ts);
  if (m === null) return null;
  const [, y, mo, d, h, mi, se, tz] = m;
  let ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(se));
  if (!Number.isFinite(ms)) return null;
  if (tz !== "Z" && tz !== undefined) {
    const sign = tz.startsWith("-") ? -1 : 1;
    const digits = tz.slice(1).replace(":", "");
    const off = Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4));
    ms -= sign * off * 60_000;
  }
  return ms;
}

/**
 * 古さ(ms)。受け取った時の `ageMs` + 受け取ってから経った時間(ブラウザーの時計の差)。
 * サーバーとブラウザーの時計の差に頼らない。ブラウザーの時計が戻った(`now` が `receivedAt` より前)時は、古さを測れないので
 * 無限大(= 60 秒を過ぎた物)として扱う(損: 扱わないと、時計を戻した端末で古い作品を使い続ける)。
 */
export function ageNow(rec: { ageMs: number; receivedAt: number }, now: number): number {
  if (now < rec.receivedAt) return Number.POSITIVE_INFINITY;
  return rec.ageMs + (now - rec.receivedAt);
}

/** 取得から {@link FRESH_MS}(60 秒)以上経っているか。 */
export function isOlderThanFresh(rec: { ageMs: number; receivedAt: number }, now: number): boolean {
  return ageNow(rec, now) >= FRESH_MS;
}

/** {@link reconcilePage} の結果。`mismatch` = 境が合わない(そのページから先を順に読み直す)。 */
export type ReconcileResult = { kind: "ok"; works: Work[] } | { kind: "mismatch" };

/**
 * 再読み込みの差し替えで、置いた 1 ページ(`placed`)を、Instagram から取り直した答え(`answer`)と照らす(1.8 の 5)。
 * IG の並びは新しい順(IG User Media の文書「most recently created」)として、投稿の日時 `ts` で前後を見る。
 *
 * - 答えの作品は、答えの順・答えの中身で使う(直された作品は替わる。1 ページ目の答えの頭にある新しい作品は先頭に足される)。
 * - 置いた作品のうち答えに無い物: `ts` が答えの最後の作品より新しい物と、答えの `next` が null(この後は無い)の時の全部は、
 *   消された作品として外す。`ts` が答えの最後より古い物は、ページの境で次のページへ移った作品として外さず、答えの後ろに置いた順で残す。
 * - 境が合わない時は `mismatch`: 答えが 0 件で `next` がある・比べる作品の `ts` が読めない・答えの最後と `ts` が同じ・
 *   答えに置いた作品と同じ id が 1 つも無く、答えの最後の `ts` が置いた最初の作品より新しい(先頭に 1 ページ分を超えて足された)。
 *   最後の損: 規則のまま並べると、境より後の新しい作品が抜け、次の読み直しで順が崩れる。
 */
export function reconcilePage(
  placed: readonly Work[],
  answer: { works: readonly Work[]; next: string | null },
): ReconcileResult {
  const aw = answer.works;
  if (answer.next === null) return { kind: "ok", works: [...aw] };
  if (aw.length === 0) return { kind: "mismatch" };

  const answerIds = new Set(aw.map((w) => w.id));
  const missing = placed.filter((w) => !answerIds.has(w.id));
  if (missing.length === 0) return { kind: "ok", works: [...aw] };

  const lastTs = tsMs(aw[aw.length - 1]!.ts);
  if (lastTs === null) return { kind: "mismatch" };

  if (missing.length === placed.length) {
    // 答えに置いた作品と同じ id が 1 つも無い。
    const firstTs = tsMs(placed[0]!.ts);
    if (firstTs === null || lastTs >= firstTs) return { kind: "mismatch" };
  }

  const kept: Work[] = [];
  for (const m of missing) {
    const t = tsMs(m.ts);
    if (t === null || t === lastTs) return { kind: "mismatch" };
    if (t < lastTs) kept.push(m);
  }
  return { kind: "ok", works: [...aw, ...kept] };
}

/** ページの順に並べ、id の重複は前を残す。 */
export function composePages(pages: ReadonlyArray<readonly Work[]>): Work[] {
  const seen = new Set<string>();
  const out: Work[] = [];
  for (const page of pages) {
    for (const w of page) {
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      out.push(w);
    }
  }
  return out;
}

/** タブに置く物のページごとの目印(1.8 の 2)。 */
export interface StoredPageMeta {
  /** そのページを求めた続きの印(1 ページ目は null)。 */
  c: string | null;
  /** そのページの作品の数。 */
  n: number;
  fetchedAt: number;
  ageMs: number;
  receivedAt: number;
}

/** タブに置く物の meta(1.8 の 2。鍵 `mg:works:<mgListKey>:meta`)。 */
export interface StoredMeta {
  v: 1;
  slug: string;
  pages: StoredPageMeta[];
  /** 最後のページの `next`・`broken`。 */
  next: string | null;
  broken: boolean;
  /** 一覧の scrollY。 */
  y: number;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** タブに置いた meta(`unknown`)を照らす。形が合わなければ null(投げない)。 */
export function parseStoredMeta(json: unknown, slug: string): StoredMeta | null {
  if (!isRecord(json)) return null;
  if (json.v !== 1 || json.slug !== slug) return null;
  const { pages, next, broken, y } = json;
  if (!Array.isArray(pages) || pages.length === 0) return null;
  const outPages: StoredPageMeta[] = [];
  for (let i = 0; i < pages.length; i++) {
    const p: unknown = pages[i];
    if (!isRecord(p)) return null;
    const { c, n, fetchedAt, ageMs, receivedAt } = p;
    if (i === 0 ? c !== null : c !== null && parseNext(c) === null) return null;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) return null;
    if (!isFiniteNumber(fetchedAt) || !isFiniteNumber(ageMs) || ageMs < 0 || !isFiniteNumber(receivedAt)) return null;
    outPages.push({ c: c as string | null, n, fetchedAt, ageMs, receivedAt });
  }
  if (next !== null && parseNext(next) === null) return null;
  if (typeof broken !== "boolean" || !isFiniteNumber(y)) return null;
  return { v: 1, slug, pages: outPages, next: next as string | null, broken, y };
}

/** タブに置いたページの作品(`unknown`)を照らす。`n` と作品の数が合わない・形の外れは null(投げない)。 */
export function parseStoredPage(json: unknown, n: number): Work[] | null {
  if (!Array.isArray(json) || json.length !== n) return null;
  return json.every(isWork) ? (json as Work[]) : null;
}

/**
 * タブに置く物の比だけの一覧(鍵 `mg:works:<mgListKey>:r`)。作品の id → [naturalWidth, naturalHeight](整数)。
 * 作品の中身は入らない。読み戻す時に `ratioFromSize` が同じ式で hw・ar を出す(reload-column-ratio)。
 */
export type StoredRatios = Readonly<Record<string, readonly [number, number]>>;

/** `StoredRatios` の 1 辺の整数の範囲(1 以上 65,535 以下)。 */
const isRatioSide = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 65_535;

/**
 * タブに置いた比だけの一覧(`unknown`)を照らす。形(`v` が 1・`r` が配列でない object)が外れていれば null(投げない)。
 * `r` の中の 1 件が外れ(id が空・値が長さ 2 の配列でない・整数でない・範囲の外)なら、その 1 件だけ捨てる。
 */
export function parseStoredRatios(json: unknown): StoredRatios | null {
  if (!isRecord(json) || json.v !== 1) return null;
  const r = json.r;
  if (!isRecord(r)) return null;
  // `__proto__` という id が来ても prototype を書き換えないよう、prototype の無い object に入れる。
  const out: Record<string, readonly [number, number]> = Object.create(null) as Record<string, readonly [number, number]>;
  for (const [id, v] of Object.entries(r)) {
    if (id === "") continue;
    if (!Array.isArray(v) || v.length !== 2) continue;
    const [w, h] = v as unknown[];
    if (!isRatioSide(w) || !isRatioSide(h)) continue;
    out[id] = [w, h];
  }
  return out;
}

/**
 * タブに置いた、続きの無い一覧(meta を置かない)の位置(鍵 `mg:works:<mgListKey>:y` = `{"v":1,"y":<scrollY>}`)を照らす。
 * `v` が 1 で `y` が有限の 0 以上の数(小数も可。scrollY は小数になりうる)なら `y`、ほかは null(投げない)。
 */
export function parseStoredY(json: unknown): number | null {
  if (!isRecord(json) || json.v !== 1) return null;
  const y = json.y;
  return typeof y === "number" && Number.isFinite(y) && y >= 0 ? y : null;
}
