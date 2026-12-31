// 案内ページの訪問の計測(spec §19.3)。Server Component。案内ページの page.tsx だけに置く。
// 器(AnonShell など)には置かない。/deletion-status やエラーの画面まで数えてしまうため。

import type { Metadata } from "next";

import { SERVICE } from "@/components/hf";
import { analyticsEnabled } from "@/lib/analytics/site-analytics";

import { SiteAnalyticsTag } from "./SiteAnalyticsTag";

/** 画面に出る題。root layout の template(`%s | MossGrid`)と同じ形にする。 */
function fullTitle(title: Metadata["title"]): string {
  if (typeof title === "string") return `${title} | ${SERVICE}`;
  return title && "absolute" in title && title.absolute ? title.absolute : SERVICE;
}

/** `title` は、置くページの `metadata.title`。 */
export function SiteAnalytics({ title }: { title: Metadata["title"] }) {
  return analyticsEnabled(process.env.VERCEL_ENV) ? <SiteAnalyticsTag title={fullTitle(title)} /> : null;
}
