/**
 * Contact 画面 `/[slug]/contact` の公開可否取得(Server 専用)。
 *
 * アクセスパス(§2 / §3):公開トグル `is_contact_form_enabled` は公開列であり、anon 経路
 * (`createClient()`)で `profiles_public` VIEW から取得できる(`load-portfolio.ts` の
 * `loadPortfolioHeader` と同じ anon パターン)。slug 行が無ければ null(= 存在しない slug、
 * 呼出側で notFound())。
 *
 * 受付可否は 1 つの真偽: 公開 ON(VIEW の `is_contact_form_enabled`)かつ止めの印が無い。
 * 止めの印(`delivery_blocked_at`)は anon に出さず、公開 ON のときだけサーバが service_role で読む
 * (`readContactDeliveryBlocked`。公開のページで service_role を使う先例は `load-portfolio.ts`)。
 * `is_contact_form_enabled` は書き換えない: 止めが外れた次の表示からフォームに戻る。
 *
 * SEC-2(§12):本層は token / 秘匿に触れない(公開 VIEW の boolean 列と、止めの印の真偽だけ)。
 */

import "server-only";

import { readContactDeliveryBlocked } from "@/lib/contact/delivery-block";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * slug の Contact フォーム公開可否を取得する。
 *
 * anon 経路で `profiles_public.is_contact_form_enabled` を SELECT する。true のときだけ、service_role で
 * `private.profiles.id` を slug から引き、止めの印があれば false を返す。`id` の読みの誤り・行なしは VIEW の値のまま
 * (止め無しに倒す。migration の前の remote の DB で全作家のフォームを止めないため)。VIEW が false のときは admin を作らない。
 *
 * @param slug - URL slug。
 * @returns 受け付けているなら true / 受付停止(公開 OFF または止めの印)なら false。slug 行が無ければ null。
 *   VIEW の boolean は nullable 型だが schema は not null default false ゆえ、
 *   防御的に null は false へ畳む。
 */
export async function loadContactEnabled(slug: string): Promise<boolean | null> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("profiles_public")
    .select("is_contact_form_enabled")
    .eq("url_slug", slug)
    .maybeSingle();

  if (data === null) return null;
  const enabled = data.is_contact_form_enabled ?? false;
  if (!enabled) return false;

  const admin = createAdminClient();
  const { data: profile, error } = await admin
    .schema("private")
    .from("profiles")
    .select("id")
    .eq("url_slug", slug)
    .maybeSingle();
  if (error !== null || profile === null) return true;
  return !(await readContactDeliveryBlocked(admin, profile.id));
}
