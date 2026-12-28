"use client";

// portfolio/workspace/OwnerWorkspace.tsx — 作家画面(spec §19.3 / §20)。本人が自分のページを開くと、これだけが出る。
//
// - 左 = 訪問者のページを、同じサイトの枠(`?preview=1`)で開いた物。右 = 編集の枠(知らせ・タブ・中身)。
// - 幅 840px 未満は、上の帯の「プレビュー」「編集」で片方ずつ出す。
// - 左右をそろえる規則は `use-preview-frame.ts`、離れる前の窓は `use-leave-guard.ts`、about の値と保存は
//   `use-about-draft.ts`。どれも 1 か所だけが値を持ち、この部品がつなぐ。
// - この画面の文書は送らない(左は枠の中、右は枠の中だけが送れる)。
// hook を呼ぶ順(枠 → 離れる前の窓)は変えない: 窓の「戻す所」は、枠が親の URL を合わせた後に覚える。

import { unstable_rethrow } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { flushSync } from "react-dom";

import type { IgButtonControl } from "@/components/anon/IgButton";
import { Btn, PILL_XS, Toast } from "@/components/hf";
import { HeaderIconButton } from "@/components/portfolio/HeaderIconButton";
import { OwnerMenu, type OwnerMenuModal } from "@/components/portfolio/OwnerMenu";
import { OwnerNotices } from "@/components/portfolio/OwnerNotices";
import type { OwnerWorkspaceData } from "@/lib/portfolio/load-owner-settings";
import { PAGES, hrefOf, type Page } from "@/lib/portfolio/pages";
import type { LoginState, OwnerNotice, OwnerNoticeKind } from "@/lib/portfolio/preview-message";
import { SHARE_COPY } from "@/lib/portfolio/share-copy";
import { signInWithInstagram } from "@/lib/server-actions/auth";
import { dismissRestoreNotice } from "@/lib/server-actions/owner";
import { cn } from "@/lib/utils";

import { AboutPanel } from "./AboutPanel";
import { ContactPanel, type ContactSettings } from "./ContactPanel";
import { LeaveDialog } from "./LeaveDialog";
import { useAboutDraft } from "./use-about-draft";
import { useDepart, useLeaveGuard, type AskLeave } from "./use-leave-guard";
import { usePreviewFrame } from "./use-preview-frame";

interface OwnerWorkspaceProps extends OwnerWorkspaceData {
  slug: string;
  /** 退会の再確認が失敗して戻ったか。 */
  deletionReauthFailed: boolean;
}

type Side = "preview" | "edit";
const SIDES: readonly (readonly [Side, string])[] = [
  ["preview", "プレビュー"],
  ["edit", "編集"],
];

/** 知らせ(Toast)が消えるまでの時間。 */
const TOAST_MS = 2400;

/** 片方ずつ出す幅か(下の class の 840px と同じ値)。 */
const NARROW = "(width < 840px)";
const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export function OwnerWorkspace({
  slug,
  settings,
  accountNotice,
  about: savedAbout,
  deletionReauthFailed,
}: OwnerWorkspaceProps) {
  const about = useAboutDraft(slug, savedAbout);
  const [contact, setContact] = useState<ContactSettings>({
    emailMasked: settings.contactEmailMasked,
    enabled: settings.contactEnabled,
    blocked: settings.contactDeliveryBlocked,
  });
  /** × で消した知らせ(この画面を開いている間だけ。両側で 1 つ)。 */
  const [closed, setClosed] = useState<readonly OwnerNoticeKind[]>([]);
  const [login, setLogin] = useState<LoginState>("idle");
  const [side, setSide] = useState<Side>("preview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuModal, setMenuModal] = useState<OwnerMenuModal | null>(deletionReauthFailed ? "delete" : null);
  const { toast, showToast } = useToast();
  const narrow = useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );

  const { leaving, depart } = useDepart();

  // どのタブで出すか: 連絡先メールはどのタブでも。許可の取り消しと、復元の後は gallery の時だけ。
  const noticesOn = (page: Page): OwnerNotice[] => {
    const all: OwnerNotice[] = [];
    if (contact.blocked) all.push({ kind: "delivery" });
    if (accountNotice !== null && accountNotice.kind !== "reauth_required" && page === "gallery") {
      all.push(accountNotice);
    }
    return all.filter((notice) => !closed.includes(notice.kind));
  };

  const dismiss = (kind: OwnerNoticeKind) => {
    setClosed((kinds) => [...kinds, kind]);
    // 復元の後の知らせだけは、消した事を保存する(次に開いてもう出ない)。保存できなければ、次に開いた時にまた出る。
    if (kind === "restored") void dismissRestoreNotice().catch(() => {});
  };

  // useTransition の物を使う: 単体の startTransition だと、成功の移り(例外で来る)を Next がもう一度始め、
  // Instagram の URL への余分な通信が CSP に止められる。
  const [, startLoginMove] = useTransition();
  const startLogin = () => {
    if (login === "pending") return;
    ask((back) => {
      setLogin("pending");
      startLoginMove(async () => {
        try {
          // 成功時は Action 内 redirect が遷移を起こすため、ここへは戻らない。
          await signInWithInstagram();
        } catch (e) {
          unstable_rethrow(e); // 成功の移り(redirect)も例外で来る。
        }
        setLogin("failed");
        back();
      });
    });
  };
  useEffect(() => {
    // Instagram から「戻る」で、画面がそのまま戻った時。
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLogin("idle");
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const { at, go, frameKey, frameProps } = usePreviewFrame({
    slug,
    // 知らせは、片方ずつ出す幅の時だけ「プレビュー」の側にも出す。
    state: (page) => ({
      about: about.draft,
      contactOpen: contact.enabled && !contact.blocked,
      notices: narrow ? noticesOn(page) : [],
      login,
    }),
    hold: about.saving || leaving,
    onAsk: (message) => (message.mg === "login" ? startLogin() : dismiss(message.kind)),
  });
  const guard = useLeaveGuard({ slug, dirty: about.dirty, depart });
  const ask: AskLeave = guard.ask;
  const { leave, setLeave } = guard;

  const name = about.base.displayNameEn.trim() || about.base.displayName.trim();
  // ブラウザのタブの題も、今のページと保存済みの名前に合わせる(親の Next は replaceState で題を替えない)。
  const title = SHARE_COPY.title(at.page, name);
  useDocumentTitle(title);

  const control: IgButtonControl = {
    pending: login === "pending",
    failed: login === "failed",
    onClick: startLogin,
  };
  const tabs = useRef<HTMLElement>(null);

  const saveAndLeave = () => {
    if (leave === null) return;
    about.startSave(async () => {
      const saved = await about.save();
      flushSync(() => setLeave(null));
      if (saved) {
        depart(leave.run);
        return;
      }
      // 失敗の文が見える所へ移る。下のメニューや窓が残ると、文が隠れる。
      setMenuOpen(false);
      setMenuModal(null);
      setSide("edit");
      go("about");
    });
  };
  const leaveWithoutSaving = () => {
    if (leave === null) return;
    const typed = about.draft;
    flushSync(() => {
      about.setDraft(about.base);
      setLeave(null);
    });
    depart(leave.run, () => about.setDraft(typed));
  };

  return (
    <div
      data-owner-workspace=""
      data-side={side}
      className={cn(
        "group grid h-dvh w-full overflow-hidden bg-paper",
        "grid-cols-[minmax(0,1fr)] grid-rows-[52px_minmax(0,1fr)]",
        "min-[840px]:grid-cols-[minmax(0,1fr)_max(340px,32%)]",
      )}
    >
      <h1 className="sr-only">{name}</h1>

      {/* 上の帯: スマホは「プレビュー」「編集」と三本線、広い幅は右の枠の上の三本線だけ。 */}
      <div
        className={cn(
          "flex items-center justify-between border-b border-line bg-paper pr-2.25 pl-5",
          "min-[840px]:col-start-2 min-[840px]:justify-end min-[840px]:border-0 min-[840px]:bg-sunk",
          "min-[1250px]:pr-5.75",
        )}
      >
        <div className="flex items-center gap-1.5 min-[840px]:hidden">
          {SIDES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={side === key}
              onClick={() => setSide(key)}
              className={cn(
                PILL_XS,
                "rounded-full font-latin",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                side === key ? "bg-button text-paper" : "text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <HeaderIconButton
          label="メニューを開く"
          onClick={() => setMenuOpen(true)}
          className="flex-col gap-1.5"
        >
          {[0, 1, 2].map((i) => (
            <span key={i} className="block h-px w-[22px] bg-ink" />
          ))}
        </HeaderIconButton>
      </div>

      {/* 左(スマホは「プレビュー」の側)。`display: none` にしない: 枠の送り位置と開いた作品が消える。 */}
      <div
        className={cn(
          "col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col group-data-[side=edit]:invisible",
          "min-[840px]:row-span-2 min-[840px]:row-start-1 min-[840px]:px-8 min-[840px]:pt-5 min-[840px]:pb-8",
          "min-[840px]:group-data-[side=edit]:visible",
        )}
      >
        <p className="hidden pb-3.5 text-center font-latin text-[19px] leading-[1.7] font-normal tracking-name min-[840px]:block">
          Preview
        </p>
        <PreviewBox>
          <iframe key={frameKey} title="Preview" className="owner-preview-frame" {...frameProps} />
        </PreviewBox>
      </div>

      {/* 右(スマホは「編集」の側)。タブの行だけは、送っても上に残る。 */}
      <div
        className={cn(
          "col-start-1 row-start-2 min-h-0 min-w-0 overflow-y-auto bg-sunk px-5 pb-12 group-data-[side=preview]:invisible",
          "min-[840px]:col-start-2 min-[840px]:group-data-[side=preview]:visible min-[1250px]:px-8.5",
        )}
      >
        <div className="pt-4 empty:hidden min-[840px]:pt-0 min-[840px]:pb-2">
          <OwnerNotices
            notices={noticesOn(at.under)}
            place="panel"
            login={control}
            onDismiss={dismiss}
            focusNav={() =>
              tabs.current
                ?.querySelector<HTMLElement>("[aria-current=page]")
                ?.focus({ preventScroll: true })
            }
          />
        </div>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-sunk py-2 min-[840px]:pt-0">
          <nav
            ref={tabs}
            aria-label="編集するページ"
            className={cn(
              "flex min-h-11 items-center gap-[min(18px,4.4vw)] font-latin text-[14px] font-normal tracking-latin",
              "min-[1250px]:gap-5.5 min-[1250px]:text-[16px]",
            )}
          >
            {PAGES.map((page) => (
              <a
                key={page}
                href={hrefOf(slug, page)}
                aria-current={at.under === page ? "page" : undefined}
                onClick={(event) => {
                  if (opensElsewhere(event)) return;
                  event.preventDefault();
                  go(page);
                }}
                className={cn(
                  "relative border-b py-1 no-underline before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']",
                  "hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                  at.under === page ? "border-ink" : "border-transparent",
                )}
              >
                {page}
              </a>
            ))}
          </nav>
          {at.under === "about" && (
            <Btn
              label={about.saving ? "保存中…" : "保存"}
              size="xs"
              className="flex-none"
              disabled={!about.dirty || about.saving}
              onClick={() => about.startSave(async () => void (await about.save()))}
            />
          )}
        </div>
        <div className="pt-3">
          {at.under === "about" && (
            <AboutPanel draft={about.draft} onChange={about.setDraft} problem={about.problem} />
          )}
          {at.under === "contact" && (
            <ContactPanel
              contact={contact}
              onChange={(patch) => setContact((now) => ({ ...now, ...patch }))}
              onToast={showToast}
            />
          )}
        </div>
      </div>

      <OwnerMenu
        slug={slug}
        publicHost={settings.publicHost}
        deletionReauthFailed={deletionReauthFailed}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        modal={menuModal}
        onModalChange={setMenuModal}
        onToast={showToast}
        guard={ask}
      />
      {leave !== null && (
        <LeaveDialog
          saving={about.saving}
          onSave={saveAndLeave}
          onSkip={leaveWithoutSaving}
          onStay={() => setLeave(null)}
        />
      )}
      {/* 包みを足さない: 三本線を開いた時の inert の免除は、根の直接の子の live region だけに効く(inert-scope.ts)。 */}
      {toast !== null && <Toast fixed>{toast}</Toast>}
    </div>
  );
}

/** 新しいタブで開くなど、ブラウザに任せる押し方か。 */
const opensElsewhere = (event: MouseEvent) =>
  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/** 枠の箱。広い幅では、画面の幅(100vw)で描いた枠を、箱の幅に縮めて見せる(寸法は globals.css の `.owner-preview-*`)。 */
function PreviewBox({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const measure = () => setScale(element.clientWidth / window.innerWidth);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(element);
    return () => seen.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="owner-preview-box"
      style={scale === null ? undefined : ({ "--preview-scale": scale } as CSSProperties)}
    >
      {children}
    </div>
  );
}

function useToast() {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const showToast = (message: string) => {
    setToast(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), TOAST_MS);
  };
  return { toast, showToast };
}

function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
