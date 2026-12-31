/**
 * POST /auth/account-deletion/start — 退会の再確認(Instagram での再ログイン)の開始の窓口。
 *
 * 開始を Server Action でなくここに置く理由: Server Action の redirect は応答としてページの JS へ渡るので、ページで動く
 * XSS が認可 URL を手に入れて `force_reauth` を外せた。ここは Route Handler の 303 で返し、URL を JS へ渡さない。
 * あわせて、開始が作った PKCE のフローの code_challenge を nonce の行に結ぶ(戻りの照合は callback)。
 *
 * 手順:
 * 1. Origin の検証(必須。`x-forwarded-host` の先頭があればそれと、無ければ `host` と一致)。外れ・欠け・null → 403。
 * 1b. `sec-fetch-mode` があって `navigate` でない / `sec-fetch-dest` があって `document` でない → 403。
 *     (欠けていれば通す。fetch が IG の CORS の応答に安全を預けないための検査。)
 * 2. `getUser()`。無ければ 303 で `/login?next=<return_to>`。
 * 3. `signInWithOAuth({ custom:instagram, redirectTo:<origin>/auth/callback, skipBrowserRedirect, force_reauth })`。
 * 4. 認可 URL から code_challenge(method は s256)を読む。無ければ失敗。
 * 6'. 認可 URL(GoTrue)をブラウザへ渡さず、サーバから呼ぶ。接頭を照らし、`redirect: "manual"` で
 *     302 / 303 の `Location` を受け、IG の URL(https・`www.instagram.com`・`/oauth/authorize`・`state`・`force_reauth=true`)
 *     であることを照らす。外れたら失敗。ブラウザの連なりは「/start → IG」の 1 段になる。
 * 5. nonce を発行し、challenge とともに upsert。失敗なら失敗。(6' の後)
 * 6. 303 で IG の URL(末尾に `#weblink` を付ける。理由は `withWebLinkFragment`)へ。cookie `account-deletion-reauth=<nonce>`。本文は空。
 * 7. 失敗: 本人の `/<slug>`(または `return_to` が slug 配下ならそこ)へ 303 + `account-deletion-reauth-failed`。
 *
 * SEC-2: nonce・challenge・認可 URL をログ・本文に出さない。
 */

import type { Provider } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import {
  REAUTH_COOKIE,
  REAUTH_COOKIE_MAX_AGE_SECONDS,
  REAUTH_FAILED_COOKIE,
  REAUTH_FAILED_MAX_AGE_SECONDS,
  SHORT_COOKIE_OPTIONS,
  issueReauthNonce,
} from "@/lib/auth/account-deletion-reauth";
import { sanitizeNext, withWebLinkFragment } from "@/lib/auth/auth-flow";
import { publicEnv } from "@/lib/env-public";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const INSTAGRAM_PROVIDER = "custom:instagram" as Provider;

const INSTAGRAM_HOST = "www.instagram.com";
const INSTAGRAM_AUTHORIZE_PATH = "/oauth/authorize";

/** `data.url` が `NEXT_PUBLIC_SUPABASE_URL` の `/auth/v1/authorize` か(末尾の `/` の有無に依らない)。 */
function isExpectedAuthorizeUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    const base = new URL(publicEnv.NEXT_PUBLIC_SUPABASE_URL);
    const expected = new URL("auth/v1/authorize", base.href.endsWith("/") ? base.href : `${base.href}/`);
    return (
      url.origin === expected.origin &&
      url.pathname === expected.pathname &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

/**
 * GoTrue の認可 URL をサーバから 1 回呼び、IG の URL(Location)を返す。外れ・例外・時間切れは null。
 * cookie も利用者のセッションも付けない。応答の本文と Location はログに出さない(SEC-2)。
 */
async function resolveInstagramUrl(authorizeUrl: string): Promise<string | null> {
  try {
    const res = await fetch(authorizeUrl, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { apikey: publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY },
    });
    if (res.status !== 302 && res.status !== 303) return null;
    const location = res.headers.get("location");
    if (location === null) return null;
    const url = new URL(location); // 絶対 URL でなければ例外
    if (
      url.protocol !== "https:" ||
      url.host !== INSTAGRAM_HOST ||
      url.pathname !== INSTAGRAM_AUTHORIZE_PATH ||
      url.username !== "" ||
      url.password !== "" ||
      (url.searchParams.get("state") ?? "") === "" ||
      url.searchParams.get("force_reauth") !== "true"
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function forbidden(): NextResponse {
  return new NextResponse(null, { status: 403 });
}

/** 比べる host: `x-forwarded-host` の先頭があればそれだけ、無ければ `host`。 */
function expectedHost(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-host");
  if (forwarded !== null && forwarded.trim() !== "") {
    return forwarded.split(",")[0]!.trim();
  }
  const host = request.headers.get("host");
  return host !== null && host !== "" ? host : null;
}

/** 手順 1・1b。通れば true。 */
function isAllowedRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const expected = expectedHost(request);
  if (originHost === "" || expected === null || originHost !== expected) return false;

  const mode = request.headers.get("sec-fetch-mode");
  if (mode !== null && mode !== "navigate") return false;
  const dest = request.headers.get("sec-fetch-dest");
  if (dest !== null && dest !== "document") return false;
  return true;
}

async function readReturnTo(request: NextRequest): Promise<string | null> {
  try {
    const form = await request.formData();
    const value = form.get("return_to");
    return typeof value === "string" ? sanitizeNext(value) : null;
  } catch {
    return null;
  }
}

function redirectTo(request: NextRequest, pathname: string, search?: Record<string, string>): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  for (const [k, v] of Object.entries(search ?? {})) url.searchParams.set(k, v);
  return NextResponse.redirect(url, 303);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAllowedRequest(request)) return forbidden();

  const returnTo = await readReturnTo(request);
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) {
    return returnTo === null
      ? redirectTo(request, "/login")
      : redirectTo(request, "/login", { next: returnTo });
  }

  const failure = async (): Promise<NextResponse> => {
    let slug: string | null = null;
    try {
      const { data } = await supabase
        .schema("private")
        .from("profiles")
        .select("url_slug")
        .eq("id", user.id)
        .maybeSingle();
      slug = data?.url_slug ?? null;
    } catch {
      slug = null;
    }
    let response: NextResponse;
    if (slug === null) {
      response = redirectTo(request, "/login");
    } else {
      const base = `/${slug}`;
      const target =
        returnTo !== null && (returnTo === base || returnTo.startsWith(`${base}/`)) ? returnTo : base;
      // return_to の path だけを使う(query は持ち込まない)。
      const pathOnly = target.split("?")[0]!.split("#")[0]!;
      response = redirectTo(request, pathOnly);
      response.cookies.set(REAUTH_FAILED_COOKIE, "1", {
        ...SHORT_COOKIE_OPTIONS,
        maxAge: REAUTH_FAILED_MAX_AGE_SECONDS,
      });
    }
    if (request.cookies.get(REAUTH_COOKIE) !== undefined) {
      response.cookies.set(REAUTH_COOKIE, "", { ...SHORT_COOKIE_OPTIONS, maxAge: 0 });
    }
    return response;
  };

  const host = expectedHost(request);
  if (host === null) return failure();
  const proto = request.headers.get("x-forwarded-proto") ?? "https";

  let authorizeUrl: string;
  let codeChallenge: string;
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: INSTAGRAM_PROVIDER,
      options: {
        redirectTo: `${proto}://${host}/auth/callback`,
        skipBrowserRedirect: true,
        queryParams: { force_reauth: "true" },
      },
    });
    if (error !== null || data.url === null || data.url === undefined) return failure();
    const params = new URL(data.url).searchParams;
    const challenge = params.get("code_challenge");
    const method = params.get("code_challenge_method");
    if (challenge === null || challenge === "" || method === null || method.toLowerCase() !== "s256") {
      return failure();
    }
    if (!isExpectedAuthorizeUrl(data.url)) return failure();
    authorizeUrl = data.url;
    codeChallenge = challenge;
  } catch {
    return failure();
  }

  const instagramUrl = await resolveInstagramUrl(authorizeUrl);
  if (instagramUrl === null) return failure();

  let nonce: string;
  try {
    nonce = await issueReauthNonce(user.id, codeChallenge);
  } catch {
    return failure();
  }

  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: withWebLinkFragment(instagramUrl) },
  });
  response.cookies.set(REAUTH_COOKIE, nonce, {
    ...SHORT_COOKIE_OPTIONS,
    maxAge: REAUTH_COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}
