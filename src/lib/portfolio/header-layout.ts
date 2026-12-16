/**
 * 作家ページのヘッダー(帯と並び)の固定の判定。純関数だけ(DOM・env 非依存)。
 *
 * 出所: docs/specification.md §20.1(ヘッダーの固定)。
 * hook(use-header-layout.ts)が DOM を読んでここへ渡し、返った状態を描く。
 *
 * 判定の流れ:
 *   1. 測れない(NaN・0 幅)なら未判定(null)。
 *   2. 帯の高さが画面の高さの 3 分の 1 を超えたら `tall`(何も固定しない)。
 *   3. 名前が 1 行で、並びが揃っても名前に重ならなければ `fits`、そうでなければ `overlap`。
 */

export type HeaderMode = "fits" | "overlap" | "tall";

/** 帯がこの割合(画面の高さに対して)を超えたら固定しない。 */
export const TALL_RATIO = 1 / 3;

export interface HeaderMeasure {
  /** 帯(`<header>`)の高さ。 */
  bandHeight: number;
  /** 画面の高さ(`window.innerHeight`)。 */
  innerHeight: number;
  /** 名前のリンクの行数(`getClientRects().length`)。 */
  nameLineCount: number;
  /** 名前のリンクの右端。 */
  nameRight: number;
  /** 名前の行の列の間(gap)。 */
  rowGap: number;
  /** 帯の内側の右端(帯の右端 − 右の padding)。 */
  bandInnerRight: number;
  /** 並びの右の寄せ(margin + padding − 帯の横の padding)。訪問者 0・本人 46。 */
  navShift: number;
  /** 並びのリンク 3 つの幅(最初のリンクの左 〜 最後のリンクの右)。 */
  linksWidth: number;
}

function isPositive(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

/** 測った値から状態を決める。測れない時は null(未判定 = 安全な側)。 */
export function decideMode(m: HeaderMeasure): HeaderMode | null {
  if (
    !isPositive(m.bandHeight) ||
    !isPositive(m.innerHeight) ||
    !isPositive(m.linksWidth) ||
    !Number.isFinite(m.nameLineCount) ||
    !Number.isFinite(m.nameRight) ||
    !Number.isFinite(m.rowGap) ||
    !Number.isFinite(m.bandInnerRight) ||
    !Number.isFinite(m.navShift)
  ) {
    return null;
  }
  if (m.bandHeight > m.innerHeight * TALL_RATIO) return "tall";
  if (m.nameLineCount !== 1) return "overlap";
  const navLeft = m.bandInnerRight - m.navShift - m.linksWidth;
  return m.nameRight + m.rowGap <= navLeft ? "fits" : "overlap";
}

/** 並びの元の下端が帯の下端以上に上がった(= 全部帯の下に隠れた)か。 */
export function isNavHidden(navOriginBottom: number, bandBottom: number): boolean {
  return navOriginBottom <= bandBottom;
}

/**
 * 開いている並びを閉じるか。
 * 閉じる時: `overlap` でなくなった(`fits`・`tall`・未判定)/ 上へ戻して並びの元の上端が開いた位置まで下りてきた。
 */
export function shouldCloseOpenNav(args: {
  mode: HeaderMode | null;
  navOriginTop: number;
  openTop: number;
}): boolean {
  if (args.mode !== "overlap") return true;
  // 0.01px は小数の誤差(同じ位置を別の足し算で出した値の差)。
  return args.navOriginTop + 0.01 >= args.openTop;
}

export interface Anchors {
  /** `fits` で並びが止まる位置(帯の上端から)。名前の行と縦の中心が揃う。 */
  navTop: number;
  /** 開いた並びが止まる位置(帯の上端から)。 */
  openTop: number;
}

/**
 * 並びの止まる位置。座標はどれも帯の上端からの距離。
 * - navTop = 行の上端 + (行の高さ − 並びの高さ) / 2
 * - openTop = max(行の下端, 「∨」の箱の下端) + 帯の下の余白の半分。ただし並びの元の位置(帯の下端)より下にしない。
 *   損: 下にすると、一番上でも「開いた位置」に届かず、上へ戻しても閉じない(狭い幅の訪問者は「∨」の箱の下端が
 *   行の下端より 9.25px 下で、余白の半分 9px より大きい)。
 * 「∨」の箱が無い(測れない)時は行の下端だけで決める。
 */
export function computeAnchors(args: {
  rowTop: number;
  rowHeight: number;
  navHeight: number;
  chevronBottom: number;
  bandPaddingBottom: number;
  /** 帯の高さ(= 並びの元の上端。帯の上端から)。 */
  bandHeight: number;
}): Anchors {
  const rowBottom = args.rowTop + args.rowHeight;
  const chevron = Number.isFinite(args.chevronBottom) ? args.chevronBottom : rowBottom;
  const open = Math.max(rowBottom, chevron) + args.bandPaddingBottom / 2;
  return {
    navTop: args.rowTop + (args.rowHeight - args.navHeight) / 2,
    openTop: Number.isFinite(args.bandHeight) ? Math.min(open, args.bandHeight) : open,
  };
}
