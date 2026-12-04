"use client";

// portfolio/owner/ContactModal.tsx — 本人メニュー「Contact 設定」モーダル(B9、spec §9 / §19.5)。
//
// Phase 2: Claude Design 意匠の統合(design/handoff/project/hf-holes.jsx `ContactModalStage` 逐語)。
//   Phase 1 で確定した機能ロジック(初期 step 算出・canDeleteEmail・OTP5回失敗で step0 復帰・
//   モーダル閉=リセット・各 Action 呼出契約)は不変。意匠だけを HF プリミティブ上の逐語意匠へ寄せ、
//   メール変更サブモード(change)を追加した(新 Action 不要 = §9 / §19.5)。
//
// double opt-in(§9):step0(メアド入力)→ step1(6 桁 OTP)→ settings(公開 ON/OFF + 削除)。
//   - メアド既登録時(`contactEmailMasked != null`)= settings から開始(メアド/OTP を省く)。← 分岐 A
//   - 公開 ON の間は contact_email 削除を抑止(UI 強制 = §9 / §19.6)。← 分岐 B
//   - メール変更(change)= 上書き登録と同一処理:requestContactEmailOTP(新メアド) →
//     verifyContactEmailOTP で contact_email を上書き(新 Action なし)。
//
// 配線(spec §6):
//   - step0 / change-email 送信 → requestContactEmailOTP({targetEmail})
//   - step1 / change-otp 確認  → verifyContactEmailOTP({inputCode})
//   - settings トグル          → toggleContactForm({enabled})
//   - settings 削除            → deleteContactEmail()(公開 OFF 時のみ。NULL 化)
//   - モーダルを閉じる(× / Esc / 完了)→ 確認コードを送っていれば discardContactEmailOTP()
//     (spec §19.6 即時失効。投げっぱなしで、失敗しても閉じる操作は止めない)

import { useEffect, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/utils";

import { Btn, Field, Modal, Notice, SessionExpiredMessage, TextButton } from "@/components/hf";
import {
  deleteContactEmail,
  discardContactEmailOTP,
  requestContactEmailOTP,
  toggleContactForm,
  verifyContactEmailOTP,
} from "@/lib/server-actions/owner";
import type { OtpErrorCode } from "@/lib/server-actions/_otp-core";
import { useRouter } from "next/navigation";

import { PhraseText } from "@/components/portfolio/PhraseText";
import {
  DELIVERY_BLOCKED_NOTE_PHRASES,
  DELIVERY_BLOCKED_STATUS,
  phrasesOf,
} from "@/lib/portfolio/delivery-block-copy";

import { NotArrivingHint } from "./NotArrivingHint";
import { OtpInput as RealOtpInput } from "./OtpInput";

interface ContactModalProps {
  /** Contact 公開 ON/OFF の現在値。 */
  contactEnabled: boolean;
  /**
   * contact_email のマスク済み文字列(例 `r****@example.com`)。未登録は null。
   * 初期 step の決定(分岐 A)と RegisteredRow のマスク表示に使う。全文は渡さない(SEC-2)。
   */
  contactEmailMasked: string | null;
  /**
   * 連絡先のアドレスにメールが届かなくなったか。true の間、RegisteredRow は「登録済み」の代わりに
   * 「送れません」と補足を出す。確認コードでの変更が成功したら、開いたままでも元の表示に戻す。
   */
  contactDeliveryBlocked: boolean;
  /** モーダルを閉じる。 */
  onClose: () => void;
  /** 成功トーストの発火(OwnerMenu の fireToast を渡す)。 */
  onToast?: (msg: string) => void;
}

// モード(意匠の分岐)。
//   wizard   = 未登録フロー(step0 メアド入力 → step1 OTP)。StepDots 表示(steps=3)。
//   settings = 登録済の設定(RegisteredRow + PublishToggle + DeleteControl)。StepDots 非表示。
//   change   = メール変更サブフロー(sub:"email" → "otp")。StepDots 非表示。
type Mode = "wizard" | "settings" | "change";
type ChangeSub = "email" | "otp";
type Step = 0 | 1 | 2;

/**
 * 同一モーダル内エラーバナーの文言(hf-holes.jsx ERR_COPY 逐語・§19.6 整合)。
 * Phase 1 の戻りコードはそのまま、表示文言だけ本表へ寄せる(新規分岐は作らない = §7-D 最小方針)。
 */
const ERR_COPY = {
  rate: "しばらく経ってから再度お試しください。",
  resend: "メール送信に失敗しました。",
  network: "通信に失敗しました。接続を確認して、もう一度お試しください。",
  validation: "メールアドレスの形式を確認してください。",
  otpInvalid: "コードが違います。",
  otpExpired: "コードの有効期限が切れました。確認コードを再送してください。",
  otpNoPending: "確認コードを再送してください。",
  otpTooMany: "確認コードを 5 回間違えたため、メール入力からやり直します。",
  toggle: "設定を変更できませんでした。時間をおいてお試しください。",
  contactRequired: "公開するには連絡先メールアドレスの登録が必要です。",
  deleteEnabled: "削除する前に公開を OFF にしてください。",
} as const;

export function ContactModal({
  contactEnabled,
  contactEmailMasked,
  contactDeliveryBlocked,
  onClose: onCloseProp,
  onToast,
}: ContactModalProps) {
  const router = useRouter();

  // 確認コードの失効(spec §19.6)。issued = 未消費の確認コードを発行済み、
  // closed = モーダルが閉じた(unmount)。送信の応答の前に閉じた場合は、応答の成功の枝で discard する。
  const issuedRef = useRef(false);
  const closedRef = useRef(false);
  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
    };
  }, []);
  const discardIssued = () => {
    if (!issuedRef.current) return;
    issuedRef.current = false;
    void discardContactEmailOTP().catch(() => {});
  };
  const onClose = () => {
    discardIssued();
    onCloseProp();
  };
  // 送信・再送の成功:印を付ける。もう閉じていればその場で失効させる(true を返す)。
  const markIssued = (): boolean => {
    issuedRef.current = true;
    if (!closedRef.current) return false;
    discardIssued();
    return true;
  };

  // ───────────────────────────────────────────────────────────────────────
  // 状態(機能ロジック)。意匠の差し替えは下の JSX のみ。ロジックは Phase 1 から不変。
  // ───────────────────────────────────────────────────────────────────────

  const initiallyRegistered = contactEmailMasked !== null;

  // 分岐 A:メアド既登録なら settings から開始。未登録なら wizard step0。
  const [mode, setMode] = useState<Mode>(
    initiallyRegistered ? "settings" : "wizard",
  );
  const [step, setStep] = useState<Step>(initiallyRegistered ? 2 : 0);
  const [changeSub, setChangeSub] = useState<ChangeSub>("email");
  // 登録済か(この操作で or 既に)。settings トグル可否・削除可否に使う。
  const [registered, setRegistered] = useState(initiallyRegistered);
  // RegisteredRow に出すマスク表示(変更成功後も全文は持たないため初期値のまま据え置く)。
  const masked = contactEmailMasked;
  const [enabled, setEnabled] = useState(contactEnabled);
  // 届かなくなった印。確認コードでの登録・変更・削除が成功したら DB の trigger が印を消すので、表示も戻す。
  const [deliveryBlocked, setDeliveryBlocked] = useState(
    contactDeliveryBlocked,
  );

  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [fails, setFails] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // auth_required(ログインが切れていた)の印。文は部品が持ち、押すとログインの画面へ移る(spec §19.6)。
  // 送信・再送・確認・切り替え・削除のどれが返しても、ほかの文(「メール送信に失敗しました。」など)に落とさない。
  const [sessionExpired, setSessionExpired] = useState(false);
  const [pending, startPending] = useTransition();

  const clearError = () => {
    setError(null);
    setSessionExpired(false);
  };

  // 分岐 B(導出):公開 ON の間は contact_email 削除を抑止する。
  const canDeleteEmail = registered && !enabled;
  // トグルを ON にできるのはメアド登録済のときのみ(§9 不変条件)。
  const canEnable = registered;

  const resetOtp = () => {
    setCode("");
    setFails(0);
    clearError();
  };

  // wizard step0 / change-email:確認コード送信(同一 Action = requestContactEmailOTP)。
  const onSendCode = (nextOnSuccess: () => void) => {
    if (pending) return;
    clearError();
    startPending(async () => {
      const result = await requestContactEmailOTP({ targetEmail: email });
      if (result.ok) {
        if (markIssued()) return;
        resetOtp();
        nextOnSuccess();
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      if (result.error === "validation_failed") {
        setError(result.fieldErrors?.targetEmail ?? ERR_COPY.validation);
        return;
      }
      if (result.error === "rate_limited") {
        setError(ERR_COPY.rate);
        return;
      }
      // それ以外(OTP core / メール送信失敗)は送信失敗として扱う。
      setError(ERR_COPY.resend);
    });
  };

  // 確認コードの再送(step1 / change-otp 共通。requestContactEmailOTP 再呼出)。
  const onResend = () => {
    if (pending) return;
    clearError();
    startPending(async () => {
      const result = await requestContactEmailOTP({ targetEmail: email });
      if (result.ok) {
        if (markIssued()) return;
        resetOtp();
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      if (result.error === "rate_limited") {
        setError(ERR_COPY.rate);
        return;
      }
      setError(ERR_COPY.resend);
    });
  };

  // wizard step1:6 桁検証。成功で登録済化 → settings へ + トースト。
  const onVerifyRegister = () => {
    if (pending) return;
    clearError();
    startPending(async () => {
      const result = await verifyContactEmailOTP({ inputCode: code });
      if (result.ok) {
        issuedRef.current = false; // 消費済み(失効の対象なし)
        setRegistered(true);
        setDeliveryBlocked(false);
        setMode("settings");
        setStep(2);
        resetOtp();
        onToast?.("メールアドレスを登録しました");
        return;
      }
      applyOtpError(result.error);
    });
  };

  // change-otp:検証成功で contact_email 上書き → settings へ戻す + トースト(変更)。
  const onVerifyChange = () => {
    if (pending) return;
    clearError();
    startPending(async () => {
      const result = await verifyContactEmailOTP({ inputCode: code });
      if (result.ok) {
        issuedRef.current = false; // 消費済み(失効の対象なし)
        setRegistered(true);
        setDeliveryBlocked(false);
        setMode("settings");
        setStep(2);
        resetOtp();
        onToast?.("メールアドレスを変更しました");
        return;
      }
      applyOtpError(result.error, () => {
        // 5 回失敗 = change サブフローを抜け、wizard step0(新規入力)へ。
        // 入力中だった新メアドはクリアする(攻撃された値を残さない)。
        setMode("wizard");
        setChangeSub("email");
        setEmail("");
      });
    });
  };

  // OTP 検証エラーの共通適用(5 回失敗の遷移先だけ呼出側でカスタムできる)。
  const applyOtpError = (code_: OtpErrorCode, onTooMany?: () => void) => {
    if (code_ === "auth_required") {
      setSessionExpired(true);
      return;
    }
    if (code_ === "otp_too_many_attempts") {
      // 5 回失敗 → メール入力へ戻す(再送可)。
      setStep(0);
      resetOtp();
      setError(ERR_COPY.otpTooMany);
      onTooMany?.();
      if (onTooMany === undefined) setMode("wizard");
      return;
    }
    if (code_ === "otp_invalid") {
      setFails((f) => f + 1);
      setCode("");
      setError(ERR_COPY.otpInvalid);
      return;
    }
    if (code_ === "otp_expired") {
      setError(ERR_COPY.otpExpired);
      return;
    }
    if (code_ === "otp_no_pending") {
      setStep(0);
      setError(ERR_COPY.otpNoPending);
      if (onTooMany === undefined) setMode("wizard");
      return;
    }
    setError(ERR_COPY.resend);
  };

  // settings:公開 ON/OFF トグル。
  const onToggle = () => {
    if (pending) return;
    const next = !enabled;
    if (next && !canEnable) {
      setError(ERR_COPY.contactRequired);
      return;
    }
    clearError();
    startPending(async () => {
      const result = await toggleContactForm({ enabled: next });
      if (result.ok) {
        setEnabled(result.data.enabled);
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      if (result.error === "contact_email_required") {
        setRegistered(false);
        setError(ERR_COPY.contactRequired);
        return;
      }
      setError(ERR_COPY.toggle);
    });
  };

  // settings:contact_email 削除(公開 OFF 時のみ)→ wizard step0 + トースト(削除)。
  const onDeleteEmail = () => {
    if (pending || !canDeleteEmail) return;
    clearError();
    startPending(async () => {
      const result = await deleteContactEmail();
      if (result.ok) {
        setRegistered(false);
        setDeliveryBlocked(false);
        setMode("wizard");
        setStep(0);
        setEmail("");
        onToast?.("連絡先メールを削除しました");
        return;
      }
      if (result.error === "auth_required") {
        setSessionExpired(true);
        return;
      }
      if (result.error === "contact_form_enabled") {
        setError(ERR_COPY.deleteEnabled);
        return;
      }
      setError(ERR_COPY.resend);
    });
  };

  const onConfirm = () => {
    // settings の「完了」: 設定はトグル/削除で即時反映済。表示同期のため refresh して閉じる。
    router.refresh();
    onClose();
  };

  // 誤りの枠(role・class は ErrorBanner のまま)。セッション切れの時は、文字列の代わりに部品を中に出す。
  const errorBanner = sessionExpired ? (
    <ErrorBanner>
      <SessionExpiredMessage />
    </ErrorBanner>
  ) : error ? (
    <ErrorBanner>{error}</ErrorBanner>
  ) : null;

  // ───────────────────────────────────────────────────────────────────────
  // JSX(意匠)= hf-holes.jsx ContactModalStage 逐語。HF.* → var(--*)。
  // ───────────────────────────────────────────────────────────────────────

  const showDots = mode === "wizard";

  return (
    <Modal
      title="Contact 設定"
      step={step}
      steps={showDots ? 3 : 0}
      onClose={onClose}
    >
      {/* ── 未登録 · step0(メアド入力) ── */}
      {mode === "wizard" && step === 0 && (
        <div className="flex flex-col gap-5">
          {errorBanner}
          <Field
            label="受信用メールアドレス"
            placeholder="you@example.com"
            value={email}
            onChange={setEmail}
            mono
          />
          <Btn
            label={pending ? "送信しています…" : "確認コードを送信"}
            variant="solid"
            full
            arrow={false}
            onClick={() => onSendCode(() => setStep(1))}
          />
        </div>
      )}

      {/* ── 未登録 · step1(6桁 OTP) ── */}
      {mode === "wizard" && step === 1 && (
        <div className="flex flex-col gap-5">
          {errorBanner}
          <div className="text-center font-ui text-small leading-[1.8] text-ink">
            <span className="font-latin text-ink">{email}</span> に届いた 6
            桁を入力
          </div>
          <RealOtpInput
            value={code}
            onChange={setCode}
            error={error}
            fails={fails}
          />
          <Btn
            label={pending ? "確認しています…" : "確認する"}
            variant="solid"
            full
            arrow={false}
            onClick={onVerifyRegister}
          />
          <div className="text-center">
            <ResendLink onClick={onResend} pending={pending} />
            <NotArrivingHint />
          </div>
        </div>
      )}

      {/* ── 登録済 · settings(RegisteredRow + PublishToggle + DeleteControl) ── */}
      {mode === "settings" && (
        <div className="flex flex-col gap-4">
          {errorBanner}
          {masked && (
            <RegisteredRow
              masked={masked}
              blocked={deliveryBlocked}
              onChange={() => {
                setMode("change");
                setChangeSub("email");
                setEmail("");
                resetOtp();
              }}
            />
          )}
          <PublishToggle
            enabled={enabled}
            pending={pending}
            onToggle={onToggle}
          />
          <DeleteControl disabled={!canDeleteEmail} onDelete={onDeleteEmail} />
          <div className="my-1 h-px bg-line-soft" />
          <Btn
            label="完了"
            variant="solid"
            full
            arrow={false}
            onClick={onConfirm}
          />
        </div>
      )}

      {/* ── メール変更 · change-email(新メアド入力) ── */}
      {mode === "change" && changeSub === "email" && (
        <div className="flex flex-col gap-5">
          {errorBanner}
          <div className="font-latin text-small tracking-latin text-ink">
            STEP · メールアドレスを変更
          </div>
          <Field
            label="新しい受信用メールアドレス"
            placeholder="you@example.com"
            value={email}
            onChange={setEmail}
            mono
          />
          <Btn
            label={pending ? "送信しています…" : "確認コードを送信"}
            variant="solid"
            full
            arrow={false}
            onClick={() => onSendCode(() => setChangeSub("otp"))}
          />
          <div className="text-center">
            <BackToSettingsLink
              onClick={() => {
                setMode("settings");
                setStep(2);
                setEmail("");
                resetOtp();
              }}
            />
          </div>
        </div>
      )}

      {/* ── メール変更 · change-otp(6桁 OTP) ── */}
      {mode === "change" && changeSub === "otp" && (
        <div className="flex flex-col gap-5">
          {errorBanner}
          <div className="text-center font-latin text-small tracking-latin text-ink">
            STEP · 変更の確認
          </div>
          <div className="text-center font-ui text-small leading-[1.8] text-ink">
            <span className="font-latin text-ink">{email}</span> に届いた 6
            桁を入力
          </div>
          <RealOtpInput
            value={code}
            onChange={setCode}
            error={error}
            fails={fails}
          />
          <Btn
            label={pending ? "確認しています…" : "確認する"}
            variant="solid"
            full
            arrow={false}
            onClick={onVerifyChange}
          />
          <div className="text-center">
            <ResendLink onClick={onResend} pending={pending} />
            <NotArrivingHint />
          </div>
        </div>
      )}
    </Modal>
  );
}

// ── 同一モーダル内エラーバナー(hf-holes.jsx ErrorBanner 逐語意匠) ──
function ErrorBanner({ children }: { children: React.ReactNode }) {
  return (
    // 同一モーダル内で後から現れるエラーなので live region で読み上げる(role="alert")。
    // OtpInput 側の行は同じ文言を二重表示している既存意匠なので、そちらは live にしない
    // (両方を live region にすると読み上げが二重になる。spec §20.1c の契約 7)。
    <Notice tone="error" mark="tight" role="alert">
      {/* 表の文(確認コードを送れない時など)は、文ごとに改行し、文節の間でだけ折る。 */}
      {typeof children === "string" ? (
        <PhraseText phrases={phrasesOf(children)} />
      ) : (
        children
      )}
    </Notice>
  );
}

// ── 登録済 settings: 連絡先メール 状態行(マスク表示)(hf-holes.jsx RegisteredRow 逐語) ──
function RegisteredRow({
  masked,
  blocked,
  onChange,
}: {
  masked: string;
  /** 連絡先のアドレスにメールが届かなくなったか。 */
  blocked: boolean;
  onChange: () => void;
}) {
  return (
    // 補足の文(止められた時だけ)は、「変更」の下まで行の幅いっぱいに置く。
    // スマホ 375 で「このアドレスにメールを送れなくなったため、」を 1 行に入れるため。
    // 「変更」の横に置くと、幅が 213px で 231px の句が入らない。
    <div className="border border-line bg-paper px-4 py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 font-latin text-small uppercase tracking-latin text-ink-muted">
            連絡先メール
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "size-1.5 flex-none rounded-full",
                blocked ? "bg-warning" : "bg-success",
              )}
            />
            <span className="font-latin text-small tracking-[0.01em] text-ink">
              {masked}
            </span>
            <span
              className={cn(
                "font-ui text-small",
                blocked ? "text-warning-deep" : "text-ink-muted",
              )}
              data-testid="contact-row-status"
            >
              {blocked ? DELIVERY_BLOCKED_STATUS : "登録済み"}
            </span>
          </div>
        </div>
        <TextButton variant="ink" onClick={onChange}>
          変更
        </TextButton>
      </div>
      {blocked && (
        <div
          className="mt-2 font-ui text-small leading-[1.65] text-ink"
          data-testid="contact-row-blocked-note"
        >
          <PhraseText phrases={DELIVERY_BLOCKED_NOTE_PHRASES} />
        </div>
      )}
    </div>
  );
}

// ── 公開受付トグル(hf-holes.jsx PublishToggle 逐語) ──
function PublishToggle({
  enabled,
  pending,
  onToggle,
}: {
  enabled: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border border-line bg-surface px-4 py-4">
      <div>
        <div className="font-ui text-body text-ink">
          問い合わせ受付
        </div>
        <div className="mt-1 font-latin text-small tracking-[0.08em] text-ink">
          公開 {enabled ? "ON" : "OFF"}
        </div>
      </div>
      <button
        type="button"
        onClick={onToggle}
        role="switch"
        aria-checked={enabled}
        aria-label="問い合わせ受付の公開"
        disabled={pending}
        className={cn(
          // 見える箱は 32px(枠の内側は 30px)。タップ領域は ::before で上下 8px ずつ広げて 46px(spec §20.1 の 44px 以上)。
          "relative h-8 w-13 flex-none rounded-full border transition-colors disabled:opacity-60",
          "before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2",
          enabled ? "border-ink bg-ink" : "border-line-strong bg-sunk",
        )}
      >
        <span
          className={cn(
            "absolute top-1 size-6 rounded-full border border-line-strong bg-paper transition-[left]",
            enabled ? "left-6" : "left-1",
          )}
        />
      </button>
    </div>
  );
}

// ── 連絡先メール削除コントロール(hf-holes.jsx DeleteControl 逐語・公開ON時=無効+inline警告) ──
function DeleteControl({
  disabled,
  onDelete,
}: {
  disabled: boolean;
  onDelete: () => void;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onDelete}
        disabled={disabled}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-3 border px-4 py-3",
          "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
          disabled
            ? "cursor-not-allowed border-line bg-surface text-ink-faint"
            : "border-line-strong bg-paper text-error-deep hover:border-error hover:text-error-deep",
        )}
      >
        <span className="inline-flex items-center gap-2.5 font-ui text-small tracking-[0.02em]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2.5 4h11M6 4V2.7h4V4M4 4l.7 9.3h6.6L12 4" />
            <path d="M6.6 6.6v4.4M9.4 6.6v4.4" />
          </svg>
          連絡先メールを削除
        </span>
        {disabled ? (
          <span className="font-latin text-small tracking-[0.12em] text-ink-faint">
            無効
          </span>
        ) : (
          <span className="font-latin text-body" aria-hidden="true">
            →
          </span>
        )}
      </button>
      {disabled && (
        <div className="mt-2.5 flex items-start gap-2 px-0.5">
          <span
            className="font-latin text-small font-normal leading-[1.5] text-warning-deep"
            aria-hidden="true"
          >
            !
          </span>
          <span className="font-ui text-small leading-[1.65] text-ink">
            公開を OFF にしてから、連絡先メールを削除できます。
          </span>
        </div>
      )}
    </div>
  );
}

/** 「コードを再送」リンク(設計 SimLink 意匠・実 requestContactEmailOTP 再呼出)。 */
function ResendLink({
  onClick,
  pending,
}: {
  onClick: () => void;
  pending: boolean;
}) {
  return (
    <TextButton variant="muted" onClick={onClick} disabled={pending}>
      コードを再送
    </TextButton>
  );
}

/** 「← 設定に戻る」リンク(change-email から settings へ。OTP 未発行なので単純復帰)。 */
function BackToSettingsLink({ onClick }: { onClick: () => void }) {
  return (
    <TextButton variant="muted" onClick={onClick}>
      ← 設定に戻る
    </TextButton>
  );
}
