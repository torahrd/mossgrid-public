/**
 * サーバ専用環境変数のバリデーション。
 *
 * 本ファイルは Service Role / Instagram Secret / Resend キーなど **サーバ秘匿** を扱う。
 * 先頭の `import "server-only"` で Client バンドルへの混入をビルド時に遮断する
 * (誤って Client Component から import すると next がビルドエラーにする)。加えて
 * 公開変数は `@/lib/env-public` に物理分離してあり、本ファイルは秘匿のみを抱える。
 *
 * 設計方針(`supabase/functions/instagram-userinfo/index.ts` の DI スタイル踏襲):
 * - `parseServerEnv(raw)` を **副作用ゼロの純粋関数** として export し、Vitest が
 *   `process.env` 非依存で検証できるようにする。
 * - module top-level で一度だけ `process.env` を parse し `env` を export する。
 * - パース失敗メッセージには **値を含めない**(変数名のみ。SEC-2 / 秘匿)。
 *
 * 検証対象(spec):Supabase 3 + Instagram 2 + Resend 2 + Turnstile secret 1。
 * 公開 Supabase 2 + Turnstile site key 1 は `@/lib/env-public` 側。
 * Turnstile は B8 で導入済(秘匿側 = siteverify 用 `TURNSTILE_SECRET_KEY`)。
 */

import "server-only";

import { z } from "zod";

/**
 * サーバ専用環境変数スキーマ。
 * - URL/email は形式検証。失敗時メッセージは変数名のみ(値非出力)。
 * - キー類は最低限「非空」を要求(値の中身は検証しない=ログにも出さない)。
 */
const serverEnvSchema = z.object({
  // アプリの確定本番 URL。Meta callback(Data Deletion Request)が返す
  // `?code=<confirmation_code>` 付き戻り URL のベースに使う(外部 Meta へ返す正規 URL を
  // headers() 由来の偽装ホストから組ませないための信頼 env。spec §15)。
  // 例: https://example.com(末尾スラッシュなし)。
  APP_PUBLIC_URL: z.url(),
  // Supabase(サーバ専用)
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Instagram(OAuth callback の Long-Lived 交換 / signed_request 検証用)
  INSTAGRAM_APP_ID: z.string().min(1),
  INSTAGRAM_APP_SECRET: z.string().min(1),
  // Resend(OTP / Contact メール送信)
  RESEND_API_KEY: z.string().min(1),
  RESEND_FROM_EMAIL: z.email(),
  // Turnstile(Contact フォーム siteverify。秘匿。Resend キー同様「非空」のみ)
  TURNSTILE_SECRET_KEY: z.string().min(1),
});

/** {@link parseServerEnv} が返すサーバ環境変数の型。 */
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * サーバ環境変数を検証する純粋関数(副作用なし)。
 *
 * @param raw - 検証対象(通常 `process.env`。テストでは任意のオブジェクトを注入)。
 * @returns 検証済みのサーバ環境変数。
 * @throws バリデーション失敗時。message は **変数名のみ** を含み、値は含めない。
 */
export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(formatEnvError(result.error));
  }
  return result.data;
}

/**
 * Zod エラーから **変数名のみ** を抽出した安全なメッセージを生成する。
 * 値(`issue.input`)は一切含めない(SEC-2 / 秘匿)。
 *
 * @param error - `safeParse` の失敗 error。
 * @returns 例: `Invalid environment variables: INSTAGRAM_APP_SECRET`。
 */
function formatEnvError(error: z.ZodError): string {
  const names = error.issues.map((issue) => issue.path.join("."));
  const unique = [...new Set(names)];
  return `Invalid environment variables: ${unique.join(", ")}`;
}

/**
 * 監視だけが使う環境変数。`serverEnvSchema`(起動時に必ず読む一覧)には足さない:
 * 足すと、運営者が Vercel に入れるまで Preview の全画面が落ちる。
 * 使うときに {@link getOpsEnv} で読み、無ければ監視の口と預かりの口・配送の口が 401 を返す(設定の有無を外に示さない)。
 */
const opsEnvSchema = z.object({
  // Google Cloud の Uptime check が `Authorization: Bearer <OPS_HEALTH_SECRET>` で送る合言葉(32 字以上の英数字)。
  // Vercel Cron が決まった名前で送る合言葉とは別の名前にする(Vercel Cron は使わない)。
  OPS_HEALTH_SECRET: z
    .string()
    .min(32)
    .regex(/^[A-Za-z0-9]+$/),
});

/** {@link parseOpsEnv} が返す監視用の環境変数の型。 */
export type OpsEnv = z.infer<typeof opsEnvSchema>;

/**
 * 監視用の環境変数を検証する純粋関数(副作用なし)。
 *
 * @param raw - 検証対象(通常 `process.env`)。
 * @throws バリデーション失敗時。message は **変数名のみ** を含み、値は含めない。
 */
export function parseOpsEnv(raw: Record<string, string | undefined>): OpsEnv {
  const result = opsEnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(formatEnvError(result.error));
  }
  return result.data;
}

/**
 * 使うときに監視用の環境変数を読む。無い・形が違う場合は null(投げない。値も出さない)。
 * 呼び出し側は null なら 401 を返し、合言葉の照合にも DB にも進まない。
 */
export function getOpsEnv(raw: Record<string, string | undefined> = process.env): OpsEnv | null {
  try {
    return parseOpsEnv(raw);
  } catch {
    return null;
  }
}

/**
 * Resend の窓口(Webhook)の署名の秘密。`serverEnvSchema` には足さない:
 * 足すと、Vercel に入れるまで Preview と本番の全画面が起動で落ちる(`OPS_HEALTH_SECRET` と同じ・spec §15)。
 * 使うときに {@link getResendWebhookEnv} で読み、無い・形が違うときは受け口が 400 を返す(設定の有無を外に示さない)。
 * 形は `whsec_` で始まり後ろが 1 字以上だけを見る。本物の秘密の字種と長さは未実測で、違う値は署名の照合が 400 にするので、
 * 縛って防げる損が無い。
 */
const resendWebhookEnvSchema = z.object({
  RESEND_WEBHOOK_SECRET: z.string().regex(/^whsec_\S+$/),
});

/** {@link parseResendWebhookEnv} が返す窓口用の環境変数の型。 */
export type ResendWebhookEnv = z.infer<typeof resendWebhookEnvSchema>;

/**
 * 窓口用の環境変数を検証する純粋関数(副作用なし)。
 *
 * @param raw - 検証対象(通常 `process.env`)。
 * @throws バリデーション失敗時。message は **変数名のみ** を含み、値は含めない。
 */
export function parseResendWebhookEnv(raw: Record<string, string | undefined>): ResendWebhookEnv {
  const result = resendWebhookEnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(formatEnvError(result.error));
  }
  return result.data;
}

/**
 * 使うときに窓口用の環境変数を読む。無い・形が違う場合は null(投げない。値も出さない)。
 * 呼び出し側は null なら 400 を返し、署名の照合にも DB にも進まない。
 */
export function getResendWebhookEnv(
  raw: Record<string, string | undefined> = process.env,
): ResendWebhookEnv | null {
  try {
    return parseResendWebhookEnv(raw);
  } catch {
    return null;
  }
}

/**
 * module ロード時に一度だけ検証したサーバ環境変数。
 * 不正/欠落なら即座に throw(fail-fast)。
 */
export const env: ServerEnv = parseServerEnv(process.env);
