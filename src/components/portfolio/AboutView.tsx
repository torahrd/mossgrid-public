"use client";

// portfolio/AboutView.tsx — About(訪問者/本人編集)本体。
//
// デザインの見本と mock `#s-about`、編集は見本の形。
// 実データ(AboutData)化したもの(spec §19.3 / §20.2 / §20.5)。
//
// 閲覧モード:
//   - 円形アバター(clamp(110px,13vw,250px)・リングなし・`data-avatar`)。avatarUrl は IG から
//     リアルタイム取得済み(§11)。next/image unoptimized + 円クリップ。null なら同寸の空円。
//   - 名前: 和(text-name・300)+ 英字(Inter 400 の別の行。無ければ出さない)。肩書は出さない。
//   - 本文 = bio の段落(splitStatementParagraphs)。経歴 = 年 + 内容の 2 列。リンク = 縦に並べた下線リンク。
//   - 見出しは見せない。`<h2>`(ABOUT / STATEMENT / 経歴 — SELECTED / LINKS)は sr-only で残す
//     (損: 消すと読み上げで経歴やリンクへ見出しで飛べなくなる)。
//
// 本人編集モード:
//   - 本人・非編集時: 本文の上に「編集」ボタン(下線)。
//   - 編集時: 上に sticky の帯(「編集モード」+「取消」「保存」。四角い 1px の枠、保存は黒地)。
//     欄の名前は灰色の小さな文字、入力欄は下線 1 本、追加は下線付きのボタンで右に件数(n/上限)。
//     statement は textarea(空行で段落区切り)、経歴/リンクは行の追加・削除・controlled inputs。
//   - 保存 ok → editing=false + router.refresh()。validation_failed → fieldErrors を該当行表示・編集継続。
//   - 想定外(throw)は error.tsx へ(catch しない)。編集中 JWT 失効はデフォルト挙動(独自復元なし、§19.x L495)。
//
// footer は layout.tsx が常時所有する(B6 シェル・§19.1)。編集中も footer 表示を許容。
//
// 画像バイナリは IG CDN へ直リンク(unoptimized、§11)。token はここに渡らない(SEC-2)。

import Image from "next/image";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import type { ReactNode } from "react";

import { Btn, Label, SessionExpiredMessage } from "@/components/hf";
import { cn } from "@/lib/utils";
import { ABOUT_LIMITS, splitStatementParagraphs } from "@/lib/about/about";
import { saveAboutEdit } from "@/lib/server-actions/about";

/** アバターの実寸(13vw、110〜250px)。next/image の sizes に渡す。 */
const AVATAR_SIZES = "(min-width: 1923px) 250px, 13vw";

export interface AboutIdentity {
  displayName: string;
  displayNameEn: string | null;
}

export interface AboutBiographyItem {
  year: number | null;
  category: string | null;
  content: string;
}

export interface AboutLinkItem {
  label: string;
  url: string;
}

interface AboutViewProps {
  owner: boolean;
  slug: string;
  identity: AboutIdentity;
  avatarUrl: string | null;
  statement: string | null;
  biography: AboutBiographyItem[];
  links: AboutLinkItem[];
}

/** 編集中の経歴行(year は入力途中を許すため文字列で保持)。 */
interface BioDraft {
  year: string;
  category: string;
  content: string;
}

/** 編集中のリンク行。 */
interface LinkDraft {
  label: string;
  url: string;
}

export function AboutView(props: AboutViewProps) {
  const [editing, setEditing] = useState(false);

  return (
    <>
      {/* 編集モードの帯。layout のヘッダー直下に来る。 */}
      {props.owner && editing && (
        <EditingBar
          slug={props.slug}
          statement={props.statement}
          biography={props.biography}
          links={props.links}
          onDone={() => setEditing(false)}
        />
      )}

      {/* コンテンツ(編集中は帯側で描画するため、非編集時のみここで閲覧ビュー) */}
      {!(props.owner && editing) && (
        <ReadView {...props} onEdit={() => setEditing(true)} />
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// 閲覧ビュー(hf-about-profile 逐語移植)
// ─────────────────────────────────────────────────────────────────────────

function ReadView({
  owner,
  onEdit,
  identity,
  avatarUrl,
  statement,
  biography,
  links,
}: Pick<
  AboutViewProps,
  "owner" | "identity" | "avatarUrl" | "statement" | "biography" | "links"
> & { onEdit: () => void }) {
  const paragraphs = splitStatementParagraphs(statement);

  return (
    <div className="flex-1 px-side pt-main-top">
      {owner && (
        <button
          type="button"
          onClick={onEdit}
          className="relative mb-[clamp(24px,3vw,48px)] border-b border-ink py-1.5 font-latin text-body font-normal tracking-latin text-ink before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          編集
        </button>
      )}

      <Avatar url={avatarUrl} />
      <h2 className="sr-only">ABOUT</h2>
      <div className="mt-[clamp(24px,2.6vw,50px)] font-ui text-name font-light leading-[1.5] tracking-[0.08em] text-ink">
        {identity.displayName}
        {identity.displayNameEn && (
          <span className="block font-latin font-normal tracking-name">
            {identity.displayNameEn}
          </span>
        )}
      </div>

      {/* STATEMENT */}
      <Section label="STATEMENT" hideLabel>
        {paragraphs.length === 0 ? (
          <EmptyHint>まだステートメントがありません</EmptyHint>
        ) : (
          <div className="flex max-w-[56em] flex-col gap-[1.2em]">
            {paragraphs.map((p, i) => (
              <div
                key={i}
                className="font-ui text-body leading-[2.1] tracking-jp whitespace-pre-wrap text-ink"
              >
                {p}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* 経歴 — SELECTED */}
      <Section label="経歴 — SELECTED" hideLabel>
        {biography.length === 0 ? (
          <EmptyHint>まだ経歴がありません</EmptyHint>
        ) : (
          <div className="grid grid-cols-1 font-ui text-body leading-[2.1] tracking-jp text-ink md:grid-cols-[max-content_1fr] md:gap-x-[2.5em]">
            {biography.map((b, i) => (
              <Fragment key={i}>
                <span className="mt-[.8em] font-latin font-normal tracking-latin md:mt-0">
                  {b.year ?? ""}
                </span>
                <span>{b.content}</span>
              </Fragment>
            ))}
          </div>
        )}
      </Section>

      {/* LINKS */}
      <Section label="LINKS" hideLabel>
        {links.length === 0 ? (
          <EmptyHint>まだリンクがありません</EmptyHint>
        ) : (
          <div className="flex flex-col items-start gap-[.6em] font-latin text-body font-normal tracking-latin">
            {links.map((l, i) => (
              <a
                key={i}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="relative border-b border-line pb-0.5 text-ink no-underline before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                {l.label}
              </a>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/** 円形アバター: IG 取得画像を円にクリップ。リングなし。null は空円。 */
function Avatar({ url }: { url: string | null }) {
  return (
    <div
      data-avatar=""
      className="relative size-[clamp(110px,13vw,250px)] flex-none overflow-hidden rounded-full bg-surface"
    >
      {url && (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          sizes={AVATAR_SIZES}
          className="rounded-full object-cover"
        />
      )}
    </div>
  );
}

function Section({
  label,
  children,
  className,
  hideLabel,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  /** 閲覧モードでは見出しを見せない(sr-only で残す)。編集モードでは欄の名前として見せる。 */
  hideLabel?: boolean;
}) {
  return (
    <section className={cn("mt-block", className)}>
      <Label
        as="h2"
        className={cn(
          hideLabel ? "sr-only" : "mb-[.8em] block text-body text-ink-muted",
        )}
      >
        {label}
      </Label>
      {children}
    </section>
  );
}

function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <span className="font-ui text-body text-ink-faint">{children}</span>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// 編集モード(帯 + 編集フォーム)
// ─────────────────────────────────────────────────────────────────────────

function EditingBar({
  slug,
  statement,
  biography,
  links,
  onDone,
}: {
  slug: string;
  statement: string | null;
  biography: AboutBiographyItem[];
  links: AboutLinkItem[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [stmt, setStmt] = useState(statement ?? "");
  const [bio, setBio] = useState<BioDraft[]>(() =>
    biography.map((b) => ({
      year: b.year === null ? "" : String(b.year),
      category: b.category ?? "",
      content: b.content,
    })),
  );
  const [lnk, setLnk] = useState<LinkDraft[]>(() =>
    links.map((l) => ({ label: l.label, url: l.url })),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // auth_required(編集中のセッション失効)の印。文は部品が持ち、押すとログインの画面へ移る(spec §19.6)。
  const [sessionExpired, setSessionExpired] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setFormError(null);
    setSessionExpired(false);
    setFieldErrors({});

    const result = await saveAboutEdit({
      slug,
      statement: stmt,
      biography: bio.map((b) => ({
        year: b.year.trim() === "" ? null : Number(b.year.trim()),
        category: b.category.trim() === "" ? null : b.category,
        content: b.content,
      })),
      links: lnk.map((l) => ({ label: l.label, url: l.url })),
    });

    if (result.ok) {
      onDone();
      router.refresh();
      return;
    }

    setSaving(false);
    if (result.error === "validation_failed") {
      setFieldErrors(result.fieldErrors ?? {});
      setFormError("入力内容を確認してください。");
    } else {
      // auth_required(編集中のセッション失効・稀)。独自復元はしない(§19.x L495)。
      // 押すとログインの画面へ移り、ログインし直すと About へ戻る(§19.6)。
      setSessionExpired(true);
    }
  };

  const addBio = () =>
    setBio((rows) => [...rows, { year: "", category: "", content: "" }]);
  const removeBio = (i: number) =>
    setBio((rows) => rows.filter((_, idx) => idx !== i));
  const updateBio = (i: number, patch: Partial<BioDraft>) =>
    setBio((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const addLink = () => setLnk((rows) => [...rows, { label: "", url: "" }]);
  const removeLink = (i: number) =>
    setLnk((rows) => rows.filter((_, idx) => idx !== i));
  const updateLink = (i: number, patch: Partial<LinkDraft>) =>
    setLnk((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <>
      {/* 編集モードの帯(見本): 固定したヘッダーの帯の下に sticky。四角い 1px の枠、保存は黒地。 */}
      <div className="sticky top-[var(--hdr-fixed-h,0px)] z-10 flex flex-none flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-paper px-side py-2.5 font-latin text-body font-normal tracking-latin">
        <span>編集モード</span>
        <div className="flex items-center gap-2">
          {saving ? (
            <span className="text-ink-muted">保存中…</span>
          ) : (
            <>
              <Btn
                label="取消"
                variant="hairline"
                sm
                arrow={false}
                onClick={onDone}
              />
              <Btn
                label="保存"
                variant="solid"
                sm
                arrow={false}
                onClick={handleSave}
              />
            </>
          )}
        </div>
      </div>

      {/* 編集フォーム */}
      <div className="flex-1 px-side pb-12 pt-block">
        <div className="max-w-[56em]">
          {(formError || sessionExpired) && (
            <div className="border border-error bg-error-quiet px-4 py-3 font-ui text-body tracking-jp text-error-deep">
              {sessionExpired ? <SessionExpiredMessage /> : formError}
            </div>
          )}

          {/* STATEMENT 編集 */}
          <Section label="STATEMENT" className="mt-[clamp(24px,3vw,48px)]">
            <textarea
              value={stmt}
              onChange={(e) => setStmt(e.target.value)}
              placeholder="ステートメントを入力(段落の区切りは空行)"
              rows={8}
              className="w-full resize-y border-0 border-b border-line-strong bg-transparent py-2.5 font-ui text-body leading-[2.1] tracking-jp text-ink outline-none placeholder:text-ink-faint focus:border-ink focus-visible:ring-0"
            />
          </Section>

          {/* 経歴編集 */}
          <Section label="経歴 — SELECTED">
            <div className="flex flex-col">
              {bio.map((row, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-end gap-x-3 gap-y-0 border-b border-line md:flex-nowrap md:gap-x-10"
                >
                  <div className="w-[4.5em] flex-none">
                    <EditInput
                      value={row.year}
                      onChange={(v) => updateBio(i, { year: v })}
                      placeholder="2024"
                      mono
                      error={fieldErrors[`biography.${i}.year`]}
                    />
                  </div>
                  <div className="min-w-0 flex-1 md:w-[9em] md:flex-none">
                    <EditInput
                      value={row.category}
                      onChange={(v) => updateBio(i, { category: v })}
                      placeholder="カテゴリ(任意)"
                    />
                  </div>
                  <div className="order-last basis-full md:order-none md:basis-auto md:flex-1">
                    <EditInput
                      value={row.content}
                      onChange={(v) => updateBio(i, { content: v })}
                      placeholder="内容"
                      error={fieldErrors[`biography.${i}.content`]}
                    />
                  </div>
                  <RemoveButton onClick={() => removeBio(i)} />
                </div>
              ))}
              <AddRow
                label="経歴を追加"
                onClick={addBio}
                count={bio.length}
                limit={ABOUT_LIMITS.biography}
                error={fieldErrors.biography}
              />
            </div>
          </Section>

          {/* リンク編集 */}
          <Section label="LINKS">
            <div className="flex flex-col">
              {lnk.map((row, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-end gap-x-3 border-b border-line md:flex-nowrap md:gap-x-10"
                >
                  <div className="basis-full md:w-[13em] md:flex-none md:basis-auto">
                    <EditInput
                      value={row.label}
                      onChange={(v) => updateLink(i, { label: v })}
                      placeholder="ラベル(例: Instagram)"
                      error={fieldErrors[`links.${i}.label`]}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <EditInput
                      value={row.url}
                      onChange={(v) => updateLink(i, { url: v })}
                      placeholder="https://example.com"
                      mono
                      error={fieldErrors[`links.${i}.url`]}
                    />
                  </div>
                  <RemoveButton onClick={() => removeLink(i)} />
                </div>
              ))}
              <AddRow
                label="リンクを追加"
                onClick={addLink}
                count={lnk.length}
                limit={ABOUT_LIMITS.links}
                error={fieldErrors.links}
              />
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}

function EditInput({
  value,
  onChange,
  placeholder,
  mono,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  error?: string;
}) {
  return (
    <div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          "min-h-12 w-full border-0 border-b bg-transparent text-body text-ink outline-none",
          "placeholder:text-ink-faint focus-visible:ring-0",
          mono
            ? "font-latin font-normal tracking-latin"
            : "font-ui tracking-jp",
          error ? "border-error" : "border-transparent focus:border-ink",
        )}
      />
      {error && (
        <div className="pb-1.5 font-ui text-small text-error-deep">{error}</div>
      )}
    </div>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="この行を削除"
      onClick={onClick}
      className="grid h-12 w-11 flex-none place-items-center text-name leading-none text-ink-muted hover:text-error-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      ×
    </button>
  );
}

/** 追加ボタン + 「n/上限」+ 件数超過のエラー。上限以上でボタンを無効にする。 */
function AddRow({
  label,
  onClick,
  count,
  limit,
  error,
}: {
  label: string;
  onClick: () => void;
  count: number;
  limit: number;
  error?: string;
}) {
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      <div className="flex items-center gap-[1.6em]">
        <AddButton label={label} onClick={onClick} disabled={count >= limit} />
        <span
          className={cn(
            "font-latin font-normal tracking-latin tabular-nums",
            count > limit ? "text-error-deep" : "text-ink-muted",
          )}
        >
          {count}/{limit}
        </span>
      </div>
      {error && (
        <div
          role="alert"
          className="ml-[0.5em] border border-error bg-error-quiet px-3.5 py-2.5 font-ui text-body font-normal leading-[1.7] text-error-deep"
        >
          {error}
        </div>
      )}
    </div>
  );
}

function AddButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group inline-flex min-h-11 items-center font-latin text-body font-normal tracking-latin text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:text-ink-faint"
    >
      <span className="border-b border-current py-1.5">+ {label}</span>
    </button>
  );
}
