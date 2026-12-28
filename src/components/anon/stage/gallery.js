// 作家ページの並べ方。mossgrid の src/lib/portfolio/gallery-layout.ts の placeColumns と同じ計算
// (同じ高さなら左、低い方の列へ積む)。位置は本番の画面(1280 幅)の実測値。
const GAP_RATIO = .0625 / .40625;
export const PAGE = { w: 1280, bar: 56, col: [80, 680], cw: 520, top: 331, gap: 80 };
export function place(ratios) {
  const t = [{ s: 0, n: 0 }, { s: 0, n: 0 }];
  return ratios.map(a => {
    const h = t.map(c => c.s + c.n * GAP_RATIO), k = h[1] < h[0] ? 1 : 0, c = t[k];
    const r = { x: PAGE.col[k], y: PAGE.top + (c.s + c.n * GAP_RATIO) * PAGE.cw, w: PAGE.cw, h: PAGE.cw / a, col: k };
    c.s += 1 / a; c.n++; return r;
  });
}
// Instagram の画面(1206×2622 の実測値)。升は 3 列・3:4
// nav = 送っても動かない上の帯の下の縁、tab〜clip = 升の上の印の段(上の帯まで来たら、そこで止まる)
export const IG = { w: 1206, h: 2622, top: 1545, clip: 1543, nav: 340, tab: 1402, px: 403, py: 536, cw: 400, ch: 533, bar: { x: 65, y: 2377, w: 1076, h: 179 }, pill: { x: 891, y: 2391, w: 234, h: 151 } };
export const cellRect = k => ({ x: (k % 3) * IG.px, y: IG.top + Math.floor(k / 3) * IG.py, w: IG.cw, h: IG.ch });
// 送った量 s の時の、升が見える所の上の縁
export const gridTop = s => Math.max(IG.clip - s, IG.nav + IG.clip - IG.tab);
export const CELL_RATIO = IG.cw / IG.ch;
// 升の切り抜き。画面の升と写真を突き合わせて測った。書いていない写真は真ん中で切る
export const CROP = { p5: { s: .58, x: .95, y: .7 }, p6: { s: .74, x: .45, y: .8 } };
export function cropRect(id, ratio) {
  const c = CROP[id] || { s: 1, x: .5, y: .5 };
  let h = c.s, w = h * CELL_RATIO / ratio; if (w > 1) { h /= w; w = 1; }
  return { x: (1 - w) * c.x, y: (1 - h) * c.y, w, h };
}
