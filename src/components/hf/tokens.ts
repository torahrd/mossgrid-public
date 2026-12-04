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

/** <Img/> のプレースホルダ地の段数。実体の色は globals.css の --color-tone-N。 */
export const TONE_STEPS = 8;

/**
 * `no` / `label` から決定的に tone を 1 つ選ぶ。
 * 返すのは CSS 変数の参照だけで、色値そのものは持たない。
 */
export function pickTone(no?: string, label?: string): string {
  const seed = parseInt(no ?? "", 10) || (label ? label.length : 0);
  const idx = (((seed % TONE_STEPS) + TONE_STEPS) % TONE_STEPS) + 1;
  return `var(--color-tone-${idx})`;
}
