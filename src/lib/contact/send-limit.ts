/**
 * 問い合わせの枠と預かり(W19)。
 * `private.reserve_contact_send` と `private.hold_contact_message` を Service Role で呼ぶ。
 *
 * 損(塞がなかった場合): Turnstile を通る者が 1 日 100 通ぶん送らせると、Resend の無料の枠(1 日 100 通・UTC の暦の日)を
 * 使い切り、その日は全作家の問い合わせと確認コードのメールが止まる。1 人の作家の受信箱も埋まる。
 *
 * - 値(上限)はここの定数に置き、関数へ引数で渡す(値の変更は定数 1 か所の PR で、migration は要らない)。
 *   作家のプランの元(課金の表)は、有料プランを作る単位が決める。その時に替えるのは `contactTierOf()` の 1 か所。
 * - 上限を越えた問い合わせ・枠切れの問い合わせは断らずに預かる(決定 2026-12-02 14:47「消えないように」)。
 * - 数えられなかったとき・預かれなかったとき(rpc の error・知らない戻り値・例外)は throw する(fail-closed)。
 *   数えられないまま送ると、DB の不調の間は上限が無くなる。「受け付けた」と出して実は残っていない、も作らない。
 *   Server Action は throw をそのまま投げ、問い合わせの画面(ContactView)が捕まえて今の失敗のバナーを出す。
 * - 日は UTC(W17 の件数と同じ・DB 側が決める)。
 * - SEC-2: 例外の message に ID・値(氏名・メール・件名・本文)を載せない(PostgREST のコードだけ)。
 *   Service Role は呼ぶたびに作る(module scope に置かない)。
 */

import "server-only";

import { createAdminClient } from "@/lib/supabase/server";

/** 作家のプラン(今は課金が無いので全員 `free`)。 */
export const CONTACT_TIERS = ["free", "paid"] as const;
export type ContactTier = (typeof CONTACT_TIERS)[number];

/** プランごとの、作家 1 人あたり・UTC の 1 日の上限(決定 2026-12-02 14:47「仮で無料プランは 1 日 5 通、有料は 100 通」。後で変える)。 */
export const CONTACT_DAILY_LIMIT_BY_TIER: Readonly<Record<ContactTier, number>> = { free: 5, paid: 100 };

/** Resend の無料の枠(1 日)。 */
export const RESEND_DAILY_QUOTA = 100;
/** 確認コード(ログイン)のために 1 日に残す通数。 */
export const OTP_RESERVE_PER_DAY = 20;
/**
 * 全作家の問い合わせの合計の 1 日の上限。W17 の `resend` の知らせの値(`OPS_THRESHOLDS.resendDailyNg` = 80)と同じにして、
 * 上限に届く日は運営に知らせが出るようにする(send-limit.test.ts の SL-2 が同じ値であることを固定する)。
 */
export const CONTACT_SEND_TOTAL_PER_DAY = RESEND_DAILY_QUOTA - OTP_RESERVE_PER_DAY;
/** 直近 30 日の送信(問い合わせ + 確認コード)の上限。Resend の月の枠 3,000 通から、確認コードの残し(20 通 × 31 日)を引いた値。 */
export const CONTACT_SEND_TOTAL_PER_MONTH = 3000 - OTP_RESERVE_PER_DAY * 31;

/** 作家のプランを返す。課金の表ができるまでは全員 `free`(替えるのはここ 1 か所)。 */
export function contactTierOf(profile: { id: string }): ContactTier {
  void profile;
  return "free";
}

/** 枠の取得の結果。`ok` だけが送ってよい。 */
export type ContactSendReservation = "ok" | "artist_limit" | "total_reserve";

/** 預かる理由(migration の CHECK 制約と一致させる)。 */
export type ContactHoldReason = "artist_limit" | "total_reserve" | "resend_quota";

/** 預かる訪問者の入力(検証済み)。 */
export interface HeldContactInput {
  name: string;
  email: string;
  subject: string;
  body: string;
}

/**
 * 作家 `profileId` への問い合わせ 1 通ぶんの枠を取る。
 *
 * @returns `ok`(送ってよい)・`artist_limit`(その作家の 1 日の上限)・`total_reserve`(全体の 1 日・月の枠)。
 * @throws 数えられなかったとき(送らない)。
 */
export async function reserveContactSend(profileId: string): Promise<ContactSendReservation> {
  const { data, error } = await createAdminClient()
    .schema("private")
    .rpc("reserve_contact_send", {
      p_profile_id: profileId,
      p_artist_max: CONTACT_DAILY_LIMIT_BY_TIER[contactTierOf({ id: profileId })],
      p_total_max: CONTACT_SEND_TOTAL_PER_DAY,
      p_month_max: CONTACT_SEND_TOTAL_PER_MONTH,
    });
  if (error !== null) {
    throw new Error(`reserveContactSend: rpc failed (code=${error.code ?? "unknown"})`);
  }
  if (data === "ok" || data === "artist_limit" || data === "total_reserve") return data;
  throw new Error("reserveContactSend: unexpected result");
}

/**
 * 問い合わせを 1 件預かる(件数では断らない)。
 *
 * @throws 預かれなかったとき(呼び出し側は「受け付けた」と返さない)。
 */
export async function holdContactMessage(
  profileId: string,
  reason: ContactHoldReason,
  input: HeldContactInput,
): Promise<void> {
  const { error } = await createAdminClient()
    .schema("private")
    .rpc("hold_contact_message", {
      p_profile_id: profileId,
      p_reason: reason,
      p_name: input.name,
      p_email: input.email,
      p_subject: input.subject,
      p_body: input.body,
    });
  if (error !== null) {
    throw new Error(`holdContactMessage: rpc failed (code=${error.code ?? "unknown"})`);
  }
}
