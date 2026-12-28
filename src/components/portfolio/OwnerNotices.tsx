"use client";

// portfolio/OwnerNotices.tsx — 本人だけの知らせ(作家画面の右の枠の上と、スマホの「プレビュー」の側の先頭)。
//
// - delivery: 連絡先のアドレスにメールが届かなくなった。
// - deauthorized: Instagram の許可を取り消した(消える日・理由・「Instagram でログインし直す」)。
// - restored: バックアップから復元した(戻った時刻と、確かめる物)。
// どれを出すか(消した物・今のページ)は作家画面が決めて渡す。両側で同じ部品を使い、違いは place だけ
// (文の「contact」のタブの指し方と、枠の外の余白)。文言は `delivery-block-copy.ts`・`account-notice-copy.ts`。
//
// 右上の × は、押すとまず focus をその文書の並びの今のページのリンクへ移す(押した × が消えると focus が文書の先頭へ
// 戻り、キーボードや読み上げで使う作家が先頭から辿り直すことになるため)。
// 後から現れ得る delivery だけ、文に role="status" を付ける。
// data-preview-notices・data-gallery-notice は globals.css の印(作品の画面の close の置き方・作品を開いている間だけ隠す)。

import type { ReactNode } from "react";

import { IgButton, type IgButtonControl } from "@/components/anon/IgButton";
import { Notice } from "@/components/hf";
import { PhraseText } from "@/components/portfolio/PhraseText";
import {
  DEAUTHORIZED_NOTICE_BUTTON_LABEL,
  NOTICE_CLOSE_LABEL,
  deauthorizedNoticePhrases,
  restoredNoticePhrases,
} from "@/lib/portfolio/account-notice-copy";
import { deliveryBlockedNoticePhrases, type NoticePlace } from "@/lib/portfolio/delivery-block-copy";
import type { OwnerNotice, OwnerNoticeKind } from "@/lib/portfolio/preview-message";

interface OwnerNoticesProps {
  notices: OwnerNotice[];
  place: NoticePlace;
  /** ログインの始め方と状態(作家画面が持つ)。 */
  login: IgButtonControl;
  onDismiss: (kind: OwnerNoticeKind) => void;
  /** 消した後の focus の先(その文書の並びの、今のページのリンク)。 */
  focusNav: () => void;
}

export function OwnerNotices({ notices, place, login, onDismiss, focusNav }: OwnerNoticesProps) {
  if (notices.length === 0) return null;
  return (
    <div
      data-preview-notices={place === "preview" ? "" : undefined}
      className={place === "preview" ? "flex-none bg-paper" : "flex flex-col gap-4"}
    >
      {notices.map((notice) => (
        <div
          key={notice.kind}
          data-gallery-notice={notice.kind === "delivery" ? undefined : ""}
          className={place === "preview" ? "px-side pt-4" : "bg-paper"}
        >
          <NoticeBox
            notice={notice}
            place={place}
            login={login}
            close={{
              label: NOTICE_CLOSE_LABEL,
              onClick: () => {
                focusNav();
                onDismiss(notice.kind);
              },
            }}
          />
        </div>
      ))}
    </div>
  );
}

function NoticeBox({
  notice,
  place,
  login,
  close,
}: {
  notice: OwnerNotice;
  place: NoticePlace;
  login: IgButtonControl;
  close: { label: string; onClick: () => void };
}): ReactNode {
  switch (notice.kind) {
    case "delivery":
      return (
        <Notice
          tone="warning"
          mark="tight"
          compact
          role="status"
          testId="owner-delivery-notice"
          textTestId="owner-delivery-notice-text"
          close={close}
        >
          <PhraseText phrases={deliveryBlockedNoticePhrases(place)} />
        </Notice>
      );
    case "restored":
      return (
        <Notice
          tone="warning"
          mark="tight"
          compact="tight"
          text="smallLoose"
          testId="owner-restore-notice"
          close={close}
        >
          <PhraseText phrases={restoredNoticePhrases(notice.backupAt, place)} />
        </Notice>
      );
    case "deauthorized":
      return (
        <Notice
          tone="quiet"
          mark="tight"
          text="bodyLoose"
          testId="owner-account-notice"
          close={close}
          action={<IgButton label={DEAUTHORIZED_NOTICE_BUTTON_LABEL} control={login} />}
        >
          {deauthorizedNoticePhrases(notice.purgeDate).map((sentence, i) => (
            // 1 文目は ink、2 文目以降は ink を薄くした色(見本どおり)。
            <span key={i} className={i === 0 ? "block text-ink" : "block text-ink/70"}>
              <PhraseText phrases={[sentence]} />
            </span>
          ))}
        </Notice>
      );
  }
}
