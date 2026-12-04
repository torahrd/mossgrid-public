/**
 * ブラウザ側 Supabase クライアント(@supabase/ssr)。
 *
 * Client Component から使う anon キーのクライアント。`createBrowserClient` は Cookie 経由で
 * セッションを共有し、サーバ側(server.ts)と整合する。
 *
 * セキュリティ(§12):
 * - 公開変数(`publicEnv`)のみを参照し、Service Role / サーバ秘匿(`@/lib/env`)を
 *   **静的に import しない**(Client バンドルに秘匿を到達不能にする)。
 */

import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env-public";

/**
 * ブラウザ用の anon Supabase クライアントを生成する。
 *
 * @returns `Database` 型付きの Browser クライアント。
 */
export function createClient() {
  return createBrowserClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
