/**
 * ログイン画面(`/login`)の `?error=<code>` バナー文言を決める純粋関数。
 *
 * 副作用ゼロ・依存ゼロ(env / Supabase / React 非依存)。Vitest が直接検証できる。
 *
 * 正本:
 * - エラーコード集合: OAuth callback 失敗の 5 コード = `CallbackErrorCode`(spec §4 L186)。
 *   `/login` の `?error=` は callback 失敗(spec §10 L463「OAuth callback 失敗(error param)
 *   → /login?error=<code>」)由来に限られるため、`CallbackErrorCode` を網羅性の正本とする。
 * - 文言の出所: spec §6。`oauth_denied` のみ「連携がキャンセルされました」、
 *   他の既知コードは汎用文(hf-anon の Login バナー逐語「ログインできませんでした。…」)。
 *
 * 設計:
 * - コード集合は `CallbackErrorCode`(union)を import し、`Record<CallbackErrorCode, string>` で
 *   網羅を**型で担保**する(コードが増えたら本マップの未充足を tsc が検出する)。
 * - 未知・空・undefined は `null` を返し、バナーを描画しない(画面側で `null` 判定)。
 */

import type { CallbackErrorCode } from "@/lib/auth/auth-flow";

/**
 * callback 失敗 5 コード → 表示文言の写像(網羅を型で担保)。
 *
 * spec §6 の throw vs return 方針(想定内は画面内表示、`error.tsx` に出さない)に従い、
 * これらは `/login` 画面内のバナー文言として静的に持つ。SEC-2: token / 内部詳細は出さない。
 */
const LOGIN_ERROR_MESSAGES: Record<CallbackErrorCode, string> = {
  // 認可拒否のみ専用文言。
  oauth_denied: "連携がキャンセルされました。もう一度お試しください。",
  // 以下は汎用文(hf-anon Login バナー逐語)。内部原因は露出しない。
  oauth_state_mismatch:
    "ログインできませんでした。時間をおいて、もう一度お試しください。",
  token_exchange_failed:
    "ログインできませんでした。時間をおいて、もう一度お試しください。",
  profile_lookup_failed:
    "ログインできませんでした。時間をおいて、もう一度お試しください。",
  unexpected:
    "ログインできませんでした。時間をおいて、もう一度お試しください。",
};

/**
 * `?error=<code>` を表示文言に写像する。
 *
 * @param code `searchParams.error`(URL クエリ由来の任意文字列、または undefined)。
 * @returns 既知コードなら表示文言、未知 / 空 / undefined なら `null`(バナー非表示)。
 */
export function loginErrorMessage(code: string | undefined): string | null {
  if (code === undefined || code === "") return null;
  if (Object.prototype.hasOwnProperty.call(LOGIN_ERROR_MESSAGES, code)) {
    return LOGIN_ERROR_MESSAGES[code as CallbackErrorCode];
  }
  return null;
}
