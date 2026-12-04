/**
 * Data API の合言葉。
 *
 * DB の pre-request(`public.check_api_gate`)は、anon / authenticated の要求を
 * `x-mossgrid-api-gate` ヘッダが Vault の合言葉と一致したときだけ通す。合言葉は DB の中で作られ、
 * repo にも env にも出ない。サーバは service_role で 1 回読み、`createClient()` が全要求のヘッダに付ける。
 *
 * - server-only。ブラウザには出さない。合言葉をログに出さない。
 * - service_role の用途はこの読取だけ(用途限定)。client は呼ぶたびに作り、module scope に置かない。
 * - `cache()` で 1 リクエスト(Server Component の描画)につき 1 回にする。覚えるのは文字列で、
 *   React の request scope の中だけ。Route Handler と Server Action では `cache()` が効かず、
 *   呼ぶたびに読む(どちらも `createClient()` は 1〜2 回なので増え方は小さい)。
 * - 取得できなければ throw する(合言葉なしの client を返すと全要求が 403 になり原因が見えにくい)。
 */

import "server-only";

import { createClient } from "@supabase/supabase-js";
import { cache } from "react";

import type { Database } from "@/lib/database.types";
import { env } from "@/lib/env";
import { publicEnv } from "@/lib/env-public";

/** pre-request が照合するヘッダ名(DB の `public.check_api_gate` と同じ綴り)。 */
export const API_GATE_HEADER = "x-mossgrid-api-gate";

/**
 * Vault の合言葉を service_role で読む(1 リクエストにつき 1 回)。
 *
 * @returns 合言葉(空でない文字列)。
 * @throws 取得に失敗した、または値が空のとき(値は含めない)。
 */
export const getApiGateKey = cache(async (): Promise<string> => {
  const admin = createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await admin.schema("private").rpc("api_gate_key");
  if (error || typeof data !== "string" || data.length === 0) {
    throw new Error("api gate key unavailable");
  }
  return data;
});
