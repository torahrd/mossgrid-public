import { Vector3, Quaternion } from 'three';
import { clamp, lerp, smooth, bump } from './math.js';

const Z = new Vector3(0, 0, 1), a = new Vector3(), d = new Vector3(), ax = new Vector3(), q = new Quaternion(), qi = new Quaternion(), pp = new Vector3();

// 1 枚が from から to へ飛ぶ。to は動いている場所でもよい(毎コマ聞き直す)
export class Flight {
  constructor(s, o) {
    this.s = s; this.t = 0; this.u = 0; this.done = false;
    Object.assign(this, { T: .9, pre: 0, arc: 2, pitch: .8, land: .5, roll: .3, flip: 0, keep: 0, sway: 0, swayX: 0, v0: null, marks: [] }, o);
    this.p0 = s.p.clone(); this.q0 = s.q.clone(); this.size0 = s.size; this.crop0 = s.crop; this.paper0 = s.paper;
    const to = this.to(); d.copy(to.p).sub(this.p0).setZ(0); this.dist = Math.max(.6, d.length()); d.normalize();
    if (!this.keep) { qi.copy(s.q).invert(); a.copy(d).applyQuaternion(qi); s.dir.set(a.x, a.y); if (s.dir.lengthSq() < 1e-6) s.dir.set(1, 0); s.dir.normalize(); }
    this.m0 = new Vector3(); if (this.v0) { this.m0.copy(this.v0).multiplyScalar(this.T); const l = this.m0.length(), mx = this.dist * 1.6 + 2; if (l > mx) this.m0.multiplyScalar(mx / l); }
    this.last = s.p.clone();
  }
  step(dt) {
    const s = this.s; this.t += dt;
    if (this.from) { const f = this.from(); this.p0.copy(f.p); this.q0.copy(f.q); }
    const to = this.to();
    if (this.t < this.pre) {   // ため: 前の縁から先にめくれる
      const k = smooth(this.t / this.pre); s.p.copy(this.p0); s.q.copy(this.q0); a.copy(Z).applyQuaternion(this.q0); s.p.addScaledVector(a, .01 + .06 * k);
      s.a.to = .95 * k; s.paper = Math.max(this.paper0, k); s.crop = this.crop0; s.size = this.size0 * (1 - .05 * Math.sin(k * Math.PI)); return;
    }
    const u = this.u = clamp((this.t - this.pre) / this.T);
    for (const m of this.marks) if (!m.hit && u >= m.at) { m.hit = true; m.fn(); }
    // 横の動き: 始めの速さから、着く時に少し速さを残す曲線
    d.copy(to.p).sub(this.p0); const u2 = u * u, u3 = u2 * u, h1 = 3 * u2 - 2 * u3, h10 = u3 - 2 * u2 + u, h11 = u3 - u2;
    pp.copy(this.p0).addScaledVector(d, h1).addScaledVector(this.m0, h10).addScaledVector(d, h11 * .55);
    const lift = 4 * u * (1 - u); pp.z = lerp(this.p0.z, to.p.z, h1) + this.arc * lift + this.m0.z * h10; pp.y += this.sway * lift; pp.x += this.swayX * lift;
    // 向き: 前の縁を上げて飛び、着く前にもう一度起こす
    a.copy(d).setZ(0).normalize(); ax.crossVectors(a, Z);
    s.q.copy(this.q0).slerp(to.q, smooth(u, .08, .92));
    const pitch = this.pitch * bump(u, .16, .17) * smooth(u, 0, .1) + this.land * bump(u, .84, .14) * (1 - smooth(u, .93, 1));
    q.setFromAxisAngle(ax, pitch); s.q.premultiply(q);
    const roll = this.roll * Math.sin(u * Math.PI) ** 2 + this.flip * Math.PI * 2 * smooth(u, .12, .8);
    q.setFromAxisAngle(a, roll); s.q.premultiply(q);
    const g = smooth(u, .1, .82); s.size = Math.exp(lerp(Math.log(this.size0), Math.log(to.size), g)) * (1 + .1 * Math.sin(u * Math.PI)); s.crop = lerp(this.crop0, to.crop, g);
    s.paper = lerp(1, to.paper, smooth(u, .9, 1));
    // 紙のしなり: 速さの変わり方と風
    const sp = pp.distanceTo(this.last) / Math.max(dt, 1e-4); this.last.copy(pp);
    s.a.to = .75 * bump(u, .12, .2) + .45 * bump(u, .86, .13); s.b.to = .28 * bump(u, .45, .22); s.k.to = -.10 * bump(u, .5, .25) * Math.min(1.5, sp / 9); s.wave = Math.max(s.wave, .035 * Math.min(1.6, sp / 10) * Math.sin(u * Math.PI));
    s.p.copy(pp); s.shape();
    // 机・画面にめり込まない
    const n0 = a.copy(Z).applyQuaternion(this.q0), w0 = 1 - smooth(u, .05, .3); if (w0 > 0) { const m = s.under(this.p0, n0); if (m < .01) s.p.addScaledVector(n0, (.01 - m) * w0); }
    const n1 = a.copy(Z).applyQuaternion(to.q), w1 = smooth(u, .6, .85); if (w1 > 0) { const m = s.under(to.p, n1); if (m < .012) s.p.addScaledVector(n1, (.012 - m) * w1); }
    if (u >= 1) { this.done = true; s.paper = to.paper; s.size = to.size; s.crop = to.crop; }
  }
}
