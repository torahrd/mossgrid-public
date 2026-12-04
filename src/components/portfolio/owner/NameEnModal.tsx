"use client";

// portfolio/owner/NameEnModal.tsx — 本人メニュー「名前(英字)を変更」モーダル(spec §19.5)。
// UrlModal と同じ形(hf Modal + Field + 確定)。確定で changeDisplayNameEn を呼ぶ。
//
// 成功: Action 内の revalidatePath('/<slug>', 'layout') が layout のヘッダーを作り直すので、
// 再読み込みなしでヘッダーの名前が変わる。モーダルを閉じてトーストを出す。
// 空欄で確定すると英字名を外す(ヘッダーは和名に戻る)。形式の制限は無い(長さ上限もなし)。

import { useState, useTransition } from "react";

import { Btn, Field, Modal, SessionExpiredMessage } from "@/components/hf";
import { changeDisplayNameEn } from "@/lib/server-actions/owner";

interface NameEnModalProps {
  /** 英字名の今の値(未設定は空文字)。 */
  currentValue: string;
  /** モーダルを閉じる。 */
  onClose: () => void;
  /** 成功のトースト(OwnerMenu が出す)。 */
  onToast: (msg: string) => void;
}

export function NameEnModal({ currentValue, onClose, onToast }: NameEnModalProps) {
  const [value, setValue] = useState(currentValue);
  const [error, setError] = useState<string | null>(null);
  // auth_required(ログインが切れていた)の印。文は部品が持ち、押すとログインの画面へ移る。
  const [sessionExpired, setSessionExpired] = useState(false);
  const [submitting, startSubmit] = useTransition();

  const onConfirm = () => {
    if (submitting) return;
    setError(null);
    setSessionExpired(false);
    startSubmit(async () => {
      const result = await changeDisplayNameEn({ displayNameEn: value });
      if (result.ok) {
        onToast("名前(英字)を変更しました");
        onClose();
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      setError(
        result.fieldErrors?.displayNameEn ?? "名前(英字)の形式を確認してください。",
      );
    });
  };

  return (
    <Modal title="名前(英字)を変更" steps={0} onClose={onClose}>
      <div className="flex flex-col gap-6">
        <Field
          label="名前(英字)"
          value={value}
          onChange={setValue}
          status="ページの左上に出ます。空にすると表示名に戻ります"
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
