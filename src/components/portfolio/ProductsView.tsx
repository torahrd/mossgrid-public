"use client";

// portfolio/ProductsView.tsx — gallery(URL・内部名は Products)本体。訪問者/本人兼用。
//
// デザインの見本と mock の形。出所は spec §20.2。
//
// - グリッド: 2 列・元の縦横比・「低い方の列」へ積む。カテゴリのプルダウンは無い。
//   縦横比はブラウザで取る(カバー画像の onLoad の naturalWidth/Height)。IG API は画像の寸法を返さず、
//   サーバで画像を読むと IG CDN(固定ホストでない)へのサーバ発信になる(SSRF の不変条件に反する)。
//   比が分かるまでは正方形の箱。分かったとき箱が伸び縮みし、後ろの作品の列が入れ替わりうる(既知・spec §20.2。初回の表示だけ)。
//   再読み込み・戻りでは、読めた比をタブ(sessionStorage の `:r`)に置いて読み戻し、一覧と同じ commit で入れる(`seedRatios`)ので、画像の URL が
//   変わって画面より上の画像が読まれなくても列は変わらない(reload-column-ratio。hydrate の前の一瞬は、最初の HTML に比が無く正方形)。
//   位置も同じ: 続きのある一覧は meta の `y`、続きの無い一覧(meta を置かない)は `:y` を、比の入った commit の後に `scrollTo` する(ブラウザーが位置を戻すのは
//   hydrate の前の正方形の並びで、比が入った後に伸びても誰も直さなかった)。作品の画面を開き直す時は送らない。
//   比の向き: 列の高さを数えるのは **高さ/幅**(hw)。CSS の aspect-ratio に入れるのは **幅/高さ**(ar)。
// - DOM は作品の順に**平ら**(タイルは 1 つの親 Gallery の直下の兄弟)。読み上げ・Tab の順は常に作品の順。
//   2 列の位置は placeColumns(JS)が決め、寸法は globals.css の `.gallery-*`(calc)がぴったり出す。
//   スマホ(< 48rem)は配置を外すだけで 1 列。
//   損(列ごとの入れ物にしない理由): 列ごとの親にすると、1 列のときの読み上げ・Tab の順が作品の順と変わり、
//   専用の画面を開いて戻るたびにタイルが作り直されて、押したボタンのフォーカスが body へ落ちる。
// - タイル = slides[0].imageUrl(静止画。動画の枚も thumbnail_url)(next/image unoptimized)。年・OPEN の札・角丸・外枠は無い。
//   名前は「<年> の作品を開く」。損: 年を外すとボタンの名前が空になり、どの作品か区別できない。
// - 動画の印(B 再生時間): カバーが動画のタイルの右上に `m:ss`。取れない間・失敗・著作権音源(videoUrl なし)は ▶。
// - 作品の専用の画面: タイルを押すと、同じ URL のまま履歴に 1 つ積み、一覧を `hidden` で隠して専用の画面を出す
//   (`WorkScreen`)。ヘッダーはそのまま、フッターと本人の知らせは CSS(`:has()`)で隠す。画面は全部の枚を縦 1 列に並べ、
//   その後に年と本文(stripTrailingHashtags)。動画は <video controls> で再生。
//   1 枚目は画面の中央に置き、close と並びは送っても動かない(寸法は globals.css「作品の専用の画面の配置」)。
//   一覧の作品を押して開いた時だけ動きが付く(`use-open-motion.ts`)。進む・再読み込み・戻りでは付かない。
//   一覧は作り直さない(タイル・読んだ画像・縦横比・動画の長さがそのまま残る)。戻る(close・ブラウザの戻る・ヘッダーの
//   gallery と作家名のリンク)で一覧の押した位置・押したタイルへ戻る。開いている印は履歴の state(mgWork・mgListY)で、
//   再読み込み・進む・別のページからの戻りでは、印を読んで開き直す(履歴は積み増さない)。作品ごとの URL は持たない。
// - 続き(works-no-limit): 1 ページ目は 10 件。続きがある間は、一覧の下に続きの欄(`use-more-works.ts`)が出て、下へ送って欄が
//   画面の高さ 2 つ分手前に入ると次の 50 件を取って後ろに足す(足しても前のタイルは動かない: `placeColumns` は 0..i-1 だけで決まる)。
//   再読み込み・戻りでは、タブ(sessionStorage)に置いた作品と位置で元の位置にすぐ出し、取得から 60 秒を過ぎたページだけを裏で取り直して、
//   位置を保ったまま差し替える(流れ図 `q-reload/flow-4.png`・spec §19.3)。履歴の項目には、一覧を見分ける乱数 `mgListKey` も持つ。
// - γ(失効/障害): revoked と upstream_error は同一文言「現在作品を更新中です」(S-3)。
//   ただし本人で reauth_required の時だけ、γ の代わりに知らせ(ReauthPanel)とボタンを出す。
// - 0 件(連携済・投稿なし): 控えめメッセージ(S-4。γ とは区別)。
//
// 画像と動画のバイナリは IG CDN へ直リンク取得(unoptimized、§11)。token はここに渡らない(SEC-2)。

import Image from "next/image";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";

import { IgButton } from "@/components/anon/IgButton";
import { Caption, Notice, TextButton } from "@/components/hf";
import { MediaBox } from "@/components/portfolio/MediaBox";
import { PhraseText } from "@/components/portfolio/PhraseText";
import { usePreviewLogin } from "@/components/portfolio/preview/preview-context";
import { useOpenMotion } from "@/components/portfolio/use-open-motion";
import {
  useMoreWorks,
  type MoreWorksHost,
  type InitialPage,
  type RestoreOutcome,
} from "@/components/portfolio/use-more-works";
import { useVideoDuration } from "@/components/portfolio/use-video-duration";
import { clearAllWorks } from "@/components/portfolio/works-storage";
import { REAUTH_NOTICE_PHRASES } from "@/lib/portfolio/account-notice-copy";
import { formatDuration, placeColumns, ratioFromSize } from "@/lib/portfolio/gallery-layout";
import type { ColumnLayout } from "@/lib/portfolio/gallery-layout";
import { stripTrailingHashtags, type Work } from "@/lib/portfolio/instagram-media";
import { cn } from "@/lib/utils";

export type ProductsState =
  | {
      kind: "ok";
      works: Work[];
      /** 続きの印(null = もう無い)。 */
      next: string | null;
      /** 続きがあるのに印を作れない。 */
      broken: boolean;
      /** サーバーが Instagram から取り始めた時刻と、渡した時までの経過(再読み込みの古さの数え始め)。 */
      fetchedAt: number;
      ageMs: number;
    }
  | { kind: "updating" } // revoked / upstream_error を畳んだ γ(S-3)。
  | { kind: "reauth" }; // 本人で Instagram の許可が使えない時(reauth_required)。γ の代わり。

interface ProductsViewProps {
  state: ProductsState;
  /** 続きを求める URL(`/api/works/<slug>`)に使う。 */
  slug: string;
}

/** 作品ごとの縦横比。hw = 高さ/幅(列の高さを数える)、ar = 幅/高さ(CSS の aspect-ratio)。 */
interface Ratio {
  hw: number;
  ar: number;
}

export function ProductsView({ state, slug }: ProductsViewProps) {
  // 1 ページ目が ok でない(γ・revoked・再認可)時は、タブに置いた作品を使わず消す(損: 使うと、作家が連携を外した後も、
  // タブに置いた作品が出る)。
  useEffect(() => {
    if (state.kind !== "ok") clearAllWorks();
  }, [state.kind]);
  const initial = useMemo<InitialPage | null>(
    () =>
      state.kind === "ok"
        ? {
            works: state.works,
            next: state.next,
            broken: state.broken,
            fetchedAt: state.fetchedAt,
            ageMs: state.ageMs,
          }
        : null,
    [state],
  );
  return (
    <div className="flex-1 px-side">
      {state.kind === "updating" ? (
        <div className="pt-main-top">
          <UpdatingPanel />
        </div>
      ) : state.kind === "reauth" ? (
        <div className="pt-main-top">
          <ReauthPanel />
        </div>
      ) : (
        initial !== null && <Grid slug={slug} initial={initial} />
      )}
    </div>
  );
}

/** γ: IG token 失効 or 上流障害の共通表示(§19.4 / S-3)。 */
function UpdatingPanel() {
  return (
    <div className="flex min-h-[240px] w-full flex-col gap-3 font-ui">
      <span className="font-latin text-small font-normal tracking-latin text-ink-muted">
        UPDATING
      </span>
      <h2 className="font-ui text-feature font-light text-ink">
        現在作品を更新中です
      </h2>
      <div className="text-body leading-[2.1] tracking-jp text-ink-muted">
        Instagram から最新の投稿を取り込んでいます。しばらくお待ちください。
      </div>
    </div>
  );
}

/**
 * 本人で Instagram の許可が使えない時の、γ の代わりの知らせとボタン(既定の文言のボタン)。
 * 作家画面のプレビューの枠の中では、ログインを枠の中で始めず、作家画面に頼む(control)。
 */
function ReauthPanel() {
  const control = usePreviewLogin();
  return (
    <div data-testid="owner-reauth-notice" className="flex w-full flex-col gap-3">
      <Notice tone="error" mark="regular">
        <PhraseText phrases={REAUTH_NOTICE_PHRASES} />
      </Notice>
      <IgButton control={control} />
    </div>
  );
}

/** 連携済・投稿 0 件(§19.4 / S-4)。γ とは区別した控えめメッセージ。 */
function EmptyState() {
  return (
    <div
      data-empty=""
      className="flex min-h-[240px] w-full items-center md:min-h-[280px]"
    >
      <span className="font-ui text-body text-ink-muted">
        まだ作品がありません
      </span>
    </div>
  );
}

/** 列の合計 → 空白の要素に渡す CSS 変数。列が空なら s = 0・n = 1(高さ 0)。 */
function spacerVars(layout: ColumnLayout): CSSProperties {
  const c0 = layout.columns[0];
  const c1 = layout.columns[1];
  const s = (c: { sumHw: number; count: number } | undefined) => c?.sumHw ?? 0;
  const n = (c: { sumHw: number; count: number } | undefined) =>
    c && c.count > 0 ? c.count : 1;
  return {
    "--s0": s(c0),
    "--n0": n(c0),
    "--s1": s(c1),
    "--n1": n(c1),
  } as CSSProperties;
}

/**
 * 履歴の state に載せる「作品の専用の画面が開いている」印。
 * mgWork = 開いている作品の id、mgListY = 開く前の一覧の scrollY。URL は変えない。
 * mgWorkY = close で閉じた時の作品の画面の scrollY(進むで開き直す時に戻す値。戻した後は外す)。
 */
function readWorkMark(): { id: string; listY: number | null; workY: number | null } | null {
  const st: unknown = window.history.state;
  if (typeof st !== "object" || st === null) return null;
  const id = (st as { mgWork?: unknown }).mgWork;
  if (typeof id !== "string") return null;
  const y = (st as { mgListY?: unknown }).mgListY;
  const wy = (st as { mgWorkY?: unknown }).mgWorkY;
  return {
    id,
    listY: typeof y === "number" && Number.isFinite(y) ? y : null,
    workY: typeof wy === "number" && Number.isFinite(wy) ? wy : null,
  };
}

/** 一覧を見分ける乱数(履歴の項目に入れる。タブに置く物の鍵)。 */
function randomListKey(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 一覧を mount した履歴の項目の `mgListKey` を読む。無ければ乱数を `replaceState` で入れる(ほかの項目の値は残す)。
 * 作品の画面を開く `pushState` は同じ値を引き継ぐ。損: 引き継がないと、作品の画面で再読み込みした時に新しい鍵を書いて、置いた一覧を消す。
 */
function ensureListKey(): string {
  const st: unknown = window.history.state;
  const base = typeof st === "object" && st !== null ? (st as Record<string, unknown>) : {};
  const cur = base.mgListKey;
  if (typeof cur === "string" && cur.length > 0 && cur.length <= 64) return cur;
  const key = randomListKey();
  window.history.replaceState({ ...base, mgListKey: key }, "");
  return key;
}

/** 連携済グリッド(0 件含む)と、作品の専用の画面。 */
function Grid({ slug, initial }: { slug: string; initial: InitialPage }) {
  // 開いている作品の id(null = 一覧)。作品が works から消えた時は描画の時に引き直し、一覧を出す。
  const [openId, setOpenId] = useState<string | null>(null);
  const [ratios, setRatios] = useState<Record<string, Ratio>>({});
  // 読めた画像の生の寸法(作品の id → [naturalWidth, naturalHeight])。タブに置く物(`:r`)。種(タブに置いた物)と画像の onLoad の和。
  // `ratios` は列の並べ方に使う値(hw・ar)で、こちらはタブへ書く整数。dirty = 前に書いてから変わった。
  const rawRatios = useRef<Map<string, [number, number]>>(new Map());
  const ratiosDirty = useRef(false);
  // 閉じたときのフォーカス復帰先(作品の id → タイル)。一覧は作り直されないので DOM 要素はそのまま残る。
  const tileRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const listEl = useRef<HTMLDivElement | null>(null);
  // 開く前の一覧の scrollY(戻る時に戻す値。履歴の state にも入れる)。
  const listY = useRef(0);
  // この一覧を見分ける乱数(履歴の項目の mgListKey)。mount の commit で決める。
  const listKey = useRef("");
  // タブに置いた物から元の位置に出す時の scrollY(一覧を出す時だけ)。
  const [restoreY, setRestoreY] = useState<number | null>(null);
  // タイルを押して開いた時だけ true(専用の画面はヘッダーから見せる)。開き直しでは 0 にしない。
  const scrollTopOnOpen = useRef(false);
  // 再読み込み・別のページからの戻りで開き直した時 true(一覧が作り直されて高さが変わりうる)。
  const reopened = useRef(false);
  const prevOpenId = useRef<string | null>(null);
  const markRead = useRef(false);
  // 読めた枚の縦横比(キー = `作品の id:枚の番号`・値 = 幅 / 高さ)。専用の画面は閉じると作り直されるので、
  // 開き直しの箱を初めからこの比にする。損: 比の無い箱から始めると、進むで戻した位置が、読めた後に上の枚の高さの分だけずれる。
  const slideRatios = useRef<Map<string, number>>(new Map());
  const { start: startOpen, cancel: cancelOpen } = useOpenMotion(closeRef);

  const registerTile = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) tileRefs.current.set(id, el);
    else tileRefs.current.delete(id);
  }, []);
  // 差し替えの前後で、画面の上の端のタイル(id)の画面の中の位置を保つ。作品の画面を開いている間(一覧は hidden)は、
  // 閉じた時の戻り先(listY)を同じ考えで直す。hidden の間は、測る時だけ一瞬外す(描画はしない)。
  const [host] = useState<MoreWorksHost>(() => {
    // 再読み込み・戻りの後、履歴の印の作品が揃った一覧にあれば作品の画面を開き直し、無ければ一覧を置いた位置へ送る。
    const onAssembled = (r: RestoreOutcome) => {
      const mark = readWorkMark();
      if (mark !== null && r.works.some((w) => w.id === mark.id)) {
        if (mark.listY !== null) listY.current = mark.listY;
        reopened.current = true;
        setOpenId(mark.id);
      } else {
        setRestoreY(r.y);
      }
    };
    const measure = <T,>(fn: (el: HTMLDivElement, wasHidden: boolean) => T): T | null => {
      const el = listEl.current;
      if (el === null) return null;
      const wasHidden = el.hidden;
      if (wasHidden) el.hidden = false;
      try {
        return fn(el, wasHidden);
      } finally {
        if (wasHidden) el.hidden = true;
      }
    };
    return {
      getTile: (id) => tileRefs.current.get(id),
      onAssembled,
      // タブに置いた比を、まだ比の無い作品にだけ入れる(新しい比を古い比で戻さない)。置いてある物と同じなので dirty にしない。
      // 生の寸法の Map にも入れる(入れないと、書く時に種の分が抜け、2 回目の再読み込みで列の入れ替わりが戻る)。
      seedRatios: (seed) => {
        const added: Array<[string, Ratio]> = [];
        for (const [id, [w, h]] of Object.entries(seed)) {
          if (rawRatios.current.has(id)) continue;
          const r = ratioFromSize(w, h);
          if (r === null) continue;
          rawRatios.current.set(id, [w, h]);
          added.push([id, r]);
        }
        if (added.length === 0) return;
        // 展開で足す(`prev[id] = …` だと、id が `__proto__` の時に prototype を書き換える)。
        setRatios((prev) => ({ ...prev, ...Object.fromEntries(added) }));
      },
      takeRatios: () => {
        if (!ratiosDirty.current) return null;
        ratiosDirty.current = false;
        return Object.fromEntries(rawRatios.current);
      },
      // bfcache から戻った時: タブの `:r` がほかの文書に消されたかもしれないので、次の書く時機に全部を書き直す(比が 0 件なら書く物が無い)。
      markRatiosDirty: () => {
        if (rawRatios.current.size > 0) ratiosDirty.current = true;
      },
      getY: () => (listEl.current?.hidden === true ? listY.current : window.scrollY),
      capture: () =>
        measure((el, wasHidden) => {
          const base = wasHidden ? listY.current : window.scrollY;
          const sy = window.scrollY;
          const tiles = Array.from(
            el.querySelectorAll<HTMLElement>("[data-gallery] > button[data-work-id]"),
          );
          const idx = tiles.findIndex((t) => t.getBoundingClientRect().bottom + sy > base);
          if (idx < 0) return null;
          return {
            ids: tiles.map((t) => t.dataset.workId ?? ""),
            idx,
            offset: tiles[idx]!.getBoundingClientRect().top + sy - base,
            hidden: wasHidden,
          };
        }),
      apply: (a) => {
        const anchor = a as { ids: string[]; idx: number; offset: number; hidden: boolean } | null;
        if (anchor === null) return;
        measure((el) => {
          const byId = new Map<string, HTMLElement>();
          for (const t of el.querySelectorAll<HTMLElement>("[data-gallery] > button[data-work-id]")) {
            byId.set(t.dataset.workId ?? "", t);
          }
          // その作品が消えていれば、置いた順でその後の、残った最初の作品。
          let target: HTMLElement | undefined;
          for (let i = anchor.idx; i < anchor.ids.length && target === undefined; i++) {
            target = byId.get(anchor.ids[i]!);
          }
          if (target === undefined) return;
          const desired = target.getBoundingClientRect().top + window.scrollY - anchor.offset;
          if (anchor.hidden) {
            listY.current = desired;
            const mark = readWorkMark();
            if (mark !== null) {
              window.history.replaceState(
                { ...(window.history.state as object), mgListY: desired },
                "",
              );
            }
          } else {
            window.scrollTo({ top: desired, behavior: "instant" });
          }
        });
      },
    };
  });

  const { works, tailVisible, tail, tailRef, retry, restoreOnMount, takeAloneY } = useMoreWorks({
    slug,
    initial,
    openId,
    host,
  });

  const openWork = openId === null ? undefined : works.find((w) => w.id === openId);
  const openWorkId = openWork?.id ?? null;

  /**
   * 閉じる(close・ヘッダーのリンクが同じ物を呼ぶ)。状態はこの click の中で閉じ、印があれば履歴も 1 つ戻す(無ければ戻さない)。
   * 履歴を戻した後の popstate は、すでに閉じている状態をもう一度閉じるだけ。
   * 損: popstate を待って閉じると、閉じた状態が click の後の別の task で入り、click のすぐ後の描画の枠に間に合わず 1 フレーム遅れる。
   * 閉じる前の作品の画面の scrollY を、作品の画面の履歴の項目(mgWorkY)に入れる。損: 入れないと、close で戻った後に進むで、読んでいた位置を失う。
   */
  const closeWork = useCallback(() => {
    const mark = readWorkMark();
    if (mark !== null) {
      window.history.replaceState(
        { ...(window.history.state as object), mgWorkY: window.scrollY },
        "",
      );
    }
    setOpenId(null);
    if (mark !== null) window.history.back();
  }, []);

  // 開き直し(再読み込み・別のページからの戻り): 一覧の入れ物が mount した commit(描画の前)に、履歴の印とタブに置いた物を 1 回だけ読む。
  // useState の初期値では読まない(サーバの HTML は一覧なので hydrate が食い違う)。useEffect でも読まない
  // (戻りで一覧が 1 フレーム描かれてから替わる)。effect 本体の setState を避けるため、callback ref で読む。履歴には積まない。
  // タブに置いた物があれば、置いた作品を並べた一覧で開き直す(流れ図の 1・2)。無ければ今のとおり、1 ページ目の作品の中から探す。
  const readMarkOnMount = useCallback(
    (el: HTMLDivElement | null) => {
      listEl.current = el;
      if (el === null || markRead.current) return;
      markRead.current = true;
      listKey.current = ensureListKey();
      const restored = restoreOnMount(listKey.current);
      if (restored !== null) {
        host.onAssembled(restored);
        return;
      }
      // 続きの無い一覧(置いた一覧が無い)の置いた位置。ブラウザーは hydrate の前(比が入る前の並び)に位置を戻すので、比の入った commit の後に送り直す。
      // 作品の画面を開き直す時は送らない(今のとおりブラウザーが作品の画面の位置を戻す)。いずれも 1 回で捨てる。
      const placedY = takeAloneY();
      const mark = readWorkMark();
      if (mark === null || !initial.works.some((w) => w.id === mark.id)) {
        if (placedY !== null) setRestoreY(placedY);
        return;
      }
      if (mark.listY !== null) listY.current = mark.listY;
      reopened.current = true;
      setOpenId(mark.id);
    },
    [restoreOnMount, takeAloneY, host, initial.works],
  );

  // タブに置いた物から出した一覧を、置いた位置へ送る(作品の画面を開かない時)。
  useLayoutEffect(() => {
    if (restoreY === null) return;
    window.scrollTo({ top: restoreY, behavior: "instant" });
  }, [restoreY]);

  // ブラウザの戻る・進む: 履歴の印で開閉する。履歴には積まない。
  useEffect(() => {
    const onPop = () => {
      cancelOpen();
      const mark = readWorkMark();
      if (mark !== null && works.some((w) => w.id === mark.id)) {
        if (mark.listY !== null) listY.current = mark.listY;
        // close で閉じた後に進むで開き直す時は、閉じる前の作品の画面の scrollY(mgWorkY)へ戻す。作品の画面の履歴の項目には、
        // close で閉じた時の一覧の scrollY がブラウザの復元用に残っていて、popstate の後にその値へ復元されるので、復元の後(次の描画の前)に戻す。
        // 損: 戻さないと、作品の画面が下の方の位置から開き、読んでいた位置を失う。
        // 値が無い時(ブラウザの戻る → 進む)は、ブラウザの復元に任せる(閉じる前の作品の画面の位置をブラウザが覚えている)。
        const workY = mark.workY;
        if (workY !== null) {
          const rest: Record<string, unknown> = { ...(window.history.state as object) };
          delete rest.mgWorkY;
          window.history.replaceState(rest, "");
          requestAnimationFrame(() => {
            if (document.querySelector("[data-work-screen]") !== null) {
              window.scrollTo({ top: workY, behavior: "instant" });
            }
          });
        }
        setOpenId(mark.id);
      } else {
        setOpenId(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [works, cancelOpen]);

  // Next が自前の replaceState(router.refresh・同じ URL へのリンクの移動)で履歴の state を替えたら、印と鍵を戻す。
  // 開いている間は mgWork・mgListY・mgListKey の全部を、一覧の間は mgListKey だけを戻す(印と鍵の両方が残っていれば何もしない)。
  // 損: 鍵が消えたままだと、次の再読み込みで新しい鍵を作り、タブに置いた一覧が消えて 1 ページ目から出る。
  useEffect(() => {
    if (listKey.current === "") return;
    const st: unknown = window.history.state;
    const base = typeof st === "object" && st !== null ? (st as Record<string, unknown>) : {};
    const keyKept = base.mgListKey === listKey.current;
    if (openWorkId === null) {
      if (keyKept) return;
      window.history.replaceState({ ...base, mgListKey: listKey.current }, "");
      return;
    }
    if (keyKept && readWorkMark() !== null) return;
    window.history.replaceState(
      { ...base, mgWork: openWorkId, mgListY: listY.current, mgListKey: listKey.current },
      "",
    );
  }, [openWorkId, works, initial]);

  // 開いている間、同じ場所へのリンク(ヘッダーの gallery・作家名)は「閉じる」にする。
  // 横取りしないと、Link の移動が起きても専用の画面が開いたまま残る。
  useEffect(() => {
    if (openWorkId === null) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!(e.target instanceof Element)) return;
      const a = e.target.closest("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      if ((a.target !== "" && a.target !== "_self") || a.hasAttribute("download")) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname !== window.location.pathname) return;
      e.preventDefault();
      closeWork();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [openWorkId, closeWork]);

  // 開閉の後始末。描画の前(layout)に、スクロールと focus を合わせる。
  useLayoutEffect(() => {
    const prev = prevOpenId.current;
    prevOpenId.current = openWorkId;
    if (openWorkId !== null && prev === null) {
      if (scrollTopOnOpen.current) window.scrollTo({ top: 0, behavior: "instant" });
      scrollTopOnOpen.current = false;
      closeRef.current?.focus({ preventScroll: true });
    } else if (openWorkId === null && prev !== null) {
      // 開く動きの途中で閉じた(close・作品が一覧から消えた)。損: 片付けないと、ヘッダーが消えたまま一覧が出る。
      cancelOpen();
      window.scrollTo({ top: listY.current, behavior: "instant" });
      const tile = tileRefs.current.get(prev);
      if (tile && tile.isConnected) {
        // preventScroll: 復帰でスクロール位置を飛ばさない。
        tile.focus({ preventScroll: true });
        if (reopened.current) {
          const r = tile.getBoundingClientRect();
          // 画面の外か。上の境は、固定したヘッダーの帯の下端(帯の下に全部隠れた物も外)。
          // 損: 0 のままだと、帯の下に隠れたタイルが「画面の中」と判定され、送られずに focus が見えないタイルに残る。
          const headerBottom =
            parseFloat(
              getComputedStyle(document.documentElement).getPropertyValue("--hdr-fixed-h"),
            ) || 0;
          if (r.bottom < headerBottom || r.top > window.innerHeight) {
            tile.scrollIntoView({ block: "center" });
          }
        }
      }
      reopened.current = false;
    }
  }, [openWorkId, cancelOpen]);

  const onRatio = useCallback((id: string, w: number, h: number) => {
    const r = ratioFromSize(w, h);
    if (r === null) return; // どちらかが 0 なら不明(正方形のまま)。
    // 種と同じ寸法なら何も変わらない(描き直さず、書き直しの印も付けない)。違えば今の画像の比で上書きして dirty にする。
    const prevRaw = rawRatios.current.get(id);
    if (prevRaw === undefined || prevRaw[0] !== w || prevRaw[1] !== h) {
      rawRatios.current.set(id, [w, h]);
      ratiosDirty.current = true;
    }
    const { hw, ar } = r;
    setRatios((prev) => {
      const cur = prev[id];
      if (cur && cur.hw === hw && cur.ar === ar) return prev;
      return { ...prev, [id]: { hw, ar } };
    });
  }, []);

  const open = useCallback(
    (id: string) =>
      startOpen(() => {
        const y = window.scrollY;
        listY.current = y;
        scrollTopOnOpen.current = true;
        window.history.pushState({ mgWork: id, mgListY: y, mgListKey: listKey.current }, "");
        setOpenId(id);
      }),
    [startOpen],
  );

  // 作品が 0 件で、続きも無い時(連携済・投稿なし)だけ空の表示。0 件でも続きがある(空のページ)時は、続きの欄が取りに行く。
  if (works.length === 0 && !tailVisible) {
    return (
      <div className="pt-main-top">
        <EmptyState />
      </div>
    );
  }

  const placed = placeColumns(works.map((w) => ratios[w.id]?.hw));

  return (
    <>
      {/* 一覧は作り直さない(隠すだけ)。外側の div の hidden が display:none にする。 */}
      <div
        ref={readMarkOnMount}
        hidden={openWork !== undefined}
        data-gallery-list=""
        className="pt-main-top"
      >
        {works.length > 0 && (
          <div data-gallery="" className="gallery">
            {works.map((w, idx) => {
              const p = placed.placements[idx];
              return (
                <Tile
                  key={w.id}
                  work={w}
                  column={p?.column ?? 0}
                  topHw={p?.topHw ?? 0}
                  topCount={p?.topCount ?? 0}
                  ar={ratios[w.id]?.ar ?? 1}
                  registerTile={registerTile}
                  onOpen={open}
                  onRatio={onRatio}
                />
              );
            })}
            {/* 高さは見えない空白の要素が持つ(最後の子)。md 未満では隠れる。 */}
            <div
              aria-hidden="true"
              className="gallery-spacer"
              style={spacerVars(placed)}
            />
          </div>
        )}
        {tailVisible && (
          // 続きの欄: 続きがある間(と失敗の間)だけ。高さは 44px のまま(字とボタンが差し替わっても下が動かない)。
          <div
            ref={tailRef}
            tabIndex={-1}
            data-gallery-tail=""
            className="mt-vgap min-h-11 focus-visible:outline-none"
          >
            {tail === "loading" && (
              <div
                role="status"
                className="flex min-h-11 items-center font-ui text-small tracking-jp text-ink-muted"
              >
                読み込んでいます…
              </div>
            )}
            {tail === "failed" && (
              <div role="alert">
                <Notice
                  tone="error"
                  mark="regular"
                  action={
                    <TextButton variant="ink" onClick={retry}>
                      もう一度読み込む
                    </TextButton>
                  }
                >
                  続きの作品を読み込めませんでした。
                </Notice>
              </div>
            )}
          </div>
        )}
      </div>
      {openWork !== undefined && (
        <WorkScreen
          work={openWork}
          closeRef={closeRef}
          onClose={closeWork}
          ratios={slideRatios}
          coverAr={ratios[openWork.id]?.ar}
        />
      )}
    </>
  );
}

/** 動画の印(B 再生時間)。aria-hidden。長さは読み上げに足さない。 */
function VideoMark({
  videoUrl,
  boxRef,
}: {
  videoUrl: string | null;
  boxRef: RefObject<HTMLDivElement | null>;
}) {
  const sec = useVideoDuration(videoUrl, boxRef);
  const text = sec === null ? null : formatDuration(sec);
  const pos = "absolute right-[clamp(8px,.8vw,16px)] top-[clamp(8px,.8vw,16px)]";
  if (text !== null) {
    return (
      <span
        aria-hidden="true"
        data-video-mark="time"
        className={cn(
          pos,
          "pointer-events-none flex h-[clamp(22px,1.46vw,28px)] items-center justify-center rounded-full bg-ink/40 px-[.7em] font-latin text-mark font-normal leading-none tracking-[.06em] text-paper",
        )}
      >
        {text}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      data-video-mark="play"
      className={cn(
        pos,
        "pointer-events-none flex size-[clamp(24px,1.67vw,32px)] items-center justify-center rounded-full bg-ink/40 text-paper",
      )}
    >
      <svg viewBox="0 0 20 20" className="ml-[8%] h-auto w-[42%]">
        <path d="M5 3.5v13l11-6.5z" fill="currentColor" />
      </svg>
    </span>
  );
}

/**
 * グリッドタイル: 元の縦横比のカバー画像のみ(年・札・角丸・外枠なし)。
 * `memo` で包み、渡す物を作品・数の値・安定した関数だけにする。損: 数千件まで足した一覧で、画像が 1 枚読めるたびに全部のタイルを描き直す。
 */
const Tile = memo(function Tile({
  work,
  column,
  topHw,
  topCount,
  ar,
  registerTile,
  onOpen,
  onRatio,
}: {
  work: Work;
  column: number;
  topHw: number;
  topCount: number;
  ar: number;
  registerTile: (id: string, el: HTMLButtonElement | null) => void;
  onOpen: (id: string) => void;
  /** 画像が読めたときの naturalWidth / naturalHeight。 */
  onRatio: (id: string, w: number, h: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const first = work.slides[0];
  const cover = first?.imageUrl;
  const isVideo = first?.kind === "VIDEO";
  return (
    <button
      ref={(el) => registerTile(work.id, el)}
      type="button"
      data-work-id={work.id}
      onClick={() => onOpen(work.id)}
      aria-label={work.year ? `${work.year} の作品を開く` : "作品を開く"}
      className="gallery-tile group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
      style={
        {
          "--c": column,
          "--top-hw": topHw,
          "--top-n": topCount,
          "--ar": ar,
        } as CSSProperties
      }
    >
      <MediaBox
        ref={boxRef}
        className="relative aspect-(--ar) w-full overflow-hidden bg-surface"
      >
        {cover && (
          <Image
            src={cover}
            alt=""
            fill
            unoptimized
            loading="lazy"
            sizes="(min-width: 48rem) 50vw, 100vw"
            draggable={false}
            className="object-cover transition-opacity duration-200 group-hover:opacity-90"
            onLoad={(e) => {
              const img = e.currentTarget;
              onRatio(work.id, img.naturalWidth, img.naturalHeight);
            }}
          />
        )}
        {isVideo && (
          <VideoMark videoUrl={first?.videoUrl ?? null} boxRef={boxRef} />
        )}
      </MediaBox>
    </button>
  );
});

/**
 * 作品の専用の画面: close → 全部の枚(縦 1 列・作品の順)→ 年 → 本文。フッターは CSS で隠れる。
 * 寸法は globals.css の `.work-*` が、枚の比(`--ar`・1 枚目は `--ar1`)から出す。`data-work-first` と `data-work-rest` は開く動きの対象。
 */
function WorkScreen({
  work,
  closeRef,
  onClose,
  ratios,
  coverAr,
}: {
  work: Work;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  /** 読めた枚の縦横比(作品の id・枚の番号・種類で引く)。Grid が持つ。 */
  ratios: RefObject<Map<string, number>>;
  /** 一覧のカバーの縦横比(1 枚目と同じ画像。まだ読めていなければ undefined)。 */
  coverAr: number | undefined;
}) {
  const body = stripTrailingHashtags(work.caption);
  // 描けない枚(画像も再生 URL も無い)は並べる前に除く。番号と種類は除く前の物を鍵に使う。
  // 種類も鍵に入れる。損: IG で枚が消えて番号がずれ、同じ番号が画像から動画に替わると、画像の比が動画の箱に残り、poster を読み直さない。
  const slides = work.slides
    .map((slide, i) => ({ slide, key: `${i}:${slide.kind}`, ratioKey: `${work.id}:${i}:${slide.kind}` }))
    .filter(({ slide }) => slide.imageUrl !== null || (slide.kind === "VIDEO" && slide.videoUrl !== null));
  const firstKey = slides[0]?.ratioKey;
  // 箱の比。初めの値は、前に読めた比 → 1 枚目は一覧のカバーの比 → 1。読めたら入れ直す(箱の中心は動かず、大きさだけが変わる)。
  // カバーの比は `ratios` に書かない。損: 書くと、1 枚目が動画の作品で poster の比の読み取りが飛ぶ。
  const [known, setKnown] = useState<ReadonlyMap<string, number>>(() => {
    const init = new Map(ratios.current);
    if (firstKey !== undefined && coverAr !== undefined && !init.has(firstKey)) init.set(firstKey, coverAr);
    return init;
  });
  const onAr = useCallback(
    (key: string, ar: number) => setKnown((prev) => (prev.get(key) === ar ? prev : new Map(prev).set(key, ar))),
    [],
  );
  const arOf = (key: string) => known.get(key) ?? 1;
  return (
    <div
      data-work-screen=""
      className="work-screen pb-ftr-top"
      style={firstKey === undefined ? undefined : ({ "--ar1": arOf(firstKey) } as CSSProperties)}
    >
      <div data-work-rest="" className="work-close">
        <TextButton variant="workClose" ref={closeRef} onClick={onClose}>
          close
        </TextButton>
      </div>
      <div className="work-column mx-auto w-full md:w-2/3">
        <div className="flex flex-col gap-vgap">
          {slides.map(({ slide, key, ratioKey }, i) => (
            <SlideView
              key={key}
              slide={slide}
              first={i === 0}
              ar={arOf(ratioKey)}
              ratios={ratios}
              ratioKey={ratioKey}
              onAr={onAr}
            />
          ))}
        </div>
        {(work.year || body) && (
          <div
            data-work-rest=""
            className="mt-vgap font-ui text-body leading-[2] tracking-[0.04em] text-ink"
          >
            {work.year && (
              <Caption tone="muted" className="mb-[1em] block">
                {work.year}
              </Caption>
            )}
            {body && <div className="whitespace-pre-wrap">{body}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 専用の画面の 1 枚。動画は <video controls>(autoPlay / muted / loop / crossOrigin は付けない)。
 * 箱の大きさは比(`--ar`)だけから決まる(`.work-slide`)。画像が読めても動画の poster が読めても、箱の中身は箱を押し広げない。
 * 保存の操作を防ぐ(`MediaBox`)。`controlsList` が無いと、Chrome と Edge の動画の「⋮」に「ダウンロード」が出る。
 */
function SlideView({
  slide,
  first,
  ar,
  ratios,
  ratioKey,
  onAr,
}: {
  slide: Work["slides"][number];
  first: boolean;
  /** 箱の縦横比(幅 / 高さ)。 */
  ar: number;
  ratios: RefObject<Map<string, number>>;
  ratioKey: string;
  /** 画像・poster・動画が読めて比が分かった時に、箱の比を入れ直す。 */
  onAr: (key: string, ar: number) => void;
}) {
  // 読めた比を覚え(次に開く時の初めの値)、今の箱にも入れる。寸法が 0 なら不明のまま。
  const learn = useCallback(
    (width: number, height: number) => {
      if (!(width > 0 && height > 0)) return;
      const ar = width / height;
      ratios.current.set(ratioKey, ar);
      onAr(ratioKey, ar);
    },
    [ratios, ratioKey, onAr],
  );
  const isVideo = slide.kind === "VIDEO" && slide.videoUrl !== null;
  // 動画の枚の比は、poster を読んで得る。poster は <video> と同じ URL(読み込み中の物か手元にある物)。
  // 比を覚えた後の開き直しでは読まない(損: 手元に無い時、同じ poster の要求が開くたびに 1 件増える)。
  useEffect(() => {
    if (!isVideo || slide.imageUrl === null || ratios.current.has(ratioKey)) return;
    // `Image` は next/image の名前なので、ブラウザの Image は window から取る。
    const img = new window.Image();
    img.onload = () => learn(img.naturalWidth, img.naturalHeight);
    img.src = slide.imageUrl;
    return () => {
      img.onload = null;
    };
  }, [isVideo, slide.imageUrl, ratios, ratioKey, learn]);
  return (
    <MediaBox
      className="work-slide"
      style={{ "--ar": ar } as CSSProperties}
      {...(first ? { "data-work-first": "" } : { "data-work-rest": "" })}
    >
      {slide.kind === "VIDEO" && slide.videoUrl !== null ? (
        <video
          src={slide.videoUrl}
          poster={slide.imageUrl ?? undefined}
          controls
          controlsList="nodownload"
          playsInline
          preload="none"
          // poster が無い・読めない動画は、再生で寸法が分かった時に比を入れる(損: 縦長の動画が正方形の箱の中に小さく出る)。
          onLoadedMetadata={(e) => {
            if (!ratios.current.has(ratioKey)) learn(e.currentTarget.videoWidth, e.currentTarget.videoHeight);
          }}
          className="block size-full bg-surface object-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        />
      ) : (
        slide.imageUrl !== null && (
          // 寸法が分からないので width/height={0} とクラスで大きさを決める(箱いっぱい)。
          <Image
            src={slide.imageUrl}
            alt=""
            width={0}
            height={0}
            unoptimized
            loading={first ? "eager" : "lazy"}
            sizes="(min-width: 48rem) 66vw, 100vw"
            draggable={false}
            className="block size-full object-contain"
            onLoad={(e) => learn(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
          />
        )
      )}
    </MediaBox>
  );
}
