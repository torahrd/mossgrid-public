/**
 * code の交換(`exchangeCodeForSession`)の失敗を、監視で数える種類に分ける純粋関数。
 *
 * - 500 以上の状態コード、または 0(通信の失敗)→ `oauth_fail_server`(Supabase の認証側の障害。外から増やせない)。
 * - それ以外(400〜499・`status` が `undefined`)→ `oauth_fail_exchange`(数えるだけ。でたらめな code で誰でも起こせる)。
 *
 * `status` が `undefined` になるのは、5xx でない応答の本文が JSON でないとき(実測では 403 の HTML)。
 * Supabase の前段が要求の中身を断った形と区別できないので、外から起こせる側に置く。
 * 実物の supabase-js(auth-js 2.118.0)の返し方は `exchange-error.test.ts` の X-*。
 *
 * Next.js の route のファイルは決まった名前以外を export できないので、分けの関数はここに置く。
 */

import type { OpsEventKind } from "@/lib/ops/health";

export type ExchangeFailKind = Extract<OpsEventKind, "oauth_fail_server" | "oauth_fail_exchange">;

/** `exchangeCodeForSession` が返す `error`(`AuthError`)のうち、分けに使う欄だけ。 */
export interface ExchangeErrorLike {
  status?: number | undefined;
}

export function classifyExchangeError(error: ExchangeErrorLike): ExchangeFailKind {
  const status = error.status;
  if (typeof status === "number" && (status === 0 || status >= 500)) return "oauth_fail_server";
  return "oauth_fail_exchange";
}

/**
 * 交換で得たセッションが OAuth(Instagram)の戻りか。GoTrue の access token の `amr` の最初の `method` が
 * `"oauth"` のときだけ true(GoTrue v2.192.0 `internal/models/factor.go`)。
 * 作家は GoTrue の `PUT /user` でメールの付け替えを PKCE で頼むと、provider_token の無い code を自分で作れる
 * (`amr` は `"email_change"`)。その失敗を `oauth_fail_server` に数えないために使う。
 * 署名は見ない(GoTrue から今受け取った token で、数える種類を決めるだけ。認可には使わない)。
 * 読めない・形が違うときは false(数えない側)。
 */
export function isOAuthSession(accessToken: string | null | undefined): boolean {
  if (typeof accessToken !== "string") return false;
  try {
    const part = accessToken.split(".")[1];
    if (part === undefined) return false;
    const payload: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    if (typeof payload !== "object" || payload === null) return false;
    const amr = (payload as { amr?: unknown }).amr;
    if (!Array.isArray(amr) || amr.length === 0) return false;
    const first: unknown = amr[0];
    return typeof first === "object" && first !== null && (first as { method?: unknown }).method === "oauth";
  } catch {
    return false;
  }
}
