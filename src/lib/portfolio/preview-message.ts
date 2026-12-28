/**
 * 作家画面(親)と左のプレビューの枠が `postMessage` でやり取りする物の形と、受けた時の確かめ。
 *
 * - 親 → 枠: `hello`(今の下線を教えて)・`state`(今の値を毎回全部)。
 * - 枠 → 親: `at`(下線のある所)・`login`(ログインし直すを押した)・`dismiss`(知らせの × を押した)。
 *
 * 送り手が正しいか(`event.origin`・`event.source`)は受ける側が先に見る。ここは形だけを見て、合わない物は null。
 * 値に秘密(アドレスの全文・token)を入れない。経歴の年は打った字のまま文字列で送る(数にすると、全角の数字が 1 つ
 * あるだけで全部の値が捨てられ、左が変わらなくなる)。
 */

import { PAGES, type Page } from "./pages";

/** about の打っている値(経歴の年は文字列のまま)。 */
export interface AboutDraft {
  displayName: string;
  displayNameEn: string;
  statement: string;
  biography: { year: string; content: string }[];
  links: { label: string; url: string }[];
}

/** 本人だけの知らせ。 */
export type OwnerNotice =
  | { kind: "delivery" }
  | { kind: "deauthorized"; purgeDate: string }
  | { kind: "restored"; backupAt: string };
export type OwnerNoticeKind = OwnerNotice["kind"];

/** Instagram のログインの状態(作家画面が持ち、枠のボタンは映すだけ)。 */
export type LoginState = "idle" | "pending" | "failed";

export interface PreviewState {
  about: AboutDraft;
  /** 問い合わせを受け付けているか(公開 ON で、連絡先メールに送れる)。 */
  contactOpen: boolean;
  notices: OwnerNotice[];
  login: LoginState;
}

/** 枠の居る所。page = 着いているページ・under = 下線のあるページ(押した直後は先に移る)・live = 今押せるか。 */
export interface PreviewAt {
  page: Page;
  under: Page;
  live: boolean;
}

export type ToFrame = { mg: "hello" } | { mg: "state"; state: PreviewState };
export type ToParent =
  | ({ mg: "at" } & PreviewAt)
  | { mg: "login" }
  | { mg: "dismiss"; kind: OwnerNoticeKind };

type Shape = Record<string, unknown>;
const isShape = (v: unknown): v is Shape => typeof v === "object" && v !== null;
const isPage = (v: unknown): v is Page => PAGES.some((page) => page === v);
const hasStrings = (v: unknown, keys: readonly string[]): boolean =>
  isShape(v) && keys.every((key) => typeof v[key] === "string");
const isListOf = (v: unknown, keys: readonly string[]): boolean =>
  Array.isArray(v) && v.every((row) => hasStrings(row, keys));

function isNotice(v: unknown): v is OwnerNotice {
  if (!isShape(v)) return false;
  switch (v.kind) {
    case "delivery":
      return true;
    case "deauthorized":
      return typeof v.purgeDate === "string";
    case "restored":
      return typeof v.backupAt === "string";
    default:
      return false;
  }
}

function isPreviewState(v: unknown): v is PreviewState {
  return (
    isShape(v) &&
    isShape(v.about) &&
    hasStrings(v.about, ["displayName", "displayNameEn", "statement"]) &&
    isListOf(v.about.biography, ["year", "content"]) &&
    isListOf(v.about.links, ["label", "url"]) &&
    typeof v.contactOpen === "boolean" &&
    Array.isArray(v.notices) &&
    v.notices.every(isNotice) &&
    (v.login === "idle" || v.login === "pending" || v.login === "failed")
  );
}

/** 枠が受けた物。 */
export function parseToFrame(data: unknown): ToFrame | null {
  if (!isShape(data)) return null;
  if (data.mg === "hello") return { mg: "hello" };
  if (data.mg === "state" && isPreviewState(data.state)) return { mg: "state", state: data.state };
  return null;
}

/** 親が受けた物。 */
export function parseToParent(data: unknown): ToParent | null {
  if (!isShape(data)) return null;
  if (data.mg === "at" && isPage(data.page) && isPage(data.under) && typeof data.live === "boolean") {
    return { mg: "at", page: data.page, under: data.under, live: data.live };
  }
  if (data.mg === "login") return { mg: "login" };
  if (
    data.mg === "dismiss" &&
    (data.kind === "delivery" || data.kind === "deauthorized" || data.kind === "restored")
  ) {
    return { mg: "dismiss", kind: data.kind };
  }
  return null;
}
