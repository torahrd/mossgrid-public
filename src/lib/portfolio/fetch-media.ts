/**
 * Instagram `/<IG_ID>/media` の取得オーケストレーション(Server 専用・薄い fetch・DI 可)。
 *
 * 設計:
 * - media メタ取得(id/caption/media_type/media_url/thumbnail_url/timestamp/children)は
 *   Server 経路のみ。1 ページ目は `/[slug]` の Server Component、2 ページ目以降は Route Handler
 *   `GET /api/works/[slug]`(spec §6 #10・§11 P-1)が呼ぶ。中継窓口は OAuth userinfo 専用(変えない)。
 *   画像と動画のバイナリのみブラウザが IG CDN へ直リンク取得する(§11)。
 * - パース(`Work[]` 正規化・続きのカーソルの取り出し)は純粋ロジック `instagram-media.ts` に委譲。
 *   本モジュールは fetch とステータス写像のみ担う(`supabase/functions/instagram-userinfo/index.ts` の
 *   `fetchInstagramUserInfo` と同型)。
 *
 * 失効/障害の写像(§19.4 / S-3):
 * - 1 ページ目の 4xx(token 無効・失効) → `revoked`。
 * - 5xx / ネットワーク失敗 / タイムアウト / 非 JSON / parse 失敗 → `upstream_error`。
 *   UI 文言は両者同一の γ「現在作品を更新中です」(分岐は内部に持つが表示は同一)。
 *
 * ページネーション(§11 P-2 / works-no-limit / response-speed-3):
 * - 1 回の呼び出しで IG を **1 ページだけ**取る(繰り返さない)。1 ページ目は `limit=10`(初回表示を速くする)を付け、
 *   失敗(枠の超過を除く)したら `limit` なし(従来と同じ URL)で 1 回だけ取り直す。続きは `limit=50` を付ける。
 *   公式の文書は `limit` の上限を書いていない。
 * - 続きは `fetchInstagramMediaPage`。**`paging.next`(token 入りの完全 URL)は辿らない**。URL は毎回この
 *   モジュールが組む(ホスト・パス・fields はリテラル・`igUserId` は `encodeURIComponent`・`access_token`・`limit`・
 *   `after` は `URLSearchParams.set`)。続きは取り直さない(1 ページ目で `limit` が通らなければ、続きも付けない)。
 *   1 ページ目(10 件)で受けたカーソルを、`limit=50` の続きに渡す(カーソルは件数でなく項目を指す。公式の文書の Paginated Results)。
 * - 続きの 4xx(枠の超過を除く)は `stale`(印の元の投稿が消された時など。文書「カーソルは項目が消されると無効になる」)。
 *
 * セキュリティ(SEC-2 / §12 層 7):
 * - token は IG への素通しのみ。保存・ログ出力しない。token を含む URL・例外 message・
 *   戻り値に一切載せない。`paging.next` の文字列も console / 例外 message / 戻り値に一切載せない。
 *   例外は捕捉して種別へ畳むだけで再送出しない。
 * - 待ちの内訳のログ(`ig-timing.ts`)は、固定の語と数だけを書く(1 回の IG の呼び出しごとに 1 行)。URL・カーソル・id・例外 message は渡さない。
 * - SSRF 防御: fetch 先のホスト・パス・fields はリテラル固定。リクエスト由来値(カーソル)は `after` の値として
 *   `searchParams.set` で足すだけで、URL の構造を変えられない。`igUserId` はパス segment、`token` は query param のみ。
 */

import { classifyThrown, logIgCall, type IgCallKind, type IgCallResult, type IgLimit } from "./ig-timing";
import {
  extractPaging,
  isValidCursor,
  parseMediaResponse,
  type PagingResult,
  type Work,
} from "./instagram-media";

/** 1 ページ目の取得結果。`paging` は続きの扱い・`limited` は 1 ページ目に `limit` を付けて通ったか(続きの印の `l`)。 */
export type FetchMediaResult =
  | { kind: "ok"; works: Work[]; paging: PagingResult; limited: boolean }
  | { kind: "revoked" }
  | { kind: "upstream_error" };

/** 続きの取得結果。`stale` は IG が続きを 4xx で断った(印の元の投稿が消された時など)。 */
export type FetchMediaPageResult =
  | { kind: "ok"; works: Work[]; paging: PagingResult }
  | { kind: "stale" }
  | { kind: "upstream_error" };

/** `fetchInstagramMedia` の依存注入(テストで `fetch` を差し替える口)。 */
export interface FetchMediaDeps {
  fetch?: typeof fetch;
}

/** IG Graph のホスト(SSRF 防御のためリテラル固定)。 */
const IG_GRAPH_HOST = "graph.instagram.com";

/**
 * 取得フィールド(公式の文書で確認)。
 * - Album は `children{media_url,media_type,thumbnail_url}`(parent に `media_url` は付かない)。
 *   子の `thumbnail_url` は、子が動画の枚の静止画(poster)に使う。
 * - VIDEO は `thumbnail_url`(VIDEO のみ提供)を静止画に、`media_url` を再生 URL に使う。
 *   `media_url` は著作権音源の動画で省かれる。
 */
const MEDIA_FIELDS =
  "id,caption,media_type,media_url,thumbnail_url,timestamp,children{media_url,media_type,thumbnail_url}";

/** IG `/me` userinfo と同じく軽量応答想定のタイムアウト(ハング防止)。 */
const FETCH_TIMEOUT_MS = 8000;

/**
 * Graph API の呼び出しの枠の超過を表す error.code(Meta の Rate Limits の文書と Instagram の枠)。
 * 枠の超過で断られた時は取り直さない(呼び出しを 2 倍にしない。2026-12-07 response-speed-2 の SECURITY-1 L-1)。
 */
const THROTTLE_CODES = new Set([4, 17, 32, 613, 80002]);

/** 1 ページ目の件数(`limit`)。初回表示を速くするため 10 件(spec §11 P-2・response-speed-3)。 */
export const MEDIA_FIRST_PAGE_LIMIT = 10;

/** 続きの 1 回の件数(`limit`)。50 件に決めた(spec §11 P-2)。公式の文書は上限を書かない。 */
export const MEDIA_PAGE_LIMIT = 50;

/**
 * 1 ページ分の取得・status 写像・パース結果。
 * - `paging`: 続きの扱い(終端 / カーソル / 作れない)。`paging.next` の文字列は持たない。
 */
type PageResult =
  | { kind: "ok"; works: Work[]; paging: PagingResult }
  | { kind: "revoked"; throttled: boolean }
  | { kind: "upstream_error" };

/** 1 回の呼び出しの記録(ログ用)。`status` は IG の HTTP の status(通信の失敗は 0)。 */
interface PageOutcome {
  page: PageResult;
  status: number;
  result: IgCallResult;
}

/**
 * 単一ページ URL を取得し、status を写像してパースする。
 *
 * SEC-2: `url` は token を含むため、例外 message・ログ・戻り値に一切載せない。
 * 例外は捕捉して種別へ畳むだけで再送出しない(例外は `name` だけを見る)。
 */
async function fetchOnePageInner(doFetch: typeof fetch, url: URL): Promise<PageOutcome> {
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "GET",
      // 3xx を追従しない(サーバの発信先を固定ホストの外へ出さない。spec §12)。
      // 3xx は下の !response.ok の枝で upstream_error に畳まれる。
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      // 毎回異なる token・短命 CDN URL を扱うため非キャッシュ。
      cache: "no-store",
    });
  } catch (error) {
    // ネットワーク失敗・タイムアウト(TimeoutError)等。message を伝播させない(SEC-2)。
    return { page: { kind: "upstream_error" }, status: 0, result: classifyThrown(error) };
  }

  // IG が token を無効/失効と判断 → 4xx(典型的に 400/401/403)。
  if (response.status >= 400 && response.status < 500) {
    // 枠の超過(429 か error.code)かだけを見る。本文はログしない(SEC-2)。
    let throttled = response.status === 429;
    try {
      const body: unknown = await response.json();
      const code =
        typeof body === "object" && body !== null && "error" in body
          ? (body as { error?: { code?: unknown } }).error?.code
          : undefined;
      if (typeof code === "number" && THROTTLE_CODES.has(code)) throttled = true;
    } catch {
      // 本文が JSON でなければ、枠の超過とは見ない。
    }
    return {
      page: { kind: "revoked", throttled },
      status: response.status,
      result: throttled ? "throttled" : "client_error",
    };
  }

  // IG 5xx は上流障害。3xx は追従しない(redirect)。
  if (!response.ok) {
    const redirect = response.status >= 300 && response.status < 400;
    return {
      page: { kind: "upstream_error" },
      status: response.status,
      result: redirect ? "redirect" : "http_error",
    };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    // 非 JSON 応答(HTML エラーページ等)。生ボディはログしない。
    return { page: { kind: "upstream_error" }, status: response.status, result: "bad_body" };
  }

  const parsed = parseMediaResponse(json);
  if (!parsed.ok) {
    // 200 だが `data` 欠如/不正形式 → 上流応答が想定外。
    return { page: { kind: "upstream_error" }, status: response.status, result: "bad_body" };
  }

  return {
    page: { kind: "ok", works: parsed.works, paging: extractPaging(json) },
    status: response.status,
    result: "ok",
  };
}

/**
 * {@link fetchOnePageInner} に、待ちの内訳の行(`[ig-timing] call=…`)を 1 回の呼び出しにつき 1 行足す。
 * `ms` は fetch を出す前から本文を読み終えるまで。行に入るのは固定の語と数だけ(`ig-timing.ts`)。
 */
async function fetchOnePage(
  doFetch: typeof fetch,
  url: URL,
  log: { call: Exclude<IgCallKind, "avatar">; limit: IgLimit },
): Promise<PageResult> {
  const startedAt = performance.now();
  const { page, status, result } = await fetchOnePageInner(doFetch, url);
  logIgCall({
    call: log.call,
    limit: log.limit,
    status,
    result,
    works: page.kind === "ok" ? page.works.length : 0,
    ms: performance.now() - startedAt,
  });
  return page;
}

/**
 * IG の `/media` の URL を組む。ホスト・パス・fields はリテラル固定。
 * `igUserId` はパス segment、`token`・`limit`・`after` は query param(`set`)のみ。URL 文字列はログに残さない。
 * `limit` は数の定数だけ(`null` は付けない)。
 */
function buildMediaUrl(
  igUserId: string,
  token: string,
  opts: { limit: IgLimit; cursor?: string },
): URL {
  const url = new URL(`https://${IG_GRAPH_HOST}/${encodeURIComponent(igUserId)}/media`);
  url.searchParams.set("fields", MEDIA_FIELDS);
  url.searchParams.set("access_token", token);
  if (opts.limit !== null) url.searchParams.set("limit", String(opts.limit));
  if (opts.cursor !== undefined) url.searchParams.set("after", opts.cursor);
  return url;
}

/**
 * IG `GET /<IG_ID>/media` の 1 ページ目を取得し、`Work[]` へ正規化して判別型で返す。
 *
 * `limit=10`(`MEDIA_FIRST_PAGE_LIMIT`)を付けて取る。失敗(枠の超過を除く)したら、`limit` なし(従来と同じ URL)で
 * 1 回だけ取り直し、その結果を返す。次のページは辿らず、続きのカーソル(`paging`)だけを返す。
 *
 * @param igUserId IG App-Scoped User ID(`profiles.instagram_user_id`)。
 * @param token    Vault から読んだ access_token(本関数は保存・ログしない)。
 * @param deps     テスト用に `fetch` を注入できる(省略時はグローバル `fetch`)。
 */
export async function fetchInstagramMedia(
  igUserId: string,
  token: string,
  deps: FetchMediaDeps = {},
): Promise<FetchMediaResult> {
  const doFetch = deps.fetch ?? fetch;

  let limited = true;
  let result = await fetchOnePage(
    doFetch,
    buildMediaUrl(igUserId, token, { limit: MEDIA_FIRST_PAGE_LIMIT }),
    { call: "first", limit: MEDIA_FIRST_PAGE_LIMIT },
  );

  // 枠の超過で断られた時は取り直さない(呼び出しを増やさない)。
  if ((result.kind === "revoked" && !result.throttled) || result.kind === "upstream_error") {
    // `limit` を断られた等に備え、従来の URL(`limit` なし)で 1 回だけ取り直す。
    // 失敗の種類は、1 回目の行(`call=first result=…`)が示す。
    limited = false;
    result = await fetchOnePage(doFetch, buildMediaUrl(igUserId, token, { limit: null }), {
      call: "retry",
      limit: null,
    });
  }

  if (result.kind === "ok") {
    if (result.paging.kind === "broken") {
      // SEC-2: カーソルの中身は出さない(種別だけ)。
      console.warn("[fetch-media] cursor rejected");
    }
    return { kind: "ok", works: result.works, paging: result.paging, limited };
  }
  return { kind: result.kind };
}

/**
 * IG `GET /<IG_ID>/media` の続き(2 ページ目以降)を 1 ページだけ取る。取り直さない。
 *
 * - `cursor` は {@link isValidCursor} を通る物(呼び出し側が照らす。ここでも照らし、外れなら取りに行かず `upstream_error`)。
 * - `limited` は 1 ページ目で `limit` を付けて通ったか(通ったなら `limit=50`・通らなかったなら続きも付けない)。
 * - 4xx(枠の超過を除く)は `stale`。枠の超過・5xx・通信の失敗・非 JSON・parse 失敗は `upstream_error`。
 */
export async function fetchInstagramMediaPage(
  igUserId: string,
  token: string,
  opts: { cursor: string; limited: boolean },
  deps: FetchMediaDeps = {},
): Promise<FetchMediaPageResult> {
  if (!isValidCursor(opts.cursor)) return { kind: "upstream_error" };
  const doFetch = deps.fetch ?? fetch;
  const limit: IgLimit = opts.limited ? MEDIA_PAGE_LIMIT : null;
  const result = await fetchOnePage(
    doFetch,
    buildMediaUrl(igUserId, token, { limit, cursor: opts.cursor }),
    { call: "next", limit },
  );
  if (result.kind === "ok") {
    if (result.paging.kind === "broken") console.warn("[fetch-media] cursor rejected");
    return { kind: "ok", works: result.works, paging: result.paging };
  }
  if (result.kind === "revoked") {
    return result.throttled ? { kind: "upstream_error" } : { kind: "stale" };
  }
  return { kind: "upstream_error" };
}
