/**
 * 公開(NEXT_PUBLIC_*)環境変数のバリデーション。
 *
 * 本ファイルは **Client バンドルに混入してよい公開変数のみ** を扱う。サーバ専用の
 * Service Role / Instagram Secret / Resend キー等は一切 import しない(物理分離)。
 * これにより Client から `@/lib/env-public` を import してもサーバ秘匿は到達不能。
 *
 * 設計方針(`supabase/functions/instagram-userinfo/index.ts` の DI スタイル踏襲):
 * - `parsePublicEnv(raw)` を **副作用ゼロの純粋関数** として export し、Vitest が
 *   `process.env` 非依存で検証できるようにする。
 * - module top-level で一度だけ `process.env` を parse し `publicEnv` を export する。
 * - パース失敗メッセージには **値を含めない**(変数名のみ。秘匿)。
 */

import { z } from "zod";

// strict な CSP('unsafe-eval' なし)の下で zod 4 の JIT(`new Function`)は eval の
// securitypolicyviolation を 1 件出す(core/util.ts allowsEval)。同じ検査を JIT 無しで行わせる。
// client の zod の最初の parse より前に置く(client で zod を使うのはこの module だけ)。
z.config({ jitless: true });

/**
 * 公開環境変数スキーマ。`NEXT_PUBLIC_*` は Client に露出してよい前提の変数のみ。
 * - URL は形式検証(`z.url()`)。失敗時メッセージは変数名のみ(値非出力)。
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  // Turnstile site key(Contact フォーム widget。公開してよい・Client バンドル混入可)。
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1),
});

/** {@link parsePublicEnv} が返す公開環境変数の型。 */
export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * 公開環境変数を検証する純粋関数(副作用なし)。
 *
 * @param raw - 検証対象(テストでは任意のオブジェクトを注入。実呼出はリテラルメンバ参照の
 *   オブジェクトリテラル=下記 publicEnv 参照。`process.env` 丸渡しはクライアントで空になる)。
 * @returns 検証済みの公開環境変数。
 * @throws バリデーション失敗時。message は **変数名のみ** を含み、値は含めない。
 */
export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const result = publicEnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(formatEnvError(result.error));
  }
  return result.data;
}

/**
 * Zod エラーから **変数名のみ** を抽出した安全なメッセージを生成する。
 * 値(`result.error` の `input`)は一切含めない(SEC-2 / 秘匿)。
 *
 * @param error - `safeParse` の失敗 error。
 * @returns 例: `Invalid environment variables: NEXT_PUBLIC_SUPABASE_URL`。
 */
function formatEnvError(error: z.ZodError): string {
  const names = error.issues.map((issue) => issue.path.join("."));
  const unique = [...new Set(names)];
  return `Invalid environment variables: ${unique.join(", ")}`;
}

/**
 * module ロード時に一度だけ検証した公開環境変数。
 * 不正/欠落なら即座に throw(fail-fast)。
 *
 * YOU MUST: `process.env` を丸ごと渡さず、各変数を `process.env.NEXT_PUBLIC_X` の
 * **リテラルメンバ参照**で列挙する。Next.js のクライアント向けインライン化は
 * リテラル参照のみが対象で、丸渡し(動的参照)はクライアントバンドルで全変数が
 * undefined になり module 評価時に throw する(実機で確認)。
 */
export const publicEnv: PublicEnv = parsePublicEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
});
