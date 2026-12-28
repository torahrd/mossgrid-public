"use client";

// portfolio/owner/DeleteModal.tsx — 本人メニュー「アカウントを削除」モーダル(B9、spec §8 / §19.5 / §19.6)。
//
// 退会は「Instagram での再ログイン」で確認する。
// メールの登録も確認コードも要らない。ステップは警告の 1 段だけ:
//  - 「Instagram で確認して削除」→ セッションの確かめ(checkAccountDeletionSession)→ フォームの POST
//    (/auth/account-deletion/start。Route Handler の 303)→ IG の認可画面へ(パスワードを再入力させる)。
//    認可 URL を Server Action の応答(= ページの JS)に渡さない。
//  - IG から戻ると /auth/callback が本人確認を検証して削除し、LP へトースト付きで戻す。
//  - 押した時に、離れる前の窓(`guard`)を通す(保存していない変更がある時だけ聞く)。
//  - 失敗(取り消し・別のアカウント・時間切れ・開始の失敗)は、このモーダルを開いた状態で戻り、エラー枠に出す。

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { IgGlyph } from "@/components/anon/icons";
import { Btn, Modal, SessionExpiredMessage } from "@/components/hf";
import type { AskLeave } from "@/components/portfolio/workspace/use-leave-guard";
import { checkAccountDeletionSession } from "@/lib/server-actions/owner";

interface DeleteModalProps {
  /** 再確認の戻りで失敗したか(layout が cookie `account-deletion-reauth-failed` から渡す)。 */
  reauthFailed?: boolean;
  /** モーダルを閉じる(キャンセル)。 */
  onClose: () => void;
  /** 離れる前に聞く口。画面に残る枝では、渡された `back` を呼ぶ。 */
  guard: AskLeave;
}

/** 退会の再確認の失敗の文言。 */
const REAUTH_FAILED_MESSAGE = "本人確認ができませんでした。もう一度お試しください。";

export function DeleteModal({ reauthFailed = false, onClose, guard }: DeleteModalProps) {
  const [error, setError] = useState<string | null>(reauthFailed ? REAUTH_FAILED_MESSAGE : null);
  // セッション切れ(auth_required)の印。文は部品が持ち、押すとログインの画面へ移る。
  const [sessionExpired, setSessionExpired] = useState(false);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // 二度目の押下を捨てるフラグ(Btn に disabled を渡さない = 見た目を変えないため)。
  const submittedRef = useRef(false);
  const pathname = usePathname();

  // bfcache で戻ったとき(IG から戻る・戻るボタン)は、押下中の状態を戻す。
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        submittedRef.current = false;
        setPending(false);
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // 「Instagram で確認して削除」: セッションを確かめてからフォームを送る(成功時は 303 で IG へ移り復帰しない)。
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittedRef.current) return;
    guard((back) => {
      submittedRef.current = true;
      setError(null);
      setSessionExpired(false);
      setPending(true);
      const stay = (show: () => void) => {
        submittedRef.current = false;
        setPending(false);
        show();
        back();
      };
      void (async () => {
        try {
          const result = await checkAccountDeletionSession();
          if (result.ok) formRef.current?.submit(); // onSubmit を通さない送信
          else stay(() => setSessionExpired(true));
        } catch {
          stay(() => setError(REAUTH_FAILED_MESSAGE));
        }
      })();
    });
  };

  return (
    <Modal title="アカウントを削除" steps={0} onClose={onClose}>
      <div className="flex flex-col gap-5">
        {/* 不可逆操作の警告。装飾のアクセントではなく --state-error(vermilion)。 */}
        <div className="border border-error bg-error-quiet p-4">
          <div className="mb-2 font-ui text-body text-ink">
            この操作は取り消せません
          </div>
          <div className="font-ui text-small leading-[1.85] text-ink">
            アカウントと公開ポートフォリオは即時に削除されます。元に戻すことはできません。
          </div>
        </div>
        {(error || sessionExpired) && (
          <ModalError>{sessionExpired ? <SessionExpiredMessage /> : error}</ModalError>
        )}
        <form ref={formRef} method="post" action="/auth/account-deletion/start" onSubmit={onSubmit}>
          <input type="hidden" name="return_to" value={pathname ?? "/"} />
          <Btn
            label={pending ? "送信しています…" : "Instagram で確認して削除"}
            icon={<IgGlyph size={18} />}
            full
            type="submit"
          />
        </form>
      </div>
    </Modal>
  );
}

/** インラインのエラー文言(brass-deep)。 */
function ModalError({ children }: { children: React.ReactNode }) {
  return (
    <div
      // 同一モーダル内で後から現れるエラーなので live region で読み上げる。
      role="alert"
      className="font-ui text-small leading-[1.7] text-error-deep"
    >
      {children}
    </div>
  );
}
