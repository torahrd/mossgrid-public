import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * 作品の画像・動画と about の丸い画像を包む箱。ドラッグ・右クリック・長押しで簡単に保存できないようにする(正本 = 仕様 §20.4)。
 * CSS は `globals.css` の `.media-box`。画像は箱の直下に置く(`.media-box > img` が画像を操作の的から外す)。
 * 画像には `draggable={false}` も付ける。iPhone で長押ししたまま動かした時に画像が持ち上がるかを確かめられていないので、重ねて防ぐ。
 * 右クリックの抑止は箱にだけ掛ける。損: 広く掛けると、本文や余白のメニューまで出なくなる。
 */
export function MediaBox({ className, ...rest }: Omit<ComponentProps<"div">, "onContextMenu">) {
  return <div {...rest} className={cn("media-box", className)} onContextMenu={(e) => e.preventDefault()} />;
}
