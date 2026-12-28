// stage/files.ts — トップページの 3D が読む画像の URL。
//
// 置き方と理由は ../media.ts と同じ(`/_next/static/media/` から配られ、proxy を通らない)。
// 束ねる道具は文字のままの道しか拾わないので、1 枚ずつ書く。名前が足りているかは files.test.ts が見る。
// このフォルダの .js と photos.json は渡された 3D の一式で、元と変えた所は design/brand/ANON-SOURCES.md。
// gallery.js の並べ方は portfolio/gallery-layout.ts の placeColumns と同じ計算(元の一式のまま残す)。

/** 動かす前と、動かさない時に出す止めた絵(2:1 と 1:1)。3D に渡す表には入れない。 */
export const STILL_WIDE_SRC = new URL("../../../assets/anon/stage/still-wide.webp", import.meta.url).toString();
export const STILL_SQUARE_SRC = new URL("../../../assets/anon/stage/still-square.webp", import.meta.url).toString();

/** 3D に渡す表(部品 5 枚と、写真 19 枚の大・小)。 */
export const STAGE_FILES: Readonly<Record<string, string>> = {
  "ig.webp": new URL("../../../assets/anon/stage/ig.webp", import.meta.url).toString(),
  "tabs.webp": new URL("../../../assets/anon/stage/tabs.webp", import.meta.url).toString(),
  "head.webp": new URL("../../../assets/anon/stage/head.webp", import.meta.url).toString(),
  "bar.webp": new URL("../../../assets/anon/stage/bar.webp", import.meta.url).toString(),
  "back.webp": new URL("../../../assets/anon/stage/back.webp", import.meta.url).toString(),
  "p2-l.webp": new URL("../../../assets/anon/stage/p2-l.webp", import.meta.url).toString(),
  "p2-s.webp": new URL("../../../assets/anon/stage/p2-s.webp", import.meta.url).toString(),
  "p3-l.webp": new URL("../../../assets/anon/stage/p3-l.webp", import.meta.url).toString(),
  "p3-s.webp": new URL("../../../assets/anon/stage/p3-s.webp", import.meta.url).toString(),
  "p6-l.webp": new URL("../../../assets/anon/stage/p6-l.webp", import.meta.url).toString(),
  "p6-s.webp": new URL("../../../assets/anon/stage/p6-s.webp", import.meta.url).toString(),
  "f-l.webp": new URL("../../../assets/anon/stage/f-l.webp", import.meta.url).toString(),
  "f-s.webp": new URL("../../../assets/anon/stage/f-s.webp", import.meta.url).toString(),
  "x42-l.webp": new URL("../../../assets/anon/stage/x42-l.webp", import.meta.url).toString(),
  "x42-s.webp": new URL("../../../assets/anon/stage/x42-s.webp", import.meta.url).toString(),
  "x44-l.webp": new URL("../../../assets/anon/stage/x44-l.webp", import.meta.url).toString(),
  "x44-s.webp": new URL("../../../assets/anon/stage/x44-s.webp", import.meta.url).toString(),
  "x48-l.webp": new URL("../../../assets/anon/stage/x48-l.webp", import.meta.url).toString(),
  "x48-s.webp": new URL("../../../assets/anon/stage/x48-s.webp", import.meta.url).toString(),
  "x53-l.webp": new URL("../../../assets/anon/stage/x53-l.webp", import.meta.url).toString(),
  "x53-s.webp": new URL("../../../assets/anon/stage/x53-s.webp", import.meta.url).toString(),
  "x55-l.webp": new URL("../../../assets/anon/stage/x55-l.webp", import.meta.url).toString(),
  "x55-s.webp": new URL("../../../assets/anon/stage/x55-s.webp", import.meta.url).toString(),
  "x56-l.webp": new URL("../../../assets/anon/stage/x56-l.webp", import.meta.url).toString(),
  "x56-s.webp": new URL("../../../assets/anon/stage/x56-s.webp", import.meta.url).toString(),
  "x57-l.webp": new URL("../../../assets/anon/stage/x57-l.webp", import.meta.url).toString(),
  "x57-s.webp": new URL("../../../assets/anon/stage/x57-s.webp", import.meta.url).toString(),
  "x58-l.webp": new URL("../../../assets/anon/stage/x58-l.webp", import.meta.url).toString(),
  "x58-s.webp": new URL("../../../assets/anon/stage/x58-s.webp", import.meta.url).toString(),
  "x64-l.webp": new URL("../../../assets/anon/stage/x64-l.webp", import.meta.url).toString(),
  "x64-s.webp": new URL("../../../assets/anon/stage/x64-s.webp", import.meta.url).toString(),
  "x66-l.webp": new URL("../../../assets/anon/stage/x66-l.webp", import.meta.url).toString(),
  "x66-s.webp": new URL("../../../assets/anon/stage/x66-s.webp", import.meta.url).toString(),
  "x70-l.webp": new URL("../../../assets/anon/stage/x70-l.webp", import.meta.url).toString(),
  "x70-s.webp": new URL("../../../assets/anon/stage/x70-s.webp", import.meta.url).toString(),
  "x73-l.webp": new URL("../../../assets/anon/stage/x73-l.webp", import.meta.url).toString(),
  "x73-s.webp": new URL("../../../assets/anon/stage/x73-s.webp", import.meta.url).toString(),
  "x74-l.webp": new URL("../../../assets/anon/stage/x74-l.webp", import.meta.url).toString(),
  "x74-s.webp": new URL("../../../assets/anon/stage/x74-s.webp", import.meta.url).toString(),
  "x76-l.webp": new URL("../../../assets/anon/stage/x76-l.webp", import.meta.url).toString(),
  "x76-s.webp": new URL("../../../assets/anon/stage/x76-s.webp", import.meta.url).toString(),
  "x83-l.webp": new URL("../../../assets/anon/stage/x83-l.webp", import.meta.url).toString(),
  "x83-s.webp": new URL("../../../assets/anon/stage/x83-s.webp", import.meta.url).toString(),
};
