// anon/DeletionStatusView.tsx — `/deletion-status` の表示(B9、spec §10 / §19.3 / §19.6)。
//
// Phase 2: Claude Design 意匠の統合(design/handoff/project/hf-holes.jsx `DeletionQuiet` 逐語)。
//   方向B(静かな終端意匠)採用(方向A `DeletionSlim` は実装しない)。
//   3 状態(deleted / pending / unknown。台帳の superseded は deleted の画面に写す)同一レイアウト・文言のみ差し替え・LP リダイレクトなし。
//   再登録リンクは deleted のみ /signup への実 next/link(pending/unknown はリンクなし)。
//
// state/handler は hover を持つ QuietLink のみ(client 小コンポーネントに切り出し)。本体は
// Server Component。方向B に上の帯は無い(AnonShell を使わない)。
//
// status → markKind 対応:pending→processing / unknown→notfound(設計 StatusMark の kind 名)。

import Link from "next/link";

import { Caption, SERVICE, Wordmark } from "@/components/hf";
import type { DeletionStatus } from "@/lib/portfolio/load-deletion-status";

import { QuietLink } from "./QuietLink";

/**
 * 本文の 1 行。文字列はそのまま、配列は文節ごとに inline-block で包み、語の途中で折らない
 * (案 E)。" " は文節の間の空白として素の文字で置く。
 */
type BodyLine = string | readonly string[];

/** StatusMark の kind(設計 DeletionQuiet の記号種別)。 */
type MarkKind = "deleted" | "processing" | "notfound";

/** status → markKind(設計の processing/notfound に揃える)。 */
const MARK_KIND: Record<DeletionStatus, MarkKind> = {
  deleted: "deleted",
  pending: "processing",
  unknown: "notfound",
};

/**
 * status → 表示文言(hf-holes.jsx DS_COPY 逐語・§19.6 の 3 状態)。
 * キーは Phase 1 の `deleted/pending/unknown` を維持(設計の processing/notfound 名は markKind 側)。
 * link は deleted のみ(/signup への再登録導線)。
 */
const COPY: Record<
  DeletionStatus,
  {
    cap: string;
    head: string;
    body: readonly BodyLine[];
    /** 本文の字間。deleted は文節で折るため tracking-jp を外す(案 E)。 */
    bodyTracking: string;
    link: string | null;
  }
> = {
  deleted: {
    cap: "ACCOUNT · DELETED",
    head: "アカウントは削除されました",
    body: [
      [
        "この",
        " ",
        "Instagram",
        " ",
        "アカウントに",
        "紐づく",
        " ",
        `${SERVICE} の`,
        "データと",
        "公開ポートフォリオは、",
        "すべて",
        "削除されました。",
      ],
      "これまでのご利用、ありがとうございました。",
    ],
    bodyTracking: "",
    link: `もう一度 ${SERVICE} をはじめる`,
  },
  pending: {
    cap: "ACCOUNT · IN PROGRESS",
    head: "削除を処理中です",
    body: ["アカウントの削除手続きを進めています。", "完了まで、しばらくお待ちください。"],
    bodyTracking: "tracking-jp",
    link: null,
  },
  unknown: {
    cap: "REQUEST · NOT FOUND",
    head: "削除リクエストが見つかりません",
    body: [
      "このリンクには、有効な削除リクエストが見つかりませんでした。",
      "お手数ですが、リンクをご確認ください。",
      "削除リクエストの状況は、受け付けから 30 日間だけ表示します。",
    ],
    bodyTracking: "tracking-jp",
    link: null,
  },
};

export function DeletionStatusView({ status }: { status: DeletionStatus }) {
  const copy = COPY[status];
  const mark = MARK_KIND[status];
  return (
    <div className="flex flex-1 flex-col bg-paper">
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center md:px-12">
        <StatusMark kind={mark} />
        <div className="h-10" />
        <Caption tone="muted">{copy.cap}</Caption>
        <div className="h-7" />
        <h1 className="max-w-[620px] font-ui text-name font-light leading-[1.5] tracking-[0.08em] text-ink">
          {copy.head}
        </h1>
        <div className="h-6" />
        <div
          className={`max-w-[440px] font-ui text-body leading-[2.1] text-ink ${copy.bodyTracking}`}
        >
          {copy.body.map((line, i) => (
            <div key={i}>
              {typeof line === "string"
                ? line
                : line.map((chunk, j) =>
                    chunk === " " ? (
                      " "
                    ) : (
                      <span key={j} className="[display:inline-block] whitespace-nowrap">
                        {chunk}
                      </span>
                    ),
                  )}
            </div>
          ))}
        </div>
        {copy.link && (
          <>
            <div className="h-10" />
            <QuietLink href="/signup" label={copy.link} />
          </>
        )}
      </div>
      <AnonFooterSlim />
    </div>
  );
}

// ── 静かなステータス記号(hf-holes.jsx StatusMark 逐語・1px ストロークの抽象マーク) ──
function StatusMark({ kind, size = 60 }: { kind: MarkKind; size?: number }) {
  const ink = "var(--color-line-strong)";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      strokeLinecap="round"
    >
      {kind === "notfound" ? (
        <circle
          cx="32"
          cy="32"
          r="22"
          stroke={ink}
          strokeWidth="1.25"
          strokeDasharray="1.5 6"
        />
      ) : (
        <circle cx="32" cy="32" r="22" stroke={ink} strokeWidth="1.25" />
      )}
      {kind === "deleted" && (
        <line
          x1="20"
          y1="32"
          x2="44"
          y2="32"
          stroke="var(--color-ink)"
          strokeWidth="1.25"
        />
      )}
      {kind === "processing" && (
        <path
          d="M32 10 A22 22 0 0 1 54 32"
          stroke="var(--color-ink)"
          strokeWidth="1.4"
        />
      )}
      {kind === "processing" && (
        <circle cx="32" cy="10" r="1.6" fill="var(--color-ink)" />
      )}
      {kind === "notfound" && (
        <circle cx="32" cy="32" r="1.8" fill="var(--color-ink)" />
      )}
    </svg>
  );
}

// ── slim フッター(© なし・利用規約/プライバシーは実 Link) ──
function AnonFooterSlim() {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-4 bg-paper px-side pb-8">
      <Wordmark size="lead" />
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {(
          [
            ["利用規約", "/terms"],
            ["プライバシーポリシー", "/privacy"],
          ] as const
        ).map(([t, href]) => (
          <Link
            key={href}
            href={href}
            className="relative inline-flex items-center py-1.5 font-latin text-small font-normal tracking-latin text-ink-muted no-underline before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            {t}
          </Link>
        ))}
      </div>
    </div>
  );
}
