/**
 * 退会の再確認(Instagram での再ログイン)の道具。
 *
 * - cookie 名・属性
 * - nonce の発行(`private.account_deletion_reauth` へ upsert・service_role)と消費(1 文の delete)。
 *   nonce は開始の窓口が作った PKCE のフローの `code_challenge` に結ぶ
 * - PKCE の verifier の cookie 名と、そこから challenge を作る道具
 * - 今のセッションを替えない別 client での code の交換(verifier の cookie 1 つだけを渡す)
 *
 * server-only。nonce の平文は DB に置かない(sha256 のみ)。nonce・code・token をログに出さない(SEC-2)。
 * service_role の用途は nonce の発行・消費と、未完了の利用者の判定・削除に限る(spec §2 のアクセスパス表)。
 */

import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { createServerClient } from "@supabase/ssr";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env-public";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import { createAdminClient } from "@/lib/supabase/server";

/** 再確認の開始で付ける nonce の cookie(HttpOnly・Secure・SameSite=Lax・Path=/・Max-Age=3600)。 */
export const REAUTH_COOKIE = "account-deletion-reauth";
/** 再確認の失敗を、戻り先の本人ページへ知らせる短命 cookie(Max-Age=30。LP のトーストと同じ扱い)。 */
export const REAUTH_FAILED_COOKIE = "account-deletion-reauth-failed";
/**
 * ログインし直した後に戻る path を持つ短命 cookie(spec §4 Step7・§19.6)。開始の窓口(`signInWithInstagram(next)`)が
 * `sanitizeNext` を通った値だけを置き、callback が読んで `decideAuthedRedirect` に渡し、成功・失敗のどちらの戻りでも消す。
 * HttpOnly・Secure・SameSite=Lax・Path=/・Max-Age=600(`SHORT_COOKIE_OPTIONS` + 下の寿命)。
 * 値が Supabase・Instagram の URL を通らない(`redirectTo` は `/auth/callback` のまま変えない)。
 */
export const LOGIN_NEXT_COOKIE = "login-next";
export const LOGIN_NEXT_MAX_AGE_SECONDS = 600;
/** 削除完了トースト(spec §8。検出側は `src/app/page.tsx`)。 */
export const DELETION_TOAST_COOKIE = "account-deletion-toast";

/** DB の nonce の有効期限(10 分)。 */
export const REAUTH_NONCE_MAX_AGE_SECONDS = 600;
/**
 * cookie の寿命は DB の期限より長くする(1 時間)。同じ 10 分だと、本当に時間切れで戻った人は cookie ごと消えて
 * 再確認の枝に入れず、失敗の表示が出ないまま通常のログインとして戻る。cookie が残っても、
 * 通常のログインの開始(`signInWithInstagram`)が消すので乗っ取られない。
 */
export const REAUTH_COOKIE_MAX_AGE_SECONDS = 3600;
export const REAUTH_FAILED_MAX_AGE_SECONDS = 30;
export const DELETION_TOAST_MAX_AGE_SECONDS = 30;

/** 本製品の短命 cookie の共通属性(maxAge は呼出側)。 */
export const SHORT_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;

/** nonce の保管形(sha256 の hex)。 */
export function hashNonce(nonce: string): string {
  return createHash("sha256").update(nonce).digest("hex");
}

/**
 * nonce を発行し、sha256・開始のフローの code_challenge・期限(約 10 分後)を利用者ごとの 1 行へ upsert する
 * (押し直すと前の nonce・challenge は無効)。
 *
 * @returns nonce の平文(cookie へ入れる。DB には入れない)。
 * @throws 書込に失敗したとき(値は含めない)。
 */
export async function issueReauthNonce(userId: string, codeChallenge: string): Promise<string> {
  const nonce = randomBytes(32).toString("base64url");
  const admin = createAdminClient();
  const { error } = await admin
    .schema("private")
    .from("account_deletion_reauth")
    .upsert(
      {
        user_id: userId,
        nonce_hash: hashNonce(nonce),
        code_challenge: codeChallenge,
        expires_at: new Date(Date.now() + REAUTH_NONCE_MAX_AGE_SECONDS * 1000).toISOString(),
      },
      { onConflict: "user_id" },
    );
  if (error !== null) throw new Error("issueReauthNonce: upsert failed");
  return nonce;
}

/**
 * nonce を消費する(`delete … where user_id and nonce_hash and code_challenge and expires_at >= now` の 1 文。
 * 二重には使えない)。`codeChallenge` は、交換に使う verifier から作った値(照合をすり抜けさせない)。
 *
 * @returns 消費できたら true(行が 1 行消えた)。無い・別の値・期限切れ・二度目は false。
 */
export async function consumeReauthNonce(
  userId: string,
  nonce: string,
  codeChallenge: string,
): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .schema("private")
    .from("account_deletion_reauth")
    .delete()
    .eq("user_id", userId)
    .eq("nonce_hash", hashNonce(nonce))
    .eq("code_challenge", codeChallenge)
    .gte("expires_at", new Date().toISOString())
    .select("user_id");
  if (error !== null) return false;
  return data !== null && data.length === 1;
}

/**
 * PKCE の verifier の cookie 名(固定の名前。auth-js 2.112.3 は最後に始めたフローの写しをここへ書き、
 * `flowId` を渡さない交換はここだけを読む)。`storageKey` = `sb-${supabase の host の先頭}-auth-token`。
 */
export function pkceVerifierCookieName(): string {
  return `sb-${new URL(publicEnv.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0]}-auth-token-code-verifier`;
}

const BASE64_PREFIX = "base64-";

/** verifier の cookie の値から verifier を取り出す(`base64-` の接頭 → base64url → JSON の文字列 → `/` の前)。 */
function verifierFromCookieValue(value: string): string | null {
  try {
    let decoded = value;
    if (decoded.startsWith(BASE64_PREFIX)) {
      decoded = Buffer.from(decoded.slice(BASE64_PREFIX.length), "base64url").toString("utf8");
    }
    const parsed: unknown = JSON.parse(decoded);
    if (typeof parsed !== "string") return null;
    const verifier = parsed.split("/")[0];
    return verifier === undefined || verifier === "" ? null : verifier;
  } catch {
    return null;
  }
}

/**
 * verifier の cookie の値から、auth-js と同じ作り方の code_challenge(S256・base64url・padding なし)を作る。
 * 空・壊れた値・JSON でない値は例外にせず null(戻りの枝が 500 にならず、失敗の戻し方に進めるように)。
 */
export function codeChallengeFromVerifierCookie(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  const verifier = verifierFromCookieValue(value);
  if (verifier === null) return null;
  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * code を、**今のセッションの cookie を読まず・何も書かない** client で交換する。
 *
 * 渡すのは PKCE の verifier の cookie 1 つ(固定の名前・値)だけ。nonce の照合に使った verifier と GoTrue へ送る
 * verifier を必ず同じにする。交換で GoTrue が返す新しいセッションは cookie に書かれない
 * (`setAll` は何もしない)ので、今のセッション(U)は上書きされない。戻り値のセッションは呼出側が失効させる。
 */
export async function exchangeCodeWithoutSession(verifierCookie: string | null, code: string) {
  const client = createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return verifierCookie === null ? [] : [{ name: pkceVerifierCookieName(), value: verifierCookie }];
        },
        setAll() {
          // 書かない。今のセッションの cookie を上書きしない。
        },
      },
    },
  );
  return client.auth.exchangeCodeForSession(code);
}

/** 交換で今できた利用者が「未完了」(作家の状態が登録の途中 = registering)か。判定に失敗したら false(消さない)。 */
export async function isUncommittedUser(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin.schema("private").rpc("is_uncommitted_user", { p_user_id: userId });
  return error === null && data === true;
}
