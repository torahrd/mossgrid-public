/**
 * Contact フォーム送信メールの文面生成(純粋。`_otp-core` の `buildOtpEmail` 同型)。
 *
 * spec §9 / §19.3:訪問者が送る Contact メールは **creator 宛**に Resend で送信し、
 * `replyTo` は訪問者メールにする(creator がそのまま返信できる)。本関数は件名・HTML を
 * 返すのみで I/O を持たない(送信は Server Action が Resend で行う)。
 *
 * セキュリティ:訪問者入力(氏名 / 件名 / 本文 / メール)を HTML へ埋め込むため、HTML
 * メタ文字を必ずエスケープする(メールクライアントでの HTML/markup インジェクション防止)。
 * 件名はテキストヘッダなので、HTML エスケープではなく制御文字(`\r`/`\n` 等)の**除去**で
 * ヘッダインジェクション(ヘッダ分割)を断つ(§12)。
 * SEC-2: 本関数はログ/例外を持たない純粋関数(値を console に出さない)。
 */

import { MAIL_SUBJECT_PREFIX } from "@/lib/contact/mail-subject";

/** `buildContactEmail` の入力(検証済みの訪問者入力)。 */
export interface ContactEmailInput {
  /** 訪問者氏名。 */
  name: string;
  /** 訪問者メールアドレス(返信先として本文にも明記)。 */
  email: string;
  /** 件名(メール subject の一部にも使う)。 */
  subject: string;
  /** 本文。 */
  body: string;
}

/** HTML メタ文字をエスケープする(`&`/`<`/`>`/`"`/`'`)。 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 本文の改行を `<br>` に変換する(エスケープ後に適用)。 */
function bodyToHtml(body: string): string {
  return escapeHtml(body).replace(/\r?\n/g, "<br>");
}

/**
 * メールヘッダ(subject)に使う文字列から制御文字を除去する。
 *
 * 件名はテキストヘッダなので、`\r`/`\n` 等の制御文字が残るとヘッダインジェクション
 * (ヘッダ分割)の理屈が立つ。エスケープ(HTML)ではなく**除去**で断つ(§12)。
 * 対象 = ASCII C0 制御文字(U+0000–U+001F)+ DEL(U+007F)。可視文字は subject に残す。
 */
function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "");
}

/** 日本時間(UTC+9。夏時間なし)に直した月・日・時・分。時は 0 で埋めず、分は 2 桁(例 9:05)。 */
function formatJstReceivedAt(receivedAt: Date): string {
  const jst = new Date(receivedAt.getTime() + 9 * 60 * 60 * 1000);
  const month = jst.getUTCMonth() + 1;
  const day = jst.getUTCDate();
  const hour = jst.getUTCHours();
  const minute = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${month} 月 ${day} 日 ${hour}:${minute}(日本時間)`;
}

/**
 * 預かって後から届けるメールの注記の HTML を返す(注記を足す 1 か所)。
 *
 * 1 つの段落に 2 文を `<br>` で改行して並べる。日時だけが変わり、訪問者の入力は含めない(固定の文と数字だけ)。
 * 返した HTML は `buildContactEmail` の第 2 引数へ渡り、1 文目の段落の直後に入る。
 *
 * @param receivedAt - 預かった日時(UTC の時刻)。日本時間に直して書く。
 */
export function heldDeliveryNoteHtml(receivedAt: Date): string {
  return `<p>${formatJstReceivedAt(receivedAt)}に受け付けたお問い合わせです。<br>1 日にお送りできる件数を超えたため、遅れてお届けしました。</p>`;
}

/**
 * Contact フォーム送信メール(creator 宛)の件名・HTML を生成する。
 *
 * 件名は訪問者の件名を `【MossGrid】 お問い合わせ: <件名>` の形で包む(先頭は `MAIL_SUBJECT_PREFIX`・制御文字は除去済)。
 * 本文には氏名・返信先メール・件名・本文を明記する(すべて HTML エスケープ済)。
 *
 * @param input - 検証済みの訪問者入力。
 * @param noteHtml - 1 文目の段落の直後に足す固定の HTML(預かった問い合わせの注記・既定は何も足さない)。
 * @returns Resend に渡す `{ subject, html }`。
 */
export function buildContactEmail(
  input: ContactEmailInput,
  noteHtml = "",
): { subject: string; html: string } {
  const subject = `${MAIL_SUBJECT_PREFIX} お問い合わせ: ${stripControlChars(input.subject)}`;

  const html = [
    `<p>ポートフォリオの Contact フォームからお問い合わせが届きました。</p>`,
    ...(noteHtml === "" ? [] : [noteHtml]),
    `<p><strong>お名前:</strong> ${escapeHtml(input.name)}</p>`,
    `<p><strong>メールアドレス:</strong> ${escapeHtml(input.email)}</p>`,
    `<p><strong>件名:</strong> ${escapeHtml(input.subject)}</p>`,
    `<hr>`,
    `<p>${bodyToHtml(input.body)}</p>`,
    `<hr>`,
    `<p style="font-size:12px;color:#888">この問い合わせに返信すると、送信者(${escapeHtml(input.email)})に直接届きます。</p>`,
  ].join("\n");

  return { subject, html };
}
