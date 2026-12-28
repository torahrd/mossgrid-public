"use client";

// portfolio/preview/preview-context.ts — 作家画面の左のプレビュー(枠)の中で、親から受けた物を配る context。
// 訪問者のページと、`?preview=1` を直に開いた時は、どちらも null。
// PreviewShell と別のファイルに置く(作品の欄が読む context の為に、訪問者へ橋の部品まで送らない)。

import { createContext, useContext } from "react";

import type { IgButtonControl } from "@/components/anon/IgButton";
import type { PreviewState } from "@/lib/portfolio/preview-message";

/** 作家画面が送ってきた、打っている値(届くまで null)。 */
export const PreviewStateContext = createContext<PreviewState | null>(null);
/** 枠の中のログインのボタンの始め方(枠の中で始めず、作家画面に頼む)。 */
export const PreviewLoginContext = createContext<IgButtonControl | null>(null);

export const usePreviewState = () => useContext(PreviewStateContext);
export const usePreviewLogin = () => useContext(PreviewLoginContext) ?? undefined;
