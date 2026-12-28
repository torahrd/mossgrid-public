"use client";

// portfolio/workspace/ContactPanel.tsx — 作家画面の右の枠の contact(連絡先メールと公開の切り替え。spec §9 / §19.5)。
//
// 画面は 3 つ:
//   register = 未登録(メールの入力 → 6 桁の確認コード)。
//   settings = 登録済み(連絡先メールの行・公開の切り替え・削除)。
//   change   = メールの変更(新しいメールの入力 → 確認コード)。
// - double opt-in(§9): 確認コードが通るまで、アドレスは保存されない。
// - 公開 ON の間は削除を抑止し、未登録の間は公開 ON にできない(§9 / §19.6)。
// - 切り替えと削除は、押した時に保存される。
// - 確認コードを送った後に、この部品が消える(gallery か about へ移る・離れる)と、そのコードを失効させる(§19.6)。
//   スマホの「プレビュー」への切り替えでは消えないので、コードは使える。
// 登録の有無・マスク・公開・送れない印は作家画面が持つ(左のプレビューと知らせも同じ値を見る)。

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { Btn, Field, Notice, SessionExpiredMessage, TextButton } from "@/components/hf";
import { PhraseText } from "@/components/portfolio/PhraseText";
import { NotArrivingHint } from "@/components/portfolio/owner/NotArrivingHint";
import { OtpInput } from "@/components/portfolio/owner/OtpInput";
import {
  DELIVERY_BLOCKED_NOTE_PHRASES,
  DELIVERY_BLOCKED_STATUS,
  phrasesOf,
} from "@/lib/portfolio/delivery-block-copy";
import { maskEmail } from "@/lib/portfolio/mask-email";
import { phrased } from "@/lib/portfolio/phrased";
import type { OtpErrorCode } from "@/lib/server-actions/_otp-core";
import {
  deleteContactEmail,
  discardContactEmailOTP,
  requestContactEmailOTP,
  toggleContactForm,
  verifyContactEmailOTP,
} from "@/lib/server-actions/owner";
import { cn } from "@/lib/utils";

/** contact の設定の今の値。 */
export interface ContactSettings {
  /** マスク済みのアドレス(例 `r****@example.com`)。未登録は null。全文は持たない(SEC-2)。 */
  emailMasked: string | null;
  enabled: boolean;
  /** アドレスにメールが届かなくなったか。 */
  blocked: boolean;
}

interface ContactPanelProps {
  contact: ContactSettings;
  onChange: (patch: Partial<ContactSettings>) => void;
  onToast: (message: string) => void;
}

/**
 * 誤りの文(spec §19.6)。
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

/** 公開 ON の間、削除のボタンの下に出す注。 */
const DELETE_NEEDS_OFF_PHRASES = phrased("公開を OFF に|してから、|連絡先メールを|削除できます。");

type Screen = "register" | "settings" | "change";

export function ContactPanel({ contact, onChange, onToast }: ContactPanelProps) {
  const { emailMasked, enabled, blocked } = contact;
  const [screen, setScreen] = useState<Screen>(emailMasked === null ? "register" : "settings");
  /** 確認コードを入れる段か(register と change)。 */
  const [codeStep, setCodeStep] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [fails, setFails] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // auth_required(ログインが切れていた)の印。文は部品が持ち、押すとログインの画面へ移る(spec §19.6)。
  // 送信・再送・確認・切り替え・削除のどれが返しても、ほかの文(「メール送信に失敗しました。」など)に落とさない。
  const [sessionExpired, setSessionExpired] = useState(false);
  const [pending, startPending] = useTransition();

  // 確認コードの失効(spec §19.6)。issued = 未消費のコードを発行済み、gone = この部品が消えた。
  // 送信の答えの前に消えた時は、答えが来た所で失効させる(`markIssued`)。
  const issued = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      discard(issued);
    };
  }, []);
  const markIssued = () => {
    issued.current = true;
    if (gone.current) discard(issued);
  };

  const canDelete = emailMasked !== null && !enabled;

  const clearError = () => {
    setError(null);
    setSessionExpired(false);
  };
  const resetCode = () => {
    setCode("");
    setFails(0);
    clearError();
  };
  /** 画面を移る(打ったアドレスとコードは捨てる)。 */
  const show = (next: Screen) => {
    setScreen(next);
    setCodeStep(false);
    setEmail("");
    resetCode();
  };

  /** 1 度に 1 つだけ走らせる。通信の失敗(例外)は文で出す(投げると画面ごと入れ替わり、about に打った文が消える)。 */
  const run = (action: () => Promise<void>) => {
    if (pending) return;
    clearError();
    startPending(async () => {
      try {
        await action();
      } catch {
        setError(ERR_COPY.network);
      }
    });
  };

  // 確認コードの送信と再送(同じ Action)。
  const sendCode = () =>
    run(async () => {
      const result = await requestContactEmailOTP({ targetEmail: email });
      if (result.ok) {
        markIssued();
        resetCode();
        setCodeStep(true);
        return;
      }
      switch (result.error) {
        case "auth_required":
          return setSessionExpired(true);
        case "validation_failed":
          return setError(result.fieldErrors?.targetEmail ?? ERR_COPY.validation);
        case "rate_limited":
          return setError(ERR_COPY.rate);
        default:
          return setError(ERR_COPY.resend);
      }
    });

  // 確認コードの検証。通ると、アドレスが登録・変更され、送れない印も DB の trigger が消す。
  const verifyCode = () =>
    run(async () => {
      const result = await verifyContactEmailOTP({ inputCode: code });
      if (!result.ok) return showCodeError(result.error);
      issued.current = false; // 消費済み(失効の対象なし)
      onChange({ emailMasked: maskEmail(email), blocked: false });
      onToast(screen === "change" ? "メールアドレスを変更しました" : "メールアドレスを登録しました");
      show("settings");
    });

  const showCodeError = (reason: OtpErrorCode) => {
    switch (reason) {
      case "auth_required":
        return setSessionExpired(true);
      case "otp_too_many_attempts":
        // 5 回失敗 → メールの入力からやり直す。変更の途中なら、打っていたアドレスも捨てる(攻撃された値を残さない)。
        if (screen === "change") setEmail("");
        setScreen("register");
        setCodeStep(false);
        resetCode();
        return setError(ERR_COPY.otpTooMany);
      case "otp_invalid":
        setFails((n) => n + 1);
        setCode("");
        return setError(ERR_COPY.otpInvalid);
      case "otp_expired":
        return setError(ERR_COPY.otpExpired);
      case "otp_no_pending":
        if (screen === "register") setCodeStep(false);
        return setError(ERR_COPY.otpNoPending);
      default:
        return setError(ERR_COPY.resend);
    }
  };

  const toggle = () =>
    run(async () => {
      const result = await toggleContactForm({ enabled: !enabled });
      if (result.ok) return onChange({ enabled: result.data.enabled });
      switch (result.error) {
        case "auth_required":
          return setSessionExpired(true);
        case "contact_email_required":
          // ほかの画面で削除した後など、登録が無くなっていた時。登録の画面へ移す。
          onChange({ emailMasked: null, blocked: false });
          show("register");
          return setError(ERR_COPY.contactRequired);
        default:
          return setError(ERR_COPY.toggle);
      }
    });

  const removeEmail = () =>
    run(async () => {
      const result = await deleteContactEmail();
      if (result.ok) {
        onChange({ emailMasked: null, blocked: false });
        onToast("連絡先メールを削除しました");
        return show("register");
      }
      switch (result.error) {
        case "auth_required":
          return setSessionExpired(true);
        case "contact_form_enabled":
          return setError(ERR_COPY.deleteEnabled);
        default:
          return setError(ERR_COPY.resend);
      }
    });

  const errorBanner = (sessionExpired || error !== null) && (
    // 後から現れるので live region で読み上げる。OtpInput の行は同じ文を並べて出すので、そちらは live にしない(二重に読むため)。
    <Notice tone="error" mark="tight" role="alert">
      {error === null ? <SessionExpiredMessage /> : <PhraseText phrases={phrasesOf(error)} />}
    </Notice>
  );

  if (screen === "settings") {
    return (
      <div className="flex flex-col gap-5.5">
        {errorBanner}
        {emailMasked !== null && (
          <LabeledBox label="連絡先メール">
            <div className="flex min-h-7.5 items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={cn("size-1.5 flex-none rounded-full", blocked ? "bg-warning" : "bg-success")}
                />
                <span className="min-w-0 font-latin text-body text-ink wrap-anywhere">{emailMasked}</span>
                <span
                  className={cn("font-ui text-body", blocked ? "text-warning-deep" : "text-ink-muted")}
                  data-testid="contact-row-status"
                >
                  {blocked ? DELIVERY_BLOCKED_STATUS : "登録済み"}
                </span>
              </div>
              <span className="-my-2 flex-none">
                <TextButton variant="ink" onClick={() => show("change")}>
                  変更
                </TextButton>
              </span>
            </div>
            {blocked && (
              <div
                className="mt-2 font-ui text-small leading-[1.65] text-ink"
                data-testid="contact-row-blocked-note"
              >
                <PhraseText phrases={DELIVERY_BLOCKED_NOTE_PHRASES} />
              </div>
            )}
          </LabeledBox>
        )}
        <LabeledBox label="問い合わせ受付">
          <div className="flex items-center justify-between gap-4">
            <span className="font-latin text-body text-ink">公開 {enabled ? "ON" : "OFF"}</span>
            <PublishSwitch enabled={enabled} pending={pending} onToggle={toggle} />
          </div>
        </LabeledBox>
        <DeleteControl disabled={!canDelete} onDelete={removeEmail} />
      </div>
    );
  }

  const changing = screen === "change";

  if (codeStep) {
    return (
      <div className="flex flex-col gap-5">
        {errorBanner}
        {changing && (
          <div className="text-center font-latin text-small tracking-latin text-ink">
            STEP · 変更の確認
          </div>
        )}
        <div className="text-center font-ui text-body leading-[1.8] text-ink">
          <span className="font-latin wrap-anywhere">{email}</span> に届いた 6 桁を入力
        </div>
        <OtpInput value={code} onChange={setCode} error={error} fails={fails} />
        <Btn label={pending ? "確認しています…" : "確認する"} full onClick={verifyCode} />
        <div className="text-center">
          <TextButton variant="muted" onClick={sendCode} disabled={pending}>
            コードを再送
          </TextButton>
          <NotArrivingHint />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {errorBanner}
      {changing && (
        <div className="font-latin text-small tracking-latin text-ink">STEP · メールアドレスを変更</div>
      )}
      <Field
        boxed
        mono
        label={changing ? "新しい受信用メールアドレス" : "受信用メールアドレス"}
        placeholder="you@example.com"
        value={email}
        onChange={setEmail}
      />
      <Btn label={pending ? "送信しています…" : "確認コードを送信"} full onClick={sendCode} />
      {changing && (
        <div className="text-center">
          <TextButton variant="muted" onClick={() => show("settings")}>
            ← 設定に戻る
          </TextButton>
        </div>
      )}
    </div>
  );
}

/** 発行済みのコードを失効させる(投げっぱなし。失敗しても移る操作は止めない)。 */
function discard(issued: { current: boolean }) {
  if (!issued.current) return;
  issued.current = false;
  void discardContactEmailOTP().catch(() => {});
}

/** 名前を上に置いた白い箱(about の欄と同じ形)。 */
function LabeledBox({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-[5px] font-latin text-[13px] font-normal tracking-latin text-ink">{label}</h2>
      <div className="min-h-12 bg-paper px-3.25 py-2.25">{children}</div>
    </section>
  );
}

/** 公開の切り替え。 */
function PublishSwitch({
  enabled,
  pending,
  onToggle,
}: {
  enabled: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  return (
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
  );
}

/** 連絡先メールの削除(公開 ON の間は押せず、理由を下に出す)。 */
function DeleteControl({
  disabled,
  onDelete,
}: {
  disabled: boolean;
  onDelete: () => void;
}) {
  return (
    <div>
      <Btn
        label="連絡先メールを削除"
        icon={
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
        }
        full
        disabled={disabled}
        onClick={onDelete}
      />
      {disabled && (
        <div className="mt-3 flex items-start gap-2">
          <span
            className="font-latin text-body font-normal leading-[1.65] text-warning-deep"
            aria-hidden="true"
          >
            !
          </span>
          <span className="min-w-0 font-ui text-body leading-[1.65] text-ink">
            <PhraseText phrases={DELETE_NEEDS_OFF_PHRASES} />
          </span>
        </div>
      )}
    </div>
  );
}
