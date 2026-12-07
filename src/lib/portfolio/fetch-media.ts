/**
 * Instagram `/<IG_ID>/media` の取得オーケストレーション(Server 専用・薄い fetch・DI 可)。
 *
 * 設計:
 * - media メタ取得(id/caption/media_type/media_url/thumbnail_url/timestamp/children)は
 *   Server 経路のみ。専用 Route Handler は作らない(中継窓口は OAuth userinfo 専用)。
 *   画像と動画のバイナリのみブラウザが IG CDN へ直リンク取得する(§11)。
 * - パース(`Work[]` 正規化)は純粋ロジック `instagram-media.ts` に委譲。本モジュールは
 *   fetch とステータス写像のみ担う(`supabase/functions/instagram-userinfo/index.ts` の `fetchInstagramUserInfo` と同型)。
 *
 * 失効/障害の写像(§19.4 / S-3):
 * - 4xx(token 無効・失効) → `revoked`。
 * - 5xx / ネットワーク失敗 / タイムアウト / 非 JSON / parse 失敗 → `upstream_error`。
 *   UI 文言は両者同一の γ「現在作品を更新中です」(分岐は内部に持つが表示は同一)。
 *
 * ページネーション(§11 P-2 / §19.4):
 * - 1 ページ目に `limit=100` を付けて呼び出しの回数を減らす(2026-12-07 response-speed-2)。
 *   公式の文書は `limit` の上限を書いていない(第三者の文書は最大 100)。`limit` つきの取り方の全体が
 *   失敗(revoked / upstream_error)したら、`limit` なし(従来と同じ URL)で最初から 1 回だけ取り直す。
 * - 全ページを `paging.next`(IG 応答の完全 URL)で逐次追従し works を応答順に連結する。
 * - **途中ページ(2 ページ目以降)の失敗は失敗種別を問わず `upstream_error`(γ)に畳む**
 *   (1 ページ目の 4xx だけが `revoked`)。全作品取得前提の S-1 と整合させる。
 *   取り直しの結果にも同じ決まりを当てる(部分の結果は出さない)。
 * - SSRF(SEC-1): `paging.next` の host が `graph.instagram.com`・protocol が `https:`
 *   でなければ辿らず `upstream_error` に畳む。
 * - `MAX_PAGES`(20 ページ)と `MAX_WORKS`(作品が 500 件以上でまだ next があれば止める。最後のページで 500 件を少し超えることはある)で無限ループ/濫用をガード。
 *   上限到達(`cap`)は `upstream_error` に畳み、取り直さない。両方の取り方に同じ上限を当てる。
 *
 * セキュリティ(SEC-2 / §12 層 7):
 * - token は IG への素通しのみ。保存・ログ出力しない。token を含む URL・例外 message・
 *   戻り値に一切載せない。`paging.next` は access_token を内包する完全 URL のため、その
 *   文字列も console / 例外 message / 戻り値に一切載せない(host 検証時もログしない)。
 *   例外は捕捉して種別へ畳むだけで再送出しない。
 * - SSRF 防御: 1 ページ目の fetch 先ホスト・パス・fields はリテラル固定。リクエスト
 *   由来値で URL を組み立てない(`igUserId` はパス segment、`token` は query param のみ)。
 *   2 ページ目以降は IG が返した URL を上記 host/protocol 検証してから辿る。
 */

import {
  extractNextPageUrl,
  parseMediaResponse,
  type Work,
} from "./instagram-media";

/** IG media 取得結果の判別可能な型。UI は revoked / upstream_error を同一 γ 文言に畳む。 */
export type FetchMediaResult =
  | { kind: "ok"; works: Work[] }
  | { kind: "revoked" }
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

/** IG `/me` userinfo と同じく軽量応答想定のタイムアウト(ハング防止)。各ページ毎に適用。 */
const FETCH_TIMEOUT_MS = 8000;

/** ページネーション追従の上限(無限ループ / 濫用ガード)。 */
const MAX_PAGES = 20;

/**
 * Graph API の呼び出しの枠の超過を表す error.code(Meta の Rate Limits の文書と Instagram の枠)。
 * 枠の超過で断られた時は取り直さない(呼び出しを 2 倍にしない。2026-12-07 response-speed-2 の SECURITY-1 L-1)。
 */
const THROTTLE_CODES = new Set([4, 17, 32, 613, 80002]);

/** 1 ページ目に求める件数(`limit`)。公式の文書は上限を書かない。第三者の文書は最大 100。 */
const MEDIA_PAGE_LIMIT = 100;

/** 連結する作品の上限(従来の 20 ページ × 既定 25 件に合わせた値。判定はページの区切りなので最後のページの分だけ超えうる。`limit=100` でも 2,000 件に広げない)。 */
const MAX_WORKS = 500;

/**
 * 1 ページ分の取得・status 写像・パース結果。
 * - `next`: 次ページ URL(終端で null)。SSRF 検証は呼び出し側で行う。
 */
type PageResult =
  | { kind: "ok"; works: Work[]; next: string | null }
  | { kind: "revoked"; throttled: boolean }
  | { kind: "upstream_error" };

/**
 * 単一ページ URL を取得し、status を写像してパースする。
 *
 * SEC-2: `url` は token / paging.next(token 内包)を含み得るため、例外 message・
 * ログ・戻り値に一切載せない。例外は捕捉して種別へ畳むだけで再送出しない。
 */
async function fetchOnePage(
  doFetch: typeof fetch,
  url: URL,
): Promise<PageResult> {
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
  } catch {
    // ネットワーク失敗・タイムアウト(AbortError)等。message を伝播させない(SEC-2)。
    return { kind: "upstream_error" };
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
    return { kind: "revoked", throttled };
  }

  // IG 5xx は上流障害。
  if (!response.ok) {
    return { kind: "upstream_error" };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    // 非 JSON 応答(HTML エラーページ等)。生ボディはログしない。
    return { kind: "upstream_error" };
  }

  const parsed = parseMediaResponse(json);
  if (!parsed.ok) {
    // 200 だが `data` 欠如/不正形式 → 上流応答が想定外。
    return { kind: "upstream_error" };
  }

  return { kind: "ok", works: parsed.works, next: extractNextPageUrl(json) };
}

/**
 * `paging.next`(IG が返す完全 URL)を SSRF 検証し `URL` を返す。
 *
 * - host が `graph.instagram.com`・protocol が `https:` のときのみ `URL` を返す。
 * - URL として不正・host/protocol 不一致は null(= 辿らない・途中失敗扱い)。
 * - SEC-2: 検証可否のみ返し、URL 文字列はログ・戻り値に載せない。
 */
function validateNextUrl(next: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(next);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.host !== IG_GRAPH_HOST) {
    return null;
  }
  return parsed;
}

/**
 * 全ページ取得の結果。`cap` は上限到達(外には出さず、呼び出し側が `upstream_error` に畳む)。
 * 失敗には、失敗したページの番号(0 始まり)を持たせる(取り直しのログ用。URL・token は持たない)。
 */
type AllPagesResult =
  | { kind: "ok"; works: Work[] }
  | { kind: "revoked"; page: number; throttled: boolean }
  | { kind: "upstream_error"; page: number }
  | { kind: "cap"; pages: number; works: number };

/**
 * `firstUrl` から `paging.next` を逐次追従し、全ページを連結して返す。
 *
 * - 1 ページ目の失敗種別はそのまま返す(4xx→revoked / 他→upstream_error)。
 * - 2 ページ目以降の失敗は種別を問わず upstream_error(部分の結果は返さない)。
 * - SSRF(SEC-1)・SEC-2 は上のコメントのとおり。
 */
async function fetchAllPages(
  doFetch: typeof fetch,
  firstUrl: URL,
): Promise<AllPagesResult> {
  const works: Work[] = [];
  let nextUrl: URL = firstUrl;

  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await fetchOnePage(doFetch, nextUrl);

    if (result.kind !== "ok") {
      // 1 ページ目(page === 0)の失敗種別はそのまま返す(4xx→revoked / 他→upstream_error)。
      // 2 ページ目以降(page > 0)の失敗は種別を問わず upstream_error に畳む
      //(全作品取得前提の S-1 と整合)。
      if (page === 0) {
        return result.kind === "revoked"
          ? { kind: "revoked", page, throttled: result.throttled }
          : { kind: "upstream_error", page };
      }
      return { kind: "upstream_error", page };
    }

    // 応答順を保って連結。
    works.push(...result.works);

    // 終端: next 不在で停止。
    if (result.next === null) {
      return { kind: "ok", works };
    }

    // SSRF(SEC-1): host=graph.instagram.com・https を検証。不一致は途中失敗= γ に畳む。
    // SEC-2: result.next は token を内包する完全 URL のためログ・戻り値に載せない。
    const validated = validateNextUrl(result.next);
    if (validated === null) {
      return { kind: "upstream_error", page };
    }

    // 作品の上限: まだ next があるのに MAX_WORKS 件に達した。濫用/異常上流とみなす。
    if (works.length >= MAX_WORKS) {
      return { kind: "cap", pages: page + 1, works: works.length };
    }
    nextUrl = validated;
  }

  // ここに到達 = MAX_PAGES に達してもまだ next がある。濫用/異常上流とみなす。
  return { kind: "cap", pages: MAX_PAGES, works: works.length };
}

/**
 * IG `GET /<IG_ID>/media` を取得し、`Work[]` へ正規化して判別型で返す。
 *
 * 1 ページ目に `limit=100` を付けて取る。その取り方の全体が失敗したら、`limit` なし(従来と同じ
 * URL)で最初から 1 回だけ取り直し、その結果を返す。上限到達(`cap`)は取り直さない。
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

  // 1 ページ目 URL: SSRF 防御のためホスト・パス構造・fields はリテラル固定。
  // igUserId はパス segment、token は query param のみ。URL 文字列はログに残さない。
  const baseUrl = new URL(
    `https://${IG_GRAPH_HOST}/${encodeURIComponent(igUserId)}/media`,
  );
  baseUrl.searchParams.set("fields", MEDIA_FIELDS);
  baseUrl.searchParams.set("access_token", token);

  const limitedUrl = new URL(baseUrl);
  limitedUrl.searchParams.set("limit", String(MEDIA_PAGE_LIMIT));

  let result = await fetchAllPages(doFetch, limitedUrl);

  // 枠の超過で断られた時は取り直さない(呼び出しを増やさない)。
  if (
    (result.kind === "revoked" && !result.throttled) ||
    result.kind === "upstream_error"
  ) {
    // `limit` を断られた等に備え、従来の URL(`limit` なし)で最初から 1 回だけ取り直す。
    // SEC-2: 失敗の種別とページの番号だけをログする(token・URL・例外 message は出さない)。
    console.warn(
      `[fetch-media] limit=${MEDIA_PAGE_LIMIT} fetch failed (${result.kind}, page=${result.page}); retrying without limit`,
    );
    result = await fetchAllPages(doFetch, baseUrl);
  }

  if (result.kind === "cap") {
    // SEC-2: token / URL は載せない。件数と上限到達のみログする。
    console.warn(
      `[fetch-media] media pagination hit cap (pages=${result.pages}, works=${result.works}, MAX_PAGES=${MAX_PAGES}, MAX_WORKS=${MAX_WORKS})`,
    );
    return { kind: "upstream_error" };
  }
  if (result.kind === "ok") return { kind: "ok", works: result.works };
  return { kind: result.kind };
}
