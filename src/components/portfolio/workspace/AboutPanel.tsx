"use client";

// portfolio/workspace/AboutPanel.tsx — 作家画面の右の枠の about(名前 2 つ・STATEMENT・経歴・LINKS)。
// 値は `use-about-draft.ts` が持ち、「保存」のボタンは枠の上のタブの行に出る(OwnerWorkspace)。

import type { ReactNode } from "react";

import { Field, SessionExpiredMessage } from "@/components/hf";
import { ABOUT_LIMITS } from "@/lib/about/about";
import type { AboutDraft } from "@/lib/portfolio/preview-message";
import { NAME_FIELD_LABEL } from "@/lib/setup/slug-copy";
import { cn } from "@/lib/utils";

import type { SaveProblem } from "./use-about-draft";

const replaceAt = <T,>(rows: T[], i: number, patch: Partial<T>): T[] =>
  rows.map((row, at) => (at === i ? { ...row, ...patch } : row));
const removeAt = <T,>(rows: T[], i: number): T[] => rows.filter((_, at) => at !== i);

export function AboutPanel({
  draft,
  onChange,
  problem,
}: {
  draft: AboutDraft;
  onChange: (next: AboutDraft) => void;
  problem: SaveProblem | null;
}) {
  const errors = problem?.kind === "message" ? problem.fieldErrors : {};
  const set = (patch: Partial<AboutDraft>) => onChange({ ...draft, ...patch });
  const { biography, links } = draft;

  return (
    <div className="flex flex-col gap-5.5">
      {problem !== null && (
        <ErrorBox>{problem.kind === "sessionExpired" ? <SessionExpiredMessage /> : problem.text}</ErrorBox>
      )}
      <Field
        boxed
        label={NAME_FIELD_LABEL}
        value={draft.displayName}
        onChange={(displayName) => set({ displayName })}
        error={errors.displayName}
      />
      <Field
        boxed
        label="名前(英字)"
        value={draft.displayNameEn}
        onChange={(displayNameEn) => set({ displayNameEn })}
      />
      <Field
        boxed
        area
        label="STATEMENT"
        placeholder="ステートメントを入力(段落の区切りは空行)"
        value={draft.statement}
        onChange={(statement) => set({ statement })}
      />

      <Rows
        title="経歴 — SELECTED"
        addLabel="経歴を追加"
        limit={ABOUT_LIMITS.biography}
        error={errors.biography}
        onAdd={() => set({ biography: [...biography, { year: "", content: "" }] })}
        onRemove={(i) => set({ biography: removeAt(biography, i) })}
        rows={biography.map((row, i) => (
          <>
            <div className="w-16 flex-none">
              <Field
                boxed
                mono
                ariaLabel="年"
                placeholder="2024"
                value={row.year}
                onChange={(year) => set({ biography: replaceAt(biography, i, { year }) })}
                error={errors[`biography.${i}.year`]}
              />
            </div>
            <div className="min-w-0 flex-1">
              <Field
                boxed
                ariaLabel="内容"
                placeholder="内容"
                value={row.content}
                onChange={(content) => set({ biography: replaceAt(biography, i, { content }) })}
                error={errors[`biography.${i}.content`]}
              />
            </div>
          </>
        ))}
      />

      <Rows
        title="LINKS"
        addLabel="リンクを追加"
        limit={ABOUT_LIMITS.links}
        error={errors.links}
        onAdd={() => set({ links: [...links, { label: "", url: "" }] })}
        onRemove={(i) => set({ links: removeAt(links, i) })}
        rows={links.map((row, i) => (
          <>
            <div className="w-[38%] flex-none">
              <Field
                boxed
                ariaLabel="ラベル"
                placeholder="ラベル(例: Instagram)"
                value={row.label}
                onChange={(label) => set({ links: replaceAt(links, i, { label }) })}
                error={errors[`links.${i}.label`]}
              />
            </div>
            <div className="min-w-0 flex-1">
              <Field
                boxed
                mono
                ariaLabel="URL"
                placeholder="https://example.com"
                value={row.url}
                onChange={(url) => set({ links: replaceAt(links, i, { url }) })}
                error={errors[`links.${i}.url`]}
              />
            </div>
          </>
        ))}
      />
    </div>
  );
}

/** 保存できなかった時の文の枠。 */
function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="border border-error bg-error-quiet px-4 py-3 font-ui text-body leading-[1.7] tracking-jp text-error-deep"
    >
      {children}
    </div>
  );
}

/** 足したり消したりできる行の組。追加のボタンの右に「n/上限」を出し、上限でボタンを無効にする。 */
function Rows({
  title,
  rows,
  addLabel,
  limit,
  error,
  onAdd,
  onRemove,
}: {
  title: string;
  rows: ReactNode[];
  addLabel: string;
  limit: number;
  error?: string;
  onAdd: () => void;
  onRemove: (i: number) => void;
}) {
  const count = rows.length;
  return (
    <section>
      <h2 className="mb-[5px] font-latin text-[13px] font-normal tracking-latin text-ink">{title}</h2>
      <div className="flex flex-col gap-1.5">
        {rows.map((row, i) => (
          <div key={i} className="flex items-start gap-1.5">
            {row}
            <button
              type="button"
              aria-label="この行を削除"
              onClick={() => onRemove(i)}
              className="-mr-2.5 grid h-12 w-11 flex-none place-items-center text-name leading-none text-ink-muted hover:text-error-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onAdd}
          disabled={count >= limit}
          className="inline-flex min-h-11 items-center font-latin text-body font-normal tracking-latin text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:text-ink-faint"
        >
          <span className="border-b border-current py-1.5">+ {addLabel}</span>
        </button>
        <span
          className={cn(
            "font-latin text-body font-normal tracking-latin tabular-nums",
            count > limit ? "text-error-deep" : "text-ink-muted",
          )}
        >
          {count}/{limit}
        </span>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
    </section>
  );
}
