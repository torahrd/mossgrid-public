/**
 * GET /api/ops/health-check — 状態の口。Google Cloud の Uptime check が 15 分ごとに、
 * `Authorization: Bearer <OPS_HEALTH_SECRET>` を HTTPS で送って叩く。
 *
 * 応答: `{"cron","login","mail","turnstile"}` の各値が `"ok"` か `"ng"`。全 ok で 200・どれか ng で 503。
 * 合言葉が合わない・env が無い → 401。DB が読めない → 503 `{"error":"unavailable"}`。
 * 中身は `@/lib/ops/check-handler`(照合・snapshot・応答)と `@/lib/ops/health` の `judgeHealth`(閾値は 1 か所)。
 */

import type { NextRequest, NextResponse } from "next/server";

import { runOpsCheck } from "@/lib/ops/check-handler";
import { judgeHealth } from "@/lib/ops/health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return runOpsCheck(request, { route: "health-check", judge: (snapshot) => judgeHealth(snapshot) });
}
