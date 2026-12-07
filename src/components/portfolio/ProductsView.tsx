"use client";

// portfolio/ProductsView.tsx — gallery(URL・内部名は Products)本体。訪問者/本人兼用。
//
// デザインの見本と mock の形。出所は spec §20.2。
//
// - グリッド: 2 列・元の縦横比・「低い方の列」へ積む。カテゴリのプルダウンは無い。
//   縦横比はブラウザで取る(カバー画像の onLoad の naturalWidth/Height)。IG API は画像の寸法を返さず、
//   サーバで画像を読むと IG CDN(固定ホストでない)へのサーバ発信になる(SSRF の不変条件に反する)。
//   比が分かるまでは正方形の箱。分かったとき箱が伸び縮みし、後ろの作品の列が入れ替わりうる(既知・spec §20.2)。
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
//   一覧は作り直さない(タイル・読んだ画像・縦横比・動画の長さがそのまま残る)。戻る(close・ブラウザの戻る・ヘッダーの
//   gallery と作家名のリンク)で一覧の押した位置・押したタイルへ戻る。開いている印は履歴の state(mgWork・mgListY)で、
//   再読み込み・進む・別のページからの戻りでは、印を読んで開き直す(履歴は積み増さない)。作品ごとの URL は持たない。
// - γ(失効/障害): revoked と upstream_error は同一文言「現在作品を更新中です」(S-3)。
//   ただし本人で reauth_required の時だけ、γ の代わりに知らせ(ReauthPanel)とボタンを出す。
// - 0 件(連携済・投稿なし): 控えめメッセージ(S-4。γ とは区別)。
//
// 画像と動画のバイナリは IG CDN へ直リンク取得(unoptimized、§11)。token はここに渡らない(SEC-2)。

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";

import { IgButton } from "@/components/anon/IgButton";
import { Caption, Notice, TextButton } from "@/components/hf";
import { PhraseText } from "@/components/portfolio/PhraseText";
import { useVideoDuration } from "@/components/portfolio/use-video-duration";
import { REAUTH_NOTICE_PHRASES } from "@/lib/portfolio/account-notice-copy";
import { formatDuration, normalizeHw, placeColumns } from "@/lib/portfolio/gallery-layout";
import type { ColumnLayout } from "@/lib/portfolio/gallery-layout";
import { stripTrailingHashtags, type Work } from "@/lib/portfolio/instagram-media";
import { cn } from "@/lib/utils";

export type ProductsState =
  | { kind: "ok"; works: Work[] }
  | { kind: "updating" } // revoked / upstream_error を畳んだ γ(S-3)。
  | { kind: "reauth" }; // 本人で Instagram の許可が使えない時(reauth_required)。γ の代わり。

interface ProductsViewProps {
  state: ProductsState;
}

/** 作品ごとの縦横比。hw = 高さ/幅(列の高さを数える)、ar = 幅/高さ(CSS の aspect-ratio)。 */
interface Ratio {
  hw: number;
  ar: number;
}

/**
 * 作品の欄の入れ物の id。本人が復元の後の知らせの「閉じる」を押すと、押したボタンが消えるので、
 * focus をここへ移す(次の Tab は最初の作品へ進む。`RestoreNoticeDismiss`)。
 */
export const PRODUCTS_VIEW_ID = "products-view";

export function ProductsView({ state }: ProductsViewProps) {
  return (
    <div
      id={PRODUCTS_VIEW_ID}
      tabIndex={-1}
      className="flex-1 px-side focus-visible:outline-none"
    >
      {state.kind === "updating" ? (
        <div className="pt-main-top">
          <UpdatingPanel />
        </div>
      ) : state.kind === "reauth" ? (
        <div className="pt-main-top">
          <ReauthPanel />
        </div>
      ) : (
        <Grid works={state.works} />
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

/** 本人で Instagram の許可が使えない時の、γ の代わりの知らせとボタン(既定の文言のボタン)。 */
function ReauthPanel() {
  return (
    <div data-testid="owner-reauth-notice" className="flex w-full flex-col gap-3">
      <Notice tone="error" mark="regular">
        <PhraseText phrases={REAUTH_NOTICE_PHRASES} />
      </Notice>
      <IgButton />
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

/** 連携済グリッド(0 件含む)と、作品の専用の画面。 */
function Grid({ works }: { works: Work[] }) {
  // 開いている作品の id(null = 一覧)。作品が works から消えた時は描画の時に引き直し、一覧を出す。
  const [openId, setOpenId] = useState<string | null>(null);
  const [ratios, setRatios] = useState<Record<string, Ratio>>({});
  // 閉じたときのフォーカス復帰先(作品の id → タイル)。一覧は作り直されないので DOM 要素はそのまま残る。
  const tileRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // 開く前の一覧の scrollY(戻る時に戻す値。履歴の state にも入れる)。
  const listY = useRef(0);
  // タイルを押して開いた時だけ true(専用の画面はヘッダーから見せる)。開き直しでは 0 にしない。
  const scrollTopOnOpen = useRef(false);
  // 再読み込み・別のページからの戻りで開き直した時 true(一覧が作り直されて高さが変わりうる)。
  const reopened = useRef(false);
  const prevOpenId = useRef<string | null>(null);
  const markRead = useRef(false);
  // 読めた枚の縦横比(キー = `作品の id:枚の番号`・値 = 幅 / 高さ)。専用の画面は閉じると作り直されるので、
  // 開き直しの仮の箱(読めるまでの高さ)をこの比にする。損: 正方形の箱から始めると、進むで戻した位置が、読めた後に上の枚の高さの分だけずれる。
  const slideRatios = useRef<Map<string, number>>(new Map());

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

  // 開き直し(再読み込み・別のページからの戻り): 一覧の入れ物が mount した commit(描画の前)に、履歴の印を 1 回だけ読む。
  // useState の初期値では読まない(サーバの HTML は一覧なので hydrate が食い違う)。useEffect でも読まない
  // (戻りで一覧が 1 フレーム描かれてから替わる)。effect 本体の setState を避けるため、callback ref で読む。履歴には積まない。
  const readMarkOnMount = useCallback(
    (el: HTMLDivElement | null) => {
      if (el === null || markRead.current) return;
      markRead.current = true;
      const mark = readWorkMark();
      if (mark === null || !works.some((w) => w.id === mark.id)) return;
      if (mark.listY !== null) listY.current = mark.listY;
      reopened.current = true;
      setOpenId(mark.id);
    },
    [works],
  );

  // ブラウザの戻る・進む: 履歴の印で開閉する。履歴には積まない。
  useEffect(() => {
    const onPop = () => {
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
  }, [works]);

  // 開いている間、Next が自前の replaceState(router.refresh など)で印を消したら戻す。
  useEffect(() => {
    if (openWorkId === null || readWorkMark() !== null) return;
    const st: unknown = window.history.state;
    const base = typeof st === "object" && st !== null ? st : {};
    window.history.replaceState(
      { ...base, mgWork: openWorkId, mgListY: listY.current },
      "",
    );
  }, [openWorkId, works]);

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
      window.scrollTo({ top: listY.current, behavior: "instant" });
      const tile = tileRefs.current.get(prev);
      if (tile && tile.isConnected) {
        // preventScroll: 復帰でスクロール位置を飛ばさない。
        tile.focus({ preventScroll: true });
        if (reopened.current) {
          const r = tile.getBoundingClientRect();
          if (r.bottom < 0 || r.top > window.innerHeight) {
            tile.scrollIntoView({ block: "center" });
          }
        }
      }
      reopened.current = false;
    }
  }, [openWorkId]);

  if (works.length === 0) {
    return (
      <div className="pt-main-top">
        <EmptyState />
      </div>
    );
  }

  const placed = placeColumns(works.map((w) => ratios[w.id]?.hw));

  const onRatio = (id: string, w: number, h: number) => {
    if (!(w > 0) || !(h > 0)) return; // どちらかが 0 なら不明(正方形のまま)。
    const hw = normalizeHw(h / w);
    const ar = w / h;
    setRatios((prev) => {
      const cur = prev[id];
      if (cur && cur.hw === hw && cur.ar === ar) return prev;
      return { ...prev, [id]: { hw, ar } };
    });
  };

  const open = (id: string) => {
    const y = window.scrollY;
    listY.current = y;
    scrollTopOnOpen.current = true;
    window.history.pushState({ mgWork: id, mgListY: y }, "");
    setOpenId(id);
  };

  return (
    <>
      {/* 一覧は作り直さない(隠すだけ)。外側の div の hidden が display:none にする。 */}
      <div
        ref={readMarkOnMount}
        hidden={openWork !== undefined}
        data-gallery-list=""
        className="pt-main-top"
      >
        <div data-gallery="" className="gallery">
          {works.map((w, idx) => {
            const p = placed.placements[idx];
            return (
              <Tile
                key={w.id}
                work={w}
                buttonRef={(el) => {
                  if (el) tileRefs.current.set(w.id, el);
                  else tileRefs.current.delete(w.id);
                }}
                onClick={() => open(w.id)}
                onRatio={(nw, nh) => onRatio(w.id, nw, nh)}
                style={
                  {
                    "--c": p?.column ?? 0,
                    "--top-hw": p?.topHw ?? 0,
                    "--top-n": p?.topCount ?? 0,
                    "--ar": ratios[w.id]?.ar ?? 1,
                  } as CSSProperties
                }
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
      </div>
      {openWork !== undefined && (
        <WorkScreen work={openWork} closeRef={closeRef} onClose={closeWork} ratios={slideRatios} />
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

/** グリッドタイル: 元の縦横比のカバー画像のみ(年・札・角丸・外枠なし)。 */
function Tile({
  work,
  buttonRef,
  onClick,
  onRatio,
  style,
}: {
  work: Work;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onClick: () => void;
  /** 画像が読めたときの naturalWidth / naturalHeight。 */
  onRatio: (w: number, h: number) => void;
  style: CSSProperties;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const first = work.slides[0];
  const cover = first?.imageUrl;
  const isVideo = first?.kind === "VIDEO";
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={work.year ? `${work.year} の作品を開く` : "作品を開く"}
      className="gallery-tile group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
      style={style}
    >
      <div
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
            className="object-cover transition-opacity duration-200 group-hover:opacity-90"
            onLoad={(e) => {
              const img = e.currentTarget;
              onRatio(img.naturalWidth, img.naturalHeight);
            }}
          />
        )}
        {isVideo && (
          <VideoMark videoUrl={first?.videoUrl ?? null} boxRef={boxRef} />
        )}
      </div>
    </button>
  );
}

/** 作品の専用の画面: close → 全部の枚(縦 1 列・作品の順)→ 年 → 本文。フッターは CSS で隠れる。 */
function WorkScreen({
  work,
  closeRef,
  onClose,
  ratios,
}: {
  work: Work;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  /** 読めた枚の縦横比(作品の id と枚の番号で引く)。Grid が持つ。 */
  ratios: RefObject<Map<string, number>>;
}) {
  const body = stripTrailingHashtags(work.caption);
  return (
    <div data-work-screen="" className="pt-hdr-nav pb-ftr-top">
      <div className="mb-hdr-nav flex">
        <TextButton variant="workClose" ref={closeRef} onClick={onClose}>
          close
        </TextButton>
      </div>
      <div className="mx-auto w-full md:w-2/3">
        <div className="flex flex-col gap-vgap">
          {work.slides.map((slide, i) => (
            // 種類も key と比のキーに入れる。損: IG で枚が消えて番号がずれ、同じ番号が画像から動画に替わると、画像の比が動画の箱に残り、poster を読み直さない。
            <SlideView
              key={`${i}:${slide.kind}`}
              slide={slide}
              first={i === 0}
              ratios={ratios}
              ratioKey={`${work.id}:${i}:${slide.kind}`}
            />
          ))}
        </div>
        {(work.year || body) && (
          <div className="mt-vgap font-ui text-body leading-[2] tracking-[0.04em] text-ink">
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
 * 読めるまでの高さは、前に読めた比(ratios)があればその比、無ければ(画像は)正方形。動画は poster が読めるまで高さ 0 になるので、比があれば `auto <比>` を付ける(読めるまではその比・読めた後は poster の元の比)。
 */
function SlideView({
  slide,
  first,
  ratios,
  ratioKey,
}: {
  slide: Work["slides"][number];
  first: boolean;
  ratios: RefObject<Map<string, number>>;
  ratioKey: string;
}) {
  // 前に読めた比(mount の時の値)。開き直しの時だけ値がある。
  const [knownRatio] = useState(() => ratios.current.get(ratioKey));
  // 2 枚目以降は近づいた時に読む(lazy)。寸法の無い画像は高さ 0 で全部が「画面の近く」と見なされるので、
  // 読めるまでは仮の高さの箱に入れる(spec §20.2 のグリッドと同じ罠)。1 枚目は一覧のカバーと同じ URL(読み込み済み)なので、比が分かっていない時は箱に入れない。
  const [loaded, setLoaded] = useState(first && knownRatio === undefined);
  const isVideo = slide.kind === "VIDEO" && slide.videoUrl !== null;
  // 動画の枚は、poster の比(naturalWidth / naturalHeight)を覚える。箱の比は max-h-[82vh] で頭打ちになった幅の時だけの比で、
  // 幅が変わった後に開き直すと崩れた箱になるので覚えない。poster は <video> と同じ URL(読み込み中の物か手元にある物)。
  // 比を覚えた後の開き直しでは読まない(損: 手元に無い時、同じ poster の要求が開くたびに 1 件増える)。
  useEffect(() => {
    if (!isVideo || slide.imageUrl === null || knownRatio !== undefined) return;
    // `Image` は next/image の名前なので、ブラウザの Image は window から取る。
    const img = new window.Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) ratios.current.set(ratioKey, img.naturalWidth / img.naturalHeight);
    };
    img.src = slide.imageUrl;
    return () => {
      img.onload = null;
    };
  }, [isVideo, slide.imageUrl, knownRatio, ratios, ratioKey]);
  if (slide.kind === "VIDEO" && slide.videoUrl !== null) {
    return (
      <video
        src={slide.videoUrl}
        poster={slide.imageUrl ?? undefined}
        controls
        playsInline
        preload="none"
        className="block max-h-[82vh] w-full bg-surface object-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        style={knownRatio === undefined ? undefined : { aspectRatio: `auto ${knownRatio}` }}
      />
    );
  }
  if (slide.imageUrl === null) return null;
  return (
    <div
      className={
        loaded
          ? "w-full"
          : knownRatio === undefined
            ? "aspect-square max-h-[82vh] w-full"
            : "aspect-(--ar) max-h-[82vh] w-full"
      }
      style={!loaded && knownRatio !== undefined ? ({ "--ar": knownRatio } as CSSProperties) : undefined}
    >
      {/* 寸法が分からないので width/height={0} とクラスで大きさを決める。 */}
      <Image
        src={slide.imageUrl}
        alt=""
        width={0}
        height={0}
        unoptimized
        loading={first ? "eager" : "lazy"}
        sizes="(min-width: 48rem) 66vw, 100vw"
        className="mx-auto h-auto max-h-[82vh] w-auto max-w-full"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            ratios.current.set(ratioKey, img.naturalWidth / img.naturalHeight);
          }
          setLoaded(true);
        }}
      />
    </div>
  );
}
