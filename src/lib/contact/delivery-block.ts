/**
 * 連絡先のアドレスにメールを送れなくなった印(`private.profile_contacts.delivery_blocked_at`)の読み。
 *
 * - server-only。service_role の用途限定: `delivery_blocked_at` の列の SELECT だけ(列 GRANT も同じ・migration
 *   `20261202020000_contact_delivery_block.sql` の 4)。`delivery_event_at` は読めない。
 * - 呼ぶのは訪問者の受付可否の判定 2 か所: `loadContactEnabled`(画面)と `submitContactForm`(送信の拒否)。
 * - `contact_email` とは別の SELECT で読む。同じ SELECT に足すと、migration が入る前の remote の DB(Preview・
 *   本番の日の migration の前)で列と権限が無く SELECT ごと落ち、送信が全部落ちる。
 * - 誤りと行なしは false(止め無し)に倒す。倒さないと、同じ時期に全作家のフォームが受付停止になるか、送信が全部落ちる。
 *   その裏で権限の行が落ちると黙って「止め無し」になるが、これは pgTAP と E2E の検査が落ちて知らせる。
 * - 時刻は返さない(真偽だけ)。SEC-2: アドレスも時刻も `console.*` に出さない。
 */

import "server-only";

import type { createAdminClient } from "@/lib/supabase/server";

/**
 * 作家の連絡先に止めの印が付いているかを返す。
 *
 * @param admin - `createAdminClient()` が返した client(request scoped。呼び出し側が作る)。
 * @param profileId - 作家の `private.profiles.id`(= `profile_contacts.profile_id`)。
 * @returns 印があれば true。印なし・行なし・読みの誤りは false。
 */
export async function readContactDeliveryBlocked(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .schema("private")
    .from("profile_contacts")
    .select("delivery_blocked_at")
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error !== null) return false;
  return typeof data?.delivery_blocked_at === "string";
}
