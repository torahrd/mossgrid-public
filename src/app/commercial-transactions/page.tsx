// 特定商取引法に基づく表記 `/commercial-transactions`(spec §19.3 / §10)。Server Component。
// 部品は anon/legal/LegalParts.tsx、運営者の名前・窓口は anon/legal/operator.ts の `OPERATOR` だけから出す。

import type { Metadata } from "next";

import { LegalShell } from "@/components/anon/LegalShell";
import {
  LegalRows,
  OperatorContactLink,
} from "@/components/anon/legal/LegalParts";
import { OPERATOR } from "@/components/anon/legal/operator";
import { SiteAnalytics } from "@/components/anon/SiteAnalytics";

/** 見出しと題で同じ字を使う。 */
const TITLE = "特定商取引法に基づく表記";

export const metadata: Metadata = { title: TITLE };

/** 内容を準備している行の文。 */
const BEFORE_OPEN = "準備中です。";

export default function CommercialTransactionsPage() {
  return (
    <LegalShell title={TITLE}>
      <LegalRows
        rows={[
          { label: "事業者の氏名", value: OPERATOR.name },
          {
            label: "住所と電話番号",
            value: (
              <>
                掲載していません。
                <br />
                下の問い合わせ先へお求めいただければ、遅滞なくメールでお知らせします。
              </>
            ),
          },
          { label: "問い合わせ先", value: <OperatorContactLink /> },
          {
            label: "料金",
            value: (
              <>
                月 800 円(税込)。
                <br />
                はじめの 2 週間は無料です。
              </>
            ),
          },
          {
            label: "料金のほかにかかる費用",
            value: "インターネットの接続と通信の料金は、利用者の負担です。",
          },
          { label: "利用できる時期", value: "登録が済むと、すぐに利用できます。" },
          {
            label: "利用の条件",
            value: "Instagram のビジネスアカウントまたはクリエイターアカウントが必要です。",
          },
          { label: "支払いの方法と時期", value: BEFORE_OPEN },
          { label: "契約の期間と更新", value: BEFORE_OPEN },
          { label: "解約と返金", value: BEFORE_OPEN },
        ]}
      />
      <SiteAnalytics title={metadata.title} />
    </LegalShell>
  );
}
