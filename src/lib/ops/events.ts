/**
 * 監視のための件数の記録。`private.record_ops_event(kind)` を Service Role で呼んで、日 × 種類の件数を +1 する。
 *
 * 記録の失敗は、呼び出し元(callback・Contact・確認コード)の結果を変えない:
 * - rpc が `{ error }` を返す・例外を投げる・`OPS_EVENT_TIMEOUT_MS` 内に解決しない、のどれでも投げずに終わる。
 * - ログに出すのは種類の名前と PostgREST のコードだけ(SEC-2。メッセージ・値・ID は出さない)。
 *
 * 時間切れ(作業表 3 で実測): supabase-js の rpc は `.abortSignal(signal)` を持ち、信号が働くと `{ error }` で解決する。
 * 加えて `Promise.race` で打ち切るので、信号を見ない差し替え(テスト)でも待ち続けない。
 */

import "server-only";

import type { OpsEventKind } from "@/lib/ops/health";
import { createAdminClient } from "@/lib/supabase/server";

/** 記録を待つ上限(ミリ秒)。 */
export const OPS_EVENT_TIMEOUT_MS = 2000;

/**
 * 結果の種類を 1 つ数える。投げない・待たせすぎない。
 *
 * @param kind - 数える種類(11 種類のどれか)。
 */
export async function recordOpsEvent(kind: OpsEventKind): Promise<void> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = createAdminClient()
      .schema("private")
      .rpc("record_ops_event", { p_kind: kind })
      .abortSignal(controller.signal);
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve("timeout");
      }, OPS_EVENT_TIMEOUT_MS);
    });
    const result = await Promise.race([call, timeout]);
    if (result === "timeout") {
      console.error(`[ops/events] record timed out: kind=${kind}`);
    } else if (result.error !== null) {
      console.error(`[ops/events] record failed: kind=${kind} code=${result.error.code ?? "unknown"}`);
    }
  } catch {
    console.error(`[ops/events] record threw: kind=${kind}`);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
