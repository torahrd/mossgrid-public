// portfolio/OwnerAccountNotice.tsx — 本人に、作品の欄の上に出すお知らせ(deauthorized・restored)。
//
// `/[slug]/page.tsx` が、本人の時だけ描く(訪問者・他の種類では何も描かない)。
// - deauthorized(許可を取り消した作家): 消える日・理由・ログインし直せば消えない事と、今の Instagram のボタン
//   (IgButton)を、枠の中に置く。字は body(幅 390 で 13px)・行間 1.9。下の「現在作品を更新中です」の欄は変えない。
// - restored(バックアップから復元した後、ログインし直した作家): 「消えた変更」の 2 文を黄の線の枠に置き、
//   枠の外の右下に「閉じる」(`RestoreNoticeDismiss`)。閉じるまで出す。字は small・行間 1.9・上下の余白は tight。
// 文言は `@/lib/portfolio/account-notice-copy` の定数 1 か所。
// 後から現れる知らせではなく、開いた時から出ている文なので role は付けない
// (ボタンを持つ枠に role="status" を付けると、ダイアログの背景の inert を免れる。src/lib/a11y/inert-scope.ts)。
// 外側の div の data-gallery-notice は、作品の専用の画面が開いている間だけ隠す印(globals.css の :has())。
// Server Component(状態を持たない。「閉じる」だけが client)。他の種類の知らせを足す時は、ここに種類ごとの描き分けを足す。

import { IgButton } from "@/components/anon/IgButton";
import { Notice } from "@/components/hf";
import { PhraseText } from "@/components/portfolio/PhraseText";
import { RestoreNoticeDismiss } from "@/components/portfolio/RestoreNoticeDismiss";
import {
  DEAUTHORIZED_NOTICE_BUTTON_LABEL,
  deauthorizedNoticePhrases,
  restoredNoticePhrases,
} from "@/lib/portfolio/account-notice-copy";
import type { OwnerAccountNotice as OwnerAccountNoticeData } from "@/lib/portfolio/owner-account-notice";

export function OwnerAccountNotice({ notice }: { notice: OwnerAccountNoticeData | null }) {
  if (notice === null) return null;

  if (notice.kind === "restored") {
    return (
      <div data-gallery-notice="" className="flex-none bg-paper px-side pt-4">
        <div data-testid="owner-restore-notice">
          <Notice tone="warning" mark="tight" compact="tight" text="smallLoose">
            <PhraseText phrases={restoredNoticePhrases(notice.backupAt)} />
          </Notice>
          <RestoreNoticeDismiss />
        </div>
      </div>
    );
  }

  if (notice.kind !== "deauthorized") return null;
  const sentences = deauthorizedNoticePhrases(notice.purgeDate);
  return (
    <div data-gallery-notice="" className="flex-none bg-paper px-side pt-4">
      <div data-testid="owner-account-notice">
        <Notice
          tone="quiet"
          mark="tight"
          text="bodyLoose"
          action={<IgButton label={DEAUTHORIZED_NOTICE_BUTTON_LABEL} />}
        >
          {sentences.map((sentence, i) => (
            // 1 文目は ink、2 文目以降は ink を薄くした色(見本どおり)。
            <span key={i} className={i === 0 ? "block text-ink" : "block text-ink/70"}>
              <PhraseText phrases={[sentence]} />
            </span>
          ))}
        </Notice>
      </div>
    </div>
  );
}
