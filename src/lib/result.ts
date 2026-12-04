/**
 * Server Action / Route Handler 共通の結果型(docs/specification.md §6 正本転記)。
 *
 * 全 Server Action は `'use server'` で戻り値 `ActionResult<T, E>` を返す。
 * - 想定内エラー(認可・バリデーション・外部失敗・衝突など)は `{ok:false,...}` を return。
 * - 想定外例外(DB 接続不能・バグ)は throw して `error.tsx` を発火させる(§6)。
 * - `redirect()` を呼ぶ Action は Output 型 `never`(redirect が例外を投げるため)。
 *
 * 本ファイルは spec §6 の型・エラーコードを発明せず転記する。
 */

/**
 * エラーコード 15 種ちょうど(spec §6 L276 正本)。
 *
 * - `validation_failed`: `fieldErrors` を同梱しうる。
 * - `turnstile_failed`: `submitContactForm` 専用。
 */
export type ErrorCode =
  | "auth_required"
  | "forbidden"
  | "not_found"
  | "validation_failed"
  | "rate_limited"
  | "external_service_failed"
  | "conflict"
  | "otp_invalid"
  | "otp_expired"
  | "otp_too_many_attempts"
  | "otp_no_pending"
  | "contact_email_required"
  | "contact_form_enabled"
  | "unexpected"
  | "turnstile_failed";

/**
 * Server Action / Route Handler の判別可能な結果型(spec §6 L271-273)。
 *
 * @typeParam T - 成功時に返すデータの型。
 * @typeParam E - 失敗時のエラーコード。既定は全 15 種からなる {@link ErrorCode}。
 *   個別 Action が返しうるコードを絞る場合は `ErrorCode` の部分集合を渡す。
 */
export type ActionResult<T, E extends ErrorCode = ErrorCode> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: E;
      message?: string;
      fieldErrors?: Record<string, string>;
    };

/**
 * 成功 `ActionResult` を生成する純粋ヘルパ。
 *
 * @param data - 成功データ。
 * @returns `{ ok: true, data }`。
 */
export function ok<T>(data: T): ActionResult<T, never> {
  return { ok: true, data };
}

/**
 * 失敗 `ActionResult` を生成する純粋ヘルパ。
 *
 * @param error - エラーコード。
 * @param details - 任意の `message` / `fieldErrors`。指定キーのみ結果に含める。
 * @returns `{ ok: false, error, ... }`。
 */
export function err<E extends ErrorCode>(
  error: E,
  details?: { message?: string; fieldErrors?: Record<string, string> },
): ActionResult<never, E> {
  const result: { ok: false; error: E; message?: string; fieldErrors?: Record<string, string> } = {
    ok: false,
    error,
  };
  if (details?.message !== undefined) result.message = details.message;
  if (details?.fieldErrors !== undefined) result.fieldErrors = details.fieldErrors;
  return result;
}
