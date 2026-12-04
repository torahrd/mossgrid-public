/**
 * POST /api/ops/deliver-held — 預かった問い合わせの配送の口(W19・案 1)。
 * Google Cloud の Uptime check「mossgrid の預かりの配送」が 15 分ごとに、
 * `Authorization: Bearer <OPS_HEALTH_SECRET>` を HTTPS で POST して呼ぶ(DB の pg_net から自分の口を呼ぶ形は採らない)。
 *
 * 合言葉は監視の口と同じ `OPS_HEALTH_SECRET`(新しい env を足さない)。合わない・env なし → 401(本文なし・DB に触らない)。
 * 応答は 200 `{"ok":true}`・401・500 の本文なし、のどれかだけ。例外の文・ID・宛先・件数を載せない。
 * GET など POST 以外は、この route が export しないので Next.js が 405 を返す(物を変える口を GET で受けない)。
 * 中身は `@/lib/contact/deliver-held`。
 */

import { NextResponse, type NextRequest } from "next/server";

import { deliverHeldContacts } from "@/lib/contact/deliver-held";
import { isOpsAuthorized } from "@/lib/ops/check-handler";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isOpsAuthorized(request)) return new NextResponse(null, { status: 401, headers: NO_STORE });
  const result = await deliverHeldContacts();
  if (result === "error") return new NextResponse(null, { status: 500, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
}
