/**
 * 公開ページの URL(`url_slug`)の欄の文言を 1 か所に持つ(初期設定の画面・「URL を変更」の窓・Server Action が同じ文を使う)。
 *
 * 画面では URL を指す別の語を使わず、欄全体を「URL」と呼ぶ。列名・変数名(`url_slug`・`slug`)は変えない。
 * 純関数と定数だけ(client と server のどちらからも読める。env は読まず、host は呼ぶ側が渡す)。
 */

import { normalizeSlug, validateSlugFormat, type SlugFormatReason } from "@/lib/setup/slug";

/** 初期設定の画面の欄の名前。 */
export const SETUP_URL_FIELD_LABEL = "公開ページの URL";
/** 初期設定の画面の見出しの下の文。 */
export const SETUP_URL_SUB = "公開ページの URL と名前を決めます。あとから変更できます。";
/** 名前(日本語)の欄の名前(初期設定と、作家画面の about)。 */
export const NAME_FIELD_LABEL = "名前(日本語)";
/** 名前(日本語)が空の時の文。 */
export const NAME_REQUIRED_MESSAGE = "名前(日本語)を入力してください。";
/** 「URL を変更」の窓の欄の名前。 */
export const CHANGE_URL_FIELD_LABEL = "新しい URL";
/** 使用済み(conflict)の文。 */
export const URL_TAKEN_MESSAGE = "この URL は使用されています。別の URL をお試しください。";
/** 形式の誤りで、理由の文が無いときの予備の文。 */
export const URL_FORMAT_FALLBACK_MESSAGE = "URL の形式を確認してください。";

/** ローカル形式検証 → status 文言(✕ 始まり = bad / ○ 始まり = ok。Field が記号で色分け)。 */
export function slugStatusText(raw: string): string {
  const result = validateSlugFormat(normalizeSlug(raw));
  if (result.ok) return "○ 利用可能な形式です";
  switch (result.reason) {
    case "empty":
      return "✕ URL を入力してください";
    case "length":
      return "✕ 3〜30 文字で入力してください";
    case "charset":
      return "✕ 英小文字・数字・「.」「_」のみ使用できます";
    case "edge":
      return "✕ 先頭と末尾は英字または数字にしてください";
    case "repeat":
      return "✕ 「.」「_」は連続して使えません";
  }
}

/**
 * 形式の誤りの理由 → Server Action が返す fieldErrors の文(入力値は載せない)。
 * 長さの文だけ、欄の左に出ている `<host>/` の後ろ、と言い表す(host は呼ぶ側が公開 URL から作って渡す)。
 */
export function slugErrorMessages(host: string): Record<SlugFormatReason, string> {
  return {
    empty: "URL を入力してください。",
    length: `${host}/ の後ろは 3〜30 文字で入力してください。`,
    charset: "使用できるのは英小文字・数字・「.」「_」のみです。",
    edge: "先頭と末尾は英字または数字にしてください。",
    repeat: "「.」「_」を連続して使うことはできません。",
  };
}
