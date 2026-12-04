/**
 * GET /api/ops/hold-check — 預かりの口(W19)。Google Cloud の Uptime check が 5 分ごとに、
 * `Authorization: Bearer <OPS_HEALTH_SECRET>` を HTTPS で送って叩く。
 *
 * 応答: `{"held"}` の値が `"ok"` か `"ng"`(数字は返さない)。ok で 200・ng で 503。
 * 合言葉が合わない・env が無い → 401。DB が読めない → 503 `{"error":"unavailable"}`。
 * 状態の口(health-check)と口を分けている理由: 預かりは外の者が増やせる件数で、状態の口に入れると、
 * その者が知らせを出しっぱなしにして、定期実行・ログイン・メールの異常の知らせを止められる(仕様 §21.3)。
 * 中身は `@/lib/ops/check-handler`(照合・snapshot・応答)と `@/lib/ops/health` の `judgeHold`(閾値は 1 か所)。
 */

import type { NextRequest, NextResponse } from "next/server";

import { runOpsCheck } from "@/lib/ops/check-handler";
import { judgeHold } from "@/lib/ops/health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return runOpsCheck(request, { route: "hold-check", judge: (snapshot) => judgeHold(snapshot) });
}
