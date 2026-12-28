"use client";

// portfolio/preview/PreviewShell.tsx — 作家画面の左のプレビュー(`?preview=1`)の外枠と、親との橋。
//
// 訪問者のページと同じヘッダー・中身・フッターに、次の 4 つだけを足す。
// 1. 下線が今どこにあるかを、並びの DOM が変わるたびに親へ知らせる(`at`)。
// 2. 親の今の値(`state`)を受けて、名前・about・contact・知らせに重ねる(PreviewPages と下の Header / Footer)。
// 3. 3 ページのほかのリンクを新しいタブで開く。打ちかけの LINKS のうち、決まった形で始まらない物は開かない。
// 4. 「ログインし直す」を、枠の中で始めず親に頼む。
// だれが開いても同じ物で、本人の情報は足さない。枠でなく直に開いた時(`window.parent === window`)は、訪問者の画面と同じに動く。

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import type { IgButtonControl } from "@/components/anon/IgButton";
import { OwnerNotices } from "@/components/portfolio/OwnerNotices";
import { PortfolioFooter } from "@/components/portfolio/PortfolioFooter";
import { NAV_ID, PortfolioHeader } from "@/components/portfolio/PortfolioHeader";
import { parseToFrame, type PreviewState, type ToParent } from "@/lib/portfolio/preview-message";

import { PreviewLoginContext, PreviewStateContext } from "./preview-context";

const isFramed = () => window.parent !== window;
/** 枠の中かは、開いている間に変わらない。 */
const never = () => () => {};

const tellParent = (message: ToParent) =>
  window.parent.postMessage(message, window.location.origin);

const focusNav = () =>
  document
    .querySelector<HTMLElement>(`#${NAV_ID} [aria-current=page]`)
    ?.focus({ preventScroll: true });

interface PreviewShellProps {
  slug: string;
  displayName: string;
  displayNameEn: string | null;
  children: ReactNode;
}

export function PreviewShell({ slug, displayName, displayNameEn, children }: PreviewShellProps) {
  const [state, setState] = useState<PreviewState | null>(null);
  const framed = useSyncExternalStore(never, isFramed, () => false);

  // 規則 1: 並びの下線を親へ映す。
  useEffect(() => {
    if (!isFramed()) return;
    const nav = document.getElementById(NAV_ID);
    if (nav === null) return;
    const pageAt = (selector: string) =>
      nav.querySelector(selector)?.closest("[data-page-link]")?.getAttribute("data-page-link") ??
      null;
    // 読み直し・離れる途中は、枠のリンクを押しても動かない(親は枠を作り直す)。
    let closing = false;
    const tell = () => {
      const page = pageAt("[aria-current=page]");
      window.parent.postMessage(
        { mg: "at", page, under: pageAt("[data-pending]") ?? page, live: !closing },
        window.location.origin,
      );
    };
    const seen = new MutationObserver(tell);
    seen.observe(nav, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-current"],
    });
    const gone = () => {
      closing = true;
      tell();
    };
    const shown = () => {
      closing = false;
      tell();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const message = parseToFrame(event.data);
      if (message?.mg === "state") setState(message.state);
      if (message?.mg === "hello") shown();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", gone);
    window.addEventListener("beforeunload", gone);
    window.addEventListener("pageshow", shown);
    tell();
    return () => {
      seen.disconnect();
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", gone);
      window.removeEventListener("beforeunload", gone);
      window.removeEventListener("pageshow", shown);
    };
  }, []);

  useEffect(() => {
    if (!isFramed()) return;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.closest(`#${NAV_ID}, header`)) return;
      link.target = "_blank";
      link.rel = "noopener";
      // 打ちかけの LINKS(`javascript:`・`example.com` など)は開かない。
      if (!/^(\/|https?:\/\/)/.test(link.getAttribute("href") ?? "")) event.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  const login: IgButtonControl = {
    pending: state?.login === "pending",
    failed: state?.login === "failed",
    onClick: () => tellParent({ mg: "login" }),
  };
  const name = state?.about.displayName ?? displayName;
  const nameEn = state === null ? displayNameEn : state.about.displayNameEn.trim() || null;

  return (
    <PreviewStateContext value={state}>
      <PreviewLoginContext value={framed ? login : null}>
        <div className="flex min-h-0 flex-1 flex-col bg-paper">
          <OwnerNotices
            notices={state?.notices ?? []}
            place="preview"
            login={login}
            onDismiss={(kind) => tellParent({ mg: "dismiss", kind })}
            focusNav={focusNav}
          />
          <PortfolioHeader slug={slug} displayName={name} displayNameEn={nameEn} preview />
          <div className="flex flex-1 flex-col">{children}</div>
          <PortfolioFooter name={nameEn || name} />
        </div>
      </PreviewLoginContext>
    </PreviewStateContext>
  );
}
