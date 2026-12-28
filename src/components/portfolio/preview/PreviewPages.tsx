"use client";

// portfolio/preview/PreviewPages.tsx — プレビューの about と contact。訪問者のページの部品に、作家画面で打っている値を重ねる。
// 値が届くまでと、`?preview=1` を直に開いた時は、保存済みの値(訪問者と同じ)を出す。

import type { ComponentProps } from "react";

import { AboutView } from "@/components/portfolio/AboutView";
import { ClosedView, ContactView } from "@/components/portfolio/ContactView";
import { orderBiographyDraft } from "@/lib/about/about";

import { usePreviewState } from "./preview-context";

export function PreviewAbout(saved: ComponentProps<typeof AboutView>) {
  const about = usePreviewState()?.about;
  if (about === undefined) return <AboutView {...saved} />;
  return (
    <AboutView
      avatarUrl={saved.avatarUrl}
      identity={{
        displayName: about.displayName,
        displayNameEn: about.displayNameEn.trim() || null,
      }}
      statement={about.statement}
      biography={orderBiographyDraft(about.biography)}
      links={about.links}
    />
  );
}

export function PreviewContact({
  open,
  ...form
}: { open: boolean } & ComponentProps<typeof ContactView>) {
  const state = usePreviewState();
  return (state?.contactOpen ?? open) ? <ContactView {...form} /> : <ClosedView />;
}
