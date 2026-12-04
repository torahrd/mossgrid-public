/**
 * 初期セットアップ(/setup)の純粋検証ロジック(B5)。
 *
 * DB / I/O に触れない純粋関数のみ。Server Action(setup.ts)と Client(SetupForm)から
 * 共有し、Vitest で全境界を検証する。
 *
 * 正本:
 * - slug 規則 = Instagram username 規則(spec §2 L60 / schema chk_profiles_url_slug_format
 *   L282-288):英小文字・数字・`.`・`_`、3〜30 文字、先頭末尾は英数字、連続 `..` / `__` 不可。
 *   保存時の小文字化はアプリ層保証(本モジュール `normalizeSlug`)。
 * - display_name:trim 後非空のみ必須(長さ上限なし。spec §2 / §19.3 穴埋め)。
 */

/** slug 検証の失敗理由(UI 文言は呼出側で写像)。 */
export type SlugFormatReason = "empty" | "length" | "charset" | "edge" | "repeat";

/** {@link validateSlugFormat} の結果。 */
export type SlugFormatResult =
  | { ok: true }
  | { ok: false; reason: SlugFormatReason };

/** slug 長さの下限/上限(schema CHECK と同値)。 */
const SLUG_MIN_LENGTH = 3;
const SLUG_MAX_LENGTH = 30;

/** 許可文字集合(英小文字・数字・`.`・`_`)。 */
const SLUG_CHARSET = /^[a-z0-9._]+$/;

/** 先頭末尾が英数字であることの検証(1 文字でも成立する形)。 */
const SLUG_EDGE = /^[a-z0-9](?:.*[a-z0-9])?$/;

/**
 * 入力 slug を正規化する(trim + 小文字化)。
 *
 * 保存・検証の前段で必ず通す(小文字化はアプリ層保証 = spec §2 L60)。
 *
 * @param raw - ユーザー入力(前後空白・大文字を含みうる)。
 * @returns trim + toLowerCase 済みの slug 候補。
 */
export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * 正規化済み slug が schema CHECK と同値の規則を満たすか検証する純粋関数。
 *
 * 前提:`normalizeSlug` を通した値(trim + 小文字化済み)を渡す。本関数は
 * 大文字小文字変換も trim も行わない(規則違反として検出する側)。
 *
 * 判定順(最初に該当した理由を返す):
 * 1. `empty`   : 空。
 * 2. `length`  : 3 文字未満 / 30 文字超。
 * 3. `charset` : 英小文字・数字・`.`・`_` 以外を含む(大文字・空白等)。
 * 4. `edge`    : 先頭または末尾が英数字でない(`.` / `_` で始まる/終わる)。
 * 5. `repeat`  : 連続 `..` または `__` を含む。
 *
 * @param slug - 正規化済み slug 候補。
 * @returns 合致なら `{ ok:true }`、違反なら `{ ok:false, reason }`。
 */
export function validateSlugFormat(slug: string): SlugFormatResult {
  if (slug.length === 0) return { ok: false, reason: "empty" };
  if (slug.length < SLUG_MIN_LENGTH || slug.length > SLUG_MAX_LENGTH) {
    return { ok: false, reason: "length" };
  }
  if (!SLUG_CHARSET.test(slug)) return { ok: false, reason: "charset" };
  if (!SLUG_EDGE.test(slug)) return { ok: false, reason: "edge" };
  if (slug.includes("..") || slug.includes("__")) {
    return { ok: false, reason: "repeat" };
  }
  return { ok: true };
}

/** display_name 検証の失敗理由。 */
export type DisplayNameReason = "empty";

/** {@link validateDisplayName} の結果(成功時は trim 済み値を返す)。 */
export type DisplayNameResult =
  | { ok: true; value: string }
  | { ok: false; reason: DisplayNameReason };

/**
 * display_name を検証する純粋関数。
 *
 * trim 後非空のみ必須(長さ上限なし。spec §2 / §19.3 穴埋め)。
 *
 * @param raw - ユーザー入力。
 * @returns 非空なら `{ ok:true, value:trimmed }`、空なら `{ ok:false, reason:'empty' }`。
 */
export function validateDisplayName(raw: string): DisplayNameResult {
  const value = raw.trim();
  if (value.length === 0) return { ok: false, reason: "empty" };
  return { ok: true, value };
}

/**
 * display_name_en(英字名)を検証する純粋関数。
 *
 * 任意項目。trim して空なら null(= 英字名なし・ヘッダーは和名)。それ以外の制限はかけない
 * (`validateDisplayName` と同じく長さ上限なし)。
 *
 * @param raw - ユーザー入力。
 * @returns trim 済みの値、空なら null。
 */
export function validateDisplayNameEn(raw: string): string | null {
  const value = raw.trim();
  return value.length === 0 ? null : value;
}

/**
 * F-2-N7(slug race)の二段ロジックを純粋関数化したもの(spec §13 L363)。
 *
 * `is_slug_available` の結果(available)と、UPDATE 試行時の DB エラーコードから、
 * 呼出側が取るべきアクションを判定する:
 * - `is_slug_available` が false(一段目で衝突確認)→ `conflict`。
 * - available かつ UPDATE が UNIQUE 違反(Postgres `23505`、二段目 race 吸収)→ `conflict`。
 * - available かつ UPDATE 成功(dbErrorCode=null)→ `ok`。
 * - available かつ `23505` 以外の DB エラー(想定外)→ `throw`。
 *
 * これにより UNIQUE 吸収を DB 副作用なしで Vitest 検証できる。
 *
 * @param available    - `is_slug_available` RPC の結果。
 * @param dbErrorCode  - UPDATE 試行の Postgres エラーコード(成功時 null / 未試行時 undefined)。
 * @returns `'ok'` | `'conflict'` | `'throw'`。
 */
export function classifySlugWriteResult(
  available: boolean,
  dbErrorCode: string | null | undefined,
): "ok" | "conflict" | "throw" {
  if (!available) return "conflict";
  if (dbErrorCode === null || dbErrorCode === undefined) return "ok";
  if (dbErrorCode === "23505") return "conflict";
  return "throw";
}
