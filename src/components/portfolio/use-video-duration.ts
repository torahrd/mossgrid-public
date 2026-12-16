"use client";

// portfolio/use-video-duration.ts — 一覧の動画の印(B 再生時間)のための、再生時間の取得。
//
// 取り方(案 A):
//   · IG API は再生時間を返さないので、ブラウザが動画のメタデータだけを読む。
//   · DOM に付けない <video preload="metadata" muted> に src を入れ、`loadedmetadata`
//     の `duration` を読む。crossOrigin は付けない(長さは CORS なしで読める)。
//   · タイルが画面の近く(IntersectionObserver・rootMargin 200px)に来てから始める。
//     損: 読み込んだ作品の全部(続きを足すたびに増える。1 万件まで)で始めると、動画の数だけ通信が一度に走る。
//   · 終わったら(成功・失敗・後片付けのどれでも)src を外して load() を呼び、読み込みを止める。
//     損: preload は hint なので、止めないとブラウザが本体を読み続ける。
//   · 読み先は IG API が返した URL だけで、CSP の media-src の外へは出られない。サーバ発信なし。
//   · 失敗した後は、同じ URL のあいだ読み直さない(交差の監視は最初の交差で外す)。
//   · IntersectionObserver が無い環境では読まない(▶ に倒れる)。
//   · iOS Safari で、操作なしに DOM に付けない要素で長さが取れるかは未測定(spec §20.2)。

import { useEffect, useState, type RefObject } from "react";

const ROOT_MARGIN = "200px";

/**
 * @param videoUrl カバーが動画のときの再生 URL。null(著作権音源など)なら読まない。
 * @param targetRef 画面の近くに来たかを見る要素(タイルの箱)。
 * @returns 長さ(秒)。まだ・失敗・URL なしは null(呼び出し側は ▶ を出す)。
 */
export function useVideoDuration(
  videoUrl: string | null,
  targetRef: RefObject<Element | null>,
): number | null {
  const [result, setResult] = useState<{ url: string; sec: number } | null>(
    null,
  );
  useEffect(() => {
    const target = targetRef.current;
    if (videoUrl === null || target === null) return;
    if (typeof IntersectionObserver === "undefined") return;

    let video: HTMLVideoElement | null = null;

    const release = () => {
      if (video === null) return;
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      video.load();
      video = null;
    };
    const onLoaded = () => {
      if (video === null) return;
      const sec = video.duration;
      release();
      setResult({ url: videoUrl, sec });
    };
    const onError = () => {
      release();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (video !== null) return;
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const v = document.createElement("video");
        v.preload = "metadata";
        v.muted = true;
        v.addEventListener("loadedmetadata", onLoaded);
        v.addEventListener("error", onError);
        video = v;
        v.src = videoUrl;
      },
      { rootMargin: ROOT_MARGIN },
    );
    observer.observe(target);

    return () => {
      observer.disconnect();
      // まだ読み終えていなければ止める。損: gallery から別のページへ移った後も、
      // DOM に付けない要素が読み続ける。
      release();
    };
  }, [videoUrl, targetRef]);

  return result !== null && result.url === videoUrl ? result.sec : null;
}
