// portfolio/owner/NotArrivingHint.tsx — 確認コードの段の「届かない時」の 1 行。
//
// 確認コードの段に置く(Contact 設定では「コードを再送」の下、初期設定では「確認する」の下)。Contact 設定(ContactModal)と初期設定(SetupForm)の確認コードの段で同じ部品を使い、
// 見た目と文が片方だけ変わらないようにする。文は `@/lib/portfolio/delivery-block-copy` の定数。

import { PhraseText } from "@/components/portfolio/PhraseText";
import { OTP_NOT_ARRIVING_HINT_PHRASES } from "@/lib/portfolio/delivery-block-copy";

export function NotArrivingHint() {
  return (
    <p className="m-0 font-ui text-small leading-[1.7] text-ink-muted">
      <PhraseText phrases={OTP_NOT_ARRIVING_HINT_PHRASES} />
    </p>
  );
}
