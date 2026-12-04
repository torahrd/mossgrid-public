/**
 * GET /api/ops/capacity-check — 長く続く物の口。Google Cloud の Uptime check が 15 分ごとに、
 * `Authorization: Bearer <OPS_HEALTH_SECRET>` を HTTPS で送って叩く。
 *
 * 応答: `{"token","resend","db"}` の各値が `"ok"` か `"ng"`。全 ok で 200・どれか ng で 503。
 * ng が数日〜数週間続く項目(token の期限接近・Resend の送信数・DB の容量)を、状態の口と分けて、
 * 長く続く ng が状態の異常のメールを止めないようにする。
 * 合言葉が合わない・env が無い → 401。DB が読めない → 503 `{"error":"unavailable"}`。
 */

import type { NextRequest, NextResponse } from "next/server";

import { runOpsCheck } from "@/lib/ops/check-handler";
import { judgeCapacity } from "@/lib/ops/health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return runOpsCheck(request, { route: "capacity-check", judge: (snapshot) => judgeCapacity(snapshot) });
}
