/**
 * `/deletion-status` のステータス判定層(Server 専用・anon 経路の Meta callback 用)。
 *
 * spec §10 / §19.3 / §19.6:Meta の Data Deletion callback が案内する URL
 * `…/deletion-status?code=<confirmation_code>` を creator(または Meta)が開いた際のステータス表示。
 *
 * 経路(§2):台帳 `private.deletion_requests`(完全閉鎖)を `createAdminClient()`(Service Role)で
 * confirmation_code 主キー引きする。**本人 DB セッションには一切触れない**(anon 経路。Meta 経由 =
 * cookie 非依存)。読む列は `outcome` だけ(`deleted_asid` は画面の経路に載せない)。
 *
 * 判定(§19.6):
 * - code 無し / uuid の形でない → `unknown`(DB に投げない。uuid 列への非 uuid は 22P02)。
 * - 行なし(30 日超・出鱈目)→ `unknown`(削除済かは断定しない)。
 * - outcome `deleted` / `not_found` → `deleted`。`superseded` → {@link SUPERSEDED_STATUS}。
 * - outcome `removed`(profiles が消えたとき trigger が書く行。退会・purge・巻き戻しなど全経路・migration
 *   20261125000000)→ `unknown`。code は外に出さない(復元後の再削除の一覧のための行で、画面の対象ではない)。
 * - 想定外の outcome → `unknown`。
 * - 旧 URL 形式の `?id=` は読まない(ASID で状態を照会できない)。
 *
 * SEC-2:検索値(code)を log/例外 message に載せない。
 */

import { createAdminClient } from "@/lib/supabase/server";

/** ステータス 3 値。 */
export type DeletionStatus = "deleted" | "pending" | "unknown";

/**
 * outcome `superseded`(H6 の照合で消さなかった要求)の写し先。
 * 画面は deleted と同じ。
 * 新しい状態(completed)は足さない。
 */
export const SUPERSEDED_STATUS: DeletionStatus = "deleted";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 台帳の outcome → 画面の状態(全域)。 */
function mapOutcome(outcome: string): DeletionStatus {
  switch (outcome) {
    case "deleted":
    case "not_found":
      return "deleted";
    case "superseded":
      return SUPERSEDED_STATUS;
    case "removed":
      // 再削除の一覧のための行(code は外に出さない)。画面は「見つかりません」と同じ。
      return "unknown";
    default:
      return "unknown";
  }
}

/**
 * confirmation_code(`?code=`)から削除要求の状態を判定する。
 *
 * @param code - クエリ `?code=<uuid>`(`searchParams` 由来。未指定は null/undefined)。
 */
export async function loadDeletionStatus(
  code: string | null | undefined,
): Promise<DeletionStatus> {
  const value = (code ?? "").trim();
  if (!UUID_RE.test(value)) {
    return "unknown";
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .schema("private")
    .from("deletion_requests")
    .select("outcome")
    .eq("confirmation_code", value)
    .maybeSingle();

  if (error !== null) {
    // 想定外(DB 障害)。SEC-2: code は message に載せない。
    throw new Error("loadDeletionStatus: failed to query deletion_requests");
  }

  return data === null ? "unknown" : mapOutcome(data.outcome);
}
