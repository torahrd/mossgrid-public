// 作家の状態の知らせ(本人の画面だけ)の種類と、gallery の状態の決め方。
//
// クライアントへ渡すのは、種類と日付(日時)の文字列だけ(時刻の生の値・状態の列の値・閉じた印の値は渡さない)。
// 状態の列で 3 つの知らせは排他: reauth_required → 接続切れ、deauthorized → 消える日、active → 復元の後(閉じていなければ)。
// 知らせを足す時は、種類を 1 つ足し、`noticeFromRow` と `OwnerAccountNotice` の描き分けを足す。

import type { ProductsState } from "@/components/portfolio/ProductsView";

import { formatJstDateTime, parseTime } from "./jst-date";
import { purgeDisplayDate } from "./purge-date";
import type { PortfolioMedia } from "./works-page";

/** 本人に出す知らせ。 */
export type OwnerAccountNotice =
  | { kind: "reauth_required" }
  | { kind: "deauthorized"; purgeDate: string }
  | { kind: "restored"; backupAt: string };

/** 本人の行から読む 3 列(DB の値のまま)。 */
export interface AccountNoticeRow {
  account_state: string | null;
  deauthorized_at: string | null;
  restored_backup_at: string | null;
}

/**
 * 行から知らせを決める。reauth_required・deauthorized 以外、読めない値、deauthorized なのに時刻が
 * 読めない時は null(知らせを出さず、今の画面に倒す)。
 */
export function noticeFromRow(
  row: AccountNoticeRow | null | undefined,
  now: Date,
): OwnerAccountNotice | null {
  if (row === null || row === undefined) return null;
  if (row.account_state === "reauth_required") return { kind: "reauth_required" };
  if (row.account_state === "deauthorized") {
    const purgeDate = purgeDisplayDate(row.deauthorized_at, row.restored_backup_at, now);
    return purgeDate === null ? null : { kind: "deauthorized", purgeDate };
  }
  return null;
}

/**
 * 復元の後の知らせの、閉じた印を読む必要があるか。
 * 7・8b に当たらず(状態が active)、restored_backup_at が読める時だけ true(それ以外は閉じた印を読まない)。
 */
export function needsDismissalRead(row: AccountNoticeRow | null | undefined): boolean {
  if (row === null || row === undefined) return false;
  return row.account_state === "active" && parseTime(row.restored_backup_at) !== null;
}

/**
 * 復元の後の知らせ。閉じた印(閉じた時の restored_backup_at)が null か、restored_backup_at と別の時刻の時に返す
 * (復元し直した後はまた出る)。閉じた印が読めない時も返す(閉じていない側に倒す)。
 * restored_backup_at が読めない時は null(知らせを出さず、今の画面に倒す)。
 */
export function restoredNoticeFrom(
  restoredBackupAt: string | null | undefined,
  dismissedBackupAt: string | null | undefined,
): OwnerAccountNotice | null {
  const restored = parseTime(restoredBackupAt);
  if (restored === null) return null;
  if (parseTime(dismissedBackupAt) === restored) return null;
  return { kind: "restored", backupAt: formatJstDateTime(restored) };
}

/**
 * gallery の状態。作品が取れた時は知らせに関わらず作品。
 * 作品が取れない時は、本人で reauth_required の時だけ、「現在作品を更新中です」の代わりに reauth。
 * deauthorized・restored の知らせ(作品の欄の上)は別の部品が出し、下の欄は今のまま。
 */
export function galleryStateFor(
  media: PortfolioMedia,
  owner: boolean,
  notice: OwnerAccountNotice | null,
): ProductsState {
  if (media.kind === "ok") {
    return {
      kind: "ok",
      works: media.works,
      next: media.next,
      broken: media.broken,
      fetchedAt: media.fetchedAt,
      ageMs: media.ageMs,
    };
  }
  if (owner && notice?.kind === "reauth_required") return { kind: "reauth" };
  return { kind: "updating" };
}
