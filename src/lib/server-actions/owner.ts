"use server";

/**
 * 本人メニュー(ハンバーガードロワー + モーダル3種)の Server Action。
 *
 * spec §6 Server Action 表 #2 / #8〜#14 / §7(OTP)・§8(削除)・§9(Contact 設定)・§19.5。
 *
 * 共通規律(§6 / §12):
 * - 全 Action は `ActionResult<T, E>` を返す(`@/lib/result`)。E は §6 15 種の部分集合のみ
 *   (新規コードを発明しない)。`redirect()` を呼ぶ Action の Output は `never`。
 * - 本人ガード = `createClient()`(anon + Cookie)の `auth.getUser()`(user なし=auth_required)。
 * - OTP 系は B4 `_otp-core.ts` の `issueOTP` / `verifyOTP` を purpose 別に呼ぶ薄ラッパに留める
 *   (`pending_management_actions` への直接 SQL は core のみ。本ファイルからは直叩きしない)。
 * - JWT claim を変える Action のみ `refreshSession()`(§12 層6)= **changeUrlSlug のみ**
 *   (`changeDisplayNameEn`・`dismissRestoreNotice` も claim に載らない列を書くため呼ばない)。
 *   contact_email / is_contact_form_enabled は claim に載らないため refreshSession 不要。
 * - Service Role は本ファイルでは直接使わない(contact_email の書込は contact-email-store、退会の nonce は
 *   lib/auth/account-deletion-reauth。退会の削除そのものは `/auth/callback`)。それ以外は本人 RLS。
 *
 * SEC-2(YOU MUST):OTP コード・メールアドレス・token・例外詳細を `console.*` / 例外 message /
 * 戻り値に載せない(`_otp-core.ts` / setup.ts / contact.ts の握りつぶし踏襲)。
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import {
  discardPendingOTP,
  issueOTP,
  verifyOTP,
  type OtpErrorCode,
} from "@/lib/server-actions/_otp-core";
import { isPlausibleEmail } from "@/lib/contact/contact";
import { type ActionResult, err, ok } from "@/lib/result";
import {
  classifySlugWriteResult,
  normalizeSlug,
  validateDisplayNameEn,
  validateSlugFormat,
} from "@/lib/setup/slug";
import { writeVerifiedContactEmail } from "@/lib/contact/contact-email-store";
import { env } from "@/lib/env";
import { publicHostOf } from "@/lib/portfolio/public-host";
import { slugErrorMessages } from "@/lib/setup/slug-copy";
import { createClient } from "@/lib/supabase/server";
import { OTP_BLOCKED_ADDRESS_TEXT } from "@/lib/portfolio/delivery-block-copy";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";

/**
 * サインアウトして LP へ遷移する(spec §6 #2)。
 *
 * `createClient().auth.signOut()` → `redirect('/')`。claim を消すだけのため refreshSession は
 * 不要(redirect で必ず離脱する)。signOut の error は想定外として throw → error.tsx。
 *
 * 成功時は redirect が例外を投げて遷移するため、戻り値の型は実質 `never`。
 */
export async function signOut(): Promise<never> {
  const supabase = await createClient();

  const { error } = await supabase.auth.signOut();
  if (error !== null) {
    // 想定外(GoTrue 到達不能等)。SEC-2: 詳細は載せない。
    throw new Error("signOut: failed to sign out");
  }

  redirect("/");
}

/**
 * 公開 URL の slug を変更する(spec §6 #8 / §13 F-2-N7)。
 *
 * 処理(submitSetup と同型の二段 race 吸収):
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `normalizeSlug` + `validateSlugFormat` → 不正なら `validation_failed`(fieldErrors.urlSlug)。
 * 3. `is_slug_available` RPC(一段目)+ profiles UPDATE {url_slug}(二段目 UNIQUE 23505 吸収)
 *    → `classifySlugWriteResult` で `ok`/`conflict`/`throw` 判定。
 * 4. UPDATE 成功直後に `refreshSession()`(url_slug は JWT claim)。失敗は throw。
 * 5. 新 path を `revalidatePath` + `redirect('/<new>')`。
 *
 * 成功時は redirect で離脱するため戻り値の型は実質 `never`。失敗時のみ ActionResult を return。
 *
 * @param input - `{ urlSlug }`(生の入力)。
 * @returns 想定内失敗時のみ ActionResult(成功時は redirect で復帰しない)。
 */
export async function changeUrlSlug(input: {
  urlSlug: string;
}): Promise<
  ActionResult<never, "auth_required" | "validation_failed" | "conflict">
> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  const normalizedSlug = normalizeSlug(input.urlSlug);
  const slugCheck = validateSlugFormat(normalizedSlug);
  if (!slugCheck.ok) {
    return err("validation_failed", {
      fieldErrors: { urlSlug: slugErrorMessages(publicHostOf(env.APP_PUBLIC_URL))[slugCheck.reason] },
    });
  }
  if (isReservedSlug(normalizedSlug)) return err("conflict");

  // 一段目:is_slug_available RPC(Server Action 内部呼出のみ、§6 L260)。
  const { data: available, error: rpcError } = await supabase.rpc(
    "is_slug_available",
    { p_slug: normalizedSlug },
  );
  if (rpcError !== null) {
    throw new Error("changeUrlSlug: is_slug_available RPC failed");
  }

  // 二段目:profiles UPDATE(RLS 本人)。UNIQUE 違反(23505)は race として吸収。
  const { error: updateError } = await supabase
    .schema("private")
    .from("profiles")
    .update({ url_slug: normalizedSlug })
    .eq("id", user.id);

  const verdict = classifySlugWriteResult(available === true, updateError?.code);
  if (verdict === "conflict") return err("conflict");
  if (verdict === "throw") {
    throw new Error("changeUrlSlug: profiles UPDATE failed");
  }

  // url_slug は JWT custom claim(§12 層6)→ UPDATE 直後に refreshSession。失敗は throw。
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError !== null) {
    throw new Error("changeUrlSlug: refreshSession failed");
  }

  const destination = `/${normalizedSlug}`;
  revalidatePath(destination);
  redirect(destination);
}

/**
 * 英字名(display_name_en)を変更する(spec §6 #14 / §19.5)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `validateDisplayNameEn`(trim・空なら null = 和名に戻す)。入力は文字列でなければ `validation_failed`。
 * 3. profiles UPDATE {display_name_en} WHERE id=user(RLS 本人・列 GRANT 済。Service Role は使わない)。
 * 4. 本人行の url_slug を SELECT し、`revalidatePath('/<slug>', 'layout')`
 *    (ヘッダーは `[slug]/layout.tsx` にあるので layout ごと)。
 *
 * display_name_en は JWT claim に載らないため refreshSession は呼ばない。**return**(redirect しない)。
 * 対象の行は入力で指定させない(常に getUser の本人)。
 *
 * @param input - `{ displayNameEn }`(生の入力)。
 * @returns 成功時 `{ ok:true, data:null }`、想定内失敗は `{ ok:false, error }`。
 */
export async function changeDisplayNameEn(input: {
  displayNameEn: string;
}): Promise<ActionResult<null, "auth_required" | "validation_failed">> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  if (typeof input.displayNameEn !== "string") {
    return err("validation_failed", {
      fieldErrors: { displayNameEn: "名前(英字)の形式を確認してください。" },
    });
  }
  const displayNameEn = validateDisplayNameEn(input.displayNameEn);

  const { error: updateError } = await supabase
    .schema("private")
    .from("profiles")
    .update({ display_name_en: displayNameEn })
    .eq("id", user.id);
  if (updateError !== null) {
    // SEC-2: 入力値・DB エラー詳細は載せない。
    throw new Error("changeDisplayNameEn: profiles UPDATE failed");
  }

  const { data: profile } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.url_slug) {
    revalidatePath(`/${profile.url_slug}`, "layout");
  }

  return ok(null);
}

/**
 * Contact 公開 ON/OFF を切り替える(spec §6 #9 / §9 不変条件)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `enabled=true` のときのみ profile_contacts.contact_email を SELECT し、NULL/空なら
 *    `contact_email_required`(§9 不変条件「公開 ON ⟹ contact_email NOT NULL」を Action 側強制)。
 * 3. profiles UPDATE {is_contact_form_enabled} WHERE id=user(RLS 本人)。
 * 4. revalidatePath(slug は本 Action 内で profiles.url_slug を SELECT して組む。setup.ts 統一)。
 *
 * is_contact_form_enabled は JWT claim に載らないため refreshSession は呼ばない。**return**。
 *
 * @param input - `{ enabled }`(切替後の値)。
 * @returns 成功時 `{ ok:true, data:{ enabled } }`、想定内失敗は `{ ok:false, error }`。
 */
export async function toggleContactForm(input: {
  enabled: boolean;
}): Promise<
  ActionResult<{ enabled: boolean }, "auth_required" | "contact_email_required">
> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  // 公開 ON は contact_email NOT NULL が前提(§9)。Action 側で不変条件を強制する。
  if (input.enabled) {
    const { data: contact, error: contactError } = await supabase
      .schema("private")
      .from("profile_contacts")
      .select("contact_email")
      .eq("profile_id", user.id)
      .maybeSingle();
    if (contactError !== null) {
      throw new Error("toggleContactForm: failed to read contact_email");
    }
    const contactEmail = contact?.contact_email ?? null;
    if (contactEmail === null || contactEmail === "") {
      return err("contact_email_required");
    }
  }

  const { error: updateError } = await supabase
    .schema("private")
    .from("profiles")
    .update({ is_contact_form_enabled: input.enabled })
    .eq("id", user.id);
  if (updateError !== null) {
    throw new Error("toggleContactForm: profiles UPDATE failed");
  }

  // revalidatePath 用の slug を本 Action 内で取得(setup.ts と統一)。
  const { data: profile } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.url_slug) {
    revalidatePath(`/${profile.url_slug}`);
  }

  return ok({ enabled: input.enabled });
}

/**
 * Contact モーダルの contact_email 登録/変更 OTP を発行する(spec §6 #10)。
 *
 * `requestSetupContactEmailOTP` と同型:getUser → メアド最小検証(空/不正は core を呼ばず
 * `validation_failed`)→ 止められている今の連絡先と同じアドレスなら core を呼ばず `validation_failed`
 * (`fieldErrors.targetEmail` に `OTP_BLOCKED_ADDRESS_TEXT`)→ `issueOTP({ purpose:'contact_email_verification', ... })` を素通し return。
 *
 * @param input - `{ targetEmail }`(検証対象 = 送信先メール)。
 * @returns OTP コア結果または `validation_failed`。
 */
export async function requestContactEmailOTP(input: {
  targetEmail: string;
}): Promise<
  ActionResult<Record<string, never>, OtpErrorCode | "validation_failed">
> {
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

  // 今の連絡先が Resend に止められているのに、同じアドレスを入れ直した(大文字と小文字だけの違いを含む)ときは、
  // 来ない確認コードを待たせず、送らずに知らせる。本人の行を RLS の経路で読む(service_role は使わない)。
  // 読みの誤り・行なし・contact_email が null・印なし・別のアドレスは、今までどおり issueOTP へ進む
  // (誤りで止めると、migration の前の Preview で連絡先の登録が全部落ちる)。issueOTP に入らないので発行の回数の枠は減らない。
  const { data: current, error: currentError } = await supabase
    .schema("private")
    .from("profile_contacts")
    .select("contact_email, delivery_blocked_at")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (
    currentError === null &&
    current !== null &&
    typeof current.delivery_blocked_at === "string" &&
    typeof current.contact_email === "string" &&
    current.contact_email.toLowerCase() === targetEmail.toLowerCase()
  ) {
    return err("validation_failed", {
      fieldErrors: { targetEmail: OTP_BLOCKED_ADDRESS_TEXT },
    });
  }

  return issueOTP({
    userId: user.id,
    purpose: "contact_email_verification",
    targetEmail,
    destinationEmail: targetEmail,
  });
}

/**
 * Contact モーダルの contact_email OTP を検証して登録を確定する(spec §6 #11)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `verifyOTP({ purpose:'contact_email_verification', inputCode })`。失敗は return。
 * 3. 成功 → 返却 targetEmail(null は core 契約違反=想定外 throw)を
 *    profile_contacts.contact_email へ書込(`writeVerifiedContactEmail` = service_role・OTP 検証後のみ)。
 * 4. revalidatePath(slug は profiles から SELECT)。
 *
 * **setup 版と違い redirect しない(return)**。contact_email は claim に載らず refreshSession 不要。
 *
 * @param input - `{ inputCode }`(利用者入力の 6 桁)。
 * @returns 成功時 `{ ok:true, data:{} }`、想定内失敗は `{ ok:false, error }`。
 */
export async function verifyContactEmailOTP(input: {
  inputCode: string;
}): Promise<ActionResult<Record<string, never>, OtpErrorCode>> {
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
    throw new Error("verifyContactEmailOTP: missing targetEmail on match");
  }

  // 新しいアドレスは OTP 検証後のここだけが service_role で書く(本人の RLS 経路は NULL 化のみ)。
  await writeVerifiedContactEmail(user.id, targetEmail);

  const { data: profile } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.url_slug) {
    revalidatePath(`/${profile.url_slug}`);
  }

  return ok({});
}

/**
 * 連絡先メールの確認コードのモーダルを閉じたとき、未消費の OTP を即時に失効する(spec §6 #15・§19.6)。
 *
 * 本人メニューの Contact 設定と初期設定の連絡先モーダルの両方が使う(purpose は
 * `contact_email_verification` 固定)。`getUser()` → 未認証なら `auth_required` →
 * `discardPendingOTP`(行は消さず `consumed_at` を入れる = レート枠を戻さない)。
 *
 * @returns 成功時 `{ ok:true, data:null }`、未認証は `{ ok:false, error:'auth_required' }`。
 */
export async function discardContactEmailOTP(): Promise<ActionResult<null, "auth_required">> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  const result = await discardPendingOTP({
    userId: user.id,
    purpose: "contact_email_verification",
  });
  // guardSelf は同じ getUser() の再確認。落ちたら(セッション切れ等)auth_required に畳む。
  if (!result.ok) return err("auth_required");

  return ok(null);
}

/**
 * contact_email を削除する(spec §6 #12 / §9)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. **Action 側でも再検証**(多重防御 = B8 流):
 *    profiles.is_contact_form_enabled が true なら `contact_form_enabled` を return
 *    (UI 側で削除前に公開 OFF を強制するが、直叩き対策として Action でも拒否する)。
 * 3. profile_contacts.contact_email = NULL UPDATE(**行削除ではなく NULL 化**。DELETE grant 無し)。
 * 4. revalidatePath。
 *
 * is_contact_form_enabled は claim に載らないため refreshSession 不要。**return**。
 *
 * @returns 成功時 `{ ok:true, data:{} }`、想定内失敗は `{ ok:false, error }`。
 */
export async function deleteContactEmail(): Promise<
  ActionResult<Record<string, never>, "auth_required" | "contact_form_enabled">
> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  // 多重防御:公開 ON のまま削除は不変条件破れ(§9)。UI 強制に加え Action でも拒否。
  const { data: profile, error: profileError } = await supabase
    .schema("private")
    .from("profiles")
    .select("is_contact_form_enabled, url_slug")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError !== null) {
    throw new Error("deleteContactEmail: failed to read profile");
  }
  if (profile?.is_contact_form_enabled === true) {
    return err("contact_form_enabled");
  }

  const { error: updateError } = await supabase
    .schema("private")
    .from("profile_contacts")
    .update({ contact_email: null })
    .eq("profile_id", user.id);
  if (updateError !== null) {
    throw new Error("deleteContactEmail: profile_contacts UPDATE failed");
  }

  if (profile?.url_slug) {
    revalidatePath(`/${profile.url_slug}`);
  }

  return ok({});
}

/**
 * 退会の確認の前にセッションだけを確かめる(spec §6 #13・§8)。
 *
 * 削除モーダルの「Instagram で確認して削除」を押したとき、フォームを送る前に呼ぶ。セッションが切れていれば
 * モーダルの中に今の文言「セッションが切れました。もう一度ログインしてください。」を出すため(送信の後に
 * `/login` のバナーへ変わらない)。`getUser()` だけを行い、DB にも OAuth にも触らず、URL も nonce も返さない。
 *
 * 退会の開始そのものは Route Handler `POST /auth/account-deletion/start`(Server Action にしない理由:
 * Action の応答はページの JS が受けるので、認可 URL が XSS に渡る)。
 */
export async function checkAccountDeletionSession(): Promise<ActionResult<null, "auth_required">> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");
  return ok(null);
}

/**
 * 復元の後の知らせ(「消えた変更」)を閉じた事を、本人の行に残す(spec §6 #16 / §19.4)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. 本人の行の `url_slug`・`account_state`・`restored_backup_at` を SELECT(error は throw)。`restored_backup_at` が null
 *    (閉じる復元の分が無い)か、状態が `active` でない(知らせを出す時でない)なら何も書かず、`url_slug` があれば
 *    `revalidatePath` して `ok(null)`(古い画面を今の状態の画面に変える)。
 *    (知らせを開いたままの画面で、その間にもう一度復元された後に押されても、新しい復元の分を閉じない)
 * 3. profiles UPDATE {restore_notice_dismissed_backup_at: <読んだ restored_backup_at>} WHERE id=user
 *    (RLS 本人・列 GRANT 済。Service Role は使わない。error は throw)。
 * 4. `revalidatePath('/<url_slug>')`(知らせが消える)。
 *
 * クライアントから値を受けない(書く値はサーバが読んだ `restored_backup_at`。対象の行も常に getUser の本人)。
 * 閉じた印は claim に載らないため refreshSession は呼ばない。もう一度復元されると `restored_backup_at` が
 * 新しい時刻になり、閉じた印と違う値になるので、知らせがまた出る。
 *
 * @returns 成功時 `{ ok:true, data:null }`、未認証は `{ ok:false, error:'auth_required' }`。
 */
export async function dismissRestoreNotice(): Promise<ActionResult<null, "auth_required">> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");

  const { data: profile, error: selectError } = await supabase
    .schema("private")
    .from("profiles")
    .select("url_slug, account_state, restored_backup_at")
    .eq("id", user.id)
    .maybeSingle();
  if (selectError !== null) {
    // SEC-2: DB エラー詳細は載せない。
    throw new Error("dismissRestoreNotice: profiles SELECT failed");
  }
  if (profile === null) return ok(null);
  if (profile.restored_backup_at === null || profile.account_state !== "active") {
    // 書かない枝でも、知らせを開いたままの古い画面を今の状態の画面に変える(閉じる前の画面が、状態が変わった後も残らない)。
    if (profile.url_slug) revalidatePath(`/${profile.url_slug}`);
    return ok(null);
  }

  const { error: updateError } = await supabase
    .schema("private")
    .from("profiles")
    .update({ restore_notice_dismissed_backup_at: profile.restored_backup_at })
    .eq("id", user.id);
  if (updateError !== null) {
    throw new Error("dismissRestoreNotice: profiles UPDATE failed");
  }

  if (profile.url_slug) {
    revalidatePath(`/${profile.url_slug}`);
  }

  return ok(null);
}
