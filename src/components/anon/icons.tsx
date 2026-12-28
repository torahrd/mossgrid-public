// anon/icons.tsx — anon の画面と退会のモーダルで使う SVG(server でも client でも使える。server-only の物を入れない)。
// pure-display・state/handler なし → 'use client' 不要。

import { cn } from "@/lib/utils";

/**
 * Instagram の公式グリフ。
 * 出所: Meta Brand Resource Center の Instagram「Logo pack」の Instagram_Glyph_Black.svg
 * (sha256 a036f8197b3856b02d1e236e08dd1b50a4ed68cb148686beb274eabf29794d51)。
 * viewBox・path の d・transform は素材のまま(指針「DON'T alter or reshape the glyph」)。
 * 塗りだけを currentColor にし、ボタンの地に合わせて黒か白で出す(指針「We recommend showing
 * the glyph in black or white」。Instagram_Glyph_White.svg も同じ path で塗りが白なだけ)。
 * ボタンには色の無いアイコンを付ける。
 */
export function IgGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1000 1000"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M295.42,6c-53.2,2.51-89.53,11-121.29,23.48-32.87,12.81-60.73,30-88.45,57.82S40.89,143,28.17,175.92c-12.31,31.83-20.65,68.19-23,121.42S2.3,367.68,2.56,503.46,3.42,656.26,6,709.6c2.54,53.19,11,89.51,23.48,121.28,12.83,32.87,30,60.72,57.83,88.45S143,964.09,176,976.83c31.8,12.29,68.17,20.67,121.39,23s70.35,2.87,206.09,2.61,152.83-.86,206.16-3.39S799.1,988,830.88,975.58c32.87-12.86,60.74-30,88.45-57.84S964.1,862,976.81,829.06c12.32-31.8,20.69-68.17,23-121.35,2.33-53.37,2.88-70.41,2.62-206.17s-.87-152.78-3.4-206.1-11-89.53-23.47-121.32c-12.85-32.87-30-60.7-57.82-88.45S862,40.87,829.07,28.19c-31.82-12.31-68.17-20.7-121.39-23S637.33,2.3,501.54,2.56,348.75,3.4,295.42,6m5.84,903.88c-48.75-2.12-75.22-10.22-92.86-17-23.36-9-40-19.88-57.58-37.29s-28.38-34.11-37.5-57.42c-6.85-17.64-15.1-44.08-17.38-92.83-2.48-52.69-3-68.51-3.29-202s.22-149.29,2.53-202c2.08-48.71,10.23-75.21,17-92.84,9-23.39,19.84-40,37.29-57.57s34.1-28.39,57.43-37.51c17.62-6.88,44.06-15.06,92.79-17.38,52.73-2.5,68.53-3,202-3.29s149.31.21,202.06,2.53c48.71,2.12,75.22,10.19,92.83,17,23.37,9,40,19.81,57.57,37.29s28.4,34.07,37.52,57.45c6.89,17.57,15.07,44,17.37,92.76,2.51,52.73,3.08,68.54,3.32,202s-.23,149.31-2.54,202c-2.13,48.75-10.21,75.23-17,92.89-9,23.35-19.85,40-37.31,57.56s-34.09,28.38-57.43,37.5c-17.6,6.87-44.07,15.07-92.76,17.39-52.73,2.48-68.53,3-202.05,3.29s-149.27-.25-202-2.53m407.6-674.61a60,60,0,1,0,59.88-60.1,60,60,0,0,0-59.88,60.1M245.77,503c.28,141.8,115.44,256.49,257.21,256.22S759.52,643.8,759.25,502,643.79,245.48,502,245.76,245.5,361.22,245.77,503m90.06-.18a166.67,166.67,0,1,1,167,166.34,166.65,166.65,0,0,1-167-166.34"
        transform="translate(-2.5 -2.5)"
      />
    </svg>
  );
}

/** 緑の丸の中の犬の印。形は design/brand/mark.svg(地の四角は外す)。大きさは使う側の className。 */
export function MarkBadge({ className }: { className?: string }) {
  return (
    <svg viewBox="109.4 0 862 862" aria-hidden="true" focusable="false" className={className}>
      <circle cx="540.4" cy="431" r="431" className="fill-moss-2" />
      <g className="fill-ink">
        <path d="M276.53,260.77 L446.51,380.19 L616.51,260.77 L608.92,395.93 L804.28,380.56 C803.97,502.88 727.03,578.03 598.30,579.53 L597.10,601.00 L295.62,601.00 Z" />
        <circle cx="697.74" cy="326.47" r="36.11" />
      </g>
    </svg>
  );
}

/** 丸の中の右向きの矢印(「Create Now!!」の前)。色は currentColor。 */
export function CircleArrow({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="7"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="40" cy="40" r="36" strokeWidth="8" />
      <path d="M15 40H59M44 26L60 40L44 54" />
    </svg>
  );
}

/** 下向きの細い矢印。線の太さは大きさに依らない(1920 幅で 3px)。 */
export function DownArrow({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 82"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("stroke-arrow stroke-[clamp(1.6px,0.156vw,3px)]", className)}
    >
      <path d="M18 0V80M1.5 60L18 80L34.5 60" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
