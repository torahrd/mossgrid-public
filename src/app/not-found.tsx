// 404(spec §19.3 / §10)。Server Component。
// 「ページが見つかりません」+ LP リンクのみ(ナビなし・シンプル)。

import { BackToTop } from "@/components/anon/BackToTop";
import { Caption, Heading } from "@/components/hf";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col gap-6 bg-paper px-5 pt-[clamp(60px,10vw,200px)]">
      <Caption tone="muted">404</Caption>
      <Heading as="h1" size="h3">
        ページが見つかりません
      </Heading>
      <BackToTop />
    </div>
  );
}
