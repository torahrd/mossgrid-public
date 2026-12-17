/**
 * gallery(一覧)の純粋ロジック(env / DOM 非依存)。
 *
 * 出所: docs/specification.md §20.2。
 * - `placeColumns`: 2 列・元の縦横比・「低い方の列へ積む」の振り分け。
 * - `formatDuration`: 一覧の動画の印(B 再生時間)の `m:ss` / `h:mm:ss`。
 *
 * 比の向きを取り違えない:
 *   - ここで数えるのは **高さ/幅**(`hw = naturalHeight / naturalWidth`)。
 *   - CSS の `aspect-ratio` に入れるのは **幅/高さ**(`ar = naturalWidth / naturalHeight`)。
 */

/**
 * 同じ列で作品が続くときの「縦の間 / 列の幅」。
 * 縦の間 = clamp(24px, 6.25vw, 120px)、列の幅 = (本文幅 - 横の間) / 2。
 * 768〜1920 幅では 6.25vw / (0.5 * (100vw - 2*6.25vw - 6.25vw)) = 0.0625 / 0.40625 ≒ 0.1538 で一定。
 * 幅を変えても振り分けが変わらないよう、列の高さにはこの定数を使う。
 */
export const GAP_RATIO = 0.0625 / 0.40625;

/** 1 作品の置き場。 */
export interface Placement {
  /** 列の番号(0 始まり)。 */
  column: number;
  /** 同じ列で前にある作品の Σhw。 */
  topHw: number;
  /** 同じ列で前にある作品の枚数。 */
  topCount: number;
}

/** 1 列の合計。 */
export interface ColumnTotal {
  sumHw: number;
  count: number;
}

export interface ColumnLayout {
  placements: Placement[];
  columns: ColumnTotal[];
}

/** 分からない比(null / 0 / 負 / NaN / Infinity)は 1(正方形)として扱う。 */
export function normalizeHw(hw: number | null | undefined): number {
  return typeof hw === "number" && Number.isFinite(hw) && hw > 0 ? hw : 1;
}

/**
 * 画像の幅と高さ(naturalWidth・naturalHeight)から、列を決める比 `hw`(高さ/幅)と CSS の `aspect-ratio` の `ar`(幅/高さ)を出す。
 * どちらかが 0 以下・非有限なら null(比が分からない = 呼び出し側は 1 のまま)。
 * 画像の onLoad の時と、タブに置いた整数を読み戻す時が同じ式を使う(同じ (w, h) なら浮動小数が一致し、描き直しが起きない)。
 */
export function ratioFromSize(w: number, h: number): { hw: number; ar: number } | null {
  if (!Number.isFinite(w) || !Number.isFinite(h) || !(w > 0) || !(h > 0)) return null;
  return { hw: normalizeHw(h / w), ar: w / h };
}

/**
 * 作品の順に「低い方の列」へ置く(同じ高さなら左)。
 * i 番目の置き場は 0..i-1 だけで決まる。
 * 列の高さ = Σhw + 置いた枚数 × GAP_RATIO。
 */
export function placeColumns(
  hws: ReadonlyArray<number | null | undefined>,
  columns = 2,
): ColumnLayout {
  const n = Number.isFinite(columns) && columns >= 1 ? Math.trunc(columns) : 1;
  const totals: ColumnTotal[] = Array.from({ length: n }, () => ({
    sumHw: 0,
    count: 0,
  }));
  const placements: Placement[] = [];
  for (const raw of hws) {
    const hw = normalizeHw(raw);
    let best = 0;
    let bestH = Infinity;
    for (let c = 0; c < n; c++) {
      const t = totals[c]!;
      const h = t.sumHw + t.count * GAP_RATIO;
      if (h < bestH) {
        best = c;
        bestH = h;
      }
    }
    const t = totals[best]!;
    placements.push({ column: best, topHw: t.sumHw, topCount: t.count });
    t.sumHw += hw;
    t.count += 1;
  }
  return { placements, columns: totals };
}

/**
 * 動画の長さ(秒)を `m:ss`(1 時間以上は `h:mm:ss`)にする。秒は切り捨て。
 * 0 以下・非有限は null(= 長さが無い。呼び出し側は ▶ にする)。
 */
export function formatDuration(sec: number): string | null {
  if (!Number.isFinite(sec) || sec <= 0) return null;
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  return `${m}:${ss}`;
}
