/**
 * GET /api/works/[slug] — 作家のページの作品の一覧の続き(works-no-limit・spec §11 P-1・P-2・P-5・§6 #10)。
 *
 * - `?c=<続きの印>`: 続きの印(`<l>.<カーソル>`。`works-page.ts` の `parseNext`)。無ければ 1 ページ目(`/[slug]` の SSR と同じ使い回しの値)。
 * - 応答(どれも `Cache-Control: no-store`):
 *   - 200 `{works, next, broken, fetchedAt, ageMs}`: `next` が null = もう無い・`broken` = 続きがあるのに印を作れない。
 *     `fetchedAt` = Instagram から取り始めた時刻・`ageMs` = 応答を作った時の now − `fetchedAt`。
 *   - 400 `bad_request`: `c` が 1,024 字を超える・`parseNext` で読めない。DB も IG も呼ばない。
 *   - 404 `not_found`: slug の形の外れ・予約語・slug の行が無い。
 *   - 409 `stale`: IG が続きを 4xx で断った(印の元の投稿が消された時など。枠の超過の 4xx を除く)。
 *   - 503 `unavailable`: token が無い・IG の 5xx・通信の失敗・タイムアウト・枠の超過。
 * - 返すのは、slug の作家の公開の作品だけ。token・`paging`(`paging.next`)・IG の利用者 ID・IG の URL は本文に入れない(SEC-2)。
 *   呼ぶ IG の id と token は毎回 slug から引く(印に別の作家のカーソルが入っていても使わない)。
 * - ログは種別だけ。印・slug・token は出さない。
 * - 回数の枠は置かない(spec §11 P-5)。
 */

import { NextResponse, type NextRequest } from "next/server";

import { loadPortfolioMediaPage } from "@/lib/portfolio/load-portfolio";
import { C_PARAM_MAX_LENGTH, parseNext } from "@/lib/portfolio/works-page";
import { isReservedSlug } from "@/lib/setup/reserved-slugs";
import { validateSlugFormat } from "@/lib/setup/slug";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function json(status: number, body: unknown): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await context.params;
  if (!validateSlugFormat(slug).ok || isReservedSlug(slug)) {
    return json(404, { error: "not_found" });
  }

  const c = request.nextUrl.searchParams.get("c");
  if (c !== null && (c.length > C_PARAM_MAX_LENGTH || parseNext(c) === null)) {
    return json(400, { error: "bad_request" });
  }

  let result: Awaited<ReturnType<typeof loadPortfolioMediaPage>>;
  try {
    result = await loadPortfolioMediaPage(slug, c ?? undefined);
  } catch {
    // SEC-2: 例外の中身(token・URL を含みうる)は出さない。
    console.warn("[api/works] unavailable (exception)");
    return json(503, { error: "unavailable" });
  }

  if (result === null) return json(404, { error: "not_found" });
  if (result.kind === "stale") {
    console.warn("[api/works] stale");
    return json(409, { error: "stale" });
  }
  if (result.kind !== "ok") {
    console.warn(`[api/works] unavailable (${result.kind})`);
    return json(503, { error: "unavailable" });
  }
  return json(200, {
    works: result.works,
    next: result.next,
    broken: result.broken,
    fetchedAt: result.fetchedAt,
    ageMs: result.ageMs,
  });
}
