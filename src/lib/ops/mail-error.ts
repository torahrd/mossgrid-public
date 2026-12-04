/**
 * Resend の送信の失敗のうち、監視の「メールの送信の失敗」に数えない物を見分ける純粋関数。
 *
 * 数えない(外の者が増やせる・知らせても運営者が直せない物):
 * - 429 `rate_limit_exceeded`(Resend の速さの上限。公式は 1 チームあたり 1 秒 10 要求)。問い合わせを同時に送れば当たる。
 * - 422(入力の不正の群)。こちらの検査を通り Resend が断るアドレスがあれば、繰り返せる。
 * - 400(項目の誤り)。ただし本文が「API key is invalid」で始まる 400 は鍵の誤りなので数える(公式 errors.md。
 *   鍵の値が鍵として正しくないときは、送信の窓口も 400 を返す)。本文の頭で見るのは、利用者の入力の値が本文に
 *   入っても鍵の誤りと見分けないため。Resend が文言を変えたときは、400 をすべて数えない形に戻るだけ。
 *
 * 数える: 上の 3 つ以外の `error`(5xx・401・403・429 の 1 日 / 月の上限超え `daily_quota_exceeded`・
 * `monthly_quota_exceeded` など)と、`send` が投げた例外(呼び出し側が数える)。
 * 公式の原文: https://resend.com/docs/api-reference/rate-limit.md・errors.md。SDK の型は `statusCode: number | null`。
 *
 * 利用者に見える結果(`external_service_failed`)は変えない。変わるのは失敗の件数を足すかどうかだけ。
 */

/** Resend SDK の `error` のうち、分けに使う欄だけ。 */
export interface MailErrorLike {
  name?: string;
  statusCode?: number | null;
  message?: string;
}

/** true = 失敗の件数に足さない。 */
export function isUncountedMailFailure(error: MailErrorLike): boolean {
  const keyError = error.statusCode === 400 && /^API key is invalid/i.test(error.message ?? "");
  return error.name === "rate_limit_exceeded" || error.statusCode === 422 || (error.statusCode === 400 && !keyError);
}

/**
 * true = Resend の 1 日・月の送信の枠切れ(429 の `daily_quota_exceeded`・`monthly_quota_exceeded`)。
 * 速さの上限(`rate_limit_exceeded`)・422・5xx・通信の失敗は false(W19: 枠切れの問い合わせだけを預かりに回す)。
 *
 * Resend の SDK(6.21.0)は、API が返した JSON の `{ name, statusCode, message }` をそのまま `error` に入れる
 * (`fetchRequest` の `JSON.parse` の結果)。`name` が枠切れの名前なら true。公式の原文: https://resend.com/docs/api-reference/errors.md。
 */
export function isQuotaExceeded(error: MailErrorLike): boolean {
  return (
    (error.statusCode === 429 || error.statusCode === null || error.statusCode === undefined) &&
    (error.name === "daily_quota_exceeded" || error.name === "monthly_quota_exceeded")
  );
}

/**
 * true = その 1 通の中身が原因の失敗(422・鍵の誤りでない 400)。ほかの行は送れる見込みがある。
 * W19 の配送は、これだけはその行を後回しにして次の行へ進み、ほかの失敗ではその回を打ち切る。
 */
export function isPerMessageMailFailure(error: MailErrorLike): boolean {
  const keyError = error.statusCode === 400 && /^API key is invalid/i.test(error.message ?? "");
  return error.statusCode === 422 || (error.statusCode === 400 && !keyError);
}
