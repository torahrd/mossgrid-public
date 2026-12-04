/**
 * 本人の作家の状態の知らせの取得層(Server 専用)。
 *
 * `/[slug]/page.tsx` が **本人の時** 呼ぶ(訪問者・他人のセッションでは呼ばない)。本人 RLS 経路(`createClient()`)で、
 * `getUser()` の id の行から `account_state`・`deauthorized_at`・`restored_backup_at` を 1 回の SELECT で読む。
 * Service Role は使わない。他の問い合わせ(本人メニューの設定)とは別にして、列の無い DB でも
 * そちらを巻き込まない。
 *
 * 復元の後の知らせ(restored)だけは、状態が active で `restored_backup_at` が読める時に限り、
 * 閉じた印(`restore_notice_dismissed_backup_at`)の 1 列を 2 回目の SELECT で読む。1 回目の列を増やさないので、
 * 閉じた印の列がまだ無い DB でも、接続切れ・消える日の知らせは今までどおり出る(2 回目が error なら復元の後の知らせだけ出さない)。
 * 復元をしていない間(ふだん)の問い合わせは 1 回のまま。
 *
 * 失敗(セッションが無い・SELECT の error・行が無い)は null(知らせを出さず、今の画面に倒す)。
 */

import { createClient } from "@/lib/supabase/server";

import {
  needsDismissalRead,
  noticeFromRow,
  restoredNoticeFrom,
  type OwnerAccountNotice,
} from "./owner-account-notice";

export async function loadOwnerAccountNotice(): Promise<OwnerAccountNotice | null> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return null;

  const { data, error } = await supabase
    .schema("private")
    .from("profiles")
    .select("account_state, deauthorized_at, restored_backup_at")
    .eq("id", user.id)
    .maybeSingle();
  if (error !== null || data === null) return null;

  if (needsDismissalRead(data)) {
    const { data: dismissal, error: dismissalError } = await supabase
      .schema("private")
      .from("profiles")
      .select("restore_notice_dismissed_backup_at")
      .eq("id", user.id)
      .maybeSingle();
    if (dismissalError !== null || dismissal === null) return null;
    return restoredNoticeFrom(data.restored_backup_at, dismissal.restore_notice_dismissed_backup_at);
  }

  return noticeFromRow(data, new Date());
}
