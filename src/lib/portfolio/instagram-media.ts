/**
 * Instagram `/media` 応答の純粋ロジック(env / DB / Supabase 非依存)。
 *
 * 背景(docs/specification.md §11 / §19.3 / §20.2):
 * 投稿は DB 非保存・閲覧毎に Graph API でリアルタイム取得する。本モジュールは IG
 * `GET /<IG_ID>/media` の生 JSON(`unknown`)を検証し、画面が扱う `Work[]` へ正規化する
 * 純粋関数群を提供する。`supabase/functions/instagram-userinfo/index.ts` の `parseUserInfoResponse` と同型の方針
 * (`any` を使わず `unknown` + 型ガード)。
 *
 * 設計方針:
 * - HTTP / fetch / token には一切触れない(取得は `fetch-media.ts` の責務)。
 * - 表示に必要な最小限のみ抽出する(§20.2: グリッドは画像のみ。タイトル欄は
 *   IG に存在しないため持たない)。
 * - カテゴリ(キャプションの最初の `#` タグ)は廃止した(分類の画面が無いため)。
 * - 作品の専用の画面の本文(§19.3): 末尾に連続するハッシュタグ群のみ除去、本文中の `#` は残す。
 */

/** IG media type(§20.2 / Instagram Media `media_type`)。 */
export type MediaType = "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";

/**
 * 作品の専用の画面の 1 枚。静止画と再生 URL を別項目に分け、mp4 が `<img>` に入る
 * 形を型で防ぐ。2 つの形は同じ 3 項目を持つ(`slide.kind` と `slide.imageUrl` を共通に読める)。
 * - IMAGE: `imageUrl` は必ず非 null、`videoUrl` は null。
 * - VIDEO: `imageUrl`(= `thumbnail_url`)と `videoUrl`(= `media_url`)のどちらかは非 null
 *   (両方 null の枚はパーサが skip する)。著作権音源の動画は `videoUrl` が null になる。
 */
export type Slide =
  | { kind: "IMAGE"; imageUrl: string; videoUrl: null }
  | { kind: "VIDEO"; imageUrl: string | null; videoUrl: string | null };

/**
 * 画面が扱う 1 作品の正規化済み表現。
 *
 * - `slides`: 一覧では `slides[0].imageUrl`(静止画)のみ表示、専用の画面で全枚を縦に
 *   閲覧(§19.3)。枚の作り方は {@link buildSlides}。1 枚も得られない作品は呼び出し側で
 *   skip 済(空にしない)。
 * - `year`: timestamp 由来の 4 桁年(§20.2)。抽出不能時は空文字。タイルの名前「<年> の作品を開く」に使う。
 * - `ts`: IG の `timestamp` の文字列そのまま。読めなければ空文字。続きの取り直しと開き直しで、
 *   消された作品を通り過ぎたと分かるために持つ(works-no-limit。損: 無いと、印の元が消された時に、
 *   新しい投稿を一覧の末尾に足すか、最後まで取り続ける)。
 * - `caption`: 生キャプション(専用の画面の本文は `stripTrailingHashtags` で末尾タグ群を除去して表示)。
 */
export interface Work {
  id: string;
  slides: Slide[];
  year: string;
  ts: string;
  caption: string;
  mediaType: MediaType;
}

/** `parseMediaResponse` の判別可能な結果型(`supabase/functions/instagram-userinfo/index.ts` と同方針)。 */
export type ParseMediaResult =
  | { ok: true; works: Work[] }
  | { ok: false };

/** 値が「非空文字列」かを判定する内部ヘルパ。 */
function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

/** `media_type` 文字列を厳格に {@link MediaType} へ絞る(未知値→ null)。 */
function toMediaType(v: unknown): MediaType | null {
  if (v === "IMAGE" || v === "VIDEO" || v === "CAROUSEL_ALBUM") return v;
  return null;
}

/** オブジェクトの項目を非空文字列として読む(無い・空文字・非文字列は null)。 */
function readUrl(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  return isNonEmptyString(v) ? v : null;
}

/**
 * 1 つの要素(単体の media、またはカルーセルの子)から 1 枚を作る。作れなければ null。
 *
 * - IMAGE: `media_url` を静止画に使う。無ければ null(skip)。
 * - VIDEO: 静止画は `thumbnail_url`、再生 URL は `media_url`(著作権音源では省かれる)。
 *   どちらも無ければ null(skip)。mp4 を静止画に入れない。
 * - それ以外(欠落・未知値・CAROUSEL_ALBUM)は null。
 */
function buildSlide(item: Record<string, unknown>, kind: unknown): Slide | null {
  const mediaUrl = readUrl(item, "media_url");
  if (kind === "IMAGE") {
    return mediaUrl === null ? null : { kind: "IMAGE", imageUrl: mediaUrl, videoUrl: null };
  }
  if (kind === "VIDEO") {
    const thumb = readUrl(item, "thumbnail_url");
    if (thumb === null && mediaUrl === null) return null;
    return { kind: "VIDEO", imageUrl: thumb, videoUrl: mediaUrl };
  }
  return null;
}

/**
 * 1 つの media オブジェクト(`unknown`)から枚の配列を作る。
 *
 * - CAROUSEL_ALBUM: `children.data[]` を出現順に、子の `media_type` ごとに {@link buildSlide}。
 *   作れない子は skip。
 * - IMAGE / VIDEO: 単体の 1 枚(作れなければ空)。
 */
function buildSlides(media: Record<string, unknown>, mediaType: MediaType): Slide[] {
  if (mediaType === "CAROUSEL_ALBUM") {
    const children = media["children"];
    if (typeof children !== "object" || children === null || Array.isArray(children)) {
      return [];
    }
    const data = (children as { data?: unknown }).data;
    if (!Array.isArray(data)) return [];
    const slides: Slide[] = [];
    for (const child of data) {
      if (typeof child !== "object" || child === null || Array.isArray(child)) continue;
      const c = child as Record<string, unknown>;
      const slide = buildSlide(c, c["media_type"]);
      if (slide !== null) slides.push(slide);
    }
    return slides;
  }
  const slide = buildSlide(media, mediaType);
  return slide === null ? [] : [slide];
}

/**
 * IG `/media` 応答 JSON を検証し `Work[]` へ正規化する純粋関数。
 *
 * - `data` が配列でない / null / 非オブジェクト応答 → `{ ok: false }`(上流応答が想定外)。
 * - `data` が空配列 → `{ ok: true, works: [] }`(連携済だが投稿 0 件。S-4)。
 * - 各要素: `id` 非空 & `media_type` 既知 & 枚を 1 つ以上得られた場合のみ採用。
 *   枚が 0 の要素は skip(§11 P-2)。
 */
export function parseMediaResponse(igJson: unknown): ParseMediaResult {
  if (typeof igJson !== "object" || igJson === null || Array.isArray(igJson)) {
    return { ok: false };
  }

  if (!("data" in igJson)) {
    return { ok: false };
  }

  const data = (igJson as { data: unknown }).data;
  if (!Array.isArray(data)) {
    return { ok: false };
  }

  const works: Work[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const media = item as Record<string, unknown>;

    const id = media["id"];
    if (!isNonEmptyString(id)) continue;

    const mediaType = toMediaType(media["media_type"]);
    if (mediaType === null) continue;

    const slides = buildSlides(media, mediaType);
    if (slides.length === 0) continue; // 枚を 1 つも得られない作品は skip。

    const rawCaption = media["caption"];
    const caption = typeof rawCaption === "string" ? rawCaption : "";

    works.push({
      id,
      slides,
      year: extractYear(media["timestamp"]),
      ts: typeof media["timestamp"] === "string" ? media["timestamp"] : "",
      caption,
      mediaType,
    });
  }

  return { ok: true, works };
}

/** 続きのカーソルとして受け入れる字の範囲(0x21〜0x7E)と長さ(1〜512 字)。 */
export const CURSOR_MAX_LENGTH = 512;
const CURSOR_PATTERN = /^[\x21-\x7E]+$/;

/** カーソルの形(長さ・字)が受け入れられるか。 */
export function isValidCursor(cursor: unknown): cursor is string {
  return (
    typeof cursor === "string" &&
    cursor.length >= 1 &&
    cursor.length <= CURSOR_MAX_LENGTH &&
    CURSOR_PATTERN.test(cursor)
  );
}

/**
 * IG `/media` 応答の続きの扱い。
 * - `end`: `paging.next` が無い = もう無い。
 * - `after`: 続きがある。`cursor` は次を求める `after` の値(形は {@link isValidCursor} を通した物)。
 * - `broken`: `paging.next` はあるのに、続きの印を作れない(カーソルが無い・形の外れ)。
 */
export type PagingResult =
  | { kind: "end" }
  | { kind: "after"; cursor: string }
  | { kind: "broken" };

/**
 * IG `/media` 応答 JSON から続きの扱いを取り出す純粋関数(works-no-limit §1.3。1 ページ目も続きも同じ)。
 *
 * - `paging.next` が非空の文字列でなければ `end`(文書: next の無いことが終わり)。
 * - あれば、カーソル = `paging.cursors.after`。無ければ `paging.next` を `new URL` で読んだ `after` の値
 *   (取りには行かない。SEC-2 / SSRF: `paging.next`(token 入りの完全 URL)は辿らず、文字列も戻り値に載せない)。
 * - カーソルが {@link isValidCursor} を通らなければ `broken`。
 * - `data[]` が空でも next があれば `after`(文書: 空のページに next があることがある)。
 */
export function extractPaging(igJson: unknown): PagingResult {
  if (typeof igJson !== "object" || igJson === null || Array.isArray(igJson)) {
    return { kind: "end" };
  }
  const paging = (igJson as { paging?: unknown }).paging;
  if (typeof paging !== "object" || paging === null || Array.isArray(paging)) {
    return { kind: "end" };
  }
  const next = (paging as { next?: unknown }).next;
  if (!isNonEmptyString(next)) return { kind: "end" };

  let cursor: unknown;
  const cursors = (paging as { cursors?: unknown }).cursors;
  if (typeof cursors === "object" && cursors !== null && !Array.isArray(cursors)) {
    cursor = (cursors as { after?: unknown }).after;
  }
  if (cursor === undefined || cursor === null || cursor === "") {
    try {
      cursor = new URL(next).searchParams.get("after") ?? undefined;
    } catch {
      cursor = undefined;
    }
  }
  return isValidCursor(cursor) ? { kind: "after", cursor } : { kind: "broken" };
}

/**
 * ISO 8601 timestamp(例 `2025-08-31T12:00:00+0000`)から 4 桁の年を抽出する。
 *
 * 文字列でない / 先頭が 4 桁年 + `-` でない場合は空文字(§20.2: 年は撮影年表示のみ。
 * 不正時は欠落として扱う)。`new Date` には頼らず先頭 4 桁を直接読む(タイムゾーン非依存)。
 */
export function extractYear(timestamp: unknown): string {
  if (typeof timestamp !== "string") return "";
  const match = /^(\d{4})-/.exec(timestamp);
  if (match === null) return "";
  return match[1] ?? "";
}

/**
 * 専用の画面の本文化:末尾に連続するハッシュタグ群のみ除去する(S-2)。
 *
 * - 末尾の「(空白を挟んだ)`#タグ` の連なり」を末尾からまとめて落とす。
 * - 本文中に混ざる `#` はそのまま本文として残す。
 * - 除去後に前後の空白(末尾改行含む)を trim する。
 */
export function stripTrailingHashtags(caption: string): string {
  // 末尾の「空白* (#非空白+ 空白*)+」を 1 度だけ除去する。
  const stripped = caption.replace(/(?:\s*#[^\s#]+)+\s*$/u, "");
  return stripped.trim();
}
