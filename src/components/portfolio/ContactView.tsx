"use client";

// portfolio/ContactView.tsx — Contact(訪問者)フォーム + 受付停止表示。
//
// 見た目 = mock(`.field` = Inter の欄名 + 下線の入力、`.btn`、余白は `.main`)。動きは変えない。
// 意匠 = design/handoff/project/hf-about-contact.jsx の ContactView(idle/success/fail/closed)を
// 逐語移植。実データ化 = フォーム入力 + 実 Turnstile widget + submitContactForm 呼出 +
// 同画面フィードバック(spec §9 / §19.3)。
//
// - idle: 説明文 + フォーム(氏名・メール・件名・本文)+ Turnstile widget + 送信ボタン。
// - success: 送信完了バナー(フォームは残すが、二重送信防止のため Turnstile token は消費済)。
// - fail: 送信失敗バナー(turnstile_failed / external_service_failed / not_found / contact_form_enabled
//   は共通の「送信に失敗しました」へ畳む。validation_failed のみフィールド別エラーを表示)。
// - closed: 受付停止(公開 OFF。page.tsx が ClosedView を直接描画。フォーム非表示)。
//
// Turnstile(B8 導入。包括 CSP は導入済み・nonce は page が渡す):
//   `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` を next/script で読み込み、
//   onLoad 後に `turnstile.render(container, {sitekey, callback, 'error-callback', 'expired-callback'})`。
//   token は state に保持し、送信時に submitContactForm へ渡す。secret はクライアントに来ない(SEC-2)。
//
// Header/Footer は layout.tsx が所有する(B6 シェル)。本コンポーネントは flex:1 のコンテンツ帯のみ。

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Btn, Caption, Heading } from "@/components/hf";
import { publicEnv } from "@/lib/env-public";
import { submitContactForm } from "@/lib/server-actions/contact";
import { cn } from "@/lib/utils";

const TURNSTILE_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** window.turnstile の最小型(explicit render に必要な分のみ)。 */
interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "error-callback"?: () => void;
      "expired-callback"?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type Result = "idle" | "success" | "fail";

// ─────────────────────────────────────────────────────────────────────────
// 受付停止(公開 OFF)
// ─────────────────────────────────────────────────────────────────────────

/** 公開 OFF 時の受付停止表示(hf closed 意匠)。フォームは出さない(§19.3)。 */
export function ClosedView() {
  return (
    <Shell lead="ご連絡ありがとうございます。">
      <div className="flex flex-col gap-3 border border-line px-6 py-12">
        <span className="font-latin text-small font-normal tracking-latin text-ink-muted">
          CLOSED
        </span>
        <h3 className="font-ui text-feature font-light text-ink">
          現在、お問い合わせを受け付けていません
        </h3>
        <div className="font-ui text-body leading-[2.1] tracking-jp text-ink-muted">
          受付を再開するまで、しばらくお待ちください。
        </div>
      </div>
    </Shell>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Contact フォーム(公開 ON)
// ─────────────────────────────────────────────────────────────────────────

export function ContactView({ slug, nonce }: { slug: string; nonce?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  // クライアントでは文書の CSP の nonce を使う。ページ内遷移で開くと、page が headers() で読む
  // nonce は RSC の fetch の request のもので、文書の nonce と違う(実測)。<Script> は null を描くので
  // hydration の差は出ない。
  const [scriptNonce] = useState<string | undefined>(() =>
    typeof document === "undefined"
      ? nonce
      : (document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || nonce),
  );

  const [token, setToken] = useState<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);

  const [result, setResult] = useState<Result>("idle");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const widgetRef = useRef<HTMLDivElement | null>(null);
  const renderedRef = useRef(false);

  // script ロード後に explicit render(StrictMode の二重実行を renderedRef で防ぐ)。
  useEffect(() => {
    if (!scriptReady) return;
    if (renderedRef.current) return;
    const container = widgetRef.current;
    const api = window.turnstile;
    if (container === null || api === undefined) return;

    renderedRef.current = true;
    api.render(container, {
      sitekey: publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
      callback: (t: string) => setToken(t),
      "error-callback": () => setToken(null),
      "expired-callback": () => setToken(null),
    });
  }, [scriptReady]);

  const handleSubmit = async () => {
    if (submitting) return;
    if (token === null) {
      // widget 未完了。フィールドではなくフォーム全体の注意として fail バナーを出す。
      setResult("fail");
      return;
    }

    setSubmitting(true);
    setResult("idle");
    setFieldErrors({});

    let res: Awaited<ReturnType<typeof submitContactForm>>;
    try {
      res = await submitContactForm({
        slug,
        name,
        email,
        subject,
        body,
        turnstileToken: token,
      });
    } catch {
      // Server Action の想定外の throw(DB の不調・通信の失敗)。
      // ボタンの処理の中の throw は error.tsx に届かず「送信中…」のまま止まるので、ここで捕まえて
      // 今の失敗のバナーを出す(文言は external_service_failed と同じ既存の文)。Turnstile は消費済みとみなしてやり直させる。
      setSubmitting(false);
      setResult("fail");
      setToken(null);
      if (window.turnstile !== undefined) window.turnstile.reset();
      return;
    }

    setSubmitting(false);

    if (res.ok) {
      setResult("success");
      return;
    }

    setResult("fail");

    if (res.error === "validation_failed") {
      // siteverify 前(Cloudflare 未消費)の失敗。token は単回使用だが**未消費**なので
      // 温存し、訪問者がフィールドを直して即再送できるようにする(reset しない)。
      setFieldErrors(res.fieldErrors ?? {});
      return;
    }

    // turnstile_failed / external_service_failed / not_found / contact_form_enabled:
    // siteverify を消費し得る/再検証が要る失敗。Turnstile token は一度きりなので、
    // 消費済み扱いにして widget を再チャレンジさせる。
    setToken(null);
    if (window.turnstile !== undefined) window.turnstile.reset();
  };

  return (
    <>
      <Script
        src={TURNSTILE_SRC}
        strategy="afterInteractive"
        nonce={scriptNonce}
        onReady={() => setScriptReady(true)}
      />
      <Shell lead="作品やご依頼について、こちらからお送りください。">
        <div className="flex flex-col gap-5">
          {result === "success" && (
            <Banner tone="ok">
              <span className="font-latin text-success">✓</span>{" "}
              送信しました。お返事をお待ちください。
            </Banner>
          )}
          {result === "fail" && (
            <Banner tone="bad">
              <span className="font-latin text-error-deep">!</span>{" "}
              送信に失敗しました。もう一度お試しください。
            </Banner>
          )}

          {result === "success" ? null : (
            <>
              <div className="flex flex-col gap-5 md:flex-row md:gap-4">
                <ContactField
                  label="氏名"
                  value={name}
                  onChange={setName}
                  placeholder="お名前"
                  error={fieldErrors.name}
                  disabled={submitting}
                />
                <ContactField
                  label="メールアドレス"
                  value={email}
                  onChange={setEmail}
                  placeholder="you@example.com"
                  mono
                  error={fieldErrors.email}
                  disabled={submitting}
                />
              </div>
              <ContactField
                label="件名"
                value={subject}
                onChange={setSubject}
                placeholder="件名"
                error={fieldErrors.subject}
                disabled={submitting}
              />
              <ContactField
                label="本文"
                value={body}
                onChange={setBody}
                placeholder="メッセージ"
                area
                error={fieldErrors.body}
                disabled={submitting}
              />

              {/* Turnstile widget(hf プレースホルダ枠を実コンテナへ置換) */}
              <div ref={widgetRef} className="min-h-[66px]" />

              <div className="mt-1.5">
                <div className="w-full md:w-[220px]">
                  <Btn
                    label={submitting ? "送信中…" : "送信"}
                    variant="hairline"
                    full
                    onClick={submitting ? undefined : handleSubmit}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </Shell>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// 共通レイアウト・小物
// ─────────────────────────────────────────────────────────────────────────

/** Contact 帯の共通シェル(キャプション + 見出し + リード + children)。 */
function Shell({ lead, children }: { lead: string; children: ReactNode }) {
  return (
    <div className="flex-1 px-side pt-main-top">
      <div className="max-w-[640px]">
        <Caption tone="muted">CONTACT</Caption>
        <Heading as="h2" size="h3" className="my-5 mb-3">
          お問い合わせ
        </Heading>
        <div className="mb-6 font-ui text-body leading-[2.1] tracking-jp text-ink md:mb-9">
          {lead}
        </div>
        {children}
      </div>
    </div>
  );
}

function Banner({ tone, children }: { tone: "ok" | "bad"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5 border px-4 py-4 font-ui text-small text-ink",
        tone === "ok"
          ? "border-line bg-surface"
          : "border-error bg-error-quiet",
      )}
    >
      {children}
    </div>
  );
}

/** Contact の入力フィールド(hf Field のラベル + 枠意匠を controlled input 化)。 */
function ContactField({
  label,
  value,
  onChange,
  placeholder,
  mono,
  area,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  area?: boolean;
  error?: string;
  disabled?: boolean;
}) {
  const control = cn(
    "w-full border-none bg-transparent p-0 text-body text-ink outline-none",
    "placeholder:text-ink-faint disabled:cursor-not-allowed",
    mono ? "font-latin tracking-latin" : "font-ui",
  );
  return (
    <div className="w-full">
      <div className="mb-1.5 font-latin text-body font-normal tracking-latin text-ink">
        {label}
      </div>
      <div
        className={cn(
          "flex border-b focus-within:border-ink",
          area ? "min-h-[120px] items-start py-2.5" : "min-h-12 items-center",
          error ? "border-error" : "border-line",
          disabled ? "bg-surface" : "bg-transparent",
        )}
      >
        {area ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            rows={5}
            disabled={disabled}
            className={cn(control, "resize-y leading-[2.1]")}
          />
        ) : (
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            disabled={disabled}
            className={control}
          />
        )}
      </div>
      {error && (
        <div className="mt-2 font-ui text-small text-error-deep">
          {error}
        </div>
      )}
    </div>
  );
}
