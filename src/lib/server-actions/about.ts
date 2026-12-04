"use server";

/**
 * About 編集の Server Action。
 *
 * spec §6 #6 `saveAboutEdit`(B7):
 * - 編集対象 = statement(`profiles.bio`)/ 経歴(`profile_biography`)/ リンク(`profile_links`)。
 *   作家名・英字・肩書は編集対象外(§19.3 L452)。
 * - **redirect せず ActionResult を return**(編集モード切替は Client、§6 L260)。
 * - **refreshSession を呼ばない**(bio/biography/links は JWT claim に載らない=claim 不変)。
 * - 経歴/リンクの全置換は原子性が要るため、additive migration の
 *   `private.save_about_edit`(SECURITY INVOKER・単一トランザクション)を RPC で呼ぶ。
 *   bio update + biography/links の delete→insert を 1 トランザクションで一括実行する。
 *   RLS(本人行限定)が SECURITY INVOKER で効くため、forbidden は構造的に不要
 *   (本人の auth.uid() 行しか書けない)。
 *
 * クライアント(YOU MUST / §12):RLS 本人経路。`createClient()`(anon + Cookie)で
 * authenticated として RPC を呼ぶ(Service Role 不使用)。
 *
 * SEC-2(YOU MUST):入力値(statement/biography/links)・例外を console / message に載せない。
 */

import { revalidatePath } from "next/cache";

import {
  validateAboutInput,
  type AboutBiographyRow,
  type AboutLinkRow,
} from "@/lib/about/about";
import type { Json } from "@/lib/database.types";
import { type ActionResult, err, ok } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

/** `saveAboutEdit` の入力(編集中の素の値)。 */
export interface SaveAboutEditInput {
  /** revalidatePath 用の slug。 */
  slug: string;
  /** ステートメント本文(空行区切りで段落、`profiles.bio` に格納)。 */
  statement: string;
  biography: AboutBiographyRow[];
  links: AboutLinkRow[];
}

/**
 * About の statement / 経歴 / リンクを保存する(spec §6 #6)。
 *
 * 処理:
 * 1. `getUser()` → 未認証なら `auth_required`。
 * 2. `validateAboutInput`(純粋)→ 不正なら `validation_failed`(fieldErrors 同梱)。
 * 3. `private.save_about_edit`(RPC・SECURITY INVOKER・単一トランザクション)で
 *    bio update + biography/links 全置換。RPC error 非 null は throw(想定外 → error.tsx)。
 * 4. `revalidatePath('/[slug]/about')` → `{ ok:true, data:{} }`。
 *
 * redirect しない / refreshSession を呼ばない(claim 不変)。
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

  const validation = validateAboutInput({
    statement: input.statement,
    biography: input.biography,
    links: input.links,
  });
  if (!validation.ok) {
    return err("validation_failed", { fieldErrors: validation.fieldErrors });
  }

  // 原子的な全置換(単一トランザクション)。jsonb で配列を渡す。
  // SECURITY INVOKER のため auth.uid() 行(本人)のみが対象になり、RLS が forbidden を代替。
  const { error: rpcError } = await supabase
    .schema("private")
    .rpc("save_about_edit", {
      p_statement: input.statement,
      p_biography: input.biography as unknown as Json,
      p_links: input.links as unknown as Json,
    });

  if (rpcError !== null) {
    // 想定外(DB 障害・関数不存在等)。SEC-2: 入力値を message に載せない。
    throw new Error("saveAboutEdit: save_about_edit RPC failed");
  }

  revalidatePath(`/${input.slug}/about`);
  return ok({});
}
