"use client";

// setup/SetupForm.tsx — 初期セットアップの動的フォーム(B5、spec §19.3 / §6 #3-5)。
// design/handoff/project/hf-setup.jsx の Setup() を逐語移植しつつ Server Action へ配線。
//
// hf-setup との差分:
//  - サンプル定数 ARTIST/HOST は使わない(本人実データ。initialSlug を props で受領)。
//  - display_name はサンプル固定表示 → 実入力フィールドへ。
//  - OTP PREVIEW(SimLink「正しい/誤ったコード」)→ 実 6 桁入力 + 送信に置換
//    (B3 で IgButton が SimLink を実 Action に置換したのと同パターン)。
//  - slug 利用可否 status はローカル形式検証で表示(最終的な可用性 = is_slug_available +
//    UNIQUE は submitSetup が conflict で返す、§13 F-2-N7)。
//
// 遷移責務の非対称:
//  - contact_email 未入力で完了 → submitSetup 成功後、Client が /[slug] へ遷移。
//  - contact_email 登録 → submitSetup 成功 → モーダルで request → verify(verify が Action 内 redirect)。
//
// モーダルを閉じる(× / Esc)と、確認コードを送っていれば discardContactEmailOTP() で即時に失効する
// (spec §19.6)。投げっぱなしで、失敗しても閉じる操作は止めない。送信の応答の前に閉じた場合は、
// 応答の成功の枝(open の ref が false)でその場で失効させる。

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Btn, Caption, Field, Heading, Modal, SessionExpiredMessage, TextButton } from "@/components/hf";
import { OtpInput } from "@/components/portfolio/owner/OtpInput";
import { NotArrivingHint } from "@/components/portfolio/owner/NotArrivingHint";
import { discardContactEmailOTP } from "@/lib/server-actions/owner";
import {
  requestSetupContactEmailOTP,
  submitSetup,
  verifySetupContactEmailOTP,
} from "@/lib/server-actions/setup";
import {
  SETUP_URL_FIELD_LABEL,
  SETUP_URL_SUB,
  slugStatusText,
  URL_TAKEN_MESSAGE,
} from "@/lib/setup/slug-copy";

interface SetupFormProps {
  /** profiles の既存 url_slug(NULL は空文字)。 */
  initialSlug: string;
  /** 欄の左に出す host(`APP_PUBLIC_URL` 由来。「URL を変更」の窓と同じ形)。 */
  host: string;
}

export function SetupForm({ initialSlug, host }: SetupFormProps) {
  const router = useRouter();

  // --- 基本フィールド ---
  const [slug, setSlug] = useState(initialSlug);
  const [displayName, setDisplayName] = useState("");
  // 英字名(任意)。ページの左上に出る。空なら和名。
  const [displayNameEn, setDisplayNameEn] = useState("");
  // contact_email 登録は verify 成功で /[slug] へ redirect する(本画面に戻らない)ため、
  // 「登録済み」状態は本画面では発生しない。常に未登録(登録 CTA)を表示する。

  // submitSetup の状態。
  const [submitting, startSubmit] = useTransition();
  const [submitError, setSubmitError] = useState<string | null>(null);
  // セッション切れ(auth_required)の印。文は部品が持ち、押すとログインの画面へ移る(spec §19.6)。
  const [sessionExpired, setSessionExpired] = useState(false);
  // 連絡先メールの窓の中のセッション切れの印(確認コードの送信・確認)。
  const [modalSessionExpired, setModalSessionExpired] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // --- contact_email モーダル ---
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<0 | 1>(0); // 0 email · 1 otp
  const [modalEmail, setModalEmail] = useState("");
  const [code, setCode] = useState("");
  const [fails, setFails] = useState(0);
  const [bounced, setBounced] = useState(false); // 5 回失敗で step0 へ戻した直後の通知
  const [modalError, setModalError] = useState<string | null>(null);
  const [requesting, startRequest] = useTransition();
  const [verifying, startVerify] = useTransition();

  const status = useMemo(() => slugStatusText(slug), [slug]);

  // 確認コードの失効(spec §19.6)。openRef = open の写し(送信の応答の時点の値を読むため)、
  // issuedRef = 未消費の確認コードを発行済み。
  const openRef = useRef(false);
  const issuedRef = useRef(false);
  const discardIssued = () => {
    if (!issuedRef.current) return;
    issuedRef.current = false;
    void discardContactEmailOTP().catch(() => {});
  };

  const openModal = () => {
    openRef.current = true;
    setOpen(true);
    setStep(0);
    setModalEmail("");
    setCode("");
    setFails(0);
    setBounced(false);
    setModalError(null);
    setModalSessionExpired(false);
  };

  const closeModal = () => {
    openRef.current = false;
    discardIssued();
    setOpen(false);
  };

  // 「設定を完了する」: submitSetup → contact 未登録なら /[slug] へ遷移。
  const onComplete = () => {
    if (submitting) return;
    setSubmitError(null);
    setSessionExpired(false);
    setFieldErrors({});
    startSubmit(async () => {
      const result = await submitSetup({ urlSlug: slug, displayName, displayNameEn });
      if (result.ok) {
        // contact_email 未登録 → スキップ完了で公開ポートフォリオへ(Client が遷移)。
        router.push(`/${result.data.slug}`);
        return;
      }
      if (result.error === "validation_failed" && result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      if (result.error === "conflict") {
        setFieldErrors({ urlSlug: URL_TAKEN_MESSAGE });
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      setSubmitError("設定を保存できませんでした。時間をおいて、もう一度お試しください。");
    });
  };

  // 「メールを登録」: まず submitSetup で slug/display_name を確定してからモーダルを開く
  // (verify が /[slug] へ redirect する前提 = slug 確定済が必要)。
  const onRegisterEmail = () => {
    if (submitting) return;
    setSubmitError(null);
    setSessionExpired(false);
    setFieldErrors({});
    startSubmit(async () => {
      const result = await submitSetup({ urlSlug: slug, displayName, displayNameEn });
      if (result.ok) {
        openModal();
        return;
      }
      if (result.error === "validation_failed" && result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      if (result.error === "conflict") {
        setFieldErrors({ urlSlug: URL_TAKEN_MESSAGE });
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      setSubmitError("設定を保存できませんでした。時間をおいて、もう一度お試しください。");
    });
  };

  // モーダル step0: 確認コード送信(requestSetupContactEmailOTP)。
  const onSendCode = () => {
    if (requesting) return;
    setModalError(null);
    setModalSessionExpired(false);
    startRequest(async () => {
      const result = await requestSetupContactEmailOTP({ targetEmail: modalEmail });
      if (result.ok) {
        issuedRef.current = true;
        if (!openRef.current) {
          // 送信中に閉じた: 閉じた時点では発行前だったので、ここで失効させる。
          discardIssued();
          return;
        }
        setStep(1);
        setCode("");
        setFails(0);
        setBounced(false);
        return;
      }
      if (result.error === "auth_required") {
        setModalSessionExpired(true);
        return;
      }
      if (result.error === "validation_failed") {
        setModalError(
          result.fieldErrors?.targetEmail ?? "メールアドレスの形式を確認してください。",
        );
        return;
      }
      if (result.error === "rate_limited") {
        setModalError("短時間に送信しすぎました。しばらくしてからお試しください。");
        return;
      }
      setModalError("確認コードを送信できませんでした。時間をおいてお試しください。");
    });
  };

  // モーダル step1: 6 桁検証(verifySetupContactEmailOTP)。成功時は Action 内 redirect。
  const onVerify = () => {
    if (verifying) return;
    setModalError(null);
    setModalSessionExpired(false);
    startVerify(async () => {
      // 成功時は Action 内 redirect が遷移を起こすため、ここへは戻らない(失敗時のみ復帰)。
      const result = await verifySetupContactEmailOTP({ inputCode: code });
      if (result.ok) return; // 到達しない(redirect)。型上の網羅。

      if (result.error === "auth_required") {
        // 確認コードの入力の段にはこの文の置き場が無いので、メール入力の段へ戻して出す。
        setStep(0);
        setCode("");
        setModalSessionExpired(true);
        return;
      }
      if (result.error === "otp_too_many_attempts") {
        // 5 回失敗 → メアド入力ステップへ戻す + 再送可(spec §19.6 L469)。
        setStep(0);
        setCode("");
        setFails(0);
        setBounced(true);
        setModalError(null);
        return;
      }
      if (result.error === "otp_invalid") {
        setFails((f) => f + 1);
        setCode("");
        setModalError("コードが違います。");
        return;
      }
      if (result.error === "otp_expired") {
        setModalError("コードの有効期限が切れました。確認コードを再送してください。");
        return;
      }
      if (result.error === "otp_no_pending") {
        setStep(0);
        setModalError("確認コードを再送してください。");
        return;
      }
      setModalError("確認できませんでした。時間をおいてお試しください。");
    });
  };

  return (
    <>
      <div className="flex flex-col gap-4">
        <Caption>STEP · はじめの設定</Caption>
        <Heading
          as="h1"
          size="h3"
          sub={SETUP_URL_SUB}
        >
          ポートフォリオを準備する
        </Heading>
      </div>

      <div>
        <Field
          label={SETUP_URL_FIELD_LABEL}
          prefix={`${host}/`}
          value={slug}
          onChange={setSlug}
          mono
          status={status}
        />
        {fieldErrors.urlSlug && (
          <FieldError>{fieldErrors.urlSlug}</FieldError>
        )}
      </div>

      <div>
        <Field label="表示名" value={displayName} onChange={setDisplayName} />
        {fieldErrors.displayName && (
          <FieldError>{fieldErrors.displayName}</FieldError>
        )}
      </div>

      <div>
        <Field
          label="名前(英字)"
          value={displayNameEn}
          onChange={setDisplayNameEn}
          status="ページの左上に出ます"
        />
      </div>

      {/* optional contact email */}
      <div
        className="flex flex-col gap-4 border border-line bg-surface px-5 py-5 md:flex-row md:items-center md:justify-between"
      >
        <div>
          <div className="font-ui text-body text-ink">
            連絡先メール
            <span className="ml-2 font-latin text-small tracking-[0.1em] text-ink-muted">
              任意
            </span>
          </div>
          <div className="mt-1.5 font-ui text-small leading-[1.7] text-ink">
            お問い合わせの受信などに使います。あとからでも登録できます。
          </div>
        </div>
        <Btn
          label={submitting ? "保存中…" : "メールを登録"}
          variant="ghost"
          sm
          arrow={false}
          onClick={onRegisterEmail}
        />
      </div>

      {/* completion */}
      <div
        className="flex flex-col gap-4 border-t border-line pt-6"
      >
        {(submitError || sessionExpired) && (
          <FieldError>{sessionExpired ? <SessionExpiredMessage /> : submitError}</FieldError>
        )}
        <Btn
          label={submitting ? "設定を保存しています…" : "設定を完了する"}
          variant="hairline"
          full
          onClick={onComplete}
        />
        <div
          className="flex items-start gap-3 font-ui text-small leading-[1.85] text-ink-muted"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth="1.4"
            className="mt-0.5 flex-none"
          >
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 5v3.4M8 10.6h.01" strokeLinecap="round" />
          </svg>
          <span>
            Instagram の連携状態は自動で維持されますが、念のため 1〜2
            ヶ月に一度ログインして状態をご確認ください。
          </span>
        </div>
      </div>

      {open && (
        <Modal
          title="連絡先メールの登録"
          step={step}
          steps={2}
          onClose={closeModal}
        >
          {step === 0 ? (
            <div className="flex flex-col gap-5">
              {bounced && (
                <div
                  // OTP 5 回失敗でメール入力へ戻された告知。live region で読み上げる。
                  role="alert"
                  className="border border-error bg-error-quiet px-3 py-3 font-ui text-small leading-[1.6] text-error-deep"
                >
                  確認コードを 5 回間違えたため、メール入力からやり直します。
                </div>
              )}
              <Field
                label="メールアドレス"
                placeholder="you@example.com"
                value={modalEmail}
                onChange={setModalEmail}
                mono
              />
              {(modalError || modalSessionExpired) && step === 0 && (
                <FieldError live>
                  {modalSessionExpired ? <SessionExpiredMessage /> : modalError}
                </FieldError>
              )}
              <Btn
                label={requesting ? "送信しています…" : "確認コードを送信"}
                variant="solid"
                full
                arrow={false}
                onClick={onSendCode}
              />
              <div
                className="text-center font-ui text-small text-ink-muted"
              >
                6 桁の確認コードを送信します。
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              <div className="text-center font-ui text-small leading-[1.7] text-ink">
                <span className="font-latin">{modalEmail}</span> に届いた 6 桁を入力
              </div>

              {/* 実 6 桁入力。owner モーダルと同じ OtpInput を共有する(挙動は同一)。 */}
              <OtpInput
                value={code}
                onChange={setCode}
                error={step === 1 ? modalError : null}
                fails={step === 1 ? fails : 0}
                // step1 では この行が唯一のエラー面なので live region にする。
                announce
              />
              <Btn
                label={verifying ? "確認しています…" : "確認する"}
                variant="solid"
                full
                arrow={false}
                onClick={onVerify}
              />
              <div className="text-center">
                <NotArrivingHint />
                <TextButton
                  variant="mutedPlain"
                  onClick={() => {
                    setStep(0);
                    setModalError(null);
                  }}
                >
                  ← メール入力へ戻る
                </TextButton>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

/** インラインのフィールドエラー文言(state-error)。 */
function FieldError({
  children,
  live = false,
}: {
  children: React.ReactNode;
  /**
   * live region(`role="alert"`)にするか。
   * **モーダル内のエラーだけ** true にする。ページレベル(モーダル外)のフォームエラーの
   * live region は対象外。
   */
  live?: boolean;
}) {
  return (
    <div
      role={live ? "alert" : undefined}
      className="mt-2 font-ui text-small leading-[1.7] text-error-deep"
    >
      {children}
    </div>
  );
}
