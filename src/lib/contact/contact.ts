/**
 * Contact フォームの入力検証(framework 非依存・Vitest 対象)。
 *
 * spec §9 / §19.3:訪問者 Contact フォームは 4 フィールド(氏名 / メールアドレス /
 * 件名 / 本文)。全必須・email 形式・各実用上限。
 *
 * fieldErrors キー = `name` / `email` / `subject` / `body`(UI が該当フィールド下に表示)。
 *
 * SEC-2(§12): 本モジュールは入力値をログ/例外に載せない(純粋関数で副作用なし)。
 */

/** `validateContactInput` の入力(訪問者が打った素の値)。 */
export interface ContactInput {
  name: string;
  email: string;
  subject: string;
  body: string;
}

/** `validateContactInput` の結果。失敗時はフィールド別 fieldErrors を返す。 */
export type ContactValidation =
  | { ok: true }
  | { ok: false; fieldErrors: Record<string, string> };

/**
 * 各フィールドの実用上限。trim 後の文字数で判定する。
 * - email 254 は RFC 5321 の実用上限に整合。
 */
export const CONTACT_LIMITS = {
  name: 100,
  email: 254,
  subject: 200,
  body: 5000,
} as const;

/**
 * email 形式の最小正規表現(空白なし・`@` 1 個・ドット付きドメイン)。
 * 訪問者 Contact(`isValidEmail`)と本人 OTP 経路(`isPlausibleEmail`)で共有し、
 * 退行防止のため文字列自体は不変とする。
 */
const EMAIL_FORMAT_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * email の形式検証(MVP 実用版)。
 *
 * 厳密な RFC 準拠ではなく、`local@domain.tld`(空白なし・`@` 1 個・ドット付きドメイン)を
 * 満たす最小チェック。最終的な到達性は double opt-in を持たない訪問者送信では担保しない
 * (Resend 送信先は creator であり訪問者メールは replyTo のみ)。
 */
function isValidEmail(email: string): boolean {
  // 空白を含まない / @ 1 個 / @ の後にドット付きドメイン。
  return EMAIL_FORMAT_RE.test(email);
}

/**
 * 本人 OTP 発行3経路(`requestSetupContactEmailOTP` / `requestContactEmailOTP` /
 * `requestAccountDeletionOTP` の verify_email 分岐)が core を呼ぶ前に用いる純粋述語。
 *
 * 訪問者 Contact({@link validateContactInput})と同一の 254 上限
 * ({@link CONTACT_LIMITS.email})+ 同一の形式正規表現を課し、両経路を統一する
 * (SEC-R-FIX M4)。長さ判定は形式判定より前
 * (`validateContactInput` と同順)。上限違反も形式不正も同じ `false` に畳む
 * (呼出側は既存どおり `validation_failed` を返す=挙動不変・新エラーコードなし)。
 *
 * 前後空白は呼出側で trim 済だが、防御的に trim 等値ガードを残す(従来挙動踏襲)。
 */
export function isPlausibleEmail(value: string): boolean {
  if (value !== value.trim()) return false;
  if (value.length > CONTACT_LIMITS.email) return false;
  return EMAIL_FORMAT_RE.test(value);
}

/**
 * Contact フォーム入力を検証する。
 *
 * - 4 フィールドすべて trim 後非空。
 * - email は形式検証(`isValidEmail`)。
 * - 各フィールド trim 後の長さが {@link CONTACT_LIMITS} 以下。
 *
 * @param input - 訪問者の素の入力。
 * @returns `{ok:true}` またはフィールド別 fieldErrors を伴う `{ok:false}`。
 */
export function validateContactInput(input: ContactInput): ContactValidation {
  const fieldErrors: Record<string, string> = {};

  const name = input.name.trim();
  const email = input.email.trim();
  const subject = input.subject.trim();
  const body = input.body.trim();

  if (name.length === 0) {
    fieldErrors.name = "お名前を入力してください。";
  } else if (name.length > CONTACT_LIMITS.name) {
    fieldErrors.name = `お名前は ${CONTACT_LIMITS.name} 文字以内で入力してください。`;
  }

  if (email.length === 0) {
    fieldErrors.email = "メールアドレスを入力してください。";
  } else if (email.length > CONTACT_LIMITS.email) {
    fieldErrors.email = `メールアドレスは ${CONTACT_LIMITS.email} 文字以内で入力してください。`;
  } else if (!isValidEmail(email)) {
    fieldErrors.email = "メールアドレスの形式が正しくありません。";
  }

  if (subject.length === 0) {
    fieldErrors.subject = "件名を入力してください。";
  } else if (subject.length > CONTACT_LIMITS.subject) {
    fieldErrors.subject = `件名は ${CONTACT_LIMITS.subject} 文字以内で入力してください。`;
  }

  if (body.length === 0) {
    fieldErrors.body = "本文を入力してください。";
  } else if (body.length > CONTACT_LIMITS.body) {
    fieldErrors.body = `本文は ${CONTACT_LIMITS.body} 文字以内で入力してください。`;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true };
}
