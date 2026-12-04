/**
 * Instagram プロフィール画像 URL の取得(Server 専用・薄い fetch・DI 可)。
 *
 * 設計(B7):
 * - About のアバターは IG からリアルタイム取得する(Storage には保存しない、MVP)。
 *   `GET https://graph.instagram.com/<IG_ID>?fields=profile_picture_url&access_token=<token>`
 *   (`profile_picture_url` は IG User ノードの正式フィールド。公式の文書で確認)。
 * - media 取得(`fetch-media.ts`)と同型・同規律。token は IG への素通しのみ。
 *
 * 失敗時の畳み込み(B7):
 * - 4xx(token 失効) / 5xx / network / timeout / 非 JSON / parse 失敗 / フィールド欠如 →
 *   いずれも **null**。About はアバター無し(空円)で本文を独立描画する。media のような
 *   revoked / upstream_error 区別は不要(表示は「空円」の一択)。
 *
 * セキュリティ(SEC-2 / §12 層 7):
 * - token は素通しのみ。保存・ログ出力しない。token を含む URL・例外 message・戻り値に
 *   一切載せない。例外は捕捉して null へ畳むだけで再送出しない。
 * - SSRF 防御: ホスト・パス・fields はリテラル固定。igUserId はパス segment、token は
 *   query param のみ(リクエスト由来値で URL を組み立てない)。
 */

/** IG Graph のホスト(SSRF 防御のためリテラル固定)。 */
const IG_GRAPH_HOST = "graph.instagram.com";

/** 取得フィールド(リテラル固定。IG User ノードの正式名)。 */
const PROFILE_FIELDS = "profile_picture_url";

/** 軽量応答想定のタイムアウト(ハング防止。fetch-media と同値)。 */
const FETCH_TIMEOUT_MS = 8000;

/** `fetchInstagramProfilePicture` の依存注入(テストで `fetch` を差し替える口)。 */
export interface FetchProfilePictureDeps {
  fetch?: typeof fetch;
}

/**
 * IG レスポンスから `profile_picture_url` を取り出す純粋パーサ。
 *
 * 実形は単一ノード `{ profile_picture_url, id }` を主とする。
 * 一部経路で `{ data: {...} }` / `{ data: [{...}] }` の wrapper 形が観測されるため、
 * 防御的に両形も拾う(実形の最終確定は実際の token を使った確認で行う。fetch-media と同じ方針)。
 *
 * 文字列でない/空/欠如はすべて null。
 *
 * @param json - レスポンス JSON(`unknown`)。
 * @returns プロフィール画像 URL、取れなければ null。
 */
export function extractProfilePictureUrl(json: unknown): string | null {
  const pick = (node: unknown): string | null => {
    if (typeof node !== "object" || node === null) return null;
    const value = (node as { profile_picture_url?: unknown }).profile_picture_url;
    return typeof value === "string" && value.length > 0 ? value : null;
  };

  // 1) 単一ノード(主)。
  const direct = pick(json);
  if (direct !== null) return direct;

  // 2) wrapper 形({ data: {...} } / { data: [{...}] })を防御的に拾う。
  if (typeof json === "object" && json !== null && "data" in json) {
    const data = (json as { data: unknown }).data;
    if (Array.isArray(data)) {
      return pick(data[0]);
    }
    return pick(data);
  }

  return null;
}

/**
 * IG `GET /<IG_ID>?fields=profile_picture_url` を取得して URL を返す。
 *
 * 取得不能(失効・障害・形式不正)はすべて null へ畳む(About は空円で本文を描画継続)。
 *
 * @param igUserId IG App-Scoped User ID(`profiles.instagram_user_id`)。
 * @param token    Vault から読んだ access_token(本関数は保存・ログしない)。
 * @param deps     テスト用に `fetch` を注入できる(省略時はグローバル `fetch`)。
 * @returns プロフィール画像 URL、または取得不能時 null。
 */
export async function fetchInstagramProfilePicture(
  igUserId: string,
  token: string,
  deps: FetchProfilePictureDeps = {},
): Promise<string | null> {
  const doFetch = deps.fetch ?? fetch;

  // SSRF 防御: ホスト・パス構造・fields はリテラル固定。token を URL 文字列としてログに残さない。
  const url = new URL(`https://${IG_GRAPH_HOST}/${encodeURIComponent(igUserId)}`);
  url.searchParams.set("fields", PROFILE_FIELDS);
  url.searchParams.set("access_token", token);

  let response: Response;
  try {
    response = await doFetch(url, {
      method: "GET",
      // 3xx を追従しない(発信先を固定ホストの外へ出さない。spec §12)。3xx は !response.ok で null。
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // network / timeout(AbortError)等。message を伝播させない(SEC-2)。
    return null;
  }

  // 4xx(失効)も 5xx(上流障害)も区別せず null(空円表示)。
  if (!response.ok) return null;

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return null;
  }

  return extractProfilePictureUrl(json);
}
