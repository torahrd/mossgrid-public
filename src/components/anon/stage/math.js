export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (x, a = 0, b = 1) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
export const outBack = (k, s = 1.4) => { k = clamp(k) - 1; return 1 + (s + 1) * k * k * k + s * k * k; };

// ばね。w = 速さ(rad/s)、z = 減衰(1 で行き過ぎなし)
export class Spring {
  constructor(x = 0, w = 14, z = .7) { this.x = x; this.v = 0; this.to = x; this.w = w; this.z = z; }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt * this.w * 2.5)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.w * this.w - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  set(x) { this.x = this.to = x; this.v = 0; return this; }
}

// 並びを毎回同じにするための乱数(静止画と動く物の始まりをそろえる)
export const rng = (s = 7) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
