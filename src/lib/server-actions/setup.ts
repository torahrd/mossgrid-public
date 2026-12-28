"use server";

/**
 * 初期セットアップ(/setup)の Server Action。
 *
 * spec §6 Server Action 表 #3〜#5:
 * - #3 `submitSetup`     : url_slug + display_name 確定 + refreshSession、**return**(L247)。
 * - #4 `requestSetupContactEmailOTP` : contact_email OTP 発行、return(L248)。
 * - #5 `verifySetupContactEmailOTP`  : OTP 検証 + revalidatePath + redirect('/[slug]')
 *       (refreshSession 不要 = submitSetup で実施済、L249)。
 *
 * 遷移責務の非対称(穴埋め):
 * - `submitSetup` は redirect しない(成功 data に slug を返す)。スキップ完了時の
 *   `/[slug]` 遷移は Client が担う(contact_email モーダルへ進む分岐があるため、
 *   Action 側で遷移を確定できない)。§6 L247「return」の逐語に整合。
 * - `verifySetupContactEmailOTP` は Action 内 redirect(§6 L249 の逐語「redirect」)。
 *   redirect 先 slug は本 Action 内で profiles から url_slug を SELECT して組む。
 *
 * クライアント(YOU MUST / §12):RLS 本人経路。`createClient()`(anon + Cookie)を
 * 使い、profiles / profile_contacts を本人 RLS 下で UPDATE する(Service Role は使わない。
 * pending_management_actions への到達は B4 `_otp-core.ts` 内部に閉じる)。
 *
 * SEC-2(YOU MUST):OTP コード・メールアドレスを例外 message / ログに出さない。
 *
 * F-2-N7(spec §13 L363):`is_slug_available` 確認(一段目)+ UPDATE 試行 + UNIQUE 違反
 * (Postgres 23505)吸収(二段目)で slug race を吸収する。判定は純粋関数
 * `classifySlugWriteResult` に委譲(Vitest 検証済)。
 *
 * refreshSession 失敗(spec §4 L210-212):JWT claim を変える `submitSetup` は DB UPDATE 直後に
 * `refreshSession()` を呼び、失敗時は追加リカバリせず `unexpected` で throw → `error.tsx`。
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import {
  issueOTP,
  verifyOTP,
  type OtpErrorCode,
} from "@/lib/server-actions/_otp-core";
import { isPlausibleEmail } from "@/lib/contact/contact";
import { writeVerifiedContactEmail } from "@/lib/contact/contact-email-store";
import { type ActionResult, err, ok } from "@/lib/result";
import {
  classifySlugWriteResult,
  normalizeSlug,
  validateDisplayName,
  validateDisplayNameEn,
  validateSlugFormat,
} from "@/lib/setup/slug";
import { env } from "@/lib/env";
import { publicHostOf } from "@/lib/portfolio/public-host";
import { NAME_REQUIRED_MESSAGE, slugErrorMessages } from "@/lib/setup/slug-copy";
import { createClient } from "@/lib/supabase/server";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";

/**
 * url_slug + display_name(+ 任意の display_name_en)を確定する(spec §6 #3 / §2 完了マーカー)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `normalizeSlug` + `validateSlugFormat` / `validateDisplayName` → 不正なら
 *    `validation_failed`(fieldErrors 同梱)。
 * 3. 本人の今の url_slug と同じなら空きとみなす。違えば `is_slug_available` RPC(一段目)→ false なら `conflict`。
 * 4. profiles UPDATE {url_slug, display_name, display_name_en} WHERE id=user(RLS 本人)。
 *    display_name_en は trim して空なら null。claim には載らない(refreshSession の要否は変わらない)。
 *    UNIQUE 違反(23505)は二段目 race として `conflict`、他 DB error は throw。
 * 5. UPDATE 成功直後に `refreshSession()`(claim 反映)。失敗は `unexpected` throw。
 *
 * redirect しない(成功 data に確定 slug を返す)。遷移は Client が担う。
 *
 * @param input - `{ urlSlug, displayName, displayNameEn? }`(生の入力)。
 * @returns 成功時 `{ ok:true, data:{ slug } }`、想定内失敗は `{ ok:false, error }`。
 */
export async function submitSetup(input: {
  urlSlug: string;
  displayName: string;
  displayNameEn?: string;
}): Promise<
  ActionResult<{ slug: string }, "auth_required" | "validation_failed" | "conflict">
> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  // バリデーション(純粋関数)。fieldErrors はキー別に集約する。
  const normalizedSlug = normalizeSlug(input.urlSlug);
  const slugCheck = validateSlugFormat(normalizedSlug);
  const nameCheck = validateDisplayName(input.displayName);

  if (!slugCheck.ok || !nameCheck.ok) {
    const fieldErrors: Record<string, string> = {};
    if (!slugCheck.ok) {
      fieldErrors.urlSlug = slugErrorMessages(publicHostOf(env.APP_PUBLIC_URL))[slugCheck.reason];
    }
    if (!nameCheck.ok) {
      fieldErrors.displayName = NAME_REQUIRED_MESSAGE;
    }
    return err("validation_failed", { fieldErrors });
  }

  const displayName = nameCheck.value;
  const displayNameEn = validateDisplayNameEn(input.displayNameEn ?? "");
  if (isReservedSlug(normalizedSlug)) return err("conflict");

  // 本人の今の url_slug と同じ値は空きとみなす(RPC を呼ばない)。
  // is_slug_available は本人の行も「使用中」に数えるため、初期設定の 2 回目の submitSetup
  // (連絡先モーダルを閉じた後の「設定を完了する」)が conflict になっていた。同値の UPDATE は
  // trigger no-op(spec §4・§13)。本人 RLS(createClient)で読む。Service Role は使わない。
  const { data: ownProfile, error: ownError } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug")
    .eq("id", user.id)
    .maybeSingle();
  if (ownError !== null) {
    // 想定外(読み取り障害)。SEC-2: 入力値は message に載せない。
    throw new Error("submitSetup: own profile SELECT failed");
  }

  let available: boolean | null;
  if (ownProfile?.url_slug === normalizedSlug) {
    available = true;
  } else {
    // 一段目:is_slug_available RPC(Server Action 内部呼出のみ、spec §6 L260)。
    const { data, error: rpcError } = await supabase.rpc("is_slug_available", {
      p_slug: normalizedSlug,
    });
    if (rpcError !== null) {
      // 想定外(RPC 障害)。SEC-2: 入力値は message に載せない。
      throw new Error("submitSetup: is_slug_available RPC failed");
    }
    available = data;
  }

  // 二段目:profiles UPDATE(RLS 本人)。UNIQUE 違反は race として吸収。
  const { error: updateError } = await supabase
    .schema("private")
    .from("profiles")
    .update({
      url_slug: normalizedSlug,
      display_name: displayName,
      display_name_en: displayNameEn,
    })
    .eq("id", user.id);

  const verdict = classifySlugWriteResult(available === true, updateError?.code);
  if (verdict === "conflict") return err("conflict");
  if (verdict === "throw") {
    throw new Error("submitSetup: profiles UPDATE failed");
  }

  // claim(display_name_set / url_slug)変更 → DB UPDATE 直後に refreshSession(spec §4 L212)。
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError !== null) {
    // 追加リカバリせず unexpected throw → error.tsx(冪等 UPDATE + 再試行で自然復旧)。
    throw new Error("submitSetup: refreshSession failed");
  }

  return ok({ slug: normalizedSlug });
}

/**
 * セットアップ画面の contact_email OTP を発行する(spec §6 #4)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. メール形式の最小検証(空/不正 → `validation_failed`。core を呼ばない契約 = §7 穴埋め)。
 * 3. `issueOTP({ purpose:'contact_email_verification', targetEmail, destinationEmail })`
 *    の結果を素通し return。
 *
 * return(redirect しない)。SEC-2: メアドは message に載せない。
 *
 * @param input - `{ targetEmail }`(検証対象 = 送信先メール)。
 * @returns OTP コア結果(rate_limited / external_service_failed 等)または validation_failed。
 */
export async function requestSetupContactEmailOTP(input: {
  targetEmail: string;
}): Promise<ActionResult<Record<string, never>, OtpErrorCode | "validation_failed">> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  const targetEmail = input.targetEmail.trim();
  if (!isPlausibleEmail(targetEmail)) {
    return err("validation_failed", {
      fieldErrors: { targetEmail: "メールアドレスの形式を確認してください。" },
    });
  }

  // contact_email_verification:targetEmail = 検証対象、destinationEmail = 送信先(同一)。
  return issueOTP({
    userId: user.id,
    purpose: "contact_email_verification",
    targetEmail,
    destinationEmail: targetEmail,
  });
}

/**
 * セットアップ画面の contact_email OTP を検証して登録を確定する(spec §6 #5)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `verifyOTP({ purpose:'contact_email_verification', inputCode })`。失敗は return。
 * 3. 成功 → 返却 targetEmail を profile_contacts.contact_email へ書込(`writeVerifiedContactEmail` = service_role)。
 *    DB error は throw。core は profile_contacts を触らない(本 Action が確定書込)。
 * 4. redirect 先 slug を profiles から SELECT(url_slug)。revalidatePath + redirect。
 *
 * contact_email は JWT claim 化されないため refreshSession は呼ばない(spec §6 L249)。
 * 成功時は redirect が例外を投げて遷移するため、戻り値の型は実質 `never`。
 *
 * @param input - `{ inputCode }`(利用者入力の 6 桁)。
 * @returns 検証失敗時のみ `ActionResult`(成功時は redirect で復帰しない)。
 */
export async function verifySetupContactEmailOTP(input: {
  inputCode: string;
}): Promise<ActionResult<never, OtpErrorCode>> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  const verify = await verifyOTP({
    userId: user.id,
    purpose: "contact_email_verification",
    inputCode: input.inputCode,
  });
  if (!verify.ok) return err(verify.error);

  const { targetEmail } = verify.data;
  // contact_email_verification は target_email 必須(CHECK 制約)。null は core 契約違反=想定外。
  if (targetEmail === null) {
    throw new Error("verifySetupContactEmailOTP: missing targetEmail on match");
  }

  // 検証済メアドを確定書込(profile_contacts は handle_new_user が空行作成済、UPDATE のみ)。
  // 新しいアドレスは OTP 検証後のここだけが service_role で書く(本人の RLS 経路は NULL 化のみ)。
  await writeVerifiedContactEmail(user.id, targetEmail);

  // redirect 先 slug は本 Action 内で取得(穴埋め / spec §6 L249)。
  const { data: profile, error: selectError } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug")
    .eq("id", user.id)
    .single();
  if (selectError !== null || profile.url_slug === null) {
    // submitSetup 済が前提(slug 確定済)。欠落は想定外。
    throw new Error("verifySetupContactEmailOTP: url_slug unavailable");
  }

  const destination = `/${profile.url_slug}`;
  revalidatePath(destination);
  redirect(destination);
}
