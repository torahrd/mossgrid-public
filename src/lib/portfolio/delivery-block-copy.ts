// 連絡先のアドレスにメールを送れなくなったときの文言(作家の画面だけ)。
// 知らせ(OwnerNotices)・contact のタブの連絡先メールの行(ContactPanel)・確認コードの前の照合(owner.ts)・
// 確認コードの段の「届かない時」の文(ContactPanel・SetupForm)・E2E・
// Vitest が同じ定数を読む。文言を替えるときは、ここだけを直す。
//
// 折り返し:
// 文は、文(「。」で終わる)ごとに改行し、文の中は文節の間でだけ折る(語の途中で行を折らない)。
// 文の区切りは改行、文節の区切りは「|」で持ち、画面では `PhraseText` が描く。
// CSS の `word-break: auto-phrase` は Safari(iOS を含む)が未対応なので使わない(caniuse で確かめた)。
// 文の中は、読点「、」で終わる文節までを 1 つの句にまとめ、行は先に句の間で折る。句が 1 行に入らない時だけ、
// 句の中の文節の間で折る。補助の語でつながる語(「送れなくなった」など)は
// 1 つの文節に置く(間で折ると、続く語だけが次の行に残る)。目的語と動詞(「メールを送れなくなったため、」)、
// 修飾の語と名詞(「別のアドレスに」)も 1 つのまとまりに置き、別の行に分けない。
// `*_TEXT` は区切りを除いた文(テスト・server action の返り・読み上げに使う)。

import { phrased, plain, type Phrased } from "./phrased";

export type { Phrased };

/**
 * 本人だけの知らせの置き場。panel = 右の枠と、スマホの「編集」の側。preview = スマホの「プレビュー」の側
 * (プレビューの中にも同じ名前のタブがあるので、どちらのタブかを字で分ける)。
 */
export type NoticePlace = "panel" | "preview";

/** 連絡先メールに送れなくなった時の知らせ。 */
export function deliveryBlockedNoticePhrases(place: NoticePlace): Phrased {
  return phrased(
    "連絡先メールのアドレスに|メールを送れなくなったため、|お問い合わせの|受付を止めています。\n" +
      `${place === "preview" ? "「編集」の|" : ""}「contact」のタブで|別のアドレスに変更すると、|受付を再開します。`,
  );
}
export const deliveryBlockedNoticeText = (place: NoticePlace): string =>
  plain(deliveryBlockedNoticePhrases(place));

/** contact のタブの連絡先メールの行の状態(「登録済み」の代わり)。 */
export const DELIVERY_BLOCKED_STATUS = "送れません";

/** contact のタブの連絡先メールの行の補足。 */
export const DELIVERY_BLOCKED_NOTE_PHRASES = phrased(
  "このアドレスに|メールを送れなくなったため、|お問い合わせの|受付を止めています。\n" +
    "「変更」から|別のアドレスを登録すると、|受付を再開します。",
);
export const DELIVERY_BLOCKED_NOTE = plain(DELIVERY_BLOCKED_NOTE_PHRASES);

/** 止められている今のアドレスと同じアドレスで確認コードを求めたときの返り。 */
export const OTP_BLOCKED_ADDRESS_PHRASES = phrased(
  "このアドレスには|メールを送れなくなっているため、|確認コードを送信できません。\n" +
    "別のアドレスを入力してください。",
);
export const OTP_BLOCKED_ADDRESS_TEXT = plain(OTP_BLOCKED_ADDRESS_PHRASES);

/** 確認コードの段の「コードを再送」の下の文。 */
export const OTP_NOT_ARRIVING_HINT_PHRASES = phrased(
  "確認コードが届かない時は、|アドレスに|誤りが無いかをお確かめください。",
);
export const OTP_NOT_ARRIVING_HINT = plain(OTP_NOT_ARRIVING_HINT_PHRASES);

/** server action が返した文が、この表の文なら区切りを返す。知らない文は 1 つの塊のまま(折り返しはブラウザの既定)。 */
export function phrasesOf(text: string): Phrased {
  for (const p of [OTP_BLOCKED_ADDRESS_PHRASES]) {
    if (plain(p) === text) return p;
  }
  return [[text]];
}
