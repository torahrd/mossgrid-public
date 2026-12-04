/**
 * 監視の口 3 つ(`/api/ops/health-check`・`/api/ops/capacity-check`・`/api/ops/hold-check`)の共通の処理。
 * Google Cloud の Uptime check が 15 分ごとに `Authorization: Bearer <OPS_HEALTH_SECRET>` を HTTPS で送って叩く。
 *
 * 流れ:
 *   1. 合言葉の照合: `Authorization` と `Bearer <OPS_HEALTH_SECRET>` をそれぞれ SHA-256 にして `timingSafeEqual`。
 *      env が無い・形が違う場合も、合わない場合と同じ 401(設定の有無を外に示さない)。合う前は DB に触らず、何もログに出さない。
 *   2. Service Role で `private.ops_health_snapshot()`(hold-check は `private.contact_hold_snapshot()`)を呼ぶ(`OPS_RPC_TIMEOUT_MS` で打ち切る)。
 *      読めない・形が違う・時間切れ → 503 `{"error":"unavailable"}`。
 *   3. 口ごとの判定(純粋関数)で、項目ごとの ok / ng を出す。全 ok で 200・どれか ng で 503。
 *
 * 要求から読むのは `Authorization` ヘッダーだけ(クエリ・本文・ほかのヘッダーは読まない)。
 * 応答は `no-store`。SEC-2: 応答・ログに合言葉・数字・時刻・名前・エラーの原文を出さない。
 * 合言葉が合った後に DB が読めないときだけ、固定の語と PostgREST のコードを 1 行出す(原因の種類を運営者が見るため)。
 * SSRF: 外への発信は無い(DB の rpc だけ)。
 */

import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { getOpsEnv } from "@/lib/env";
import {
  OPS_RPC_TIMEOUT_MS,
  parseHoldSnapshot,
  parseSnapshot,
  type CheckValue,
  type HealthSnapshot,
  type HoldSnapshot,
} from "@/lib/ops/health";
import { createAdminClient } from "@/lib/supabase/server";

/** 状態の口・長く続く物の口(`ops_health_snapshot()` を読む)。 */
export interface HealthCheckSpec {
  /** ログの見出しに使う口の名前。 */
  route: "health-check" | "capacity-check";
  /** snapshot から項目ごとの ok / ng を出す純粋関数。 */
  judge: (snapshot: HealthSnapshot) => Record<string, CheckValue>;
}

/** 預かりの口(`contact_hold_snapshot()` を読む)。 */
export interface HoldCheckSpec {
  route: "hold-check";
  judge: (snapshot: HoldSnapshot) => Record<string, CheckValue>;
}

export type OpsCheckSpec = HealthCheckSpec | HoldCheckSpec;

export function json(body: Record<string, string>, status: number): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** SHA-256 にそろえてから比べる(長さが常に 32 バイトで `timingSafeEqual` が投げない)。 */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * 合言葉の照合。`Authorization: Bearer <OPS_HEALTH_SECRET>` と一致するときだけ true。env が無い・形が違うときも false
 * (設定の有無を外に示さない)。合う前は DB に触らず、何もログに出さない。配送の口(`/api/ops/deliver-held`)も使う。
 */
export function isOpsAuthorized(request: NextRequest): boolean {
  const opsEnv = getOpsEnv();
  const given = request.headers.get("authorization") ?? "";
  return opsEnv !== null && sameSecret(given, `Bearer ${opsEnv.OPS_HEALTH_SECRET}`);
}

/** `call` が `OPS_RPC_TIMEOUT_MS` 内に解決しなければ `"timeout"` を返す(投げない)。 */
async function withTimeout<T>(call: PromiseLike<T>): Promise<T | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), OPS_RPC_TIMEOUT_MS);
  });
  try {
    return await Promise.race([call, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** snapshot を読む。読めない・形が違う・時間切れの場合は null。 */
async function readSnapshot<S>(
  route: OpsCheckSpec["route"],
  rpcName: "ops_health_snapshot" | "contact_hold_snapshot",
  parse: (raw: unknown) => S | null,
): Promise<S | null> {
  try {
    const result = await withTimeout(createAdminClient().schema("private").rpc(rpcName));
    if (result === "timeout") {
      console.error(`[ops/${route}] snapshot timed out`);
      return null;
    }
    const { data, error } = result;
    if (error !== null) {
      console.error(`[ops/${route}] snapshot failed: code=${error.code ?? "unknown"}`);
      return null;
    }
    const parsed = parse(data);
    if (parsed === null) console.error(`[ops/${route}] snapshot shape invalid`);
    return parsed;
  } catch {
    console.error(`[ops/${route}] snapshot threw`);
    return null;
  }
}

export async function runOpsCheck(request: NextRequest, spec: OpsCheckSpec): Promise<NextResponse> {
  // 1. 合言葉。env が無い・形が違うときも 401(`Bearer undefined` を通さない)。
  if (!isOpsAuthorized(request)) return json({ error: "unauthorized" }, 401);

  // 2. snapshot と 3. 判定。
  let result: Record<string, CheckValue>;
  if (spec.route === "hold-check") {
    const snapshot = await readSnapshot(spec.route, "contact_hold_snapshot", parseHoldSnapshot);
    if (snapshot === null) return json({ error: "unavailable" }, 503);
    result = spec.judge(snapshot);
  } else {
    const snapshot = await readSnapshot(spec.route, "ops_health_snapshot", parseSnapshot);
    if (snapshot === null) return json({ error: "unavailable" }, 503);
    result = spec.judge(snapshot);
  }
  const allOk = Object.values(result).every((v) => v === "ok");
  return json(result, allOk ? 200 : 503);
}
