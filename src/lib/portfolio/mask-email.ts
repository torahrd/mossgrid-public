/**
 * 連絡先メールのサーバ側マスク化(B9)。
 *
 * 本人の自データであっても最小開示の精神を保ち、UI には全文を渡さない(SEC-2 整合)。
 * `load-owner-settings` が本人の `contact_email` を本関数でマスクし、Contact 設定モーダルの
 * RegisteredRow は **マスク済み文字列のみ**を受け取る(全文・OTP・token は戻り値/log に載せない)。
 *
 * 仕様: `先頭1文字 + "****@" + ドメイン`(例 `ritsu@example.com` → `r****@example.com`)。
 * 防御(ローカル部やドメインが欠ける異常値でも壊さない):
 * - `@` が無い / 末尾が `@` でドメイン無し → `null`(マスク不能 = 表示しない)。
 * - ローカル部が空(`@example.com`)→ `null`。
 * - 先頭1文字のみのローカル部(`a@example.com`)でも `a****@example.com`(先頭は常に開示 1 文字)。
 */
export function maskEmail(email: string | null | undefined): string | null {
  if (email == null) return null;
  const trimmed = email.trim();
  if (trimmed.length === 0) return null;

  const at = trimmed.indexOf("@");
  // `@` 無し / 先頭が `@`(ローカル部空)/ `@` が末尾(ドメイン空)はマスク不能。
  if (at <= 0 || at === trimmed.length - 1) return null;

  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  // ドメインに `@` が再度含まれる等の異常はマスク不能(防御)。
  if (domain.includes("@")) return null;

  const first = local.charAt(0);
  return `${first}****@${domain}`;
}
