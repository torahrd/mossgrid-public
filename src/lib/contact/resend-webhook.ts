/**
 * Resend の窓口(Webhook)の受け口の処理。`POST /api/resend-webhook` の中身。
 * Resend が、止めたアドレス(永続の不達・迷惑メールの報告・手で足した物)と、止めた宛先へ送ろうとした時に送る知らせを受けて、
 * 作家の連絡先に「届いていない」印を付ける・外す。
 *
 * 処理の順(fail-closed):
 *   1. 秘密(`RESEND_WEBHOOK_SECRET`)が無い・形が違う → 400。DB にも検証にも進まない(設定の有無を外に示さない)。
 *   2. `svix-id`・`svix-timestamp`・`svix-signature` のどれかが無い → 400。
 *   3. 生の本体(`request.text()`)を Resend の SDK の `webhooks.verify` で検証する。投げたら 400
 *      (署名・本体・`svix-id` の改変と、時刻の窓 5 分の外はここで弾かれる)。
 *   4. 通った本体を Zod で読む。`suppression.added`・`email.suppressed` は止め・`suppression.removed` は外し。
 *      ほかの type は 200 で何もしない(Resend に送り直させない)。3 種なのに形が合わなければ 400(黙って捨てない)。
 *   5. Service Role で `private.apply_resend_delivery_event` を呼ぶ。error → 500(Resend が送り直す)。
 *      `applied`・`no_match` → 200。順序の検査(署名された `created_at`)は DB の関数が持つ。
 *
 * SEC-2: 応答・ログにアドレス・本体・署名・秘密を出さない。ログは type と結果の語だけ。
 * SSRF: 外への発信は無い(検証は手元の計算・DB は rpc だけ)。
 */

import "server-only";

import { Resend } from "resend";
import { z } from "zod";

import { env, getResendWebhookEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";

/** 受け口が差し替えられる部品(Vitest は検証を差し替えず、本物の SDK を渡す)。 */
export interface ResendWebhookDeps {
  /** 署名の秘密。無い・形が違うときは null。 */
  getSecret: () => string | null;
  /** 署名を検証して、通った本体(JSON を読んだ物)を返す。通らなければ投げる。 */
  verify: (input: {
    payload: string;
    headers: { id: string; timestamp: string; signature: string };
    webhookSecret: string;
  }) => unknown;
  /** DB の関数を呼ぶ。返りの語は `applied` / `no_match`・失敗は `error`。 */
  apply: (args: { blocked: boolean; emails: string[]; eventAt: string }) => Promise<"applied" | "no_match" | "error">;
}

const emailSchema = z.string().min(1).max(320);
const createdAtSchema = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "created_at");

const suppressionSchema = z.object({
  type: z.enum(["suppression.added", "suppression.removed"]),
  created_at: createdAtSchema,
  data: z.object({ email: emailSchema }),
});

const emailSuppressedSchema = z.object({
  type: z.literal("email.suppressed"),
  created_at: createdAtSchema,
  data: z.object({ to: z.array(emailSchema).min(1) }),
});

const typeOnlySchema = z.object({ type: z.string() });

function json(body: Record<string, unknown>, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

const BAD_REQUEST = (): Response => json({ error: "bad_request" }, 400);

export async function handleResendWebhook(request: Request, deps: ResendWebhookDeps): Promise<Response> {
  // 1. 秘密。
  const webhookSecret = deps.getSecret();
  if (webhookSecret === null) return BAD_REQUEST();

  // 2. ヘッダ。
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  if (id === null || timestamp === null || signature === null || id === "" || timestamp === "" || signature === "") {
    return BAD_REQUEST();
  }

  // 3. 検証(生の本体の文字列で行う)。
  let verified: unknown;
  try {
    const payload = await request.text();
    verified = deps.verify({ payload, headers: { id, timestamp, signature }, webhookSecret });
  } catch {
    console.error("[resend-webhook] verification failed");
    return BAD_REQUEST();
  }

  // 4. 本体を読む。
  const kind = typeOnlySchema.safeParse(verified);
  if (!kind.success) return BAD_REQUEST();
  const type = kind.data.type;

  let blocked: boolean;
  let emails: string[];
  let eventAt: string;
  if (type === "suppression.added" || type === "suppression.removed") {
    const parsed = suppressionSchema.safeParse(verified);
    if (!parsed.success) {
      console.error(`[resend-webhook] ${type} shape invalid`);
      return BAD_REQUEST();
    }
    blocked = parsed.data.type === "suppression.added";
    emails = [parsed.data.data.email];
    eventAt = new Date(parsed.data.created_at).toISOString();
  } else if (type === "email.suppressed") {
    const parsed = emailSuppressedSchema.safeParse(verified);
    if (!parsed.success) {
      console.error(`[resend-webhook] ${type} shape invalid`);
      return BAD_REQUEST();
    }
    blocked = true;
    emails = parsed.data.data.to;
    eventAt = new Date(parsed.data.created_at).toISOString();
  } else {
    // 窓口に登録していない種類・将来足される種類。送り直させないよう 200 で受ける。
    return json({ ok: true }, 200);
  }

  // 5. DB。
  const result = await deps.apply({ blocked, emails, eventAt });
  if (result === "error") {
    console.error(`[resend-webhook] ${type} apply failed`);
    return json({ error: "unavailable" }, 500);
  }
  console.info(`[resend-webhook] ${type} ${result}`);
  return json({ ok: true }, 200);
}

/** 本番の部品。client は要求ごとに作る(module scope に置かない)。 */
export function defaultResendWebhookDeps(): ResendWebhookDeps {
  return {
    getSecret: () => getResendWebhookEnv()?.RESEND_WEBHOOK_SECRET ?? null,
    verify: (input) => new Resend(env.RESEND_API_KEY).webhooks.verify(input),
    apply: async ({ blocked, emails, eventAt }) => {
      try {
        const { data, error } = await createAdminClient()
          .schema("private")
          .rpc("apply_resend_delivery_event", { p_blocked: blocked, p_emails: emails, p_event_at: eventAt });
        if (error !== null) return "error";
        return data === "applied" || data === "no_match" ? data : "error";
      } catch {
        return "error";
      }
    },
  };
}
