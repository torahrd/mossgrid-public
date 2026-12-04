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
//   開閉や後ろの作品への切り替えでタイルが作り直されて、押したボタンのフォーカスが body へ落ちる。
// - タイル = slides[0].imageUrl(静止画。動画の枚も thumbnail_url)(next/image unoptimized)。年・OPEN の札・角丸・外枠は無い。
//   名前は「<年> の作品を開く」。損: 年を外すとボタンの名前が空になり、どの作品か区別できない。
// - 動画の印(B 再生時間): カバーが動画のタイルの右上に `m:ss`。取れない間・失敗・著作権音源(videoUrl なし)は ▶。
// - インライン展開: k 番目を開くと、0..k は上の段(--row: 1)、k+1.. は下の段(--row: 3)。パネルは DOM ではタイル k の
//   直後の兄弟(key は作品 id)で、幅を変えても作り直されない。カルーセルで全枚閲覧
//   (表示中の枚が動画なら <video controls> で再生)。キャプションは stripTrailingHashtags の本文のみ。
// - γ(失効/障害): revoked と upstream_error は同一文言「現在作品を更新中です」(S-3)。
//   ただし本人で reauth_required の時だけ、γ の代わりに知らせ(ReauthPanel)とボタンを出す。
// - 0 件(連携済・投稿なし): 控えめメッセージ(S-4。γ とは区別)。
//
// 画像と動画のバイナリは IG CDN へ直リンク取得(unoptimized、§11)。token はここに渡らない(SEC-2)。

import Image from "next/image";
import { useId, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";

import { IgButton } from "@/components/anon/IgButton";
import { Caption, Notice } from "@/components/hf";
import { PhraseText } from "@/components/portfolio/PhraseText";
import { useVideoDuration } from "@/components/portfolio/use-video-duration";
import { REAUTH_NOTICE_PHRASES } from "@/lib/portfolio/account-notice-copy";
import { formatDuration, normalizeHw, placeColumns } from "@/lib/portfolio/gallery-layout";
import type { ColumnLayout } from "@/lib/portfolio/gallery-layout";
import {
  stripTrailingHashtags,
  wrapIndex,
  type Work,
} from "@/lib/portfolio/instagram-media";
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
      className="flex-1 px-side pt-main-top focus-visible:outline-none"
    >
      {state.kind === "updating" ? (
        <UpdatingPanel />
      ) : state.kind === "reauth" ? (
        <ReauthPanel />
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
function spacerVars(layout: ColumnLayout, row: 1 | 3): CSSProperties {
  const c0 = layout.columns[0];
  const c1 = layout.columns[1];
  const s = (c: { sumHw: number; count: number } | undefined) => c?.sumHw ?? 0;
  const n = (c: { sumHw: number; count: number } | undefined) =>
    c && c.count > 0 ? c.count : 1;
  return {
    "--row": row,
    "--s0": s(c0),
    "--n0": n(c0),
    "--s1": s(c1),
    "--n1": n(c1),
  } as CSSProperties;
}

/** 連携済グリッド(0 件含む)。 */
function Grid({ works }: { works: Work[] }) {
  const [exp, setExp] = useState<number | null>(null);
  // 展開中の作品の表示位置。Grid が持つ(タイルにフォーカスがある状態からも矢印キーで送れる)。
  // 別の作品を開く・切り替えるときは 0 に戻す(常に先頭の画像から。§19.3 / §20.2)。
  const [ci, setCi] = useState(0);
  const [ratios, setRatios] = useState<Record<string, Ratio>>({});
  // 展開パネルの id(展開中のタイルが aria-controls で指す)。
  // 展開は**インライン固定・非モーダル**のまま(spec §20.2)。トラップは掛けない。
  const panelId = useId();
  // 閉じたときのフォーカス復帰先。タイルは作り直されないので DOM 要素はそのまま残る。
  const tileRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (works.length === 0) return <EmptyState />;

  const hws = works.map((w) => ratios[w.id]?.hw);
  // 上の段 = 0..k(閉じているときは全部)、下の段 = k+1..(両列 0 から置き直す)。
  const splitAt = exp === null ? works.length : exp + 1;
  const top = placeColumns(hws.slice(0, splitAt));
  const bottom = exp === null ? null : placeColumns(hws.slice(splitAt));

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

  const children: ReactNode[] = [];
  works.forEach((w, idx) => {
    const inTop = idx < splitAt;
    const p = inTop ? top.placements[idx] : bottom?.placements[idx - splitAt];
    children.push(
      <Tile
        key={w.id}
        work={w}
        expanded={exp === idx}
        panelId={panelId}
        buttonRef={(el) => {
          tileRefs.current[idx] = el;
        }}
        onClick={() => {
          setCi(0);
          setExp(exp === idx ? null : idx);
        }}
        onStep={exp === idx ? (d) => setCi((c) => c + d) : undefined}
        onRatio={(nw, nh) => onRatio(w.id, nw, nh)}
        style={
          {
            "--row": inTop ? 1 : 3,
            "--c": p?.column ?? 0,
            "--top-hw": p?.topHw ?? 0,
            "--top-n": p?.topCount ?? 0,
            "--ar": ratios[w.id]?.ar ?? 1,
          } as CSSProperties
        }
      />,
    );
    // パネルは DOM ではタイル k の直後の兄弟。key は作品 id(幅に依らない)。
    if (exp === idx) {
      children.push(
        <ExpandPanel
          // key は開いたときの animation のため(別投稿を開くたび作り直し)。表示位置 ci は
          // Grid が持ち、開く・切り替えるとき 0 に戻す(常に先頭画像から。§19.3 / §20.2)。
          // 親・DOM 上の位置・key は幅に左右されないので、幅を変えても作り直されない。
          key={`panel:${w.id}`}
          id={panelId}
          work={w}
          ci={ci}
          onStep={(d) => setCi((c) => c + d)}
          onClose={() => {
            // 閉じたあとの復帰先は開いていたタイル(フォーカスが body へ落ちないように)。
            const tile = tileRefs.current[idx];
            setExp(null);
            // preventScroll: 復帰でスクロール位置を飛ばさない。
            if (tile && tile.isConnected) tile.focus({ preventScroll: true });
          }}
        />,
      );
    }
  });
  // 段の高さは見えない空白の要素が持つ(最後の子)。md 未満では隠れる。
  children.push(
    <div
      key="spacer:1"
      aria-hidden="true"
      className="gallery-spacer"
      style={spacerVars(top, 1)}
    />,
  );
  if (bottom !== null) {
    children.push(
      <div
        key="spacer:3"
        aria-hidden="true"
        className="gallery-spacer"
        style={spacerVars(bottom, 3)}
      />,
    );
  }

  return (
    <div data-gallery="" className="gallery">
      {children}
    </div>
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
  expanded,
  panelId,
  buttonRef,
  onClick,
  onStep,
  onRatio,
  style,
}: {
  work: Work;
  expanded: boolean;
  /** 展開パネルの id。展開中だけ aria-controls で結ぶ。 */
  panelId: string;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onClick: () => void;
  /** 展開中のタイルだけ渡る。ArrowLeft / ArrowRight で枚を送る(-1 / +1)。 */
  onStep?: (delta: -1 | 1) => void;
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
      onKeyDown={
        expanded && onStep !== undefined && work.slides.length > 1
          ? (e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                onStep(-1);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                onStep(1);
              }
            }
          : undefined
      }
      aria-expanded={expanded}
      aria-controls={expanded ? panelId : undefined}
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

const CTRL_BTN =
  "relative border-b border-transparent py-2 font-latin text-body font-normal tracking-latin text-ink before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-[''] hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink";

/** インライン展開パネル: 左 = 大画像/動画、右 = 年・本文・枚数・操作(mock の `.panel`)。 */
function ExpandPanel({
  id,
  work,
  ci,
  onStep,
  onClose,
}: {
  /** タイルの aria-controls が指す id(Grid の useId 由来)。 */
  id: string;
  work: Work;
  /** 表示位置(Grid が持つ。無制限に増減し、表示は wrapIndex で折り返す)。 */
  ci: number;
  onStep: (delta: -1 | 1) => void;
  onClose: () => void;
}) {
  const total = work.slides.length;
  // ‹ › と矢印キーは ci を無制限に増減させるので、表示位置は純関数で折り返す。
  const safeIndex = wrapIndex(ci, total);
  const current = work.slides[safeIndex];
  const body = stripTrailingHashtags(work.caption);

  return (
    <div
      id={id}
      // 矢印キーでの送り。‹ › は native button なので Tab + Enter/Space は既に通っており、
      // ここはバブリングで拾って ArrowLeft / ArrowRight を足すだけ。
      // ハンドラはパネルのルートに置く —— パネル内のフォーカス(操作のボタン)から効く。
      // タイルにフォーカスがある状態(Enter で開いた直後)からの送りは、展開中のタイル側の
      // onKeyDown が同じ onStep を呼ぶ(spec §20.2)。新しいタブストップは作らない。
      // 例外: 動画の `<video controls>` はブラウザ標準の操作部としてフォーカスを
      // 受ける(タブストップが増える。spec §20.2 の例外)。そこでの ←/→ は動画の早送り・
      // 巻き戻しに渡し、枚を送らない。
      onKeyDown={(e) => {
        if (e.target instanceof HTMLMediaElement) return;

        if (total <= 1) return;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          onStep(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          onStep(1);
        }
      }}
      className="gallery-panel grid grid-cols-1 items-start gap-gap animate-[hfExpand_.22s_var(--ease-paper)] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
    >
      {/* carousel */}
      <div className="relative bg-paper">
        {current?.kind === "VIDEO" && current.videoUrl !== null ? (
          // key: 枚が替わると要素ごと作り直され、古い動画は文書から外れて止まる。
          // autoPlay / muted / loop / crossOrigin は付けない。
          <video
            key={safeIndex}
            src={current.videoUrl}
            poster={current.imageUrl ?? undefined}
            controls
            playsInline
            preload="none"
            className="block max-h-[82vh] w-full bg-surface object-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          />
        ) : (
          current?.imageUrl != null && (
            // パネル内の画像は寸法が分からないので width/height={0} とクラスで大きさを決める。
            <Image
              src={current.imageUrl}
              alt=""
              width={0}
              height={0}
              unoptimized
              loading="eager"
              sizes="(min-width: 48rem) 66vw, 100vw"
              className="mx-auto h-auto max-h-[82vh] w-auto max-w-full"
            />
          )
        )}
      </div>

      {/* 年・本文(末尾タグ除去)・枚数・操作 */}
      <div className="font-ui text-body leading-[2] tracking-[0.04em] text-ink">
        {work.year && (
          <Caption tone="muted" className="mb-[1em] block">
            {work.year}
          </Caption>
        )}
        {body && <div className="whitespace-pre-wrap">{body}</div>}
        {total > 1 && (
          <div
            role="status"
            className="mt-[1em] font-latin text-body tracking-latin text-ink-muted"
          >
            {`${safeIndex + 1} / ${total}`}
          </div>
        )}
        <div className="mt-[2em] flex flex-wrap gap-7">
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={() => onStep(-1)}
                className={CTRL_BTN}
              >
                <span aria-hidden="true">‹ </span>prev
              </button>
              <button
                type="button"
                onClick={() => onStep(1)}
                className={CTRL_BTN}
              >
                next<span aria-hidden="true"> ›</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className={CTRL_BTN}
          >
            close
          </button>
        </div>
      </div>
    </div>
  );
}
