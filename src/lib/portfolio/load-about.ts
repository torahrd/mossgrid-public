/**
 * 公開ポートフォリオ About `/[slug]/about` のデータ取得層(Server 専用)。
 *
 * アクセスパス(§2 / §3 / §11、B7):
 * - **テキスト(公開列)= anon 経路 `createClient()`**:
 *   - `profiles_public`(bio / display_name / display_name_en / headline / url_slug)
 *   - `profile_biography_public`(year / content、**year desc nulls last** 順)
 *   - `profile_links_public`(label / url、**display_order asc** 順)
 * - **アバター(IG プロフィール画像)= Service Role + token(§11 P-1 を About へ拡張)**:
 *   `createAdminClient()` で `private.profiles` から id / instagram_user_id 解決 →
 *   `read_instagram_token(profile_id)` → token あれば `fetchInstagramProfilePicture` で
 *   URL を取得。無ければ avatarUrl=null。失効/障害も avatarUrl=null へ畳む(本文は壊さない)。
 *   `load-portfolio.ts` の `loadPortfolioMedia` のアクセスパスを踏襲。
 *
 * セキュリティ(SEC-2 / §12):token は本層から外へ出さない(`fetchInstagramProfilePicture`
 * へ素通しのみ)。戻り値・ログ・例外に token を載せない。
 */

import { createAdminClient, createClient } from "@/lib/supabase/server";

import { fetchInstagramProfilePicture } from "./fetch-profile-picture";
import { memoizeIgResult } from "./ig-memo";
import { logIgOp } from "./ig-timing";

/** About の字だけ(アバターを除く)。作家画面の編集の枠の初期値にも使う。 */
export interface AboutTexts {
  /** ステートメント本文(`profiles.bio`、空行区切りの単一 text)。null 可。 */
  statement: string | null;
  /** 経歴(year desc nulls last)。 */
  biography: { year: number | null; content: string }[];
  /** 外部リンク(display_order asc)。 */
  links: { label: string; url: string }[];
  /** 識別情報(名前/英字/肩書。肩書は編集対象外)。 */
  identity: {
    displayName: string;
    displayNameEn: string | null;
    headline: string | null;
  };
}

/** About 画面が要する整形済みデータ(slug 行なしは null)。 */
export interface AboutData extends AboutTexts {
  /** IG プロフィール画像 URL。取得不能(失効/障害/未連携)時は null(空円表示)。 */
  avatarUrl: string | null;
}

/**
 * slug から About の字を、公開 VIEW 3 本を同時に読んで取る(Instagram は呼ばない)。
 *
 * @returns 整形済み {@link AboutTexts}、存在しない slug は null。
 */
export async function loadAboutTexts(slug: string): Promise<AboutTexts | null> {
  const supabase = await createClient();
  const [{ data: profile }, { data: bioRows }, { data: linkRows }] = await Promise.all([
    // 公開プロフィール(テキスト)。行が無ければ存在しない slug。
    supabase
      .from("profiles_public")
      .select("bio, display_name, display_name_en, headline")
      .eq("url_slug", slug)
      .maybeSingle(),
    // 経歴(year desc nulls last)。VIEW は url_slug で join 済。
    supabase
      .from("profile_biography_public")
      .select("year, content")
      .eq("url_slug", slug)
      .order("year", { ascending: false, nullsFirst: false }),
    // リンク(display_order asc)。
    supabase
      .from("profile_links_public")
      .select("label, url")
      .eq("url_slug", slug)
      .order("display_order", { ascending: true }),
  ]);

  if (profile === null) return null;

  const biography = (bioRows ?? []).map((r) => ({
    year: r.year,
    // VIEW では content が nullable 型だが schema は not null。防御的に空文字へ。
    content: r.content ?? "",
  }));

  const links = (linkRows ?? [])
    // VIEW では label/url が nullable 型。schema not null だが防御的に欠落行を除外。
    .filter((r): r is { label: string; url: string } => r.label !== null && r.url !== null)
    .map((r) => ({ label: r.label, url: r.url }));

  return {
    statement: profile.bio,
    biography,
    links,
    identity: {
      displayName: profile.display_name ?? "",
      displayNameEn: profile.display_name_en,
      headline: profile.headline,
    },
  };
}

/**
 * slug から About 画面の全データを取得する。
 *
 * 2 つの道筋を同時に始める(待ちの往復を重ねない。2026-12-07 response-speed-2)。
 * - テキスト: `createClient()`(合言葉の読み 1 往復)→ 公開 VIEW 3 本(互いに依らないので同時)。
 * - アバター: Service Role(合言葉に依らない)で admin の行 → token → 使い回し。
 * 全部が揃った後で、profile 行が無ければ null(アバターが取れていても返さない。呼び出し側で notFound())。
 *
 * @param slug - URL slug。
 * @returns 整形済み {@link AboutData}、存在しない slug は null。
 */
export async function loadAboutData(slug: string): Promise<AboutData | null> {
  const [texts, avatarUrl] = await Promise.all([loadAboutTexts(slug), loadAvatarUrl(slug)]);
  return texts === null ? null : { ...texts, avatarUrl };
}

/**
 * IG プロフィール画像 URL を Service Role + token 経路で取得する(§11 P-1 拡張)。
 *
 * 失効/障害/未連携/slug 不一致はすべて null(空円表示)。本文(テキスト)とは独立。
 * SEC-2: token は `fetchInstagramProfilePicture` へ素通しのみ、ログ/戻り値に載せない。
 *
 * 取得結果(URL か null)はサーバのメモリに最長 60 秒(null は 10 秒)持って使い回す(`ig-memo.ts`)。
 * slug → profile の解決と token の読みは毎回メモの外で行い、行が無い・token が無いときはメモを読まずに null を返す。
 */
async function loadAvatarUrl(slug: string): Promise<string | null> {
  const startedAt = performance.now();
  const admin = createAdminClient();

  const { data: profile } = await admin
    .schema("private")
    .from("profiles")
    .select("id, instagram_user_id")
    .eq("url_slug", slug)
    .maybeSingle();

  // 待ちの内訳の行(`ig-timing.ts`)。slug・id・token は渡さない(固定の語と数だけ)。
  if (profile === null) {
    const ms = performance.now() - startedAt;
    logIgOp({ op: "avatar", resolveMs: ms, totalMs: ms, memo: "none", result: "not_found" });
    return null;
  }

  const { data: token, error: tokenError } = await admin
    .schema("private")
    .rpc("read_instagram_token", { p_profile_id: profile.id });
  const resolveMs = performance.now() - startedAt;

  // token 読取失敗 / token 無し(未連携・失効後)→ アバター無し(本文は描画継続)。
  if (tokenError !== null || token === null || token === "") {
    logIgOp({ op: "avatar", resolveMs, totalMs: resolveMs, memo: "none", result: "revoked" });
    return null;
  }

  // この呼び出しが IG を取ったか(`fill` が動いたか)。
  let filled = false;
  const memo = await memoizeIgResult<string | null>({
    kind: "avatar",
    profileId: profile.id,
    isOk: (url) => url !== null,
    fill: () => {
      filled = true;
      return fetchInstagramProfilePicture(profile.instagram_user_id, token);
    },
  });
  logIgOp({
    op: "avatar",
    resolveMs,
    totalMs: performance.now() - startedAt,
    memo: filled ? "fresh" : "reused",
    result: memo.value === null ? "upstream_error" : "ok",
  });
  return memo.value;
}
