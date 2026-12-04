/**
 * 公開ポートフォリオ About `/[slug]/about` のデータ取得層(Server 専用)。
 *
 * アクセスパス(§2 / §3 / §11、B7):
 * - **テキスト(公開列)= anon 経路 `createClient()`**:
 *   - `profiles_public`(bio / display_name / display_name_en / headline / url_slug)
 *   - `profile_biography_public`(year / category / content、**year desc nulls last** 順)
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

/** About 画面が要する整形済みデータ(slug 行なしは null)。 */
export interface AboutData {
  /** ステートメント本文(`profiles.bio`、空行区切りの単一 text)。null 可。 */
  statement: string | null;
  /** 経歴(year desc nulls last)。 */
  biography: { year: number | null; category: string | null; content: string }[];
  /** 外部リンク(display_order asc)。 */
  links: { label: string; url: string }[];
  /** 識別情報(作家名/英字/肩書。編集対象外)。 */
  identity: {
    displayName: string;
    displayNameEn: string | null;
    headline: string | null;
  };
  /** IG プロフィール画像 URL。取得不能(失効/障害/未連携)時は null(空円表示)。 */
  avatarUrl: string | null;
}

/**
 * slug から About 画面の全データを取得する。
 *
 * テキストは anon 公開 VIEW、アバターは Service Role + token で取得する(上記アクセスパス)。
 * slug 行が無ければ null(呼び出し側で notFound())。
 *
 * @param slug - URL slug。
 * @returns 整形済み {@link AboutData}、存在しない slug は null。
 */
export async function loadAboutData(slug: string): Promise<AboutData | null> {
  const supabase = await createClient();

  // 公開プロフィール(テキスト)。行が無ければ存在しない slug。
  const { data: profile } = await supabase
    .from("profiles_public")
    .select("bio, display_name, display_name_en, headline")
    .eq("url_slug", slug)
    .maybeSingle();

  if (profile === null) return null;

  // 経歴(year desc nulls last)・リンク(display_order asc)。VIEW は url_slug で join 済。
  const { data: bioRows } = await supabase
    .from("profile_biography_public")
    .select("year, category, content")
    .eq("url_slug", slug)
    .order("year", { ascending: false, nullsFirst: false });

  const { data: linkRows } = await supabase
    .from("profile_links_public")
    .select("label, url")
    .eq("url_slug", slug)
    .order("display_order", { ascending: true });

  const biography = (bioRows ?? []).map((r) => ({
    year: r.year,
    category: r.category,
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
    avatarUrl: await loadAvatarUrl(slug),
  };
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
  const admin = createAdminClient();

  const { data: profile } = await admin
    .schema("private")
    .from("profiles")
    .select("id, instagram_user_id")
    .eq("url_slug", slug)
    .maybeSingle();

  if (profile === null) return null;

  const { data: token, error: tokenError } = await admin
    .schema("private")
    .rpc("read_instagram_token", { p_profile_id: profile.id });

  // token 読取失敗 / token 無し(未連携・失効後)→ アバター無し(本文は描画継続)。
  if (tokenError !== null || token === null || token === "") {
    return null;
  }

  return memoizeIgResult<string | null>({
    kind: "avatar",
    profileId: profile.id,
    isOk: (url) => url !== null,
    fill: () => fetchInstagramProfilePicture(profile.instagram_user_id, token),
  });
}
