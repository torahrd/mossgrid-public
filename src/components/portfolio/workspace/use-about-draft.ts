"use client";

// portfolio/workspace/use-about-draft.ts — about の打っている値と、保存(spec §19.5)。
// 値は作家画面が持つので、gallery・about・contact を移っても残る。左のプレビューへも同じ値を送る。

import { useState, useTransition } from "react";
import { flushSync } from "react-dom";

import { yearFromInput } from "@/lib/about/about";
import type { AboutTexts } from "@/lib/portfolio/load-about";
import type { AboutDraft } from "@/lib/portfolio/preview-message";
import { saveAboutEdit } from "@/lib/server-actions/about";

/** 保存できなかった時に、欄の上に出す物。文を持つか、セッション切れ(文は部品が持つ)。 */
export type SaveProblem =
  | { kind: "message"; text: string; fieldErrors: Record<string, string> }
  | { kind: "sessionExpired" };

export const SAVE_INVALID_MESSAGE = "入力内容を確認してください。";
export const SAVE_FAILED_MESSAGE = "保存できませんでした。時間をおいて、もう一度お試しください。";

function toDraft(saved: AboutTexts): AboutDraft {
  return {
    displayName: saved.identity.displayName,
    displayNameEn: saved.identity.displayNameEn ?? "",
    statement: saved.statement ?? "",
    biography: saved.biography.map((b) => ({
      year: b.year === null ? "" : String(b.year),
      content: b.content,
    })),
    links: saved.links.map((l) => ({ label: l.label, url: l.url })),
  };
}

export function useAboutDraft(slug: string, saved: AboutTexts) {
  /** 最後に保存した値。 */
  const [base, setBase] = useState(() => toDraft(saved));
  const [draft, setDraft] = useState(base);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [saving, startSave] = useTransition();
  // 打った字のまま比べる(年を数にして比べると、全角の数字が空と同じに見える)。
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);

  /** 保存する。保存できたら true。`startSave` の中で呼ぶ。 */
  const save = async (): Promise<boolean> => {
    let result: Awaited<ReturnType<typeof saveAboutEdit>>;
    try {
      result = await saveAboutEdit({
        slug,
        ...draft,
        biography: draft.biography.map((b) => ({ year: yearFromInput(b.year), content: b.content })),
      });
    } catch {
      setProblem({ kind: "message", text: SAVE_FAILED_MESSAGE, fieldErrors: {} });
      return false;
    }
    if (result.ok) {
      // すぐ反映する: 「保存して進む」では、この後すぐ離れるので、変更ありのままだとブラウザの確かめも出る。
      flushSync(() => {
        setBase(draft);
        setProblem(null);
      });
      return true;
    }
    setProblem(
      result.error === "auth_required"
        ? { kind: "sessionExpired" }
        : { kind: "message", text: SAVE_INVALID_MESSAGE, fieldErrors: result.fieldErrors ?? {} },
    );
    return false;
  };

  return { base, draft, setDraft, dirty, saving, startSave, save, problem };
}
