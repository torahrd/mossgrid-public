// 文言の定数が共通で使う道具。
// 文は改行、文節は「|」で区切って書き、`phrased` が文ごとの文節の並びにする。
// `plain` は区切りを除いた 1 本の文(テスト・読み上げ・server action の返りに使う)。
// 区切りの意味と折り返しの決まりは `@/lib/portfolio/delivery-block-copy` の先頭の説明が正本。

/** 文(改行で区切る)ごとの、文節(「|」で区切る)の並び。 */
export type Phrased = readonly (readonly string[])[];

export const phrased = (source: string): Phrased =>
  source.split("\n").map((sentence) => sentence.split("|"));

export const plain = (p: Phrased): string =>
  p.map((sentence) => sentence.join("")).join("");
