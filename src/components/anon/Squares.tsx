// anon/Squares.tsx — 画面の端に付ける緑の四角の飾り。
// 並びは 1 つ(左の端に付ける向き)で、ほかの端には、同じ並びを 90 度ずつ回して付ける。
// 位置は使う側の className で決める。pure-display → 'use client' 不要。

import { cn } from "@/lib/utils";

const FILL = {
  1: "fill-moss-1",
  2: "fill-moss-2",
  3: "fill-moss-3",
  4: "fill-moss-4",
} as const;

/** 左の端から数えた列・上から数えた行・色の番号。 */
const CELLS: ReadonlyArray<readonly [col: number, row: number, color: keyof typeof FILL]> = [
  [0, 0, 1],
  [0, 1, 2], [1, 1, 3], [4, 1, 2],
  [0, 2, 3], [1, 2, 4], [2, 2, 1], [3, 2, 4],
  [0, 3, 1], [1, 3, 2], [2, 3, 3], [5, 3, 4],
  [0, 4, 4], [1, 4, 3], [3, 4, 1],
  [0, 5, 2],
  [0, 7, 1],
];
/** 端からの奥行きの升の数・端に沿った長さの升の数。 */
const DEPTH = 6;
const LENGTH = 8;

type Edge = "left" | "top" | "right" | "bottom";

const PLACE: Record<Edge, (col: number, row: number) => readonly [x: number, y: number]> = {
  left: (col, row) => [col, row],
  top: (col, row) => [LENGTH - 1 - row, col],
  right: (col, row) => [DEPTH - 1 - col, LENGTH - 1 - row],
  bottom: (col, row) => [row, DEPTH - 1 - col],
};

// 1 升 = clamp(8px, 1.69vw, 32.42px)(1920 幅で 32.42px)。
const UPRIGHT = "h-[calc(8*clamp(8px,1.69vw,32.42px))] w-[calc(6*clamp(8px,1.69vw,32.42px))]";
const SIDEWAYS = "h-[calc(6*clamp(8px,1.69vw,32.42px))] w-[calc(8*clamp(8px,1.69vw,32.42px))]";

export function Squares({ edge, className }: { edge: Edge; className?: string }) {
  const upright = edge === "left" || edge === "right";
  return (
    <svg
      viewBox={upright ? `0 0 ${DEPTH} ${LENGTH}` : `0 0 ${LENGTH} ${DEPTH}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      className={cn("pointer-events-none", upright ? UPRIGHT : SIDEWAYS, className)}
    >
      {CELLS.map(([col, row, color]) => {
        const [x, y] = PLACE[edge](col, row);
        return <rect key={`${col}-${row}`} x={x} y={y} width="1" height="1" className={FILL[color]} />;
      })}
    </svg>
  );
}
