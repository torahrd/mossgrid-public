"use server";

/**
 * About の編集(作家画面の右の枠)の Server Action。
 *
 * spec §6 #6 `saveAboutEdit`:
 * - 編集対象 = 名前(日本語・英字)/ statement(`profiles.bio`)/ 経歴(`profile_biography`)/
 *   リンク(`profile_links`)。肩書は編集対象外(§19.3)。
 * - **redirect せず ActionResult を return**。
 * - **refreshSession を呼ばない**(claim に載る `display_name_set` は真のままで、ほかは claim に無い)。
 * - 全部を `private.save_about_page`(SECURITY INVOKER・単一トランザクション)の 1 回の RPC で書く。
 *   名前だけ・本文だけが公開される事が無い。RLS(本人行限定)が SECURITY INVOKER で効くため、
 *   forbidden は構造的に不要(本人の auth.uid() 行しか書けない)。
 *
 * クライアント(YOU MUST / §12):RLS 本人経路。`createClient()`(anon + Cookie)で
 * authenticated として RPC を呼ぶ(Service Role 不使用)。
 *
 * SEC-2(YOU MUST):入力値・例外を console / message に載せない。
 */

import { revalidatePath } from "next/cache";

import {
  validateAboutInput,
  type AboutBiographyRow,
  type AboutLinkRow,
} from "@/lib/about/about";
import type { Json } from "@/lib/database.types";
import { isOwner } from "@/lib/portfolio/load-portfolio";
import { type ActionResult, err, ok } from "@/lib/result";
import { validateDisplayName, validateDisplayNameEn } from "@/lib/setup/slug";
import { NAME_REQUIRED_MESSAGE } from "@/lib/setup/slug-copy";
import { createClient } from "@/lib/supabase/server";

/** `saveAboutEdit` の入力(編集中の素の値)。 */
export interface SaveAboutEditInput {
  /** 画面の作家の slug(今のログインの作家と照らす・revalidatePath)。 */
  slug: string;
  /** 名前(日本語)。空にはできない。 */
  displayName: string;
  /** 名前(英字)。空なら英字名なし(ヘッダーは名前(日本語))。 */
  displayNameEn: string;
  /** ステートメント本文(空行区切りで段落、`profiles.bio` に格納)。 */
  statement: string;
  biography: AboutBiographyRow[];
  links: AboutLinkRow[];
}

/**
 * 名前と About の中身を保存する(spec §6 #6)。
 *
 * 処理:
 * 1. `getUser()` → 未認証か、今のログインの作家が `slug` の作家と違えば `auth_required`。
 * 2. 名前(初期設定と同じ検査)と `validateAboutInput` → 不正なら `validation_failed`(fieldErrors 同梱)。
 * 3. `private.save_about_page`(RPC)。RPC error 非 null は throw(想定外。画面は「保存できませんでした」を出す)。
 * 4. `revalidatePath('/<slug>', 'layout')`(名前は 3 画面のヘッダー・フッター・題に出る。無いと、作家画面へ
 *    「戻る」で帰った時に、欄に保存の前の文が出る)→ `{ ok:true, data:{} }`。
 *
 * @param input - 編集中の素の入力。
 * @returns 成功時 `{ ok:true, data:{} }`、想定内失敗は `{ ok:false, error }`。
 */
export async function saveAboutEdit(
  input: SaveAboutEditInput,
): Promise<
  ActionResult<Record<string, never>, "auth_required" | "validation_failed">
> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user === null) return err("auth_required");
  // 画面の作家と今のセッションの作家が違う時(別のタブでアカウントを替えた後)は書かない。
  if (!(await isOwner(input.slug))) return err("auth_required");

  const name = validateDisplayName(input.displayName);
  const validation = validateAboutInput({
    statement: input.statement,
    biography: input.biography,
    links: input.links,
  });
  if (!name.ok || !validation.ok) {
    return err("validation_failed", {
      fieldErrors: {
        ...(name.ok ? {} : { displayName: NAME_REQUIRED_MESSAGE }),
        ...(validation.ok ? {} : validation.fieldErrors),
      },
    });
  }

  const { error: rpcError } = await supabase
    .schema("private")
    .rpc("save_about_page", {
      p_display_name: name.value,
      // 生成される型は関数の引数の null を表さない(列 display_name_en は null を受ける)。
      p_display_name_en: validateDisplayNameEn(input.displayNameEn) as string,
      p_statement: input.statement,
      p_biography: input.biography as unknown as Json,
      p_links: input.links as unknown as Json,
    });

  if (rpcError !== null) {
    // 想定外(DB 障害・関数不存在等)。SEC-2: 入力値を message に載せない。
    throw new Error("saveAboutEdit: save_about_page RPC failed");
  }

  revalidatePath(`/${input.slug}`, "layout");
  return ok({});
}
