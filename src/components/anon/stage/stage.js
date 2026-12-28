import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, PlaneGeometry, RawShaderMaterial, GLSL3, Matrix4, Vector2, Vector3, Vector4, Quaternion, TextureLoader, CanvasTexture, DataTexture, NoColorSpace, LinearMipmapLinearFilter, RepeatWrapping, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, LinearSRGBColorSpace } from 'three';
import { OCC, deskV, deskF, solidV, metalF, screenF, tabsF, glassF, slabF } from './shaders.js';
import { slabGeometry, plateGeometry } from './parts.js';
import { Sheet } from './sheet.js';
import { Flight } from './flight.js';
import { Spring, clamp, lerp, smooth, outBack, rng } from './math.js';
import { place, PAGE, IG, cellRect, gridTop } from './gallery.js';
import { LAYOUTS, pick } from './layout.js';
import { bindInput, Hand } from './input.js';
import { Ghost } from './ghost.js';
import RATIOS from './photos.json';

const K = 3.70 / IG.w, PH = { w: 4.04, h: 8.384, t: .42, r: .70, b: .15 }, SL = { w: 8.3, t: .17, r: .24, b: .055 }, KS = SL.w / PAGE.w;
const START = ['p2', 'p3', 'x58', 'x76', 'p6', 'x66'];   // 始めから並ぶ 6 枚
const OLD = ['x53', 'x44', 'x83'];   // その下に続く前の投稿。送ると見える。動き出した後に読む
const Z = new Vector3(0, 0, 1), qz = new Quaternion();
const blend = { transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor };

// 画面の中の置き場。並べ直す時は、行き過ぎて戻る動きで移る
class Slot {
  constructor(x, y) { this.x = x; this.y = y; this.z = 0; this.f = null; }
  go(x, y, delay, T, h) { if (this.f ? this.f.x1 === x && this.f.y1 === y : this.x === x && this.y === y) return false; this.f = { x0: this.x, y0: this.y, z0: this.z, x1: x, y1: y, t: -delay, T, h }; return true; }
  hop(h) { this.f = { x0: this.x, y0: this.y, z0: this.z, x1: this.f?.x1 ?? this.x, y1: this.f?.y1 ?? this.y, t: 0, T: .5, h }; }
  step(dt) {
    const f = this.f; if (!f) return; f.t += dt; if (f.t < 0) return; const u = clamp(f.t / f.T), e = outBack(u, 1.1);
    this.x = lerp(f.x0, f.x1, e); this.y = lerp(f.y0, f.y1, e); this.z = f.z0 * (1 - u) + f.h * 4 * u * (1 - u); if (u >= 1) { this.f = null; this.z = 0; }
  }
}

export class Stage {
  constructor(el, opt = {}) {
    this.el = el; this.opt = { img: 'img/', files: null, size: 'l', layout: null, auto: true, dpr: 2, clock: true, ground: '#ffffff', ...opt };
    this.t = 0; this.jobs = []; this.flights = []; this.sheets = []; this.rand = rng(11);
    this.ig = []; this.site = []; this.cell = {}; this.tile = {}; this.desk = [];
    this.pt = { x: 0, y: 0, on: false, seen: -99, w: new Vector3(), v: new Vector3() };
    this.follow = new Spring(0, 9, 1);   // LP のスクロールへの追従(-1〜1)。スマホとブラウザが動くのは、これだけ
    this.scroll = { site: new Spring(0, 26, 1), feed: new Spring(0, 26, 1) }; this.fling = { site: 0, feed: 0 }; this.sent = -99; this.pageAt = -1e9;   // サイトとスマホの画面を、見る人が送った量
    this.mixT = 9; this.nextAuto = 1e9;
    this.shared = {
      top: { value: 0 }, all: { value: 0 }, occ: { uOccM: { value: Array.from({ length: OCC }, () => new Matrix4()) }, uOccS: { value: Array.from({ length: OCC }, () => new Vector4()) }, uOccB: { value: Array.from({ length: OCC }, () => new Vector4()) } },
      uCam: { value: new Vector3() }, uBack: { value: null },
    };
  }

  async load() {
    const r = this.gl = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = LinearSRGBColorSpace; r.setClearColor(0, 0); r.sortObjects = true;
    const c = r.domElement; c.addEventListener('webglcontextlost', e => { e.preventDefault(); this.onLost?.(); }); Object.assign(c.style, { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', opacity: this.opt.hidden ? 0 : 1 }); this.el.appendChild(c);
    const L = new TextureLoader(), get = (f, wrap) => new Promise((ok, ng) => L.load(this.opt.files?.[f] || this.opt.img + f, t => { t.colorSpace = NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; if (wrap) t.wrapS = t.wrapT = RepeatWrapping; ok(t); }, undefined, ng));
    const ids = Object.keys(RATIOS), T = LAYOUTS[this.opt.layout || pick(this.el.clientWidth || 1, this.el.clientHeight || 1)], first = [...START, ...T.table.slice(0, T.desk.length)];
    this.photos = Object.fromEntries(ids.map(id => [id, { id, tex: null, ratio: RATIOS[id] }])); this.fetch = async id => { const p = this.photos[id]; p.tex ||= await get(`${id}-${this.opt.size}.webp`); };
    const [ig, tabs, hd, bar, back] = await Promise.all([get('ig.webp'), get('tabs.webp'), get('head.webp'), get('bar.webp'), get('back.webp', true), ...first.map(this.fetch)]);
    this.unbind = bindInput(this); this.makeDot(); this.shared.uBack.value = back; this.tx = { ig, tabs, hd, bar }; this.blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.blank.needsUpdate = true;
    this.build(); this.resize(); this.tick1(); this.reset(); r.compile(this.scene, this.camera);
    return this;
  }

  // 残りの写真は、動き出した後に 1 枚ずつ読む
  async more() { for (const id of [...OLD, ...Object.keys(this.photos)]) { if (this.gone) return; if (!this.photos[id].tex) await this.fetch(id).catch(() => {}); if (id === OLD[2]) this.after(Math.max(0, 2.7 - this.t), () => this.older()); } }
  // 前の投稿を、スマホとサイトの下に足す
  older() { for (const id of OLD) if (this.photos[id].tex && !this.sheets.some(s => s.id === id)) { this.ig.push(id); const s = this.sheet(id, 'cell'); s.slot = new Slot(...this.cellAt(this.ig.length - 1 + (this.peek ? 1 : 0))); this.cell[id] = s; this.addTile(id); this.tile[id].fade = 0; } }

  mat(f, u, o = {}) { return new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: solidV, fragmentShader: f, uniforms: { ...this.shared.occ, uOccN: this.shared.top, uCam: this.shared.uCam, ...u }, ...o }); }

  build() {
    const s = this.scene = new Scene(); this.camera = new PerspectiveCamera(27, 1, 2, 80);
    this.deskMat = new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: deskV, fragmentShader: deskF, uniforms: { ...this.shared.occ, uOccN: this.shared.all, uSh: { value: new Vector3() }, uShK: { value: .8 }, uRes: { value: new Vector2(1, 1) } }, depthWrite: false, ...blend });
    const d = new Mesh(new PlaneGeometry(60, 60), this.deskMat); d.renderOrder = 1; s.add(d);
    // スマホ
    const ph = this.phone = new Group(), D = this.deskA = { value: new Vector3() }; s.add(ph);
    ph.add(new Mesh(slabGeometry(PH.w, PH.h, PH.r, PH.t, PH.b, 14, 7), this.mat(metalF, { uDesk: D, uBase: { value: new Vector3(.17, .175, .18) }, uRough: { value: .10 }, uId: { value: 1001 } })));
    const btn = this.mat(metalF, { uDesk: D, uBase: { value: new Vector3(.2, .205, .21) }, uRough: { value: .14 }, uId: { value: 1001 } });
    for (const [x, y, l] of [[1, 1.55, 1.0], [-1, 2.35, .34], [-1, 1.62, .62], [-1, .82, .62]]) { const m = new Mesh(slabGeometry(.09, l, .03, .17, .025, 3, 3), btn); m.position.set(x * (PH.w / 2 + .012), y, 0); ph.add(m); }
    const scr = new Mesh(plateGeometry(PH.w - .11, PH.h - .11, PH.r - .055, 16), this.screenMat = this.mat(screenF, { uDesk: D, uIg: { value: this.tx.ig }, uClock: { value: null }, uTime: { value: 0 }, uFeed: { value: 0 }, uCount: { value: 9 }, uK: { value: K }, uId: { value: 1001 } })); scr.position.z = PH.t / 2 + .002; ph.add(scr);
    const b = IG.bar, tg = plateGeometry(b.w * K + .01, b.h * K + .01, b.h * K / 2, 10); tg.translate((b.x + b.w / 2 - 603) * K, (1311 - b.y - b.h / 2) * K, 0);
    const T = () => ({ value: this.photos[START[0]].tex }), R = () => ({ value: new Vector4(0, 0, 1, 1) });
    this.tabs = new Mesh(tg, this.mat(tabsF, { uTabs: { value: this.tx.tabs }, uA: T(), uB: T(), uC: T(), uA0: T(), uB0: T(), uC0: T(), uRa: R(), uRb: R(), uRc: R(), uRa0: R(), uRb0: R(), uRc0: R(), uK: { value: K }, uMix: { value: 1 }, uRowY: { value: 2081 }, uId: { value: 1001 } }, blend)); this.tabs.position.z = PH.t / 2 + .009; this.tabs.renderOrder = 4; ph.add(this.tabs);
    const gl = new Mesh(plateGeometry(PH.w - .11, PH.h - .11, PH.r - .055, 16), this.mat(glassF, { uDesk: D }, { ...blend, depthWrite: false })); gl.position.z = PH.t / 2 + .012; gl.renderOrder = 5; ph.add(gl);
    // 作家ページの板
    this.slab = new Group(); s.add(this.slab); this.slabMat = this.mat(slabF, { uHead: { value: this.tx.hd }, uBar: { value: this.tx.bar }, uHalf: { value: new Vector2() }, uK: { value: KS }, uScroll: { value: 0 }, uId: { value: 1002 } });
    this.slabMesh = new Mesh(new PlaneGeometry(1, 1), this.slabMat); this.slab.add(this.slabMesh);
  }

  setGround(hex) {   // LP の地の色(影の色と、金属の映り込みに使う)
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), flat = Math.max(...c) - Math.min(...c) < .08; this.ground = c; this.deskA.value.set(...c);
    this.deskMat.uniforms.uSh.value.set(...c.map((x, i) => x * (flat ? [.27, .30, .35] : [.20, .33, .34])[i])); this.deskMat.uniforms.uShK.value = flat ? .62 : .86;
  }
  // スマホの中の時計。見ている人の端末の、今の時刻を描く
  tick1() {
    if (!this.opt.clock) return; const d = new Date(), s = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); if (s === this.clock) return; this.clock = s; const u = this.screenMat.uniforms;
    if (!u.uClock.value) { const c = document.createElement('canvas'); c.width = 380; c.height = 160; const t = u.uClock.value = new CanvasTexture(c); t.colorSpace = NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; }
    const c = u.uClock.value.image, g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 380, 160); g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '600 98px -apple-system, "SF Pro Text", "Helvetica Neue", Inter, Roboto, sans-serif'; g.fillText(s, 184, 115); u.uClock.value.needsUpdate = true; u.uTime.value = 1;
  }

  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.cw = w; this.ch = h; const cap = Math.sqrt(7.5e6 / (w * h));   // 描く点の数の上限
    const name = this.opt.layout || pick(w, h), L = LAYOUTS[name], changed = name !== this.lname; this.lname = name; this.L = L;
    this.gl.setPixelRatio(Math.min(this.opt.dpr, globalThis.devicePixelRatio || 1, Math.max(1, cap))); this.gl.setSize(w, h, false); this.gl.getDrawingBufferSize(this.deskMat.uniforms.uRes.value);
    const asp = w / h, vh = Math.max(L.h, L.w / asp); this.camera.aspect = asp; this.D = vh / 2 / Math.tan(this.camera.fov * Math.PI / 360); this.camera.updateProjectionMatrix(); this.vw = vh * asp; this.vh = vh;
    if (changed) {
      this.slabH = L.slab.h; this.slabMesh.geometry.dispose(); this.slabMesh.geometry = slabGeometry(SL.w, L.slab.h, SL.r, SL.t, SL.b, 10, 5); this.slabMat.uniforms.uHalf.value.set(SL.w / 2, L.slab.h / 2);
      this.phone.scale.setScalar(L.phone.s); this.slab.scale.setScalar(L.slab.s);
      this.setGround(this.opt.ground);
      this.desk.forEach((s, i) => this.home(s, i));
    }
  }

  // ---- 始めの状態。site = false なら、サイトは空で、6 枚が一斉に飛び出す所から ----
  reset(filled = false) {
    this.sheets.forEach(s => s.dispose(this.scene)); this.sheets = []; this.flights = []; this.jobs = []; this.desk = []; this.cell = {}; this.tile = {}; this.site = []; this.held = null; this.gh = null; this.peek = false; if (this.dot) this.dot.style.opacity = 0; this.t = 0; this.rand = rng(11); for (const k of ['site', 'feed']) { this.scroll[k].set(0); this.fling[k] = 0; } this.sent = -99;
    this.ig = [...START]; this.ig.forEach((id, k) => { const s = this.sheet(id, 'cell'); s.slot = new Slot(...this.cellAt(k)); this.cell[id] = s; });
    this.L.table.slice(0, this.L.desk.length).forEach((id, i) => { const s = this.sheet(id, 'desk'); this.desk.push(s); this.home(s, i, true); }); this.pool = this.L.table.slice(this.L.desk.length);
    this.tabMix(); this.pose(0);
    if (filled) { this.ig.forEach(id => this.addTile(id)); } else { this.site = [...this.ig]; let n = 0;
      // サイトの見える所に入る写真だけが飛ぶ。下に隠れる分は、後から静かに入れておく(ページは送らない)
      this.ig.forEach(id => { if (this.room(id) > .5) { const i = n++; this.after(.7 + i * .2, () => this.sendCopy(id, i)); } else this.after(2.1, () => { if (this.ig.includes(id) && !this.tile[id]) { this.addTile(id); this.tile[id].fade = 0; } }); }); }
    if (OLD.every(id => this.photos[id].tex)) this.after(2.7, () => this.older()); this.nextAuto = filled ? 1.5 : 3.1; this.step(1 / 60);
  }
  toStill() { for (let i = 1; i < Math.round(this.L.still * 60); i++) this.step(1 / 60); }
  after(d, fn) { this.jobs.push({ t: this.t + d, fn }); }
  sheet(id, mode) { const s = new Sheet(this.shared, this.photos[id]); s.mode = mode; s.u.uDesk.value.set(...this.ground); this.sheets.push(s); this.scene.add(s.mesh); return s; }
  drop(s) { this.sheets.splice(this.sheets.indexOf(s), 1); s.dispose(this.scene); }

  // ---- 場所 ----
  cellAt(k) { const r = cellRect(k); return [(r.x + r.w / 2 - 603) * K, (1311 - r.y - r.h / 2) * K]; }
  tileAt(id) { const l = this.site.includes(id) ? this.site : this.order([...this.site, id]), r = place(l.map(i => RATIOS[i]))[l.indexOf(id)]; return [r.x + r.w / 2, r.y + r.h / 2]; }
  order(l) { return this.ig.filter(i => l.includes(i)); }
  cellPose(s, o) { const L = this.L.phone.s; o.p = (o.p || new Vector3()).set(s.slot.x, s.slot.y + this.scroll.feed.x * K, PH.t / 2 + .0035 + .0006 * (s.uid % 8) + Math.max(0, s.slot.z + s.hover.x * .16)).applyMatrix4(this.phone.matrixWorld); o.q = this.phone.quaternion; o.size = Math.sqrt(IG.cw * IG.ch) * K * L * (1 - .07 * (s.sq || 0)); o.crop = 1; o.paper = 0; return o; }
  tilePose(s, o) {
    const x = s.slot.x * KS - SL.w / 2, y = this.slabH / 2 - (PAGE.bar + s.slot.y - this.scroll.site.x) * KS;
    o.p = (o.p || new Vector3()).set(x, y, SL.t / 2 + .0035 + .0006 * (s.uid % 8) + Math.max(0, s.slot.z + s.hover.x * .42)).applyMatrix4(this.slab.matrixWorld); o.q = this.slab.quaternion; o.size = PAGE.cw * KS * this.L.slab.s / Math.sqrt(s.photo.ratio); o.crop = 0; o.paper = 0; return o;
  }
  home(s, i, now) { const [x, y, r] = this.L.desk[i % this.L.desk.length]; s.home = { x, y, r, i }; s.size = this.deskSize(s); s.crop = 0; if (now) { s.p.set(x, y, .02); s.paper = 1; } const a = this.rand() * 6.28; s.dir.set(Math.cos(a), Math.sin(a)); }

  deskSize(s) { return Math.min(this.L.print * .816, this.L.tall * Math.sqrt(s.photo.ratio)); }   // 机の写真の大きさ。縦の写真は、枠からはみ出さない高さまで
  room(id) { const [, y] = this.tileAt(id), h = PAGE.cw / RATIOS[id]; return clamp((this.slabH / KS - PAGE.bar - (y - h / 2)) / h); }   // サイトの見える所に入る割合

  // ---- 出来事 ----
  // 写真をスマホに置く = 投稿する
  post(s, v0 = null) {
    this.toTop();
    const i = this.desk.indexOf(s); if (i >= 0) this.desk.splice(i, 1);
    this.nextStock = this.t + 3; s.mode = 'fly'; s.slot = new Slot(...this.cellAt(0)); const o = {}, dist = Math.hypot(s.p.x - this.phone.position.x, s.p.y - this.phone.position.y);
    this.flights.push(new Flight(s, { to: () => this.cellPose(s, o), T: .60 + .028 * dist, pre: v0 ? 0 : .15, arc: v0 ? .5 : 2.0 + .12 * dist, pitch: v0 ? .2 : .7, land: .42, roll: (this.rand() - .5) * .5, v0,
      marks: [{ at: .42, fn: () => { this.peek = false; this.ig.unshift(s.id); this.cell[s.id] = s; this.relayCells(); } }],
      onLand: () => { s.mode = 'cell'; s.wave = 0; s.a.set(.34); s.a.to = 0; s.b.to = 0; s.k.to = 0; this.after(.13, () => this.sendCopy(s.id)); } }));
  }
  // スマホの升から同じ写真が飛び出し、サイトに入る
  sendCopy(id, n = 0) {
    const src = this.cell[id]; if (!src || src.mode !== 'cell' || this.tile[id]) return;
    this.nextStock = this.t + 1.8; const s = this.sheet(id, 'fly'), o = {}, f = {}; s.slot = new Slot(...this.tileAt(id)); this.cellPose(src, f); s.p.copy(f.p); s.q.copy(f.q); s.size = f.size; s.crop = 1; s.shape(); this.tile[id] = s;
    const to = this.tilePose(s, {}), dist = to.p.distanceTo(s.p); src.squash = 1; s.edge = 1;
    this.flights.push(new Flight(s, { from: () => src.mode === 'cell' && src.slot ? this.cellPose(src, f) : f, to: () => this.tilePose(s, o), T: .82 + .026 * dist, pre: .17, arc: 1.9 + .07 * dist + (n % 3) * .35, pitch: .72, land: .45, roll: (n % 2 ? 1 : -1) * (.25 + .25 * this.rand()), sway: clamp(-s.p.y * .45, -.4, 1.2) + .5 - (n % 4) * .55, flip: n % 4 === 2 ? (n % 2 ? 1 : -1) : 0,
      marks: [{ at: 0, fn: () => { src.squash = 0; src.flash = .55; } }, { at: .34, fn: () => { this.site = this.order([...this.site, id]); this.relayTiles(); } }],
      onLand: () => { s.mode = 'tile'; s.wave = 0; s.a.set(.42); s.a.to = 0; s.b.to = 0; s.k.to = 0;
        // 飛んでいる間にスマホ側が変わっていたら、それに合わせる
        if (!this.ig.includes(id)) this.recall(id, this.held?.id === id ? this.held.s : this.sheets.find(x => x.id === id && x !== s && x.mode !== 'tile')); else if (!this.site.includes(id)) { this.site = this.order([...this.site, id]); this.relayTiles(); } } }));
  }
  addTile(id) { const s = this.sheet(id, 'tile'); this.site = this.order([...this.site, id]); s.slot = new Slot(...this.tileAt(id)); this.tile[id] = s; }
  relayCells() {
    this.ig.forEach((id, k) => {
      const s = this.cell[id]; if (!s?.slot) return; const [x, y] = this.cellAt(k + (this.peek && s.mode !== 'fly' ? 1 : 0)), ty = s.slot.f ? s.slot.f.y1 : s.slot.y, d = s.mode === 'fly' ? 0 : k * .02, W = IG.px * K;
      if (s.mode === 'cell' && Math.abs(y - ty) > .1) {   // 段をまたぐ升は、画面の端から出て、次の段の端から入る
        const o = y < ty ? 1 : -1, g = this.sheet(id, 'cell'); g.slot = new Slot(s.slot.x, s.slot.y); g.slot.go(s.slot.x + o * W, s.slot.y, d, .4, 0); this.after(d + .42, () => this.drop(g)); s.slot = new Slot(x - o * W, y); s.slot.go(x, y, d, .4, 0);
      } else s.slot.go(x, y, d, .4, 0);
    }); this.tabMix();
  }
  relayTiles() { this.site.forEach((id, i) => { const s = this.tile[id]; if (!s) return; const [x, y] = this.tileAt(id), far = Math.abs(x - s.slot.x) > 9; s.slot.go(x, y, s.mode === 'fly' ? 0 : i * .025, far ? .5 : .42, s.mode === 'fly' ? 0 : far ? .2 : .05); }); }
  tabMix() {
    const u = this.tabs.material.uniforms, put = (a, n) => ['A', 'B', 'C'].forEach((c, i) => { const s = this.cell[a[i]]; u['u' + c + n].value = s ? s.photo.tex : this.blank; if (!s) return; s.crop = 1; s.shape(); u['uR' + c.toLowerCase() + n].value.copy(s.rect); });
    const k = (this.under ?? 1) * 3, now = this.ig.slice(k, k + 3); put(this.row || now, '0'); put(now, ''); this.row = now; this.mixT = 0;
  }
  // ---- 画面を送る(見る人が送った時だけ。自動では送らない) ----
  end(k) { if (k === 'feed') return Math.max(0, IG.top + Math.ceil(this.ig.length / 3) * IG.py - 5 - IG.h); const e = place(this.site.map(i => RATIOS[i])).map(r => r.y + r.h); return Math.max(0, Math.max(0, ...e) + 80 - (this.slabH / KS - PAGE.bar)); }
  can(k, d) { const x = this.scroll[k].to; return d > 0 ? x < this.end(k) - 1 : d < 0 && x > 1; }
  // d = 画面の上での量(CSS の px)。now = 遅れずに付いてくる(指・マウスでつかんで送る時)
  scrollBy(k, d, now) { const S = this.scroll[k], u = this.vh / this.ch / (k === 'site' ? KS * this.L.slab.s : K * this.L.phone.s); S.to = clamp(S.to + d * u, 0, this.end(k)); if (now) { S.x = S.to; S.v = 0; } this.sent = this.pt.seen = this.t; }
  toTop() { for (const k of ['site', 'feed']) { this.scroll[k].to = 0; this.fling[k] = 0; } }
  scrollStep(dt) {
    for (const k of ['site', 'feed']) {
      const S = this.scroll[k]; if (Math.abs(this.fling[k]) > 12) { this.scrollBy(k, this.fling[k] * dt, true); this.fling[k] *= Math.exp(-dt * 4.2); } else this.fling[k] = 0;
      S.to = Math.min(S.to, this.end(k)); S.w = S.to === 0 && this.t - this.sent > .3 ? 9 : 26; S.step(dt); if (Math.abs(S.x - S.to) < .3 && Math.abs(S.v) < 1) S.set(S.to);
    }
    if (this.t - this.sent > 6 && !this.held && !this.pressing) this.toTop();   // 送ったまま離れたら、上へ戻して自動の動きへ
    const row = Math.max(0, Math.floor((2466.5 + this.scroll.feed.x - IG.top) / IG.py)); if (row !== this.under) { this.under = row; this.tabMix(); }
  }
  auto() {
    if (!this.opt.auto || this.held || this.gh || this.pressing) return; this.nextAuto = Math.max(this.nextAuto, this.pt.seen + 2.2); if (this.t < this.nextAuto || this.scroll.site.x > 1 || this.scroll.feed.x > 1) return; this.nextAuto = this.t + 4.6;
    if (this.pt.on) { this.pt.on = false; this.hoverAt(null); }   // マウスが枠の上で止まったままでも、自動で動く。動かせば、また手に従う
    // 手本には、枠の中に全体が見えている写真を選ぶ
    const part = s => { const W = this.vw / 2, H = this.vh / 2, c = Math.abs(Math.cos(s.home.r)), n = Math.abs(Math.sin(s.home.r)), w = (s.w * c + s.h * n) / 2, h = (s.w * n + s.h * c) / 2, cut = (p, r, m) => clamp((Math.min(p + r, m) - Math.max(p - r, -m)) / (2 * r)); return cut(s.home.x, w, W) * cut(s.home.y, h, H); };
    const list = this.desk.filter(s => s.mode === 'desk' && !this.covered(s)); if (!list.length) return; const best = Math.max(...list.map(part)), ok = list.filter(s => part(s) > Math.min(.985, best) - .01); this.show1(ok[0]);
  }
  // 机の写真が減ったら、空いた所へ足す(見る人が続けて置いても、無くならない)
  stock() {
    if (this.held || this.flights.length || this.t < (this.nextStock || 0)) return; this.nextStock = this.t + .5; if (this.desk.length >= this.L.desk.length) return;
    const free = this.L.desk.findIndex(([x, y]) => !this.desk.some(s => Math.hypot(s.home.x - x, s.home.y - y) < 2)); if (free >= 0) this.refill(free);
  }
  // 重ねた時の段。下に写真があれば、その上に乗る
  covered(s) { return this.desk.some(o => (o.lv || 0) > (s.lv || 0) && Math.hypot(o.home.x - s.home.x, o.home.y - s.home.y) < (s.w + s.h + o.w + o.h) / 4); }
  level(s) { let n = 0; const r = (s.w + s.h) / 4; for (const o of this.desk) if (o !== s && Math.hypot(o.home.x - s.home.x, o.home.y - s.home.y) < r + (o.w + o.h) / 4) n = Math.max(n, (o.lv || 0) + 1); return Math.min(n, 5); }
  // 古い投稿(スマホにもサイトにも見えていない物)を、机の写真へ戻す
  refill(i) {
    let id = this.pool.find(x => this.photos[x].tex); if (id) this.pool.splice(this.pool.indexOf(id), 1); else { if (this.pool.length) return; if (this.ig.length < 10 || this.scroll.site.x > 1 || this.scroll.feed.x > 1) return; id = this.ig[this.ig.length - 1]; if (this.cell[id]?.mode !== 'cell' || this.tile[id]?.mode !== 'tile') return; this.ig.pop(); this.site = this.site.filter(x => x !== id); this.drop(this.cell[id]); this.drop(this.tile[id]); delete this.cell[id]; delete this.tile[id]; }
    const s = this.sheet(id, 'fly'), o = {}; this.home(s, i); const h = s.home; s.fade = 0;   // 上からそっと置く(枠の縁が見えないので、横から滑り込ませない)
    s.p.set(h.x - .25, h.y + .2, 1.5); s.q.setFromAxisAngle(Z, h.r + (this.rand() - .5) * .7); s.paper = 1; s.shape(); qz.setFromAxisAngle(Z, h.r); const hq = qz.clone();
    this.flights.push(new Flight(s, { to: () => { o.p = (o.p || new Vector3()).set(h.x, h.y, .02); o.q = hq; o.size = this.deskSize(s); o.crop = 0; o.paper = 1; return o; }, T: .6, arc: 0, pitch: .1, land: .22, roll: .1, onLand: () => { s.mode = 'desk'; s.lv = this.level(s); this.desk.push(s); } }));
  }

  // ---- 1 コマ進める ----
  step(dt) {
    this.t += dt; for (let i = this.jobs.length - 1; i >= 0; i--) if (this.jobs[i].t <= this.t) this.jobs.splice(i, 1)[0].fn();
    this.scrollStep(dt); this.auto(); this.stock(); this.ghostStep(dt); this.follow.step(dt); this.mixT += dt; this.pose(dt);
  }
  // 枠の真ん中が、窓の真ん中からどれだけ離れているか。動き出した時の所を 0 にして、静止画から替わる時に跳ばないようにする
  watchScroll() { const r = this.el.getBoundingClientRect(), H = innerHeight, k = (r.top + r.height / 2 - H / 2) / ((H + r.height) / 2); this.zero ??= k; if (Math.abs(k - (this.lastK ?? k)) > 1e-4) this.pageAt = performance.now(); this.lastK = k; this.follow.to = clamp(k - this.zero, -1, 1); }
  pose(dt) {
    const cm = this.camera; cm.position.set(0, 0, this.D); cm.lookAt(0, 0, 0); cm.updateMatrixWorld();   // 指の位置の計算に使うので、描く前に毎回そろえる
    // スマホとブラウザは固定。LP をスクロールした時だけ、少し遅れて付いてくる
    const L = this.L, g = (o, l, z, k) => { o.position.set(l.x, l.y + this.follow.x * k * l.s, z); o.updateMatrixWorld(true); }; g(this.phone, L.phone, .62, .26); g(this.slab, L.slab, .46, .15);
    for (const f of this.flights) { f.step(dt); const k = smooth(f.u, 0, .15) * (1 - smooth(f.u, .5, .9)), s = f.s; if (k > 0 && !f.keep) { s.p.x += k * this.inside(s.p.x, s, 0, s.p.z); s.p.y += k * this.inside(s.p.y, s, 1, s.p.z); } } const done = this.flights.filter(f => f.done); if (done.length) { this.flights = this.flights.filter(f => !f.done); done.forEach(f => f.onLand?.()); }   // 着いた時に次の飛行を始める事があるので、先に外す
    if (this.held && dt) this.holdStep(dt); else if (this.pt.on && !this.pt.touch && !this.pressing && (this.tick = (this.tick || 0) + 1) % 5 === 0) this.hoverAt(this.pick(.06));   // 動いた物が指の下に来ても、正しく反応する
    const o = {};
    for (const s of this.sheets) {
      s.slot?.step(dt); if (s.fade < 1) s.fade = Math.min(1, s.fade + dt * 4); if (s.mode !== 'desk') s.hover.step(dt); s.flash = Math.max(0, s.flash - dt * 2.4); s.sq = lerp(s.sq || 0, s.squash, 1 - Math.exp(-dt * 24)); if (s.mode !== 'fly') s.edge = Math.max(0, s.edge - dt * 6);
      if (s.mode === 'cell' || s.mode === 'tile') {
        const P = s.mode === 'cell' ? this.cellPose(s, o) : this.tilePose(s, o); s.p.copy(P.p); s.q.copy(P.q); s.size = P.size; s.crop = P.crop; const h = clamp((s.slot.z + s.hover.x * .12) / .5); s.paper = Math.max(h, s.paper - dt * 7, 0); s.k.to = -h * .12; this.clip(s);
      } else if (s.mode === 'desk') this.rest(s, dt); else this.enter(s); if (s.mode !== 'desk') s.u.uFlat.value = (s.mode === 'fly' || s.mode === 'held') && s.p.z > 1.3 ? s.p.z : 0;   // 高く飛ぶ写真どうしも、突き抜けないよう真ん中の高さで前後を決める
      s.shape(); s.bend(dt, s.mode !== 'held' && s.mode !== 'fly' || s.mode === 'desk'); s.lift = s.mode === 'desk' ? 1 : s.mode === 'fly' || s.mode === 'held' ? 2 : this.seen(s) ? s.slot.z + s.hover.x * .3 + Math.abs(s.a.x) : 0;
      s.mesh.renderOrder = s.mode === 'desk' ? 2 : s.mode === 'fly' || s.mode === 'held' ? 6 : s.slot?.z > .01 || s.hover.x > .05 ? 3.5 : 3; if (s.mode === 'cell') s.u.uTint.value.set(.56, .60, .63); else s.u.uTint.value.set(.64, .69, .74);   // 影の色を、乗っている面とそろえる
      s.sync(); if (!this.shown(s)) s.mesh.visible = false;
    }
  }
  // 高さ z にある写真の真ん中が c の時、枠の中に収めるために動かす量(axis 0 = 横・1 = 縦)
  inside(c, s, axis, z) {
    const a = Math.abs(2 * (s.q.w * s.q.z + s.q.x * s.q.y)), b = Math.sqrt(Math.max(0, 1 - a * a)), e = (axis ? s.w * a + s.h * b : s.w * b + s.h * a) / 2, m = Math.max(0, (axis ? this.vh : this.vw) / 2 * (this.D - z) / this.D - e - .12); return clamp(c, -m, m) - c;
  }
  // 少しでも見えるか
  shown(s) { return s.mode === 'cell' ? Math.abs(s.slot.y + this.scroll.feed.x * K) < (1311 + IG.ch / 2) * K : s.mode === 'tile' ? Math.abs(this.slabH / 2 - (PAGE.bar + s.slot.y - this.scroll.site.x) * KS) - s.h / this.L.slab.s / 2 < this.slabH / 2 : true; }
  seen(s) { return s.mode === 'cell' ? Math.abs(s.slot.y + this.scroll.feed.x * K) < 1311 * K : Math.abs(this.slabH / 2 - (PAGE.bar + s.slot.y - this.scroll.site.x) * KS) < this.slabH / 2 - .5; }
  // サイトの下の縁にかかる写真は、着く間ぎわに縁から下を隠していく(着いた時に急に切れて見えないように)
  enter(s) {
    const f = s.mode === 'fly' && this.tile[s.id] === s && this.flights.find(f => f.s === s), k = f ? smooth(f.u, .35, .8) : 0; if (k <= 0) { s.u.uClipK.value = 0; return; }
    const m = s.mode; s.mode = 'tile'; this.clip(s); s.mode = m; const c = s.u.uClip.value, e = (1 - k) * 3.2; c.z += e; c.w += e; s.u.uClipT.value.y += e;
  }
  clip(s) {
    const u = s.u; u.uClipK.value = 1; const c = u.uClip.value;
    if (s.mode === 'cell') { u.uClipM.value.copy(this.phone.matrixWorld).invert(); c.set(0, 0, 603 * K, 1311 * K); u.uClipT.value.set(172 * K, (1311 - gridTop(this.scroll.feed.x)) * K); }
    else { u.uClipM.value.copy(this.slab.matrixWorld).invert(); c.set(0, 0, SL.w / 2, this.slabH / 2 - SL.b); u.uClipT.value.set(SL.r, this.slabH / 2 - PAGE.bar * KS); }
  }
  rest(s, dt) {
    const h = s.home, e = Math.max(0, s.hover.step(dt)) * (this.covered(s) ? .05 : 1); s.p.set(h.x, h.y, .022 + .09 * (s.lv || 0) + e * .8); s.u.uFlat.value = e > .02 ? 0 : .03 + .02 * (s.lv || 0); s.q.setFromAxisAngle(Z, h.r); s.paper = 1; const w = .02 * Math.sin(this.t * .8 + s.uid);
    s.k.to = .045 + e * .02; s.a.to = .30 + w + e * .45; s.b.to = .18 - w;
  }

  render() {
    const c = this.camera; this.shared.uCam.value.copy(c.position);
    // 影を落とす物の一覧
    const O = this.shared.occ; let n = 0; const M = O.uOccM.value, S = O.uOccS.value, B = O.uOccB.value;
    const up = [], low = []; for (const s of this.sheets) if (s.lift > .012 && s.fade > .01) (s.mode === 'desk' ? low : up).push(s); up.sort((a, b) => b.lift - a.lift);
    const put = s => { if (n < OCC) s.occluder(M[n], S[n], B[n++], 1); }; up.slice(0, OCC - 3).forEach(put); this.shared.top.value = n;
    for (const [g, w, h, r, t, id] of [[this.phone, PH.w, PH.h, PH.r, PH.t, 1001], [this.slab, SL.w, this.slabH, SL.r, SL.t, 1002]]) { const s = g.scale.x; M[n].makeRotationFromQuaternion(g.quaternion).setPosition(g.position).invert(); S[n].set(w / 2 * s, h / 2 * s, r * s, 1); B[n].set(t / 2 * s, 0, 0, id); n++; }
    low.forEach(put); this.shared.all.value = n; for (const s of this.sheets) s.u.uOccN = s.mode === 'desk' ? this.shared.all : this.shared.top;
    this.slabMat.uniforms.uScroll.value = this.scroll.site.x; const F = this.screenMat.uniforms; F.uFeed.value = this.scroll.feed.x; F.uCount.value = this.ig.length + (this.peek ? 1 : 0);
    const u = this.tabs.material.uniforms; u.uRowY.value = IG.top + (this.under ?? 1) * IG.py - this.scroll.feed.x; u.uMix.value = smooth(this.mixT, 0, .4);
    this.gl.render(this.scene, c);
  }

  destroy() { this.stop(); this.unbind?.(); this.sheets.forEach(s => s.dispose(this.scene)); this.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.gone = true; this.blank.dispose(); this.screenMat.uniforms.uClock.value?.dispose(); Object.values(this.photos).forEach(p => p.tex?.dispose()); Object.values(this.tx).forEach(t => t.dispose()); this.shared.uBack.value.dispose(); this.dot.remove(); this.gl.dispose(); this.gl.forceContextLoss(); this.gl.domElement.remove(); }
  run() { if (this.raf) return; let last = performance.now(); const f = now => { this.raf = requestAnimationFrame(f); const dt = Math.min(.05, (now - last) / 1000); last = now; this.watchScroll(); this.tick1(); const n = Math.ceil(dt / (1 / 60) - .01) || 1; for (let i = 0; i < n; i++) this.step(dt / n); this.render(); this.onFrame?.(dt); }; this.raf = requestAnimationFrame(f); }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
}
Object.assign(Stage.prototype, Hand, Ghost);
