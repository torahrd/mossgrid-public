// 作家画面の左のプレビュー(`?preview=1`)の request か。
//
// 印 `x-mg-preview` は `src/proxy.ts` だけが付ける(外から来た同じ名前の header は proxy が消す)。
// layout は searchParams を受け取れないので、header で見分ける。

import "server-only";

import { headers } from "next/headers";

export async function isPreview(): Promise<boolean> {
  return (await headers()).get("x-mg-preview") === "1";
}
