/**
 * POST /api/resend-webhook — Resend の窓口。止めたアドレスの知らせ(`suppression.added`・`suppression.removed`・
 * `email.suppressed`)を受けて、作家の連絡先に「届いていない」印を付ける・外す。
 *
 * 署名(`svix-id`・`svix-timestamp`・`svix-signature`)を Resend の SDK で検証してから DB に触れる。
 * 秘密が無い・署名が合わない・形が違う → 400。DB が書けない → 500(Resend が送り直す)。それ以外 → 200。
 * 中身は `@/lib/contact/resend-webhook`。
 */

import { defaultResendWebhookDeps, handleResendWebhook } from "@/lib/contact/resend-webhook";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return handleResendWebhook(request, defaultResendWebhookDeps());
}
