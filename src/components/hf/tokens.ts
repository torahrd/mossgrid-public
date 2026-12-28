// hf/tokens.ts — HF が JS 側で持つ必要のある定数だけ。
//
// 色・書体・角丸・余白の正本は src/app/globals.css の @theme トークン。
// ここに hex や font 名は置かない（DESIGN-IMPL で撤去。散らすと 1 箇所直しでは
// 済まなくなり、旧ゴールドが残った実測がある）。

/** Brand / sample constants (spec §20.3: サンプルは「霧島 律」で統一)。 */
export const ARTIST = {
  jp: "霧島 律",
  en: "RITSU KIRISHIMA",
  role: "PHOTOGRAPHER · ARTIST",
  slug: "ritsu-kirishima",
} as const;

/** サービス名（spec §1 / §20.3）。 */
export const SERVICE = "MossGrid";
