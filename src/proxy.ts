/**
 * 認証ゲートウェイ proxy。
 *
 * Next.js 16(v16.0.0)で `middleware` 規約は `proxy` に**改名**された
 * (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md L11)。
 * 本 PF は正規規約に従い `proxy.ts` / `export function proxy` を採用する
 * (`export const config.matcher` は middleware 時代と同形)。
 *
 * `src/lib/supabase/middleware.ts` の `updateSession` を**拡張**(案A):
 * - cookie 透過 + `getUser()` による token refresh を保持(@supabase/ssr 規約)。
 * - 同一クライアントで `getClaims()` を呼び、JWT custom claim(`display_name_set` /
 *   `url_slug`)を読む。claim は `@/lib/auth/claims` の `CLAIM_*` 定数経由で抽出する。
 * - `decideRedirect`(spec §4 L200-206 の path × auth マトリクス正本)に結線。
 * - 公開 `/[slug]` は未列挙 path として通過させる。
 * - redirect 応答にも **refresh 後の cookie を引き継ぐ**(失効ループ防止)。
 *
 * 包括 CSP:request ごとに nonce を作り、CSP を request ヘッダ
 * (Next が描画中に nonce を読む)と全応答(redirect を含む)に付ける。値は
 * `src/lib/security/csp.ts`。`next.config.ts` には CSP を置かない。matcher が外す path
 * (`_next/static/` 配下・`favicon.ico`・`robots.txt`)は完全一致で、
 * HTML の文書にならないので CSP を付けない。`sitemap.xml` は置いておらず 404 の HTML になるので、除外しない。`/_next/image` は画像最適化を切ってあり Next の 404 の
 * HTML になるので、除外せず CSP を付ける。除外を前方一致にすると `robots.txt1` のような
 * 登録できる slug の公開ページが proxy を外れ CSP が付かない。
 *
 * 枠の許可(spec §12):`?preview=1` の付いた作家の 3 ページだけ、同じサイトの枠に出せる(作家画面の左のプレビュー)。
 * その時だけ `x-mg-preview: 1` を上流の request に付け、`X-Frame-Options: SAMEORIGIN` と `frame-ancestors 'self'` にする。
 * ほかの全部は `DENY` と `'none'`。外から来た `x-mg-preview` は必ず消す。
 *
 * 認可は proxy 単独に依存しない(proxy.md L213-215):Server Function は対象 path への POST
 * として実行され、matcher 除外や route 移動で proxy カバレッジが静かに外れ得る。各 Server
 * Action / Route Handler は**自前で認可を再確認**する(本 proxy は最適化的ガードに留める)。
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { decideRedirect } from "@/lib/auth/auth-flow";
import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env-public";
import { previewPath } from "@/lib/portfolio/pages";
import { buildContentSecurityPolicy, createNonce } from "@/lib/security/csp";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // --- 包括 CSP:nonce とポリシーを request ごとに作る ----------------
  // 組み立ては外部に依存せず投げない。client が送った同名ヘッダはここで上書きされる。
  const nonce = createNonce();
  const preview =
    request.nextUrl.searchParams.get("preview") === "1" && previewPath(request.nextUrl.pathname);
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    frameable: preview,
  });
  request.headers.delete("x-mg-preview");
  if (preview) request.headers.set("x-mg-preview", "1");
  request.headers.set("x-nonce", nonce);
  request.headers.set("content-security-policy", csp);
  const withSecurityHeaders = (response: NextResponse): NextResponse => {
    response.headers.set("Content-Security-Policy", csp);
    response.headers.set("X-Frame-Options", preview ? "SAMEORIGIN" : "DENY");
    return response;
  };

  // --- updateSession 相当: cookie 透過 + refresh -----------------------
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

  // セッションのリフレッシュ。getUser() は必須(省略するとランダムにログアウトされ得る)。
  // 認証済か否かはここで確定する(getClaims は cookie の JWT decode で claim を読む)。
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // JWT custom claim(display_name_set / url_slug)をローカル検証で取得(GA、Edge 互換)。
  // getUser() が anon を返した場合 claims は null になり得る(decideRedirect 側で既定値に畳む)。
  const { data: claimsData } = await supabase.auth.getClaims();

  // --- path × auth 判断(proxy が持つ) ---------------------------------------
  // method を渡す理由: Server Action の POST は redirect しない(Next.js proxy 文書:
  // Server Function は route への POST として処理され、認可は各 Function の中で確かめる)。
  const decision = decideRedirect({
    method: request.method,
    pathname: request.nextUrl.pathname,
    isAuthenticated: user !== null,
    claims: claimsData?.claims ?? null,
  });

  if (decision.type === "redirect") {
    const url = request.nextUrl.clone();
    // to は "/path" または "/path?next=/x" 形式。pathname と search を分離して反映。
    const [pathPart, searchPart] = decision.to.split("?", 2);
    url.pathname = pathPart ?? decision.to;
    url.search = searchPart !== undefined ? `?${searchPart}` : "";

    // redirect 応答にも refresh 後 cookie を引き継ぐ(失効ループ防止)。
    const redirectResponse = NextResponse.redirect(url);
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    for (const [key, value] of Object.entries(cacheHeaders)) {
      redirectResponse.headers.set(key, value);
    }
    return withSecurityHeaders(redirectResponse);
  }

  return withSecurityHeaders(supabaseResponse);
}

/**
 * matcher: 静的アセット・metadata ファイルを**完全一致**(末尾固定・`.` はエスケープ)で
 * 除外し、それ以外の全 path で実行。
 *
 * `/[slug]` は未列挙通過の公開面。`/api/*` `/auth/callback` も通過扱いだが、cookie refresh を効かせる
 * ため matcher からは除外しない(Server Action は対象 path への POST として実行されるため、
 * カバレッジを落とさない方針)。
 */
export const config = {
  matcher: [
    "/((?!_next/static/|favicon\\.ico$|robots\\.txt$).*)",
  ],
};
