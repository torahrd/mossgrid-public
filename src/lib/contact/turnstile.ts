/**
 * Cloudflare Turnstile siteverify(Contact フォームのなりすまし防御。Server 専用・薄い fetch・DI 可)。
 *
 * 設計(B8 / 公式の文書で確認):
 * - `POST https://challenges.cloudflare.com/turnstile/v0/siteverify`(**ホストはリテラル固定 =
 *   SSRF 防御**)。body(JSON)= `{ secret, response: token }`(remoteip は MVP 省略可)。
 *   応答 JSON = `{ success: boolean, "error-codes": string[], challenge_ts, hostname }`。
 * - `fetch` は DI(テストで差し替え)+ `AbortSignal.timeout`(`fetch-media.ts` / `fetch-profile-picture.ts`
 *   踏襲)。判定は純粋関数 `interpretSiteverify(json)` に分離(Vitest 対象)。
 *
 * フェイルクローズ(B8 確定):`success === true` のみ通過。非 JSON / ネットワーク / 5xx /
 * タイムアウト / 形式不正はすべて false(= 検証を通せていない → 呼出側は送信しない)。
 *
 * セキュリティ(SEC-2 / §12 層 7):
 * - `secret`(`TURNSTILE_SECRET_KEY`)・token・siteverify の `error-codes` を `console.*` /
 *   例外 message / 戻り値に一切載せない。例外は捕捉して false へ畳むだけで再送出しない。
 * - SSRF 防御: ホスト・パスはリテラル固定。リクエスト由来値で URL を組み立てない
 *   (token / secret は JSON body のみ)。
 */

/** Turnstile siteverify のエンドポイント(SSRF 防御のためリテラル固定)。 */
const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** 軽量応答想定のタイムアウト(ハング防止。fetch-media と同値)。 */
const FETCH_TIMEOUT_MS = 8000;

/** `verifyTurnstile` の依存注入(テストで `fetch` を差し替える口)。 */
export interface VerifyTurnstileDeps {
  fetch?: typeof fetch;
}

/**
 * siteverify 応答 JSON を解釈する純粋関数。
 *
 * `success` が boolean の `true` のときのみ true。それ以外(非 object / `success` 欠如・
 * 非 boolean・false / `error-codes` 同梱)はすべて false。`error-codes` の中身は見ない
 * (フェイルクローズに不要・ログにも出さない=SEC-2)。
 *
 * @param json - siteverify レスポンス JSON(`unknown`)。
 * @returns 検証成功なら true、それ以外は false。
 */
export function interpretSiteverify(json: unknown): boolean {
  if (typeof json !== "object" || json === null) return false;
  const success = (json as { success?: unknown }).success;
  return success === true;
}

/**
 * siteverify の結果の 3 値(監視用)。
 * - `verified`: `success: true`。
 * - `rejected`: 検証が「通らなかった」(`success: false`・3xx・4xx・形式不正)。外から細工した token でも起きるので、監視では数えない。
 * - `unavailable`: 検証を「できなかった」(5xx・通信の失敗・タイムアウト・非 JSON)。Turnstile 側か通信の障害で、監視で数える。
 */
export type TurnstileOutcome = "verified" | "rejected" | "unavailable";

/**
 * Turnstile token をサーバ側で検証し、結果を 3 値で返す(フェイルクローズ: `verified` 以外は送信しない)。
 *
 * @param token     - クライアント widget が返した response token。
 * @param secret    - `TURNSTILE_SECRET_KEY`(本関数は保存・ログしない)。
 * @param deps      - テスト用に `fetch` を注入できる(省略時はグローバル `fetch`)。
 * @param remoteip  - 任意。訪問者 IP(MVP 省略可)。指定時のみ body に含める。
 */
export async function verifyTurnstileOutcome(
  token: string,
  secret: string,
  deps: VerifyTurnstileDeps = {},
  remoteip?: string,
): Promise<TurnstileOutcome> {
  const doFetch = deps.fetch ?? fetch;

  // 監視: 文字列でない・空・長すぎる token は、Cloudflare に送らずに「通らなかった」にする(数えない)。
  // Server Action の引数は実行時に型を持たない(Flight の返信は BigInt なども戻す)。上限 2048 字は Cloudflare の公式の値。
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return "rejected";

  // SSRF 防御: URL はリテラル固定。secret / token / remoteip は JSON body のみ。
  const body: Record<string, string> = { secret, response: token };
  if (remoteip !== undefined && remoteip !== "") body.remoteip = remoteip;
  // 本文を作るのは try の外(手元の例外を「Cloudflare に届かない」と数えない)。
  const payload = JSON.stringify(body);

  let response: Response;
  try {
    response = await doFetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      // 3xx を追従しない(発信先を固定ホストの外へ出さない。spec §12)。3xx は `rejected`。
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // network / timeout(AbortError)等。message を伝播させない(SEC-2)。
    return "unavailable";
  }

  if (!response.ok) {
    // 5xx は Turnstile 側の障害。3xx・4xx は検証が通らなかっただけで、サーバの不具合を示さない(数えない)。
    return response.status >= 500 ? "unavailable" : "rejected";
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    // 非 JSON 応答。生ボディはログしない。
    return "unavailable";
  }

  return interpretSiteverify(json) ? "verified" : "rejected";
}

/**
 * Turnstile token をサーバ側で検証する(siteverify)。{@link verifyTurnstileOutcome} を boolean に包む。
 *
 * @returns 検証成功なら true、それ以外(false / 通信失敗 / 非 JSON / タイムアウト)は false。
 */
export async function verifyTurnstile(
  token: string,
  secret: string,
  deps: VerifyTurnstileDeps = {},
  remoteip?: string,
): Promise<boolean> {
  return (await verifyTurnstileOutcome(token, secret, deps, remoteip)) === "verified";
}
