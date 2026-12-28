// anon/media.ts — 匿名の画面の動画と画像の URL。
//
// `public/` でなく `src/assets/anon/` に置き、ここと stage/files.ts(トップページの 3D の画像)の 2 か所だけで
// `new URL` を書く。
// `public/` の物は 1 件ずつ proxy を通ってセッションの確かめが走るが、ここから読む物は
// `/_next/static/media/` から配られ、proxy を通らない。
// 元のファイルと作り方は design/brand/ANON-SOURCES.md。

/** 帯とフッターのロゴ(犬と字の横並び。301x45 の 3 倍・地は透明)。 */
export const LOGO_SRC = new URL("../../assets/anon/logo.png", import.meta.url).toString();

/** 動く犬の印(466x466・3 秒の繰り返し・地は白)と、その止めた絵。 */
export const MARK_MOTION_SRC = new URL("../../assets/anon/mark-motion.mp4", import.meta.url).toString();
export const MARK_STILL_SRC = new URL("../../assets/anon/mark-still.webp", import.meta.url).toString();

/** Instagram の公式の色つきのグリフ(378x378・地は透明)。色・形・比・向きを変えず、周りを印の半分以上空ける。 */
export const INSTAGRAM_GLYPH_SRC = new URL(
  "../../assets/anon/instagram-glyph-gradient.webp",
  import.meta.url,
).toString();

/** トップページの水彩の地(1920x1360 と、48rem 未満で使う 1080x765)。 */
export const WASH_BLUE_SRC = new URL("../../assets/anon/wash-blue-1920.webp", import.meta.url).toString();
export const WASH_BLUE_SMALL_SRC = new URL("../../assets/anon/wash-blue-1080.webp", import.meta.url).toString();
export const WASH_GRAY_SRC = new URL("../../assets/anon/wash-gray-1920.webp", import.meta.url).toString();
export const WASH_GRAY_SMALL_SRC = new URL("../../assets/anon/wash-gray-1080.webp", import.meta.url).toString();

/** トップページの「Sample」の絵(作家ページの見本。1772x1207 と、48rem 未満で使う 1206x3174)。 */
export const SAMPLE_PAGE_SRC = new URL("../../assets/anon/sample-page.webp", import.meta.url).toString();
export const SAMPLE_PAGE_SMALL_SRC = new URL("../../assets/anon/sample-page-small.webp", import.meta.url).toString();
