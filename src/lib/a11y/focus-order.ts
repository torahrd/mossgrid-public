/**
 * ダイアログのフォーカス順に関する純粋ロジック(DOM / React 非依存)。
 *
 * 背景(docs/specification.md §20.1c):
 * `Modal` と本人ドロワーは dialog ロール + `aria-modal` を持つがフォーカストラップが
 * 無かった。トラップ本体は DOM を触るので `src/components/hf/use-dialog-a11y.ts` が持ち、
 * **壊れやすい算術だけ**をここへ切り出して Vitest(node 環境)で測る
 * (副作用ゼロ関数を切り出して検証)。
 *
 * ここで測れないもの(意図的):`FOCUSABLE_SELECTOR` が実ブラウザで正しい要素集合を拾うか、
 * `preventDefault()` がブラウザ既定のタブ順を実際に止めるか。実ブラウザ検証は別に行う。
 */

/**
 * ダイアログ内で「Tab で到達できる」要素を拾うセレクタ。
 *
 * - `disabled` な form 要素と `tabindex="-1"` は除外する(到達不能なため)。
 * - `[hidden]` は除外する(`display:none` 相当で到達不能)。
 * - 到達順は `querySelectorAll` の DOM 順に委ねる(現行 5 面はいずれも DOM 順 = 視覚順)。
 */
export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex^="-"])',
]
  .map((s) => `${s}:not([hidden])`)
  .join(",");

/**
 * Tab / Shift+Tab の移動先インデックスを循環で求める。
 *
 * @param count ダイアログ内のフォーカス可能要素数。
 * @param current 現在のインデックス。**ダイアログ外(見失った状態)は `-1`**。
 * @param backwards Shift+Tab なら true。
 * @returns 移動先インデックス。`count <= 0` のときだけ `-1`(移動先なし)。
 *
 * - 末尾で Tab → 先頭 / 先頭で Shift+Tab → 末尾(= トラップの循環)。
 * - `current` が範囲外(`-1` や `count` 以上)のときは、前進で先頭・後退で末尾へ。
 *   モーダル内のステップ遷移でフォーカス要素が消え `body` へ落ちた場合の掴み直しに使う。
 */
export function nextFocusIndex(
  count: number,
  current: number,
  backwards: boolean,
): number {
  if (!Number.isFinite(count)) return -1;
  const size = Math.trunc(count);
  if (size <= 0) return -1;

  if (!Number.isFinite(current)) return backwards ? size - 1 : 0;
  const from = Math.trunc(current);
  if (from < 0 || from >= size) return backwards ? size - 1 : 0;

  return backwards ? (from - 1 + size) % size : (from + 1) % size;
}

/**
 * スクロールバーが占めていた幅(gutter)を求める。
 *
 * ダイアログを開くと `<html>` に `overflow:hidden` が掛かりスクロールバーが消えるため、
 * **同じ幅を `padding-right` で補わないとページ全体が横にずれる**(= 意匠が動く)。
 * macOS のオーバーレイ式スクロールバーでは差が 0 になり副作用は無い。
 *
 * 負値(ズーム等で `clientWidth` が上回る)と非有限値は 0 に畳む。
 */
export function computeScrollGutter(
  innerWidth: number,
  clientWidth: number,
): number {
  if (!Number.isFinite(innerWidth) || !Number.isFinite(clientWidth)) return 0;
  const gutter = innerWidth - clientWidth;
  return gutter > 0 ? gutter : 0;
}
