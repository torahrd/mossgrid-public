/**
 * 預かった問い合わせを作家へメールで届ける(W19・案 1)。
 * Google Cloud の Uptime check が `POST /api/ops/deliver-held` を 15 分ごとに呼び、その口がここを 1 回走らせる(DB は発信しない)。
 *
 * 1 回の呼び出しで、最大 `DELIVER_MAX_PER_RUN` 通・始めてから `DELIVER_TIME_BUDGET_MS` を過ぎたら次を取らない(check の時間切れの内に返す)。
 * 流れ(1 通ごと):
 *   1. `private.claim_held_contact_message` で 1 件取る(DB が、前の UTC の日までに預かった行・作家の連絡先メールがある行・
 *      作家の 1 日の上限と全体・月の枠の内・直近 55 分に取っていない行から、その日に送った数が少ない作家の最古を選び、枠を 1 取る)。無ければ終わり。
 *   2. 今と同じ `buildContactEmail`(`heldDeliveryNoteHtml` の注記を 1 文目の段落の直後に足す)で、`to` = 作家の連絡先・`replyTo` = 訪問者に送る。
 *   3. 送れた → `complete_held_contact_message`(行を消す)と `recordOpsEvent("contact_ok")`(月の数に入れる)。
 *      送れなかった → `release_held_contact_claim`(枠を戻す・行は残す)。同じ行は 55 分より後の回にもう一度試す。
 *        - その 1 通の中身が原因の失敗(422・鍵の誤りでない 400)→ 次の行へ進む(1 通の失敗で全作家の配送を止めない)。
 *        - Resend 全体の失敗(枠切れの 429・速さの上限・5xx・通信の失敗・鍵の誤り)→ その回はそこで打ち切る。
 * 送った後・消す前に落ちると、55 分より後の回に同じ物をもう 1 通送る(名指して受ける)。
 *
 * SEC-2: ログに出すのは固定の語と PostgREST のコードだけ(訪問者の入力・作家のアドレス・件数・ID を出さない)。
 * 発信先は Resend の SDK の固定ホストだけ(SSRF)。Service Role は呼ぶたびに作る。
 */

import "server-only";

import { Resend } from "resend";

import { buildContactEmail, heldDeliveryNoteHtml } from "@/lib/contact/contact-email";
import {
  CONTACT_DAILY_LIMIT_BY_TIER,
  CONTACT_SEND_TOTAL_PER_DAY,
  CONTACT_SEND_TOTAL_PER_MONTH,
} from "@/lib/contact/send-limit";
import { env } from "@/lib/env";
import { recordOpsEvent } from "@/lib/ops/events";
import { isPerMessageMailFailure } from "@/lib/ops/mail-error";
import { createAdminClient } from "@/lib/supabase/server";

/** 1 回の呼び出しで送る最大の通数。 */
export const DELIVER_MAX_PER_RUN = 10;
/** 始めてからこの時間(ミリ秒)を過ぎたら、次の行を取らない。 */
export const DELIVER_TIME_BUDGET_MS = 8000;

/** 取った 1 件(DB の返り値を型に落とした物)。 */
interface ClaimedMessage {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  subject: string;
  body: string;
  contactEmail: string;
}

function parseClaimed(raw: unknown): ClaimedMessage {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("deliverHeld: unexpected claim result");
  const r = raw as Record<string, unknown>;
  const { id, created_at, name, email, subject, body, contact_email } = r;
  if (
    typeof id !== "string" ||
    typeof created_at !== "string" ||
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof subject !== "string" ||
    typeof body !== "string" ||
    typeof contact_email !== "string"
  ) {
    throw new Error("deliverHeld: unexpected claim result");
  }
  return { id, createdAt: created_at, name, email, subject, body, contactEmail: contact_email };
}

/** 取る。無ければ null。rpc の error・形の違いは throw(message は固定の語とコードだけ)。 */
async function claim(): Promise<ClaimedMessage | null> {
  const { data, error } = await createAdminClient()
    .schema("private")
    .rpc("claim_held_contact_message", {
      p_artist_max: CONTACT_DAILY_LIMIT_BY_TIER.free,
      p_total_max: CONTACT_SEND_TOTAL_PER_DAY,
      p_month_max: CONTACT_SEND_TOTAL_PER_MONTH,
    });
  if (error !== null) throw new Error(`deliverHeld: claim failed (code=${error.code ?? "unknown"})`);
  if (data === null) return null;
  return parseClaimed(data);
}

async function complete(id: string): Promise<void> {
  const { error } = await createAdminClient().schema("private").rpc("complete_held_contact_message", { p_id: id });
  if (error !== null) throw new Error(`deliverHeld: complete failed (code=${error.code ?? "unknown"})`);
}

async function release(id: string): Promise<void> {
  const { error } = await createAdminClient().schema("private").rpc("release_held_contact_claim", { p_id: id });
  if (error !== null) throw new Error(`deliverHeld: release failed (code=${error.code ?? "unknown"})`);
}

/**
 * 送った結果。`skip` = その行だけの失敗(次の行へ進む)・`stop` = その回を打ち切る失敗。
 */
type SendOutcome = "sent" | "skip" | "stop";

/** Resend で 1 通送る。error も例外も message に宛先・本文を載せないため握りつぶし、種類だけを返す。 */
async function send(resend: Resend, message: ClaimedMessage): Promise<SendOutcome> {
  const { subject, html } = buildContactEmail(
    { name: message.name, email: message.email, subject: message.subject, body: message.body },
    heldDeliveryNoteHtml(new Date(message.createdAt)),
  );
  try {
    const { error } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      to: message.contactEmail,
      replyTo: message.email,
      subject,
      html,
    });
    if (error === null) return "sent";
    return isPerMessageMailFailure(error) ? "skip" : "stop";
  } catch {
    return "stop";
  }
}

/**
 * 預かりを 1 回ぶん届ける。
 *
 * @param now - 時刻の取り方(テストで差し替える)。
 * @returns `ok`(0 通でも ok)・`error`(DB の操作が失敗した。行は残り、55 分より後の回にもう一度試す)。
 */
export async function deliverHeldContacts(now: () => number = Date.now): Promise<"ok" | "error"> {
  const started = now();
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    for (let i = 0; i < DELIVER_MAX_PER_RUN; i += 1) {
      if (now() - started >= DELIVER_TIME_BUDGET_MS) break;
      const message = await claim();
      if (message === null) break;
      const outcome = await send(resend, message);
      if (outcome !== "sent") {
        await release(message.id);
        if (outcome === "stop") break;
        continue;
      }
      await complete(message.id);
      await recordOpsEvent("contact_ok");
    }
    return "ok";
  } catch (cause) {
    // 固定の語とコードだけ(parseClaimed・rpc の message は固定の語。訪問者の入力・ID は載っていない)。
    console.error(`[ops/deliver-held] ${cause instanceof Error ? cause.message : "failed"}`);
    return "error";
  }
}
