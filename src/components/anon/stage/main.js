// LP の枠に載せる入口。ここだけ先に読み(2 KB ほど)、枠が見える所に近づいたら 3D の本体を読む。
//
//   import { mount } from './linked.js';
//   const m = mount(document.getElementById('stage'), { base: '/lp/' });
//   m.destroy();
//
// 画像ごとに URL が違う置き方(束ねる道具が、名前にハッシュを付けるなど)では、base の代わりに files: { 'ig.webp': '…', 'p2-l.webp': '…' } を渡す。
// el の中に <img data-still> を置いておくと、読む間・3D が使えない時・動きを減らす設定の時は、その静止画のまま。

export const stage = () => import('./stage.js');

export function mount(el, opt = {}) {
  const o = { base: './', files: null, ground: '#ffffff', layout: null, auto: true, dpr: 2, motion: null, label: null, ...opt };
  const calm = o.motion === 'reduce' || (o.motion === null && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const m = { stage: null, state: 'still', fps: 0, paused: false, onState: null }; let dead = false, lost = false, seen = false, live = false, near = null, view = null, ro = null;
  const say = s => { m.state = s; el.dataset.state = s; m.onState?.(s); };
  if (o.label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', o.label); }
  const play = () => { const s = m.stage; if (!s || dead || lost || !live) return; if (seen && !m.paused && !document.hidden) { s.run(); say('play'); } else { s.stop(); say(m.paused ? 'pause' : 'wait'); } };   // wait = 枠が見えるのを待っている
  const start = async () => {
    near?.disconnect(); say('load');
    try {
      const { Stage } = await stage(); if (dead) return;
      const px = el.clientWidth * Math.min(o.dpr, devicePixelRatio || 1), s = new Stage(el, { ...o, hidden: true, img: o.base + 'img/', size: px > 1150 ? 'l' : 's' });
      await s.load(); if (dead) return s.destroy();
      s.toStill(); s.render();   // 静止画に写した瞬間まで進めておき、その続きから動き出す
      const c = s.gl.domElement, still = el.querySelector('[data-still]'); c.style.transition = 'opacity .25s';
      // 下の静止画は、3D が濃く出きってから隠す(途中で隠すと、画面が一瞬透ける)
      const done = () => { if (live || dead || lost) return; live = true; c.style.transition = 'none'; c.style.opacity = 1; if (still) still.style.visibility = 'hidden'; play(); };
      requestAnimationFrame(() => { c.style.opacity = 1; setTimeout(done, 270); });
      s.onLost = () => { lost = true; s.stop(); s.unbind(); c.style.opacity = 0; if (still) still.style.visibility = ''; say('still'); }; m.stage = s; watch(s); setTimeout(() => s.more(), 600);
    } catch (e) { console.warn('[linked] 静止画のままにします', e); say('still'); }
  };
  // 描くのが遅い機械では、細かさを下げる。余裕が戻ったら 1 度だけ上げ直す(一時的に重かっただけの時のため)
  const watch = s => {
    let n = 0, sum = 0, good = 0, tries = 0; const top = Math.min(s.opt.dpr, devicePixelRatio || 1);
    s.onFrame = dt => {
      sum += dt; if (++n < 40) return; const f = sum / n; m.fps = 1 / f; n = sum = 0;
      if (f > 1 / 42 && s.opt.dpr > 1) { s.opt.dpr = Math.max(1, Math.min(s.opt.dpr, top) - .35); good = 0; s.resize(); }
      else if (s.opt.dpr < top && tries < 1) { good = f < 1 / 57 ? good + 1 : 0; if (good > 15) { tries++; good = 0; s.opt.dpr = top; s.resize(); } }
    };
  };
  if (!calm && 'IntersectionObserver' in globalThis) {
    near = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) start(); }, { rootMargin: '400px 0px' }); near.observe(el);
    view = new IntersectionObserver(e => { const r = e.at(-1).intersectionRatio; seen = seen ? r > .06 : r > .16; play(); }, { threshold: [0, .07, .17, .4] }); view.observe(el);   // 低い窓では、開いた直後に枠の 2 割ほどしか見えない。それでも動き出す
    ro = new ResizeObserver(() => { const s = m.stage; if (s && (s.cw !== el.clientWidth || s.ch !== el.clientHeight)) { s.resize(); s.render(); } }); ro.observe(el);
    document.addEventListener('visibilitychange', play);
  }
  say('still');
  m.pause = v => { m.paused = v; play(); }; m.restart = () => { m.stage?.reset(); };
  m.destroy = () => { dead = true; near?.disconnect(); view?.disconnect(); ro?.disconnect(); document.removeEventListener('visibilitychange', play); m.stage?.destroy(); m.stage = null; const i = el.querySelector('[data-still]'); if (i) i.style.visibility = ''; };
  return m;
}
