// 作家の状態の知らせ(本人の画面だけ)の文言。連絡先メールの知らせの文は `delivery-block-copy.ts`。
// Instagram の許可が使えなくなった作家(reauth_required)に出す文と、許可を取り消した作家(deauthorized)に出す文・
// ボタンの文言、バックアップから復元した後に出す文(restored)と、知らせの × の読み上げの文言の正本。画面(ProductsView・OwnerNotices)・E2E・Vitest が同じ定数を読む。文言を替えるときは、ここだけを直す。
//
// 折り返し: 文は文ごとに改行し、文節の間でだけ折る(語の途中で行を折らない)。区切りの持ち方と描き方は
// `@/lib/portfolio/delivery-block-copy` の先頭の説明と `PhraseText` が正本。
// 語どうしの間の空白は、文節の中に置く(文節の端の空白は、折り返しの行頭・行末で消えて見えなくなる)。
// `*_TEXT` は区切りを除いた文(テスト・読み上げに使う)。

import type { NoticePlace } from "./delivery-block-copy";
import { phrased, plain, type Phrased } from "./phrased";

/** reauth_required の本人に、「現在作品を更新中です」の欄の代わりに出す文。ボタンは既定の文言のまま。 */
export const REAUTH_NOTICE_PHRASES = phrased(
  "Instagram との|接続が|切れています。\n" + "ログインし直すと|作品が|表示されます。",
);
export const REAUTH_NOTICE_TEXT = plain(REAUTH_NOTICE_PHRASES);

/**
 * deauthorized の本人に、本人だけの知らせに出す 3 文。
 * @param purgeDate 消える日(日本時間の「2027年1月1日」の形)。区切りの記号を含まない文字列を渡す。
 */
export function deauthorizedNoticePhrases(purgeDate: string): Phrased {
  return phrased(
    `${purgeDate}に、|このページと|登録した内容が|消えます。\n` +
      "Instagram で |MossGrid の許可が|取り消されたためです。\n" +
      "Instagram で|ログインし直すと、|消えずに|元に戻ります。",
  );
}
export const deauthorizedNoticeText = (purgeDate: string): string =>
  plain(deauthorizedNoticePhrases(purgeDate));

/** 8b のボタンの文言。 */
export const DEAUTHORIZED_NOTICE_BUTTON_LABEL = "Instagram でログインし直す";

/**
 * バックアップから復元した後、ログインし直した本人に、本人だけの知らせに出す 2 文。
 * @param backupAt 戻したバックアップを取った時刻(日本時間の「2026年12月1日 3:00」の形)。区切りの記号を含まない文字列を渡す。
 *   日付と時刻の間の空白は文節の中に置く(文節の端の空白は折り返しで消える)。
 * @param place 知らせの置き場(「contact」のタブの指し方が変わる)。
 */
export function restoredNoticePhrases(backupAt: string, place: NoticePlace): Phrased {
  return phrased(
    `データを|復旧したため、|${backupAt}(日本時間)より|後に変えた|内容が、|元に|戻っています。\n` +
      `URL・名前(英字)・|${place === "preview" ? "「編集」の|" : ""}「contact」のタブ・|About を|確かめ、|必要なら|変え直してください。`,
  );
}
export const restoredNoticeText = (backupAt: string, place: NoticePlace): string =>
  plain(restoredNoticePhrases(backupAt, place));

/** 知らせの × の読み上げの名前。 */
export const NOTICE_CLOSE_LABEL = "閉じる";
