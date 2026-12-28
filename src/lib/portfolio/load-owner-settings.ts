/**
 * 作家画面の設定の取得層(Server 専用)。
 *
 * 本人 RLS 経路(`createClient()` = anon + Cookie)で、作家画面(メニュー・contact のタブ)が必要とする
 * 設定だけを最小取得する:
 * - `url_slug`:「URL を変更」の窓の初期 slug / URL コピー対象。
 * - `is_contact_form_enabled`:contact のタブの切り替えの初期状態。
 * - `contactEmailMasked`:contact_email を **サーバ側でマスク化した文字列**(先頭1文字+`****@`+
 *   ドメイン、例 `r****@example.com`)。未登録は null(contact のタブの初期の画面と、
 *   登録済みの行の表示に使う)。**全文は返さない**(本人の自データだが最小開示の
 *   精神を保ち全文非露出 = SEC-2 整合)。登録有無は `!== null` で判定。
 *
 * SEC-2 / §12:contact_email の実値(全文)はクライアントに渡さない(マスク化文字列に畳む)。
 * `private.profiles` / `private.profile_contacts` は authenticated に RLS + 列 GRANT が
 * あり、本人行のみ読める(§2)。Service Role は使わない。
 */

import { cache } from "react";

import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

import { loadAboutTexts, type AboutTexts } from "./load-about";
import { loadOwnerAccountNotice } from "./load-owner-account-notice";
import { whenOwner } from "./load-portfolio";
import { maskEmail } from "./mask-email";
import type { OwnerAccountNotice } from "./owner-account-notice";
import { publicHostOf } from "./public-host";

/** 作家画面に渡す設定(最小開示)。 */
export interface OwnerSettings {
  /** 現在の url_slug(URL 変更モーダルの初期値・URL コピー対象)。 */
  currentSlug: string;
  /**
   * URL 変更モーダルの prefix に出す host(`APP_PUBLIC_URL` から導出。spec §1 ドメイン節)。
   * 秘匿でない(spec §12)。コードにドメイン名を持たないため env から作る。
   */
  publicHost: string;
  /** Contact 公開 ON/OFF の現在値。 */
  contactEnabled: boolean;
  /**
   * contact_email のサーバ側マスク化文字列(例 `r****@example.com`)。未登録は null。
   * 全文は載せない(SEC-2)。登録有無は `!== null` で判定する。
   */
  contactEmailMasked: string | null;
  /**
   * 連絡先のアドレスにメールが届かなくなったか(Resend の窓口の知らせ)。
   * 真偽だけを渡す(時刻もアドレスも渡さない)。読めなかったときは false。
   */
  contactDeliveryBlocked: boolean;
}

/**
 * 本人の設定(slug / Contact 公開状態 / メアド登録有無)を取得する。
 *
 * 本人時のみ呼ぶ前提(`isOwner` 通過後)。getUser で本人 id を確定し、本人行(3 本)を同時に読む。
 * セッションが無い(本来呼ばれない経路)場合は null を返し、呼出側は描画を諦める。
 *
 * @param slug - 表示中の url_slug(claim 一致は呼出側 `isOwner` が担保済)。
 * @returns 設定。本人セッションが取れない場合は null。
 */
export async function loadOwnerSettings(
  slug: string,
): Promise<OwnerSettings | null> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return null;

  // 3 本は互いの結果を使わないので同時に読む(2026-12-07 response-speed-2)。
  // 届かなくなった印は contact_email とは別の SELECT のまま、誤りは false に倒す。
  // 同じ SELECT に足すと、migration が入る前の DB(Preview)で列が無く SELECT ごと落ち、
  // contact のタブが「未登録」に見えてしまう。
  const [{ data: profile }, { data: contact }, { data: blockedRow, error: blockedError }] =
    await Promise.all([
      supabase
        .schema("private")
        .from("profiles")
        .select("url_slug, is_contact_form_enabled")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .schema("private")
        .from("profile_contacts")
        .select("contact_email")
        .eq("profile_id", user.id)
        .maybeSingle(),
      supabase
        .schema("private")
        .from("profile_contacts")
        .select("delivery_blocked_at")
        .eq("profile_id", user.id)
        .maybeSingle(),
    ]);
  if (profile === null) return null;

  const contactDeliveryBlocked =
    blockedError === null && blockedRow?.delivery_blocked_at != null;

  // 全文はここで即マスク化し、戻り値・以降のスコープに全文を残さない(SEC-2)。
  const contactEmailMasked = maskEmail(contact?.contact_email);

  return {
    // url_slug は本人なら非 NULL だが、防御的に渡された slug へ畳む。
    currentSlug: profile.url_slug ?? slug,
    publicHost: publicHostOf(env.APP_PUBLIC_URL),
    contactEnabled: profile.is_contact_form_enabled,
    contactEmailMasked,
    contactDeliveryBlocked,
  };
}

/** 作家画面を開くのに要る物(作品と、Instagram から取る物は含まない)。 */
export interface OwnerWorkspaceData {
  settings: OwnerSettings;
  accountNotice: OwnerAccountNotice | null;
  about: AboutTexts;
}

/**
 * 本人なら作家画面のデータを、違えば null を返す(訪問者・他人のセッションでは本人の行を読まない = `whenOwner` が守る)。
 *
 * layout(作家画面を返すか)と page(作品などを読む前に返すか)が同じ答えで分かれるよう、1 回の request で使い回す。
 * claim は本人でもセッションが取れない時(ほかの機械でログアウトした後など)は null = 訪問者の画面になる。
 */
export const loadOwnerWorkspace = cache(async function loadOwnerWorkspace(
  slug: string,
): Promise<OwnerWorkspaceData | null> {
  const { value } = await whenOwner(slug, () =>
    Promise.all([loadOwnerSettings(slug), loadOwnerAccountNotice(), loadAboutTexts(slug)]),
  );
  if (value === null) return null;
  const [settings, accountNotice, about] = value;
  return settings === null || about === null ? null : { settings, accountNotice, about };
});
