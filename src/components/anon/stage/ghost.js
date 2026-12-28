import { Vector3 } from 'three';
import { clamp, lerp, smooth } from './math.js';

const a = new Vector3(), b = new Vector3();
// 触らない間の手本。白い点が写真をつまみ、スマホまで運んで放す。見る人の手と同じ道を通るので、真似すれば同じ事が起きる
export const Ghost = {
  makeDot() {
    const d = this.dot = document.createElement('i'); d.setAttribute('aria-hidden', 'true');
    Object.assign(d.style, { position: 'absolute', left: 0, top: 0, width: '34px', height: '34px', margin: '-17px', borderRadius: '50%', background: 'rgba(255,255,255,.88)', boxShadow: '0 0 0 2px rgba(20,24,22,.72), 0 4px 14px rgba(0,0,0,.4)', opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity' }); this.el.appendChild(d);
  },
  show1(s) {
    // つまむ所: 写真の、スマホに近い側の内側。枠の外にはみ出した写真でも、枠の中に来るようにする
    const P = this.phone.position, c = Math.cos(-s.home.r), n = Math.sin(-s.home.r), dx = P.x - s.p.x, dy = (P.y - 1) - s.p.y, x = clamp(dx * c - dy * n, -s.w * .2, s.w * .2), y = clamp(dx * n + dy * c, -s.h * .2, s.h * .2);
    a.set(x, y, 0).applyQuaternion(s.q).add(s.p); a.x = clamp(a.x, -this.vw / 2 + .7, this.vw / 2 - .7); a.y = clamp(a.y, -this.vh / 2 + .7, this.vh / 2 - .7);
    const [cx, cy] = this.cellAt(0); b.set(cx + .35, cy + .25, .3).applyMatrix4(this.phone.matrixWorld);
    this.gh = { s, t: 0, from: a.clone(), to: b.clone(), side: Math.sign(a.x - P.x) || 1, k: 0 };
  },
  ghostStep(dt) {
    const g = this.gh; if (!g) return; const d = this.dot.style;
    if (this.pt.on || this.pressing || (!g.k && g.s.mode !== 'desk')) { this.gh = null; d.opacity = 0; if (this.held?.ghost) this.release(); return; }
    g.t += dt; const t = g.t, A = .5, B = .68, C = 1.5, D = 1.85;
    const u = smooth(t, B, C), w = 1 - smooth(t, 0, A);
    a.copy(g.from).lerp(g.to, u); a.y += Math.sin(u * Math.PI) * .9; a.x += g.side * w * 1.1; a.y -= w * 1.3; a.z = lerp(g.from.z, 2.15, smooth(t, A, B + .15));
    b.copy(a).project(this.camera); this.pt.x = b.x; this.pt.y = b.y; this.pt.touch = false;
    if (t >= A && !g.k) { g.k = 1; this.grab({ type: 'desk', s: g.s, id: g.s.id }); if (this.held) this.held.ghost = true; }
    if (t >= C && g.k === 1) { g.k = 2; if (this.held?.ghost) this.release(); }
    const press = smooth(t, A - .1, A) * (1 - smooth(t, C, C + .12)), sc = lerp(1.25, .86, press) + .5 * smooth(t, C, D);
    const z = clamp(this.cw * .07, 24, 34) / 34; d.transform = `translate(${(b.x + 1) / 2 * this.cw}px, ${(1 - b.y) / 2 * this.ch}px) scale(${sc * z})`; d.opacity = smooth(t, .05, .3) * (1 - smooth(t, C, D));
    if (t >= D) { this.gh = null; d.opacity = 0; }
  },
};
