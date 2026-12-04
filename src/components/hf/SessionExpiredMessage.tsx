"use client";

// hf/SessionExpiredMessage.tsx — 本人の画面と窓で、操作の時にログインが切れていた(`auth_required`)ときの文。
//
// 「セッションが切れました。」+ リンク「もう一度ログインしてください。」(後ろの文だけが下線つきのリンク)。
// 押すと `/login?next=<今の path>` へ移る(ログインし直すと元の画面へ戻る。spec §19.6・§4 Step7)。
// 自動では移らない(押すまで窓の入力は残る)。
//
// 呼ぶ側は、今の誤りの枠(role・class はそのまま。文の色は赤)の中にこの部品を置く。色は周りの文の色を継ぐ。
// 窓・本人の画面は 7 か所(UrlModal・NameEnModal・ContactModal・DeleteModal・SetupForm(2)・AboutView)が同じ部品を使う。
//
// リンクの当たり判定: 文字の高さだけだと 44px に足りないので、::before で上下に広げる。広げた分が
// すぐ下のボタンに重ならないよう、呼ぶ側の誤りの枠とボタンの間(24px)の内に収める(e2e S-5 で測る)。

import Link from "next/link";
import { usePathname } from "next/navigation";

import { sanitizeNext } from "@/lib/auth/auth-flow";

/** 今の path から、ログインの画面の行き先を作る。安全な absolute path でなければ next なし。 */
export function loginHrefFor(pathname: string | null): string {
  const safe = sanitizeNext(pathname);
  return safe === null ? "/login" : `/login?next=${encodeURIComponent(safe)}`;
}

export function SessionExpiredMessage() {
  const pathname = usePathname();
  return (
    <>
      セッションが切れました。
      <Link
        href={loginHrefFor(pathname)}
        className="relative underline underline-offset-[3px] before:absolute before:inset-x-0 before:-inset-y-3 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        もう一度ログインしてください。
      </Link>
    </>
  );
}
