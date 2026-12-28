import { Vector3, Quaternion, Euler, Vector2 } from 'three';
import { Spring, clamp } from './math.js';
import { Flight } from './flight.js';
import { IG, gridTop } from './gallery.js';

const K = 3.70 / IG.w, Z = new Vector3(0, 0, 1), v = new Vector3(), w = new Vector3(), n3 = new Vector3(), n = new Vector2(), eu = new Euler(), q = new Quaternion(), qi = new Quaternion();
const HOLD = 2.15;   // つまんだ写真の高さ

// 見る人の手。st = Stage
export function bindInput(st) {
  const el = st.el, pt = st.pt; let press = null, wheelAt = 0, wheelOn = null, tg = null;
  const side = h => !h ? null : h.type === 'tile' || h.type === 'slab' ? 'site' : h.type === 'cell' || h.type === 'phone' ? 'feed' : null;
  const quiet = () => st.raf && performance.now() - st.pageAt > 140;   // LP を送っている途中なら、そのまま LP を送る
  Object.assign(el.style, { touchAction: 'pan-y', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none', webkitTapHighlightColor: 'transparent' });
  const move = e => { const r = el.getBoundingClientRect(); pt.x = (e.clientX - r.left) / r.width * 2 - 1; pt.y = 1 - (e.clientY - r.top) / r.height * 2; pt.seen = st.t; pt.touch = e.pointerType === 'touch'; };
  const down = e => {
    if (e.button || press || st.held) return; move(e); pt.on = !pt.touch; const h = st.pick(pt.touch ? .3 : .06); if (!h) return;
    st.pressing = true; press = { h, id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; el.setPointerCapture?.(e.pointerId); if (h.s) h.s.hover.to = 1;
    if (h.s && h.type !== 'tile') press.timer = setTimeout(() => { if (press && !st.held) { st.grab(press.h); cursor(); } }, pt.touch ? 190 : 130);
  };
  const moved = e => {
    if (press && e.pointerId !== press.id) return; move(e); if (!pt.touch) pt.on = true;
    if (press && !pt.touch && !st.held && side(press.h) && press.h.type !== 'cell') {   // サイトとスマホの上の方は、つかんで送る
      if (press.drag || Math.abs(e.clientY - press.y) > 5) { const dy = e.clientY - (press.drag ?? press.y); press.drag = e.clientY; st.scrollBy(side(press.h), -dy, true); }
    } else if (press && !st.held && press.h.s && press.h.type !== 'tile') { const dx = e.clientX - press.x, dy = e.clientY - press.y, d = Math.hypot(dx, dy); if (d > (pt.touch ? 9 : 4) && (!pt.touch || Math.abs(dx) > Math.abs(dy))) { clearTimeout(press.timer); st.grab(press.h); }
      else if (pt.touch && d > 5) clearTimeout(press.timer); }   // 指が縦に動き始めたら、長く押した事にしない(ゆっくり払った時に、つまんでしまってページが止まるのを防ぐ)
    cursor();
  };
  const up = e => {
    if (!press || e.pointerId !== press.id) return; clearTimeout(press.timer); const p = press; press = null; st.pressing = false;
    if (st.held) st.release(); else if (e.type === 'pointerup' && p.drag === undefined && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 10) st.tap(p.h);
    if (pt.touch) { pt.on = false; st.hoverAt(null); } pt.seen = st.t; cursor();
  };
  const cancel = e => { if (!press || e.pointerId !== press.id) return; clearTimeout(press.timer); press = null; st.pressing = false; if (st.held) st.release(true); pt.on = false; st.hoverAt(null); };
  const leave = () => { if (!press) { pt.on = false; st.hoverAt(null); } };
  const cursor = () => { if (pt.touch) return; const h = st.held ? null : st.pick(.06); if (!press) st.hoverAt(h); el.style.cursor = st.held ? 'grabbing' : h && h.s ? (h.type === 'tile' ? 'pointer' : 'grab') : ''; };
  // ホイール・トラックパッド。サイトかスマホの上なら、その画面を送る。端まで来たら、次の操作から LP が動く
  const wheel = e => {
    if (e.ctrlKey || st.held || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; const now = e.timeStamp, d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? st.ch : 1);
    if (now - wheelAt > 160) { move({ clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse' }); const k = side(st.pick(0)); wheelOn = k && quiet() && st.can(k, d) ? k : null; } wheelAt = now;
    if (wheelOn) { e.preventDefault(); st.scrollBy(wheelOn, d); }
  };
  // 指。縦に払ったら画面を送る(横に払うか長く押すと、写真をつまむ)
  const touchStart = e => { tg = null; if (e.touches.length !== 1) return; const t = e.touches[0], keep = { ...pt }; move({ clientX: t.clientX, clientY: t.clientY, pointerType: 'touch' }); const k = side(st.pick(0)); Object.assign(pt, { on: keep.on }); if (k) { st.fling[k] = 0; tg = { k, x: t.clientX, y: t.clientY, at: performance.now(), v: 0, on: null, ok: quiet() }; } };
  const touchMove = e => {
    if (st.held) return e.preventDefault(); if (!tg || tg.on === false || e.touches.length !== 1) return; const t = e.touches[0], dy = tg.y - t.clientY, dx = tg.x - t.clientX, now = performance.now();
    if (tg.on === null) { if (!dx && !dy) return; if (Math.abs(dx) > Math.abs(dy)) return; tg.on = tg.ok && e.cancelable && st.can(tg.k, dy); if (!tg.on) return; if (press) { clearTimeout(press.timer); press = null; st.pressing = false; st.hoverAt(null); } }
    e.preventDefault(); st.scrollBy(tg.k, dy, true); tg.v = tg.v * .6 + dy / Math.max(8, now - tg.at) * 1000 * .4; tg.y = t.clientY; tg.at = now;
  };
  const touchEnd = () => { if (tg?.on && performance.now() - tg.at < 60) st.fling[tg.k] = Math.max(-2400, Math.min(2400, tg.v)); tg = null; };
  const on = [['pointerdown', down], ['pointermove', moved], ['pointerup', up], ['pointercancel', cancel], ['pointerleave', leave]];
  on.forEach(([k, f]) => el.addEventListener(k, f)); const raw = [['wheel', wheel], ['touchstart', touchStart], ['touchmove', touchMove], ['touchend', touchEnd], ['touchcancel', touchEnd]]; raw.forEach(([k, f]) => el.addEventListener(k, f, { passive: k !== 'wheel' && k !== 'touchmove' }));
  return () => { on.forEach(([k, f]) => el.removeEventListener(k, f)); raw.forEach(([k, f]) => el.removeEventListener(k, f)); };
}

export const Hand = {
  // 指の先の線が、高さ z の面に当たる点
  reach(z, out) { const c = this.camera; v.set(this.pt.x, this.pt.y, .5).unproject(c).sub(c.position); return out.copy(c.position).addScaledVector(v, (z - c.position.z) / v.z); },
  local(g, z, out) { const c = this.camera; v.set(this.pt.x, this.pt.y, .5).unproject(c).sub(c.position); w.copy(Z).applyQuaternion(g.quaternion); const o = out.set(0, 0, z).applyMatrix4(g.matrixWorld).sub(c.position), t = o.dot(w) / v.dot(w); return g.worldToLocal(out.copy(c.position).addScaledVector(v, t)); },
  // 指の下にある物
  pick(pad) {
    const p = new Vector3(); this.local(this.phone, .21, p);
    if (Math.abs(p.x) < 2.02 && Math.abs(p.y) < 4.19) {
      const x = p.x / K + 603, y = 1311 - p.y / K; const f = this.scroll.feed.x; if (y < Math.max(gridTop(f), IG.top - f)) return { type: 'phone' };
      const k = clamp(Math.floor(x / IG.px), 0, 2) + 3 * Math.floor((y + f - IG.top) / IG.py), id = this.ig[k], s = id && this.cell[id]; return s && s.mode === 'cell' ? { type: 'cell', s, id } : { type: 'phone' };
    }
    this.local(this.slab, .09, p);
    if (Math.abs(p.x) < 4.15 && Math.abs(p.y) < this.slabH / 2) {
      for (const id of this.site) { const s = this.tile[id]; if (s?.mode !== 'tile') continue; this.over(s, .05, p); if (p.z) return { type: 'tile', s, id }; } return { type: 'slab' };
    }
    let best = null; for (const s of this.desk) { this.over(s, pad, p); if (p.z && (!best || (s.lv || 0) >= (best.s.lv || 0))) best = { type: 'desk', s, id: s.id }; } return best;
  },
  over(s, pad, out) { this.reach(s.p.z, out).sub(s.p).applyQuaternion(qi.copy(s.q).invert()); out.z = Math.abs(out.x) < s.w / 2 + pad && Math.abs(out.y) < s.h / 2 + pad ? 1 : 0; return out; },
  hoverAt(h) {
    for (const s of this.sheets) s.hover.to = 0; if (!h?.s) return; h.s.hover.to = 1;
    if (h.type === 'cell' && this.tile[h.id]) this.tile[h.id].hover.to = 1; if (h.type === 'tile' && this.cell[h.id]) this.cell[h.id].hover.to = 1;   // 同じ写真が、両方で持ち上がる
  },
  grab(h) {
    const s = h.s; if (!s || (s.mode !== 'desk' && s.mode !== 'cell')) return; const o = { s, id: h.id, from: s.mode, out: s.mode === 'desk' };
    const g = this.over(s, 9, new Vector3()); g.x = clamp(g.x, -s.w / 2, s.w / 2); g.y = clamp(g.y, -s.h / 2, s.h / 2); o.g = new Vector2(g.x / s.w, g.y / s.h);
    if (s.mode === 'desk') { this.desk.splice(this.desk.indexOf(s), 1); this.toTop(); }   // 先頭に入るので、入る所を見せる
    // 曲がりの向き: つまんだ所から、紙の真ん中へ
    n.set(-g.x, -g.y); if (n.length() < .12) n.set(.6, -.8); s.dir.copy(n.normalize());
    const e = eu.setFromQuaternion(s.q, 'ZYX'); o.r = new Spring(e.z, 8, .32); o.r.to = e.z * .4; o.tx = new Spring(0, 12, .5); o.ty = new Spring(0, 12, .5);
    s.at(o.g.x * s.w, o.g.y * s.h, v).applyQuaternion(s.q).add(s.p); o.hand = [v.x, v.y, v.z].map((c, i) => new Spring(c, i < 2 ? 60 : 15, i < 2 ? .95 : .62)); o.v = new Vector3(); o.pv = new Vector3();
    o.size = new Spring(s.size, 13, .62); o.size.to = o.out ? this.deskSize(s) * 1.06 : s.size * 1.22; o.crop = new Spring(s.crop, 12, .9); o.crop.to = s.crop;
    s.mode = 'held'; s.hover.to = 0; this.held = o; this.hoverAt(null);
  },
  holdStep(dt) {
    const o = this.held, s = o.s, h = o.hand; this.reach(HOLD, w); h[0].to = w.x; h[1].to = w.y + (this.pt.touch ? .55 : 0);   // 指の時は、指で隠れない所まで上げる
    { const g = v.copy(s.p).sub(n3.set(h[0].x, h[1].x, h[2].x)); h[0].to += this.inside(h[0].to + g.x, s, 0, HOLD); h[1].to += this.inside(h[1].to + g.y, s, 1, HOLD); }   // 写真が枠の縁で切れないよう、枠の中に留める
    h[2].to = HOLD; h.forEach(c => c.step(dt));
    v.set(h[0].v, h[1].v, 0); o.v.lerp(v, 1 - Math.exp(-dt * 26)); const sp = o.v.length(), ax = (o.v.x - o.pv.x) / dt, ay = (o.v.y - o.pv.y) / dt; o.pv.copy(o.v);
    o.size.step(dt); o.crop.step(dt); s.size = o.size.x; s.crop = clamp(o.crop.x); s.paper = Math.min(1, s.paper + dt * 9); s.shape();
    // 動く向きの前が沈み、後ろが遅れて付いてくる
    o.tx.to = clamp(-o.v.y * .045, -.62, .62); o.ty.to = clamp(o.v.x * .045, -.62, .62); o.tx.step(dt); o.ty.step(dt);
    const gx = -o.g.x * s.w, gy = -o.g.y * s.h, c = Math.cos(o.r.x), d = Math.sin(o.r.x), rx = gx * c - gy * d, ry = gx * d + gy * c, fx = -o.v.x * .55 - ax * .012, fy = -o.v.y * .55 - ay * .012; o.r.v += clamp(rx * fy - ry * fx, -14, 14) * dt * 2.4; o.r.step(dt);
    eu.set(o.tx.x, o.ty.x, 0); s.q.setFromEuler(eu); q.setFromAxisAngle(Z, o.r.x); s.q.multiply(q);
    s.a.to = clamp(-.28 + sp * .15, -.28, 1.15); s.b.to = -.05; s.k.to = clamp(-.06 - sp * .010, -.2, 0); s.wave = Math.max(s.wave, Math.min(.16, sp * .009));
    s.at(o.g.x * s.w, o.g.y * s.h, w).applyQuaternion(s.q); s.p.set(h[0].x, h[1].x, h[2].x).sub(w);
    if (!o.out && !this.inPhone(h[0].x, h[1].x, .15)) this.pullOut(o);
    const near = o.out && this.inPhone(h[0].x, h[1].x, -.1); if (near !== this.peek) { this.peek = near; this.relayCells(); }
  },
  inPhone(x, y, m) { const p = this.phone.position, k = this.phone.scale.x; return Math.abs(x - p.x) < 2.02 * k + m && Math.abs(y - p.y) < 4.19 * k + m; },
  inSlab(x, y, m) { const p = this.slab.position, k = this.slab.scale.x; return Math.abs(x - p.x) < 4.15 * k + m && Math.abs(y - p.y) < this.slabH / 2 * k + m; },
  // スマホから外へ出した = 投稿を消した。サイトの同じ写真も、手元の 1 枚へ戻ってくる
  pullOut(o) {
    const { s, id } = o; o.out = true; o.size.to = this.deskSize(o.s) * 1.06; o.crop.to = 0; this.ig = this.ig.filter(x => x !== id); delete this.cell[id]; s.slot = null; this.relayCells(); this.recall(id, s);
  },
  recall(id, s) {
    const t = this.tile[id]; if (!t || t.mode !== 'tile') return; delete this.tile[id]; this.site = this.site.filter(x => x !== id); this.relayTiles(); if (!s || !this.seen(t)) return this.drop(t); t.mode = 'fly'; const o = {};
    this.flights.push(new Flight(t, { to: () => { o.p = s.p; o.q = s.q; o.size = s.size * .98; o.crop = s.crop; o.paper = 1; return o; }, T: .72, pre: .1, arc: 1.5, pitch: .6, land: .1, roll: .25, onLand: () => this.drop(t) }));
  },
  release(cancel) {
    const o = this.held, s = o.s; this.held = null; this.pt.seen = this.t; const vel = o.v.clone().clampLength(0, 30), x = s.p.x, y = s.p.y; s.b.to = 0;
    if (!o.out) return this.back(s);
    let go = false; if (!cancel) for (let i = 0; i <= 8 && !go; i++) { const k = i / 8 * .34, X = x + vel.x * k, Y = y + vel.y * k; go = this.inPhone(X, Y, .35) || this.inSlab(X, Y, 0); }
    if (go) { s.home ||= { i: 0 }; return this.post(s, vel); }
    if (this.peek) { this.peek = false; this.relayCells(); }
    this.putDown(s, x + vel.x * .09, y + vel.y * .09, o.r.x + o.r.v * .05, cancel);
  },
  back(s) { const o = {}; s.mode = 'fly'; this.flights.push(new Flight(s, { to: () => this.cellPose(s, o), T: .34, arc: .25, pitch: 0, land: .2, roll: 0, keep: 1, onLand: () => { s.mode = 'cell'; s.wave = 0; s.a.set(.2); s.a.to = s.b.to = s.k.to = 0; } })); },
  putDown(s, x, y, r, home) {
    const W = this.vw / 2 - s.w / 2 - .15, H = this.vh / 2 - s.h / 2 - .15, i = s.home?.i ?? 0; if (home && s.home?.x !== undefined) ({ x, y, r } = s.home); s.home = { x: clamp(x, -W, W), y: clamp(y, -H, H), r: Math.atan2(Math.sin(r), Math.cos(r)), i }; const h = s.home, o = { p: new Vector3(h.x, h.y, .03), q: new Quaternion().setFromAxisAngle(Z, h.r), size: this.deskSize(s), crop: 0, paper: 1 }; s.mode = 'fly';
    this.flights.push(new Flight(s, { to: () => o, T: .36, arc: .1, pitch: 0, land: .22, roll: 0, keep: 1, onLand: () => { s.mode = 'desk'; s.lv = this.level(s); this.desk.push(s); s.a.v += 3; } }));
  },
  tap(h) { if (h.type === 'desk') return this.post(h.s); if (h.type === 'cell' || h.type === 'tile') this.poke(h.id); },
  // 片方に触れると、もう片方の同じ写真も跳ねる
  poke(id) { const c = this.cell[id], t = this.tile[id]; if (c?.mode === 'cell') { c.slot.hop(.7); } if (t?.mode === 'tile') { this.after(.12, () => { if (t.mode === 'tile') { t.slot.hop(1.0); } }); } },
};
