import { Mesh, RawShaderMaterial, GLSL3, Matrix4, Vector2, Vector3, Vector4, Quaternion, DoubleSide, CustomBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { sheetV, sheetF } from './shaders.js';
import { gridGeometry } from './parts.js';
import { Spring, clamp, lerp } from './math.js';
import { cropRect, CELL_RATIO } from './gallery.js';

const grid = gridGeometry();
let uid = 1;
const q1 = new Quaternion(), v1 = new Vector3();

// 写真 1 枚。机の上の紙・スマホの升・サイトの写真を、同じ 1 枚が姿を変えて務める(切り替えが見えない)
export class Sheet {
  constructor(shared, photo) {
    this.id = photo.id; this.photo = photo; this.uid = uid++;
    this.p = new Vector3(); this.q = new Quaternion();
    this.size = 1;               // 面積の平方根
    this.crop = 0;               // 1 = Instagram の升の切り抜き、0 = 元の比
    this.paper = 0; this.fade = 1; this.hover = new Spring(0, 14, .6);
    this.dir = new Vector2(1, 0);
    this.k = new Spring(0, 17, .3);   // 全体の反り
    this.a = new Spring(0, 20, .45);  // 前の縁のめくれ
    this.b = new Spring(0, 18, .45);  // 後ろの縁のめくれ
    this.flash = 0; this.squash = 0; this.edge = 0; this.wave = 0; this.ph = this.uid * 2.4;
    this.w = this.h = 1; this.rect = new Vector4(0, 0, 1, 1); this.mode = 'none'; this.lift = 0;
    this.prof = Array.from({ length: 17 }, () => new Vector3());
    this.m = new Matrix4(); this.inv = new Matrix4();
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: sheetV, fragmentShader: sheetF, side: DoubleSide, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
      uniforms: {
        ...shared.occ, uOccN: shared.top, uCam: shared.uCam, uBack: shared.uBack, uTex: { value: photo.tex }, uM: { value: this.m }, uSize: { value: new Vector2() }, uDir: { value: this.dir }, uS: { value: 1 }, uProf: { value: this.prof },
        uRect: { value: this.rect }, uClip: { value: new Vector4() }, uClipT: { value: new Vector2() }, uClipM: { value: new Matrix4() }, uClipK: { value: 0 }, uPaper: { value: 0 }, uFade: { value: 1 }, uTint: { value: new Vector3(.64, .69, .74) }, uEdge: { value: 0 }, uFlash: { value: 0 }, uFlat: { value: 0 }, uId: { value: this.uid }, uDesk: { value: new Vector3() },
      },
    });
    this.mesh = new Mesh(grid, this.mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 6;
  }
  get u() { return this.mat.uniforms; }
  // 切り抜きと大きさから、縦横と写真の範囲を決める。写真は伸び縮みしない
  shape() {
    const a = this.photo.ratio, c = clamp(this.crop), r = cropRect(this.id, a);
    const x = lerp(0, r.x, c), y = lerp(0, r.y, c), w = lerp(1, r.w, c), h = lerp(1, r.h, c), asp = c > .999 ? CELL_RATIO : w * a / h;
    this.w = this.size * Math.sqrt(asp); this.h = this.size / Math.sqrt(asp); this.rect.set(x, y, w, h);
  }
  // 断面(反り + 縁のめくれ + 波)を作る
  bend(dt, floor) {
    this.k.step(dt); this.a.step(dt); this.b.step(dt); this.ph += dt * 9; this.wave *= Math.exp(-dt * 2.2);
    if (floor) { if (this.a.x < 0) { this.a.x *= -.3; this.a.v = Math.abs(this.a.v) * .3; } if (this.b.x < 0) { this.b.x *= -.3; this.b.v = Math.abs(this.b.v) * .3; } if (this.k.x < 0) { this.k.x = 0; this.k.v = Math.abs(this.k.v) * .3; } }
    const S = Math.max(1e-3, (Math.abs(this.dir.x) * this.w + Math.abs(this.dir.y) * this.h) / 2); this.S = S;
    const k = this.k.x, a = this.a.x, b = this.b.x, w = this.wave, ph = this.ph;
    const th = x => k * S * x + a * Math.max(0, (x + .25) / 1.25) ** 1.6 - b * Math.max(0, (-x + .25) / 1.25) ** 1.6 + w * Math.sin(x * 3.1 - ph) * (.35 + .65 * Math.abs(x));
    const P = this.prof, ds = S / 8; P[8].set(0, 0, th(0));
    for (let i = 9; i <= 16; i++) { const m = th((i - 8.5) / 8); P[i].set(P[i - 1].x + Math.cos(m) * ds, P[i - 1].y + Math.sin(m) * ds, th((i - 8) / 8)); }
    for (let i = 7; i >= 0; i--) { const m = th((i - 7.5) / 8); P[i].set(P[i + 1].x - Math.cos(m) * ds, P[i + 1].y - Math.sin(m) * ds, th((i - 8) / 8)); }
    if (floor) { let m = 0; for (const c of P) m = Math.min(m, c.y); for (const c of P) c.y -= m; }   // 置いてある紙は、面より下へ行かない
  }
  // 端から端までの、紙の点の位置(紙の座標 → 紙の空間)
  at(x, y, out) {
    const s = x * this.dir.x + y * this.dir.y, t = -x * this.dir.y + y * this.dir.x, f = clamp(s / this.S * .5 + .5) * 16, i = Math.min(15, f | 0), e = f - i, a = this.prof[i], b = this.prof[i + 1];
    const r = lerp(a.x, b.x, e), l = lerp(a.y, b.y, e); return out.set(this.dir.x * r - this.dir.y * t, this.dir.y * r + this.dir.x * t, l);
  }
  // 面(点 o・法線 n)より下へ出ている深さ
  under(o, n) {
    let m = 1e9; for (const sx of [-.5, 0, .5]) for (const sy of [-.5, 0, .5]) { this.at(sx * this.w, sy * this.h, v1).applyQuaternion(this.q).add(this.p).sub(o); m = Math.min(m, v1.dot(n)); } return m;
  }
  sync() {
    this.m.makeRotationFromQuaternion(this.q).setPosition(this.p); const u = this.u;
    u.uSize.value.set(this.w, this.h); u.uS.value = this.S; u.uPaper.value = this.paper; u.uFlash.value = this.flash; u.uEdge.value = this.edge; u.uFade.value = this.fade; this.mesh.visible = this.fade > .003;
  }
  // 影の式へ渡す値(平らな板 + 反りの平均)
  occluder(M, S, B, strength) {
    const P = this.prof, l = (P[0].y + P[16].y) / 2, tilt = (P[16].y - P[0].y) / (P[16].x - P[0].x), kap = 2 * l / (this.S * this.S);
    q1.setFromAxisAngle(v1.set(this.dir.y, -this.dir.x, 0), Math.atan(tilt)); q1.premultiply(this.q);
    M.makeRotationFromQuaternion(q1).setPosition(this.p).invert(); S.set(this.w / 2, this.h / 2, 0, strength * this.fade); B.set(this.dir.x, this.dir.y, kap, this.uid);
  }
  dispose(scene) { scene.remove(this.mesh); this.mat.dispose(); }
}
