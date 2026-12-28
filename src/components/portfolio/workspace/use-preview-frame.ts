"use client";

// portfolio/workspace/use-preview-frame.ts — 作家画面の左の枠と右のタブをそろえる仕組み(親の側)。
//
// 規則は 2 つだけ:
// 1. 映す: 右のタブの下線・右の中身・親の URL は、枠の並びの「下線が今ある所」(枠が `at` で知らせる)を映すだけ。
// 2. 押す: 右のタブを押す事は、枠の中の同じリンクを押す事と同じ。枠が押せない時(準備の前・読み直しの途中)は、
//    枠をその行き先で作り直す(key を替える。古い枠の知らせは `event.source` で捨てる)。
// 履歴を積むのは枠の中のリンクだけなので、戻る・進む・作品の開閉は訪問者のページと同じに動く。
// 親から枠へは、今の値を毎回全部送る(値が変わった時と、`at` を受けるたび)。送った事の記録は持たない。

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { hrefOf, pageOf, type Page } from "@/lib/portfolio/pages";
import {
  parseToParent,
  type PreviewAt,
  type PreviewState,
  type ToFrame,
  type ToParent,
} from "@/lib/portfolio/preview-message";

export function usePreviewFrame({
  slug,
  state,
  hold,
  onAsk,
}: {
  slug: string;
  /** 枠へ送る今の値(下線のあるページで、出す知らせが変わる)。 */
  state: (under: Page) => PreviewState;
  /** 保存の間と、離れ始めた後。親の URL を合わせない(途中の replaceState で、Next が Server Action の答えと移りを捨てる)。 */
  hold: boolean;
  /** 枠の中で押された物(ログインし直す・知らせの ×)。 */
  onAsk: (message: Exclude<ToParent, { mg: "at" }>) => void;
}) {
  const start = pageOf(slug, usePathname()) ?? "gallery";
  const frame = useRef<HTMLIFrameElement>(null);
  /** 枠の作り直しの番号と、開く行き先。 */
  const [src, setSrc] = useState({ n: 0, page: start });
  const [at, setAt] = useState<PreviewAt>({ page: start, under: start, live: false });

  const send = (message: ToFrame) =>
    frame.current?.contentWindow?.postMessage(message, window.location.origin);

  const onAskRef = useRef(onAsk);
  useEffect(() => {
    onAskRef.current = onAsk;
  });

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const message = parseToParent(event.data);
      if (message === null) return;
      if (message.mg === "at") setAt({ page: message.page, under: message.under, live: message.live });
      else onAskRef.current(message);
    };
    window.addEventListener("message", onMessage);
    // 受け口を置いた直後: 枠が先に動き出していると、最初の `at` は落ちている。
    // `beforeunload` の後(離れなかった時だけ走る): Firefox は枠にも `beforeunload` を送るので、枠を押せる状態に戻す。
    const hello = () => send({ mg: "hello" });
    const helloLater = () => {
      setTimeout(hello, 0);
    };
    hello();
    window.addEventListener("beforeunload", helloLater);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("beforeunload", helloLater);
    };
  }, []);

  // `at` も条件に入れる: 枠が作り直された・読み直した後に、今の値を送り直すため。
  // state は呼ぶ側が毎回作り直すので、中身の字で比べる。
  const stateText = JSON.stringify(state(at.under));
  useEffect(() => {
    send({ mg: "state", state: JSON.parse(stateText) as PreviewState });
  }, [stateText, at]);

  // 親の URL を枠の居る所に合わせる(履歴は積まない)。今の URL がこの作家の 3 ページの時だけ: 無いと、「戻る」で前の
  // ページへ移っている間に枠が着いた時、前のページに作家画面の URL が付く。
  const syncUrl = useCallback(() => {
    const to = hrefOf(slug, at.page);
    if (pageOf(slug, window.location.pathname) !== null && window.location.pathname !== to) {
      window.history.replaceState(null, "", to);
    }
  }, [slug, at.page]);
  useEffect(() => {
    if (!hold) syncUrl();
  }, [at, hold, syncUrl]);

  const go = (page: Page) => {
    const link = at.live
      ? frame.current?.contentDocument?.querySelector<HTMLElement>(`#portfolio-nav [data-page-link=${page}]`)
      : null;
    if (link) {
      link.click();
      return;
    }
    setSrc((s) => ({ n: s.n + 1, page }));
    setAt({ page, under: page, live: false });
  };

  return {
    at,
    go,
    /** iframe に渡す物(key は React の決まりで別に渡す)。 */
    frameKey: src.n,
    frameProps: { ref: frame, src: `${hrefOf(slug, src.page)}?preview=1` },
  };
}
