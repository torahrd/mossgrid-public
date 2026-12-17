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

import {
  fetchInstagramMedia,
  fetchInstagramMediaPage,
  type FetchMediaPageResult,
  type FetchMediaResult,
} from "./fetch-media";
import { memoizeIgPage, memoizeIgResult } from "./ig-memo";
import { logIgOp, type IgOpResult } from "./ig-timing";
import type { PagingResult } from "./instagram-media";
import { formatNext, parseNext, type PortfolioMedia } from "./works-page";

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

/** slug → profile → token の解決の結果。`revoked` = token 無し(連携なし/失効後)。 */
type Resolved =
  | { kind: "ok"; profileId: string; igUserId: string; token: string }
  | { kind: "revoked" };

/**
 * slug → profile_id → token を毎回メモの外で解決する(Service Role 固定)。
 * 行が無ければ null・token が無ければ `revoked`(退会・連携の解除の後に、前の一覧が出ない)。
 * SEC-2: tokenError の中身はログしない。
 */
async function resolveProfileToken(slug: string): Promise<Resolved | null> {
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
  if (tokenError !== null || token === null || token === "") {
    return { kind: "revoked" };
  }
  return { kind: "ok", profileId: profile.id, igUserId: profile.instagram_user_id, token };
}

/** 続きの扱いを、画面へ渡す `next`(続きの印)と `broken` に直す。 */
function pagingToNext(
  paging: PagingResult,
  limited: boolean,
): { next: string | null; broken: boolean } {
  if (paging.kind === "after") return { next: formatNext(limited, paging.cursor), broken: false };
  if (paging.kind === "broken") return { next: null, broken: true };
  return { next: null, broken: false };
}

/** 取得の時刻と、今までの経過(0 以上)。`fetchedAt` は Instagram から取り始めた時刻(使い回しの値ならその値を取った時)。 */
function freshness(fetchedAt: number): { fetchedAt: number; ageMs: number } {
  return { fetchedAt, ageMs: Math.max(0, Date.now() - fetchedAt) };
}

function toPortfolioMedia(result: FetchMediaResult, fetchedAt: number): PortfolioMedia {
  if (result.kind !== "ok") return { kind: result.kind };
  return {
    kind: "ok",
    works: result.works,
    ...pagingToNext(result.paging, result.limited),
    ...freshness(fetchedAt),
  };
}

/**
 * slug の IG 投稿(media)の 1 ページ目を取得する。
 *
 * Service Role 固定: `private.profiles` から `id` / `instagram_user_id` を解決 →
 * `private.read_instagram_token(profile_id)` で復号 token を取得 → token が無ければ
 * `revoked`(失効 γ)→ ある場合 `fetchInstagramMedia` で取得。
 *
 * - slug 行なし → null(呼び出し側で notFound() 判断に使う)。
 * - token NULL(連携なし/失効後) → `{ kind: 'revoked' }`(§19.4 γ)。
 *
 * 取得結果はサーバのメモリに最長 60 秒(失敗は 10 秒)持って使い回す(`ig-memo.ts`)。
 * 1 回の閲覧の処理ごとに、待ちの内訳の行(`[ig-timing] op=media …`・`ig-timing.ts`)を 1 行書く。
 * slug → profile の解決と token の読みは毎回メモの外で行う: 行が無ければ null・token が無ければ `revoked` を返し、
 * メモは読まない(退会・連携の解除の後に、前の一覧が出ない)。
 * ok には、続きの印(`next`)・`broken`・取得の時刻(`fetchedAt`)・経過(`ageMs`)を足して返す(works-no-limit §1.3・§1.8 の 1)。
 */
export async function loadPortfolioMedia(slug: string): Promise<PortfolioMedia | null> {
  const startedAt = performance.now();
  const resolved = await resolveProfileToken(slug);
  const resolveMs = performance.now() - startedAt;
  // 待ちの内訳の行(`ig-timing.ts`)。slug・id・token は渡さない(固定の語と数だけ)。
  if (resolved === null) {
    logIgOp({ op: "media", resolveMs, totalMs: resolveMs, memo: "none", result: "not_found" });
    return null;
  }
  if (resolved.kind === "revoked") {
    logIgOp({ op: "media", resolveMs, totalMs: resolveMs, memo: "none", result: "revoked" });
    return { kind: "revoked" };
  }

  // この呼び出しが IG を取ったか(`fill` が動いたか)。動かなければ、持っていた値か、取得中の物に相乗り。
  let filled = false;
  const memo = await memoizeIgResult<FetchMediaResult>({
    kind: "media",
    profileId: resolved.profileId,
    isOk: (r) => r.kind === "ok",
    fill: () => {
      filled = true;
      return fetchInstagramMedia(resolved.igUserId, resolved.token);
    },
  });
  logIgOp({
    op: "media",
    resolveMs,
    totalMs: performance.now() - startedAt,
    memo: filled ? "fresh" : "reused",
    result: memo.value.kind,
  });
  return toPortfolioMedia(memo.value, memo.fetchedAt);
}

/** `loadPortfolioMediaPage` の戻り。`stale` = IG が続きを 4xx で断った。 */
export type PortfolioMediaPage = PortfolioMedia | { kind: "stale" };

/**
 * 続きのページ(Route Handler `GET /api/works/[slug]` が呼ぶ)。`next` が無ければ 1 ページ目(`loadPortfolioMedia` と同じ値)。
 *
 * `next` は続きの印(`<l>.<カーソル>`)。形の外れは IG を呼ばず `upstream_error`(Route Handler は先に 400 にする)。
 * 呼ぶのは、slug の作家の id と token だけ(印に別の作家のカーソルが入っていても、URL の id と token は slug から引く)。
 * slug 行なし → null・token なし → `revoked`(メモも IG も呼ばない)。同じ slug・同じ印の 2 回は IG を 1 回(`memoizeIgPage`)。
 */
export async function loadPortfolioMediaPage(
  slug: string,
  next?: string,
): Promise<PortfolioMediaPage | null> {
  if (next === undefined) return loadPortfolioMedia(slug);
  const parsed = parseNext(next);
  if (parsed === null) return { kind: "upstream_error" };

  const startedAt = performance.now();
  const resolved = await resolveProfileToken(slug);
  const resolveMs = performance.now() - startedAt;
  if (resolved === null) {
    logIgOp({ op: "media_page", resolveMs, totalMs: resolveMs, memo: "none", result: "not_found" });
    return null;
  }
  if (resolved.kind === "revoked") {
    logIgOp({ op: "media_page", resolveMs, totalMs: resolveMs, memo: "none", result: "revoked" });
    return { kind: "revoked" };
  }

  let filled = false;
  const memo = await memoizeIgPage<FetchMediaPageResult>({
    profileId: resolved.profileId,
    limited: parsed.limited,
    cursor: parsed.cursor,
    isOk: (r) => r.kind === "ok",
    sizeOf: (r) => (r.kind === "ok" ? JSON.stringify(r.works).length : 0),
    fill: () => {
      filled = true;
      return fetchInstagramMediaPage(resolved.igUserId, resolved.token, {
        cursor: parsed.cursor,
        limited: parsed.limited,
      });
    },
  });
  const result = memo.value;
  const opResult: IgOpResult = result.kind;
  logIgOp({
    op: "media_page",
    resolveMs,
    totalMs: performance.now() - startedAt,
    memo: filled ? "fresh" : "reused",
    result: opResult,
  });
  if (result.kind === "ok") {
    return {
      kind: "ok",
      works: result.works,
      ...pagingToNext(result.paging, parsed.limited),
      ...freshness(memo.fetchedAt),
    };
  }
  return { kind: result.kind };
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
