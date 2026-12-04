// `/deletion-status`(spec §10 / §19.3 / §19.6)。Server Component。
//
// Meta の Data Deletion callback が案内する `…/deletion-status?code=<confirmation_code>` の
// ステータス表示。anon 経路(Service Role で台帳を code 引き・本人 DB 非接触)。台帳の照会は
// リアルタイムなので動的固定。?code= 無し/不正/行なしは「削除リクエストが見つかりません」を表示
// (LP リダイレクトではない)。旧 URL 形式の `?id=` は読まない。
//
// 意匠は規約/404 系 slim 準拠の仮実装(DeletionStatusView)。Phase 2 で Claude Design 出力に差替。

import type { Metadata } from "next";

import { DeletionStatusView } from "@/components/anon/DeletionStatusView";
import { loadDeletionStatus } from "@/lib/portfolio/load-deletion-status";

// `?code=<confirmation_code>` 付き URL を検索に索引させない。robots.txt の Disallow にしないのは、
// crawler が noindex を読めず URL だけ索引に残りうるため。
export const metadata: Metadata = { robots: { index: false } };

// 台帳のリアルタイム照会のため動的固定(キャッシュしない)。
export const dynamic = "force-dynamic";

export default async function DeletionStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  // 配列(?code=a&code=b)は不正クエリ扱い → 文字列でなければ undefined に畳む。
  const status = await loadDeletionStatus(
    typeof code === "string" ? code : undefined,
  );
  return <DeletionStatusView status={status} />;
}
