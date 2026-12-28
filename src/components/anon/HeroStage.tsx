"use client";

// anon/HeroStage.tsx — トップページの見出しの下の、操作に連動する 3D の枠。
//
// 初めは止めた絵(<picture>)で、3D の本体は stage/main.js が後から読んで上に重ねる。
// 「動きを減らす」の設定の人と、3D が使えない時は、止めた絵のまま。画面の外では止まる。
// 700px は 3D の形が切り替わる幅で、この枠だけの例外(spec §20.1b)。

import { useEffect, useRef } from "react";

import { STAGE_FILES, STILL_SQUARE_SRC, STILL_WIDE_SRC } from "./stage/files";
import { mount } from "./stage/main";

export function HeroStage() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const stage = mount(ref.current, { files: STAGE_FILES });
    return () => stage.destroy();
  }, []);

  return (
    <div
      ref={ref}
      role="img"
      aria-label="スマホの Instagram に写真を置くと、隣のサイトの先頭にも同じ写真が並ぶ様子"
      className="relative mx-auto aspect-square w-full max-w-[1920px] overflow-hidden min-[701px]:aspect-[2/1]"
    >
      <picture>
        <source media="(max-width: 700px)" srcSet={STILL_SQUARE_SRC} />
        <img
          data-still
          src={STILL_WIDE_SRC}
          alt=""
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover"
        />
      </picture>
    </div>
  );
}
