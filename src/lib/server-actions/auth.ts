"use server";

/**
 * 認証エントリの Server Action。
 *
 * spec §6 Server Action 表 #1 `signInWithInstagram()`(L245「IG 認可 URL へ redirect」)。
 * #2 `signOut()` は **B9(本人メニュー = 呼出元)送り**(未使用 Action を
 * 作らないため B3 では実装しない)。
 *
 * 方式(spec §4 L161-164):Instagram Business Login = Supabase Custom OAuth Provider
 *   `custom:instagram`(TYPE=OAUTH2)。PKCE=ON。認可後は `/auth/callback`(§4 L174)へ戻る。
 *
 * クライアント(YOU MUST / §12):anon + リクエスト Cookie の `createClient()` を使う
 *   (PKCE verifier を Cookie に確立する経路。Service Role は使わない)。
 *
 * SEC-2(YOU MUST):provider_token / access_token / secret は本経路で扱わない。例外 message・
 *   ログ・redirect URL に token を出さない(signInWithOAuth の戻り URL は IG 認可 URL であり
 *   token を含まないが、ログ自体を行わない)。
 *
 * 穴埋め(spec の沈黙を埋める):
 * - `redirectTo` の絶対 URL base は env(SITE_URL 不在)ではなく `headers()` の host から構成する。
 * - 戻り先(`next`)は `redirectTo` に載せず、短命の HttpOnly cookie `login-next` で callback へ運ぶ
 *   (旧い「`?next=` は OAuth 開始では扱わない」を改めた。理由と比較は spec §6 の実装注記)。
 *   `redirectTo` を今のまま(クエリ無し)にすると、remote の Redirect URLs の完全一致の行を変えずに済み、
 *   値が Supabase・Instagram の URL を通らない。値は `sanitizeNext` を通った absolute path だけ。
 * - 開始失敗(想定内の外部失敗)は `external_service_failed`(§6 15 種から選択)を return。
 *   想定外のみ throw → `error.tsx`。
 */

import type { Provider } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  LOGIN_NEXT_COOKIE,
  LOGIN_NEXT_MAX_AGE_SECONDS,
  REAUTH_COOKIE,
  SHORT_COOKIE_OPTIONS,
} from "@/lib/auth/account-deletion-reauth";
import { sanitizeNext, withWebLinkFragment } from "@/lib/auth/auth-flow";
import { err, type ActionResult } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

/**
 * Supabase Custom OAuth Provider 名(spec §4 L163: `custom:instagram`、TYPE=OAUTH2、ENABLED)。
 *
 * `@supabase/auth-js` の `Provider` union は組込みプロバイダのみを列挙し `custom:*` を含まない
 * (GoTrue は実行時に `custom:` プレフィックスを受理するが型は追従していない)。型の穴を埋める
 * ため、ここで一度だけ `as Provider` で固定する(値はリテラル固定 = 動的生成しない)。
 */
const INSTAGRAM_PROVIDER = "custom:instagram" as Provider;

/**
 * IG 認可 URL を組み立てて redirect する(`signInWithOAuth` + `redirect`)。
 * URL の末尾に `#weblink` を付ける(理由は `withWebLinkFragment`)。
 *
 * 成功時は `redirect()` が例外を投げて遷移するため、戻り値の型は実質 `never`。
 * 開始に失敗した場合のみ `{ ok:false, error:'external_service_failed' }` を return する。
 *
 * @param next ログインし直した後に戻る absolute path。`sanitizeNext` を通れば cookie `login-next` に置き、
 *   通らない・無いときは cookie を消す(前の開始の値を残さない)。
 * @returns 開始失敗時のみ `ActionResult`(成功時は redirect で復帰しない)。
 */
export async function signInWithInstagram(next?: string): Promise<
  ActionResult<never, "external_service_failed">
> {
  // 退会の再確認の cookie を消す。残っていると、削除を途中でやめて 10 分以内に通常のログインをした人が、
  // callback の「再確認の戻り」の枝に入り、確認なしに削除される。
  const cookieStore = await cookies();
  cookieStore.delete({ name: REAUTH_COOKIE, path: "/" });

  // 戻り先: 安全な path だけ短命 cookie に置く。通らなければ(無い・`//evil`・`https://x`)消す。
  const safeNext = sanitizeNext(next);
  if (safeNext !== null) {
    cookieStore.set(LOGIN_NEXT_COOKIE, safeNext, {
      ...SHORT_COOKIE_OPTIONS,
      maxAge: LOGIN_NEXT_MAX_AGE_SECONDS,
    });
  } else {
    cookieStore.set(LOGIN_NEXT_COOKIE, "", { ...SHORT_COOKIE_OPTIONS, maxAge: 0 });
  }

  const supabase = await createClient();

  // 絶対 URL base = リクエストの host(env に SITE_URL 不在のため)。
  // proxy 配下で forwarded host/proto を尊重する(Vercel)。
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  // host 不明は想定外(Next リクエストは host を持つ)→ throw して error.tsx(SEC-2: 値は出さない)。
  if (host === null || host === "") {
    throw new Error("signInWithInstagram: request host unavailable");
  }
  const redirectTo = `${proto}://${host}/auth/callback`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: INSTAGRAM_PROVIDER,
    options: {
      redirectTo,
      // Server Action では自動ブラウザ redirect を抑止し、URL を受け取って自前で redirect する。
      skipBrowserRedirect: true,
    },
  });

  if (error !== null || data.url === null || data.url === undefined) {
    // 想定内の外部失敗(GoTrue 到達不能 / 構成不備等)。SEC-2: 内部詳細はログ・露出しない。
    return err("external_service_failed");
  }

  // 成功: IG 認可 URL へ遷移(例外を投げるため以降は到達しない)。
  redirect(withWebLinkFragment(data.url));
}
