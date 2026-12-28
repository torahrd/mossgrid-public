"use client";

// anon/LoopVideo.tsx — 音の無い、短い繰り返しの動画。
//
// 画面に入ったら始め、出たら止める。「動きを減らす」の設定の人には自分からは始めない(poster が止めた絵)。
// 全面が 1 つのボタンで、押すと止まり、もう一度押すと動く
// (自動で始まり 5 秒を超えて動く物には止める手段が要る。WCAG 2.2 の 2.2.2)。
// 自動の再生が断られた時(省電力のスマホなど)は、poster のまま残る。

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

interface LoopVideoProps {
  src: string;
  /** 動く前と、動かせない時に出す止めた絵。 */
  poster: string;
  /** 動画に写っている物の名前。 */
  label: string;
  /** 外の枠の大きさと位置。 */
  className?: string;
}

function play(video: HTMLVideoElement) {
  // 断られた時は poster のまま。再生の前に離れた時の中断もここに来る。
  video.play().catch(() => {});
}

export function LoopVideo({ src, poster, label, className }: LoopVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  /** 動かしたいか。見えている間だけ、これに従って動かす。 */
  const wanted = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    wanted.current = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.at(-1)?.isIntersecting ?? false;
      if (!visible) video.pause();
      else if (wanted.current) play(video);
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const onClick = () => {
    const video = videoRef.current;
    if (!video) return;
    wanted.current = video.paused;
    if (video.paused) play(video);
    else video.pause();
  };

  return (
    <div className={cn("relative", className)}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        aria-label={label}
        muted
        loop
        playsInline
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="block size-full"
      />
      <button
        type="button"
        onClick={onClick}
        aria-label={playing ? "動画を止める" : "動画を動かす"}
        className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      />
    </div>
  );
}
