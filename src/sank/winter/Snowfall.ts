import type { WindowManager } from '../../engine/WindowManager';

/**
 * Snow over the desktop, on two canvases the size of the stage: one behind
 * the browser window (the far flakes, hidden by the window as they pass
 * behind it) and one in front of it (the near flakes, a few big out-of-focus
 * ones, the snow settled on the window and on the Dock, icicles under the
 * window, and the clumps shaken off).
 *
 * Flakes have a depth z (0 far … 1 at the lens): size, speed, sway, drift
 * with the wind and brightness all follow it, so the snowfall has parallax.
 * Flakes at the window's depth that land on its top edge settle there. The
 * snow on the window slides off when it is shaken or tilted.
 *
 * Stage px, y down. All motion is on the engine's clock (update(dt)).
 */

interface Flake {
  x: number;
  y: number;
  z: number;
  r: number;
  vy: number;
  sw: number;
  sf: number;
  ph: number;
  a: number;
  age: number;
  bokeh: boolean;
}

interface Clump {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
}

interface Icicle {
  /** position along the bottom edge, fraction of the width */
  fx: number;
  len: number;
  w: number;
  /** grows once the frost passes this */
  at: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function sprite(size: number, stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

const CAP_N = 120;
const DOCK_N = 80;

export class Snowfall {
  /** how hard it snows, 0..1 (eased toward the target the winter mode sets) */
  amount = 0;
  target = 0;
  /** how far the icicles under the window have grown, 0..1 */
  icicles = 0;
  /** snow settles on the window's top edge and icicles hang under it (a phone's page fills the screen: it has no edges to show) */
  windowEdges = true;
  wind = -14;
  /** a thaw: the settled snow melts away at this many px a second */
  melt = 0;
  /** the falling snow's visibility (a thaw fades it out; at 0 with no target the flakes are dropped) */
  fade = 1;
  private t = 0;
  private flakes: Flake[] = [];
  private clumps: Clump[] = [];
  private capWin = new Float32Array(CAP_N);
  private capDock = new Float32Array(DOCK_N);
  private profW = new Float32Array(CAP_N);
  private profD = new Float32Array(DOCK_N);
  private ice: Icicle[] = [];
  private bctx: CanvasRenderingContext2D;
  private fctx: CanvasRenderingContext2D;
  private far = sprite(48, [
    [0, 'rgba(250,246,255,1)'],
    [0.5, 'rgba(250,246,255,0.85)'],
    [1, 'rgba(250,246,255,0)'],
  ]);
  private near = sprite(64, [
    [0, 'rgba(255,252,253,1)'],
    [0.42, 'rgba(255,250,252,0.92)'],
    [0.7, 'rgba(255,250,252,0.35)'],
    [1, 'rgba(255,250,252,0)'],
  ]);
  private soft = sprite(96, [
    [0, 'rgba(255,248,252,0.55)'],
    [0.55, 'rgba(255,248,252,0.38)'],
    [0.85, 'rgba(255,248,252,0.1)'],
    [1, 'rgba(255,248,252,0)'],
  ]);
  private W = 0;
  private H = 0;
  private q = 1;
  private dock: { x: number; y: number; w: number; h: number } | null = null;
  private dockAt = -1;
  private shown = false;

  constructor(
    private back: HTMLCanvasElement,
    private front: HTMLCanvasElement,
    private wm: WindowManager,
    private dockEl: () => HTMLElement | null,
    /** an explicit pixel ratio (`?pr=`, per stage px) lifts the usual 2× cap */
    private pr?: number,
  ) {
    this.bctx = back.getContext('2d')!;
    this.fctx = front.getContext('2d')!;
    for (let i = 0; i < CAP_N; i++) this.profW[i] = 0.75 + 0.5 * (0.5 + 0.3 * Math.sin(i * 0.31 + 1.3) + 0.2 * Math.sin(i * 0.83 + 0.2));
    for (let i = 0; i < DOCK_N; i++) this.profD[i] = 0.75 + 0.5 * (0.5 + 0.3 * Math.sin(i * 0.37 + 2.1) + 0.2 * Math.sin(i * 0.9 + 1.0));
    // icicles: a few long ones, many short, never in the rounded corners
    for (let fx = rand(0.03, 0.05); fx < 0.97; fx += rand(0.018, 0.05)) {
      const long = Math.random() < 0.22;
      this.ice.push({ fx, len: long ? rand(26, 46) : rand(5, 18), w: long ? rand(4.5, 7) : rand(2.4, 4.5), at: rand(0.25, 0.9) });
    }
  }

  get active() {
    return this.shown;
  }

  /** everything gone: no flakes, no settled snow */
  clear() {
    this.flakes = [];
    this.clumps = [];
    this.capWin.fill(0);
    this.capDock.fill(0);
    this.amount = 0;
    this.target = 0;
    this.icicles = 0;
    this.melt = 0;
    this.fade = 1;
    this.show(false);
  }

  private show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.back.style.display = on ? 'block' : 'none';
    this.front.style.display = on ? 'block' : 'none';
    if (!on) {
      this.bctx.setTransform(1, 0, 0, 1, 0, 0);
      this.bctx.clearRect(0, 0, this.back.width, this.back.height);
      this.fctx.setTransform(1, 0, 0, 1, 0, 0);
      this.fctx.clearRect(0, 0, this.front.width, this.front.height);
    }
  }

  private size() {
    const wm = this.wm;
    const q = this.pr ?? Math.min(2, (window.devicePixelRatio || 1) * wm.stageScale);
    if (wm.stageW === this.W && wm.stageH === this.H && q === this.q) return;
    this.W = wm.stageW;
    this.H = wm.stageH;
    this.q = q;
    for (const c of [this.back, this.front]) {
      c.width = Math.round(this.W * q);
      c.height = Math.round(this.H * q);
      c.style.width = `${this.W}px`;
      c.style.height = `${this.H}px`;
    }
  }

  private spawn(fill: boolean) {
    const bokeh = Math.random() < 0.012;
    const z = bokeh ? rand(0.94, 1) : Math.pow(Math.random(), 1.55) * 0.93;
    const r = bokeh ? rand(8, 20) : (0.55 + z * z * 3.3) * rand(0.78, 1.25);
    this.flakes.push({
      x: rand(-40, this.W + 40),
      y: fill ? rand(-30, this.H) : rand(-40, -6),
      z,
      r,
      vy: bokeh ? rand(170, 250) : (24 + 125 * z) * rand(0.8, 1.2),
      sw: (5 + 32 * z) * rand(0.6, 1.3),
      sf: rand(0.45, 1.5),
      ph: rand(0, 6.28),
      a: bokeh ? rand(0.16, 0.28) : (0.32 + 0.6 * z) * rand(0.75, 1),
      age: fill ? 0 : 1,
      bokeh,
    });
  }

  update(dt: number, motion: { ax: number; ay: number; vx: number }) {
    this.t += dt;
    const t = this.t;
    // snowfall eases in and out
    this.amount += (this.target - this.amount) * Math.min(1, dt * 0.6);
    if (this.target === 0 && this.amount < 0.004) this.amount = 0;
    if (this.target === 0 && this.fade <= 0) {
      this.amount = 0;
      this.flakes.length = 0;
    }
    const capTotal = this.capWin.reduce((s, v) => s + v, 0) + this.capDock.reduce((s, v) => s + v, 0);
    const busy = this.amount > 0 || this.flakes.length > 0 || this.clumps.length > 0 || capTotal > 0.5 || this.icicles > 0.001;
    this.show(busy);
    if (!busy) return;
    this.size();
    const W = this.W;
    const H = this.H;
    const wm = this.wm;
    // the wind: a steady drift with slow gusts
    this.wind = -12 - 22 * Math.max(0, Math.sin(t * 0.11 + 1.2)) * Math.sin(t * 0.37) - 8 * Math.sin(t * 0.053);
    const want = Math.round(this.amount * 1150 * ((W * H) / (1920 * 1080)));
    const deficit = want - this.flakes.length;
    // while it starts, flakes appear all over (fading in); after that they come in from the top
    for (let i = 0; i < Math.min(deficit, 40); i++) this.spawn(deficit > want * 0.15);

    // the window's top edge, for flakes that land on it
    const ang = wm.angle;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const cx = wm.x + wm.w / 2;
    const cy = wm.y + wm.h / 2;
    const winOn = this.windowEdges && wm.state !== 'minimized' && wm.state !== 'closed';
    if (t - this.dockAt > 0.5 || !this.dock) this.measureDock();
    const dock = this.dock;

    const F = this.flakes;
    let w = 0;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      f.age += dt;
      const py = f.y;
      f.x += (this.wind * (0.3 + 0.9 * f.z) + Math.cos(t * f.sf + f.ph) * f.sw) * dt;
      f.y += f.vy * dt;
      if (f.x < -50) f.x += W + 100;
      if (f.x > W + 50) f.x -= W + 100;
      // landing on the window's top edge (only flakes at about its depth)
      if (winOn && Math.abs(f.z - 0.5) < 0.09 && !f.bokeh) {
        const lx = ca * (f.x - cx) + sa * (f.y - cy) + wm.w / 2;
        const ly = -sa * (f.x - cx) + ca * (f.y - cy) + wm.h / 2;
        const lpy = -sa * (f.x - cx) + ca * (py - cy) + wm.h / 2;
        if (lx > 10 && lx < wm.w - 10) {
          const bin = Math.min(CAP_N - 1, Math.max(0, Math.round(((lx - 4) / (wm.w - 8)) * (CAP_N - 1))));
          const top = -this.capWin[bin];
          if (lpy < top && ly >= top) {
            this.bump(this.capWin, bin, f.r * 0.5);
            if (want >= F.length) this.recycle(f);
            else continue;
          }
        }
      }
      // and on the Dock
      if (dock && f.z > 0.55 && f.z < 0.78 && f.x > dock.x + 14 && f.x < dock.x + dock.w - 14 && py < dock.y - 0.5 && f.y >= dock.y) {
        const bin = Math.round(((f.x - dock.x) / dock.w) * (DOCK_N - 1));
        this.bump(this.capDock, bin, f.r * 0.4);
        if (want >= F.length) this.recycle(f);
        else continue;
      }
      if (f.y > H + f.r + 4) {
        if (F.length - (i - w) > want) continue; // fewer flakes now: let this one go
        this.recycle(f);
      }
      F[w++] = f;
    }
    F.length = w;

    // snow builds up on the window and the Dock while it falls
    const k = this.amount;
    for (let i = 0; i < CAP_N; i++) this.capWin[i] = Math.min(15 * this.profW[i], this.capWin[i] + dt * 0.28 * k * this.profW[i]);
    for (let i = 0; i < DOCK_N; i++) this.capDock[i] = Math.min(9 * this.profD[i], this.capDock[i] + dt * 0.2 * k * this.profD[i]);
    if (this.melt > 0) {
      for (let i = 0; i < CAP_N; i++) this.capWin[i] = Math.max(0, this.capWin[i] - dt * this.melt * this.profW[i]);
      for (let i = 0; i < DOCK_N; i++) this.capDock[i] = Math.max(0, this.capDock[i] - dt * this.melt * 0.7 * this.profD[i]);
    }
    // ... and is shaken off a moving window, or slides off a tilted one
    if (winOn) {
      const A = Math.hypot(motion.ax, motion.ay);
      const shake = Math.max(0, A - 7000) / 18000;
      const tilt = Math.max(0, Math.abs(ang) - 0.06);
      if (shake > 0 || tilt > 0) {
        for (let i = 0; i < CAP_N; i++) {
          const low = ang > 0 ? i / (CAP_N - 1) : 1 - i / (CAP_N - 1);
          const loss = Math.min(this.capWin[i], (shake * rand(4, 14) + tilt * 18 * (0.3 + low)) * dt);
          if (loss <= 0) continue;
          this.capWin[i] -= loss;
          if (Math.random() < loss * 1.6) {
            const lx = 4 + ((wm.w - 8) * i) / (CAP_N - 1);
            const ly = -this.capWin[i] - 2;
            const sx = cx + ca * (lx - wm.w / 2) - sa * (ly - wm.h / 2);
            const sy = cy + sa * (lx - wm.w / 2) + ca * (ly - wm.h / 2);
            this.clumps.push({ x: sx, y: sy, vx: motion.vx * 0.35 + rand(-60, 60) + tilt * (ang > 0 ? 120 : -120), vy: rand(-90, 10), r: rand(1.6, 4.2), life: 0, max: rand(1.4, 2.4) });
          }
        }
      }
    }
    // clumps fall and break up
    const C = this.clumps;
    let cw = 0;
    for (const c of C) {
      c.life += dt;
      c.vy += 980 * dt;
      c.vx *= Math.exp(-1.2 * dt);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.life < c.max && c.y < H + 10) C[cw++] = c;
    }
    C.length = cw;
    this.draw();
  }

  private recycle(f: Flake) {
    f.y = rand(-40, -6);
    f.x = rand(-40, this.W + 40);
    f.age = 1;
  }

  private bump(cap: Float32Array, bin: number, h: number) {
    for (let d = -2; d <= 2; d++) {
      const j = bin + d;
      if (j < 0 || j >= cap.length) continue;
      cap[j] += h * (1 - Math.abs(d) * 0.35);
    }
  }

  private measureDock() {
    this.dockAt = this.t;
    const el = this.dockEl();
    if (!el) {
      this.dock = null;
      return;
    }
    const r = el.getBoundingClientRect();
    const a = this.wm.clientToStage(r.left, r.top);
    const b = this.wm.clientToStage(r.right, r.bottom);
    this.dock = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }

  // ---------------------------------------------------------------- drawing

  private draw() {
    const q = this.q;
    const b = this.bctx;
    const f = this.fctx;
    for (const c of [b, f]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.W * q, this.H * q);
      c.setTransform(q, 0, 0, q, 0, 0);
    }
    const fade = (fl: Flake) => fl.a * Math.min(1, fl.age / 0.7) * this.fade;
    // far flakes behind the window
    for (const fl of this.flakes) {
      if (fl.z >= 0.5) continue;
      b.globalAlpha = fade(fl);
      const r = fl.r * 1.6;
      b.drawImage(this.far, fl.x - r, fl.y - r, r * 2, r * 2);
    }
    b.globalAlpha = 1;
    // what sits on and hangs from the window and the Dock
    this.drawWindowSnow(f);
    if (this.dock) this.drawCap(f, this.capDock, this.dock.x, this.dock.y, this.dock.w, 26);
    // clumps shaken off
    for (const c of this.clumps) {
      f.globalAlpha = 0.95 * (1 - Math.max(0, (c.life - c.max * 0.6) / (c.max * 0.4)));
      const r = c.r * 1.8;
      f.drawImage(this.near, c.x - r, c.y - r, r * 2, r * 2);
    }
    // near flakes and the big soft ones at the lens
    for (const fl of this.flakes) {
      if (fl.z < 0.5) continue;
      f.globalAlpha = fade(fl);
      const r = fl.bokeh ? fl.r : fl.r * 1.5;
      f.drawImage(fl.bokeh ? this.soft : this.near, fl.x - r, fl.y - r, r * 2, r * 2);
    }
    f.globalAlpha = 1;
  }

  private drawWindowSnow(c: CanvasRenderingContext2D) {
    const wm = this.wm;
    if (!this.windowEdges || wm.state === 'minimized' || wm.state === 'closed') return;
    c.save();
    c.globalAlpha = wm.animOpacity;
    c.translate(wm.x + wm.w / 2, wm.y + wm.h / 2);
    c.rotate(wm.angle);
    c.scale(wm.animScale, wm.animScale);
    c.translate(-wm.w / 2, -wm.h / 2);
    this.drawIcicles(c, wm.w, wm.h);
    this.drawCap(c, this.capWin, 0, 0, wm.w, 24);
    c.restore();
  }

  /** snow settled along a top edge from (x, y), w wide, with rounded corners of radius R */
  private drawCap(c: CanvasRenderingContext2D, cap: Float32Array, x: number, y: number, w: number, R: number) {
    const n = cap.length;
    let any = 0;
    for (let i = 0; i < n; i++) any = Math.max(any, cap[i]);
    if (any < 0.3) return;
    // smoothed heights, tapering onto the rounded corners
    const hs = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = cap[Math.max(0, i - 1)];
      const b = cap[i];
      const d = cap[Math.min(n - 1, i + 1)];
      hs[i] = (a + 2 * b + d) / 4;
    }
    const lx = (i: number) => 4 + ((w - 8) * i) / (n - 1);
    const base = (u: number) => {
      // the edge itself: flat in the middle, curving down into the corners
      if (u < R) return R - Math.sqrt(Math.max(0, R * R - (R - u) * (R - u)));
      if (u > w - R) return R - Math.sqrt(Math.max(0, R * R - (u - (w - R)) * (u - (w - R))));
      return 0;
    };
    const taper = (u: number) => smooth(0, R * 1.3, u) * smooth(0, R * 1.3, w - u);
    c.beginPath();
    c.moveTo(x + lx(0), y + base(lx(0)));
    for (let i = 0; i < n; i++) {
      const u = lx(i);
      c.lineTo(x + u, y + base(u) - hs[i] * taper(u));
    }
    for (let i = n - 1; i >= 0; i--) {
      const u = lx(i);
      // a little lip over the edge
      c.lineTo(x + u, y + base(u) + 1.6 * taper(u));
    }
    c.closePath();
    const g = c.createLinearGradient(0, y - 16, 0, y + 2);
    g.addColorStop(0, '#fffafc');
    g.addColorStop(0.55, '#f4f1f8');
    g.addColorStop(1, '#c4cede');
    c.fillStyle = g;
    c.fill();
    // the lit crest
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const u = lx(i);
      const yy = y + base(u) - hs[i] * taper(u);
      if (i === 0) c.moveTo(x + u, yy);
      else c.lineTo(x + u, yy);
    }
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = 1;
    c.stroke();
  }

  private drawIcicles(c: CanvasRenderingContext2D, w: number, h: number) {
    if (this.icicles <= 0.001) return;
    // a frosted lip along the bottom edge
    const lip = smooth(0, 0.3, this.icicles);
    c.fillStyle = `rgba(226,238,250,${(0.55 * lip).toFixed(3)})`;
    c.beginPath();
    c.moveTo(24, h - 1.5);
    for (let u = 24; u <= w - 24; u += 12) c.lineTo(u, h + 1.2 + Math.sin(u * 0.21) * 0.9);
    c.lineTo(w - 24, h - 1.5);
    c.closePath();
    c.fill();
    for (const ic of this.ice) {
      const g = smooth(ic.at - 0.25, ic.at + 0.1, this.icicles);
      if (g <= 0.01) continue;
      const x = ic.fx * w;
      if (x < 26 || x > w - 26) continue;
      const L = ic.len * g;
      const hw = ic.w * (0.5 + 0.5 * g) * 0.5;
      const gr = c.createLinearGradient(x - hw, 0, x + hw, 0);
      gr.addColorStop(0, 'rgba(196,220,242,0.62)');
      gr.addColorStop(0.35, 'rgba(246,251,255,0.92)');
      gr.addColorStop(1, 'rgba(176,204,232,0.55)');
      c.fillStyle = gr;
      c.beginPath();
      c.moveTo(x - hw, h - 1);
      c.quadraticCurveTo(x - hw * 0.5, h + L * 0.55, x + hw * 0.1, h + L);
      c.quadraticCurveTo(x + hw * 0.55, h + L * 0.5, x + hw, h - 1);
      c.closePath();
      c.fill();
      // its highlight and the drop at the tip
      c.strokeStyle = 'rgba(255,255,255,0.75)';
      c.lineWidth = 0.7;
      c.beginPath();
      c.moveTo(x - hw * 0.35, h);
      c.lineTo(x - hw * 0.05, h + L * 0.8);
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.beginPath();
      c.arc(x + hw * 0.08, h + L - 0.6, Math.max(0.6, hw * 0.28), 0, Math.PI * 2);
      c.fill();
    }
  }
}
