"use server";

/**
 * Contact フォーム送信の Server Action。
 *
 * spec §6 #7 / §9 / §19.3:訪問者(anon/authenticated 問わず)が creator へ問い合わせを送る。
 * Turnstile 検証 + Resend 送信。**redirect せず ActionResult を return**(結果は同画面
 * フィードバック、§9)。
 *
 * 処理順(フェイルクローズ。B8):
 *  1. `validateContactInput`(純粋)→ 不正は `validation_failed`(fieldErrors 同梱)。**Turnstile より前**。
 *  2. `verifyTurnstile`(siteverify)→ false(検証失敗 / 通信失敗 / 非 JSON / 5xx / timeout)は `turnstile_failed`。
 *  3. 送信先解決(Service Role):`private.profiles`(url_slug=slug)→ 行なし `not_found`。
 *     **Action 側でも `is_contact_form_enabled` を再検証**(直叩き防御・多重防御)→ false は `contact_form_enabled`。
 *  4. `profile_contacts.contact_email` を SELECT。**公開 ON かつ NULL(不変条件破れ)→
 *     `external_service_failed`**(送信不能=外部失敗相当)。
 *  4b. 送れない時の受付停止(`readContactDeliveryBlocked`): 連絡先のアドレスにメールを送れなくなっている作家への送信は
 *     `contact_form_enabled` で拒む(誤りの種類は足さない)。Turnstile の後(外から状態を数多く引かせない)。監視の件数は
 *     足さない(失敗ではなく外から増やせる数)。読みの誤りは今までどおり送る(migration の前の remote の DB で送信を全部落とさない)。
 *  5. 枠を取る(`reserveContactSend`)。作家の 1 日の上限・全体の枠・月の枠に届いていれば、断らずに**預かって**
 *     `ok({})`(訪問者に見える差は無い。預かったかどうかを応答に出さない。後で作家へメールで届ける。配送の口 `/api/ops/deliver-held`)。
 *     数えられなければ throw(送らない)。
 *  6. Resend 送信(`to`=creator contact_email / `replyTo`=訪問者 email / 文面=`buildContactEmail`)。
 *     Resend の 1 日・月の枠切れ(429 `daily_quota_exceeded`・`monthly_quota_exceeded`)は預かる。ほかの失敗 → `external_service_failed`(預からない)。
 *  7. 成功 → `ok({})`。redirect しない・`revalidatePath` 不要。
 *
 * セキュリティ(SEC-2 / §12):
 * - siteverify は `challenges.cloudflare.com` リテラル固定、Resend は SDK 固定ホスト。訪問者
 *   入力(email/subject/body)を URL/ホストに使わない。
 * - `TURNSTILE_SECRET_KEY` / 訪問者 email / siteverify error-codes を `console.*` / 例外
 *   message / 戻り値に載せない(`_otp-core.ts` の握りつぶし踏襲)。
 * - `contact_email` 解決は Service Role 経路必須(anon VIEW に当該列なし)。CSRF は Server
 *   Action 既定(SameSite + origin 検証)で担保(追加実装不要)。
 */

import { Resend } from "resend";

import { validateContactInput } from "@/lib/contact/contact";
import { buildContactEmail } from "@/lib/contact/contact-email";
import { readContactDeliveryBlocked } from "@/lib/contact/delivery-block";
import { holdContactMessage, reserveContactSend, type ContactHoldReason } from "@/lib/contact/send-limit";
import { verifyTurnstileOutcome } from "@/lib/contact/turnstile";
import { env } from "@/lib/env";
import { recordOpsEvent } from "@/lib/ops/events";
import { isQuotaExceeded, isUncountedMailFailure } from "@/lib/ops/mail-error";
import { type ActionResult, err, ok } from "@/lib/result";
import { createAdminClient } from "@/lib/supabase/server";

/** `submitContactForm` の入力。 */
export interface SubmitContactFormInput {
  /** 送信先 creator を解決する URL slug。 */
  slug: string;
  /** 訪問者氏名。 */
  name: string;
  /** 訪問者メールアドレス(返信先)。 */
  email: string;
  /** 件名。 */
  subject: string;
  /** 本文。 */
  body: string;
  /** Turnstile widget が返した response token(実行時は型が保証されない。turnstile.ts で見る)。 */
  turnstileToken: string;
}

/**
 * `submitContactForm` が返しうるエラーコード(§6 15 種の部分集合。新規発明禁止)。
 */
type SubmitContactFormError =
  | "validation_failed"
  | "turnstile_failed"
  | "contact_form_enabled"
  | "not_found"
  | "external_service_failed";

/**
 * Contact フォームを送信する(spec §6 #7)。
 *
 * @param input - 訪問者の素の入力 + Turnstile token。
 * @returns 成功時 `{ ok:true, data:{} }`、想定内失敗は `{ ok:false, error }`。
 * @throws DB 接続不能等の想定外は throw(呼び出し側の ContactView が捕まえて失敗のバナーを出す。
 *   ボタンの処理の中の throw は error.tsx に届かない)。token/メアドは message に載せない。
 */
export async function submitContactForm(
  input: SubmitContactFormInput,
): Promise<ActionResult<Record<string, never>, SubmitContactFormError>> {
  // 1. 入力検証(純粋)。Turnstile より前にフェイルクローズで弾く。
  const validation = validateContactInput({
    name: input.name,
    email: input.email,
    subject: input.subject,
    body: input.body,
  });
  if (!validation.ok) {
    return err("validation_failed", { fieldErrors: validation.fieldErrors });
  }

  // 2. Turnstile 検証。false(検証失敗 / 通信失敗 / 非 JSON / 5xx / timeout)は送信しない。
  const verification = await verifyTurnstileOutcome(
    input.turnstileToken,
    env.TURNSTILE_SECRET_KEY,
  );
  if (verification !== "verified") {
    // 監視: 検証を「できなかった」ときだけ数える(success:false・3xx・4xx は外から起こせるので数えない)。
    if (verification === "unavailable") await recordOpsEvent("contact_turnstile_unavailable");
    return err("turnstile_failed");
  }

  // 3. 送信先 creator を解決(Service Role)。Action 側でも公開可否を再検証(直叩き防御)。
  const admin = createAdminClient();

  const { data: profile, error: profileError } = await admin
    .schema("private")
    .from("profiles")
    .select("id, is_contact_form_enabled")
    .eq("url_slug", input.slug)
    .maybeSingle();
  if (profileError !== null) {
    // 想定外(DB 障害)。SEC-2: 入力値を message に載せない。
    throw new Error("submitContactForm: failed to resolve profile");
  }
  if (profile === null) return err("not_found");
  if (!profile.is_contact_form_enabled) return err("contact_form_enabled");

  // 4. contact_email を SELECT。公開 ON かつ NULL は不変条件破れ → external_service_failed。
  const { data: contact, error: contactError } = await admin
    .schema("private")
    .from("profile_contacts")
    .select("contact_email")
    .eq("profile_id", profile.id)
    .maybeSingle();
  if (contactError !== null) {
    throw new Error("submitContactForm: failed to read contact_email");
  }
  const contactEmail = contact?.contact_email ?? null;
  if (contactEmail === null || contactEmail === "") {
    // 公開 ON は contact_email NOT NULL が前提(§9)。破れ = 送信不能 = 外部失敗相当。
    await recordOpsEvent("contact_fail_config");
    return err("external_service_failed");
  }

  // 4b. 送れない時の受付停止。印があれば送らず、受付停止と同じ contact_form_enabled で拒む。
  if (await readContactDeliveryBlocked(admin, profile.id)) return err("contact_form_enabled");

  // 5. 枠を取る。数えられなければ throw(送らない・預からない)。届いていれば断らずに預かる(応答は送った時と同じ)。
  const held = {
    name: input.name.trim(),
    email: input.email.trim(),
    subject: input.subject.trim(),
    body: input.body.trim(),
  };
  const holdFor = async (reason: ContactHoldReason): Promise<ActionResult<Record<string, never>, SubmitContactFormError>> => {
    await holdContactMessage(profile.id, reason, held);
    return ok({});
  };
  const reservation = await reserveContactSend(profile.id);
  if (reservation !== "ok") return holdFor(reservation);

  // 6. Resend 送信。to=creator / replyTo=訪問者 / 文面は純粋生成。
  const { subject, html } = buildContactEmail({
    name: input.name,
    email: input.email,
    subject: input.subject,
    body: input.body,
  });
  const resend = new Resend(env.RESEND_API_KEY);

  let sendFailed: boolean;
  let quotaExceeded = false;
  // 監視: Resend の速さの上限(429 rate_limit_exceeded)と入力の不正(400・422)は、外から増やせるので数えない。
  let countFailure = true;
  try {
    const { error: sendError } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      to: contactEmail,
      replyTo: input.email.trim(),
      subject,
      html,
    });
    sendFailed = sendError !== null;
    if (sendError !== null && isUncountedMailFailure(sendError)) countFailure = false;
    if (sendError !== null && isQuotaExceeded(sendError)) quotaExceeded = true;
  } catch {
    // ネットワーク例外等。message に宛先/本文を載せないため握りつぶす(SEC-2)。
    sendFailed = true;
  }

  if (sendFailed) {
    if (countFailure) await recordOpsEvent("contact_fail_send");
    // Resend の 1 日・月の枠切れは、断らずに預かる(枠が戻った後に作家へ届ける)。取った枠は戻さない(数が多めに出る = 預かりが早まる側)。
    if (quotaExceeded) return holdFor("resend_quota");
    return err("external_service_failed");
  }

  // 7. 成功。redirect しない・revalidatePath 不要(訪問者送信は再検証対象なし)。
  await recordOpsEvent("contact_ok");
  return ok({});
}
