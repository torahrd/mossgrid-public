"use client";

// portfolio/owner/UrlModal.tsx — 本人メニュー「URL を変更」モーダル(B9、spec §19.5)。
// design/handoff/project/hf-owner.jsx の UrlModal を逐語移植し、SimLink/RESERVED ダミーを
// 実 Action(changeUrlSlug)+ slug ローカル形式検証(SetupForm 踏襲)へ置換する。
//
// 確定で changeUrlSlug を呼ぶ。成功時は Action 内 redirect で新 slug の Products へ遷移する
// (このコンポーネントへは戻らない)。失敗は validation_failed/conflict をインライン表示。

import { useMemo, useState, useTransition } from "react";

import { Btn, Field, Modal, SessionExpiredMessage } from "@/components/hf";
import { changeUrlSlug } from "@/lib/server-actions/owner";
import { normalizeSlug, validateSlugFormat } from "@/lib/setup/slug";
import {
  CHANGE_URL_FIELD_LABEL,
  slugStatusText,
  URL_FORMAT_FALLBACK_MESSAGE,
  URL_TAKEN_MESSAGE,
} from "@/lib/setup/slug-copy";

interface UrlModalProps {
  /** 現在の url_slug(初期値)。 */
  currentSlug: string;
  /** 表示 prefix の host(`APP_PUBLIC_URL` 由来。ownerSettings.publicHost)。 */
  host: string;
  /** モーダルを閉じる(キャンセル)。 */
  onClose: () => void;
}

export function UrlModal({ currentSlug, host, onClose }: UrlModalProps) {
  const [slug, setSlug] = useState(currentSlug);
  const [error, setError] = useState<string | null>(null);
  // auth_required(ログインが切れていた)の印。文は部品が持ち、押すとログインの画面へ移る。
  const [sessionExpired, setSessionExpired] = useState(false);
  const [submitting, startSubmit] = useTransition();

  const status = useMemo(() => slugStatusText(slug), [slug]);
  const localValid = validateSlugFormat(normalizeSlug(slug)).ok;

  const onConfirm = () => {
    if (submitting || !localValid) return;
    setError(null);
    setSessionExpired(false);
    startSubmit(async () => {
      // 成功時は Action 内 redirect が遷移を起こすため、ここへは戻らない(失敗時のみ復帰)。
      const result = await changeUrlSlug({ urlSlug: slug });
      if (result.ok) return; // 到達しない(redirect)。型上の網羅。

      if (result.error === "validation_failed") {
        setError(result.fieldErrors?.urlSlug ?? URL_FORMAT_FALLBACK_MESSAGE);
        return;
      }
      if (result.error === "conflict") {
        setError(URL_TAKEN_MESSAGE);
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
    });
  };

  return (
    <Modal title="URL を変更" steps={0} onClose={onClose}>
      <div className="flex flex-col gap-6">
        <Field
          label={CHANGE_URL_FIELD_LABEL}
          prefix={`${host}/`}
          value={slug}
          onChange={setSlug}
          mono
          status={status}
        />
        {(error || sessionExpired) && (
          <div
            // 同一モーダル内で後から現れるエラーなので live region で読み上げる。
            role="alert"
            className="font-ui text-small leading-[1.7] text-error-deep"
          >
            {sessionExpired ? <SessionExpiredMessage /> : error}
          </div>
        )}
        <Btn
          label={submitting ? "変更しています…" : "確定"}
          variant="solid"
          full
          arrow={false}
          onClick={onConfirm}
        />
      </div>
    </Modal>
  );
}
