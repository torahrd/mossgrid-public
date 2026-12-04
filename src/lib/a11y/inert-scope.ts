/**
 * 「背景を inert にする」対象の選別に関する純粋ロジック(DOM 非依存)。
 *
 * ダイアログを開いている間、支援技術と Tab 移動から背景を外すために
 * **ダイアログへの経路上の祖先の兄弟**へ `inert` を立てる。DOM 走査(`parentElement` 連鎖の
 * 構築)と属性の付け外しは `src/components/hf/use-dialog-a11y.ts` の責務で、
 * ここは「どれを対象にするか」の判断だけを持つ(Vitest で測るため)。
 *
 * `createPortal` で body 直下へ移す案は採らない —— 現行のオーバーレイは z-index
 * (`z-30` / `z-40` / `z-50` / `z-60`)の重なり順に依存しており、移すと意匠が動く。
 */

/** 1 階層分の情報:`children` = 親の子要素、`onPath` = そのうちダイアログへの経路上のもの。 */
export interface InertLevel<T> {
  readonly children: readonly T[];
  readonly onPath: T;
}

/**
 * inert の**免除**セレクタ。
 *
 * - live region(`status` / `alert` / `aria-live`):`OwnerMenu` のトーストはドロワー /
 *   モーダルと**同じオーバーレイ層の直接の兄弟**として描かれるので、素朴に inert を配ると
 *   候補に入る。免除が効くのは**トーストが出ている最中に次のダイアログが開いたとき**
 *   ——「URL をコピーしました」は 2.4s 残るので、その間にハンバーガーを開き直す / そこから
 *   モーダルへ進むと、読み上げ途中の**通知が背景ごと無音で失われる**。
 *   **モーダルを開いたまま後から出るトースト(`ContactModal` の `onToast`)は、この免除とは
 *   無関係** —— inert の対象はダイアログを開いた時点のスナップショット(spec §20.1c 契約 5)
 *   なので、後から生えたノードはそもそも候補集合に入らない。この別を混同しない。
 *   3 形すべてを挙げるのは、その兄弟位置に来る live region の形を決め打ちしないため
 *   (現状 `role="alert"` はどれもダイアログの**内側**にあり、候補にならない)。
 * - `nextjs-portal`:dev overlay(開発時のみ存在。`<body>` 直下に開く前から居るので候補に入る)。
 *   inert にするとエラー表示が操作不能になる。
 * - `next-route-announcer`:Next.js のルート遷移読み上げ。**タグ名で指定するしかない** ——
 *   このホスト要素は `style` しか持たず、`aria-live` / `role="alert"` を担う `<div>` は
 *   `attachShadow({mode:"open"})` の**中**にある(next 16.3.2 の
 *   `client/components/app-router-announcer.js` で確認)。つまり上の 3 形は**ホスト自身には
 *   一致しない**ので、属性ベースの免除では**免除したいものをちょうど取りこぼす**。
 *   `<body>` 直下に居るため候補に入り、ダイアログを開くたび実際に `inert` が立っている。
 *   フォーカス可能な要素はホスト内に無いので、免除してもトラップは漏れない。
 *
 * 判定は「その要素**自身**が該当するか」に限る。部分木に含むかまで見ると、live region を
 * 1 つ抱えただけで背景の広い領域が免除されてしまう。裏返すと、背景の奥にある live region
 * (`ProductsView` のカルーセル位置読み上げ)は免除されず背景ごと inert になる —— それが正しい。
 */
export const INERT_EXEMPT_SELECTOR =
  '[role="status"],[role="alert"],[aria-live],nextjs-portal,next-route-announcer';

/**
 * 各階層で「経路上のノードと免除ノードを除いた兄弟」を集める。
 *
 * @param levels ダイアログ直近の親から body へ向かう順の階層情報。
 * @param isExempt 免除判定(呼び出し側が {@link INERT_EXEMPT_SELECTOR} で実装する)。
 * @returns inert 候補。同一ノードは 1 度だけ返す。
 */
export function selectInertSiblings<T>(
  levels: ReadonlyArray<InertLevel<T>>,
  isExempt: (node: T) => boolean,
): T[] {
  const selected: T[] = [];
  for (const level of levels) {
    for (const child of level.children) {
      if (child === level.onPath) continue;
      if (isExempt(child)) continue;
      if (selected.includes(child)) continue;
      selected.push(child);
    }
  }
  return selected;
}

/**
 * 候補のうち「**まだ inert でない** = 自分が立てることになるもの」だけを返す。
 *
 * cleanup では**自分が立てたものだけ**を戻す。既に inert だったものまで戻すと、
 * 他の主体(将来の別ダイアログ・dev overlay)が立てた inert を潰してしまう。
 */
export function selectNewlyInert<T>(
  candidates: readonly T[],
  isAlreadyInert: (node: T) => boolean,
): T[] {
  const owned: T[] = [];
  for (const node of candidates) {
    if (isAlreadyInert(node)) continue;
    if (owned.includes(node)) continue;
    owned.push(node);
  }
  return owned;
}
