/**
 * Supabase セッション更新の middleware ヘルパ(@supabase/ssr 推奨パターン)。
 *
 * `updateSession(request)` はリクエストごとにセッションをリフレッシュし、リフレッシュされた
 * token を **リクエストにも応答にも** 書き戻して返す。これにより Server Component / Server Action /
 * Route Handler が最新セッションを参照でき、token の失効ループ(繰り返しリフレッシュ失敗 →
 * ログアウト)を防ぐ。
 *
 * 本ファイルは **セッション更新のみ** を責務とする。
 * path × auth の判定(保護ルートのリダイレクト等)は **proxy が持ち**、
 * ルート直下の `proxy.ts`(Next.js 16 で `middleware` から改名)本体で実装済み。proxy は
 * 本ヘルパの cookie 透過 + `getUser()` refresh と同等のロジックを内包したうえで `getClaims()` +
 * `decideRedirect`(`@/lib/auth/auth-flow`)に結線する(案A: updateSession の拡張)。
 *
 * 本 `updateSession` 自体は proxy では直接使用しない(proxy が同等処理を内包)が、判定を伴わない
 * 純粋なセッション更新が必要な経路のために残置する。判定ロジックはここに足さないこと。
 *
 * 重要(@supabase/ssr の規約):
 * - `getUser()` を呼んでセッションをリフレッシュすること。これを省くとランダムにログアウトされる。
 * - 返した `supabaseResponse` をそのまま使うこと(新しい応答を作る場合は Cookie を引き継ぐ)。
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env-public";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";

/**
 * リクエストの Supabase セッションをリフレッシュし、Cookie を書き戻した応答を返す。
 *
 * @param request - 受信リクエスト。
 * @returns セッション Cookie を反映した `NextResponse`(以降の処理はこの応答を引き継ぐこと)。
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let supabaseResponse = NextResponse.next({ request });
  // ssr 0.12.6 以降、setAll の第 2 引数(キャッシュ抑止 header)は client ごとに最初の 1 回だけ渡る。
  // 覚えておいて、応答を作り直すたびに載せる(CDN が Set-Cookie 付きの応答を保存しないため)。
  const cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          Object.assign(cacheHeaders, headers);
          // まずリクエスト側 Cookie を更新し、その request で応答を作り直してから
          // 応答側にも Cookie を書く(@supabase/ssr 推奨の二重書き)。
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          supabaseResponse = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            supabaseResponse.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(cacheHeaders)) {
            supabaseResponse.headers.set(key, value);
          }
        },
      },
    },
  );

  // セッションのリフレッシュ。getUser() 呼び出しは必須(省略するとログアウトされ得る)。
  // 認可判定・リダイレクトはここで行わない(proxy が持つ)。
  await supabase.auth.getUser();

  return supabaseResponse;
}
