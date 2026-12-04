// portfolio/OwnerDeliveryNotice.tsx — 連絡先のアドレスにメールが届かなくなったときの帯(本人だけ)。
//
// `/[slug]/layout.tsx` が `owner && ownerSettings?.contactDeliveryBlocked` のときだけ描く(訪問者には出さない)。
// 置き場所はヘッダーのすぐ下(gallery・about・contact のどれを開いても出る)。
// 色と字は既存のトークンだけ(失敗ではない注意喚起 = warning。spec §20.1a)。Server Component(状態を持たない)。
// 文言は `@/lib/portfolio/delivery-block-copy` の定数 1 か所(替えるときはそこだけを直す)。

import { Notice } from "@/components/hf";
import { PhraseText } from "@/components/portfolio/PhraseText";
import { DELIVERY_BLOCKED_NOTICE_PHRASES } from "@/lib/portfolio/delivery-block-copy";

// 幅 640px 未満では、横の余白は px-2(8px)・「!」との間は gap-2(8px)にする(それ以上は元の px-4・gap-3)。
// スマホ 375 で「、」までの句を 1 行に入れるため。px-4・gap-3 では 278px で、最も長い句 295px が入らない。
export function OwnerDeliveryNotice() {
  return (
    <div className="flex-none bg-paper px-side pt-4">
      <Notice
        tone="warning"
        mark="tight"
        compact
        role="status"
        testId="owner-delivery-notice"
        textTestId="owner-delivery-notice-text"
      >
        <PhraseText phrases={DELIVERY_BLOCKED_NOTICE_PHRASES} />
      </Notice>
    </div>
  );
}
