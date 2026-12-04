// プライバシー `/privacy`(spec §19.3 / §10)。Server Component。
// 意匠未定義 → AnonNav + Heading + プレースホルダ本文の最小 anon シェル。
// 正式文言は App Review 時に入れる(spec §17)。

import { LegalShell } from "@/components/anon/LegalShell";

export default function PrivacyPage() {
  return (
    <LegalShell eyebrow="PRIVACY" title="プライバシーポリシー">
      正式なプライバシーポリシーは公開準備中です。確定後にこのページへ掲載します。
    </LegalShell>
  );
}
