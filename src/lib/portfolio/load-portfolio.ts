/**
 * 公開ポートフォリオ `/[slug]` のデータ取得層(Server 専用)。
 *
 * アクセスパス(§2 / §3):
 * - **表示用プロフィール**(display_name 等の公開列): `profiles_public` VIEW を anon 経路
 *   (`createClient()`)で取得。VIEW は `id` / `instagram_user_id` を含まない(§2 L31)。
 * - **media 取得に要る private 情報**(`profiles.id` / `instagram_user_id`)と
 *   **token 読取**(`read_instagram_token` は service_role + profile_id 必須)は、anon 経路
 *   では到達できない。よって slug → profile_id 解決・token 読取・IG fetch は
 *   `createAdminClient()`(Service Role)固定で行う。
 *
 * セキュリティ(SEC-2 / §12):
 * - token は本層から外へ出さない。`fetchInstagramMedia` へ素通しするのみ。戻り値
 *   (`FetchMediaResult`)に token は含まれない。token をログ出力しない。
 */

import { cache } from "react";

import { extractAuthClaims } from "@/lib/auth/claims";
import type { Database } from "@/lib/database.types";
import { createAdminClient, createClient } from "@/lib/supabase/server";

import { fetchInstagramMedia, type FetchMediaResult } from "./fetch-media";
import { memoizeIgResult } from "./ig-memo";

/** 訪問者ヘッダー/フッターが要する表示用プロフィール(公開列のみ)。 */
export type PortfolioHeaderData = Pick<
  Database["public"]["Views"]["profiles_public"]["Row"],
  "display_name" | "display_name_en" | "headline" | "url_slug" | "bio"
>;

/**
 * slug から表示用プロフィール(公開列)を取得する。
 *
 * anon 経路(`createClient()`)で `profiles_public` を SELECT する。行が無ければ null
 * (= 存在しない slug。呼び出し側で notFound() 判断に使える)。
 *
 * React `cache` で包む: layout の描画と page の `generateMetadata` が同じ request の中で
 * 1 回の問い合わせを共有する(supabase-js は Next の fetch memo に当てにできない)。
 */
export const loadPortfolioHeader = cache(async function loadPortfolioHeader(
  slug: string,
): Promise<PortfolioHeaderData | null> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("profiles_public")
    .select("display_name, display_name_en, headline, url_slug, bio")
    .eq("url_slug", slug)
    .maybeSingle();

  if (data === null) return null;
  return data;
});

/**
 * slug の IG 投稿(media)を取得する。
 *
 * Service Role 固定: `private.profiles` から `id` / `instagram_user_id` を解決 →
 * `private.read_instagram_token(profile_id)` で復号 token を取得 → token が無ければ
 * `revoked`(失効 γ)→ ある場合 `fetchInstagramMedia` で取得。
 *
 * - slug 行なし → null(呼び出し側で notFound() 判断に使う)。
 * - token NULL(連携なし/失効後) → `{ kind: 'revoked' }`(§19.4 γ)。
 *
 * 取得結果はサーバのメモリに最長 60 秒(失敗は 10 秒)持って使い回す(`ig-memo.ts`)。
 * slug → profile の解決と token の読みは毎回メモの外で行う: 行が無ければ null・token が無ければ `revoked` を返し、
 * メモは読まない(退会・連携の解除の後に、前の一覧が出ない)。
 */
export async function loadPortfolioMedia(
  slug: string,
): Promise<FetchMediaResult | null> {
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

  // token 読取に失敗、または token が無い(NULL)= 連携なし/失効 → γ。
  // SEC-2: tokenError の中身はログしない(token を含み得ないが原則として出さない)。
  if (tokenError !== null || token === null || token === "") {
    return { kind: "revoked" };
  }

  return memoizeIgResult<FetchMediaResult>({
    kind: "media",
    profileId: profile.id,
    isOk: (result) => result.kind === "ok",
    fill: () => fetchInstagramMedia(profile.instagram_user_id, token),
  });
}

/**
 * 現在のリクエストが当該 slug の本人かを判定する(DB 往復なし)。
 *
 * middleware と同経路で JWT custom claim(`url_slug`)を読み、slug と比較する。
 * 空 slug claim(未確定)は本人と見なさない。
 */
export async function isOwner(slug: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const { urlSlug } = extractAuthClaims(data?.claims ?? null);
  return urlSlug !== "" && urlSlug === slug;
}

/**
 * 本人の時だけ `load` を呼ぶ(本人でない時は呼ばない)。
 *
 * 「本人でない時は本人の行を読まない」決まり(spec §6)を、読みを同時に始める形にしても 1 か所で守る
 * ための関数。`isOwner(slug)` を待ち、false なら `load` を呼ばずに `{ owner: false, value: null }`、
 * true なら `{ owner: true, value: await load() }` を返す。layout / page は、ヘッダーや作品の読みと
 * この関数の呼び出しを `Promise.all` に並べて、本人の判定の待ちを他の読みと重ねる。
 *
 * @param slug - 表示中の url_slug。
 * @param load - 本人の行を読む関数(本人でなければ呼ばれない)。
 */
export async function whenOwner<T>(
  slug: string,
  load: () => Promise<T>,
): Promise<{ owner: boolean; value: T | null }> {
  if (!(await isOwner(slug))) return { owner: false, value: null };
  return { owner: true, value: await load() };
}
