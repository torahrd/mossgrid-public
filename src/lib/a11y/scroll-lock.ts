/**
 * ダイアログのスクロールロックを**参照カウント**で管理する純粋ロジック(DOM 非依存)。
 *
 * ロックが漏れると `<html>` のスクロールが固まったまま残る。App Router のクライアント遷移
 * では `<html>` が生き残るため、`redirect()` を呼ぶ Server Action(URL 変更成功・アカウント
 * 削除完走・ログアウト)でダイアログが unmount した後に固まると、**遷移先のページが
 * スクロールできなくなる**。
 *
 * 参照カウントが要るのは、本人ドロワーの項目選択が `closeDrawer()` と `setModal(k)` を
 * 同一ハンドラで呼ぶため —— ドロワーが閉じてモーダルが開く 1 コミットの間に
 * ロックが 1 → 0 → 1 と動く。DOM 側の作用は 0 → 1 と 1 → 0 の境界だけで起こす。
 */

/** DOM への作用(`<html>` への属性 / custom property の付け外し)。 */
export interface ScrollLockHost {
  /** 0 → 1 の境界でのみ呼ばれる。`gutterPx` = スクロールバーが占めていた幅。 */
  apply(gutterPx: number): void;
  /** 1 → 0 の境界でのみ呼ばれる。 */
  release(): void;
}

export interface ScrollLock {
  acquire(gutterPx: number): void;
  release(): void;
}

/**
 * 参照カウント付きのスクロールロックを作る。
 *
 * - `acquire` は 0 → 1 のときだけ `host.apply` を呼ぶ(gutter は最初の 1 回の値を使う)。
 * - `release` は 1 → 0 のときだけ `host.release` を呼ぶ。
 * - **カウントが 0 のときの `release` は無視する**(多重 release で負にしない)。
 *   負になると次の `acquire` が 0 → 1 の境界を跨がず、ロックが掛からなくなる。
 */
export function createScrollLock(host: ScrollLockHost): ScrollLock {
  let depth = 0;
  return {
    acquire(gutterPx: number): void {
      depth += 1;
      if (depth === 1) host.apply(gutterPx);
    },
    release(): void {
      if (depth <= 0) return;
      depth -= 1;
      if (depth === 0) host.release();
    },
  };
}
