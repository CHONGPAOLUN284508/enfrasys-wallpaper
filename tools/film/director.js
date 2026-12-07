/*
 * Promo film director for the sunken page. Runs inside the page (injected by
 * capture.mjs) and drives the real demo frame by frame on the engine's manual
 * clock: a drawn cursor, real input to the window, dock, digits and the glass
 * panel, a Screen Studio spring camera, and title cards on black.
 * Everything is a function of the frame number, so a capture is repeatable
 * and can be rendered at any resolution.
 *   __promo.init()      settle the scene, build the cursor and card layers
 *   __promo.frame(i)    apply frame i (t = i / 60) and advance the engine
 */
(() => {
  const FPS = 60;
  const DUR = 38;
  const e = window.sank.engine;
  const wm = window.sank.wm;
  const stage = document.querySelector('.lv-stage');
  const CHROME_H = 60;
  const log = [];

  // ---------------------------------------------------------------- easing (GSAP names)
  const E = {
    lin: (u) => u,
    p2io: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
    p3io: (u) => (u < 0.5 ? 8 * u ** 4 : 1 - Math.pow(-2 * u + 2, 4) / 2),
    p3o: (u) => 1 - Math.pow(1 - u, 4),
    p2o: (u) => 1 - Math.pow(1 - u, 3),
    expo: (u) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * u)),
    sio: (u) => -(Math.cos(Math.PI * u) - 1) / 2,
    p2i: (u) => u * u * u,
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

  // ---------------------------------------------------------------- spring camera
  // Screen Studio's screen spring: stiffness 170, damping 50, mass 3, 240 Hz
  const SPR = { k: 170, c: 50, m: 3, hz: 240 };
  const rect = (s, fx, fy) => {
    const cl = (t, frame, size) => {
      const lo = frame - size * s;
      return lo > 0 ? lo / 2 : Math.min(0, Math.max(lo, t));
    };
    return { s, tx: cl(960 - fx * s, 1920, 1920), ty: cl(540 - fy * s, 1080, 1080) };
  };
  const REGIONS = [
    { a: 12.7, b: 17.4, s: 1.22, fx: 960, fy: 740 },
    { a: 20.3, b: 25.6, s: 1.25, fx: 760, fy: 700 },
  ].map((r) => ({ ...r, T: rect(r.s, r.fx, r.fy) }));
  const REST = { s: 1, tx: 0, ty: 0 };
  const cam = (() => {
    const n = Math.ceil((DUR + 1) * SPR.hz) + 1;
    const dt = 1 / SPR.hz;
    const data = new Float64Array(n * 3);
    const st = { ...REST };
    const v = { s: 0, tx: 0, ty: 0 };
    const goal = (t) => (REGIONS.find((r) => t >= r.a && t < r.b) || { T: REST }).T;
    for (let i = 0; i < n; i++) {
      const g = goal(i * dt);
      if (i > 0)
        for (const k of ['s', 'tx', 'ty']) {
          const acc = (-SPR.k * (st[k] - g[k]) - SPR.c * v[k]) / SPR.m;
          v[k] += acc * dt;
          st[k] += v[k] * dt;
        }
      data[i * 3] = st.s;
      data[i * 3 + 1] = st.tx;
      data[i * 3 + 2] = st.ty;
    }
    return (t) => {
      const f = clamp(t * SPR.hz, 0, n - 1);
      const i = Math.floor(f);
      const j = Math.min(n - 1, i + 1);
      const u = f - i;
      const L = (k) => data[i * 3 + k] + (data[j * 3 + k] - data[i * 3 + k]) * u;
      return { s: L(0), tx: L(1), ty: L(2) };
    };
  })();
  let C = { ...REST };
  const toClient = (p) => ({ x: p.x * C.s + C.tx, y: p.y * C.s + C.ty });
  const toStage = (c) => ({ x: (c.x - C.tx) / C.s, y: (c.y - C.ty) / C.s });

  // ---------------------------------------------------------------- where things are (stage px)
  const elCenter = (el, fx = 0.5, fy = 0.5) => {
    const r = el.getBoundingClientRect();
    return toStage({ x: r.left + r.width * fx, y: r.top + r.height * fy });
  };
  const bodyAt = (b, ox = 0, oy = 0) => {
    // content px (y up) to stage px: the window is level while we aim
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const x = b.x + c * ox - s * oy;
    const y = b.y + s * ox + c * oy;
    return { x: wm.x + x, y: wm.y + CHROME_H + (e.H - y) };
  };
  const dockItems = () => [...document.querySelectorAll('.mac-dock-item')];
  const dockItem = (label) => dockItems().find((d) => d.textContent.trim() === label);
  const panelBtn = (label) => [...document.querySelectorAll('.lg-b')].find((b) => b.textContent.includes(label));
  const slider = () => document.querySelectorAll('.lg-s input')[0];
  const sliderThumb = (v) => {
    const el = slider();
    const r = el.getBoundingClientRect();
    const k = (v * 100 - +el.min) / (+el.max - +el.min);
    return toStage({ x: r.left + 10 + (r.width - 20) * k, y: r.top + r.height / 2 });
  };
  const toolbarSpot = () => ({ x: wm.x + 380, y: wm.y + 30 });

  // ---------------------------------------------------------------- cursor path
  // keys: { t, at: () => point, ease } ; a point is resolved when its move begins
  const KEYS = [
    { t: 2.3, at: () => ({ x: 1990, y: 1120 }) },
    { t: 3.05, at: () => elCenter(dockItem('Trash'), 0.4, 0.45), ease: E.p3o },
    { t: 4.35, at: () => elCenter(dockItem('Mail'), 0.5, 0.5), ease: E.p2io },
    { t: 4.95, at: () => elCenter(dockItem('Safari'), 0.55, 0.5), ease: E.p2io },
    { t: 5.6, hold: true },
    { t: 6.6, at: toolbarSpot, ease: E.p3io },
    { t: 10.3, hold: true },
    // the window drag is driven by the window path below (cursor rides the window)
    { t: 14.45, ride: true },
    { t: 15.5, at: () => ({ x: 1530, y: 600 }), ease: E.p3io },
    { t: 20.25, hold: true },
    { t: 21.0, at: () => bodyAt(e.digits[0], 0, e.digits[0].spec.h * 0.22), ease: E.p3io, track: true },
    { t: 21.1, at: () => bodyAt(e.digits[0], 0, e.digits[0].spec.h * 0.22), ease: E.lin, track: true },
    { t: 22.2, rel: { x: 25, y: -180 }, ease: E.p2io },
    { t: 22.45, rel: { x: -40, y: 175 }, ease: E.p2i },
    { t: 22.65, hold: true },
    { t: 23.6, at: () => bodyAt(e.extras[0], -e.extras[0].spec.w * 0.15, 0), ease: E.p3io, track: true },
    { t: 23.7, at: () => bodyAt(e.extras[0], -e.extras[0].spec.w * 0.15, 0), ease: E.lin, track: true },
    { t: 24.0, rel: { x: -70, y: -210 }, ease: E.p2i },
    { t: 24.2, hold: true },
    { t: 25.6, at: () => ({ x: 1260, y: 540 }), ease: E.p3io },
    { t: 28.1, hold: true },
    { t: 28.9, at: () => elCenter(panelBtn('Send a wave'), 0.62, 0.62), ease: E.p3io },
    { t: 29.5, hold: true },
    { t: 30.05, at: () => elCenter(panelBtn('Bubbles'), 0.6, 0.6), ease: E.p3io },
    { t: 30.5, hold: true },
    { t: 31.05, at: () => sliderThumb(e.targetFill), ease: E.p3io },
    // the slider drag is driven below (cursor rides the thumb)
    { t: 32.15, ride: true },
    { t: 32.6, at: () => elCenter(document.querySelector('.lg-title'), 0.35, 0.5), ease: E.p3io },
    { t: 32.65, hold: true },
    { t: 33.45, rel: { x: 270, y: 24 }, ease: E.p2io },
    { t: 34.0, hold: true },
  ];
  // each move is resolved when it begins (targets move: the window, the digits)
  const segs = [];
  const cursor = { x: 1990, y: 1120, ride: null };
  const cursorAt = (t) => {
    if (t < KEYS[0].t) {
      Object.assign(cursor, KEYS[0].at());
      return;
    }
    const k = KEYS.findIndex((q) => q.t > t);
    if (k < 0) return;
    const key = KEYS[k];
    if (!segs[k]) {
      const from = { x: cursor.x, y: cursor.y };
      let p = null;
      if (key.at) p = key.at();
      else if (key.rel) p = { x: from.x + key.rel.x, y: from.y + key.rel.y };
      segs[k] = { from, p, a: KEYS[k - 1].t, b: key.t, ease: key.ease || E.p3io, kind: key.hold ? 'hold' : key.ride ? 'ride' : 'move' };
    }
    const r = segs[k];
    // a move onto something that floats keeps aiming at it until it arrives
    if (key.track && r.kind === 'move') r.p = key.at();
    if (r.kind === 'hold') return;
    if (r.kind === 'ride') {
      if (cursor.ride) Object.assign(cursor, cursor.ride());
      return;
    }
    const u = r.ease(seg(t, r.a, r.b));
    // a slight arc, as a hand moves a mouse
    const dx = r.p.x - r.from.x;
    const dy = r.p.y - r.from.y;
    const arc = Math.sin(Math.PI * u) * 0.08;
    cursor.x = r.from.x + dx * u - dy * arc;
    cursor.y = r.from.y + dy * u + dx * arc;
  };

  // ---------------------------------------------------------------- one-off actions
  const ACT = [];
  const at = (t, fn) => ACT.push({ t, fn, done: false });
  const span = [];
  const during = (a, b, fn) => span.push({ a, b, fn });

  // dock: magnification and the hovered icon's name, by the cursor's position
  let dockK = 0;
  during(2.3, 9.0, (t) => {
    const items = dockItems();
    const dock = document.querySelector('.mac-dock').getBoundingClientRect();
    const c = toClient(cursor);
    const near = clamp(1 - (dock.top - 30 - c.y) / 90, 0, 1);
    dockK += (near - dockK) * 0.25;
    let hover = null;
    for (const el of items) {
      el.style.transition = 'none';
      const r = el.getBoundingClientRect();
      const w = r.width / (parseFloat(el.dataset.s || '1') || 1);
      const d = Math.abs(c.x - (r.left + r.width / 2)) / w;
      const s = 1 + 0.38 * Math.max(0, 1 - d / 2.8) ** 2 * dockK;
      el.dataset.s = String(s);
      const bounce = +(el.dataset.bounce || -1);
      let by = 0;
      if (bounce >= 0) {
        // the app's launch bounce, frame by frame
        const q = (t - bounce) / 0.75;
        if (q >= 0 && q < 1) by = q < 0.3 ? -24 * E.p2o(q / 0.3) : q < 0.55 ? -24 * (1 - E.p2i((q - 0.3) / 0.25)) : q < 0.75 ? -9 * E.p2o((q - 0.55) / 0.2) : -9 * (1 - E.p2i((q - 0.75) / 0.25));
      }
      el.style.transform = `translateY(${by}px) scale(${s})`;
      el.style.margin = `0 ${(s - 1) * 24}px`;
      if (dockK > 0.6 && c.x >= r.left && c.x <= r.right) hover = el;
    }
    for (const el of items) {
      const tip = el.querySelector('.mac-tip');
      if (!tip) continue;
      tip.style.transition = 'none';
      const on = el === hover ? 1 : 0;
      const o = +(tip.dataset.o || 0);
      const n = o + (on - o) * 0.35;
      tip.dataset.o = String(n);
      tip.style.opacity = String(n);
    }
  });
  at(5.0, (t) => {
    const s = dockItem('Safari');
    s.dataset.bounce = String(t);
    log.push({ t, ev: 'click' });
  });

  // the window: dragged in a wide arc, then shaken
  let drag = null;
  const winPath = (t) => {
    // offset of the window from where the drag began
    if (t < 11.2) return { x: -170 * E.p2io(seg(t, 10.3, 11.2)), y: -30 * E.p2io(seg(t, 10.3, 11.2)) };
    if (t < 12.2) {
      const u = E.p2io(seg(t, 11.2, 12.2));
      return { x: -170 + 320 * u, y: -30 + 50 * u };
    }
    if (t < 12.9) {
      const u = E.p2io(seg(t, 12.2, 12.9));
      return { x: 150 - 150 * u, y: 20 - 20 * u };
    }
    if (t < 14.35) {
      const q = t - 12.9;
      const env = Math.min(1, q / 0.15) * Math.min(1, (14.35 - t) / 0.25);
      return { x: 85 * Math.sin(2 * Math.PI * 2.6 * q) * env, y: 10 * Math.sin(2 * Math.PI * 5.2 * q) * env };
    }
    return { x: 0, y: 0 };
  };
  at(10.3, (t) => {
    const c = toClient(cursor);
    drag = { x0: cursor.x, y0: cursor.y };
    wm.beginDrag(c.x, c.y, false);
    log.push({ t, ev: 'dragStart' });
  });
  during(10.3, 14.4, (t) => {
    if (!drag) return;
    const o = winPath(t);
    cursor.x = drag.x0 + o.x;
    cursor.y = drag.y0 + o.y;
    const c = toClient(cursor);
    wm.moveDrag(c.x, c.y);
  });
  at(12.9, (t) => log.push({ t, ev: 'shake' }));
  at(14.4, (t) => {
    wm.endDrag();
    drag = null;
    log.push({ t, ev: 'dragEnd' });
  });

  // grab the left 4, lift it out, throw it back
  const grabDown = (t, what) => {
    const c = toClient(cursor);
    e.pointerDown(c.x, c.y);
    log.push({ t, ev: 'grab', what, ok: !!e.grab });
  };
  const grabMove = () => {
    const c = toClient(cursor);
    e.pointerMove(c.x, c.y);
  };
  at(21.05, (t) => grabDown(t, 'digit'));
  during(21.05, 22.45, grabMove);
  at(22.45, (t) => {
    grabMove();
    e.pointerUp();
    log.push({ t, ev: 'throw' });
  });
  at(23.65, (t) => grabDown(t, 'cta'));
  during(23.65, 24.0, grabMove);
  at(24.0, (t) => {
    grabMove();
    e.pointerUp();
    log.push({ t, ev: 'flick' });
  });

  // the glass panel
  const press = (t, label, a) => {
    const b = panelBtn(label);
    b.style.transition = 'none';
    b.dataset.press = String(t);
    b.click();
    log.push({ t, ev: a });
  };
  during(28.0, 34.0, (t) => {
    for (const b of document.querySelectorAll('.lg-b')) {
      const p = +(b.dataset.press || -9);
      const q = (t - p) / 0.24;
      const s = q >= 0 && q < 1 ? 1 - 0.045 * Math.sin(Math.PI * q) : 1;
      b.style.transform = `scale(${s})`;
    }
  });
  at(29.0, (t) => press(t, 'Send a wave', 'wave'));
  at(30.1, (t) => press(t, 'Bubbles', 'bubbles'));
  let sl = null;
  at(31.1, (t) => {
    sl = { v0: e.targetFill };
    cursor.ride = () => sliderThumb(sl.v);
    log.push({ t, ev: 'pour' });
  });
  during(31.1, 32.15, (t) => {
    if (!sl) return;
    sl.v = sl.v0 + 0.12 * E.p2io(seg(t, 31.1, 32.1));
    const el = slider();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, String(Math.round(sl.v * 100)));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    Object.assign(cursor, sliderThumb(sl.v));
  });
  at(32.15, () => {
    cursor.ride = null;
  });
  const lg = () => document.querySelector('.lg');
  const panelEv = (type) => {
    const c = toClient(cursor);
    const target = document.querySelector('.lg-title');
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: c.x, clientY: c.y, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  };
  at(32.65, (t) => {
    panelEv('pointerdown');
    log.push({ t, ev: 'panelDrag' });
  });
  during(32.65, 33.45, () => panelEv('pointermove'));
  at(33.45, (t) => {
    panelEv('pointerup');
    log.push({ t, ev: 'panelDrop' });
  });

  // ---------------------------------------------------------------- title cards
  const CARDS = [
    { a: 0.0, b: 2.0, lines: [['Most', '404', 'pages'], ['are', 'a', 'dead', 'end.']] },
    { a: 8.0, b: 10.0, lines: [['Real', 'water.'], ['Real', 'physics.']], accent: ['water.'] },
    { a: 18.0, b: 20.0, lines: [['Grab', 'anything.']] },
    { a: 26.0, b: 28.0, lines: [['Liquid', 'Glass', 'controls.']], accent: ['Liquid', 'Glass'] },
    { a: 34.0, b: 99, lines: [['Lost', 'at', 'Sea.']], end: true },
  ];
  let cardLayer;
  const buildCards = () => {
    cardLayer = document.createElement('div');
    cardLayer.className = 'promo-cards';
    cardLayer.innerHTML = `<style>
      .promo-cards{position:fixed;inset:0;z-index:100000;pointer-events:none;font-family:'Inter',sans-serif;-webkit-font-smoothing:antialiased;}
      .promo-card{position:absolute;inset:0;background:#000;display:none;flex-direction:column;align-items:center;justify-content:center;gap:6px;}
      .promo-line{display:flex;gap:0.24em;font-size:112px;font-weight:600;letter-spacing:-0.035em;line-height:1.08;color:#f5f6f7;}
      .promo-mask{display:inline-block;overflow:hidden;padding:0.06em 0.02em 0.12em;margin:-0.06em -0.02em -0.12em;}
      .promo-w{display:inline-block;will-change:transform;}
      .promo-w.acc{color:#8fe6da;}
      .promo-end .promo-line{font-size:120px;}
      .promo-sub{font-size:40px;font-weight:500;color:rgba(214,219,224,.82);letter-spacing:-0.01em;margin-top:26px;}
      .promo-logo{display:flex;align-items:center;gap:18px;font-size:44px;font-weight:600;color:#f5f6f7;margin-bottom:40px;letter-spacing:-0.01em;}
      .promo-logo svg{width:58px;height:58px;}
    </style>`;
    for (const c of CARDS) {
      const d = document.createElement('div');
      d.className = 'promo-card' + (c.end ? ' promo-end' : '');
      let html = '';
      if (c.end)
        html += `<div class="promo-logo promo-fade"><svg viewBox="0 0 32 32"><defs><linearGradient id="pl-a" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7af2df"/><stop offset="1" stop-color="#4cc6f0"/></linearGradient></defs><g fill="none" stroke="url(#pl-a)" stroke-linecap="round"><path d="M3 11.5c3.3-3.4 6.7-3.4 10 0s6.7 3.4 10 0c2-2 4-2.6 6-1.6" stroke-width="3.4"/><path d="M3 18.5c3.3-3.4 6.7-3.4 10 0s6.7 3.4 10 0c2-2 4-2.6 6-1.6" stroke-width="2.7" opacity=".78"/><path d="M7 25c2.6-2.6 5.4-2.6 8 0s5.4 2.6 8 0" stroke-width="2.1" opacity=".55"/></g></svg>TideLab</div>`;
      for (const line of c.lines)
        html += `<div class="promo-line">${line.map((w) => `<span class="promo-mask"><span class="promo-w${c.accent?.includes(w) ? ' acc' : ''}">${w}</span></span>`).join('')}</div>`;
      if (c.end) html += `<div class="promo-sub promo-fade">A 404 made of real water, physics and Liquid Glass.</div>`;
      d.innerHTML = html;
      cardLayer.appendChild(d);
      c.el = d;
      c.words = [...d.querySelectorAll('.promo-w')];
      c.fades = [...d.querySelectorAll('.promo-fade')];
    }
    document.body.appendChild(cardLayer);
  };
  const drawCards = (t) => {
    for (const c of CARDS) {
      const on = t >= c.a && t < c.b;
      c.el.style.display = on ? 'flex' : 'none';
      if (!on) continue;
      // pre-rolled: on a card's first frame its words are already rising
      const lt = t - c.a + (c.end ? -0.1 : 0.2);
      c.words.forEach((w, i) => {
        // each word rises through its mask, decelerating to a stop
        const u = clamp((lt - i * 0.07) / 0.75, 0, 1);
        const k = E.expo(u);
        w.style.transform = `translateY(${(1 - k) * 108}%)`;
        w.style.filter = k < 0.995 ? `blur(${(1 - k) * 10}px)` : 'none';
        w.style.opacity = String(clamp(u * 3, 0, 1));
      });
      c.fades.forEach((f, i) => {
        const u = clamp((t - c.a - (i === 0 ? -0.3 : 0.8)) / 0.8, 0, 1);
        const k = E.p3o(u);
        f.style.opacity = String(k);
        f.style.transform = `translateY(${(1 - k) * 18}px)`;
      });
    }
  };

  // ---------------------------------------------------------------- the cursor
  let cur;
  const buildCursor = () => {
    cur = document.createElement('div');
    cur.className = 'promo-cursor';
    cur.innerHTML = `<svg width="34" height="34" viewBox="0 0 34 34"><path d="M7 4.5l18.2 13.1-8 1.3 4.6 9.4-3.7 1.8-4.6-9.5-6.5 5.6z" fill="#0b0b0c" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/></svg>`;
    Object.assign(cur.style, { position: 'absolute', left: '0', top: '0', width: '34px', height: '34px', zIndex: '99999', pointerEvents: 'none', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))', marginLeft: '-7px', marginTop: '-4.5px' });
    stage.appendChild(cur);
  };

  // ---------------------------------------------------------------- the clock
  let frameNo = -1;
  window.__promo = {
    DUR,
    FPS,
    log,
    init() {
      e.manualClock(true);
      // the page's own timing (pointer speeds, the panel's lean) follows the film clock
      performance.now = () => e.simNow;
      // a settled tank to open on
      e.reset();
      e.advance(7);
      buildCards();
      buildCursor();
      document.querySelectorAll('.mac-dock-item, .mac-tip, .lg-b').forEach((el) => (el.style.transition = 'none'));
      return { W: e.W, H: e.H, win: [wm.x, wm.y, wm.w, wm.h] };
    },
    frame(i) {
      if (i !== frameNo + 1) throw new Error(`frames must run in order: ${frameNo} -> ${i}`);
      frameNo = i;
      const t = i / FPS;
      // camera
      C = cam(t);
      stage.style.transformOrigin = '0 0';
      stage.style.transform = `translate(${C.tx}px, ${C.ty}px) scale(${C.s})`;
      wm.stageScale = C.s;
      // cursor and input
      cursorAt(t);
      for (const a of ACT) if (!a.done && t >= a.t) {
        a.done = true;
        a.fn(t);
      }
      for (const s of span) if (t >= s.a && t < s.b) s.fn(t);
      cur.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
      cur.style.opacity = t < 2.3 || t >= 34 ? '0' : '1';
      // physics, water and every animation, one 60 fps step
      const splashes0 = e.world.splashes.length;
      e.advance(1 / FPS);
      void splashes0;
      drawCards(t);
      return t;
    },
  };
  // the splashes, for the sound
  const orig = e.audio.splash.bind(e.audio);
  e.audio.splash = (size, speed) => {
    log.push({ t: frameNo / FPS, ev: 'splash', size: Math.round(size), speed: Math.round(speed) });
    return orig(size, speed);
  };
})();
