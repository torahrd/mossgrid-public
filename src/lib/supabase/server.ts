/**
 * サーバ側 Supabase クライアント(@supabase/ssr)。
 *
 * 2 種を提供する:
 * - `createClient()`     : anon キー + リクエスト Cookie バインド。RLS 適用下で本人として
 *                          操作する通常経路(Server Component / Server Action / Route Handler)。
 * - `createAdminClient()`: Service Role キー。RLS バイパス。Cookie 非依存・セッション無保持。
 *                          Vault 操作 / Contact / Webhook / `/deletion-status` の台帳の書込と confirmation_code の照会など、
 *                          §2 アクセスパス上 service_role 専用の経路のみで使う。
 *
 * Cookie は @supabase/ssr 推奨の `getAll` / `setAll` パターンで扱う(個別 get/set/remove は
 * 使わない)。token の永続化(リフレッシュ書き戻し)は middleware の `updateSession` が担う。
 * Server Component から呼ばれた場合は Cookie 書き込みが不可なため `setAll` の例外を握りつぶす
 * (middleware がセッションを更新している前提)。
 *
 * セキュリティ(§12):Service Role は **Server のみ**。`createAdminClient` は
 * Cookie に一切触れず、ユーザー由来セッションを持たない。token をログ出力しない。
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "@/lib/database.types";
import { env } from "@/lib/env";
import { publicEnv } from "@/lib/env-public";
import { API_GATE_HEADER, getApiGateKey } from "@/lib/supabase/api-gate";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";

/**
 * anon キー + Cookie バインドのサーバクライアントを生成する(async)。
 *
 * RLS 適用下で本人としてアクセスする通常経路で使う。`Database` 型を付与して
 * クエリ結果に型を効かせる。
 *
 * 全要求に Data API の合言葉ヘッダ(`x-mossgrid-api-gate`)を付ける(DB の pre-request が照合。
 * api-gate.ts)。合言葉を取得できなければ throw し、合言葉なしの client は返さない。
 *
 * @returns 当該リクエストの Cookie にバインドされた Supabase クライアント。
 */
export async function createClient() {
  const [cookieStore, apiGateKey] = await Promise.all([cookies(), getApiGateKey()]);

  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      global: { headers: { [API_GATE_HEADER]: apiGateKey } },
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        // 第 2 引数(キャッシュ抑止 header)は受けない。cookies() の store は cookie しか書けず、
        // header を付ける手が無い(Supabase 公式 auth/server-side/creating-a-client の Next.js の節:
        // Server Components では付けられず、header の書込は Proxy が担う)。refresh の header は proxy が付ける。
        // callback の 307 にキャッシュ抑止が要るかは、前段の CDN を決めるときに見る。
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Component からの呼び出しでは Cookie 書き込みが不可。
            // セッションのリフレッシュ書き戻しは middleware(updateSession)が担うため、
            // ここでの失敗は無視してよい(@supabase/ssr 推奨挙動)。
          }
        },
      },
    },
  );
}

/**
 * Service Role キーのサーバクライアントを生成する(RLS バイパス)。
 *
 * Cookie に依存せず、ユーザーセッションを一切保持しない:
 * - `persistSession: false` / `autoRefreshToken: false`。
 * - `getAll` は常に空を返し、`setAll` は no-op(Cookie 経路を物理的に断つ)。
 *
 * Vault 操作・Webhook・`/deletion-status` の台帳の書込と confirmation_code の照会など service_role 専用経路でのみ使う。
 *
 * @returns Service Role 権限の Supabase クライアント(Cookie 非依存)。
 */
export function createAdminClient() {
  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      cookies: {
        getAll() {
          return [];
        },
        setAll() {
          // no-op: Service Role はセッション Cookie を読み書きしない。
        },
      },
    },
  );
}
