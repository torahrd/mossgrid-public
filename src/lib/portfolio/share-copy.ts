/**
 * ポートフォリオ 3 画面の共有メタデータの文言と検索の既定。文言はここ 1 か所だけが持つ。
 *
 * - 題の形: 末尾の `| MossGrid` なし。
 *   gallery `{name}`・about `about | {name}`・contact `contact | {name}`。
 * - bio が空のときの説明文: `{name} のポートフォリオ`。
 * - 検索: 既定で出さない(`indexable = false` → 3 画面に noindex)。
 *   検索に出すのは将来のサブスクの有料機能とする方針で、作家ごとの切替は範囲外。
 */

import type { ShareCopy, ShareView } from "./share-metadata";

export const SHARE_COPY: ShareCopy = {
  title(view: ShareView, name: string): string {
    switch (view) {
      case "gallery":
        return name;
      case "about":
        return `about | ${name}`;
      case "contact":
        return `contact | ${name}`;
    }
  },
  emptyBioDescription(name: string): string {
    return `${name} のポートフォリオ`;
  },
  indexable: false,
};
