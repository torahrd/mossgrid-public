/**
 * 検証済みの連絡先メールの書込。
 *
 * `private.profile_contacts.contact_email` へ **新しいアドレスを書けるのは、OTP の検証に成功した後の
 * このサーバ経路だけ**。本人の RLS 経路は NULL にする(消す)ことしかできない
 * (migration 20261028000002 の policy `with check (... and contact_email is null)`)。
 *
 * - server-only。service_role の用途限定: `contact_email` 列の UPDATE だけ(列 GRANT も同じ)。
 * - 呼ぶのは `verifyContactEmailOTP`(owner.ts)と `verifySetupContactEmailOTP`(setup.ts)の 2 か所だけ。
 *   どちらも `verifyOTP` が返した `targetEmail` を渡す(入力欄の値は渡さない)。
 */

import "server-only";

import { createAdminClient } from "@/lib/supabase/server";

/**
 * OTP で検証済みのアドレスを `contact_email` へ書く。
 *
 * @param userId - 本人の auth.users.id(= profile_contacts.profile_id。`getUser()` の結果)。
 * @param email - `verifyOTP` が返した `targetEmail`。
 * @throws 書込に失敗した、または対象行が 1 行でないとき。
 */
export async function writeVerifiedContactEmail(userId: string, email: string): Promise<void> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .schema("private")
    .from("profile_contacts")
    .update({ contact_email: email })
    .eq("profile_id", userId)
    .select("profile_id");
  if (error !== null || data === null || data.length !== 1) {
    throw new Error("writeVerifiedContactEmail: profile_contacts UPDATE failed");
  }
}
