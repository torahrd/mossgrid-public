/**
 * About 画面の純粋ロジック(framework 非依存・Vitest 対象)。
 *
 * - `splitStatementParagraphs`: `profiles.bio`(空行区切りの単一 text 列)を段落配列へ。
 *   ステートメントは複数段落を空行で区切って単一列に保存する(B7 確定 / spec §2)。
 * - `validateAboutInput`: `saveAboutEdit` の入力検証。schema の not null 制約に整合させる
 *   (biography.content / links.label / links.url は非空必須)。url の厳密検証は F-2-N4 で
 *   MVP 後送り(spec §13)。ここでは空でない最小チェックのみ行う。
 *
 * SEC-2(§12): 本モジュールは入力値をログ/例外に載せない(純粋関数で副作用なし)。
 */

/** `saveAboutEdit` の経歴 1 行(編集中の素の値)。 */
export interface AboutBiographyRow {
  /** 西暦(任意・null 可)。schema `profile_biography.year int`(nullable)。 */
  year: number | null;
  /** 内容(必須・非空)。schema `profile_biography.content text not null`。 */
  content: string;
}

/** `saveAboutEdit` のリンク 1 行(編集中の素の値)。 */
export interface AboutLinkRow {
  /** 表示ラベル(必須・非空)。schema `profile_links.label text not null`。 */
  label: string;
  /** URL(必須・非空)。schema `profile_links.url text not null`。 */
  url: string;
}

/** `validateAboutInput` の入力。 */
export interface AboutInput {
  statement: string;
  biography: AboutBiographyRow[];
  links: AboutLinkRow[];
}

/** `validateAboutInput` の結果。失敗時は行番号付き fieldErrors を返す。 */
export type AboutValidation =
  | { ok: true }
  | { ok: false; fieldErrors: Record<string, string> };

/**
 * 件数の上限(値の正本はここ 1 か所)。UI の表示・無効化、`validateAboutInput`、テストの境界はすべてこれを参照する。
 * 上限は `supabase/config.toml` の `max_rows`(1000)以下にすること(読み取りが途中で切れないため)。
 */
export const ABOUT_LIMITS = { links: 25, biography: 50 } as const;

/** year の妥当範囲(暦年として現実的な下限・上限。穴埋め: schema は int のみで範囲なし)。 */
const YEAR_MIN = 1000;
const YEAR_MAX = 9999;

const isValidYear = (year: number): boolean =>
  Number.isInteger(year) && year >= YEAR_MIN && year <= YEAR_MAX;

/** 年の欄に打った字を、保存に送る値にする(空は null。数にならない字は NaN で、検査が誤りにする)。 */
export function yearFromInput(raw: string): number | null {
  const text = raw.trim();
  return text === "" ? null : Number(text);
}

/**
 * 打っている途中の経歴を、保存した後の訪問者のページと同じ順に並べる(作家画面のプレビュー)。
 *
 * 検査を通る年だけを数にして新しい順。年なしと、通らない年(全角の数字など)は最後に置き、通らない年は打った字の
 * まま出す。同じ年どうしと、最後の組の中は、元の順。
 */
export function orderBiographyDraft(
  rows: readonly { year: string; content: string }[],
): { year: number | string | null; content: string }[] {
  const placed = rows.map((row) => {
    const year = yearFromInput(row.year);
    const valid = year !== null && isValidYear(year);
    return {
      rank: valid ? year : -Infinity,
      row: { year: valid ? year : year === null ? null : row.year, content: row.content },
    };
  });
  return placed
    .sort((a, b) => (a.rank === b.rank ? 0 : b.rank - a.rank))
    .map(({ row }) => row);
}

/**
 * `profiles.bio`(空行区切り)を段落配列へ分割する。
 *
 * - null / 空 / 空白のみ → `[]`(段落なし)。
 * - 空行(`\n` の間に空白のみ)`/\n\s*\n/` で分割。各段落を trim し、空段落は除去。
 *
 * @param bio - `profiles.bio` の値(複数段落を空行区切りで格納した単一 text)。
 * @returns 段落の配列(描画用)。
 */
export function splitStatementParagraphs(bio: string | null): string[] {
  if (bio === null) return [];
  return bio
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/**
 * `saveAboutEdit` 入力を検証する(schema not null 制約に整合)。
 *
 * - 経歴行: `content` 必須非空(trim 後)。`year` は null 可、非 null なら整数かつ
 *   `[YEAR_MIN, YEAR_MAX]`。
 * - リンク行: `label` / `url` 必須非空(trim 後)。url の形式厳密検証は F-2-N4 で後送り。
 *
 * - 件数: 経歴 `ABOUT_LIMITS.biography`・リンク `ABOUT_LIMITS.links` まで。超えたら
 *   トップレベルのキー `biography` / `links` の fieldErrors を返す。
 *
 * statement(= bio)は空も許容する(NULL 化はせず空文字を保存可能)。
 *
 * @param input - 編集中の素の入力。
 * @returns `{ok:true}` または行番号付き fieldErrors を伴う `{ok:false}`。
 */
export function validateAboutInput(input: AboutInput): AboutValidation {
  const fieldErrors: Record<string, string> = {};

  input.biography.forEach((row, i) => {
    if (row.content.trim().length === 0) {
      fieldErrors[`biography.${i}.content`] = "内容を入力してください。";
    }
    if (row.year !== null && !isValidYear(row.year)) {
      fieldErrors[`biography.${i}.year`] = "年は西暦で入力してください。";
    }
  });

  input.links.forEach((row, i) => {
    if (row.label.trim().length === 0) {
      fieldErrors[`links.${i}.label`] = "ラベルを入力してください。";
    }
    if (row.url.trim().length === 0) {
      fieldErrors[`links.${i}.url`] = "URL を入力してください。";
    }
  });

  if (input.biography.length > ABOUT_LIMITS.biography) {
    fieldErrors.biography = "経歴が多すぎるため保存できません。";
  }
  if (input.links.length > ABOUT_LIMITS.links) {
    fieldErrors.links = "リンクが多すぎるため保存できません。";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true };
}
