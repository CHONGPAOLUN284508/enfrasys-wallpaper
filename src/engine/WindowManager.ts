import gsap from 'gsap';

/**
 * The browser window on the virtual desktop: position, size, drag, tilt,
 * minimize / maximize / close, and the motion tracking that feeds the water.
 *
 * All coordinates are stage px (the virtual screen), y down. The window is
 * moved with a CSS transform so dragging never touches React.
 */

export type WinState = 'normal' | 'maximized' | 'minimized' | 'closed';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MotionSample {
  /** stage px/s and px/s², content-centre, smoothed */
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  /** rad, rad/s */
  angle: number;
  omega: number;
}

const MENU_H = 28;

export class WindowManager {
  el: HTMLElement;
  stage: HTMLElement;
  stageW = 1440;
  stageH = 900;
  stageScale = 1;
  dockH = 84;
  /** space taken by a menu bar at the top (0 when there is none) */
  topInset = MENU_H;

  x = 0;
  y = 0;
  w = 1000;
  h = 700;
  angle = 0;
  state: WinState = 'normal';
  normalRect: Rect = { x: 0, y: 0, w: 1000, h: 700 };
  chromeH = 82;

  dragging = false;
  tiltMode = false;
  /** while > now, motion comes from an OS animation and is damped for the water */
  programmaticUntil = 0;
  /** extra visual scale/offset used by minimize */
  animScale = 1;
  animOpacity = 1;

  private dragStart = { px: 0, py: 0, x: 0, y: 0, angle: 0, tilt: false };
  private lastPointer = { x: 0, y: 0 };

  // motion tracking
  private prev = { x: 0, y: 0, t: 0, angle: 0 };
  private vs = { x: 0, y: 0 };
  private as = { x: 0, y: 0 };
  private omegaS = 0;
  motion: MotionSample = { vx: 0, vy: 0, ax: 0, ay: 0, angle: 0, omega: 0 };

  /**
   * A phone's own acceleration (devicemotion, stage px/s², y down), set by
   * feelDevice: on a phone the page fills the screen, so the phone is the
   * window and its motion is added to the window's. Held while readings keep
   * coming, faded out within 0.4 s of the last one.
   */
  private device = { ax: 0, ay: 0, t: -1e9 };
  private ds = { x: 0, y: 0 };
  /** the clock the motion is measured on (the engine's, so a stepped capture sees the same thing) */
  now: () => number = () => performance.now();
  /** a phone: the window fills the screen inside `inset` (stage px kept free on each side) */
  phone = false;
  inset = { l: 8, r: 8, t: 6, b: 8 };

  onChange: (() => void) | null = null;
  onStateChange: ((s: WinState) => void) | null = null;
  /** called while dragging with the pointer position (stage px) */
  onDragMove: ((x: number, y: number) => void) | null = null;
  onDragEnd: ((x: number, y: number) => void) | null = null;

  private tween: gsap.core.Tween | gsap.core.Timeline | null = null;

  constructor(el: HTMLElement, stage: HTMLElement) {
    this.el = el;
    this.stage = stage;
  }

  // ---------------------------------------------------------------- layout

  setStage(w: number, h: number, scale: number, dockH: number) {
    this.stageW = w;
    this.stageH = h;
    this.stageScale = scale;
    this.dockH = dockH;
  }

  /** the desktop area a maximized window fills */
  get workArea(): Rect {
    return { x: 0, y: this.topInset, w: this.stageW, h: this.stageH - this.topInset - this.dockH };
  }

  /** default window placement: ~80% of the desktop, centred in the work area */
  defaultRect(): Rect {
    const wa = this.workArea;
    if (this.phone) {
      const i = this.inset;
      return { x: i.l, y: wa.y + i.t, w: Math.round(this.stageW - i.l - i.r), h: Math.round(wa.h - i.t - i.b) };
    }
    const a = this.stageW / this.stageH;
    let w: number;
    let h: number;
    if (a >= 1.3) {
      w = Math.min(this.stageW * 0.8, 1640);
      h = Math.min(wa.h * 0.86, w * 0.62);
    } else if (a >= 0.8) {
      // square: the window takes most of the screen, the tank stays centred
      w = this.stageW * 0.88;
      h = wa.h * 0.8;
    } else {
      w = this.stageW * 0.9;
      h = wa.h * 0.8;
    }
    w = Math.round(w);
    h = Math.round(h);
    return { x: Math.round((this.stageW - w) / 2), y: Math.round(wa.y + (wa.h - h) / 2 - (a >= 1.3 ? 6 : 0)), w, h };
  }

  place(r: Rect) {
    this.x = r.x;
    this.y = r.y;
    this.w = r.w;
    this.h = r.h;
    this.apply();
  }

  apply() {
    const s = this.el.style;
    s.width = `${this.w}px`;
    s.height = `${this.h}px`;
    const cx = this.w / 2;
    const cy = this.h / 2;
    s.transformOrigin = `${cx}px ${cy}px`;
    s.transform = `translate3d(${this.x}px, ${this.y}px, 0) rotate(${this.angle}rad) scale(${this.animScale})`;
    s.opacity = String(this.animOpacity);
    this.onChange?.();
  }

  /** content rect inside the window (window-local px) */
  get contentW() {
    return this.w;
  }
  get contentH() {
    return this.h - this.chromeH;
  }

  /** content centre in stage px */
  contentCenter() {
    // rotate the content centre offset about the window centre
    const ox = 0;
    const oy = this.chromeH / 2;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return {
      x: this.x + this.w / 2 + (c * ox - s * oy),
      y: this.y + this.h / 2 + (s * ox + c * oy),
    };
  }

  /** stage point → content-local px (y down, origin top-left of content) */
  stageToContent(px: number, py: number) {
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const dx = px - cx;
    const dy = py - cy;
    const c = Math.cos(-this.angle);
    const s = Math.sin(-this.angle);
    const lx = (c * dx - s * dy) / this.animScale;
    const ly = (s * dx + c * dy) / this.animScale;
    return { x: lx + this.w / 2, y: ly + this.h / 2 - this.chromeH };
  }

  contentToStage(lx: number, ly: number) {
    const dx = lx - this.w / 2;
    const dy = ly + this.chromeH - this.h / 2;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return { x: this.x + this.w / 2 + c * dx - s * dy, y: this.y + this.h / 2 + s * dx + c * dy };
  }

  clientToStage(clientX: number, clientY: number) {
    const r = this.stage.getBoundingClientRect();
    return { x: (clientX - r.left) / this.stageScale, y: (clientY - r.top) / this.stageScale };
  }

  // ---------------------------------------------------------------- drag

  beginDrag(clientX: number, clientY: number, tilt: boolean) {
    if (this.state === 'minimized' || this.state === 'closed') return;
    this.tween?.kill();
    const p = this.clientToStage(clientX, clientY);
    if (this.state === 'maximized' && !tilt) {
      // un-maximize under the pointer, like macOS
      const fx = (p.x - this.x) / this.w;
      const nr = this.normalRect;
      this.state = 'normal';
      this.onStateChange?.(this.state);
      this.w = nr.w;
      this.h = nr.h;
      this.x = p.x - fx * nr.w;
      this.y = Math.max(this.topInset, p.y - 18);
      this.programmaticUntil = this.now() + 120;
      this.apply();
    }
    this.dragging = true;
    this.dragStart = { px: p.x, py: p.y, x: this.x, y: this.y, angle: this.angle, tilt };
    this.lastPointer = p;
  }

  moveDrag(clientX: number, clientY: number) {
    if (!this.dragging) return;
    const p = this.clientToStage(clientX, clientY);
    this.lastPointer = p;
    const d = this.dragStart;
    if (d.tilt) {
      // tilt about the window centre: horizontal travel → angle
      const a = d.angle + (p.x - d.px) * 0.0042;
      this.angle = Math.max(-0.62, Math.min(0.62, a));
    } else {
      this.x = d.x + (p.x - d.px);
      this.y = Math.max(this.topInset - 6, d.y + (p.y - d.py));
    }
    this.apply();
    this.onDragMove?.(p.x, p.y);
  }

  endDrag() {
    if (!this.dragging) return;
    this.dragging = false;
    const wasTilt = this.dragStart.tilt;
    this.onDragEnd?.(this.lastPointer.x, this.lastPointer.y);
    if (wasTilt) this.level();
    this.keepOnScreen();
  }

  /** ease a tilted window back to level */
  level(duration = 1.1) {
    if (Math.abs(this.angle) < 1e-4) return;
    this.tween?.kill();
    this.tween = gsap.to(this, {
      angle: 0,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => this.apply(),
    });
  }

  tiltTo(angle: number, duration = 0.9) {
    this.tween?.kill();
    this.tween = gsap.to(this, { angle, duration, ease: 'power2.inOut', onUpdate: () => this.apply() });
  }

  private keepOnScreen() {
    const minVisible = 120;
    let { x, y } = this;
    x = Math.min(Math.max(x, -this.w + minVisible), this.stageW - minVisible);
    y = Math.min(Math.max(y, this.topInset - 6), this.stageH - this.dockH - 40);
    if (x !== this.x || y !== this.y) {
      this.tween?.kill();
      this.tween = gsap.to(this, { x, y, duration: 0.45, ease: 'power3.out', onUpdate: () => this.apply() });
    }
  }

  // ---------------------------------------------------------------- OS actions

  toggleMaximize() {
    if (this.state === 'minimized' || this.state === 'closed') return;
    this.tween?.kill();
    let target: Rect;
    if (this.state === 'maximized') {
      target = this.normalRect;
      this.state = 'normal';
    } else {
      this.normalRect = { x: this.x, y: this.y, w: this.w, h: this.h };
      const wa = this.workArea;
      target = { x: wa.x + 6, y: wa.y + 6, w: wa.w - 12, h: wa.h - 10 };
      this.state = 'maximized';
    }
    this.onStateChange?.(this.state);
    this.programmaticUntil = this.now() + 700;
    this.tween = gsap.to(this, {
      x: target.x,
      y: target.y,
      w: target.w,
      h: target.h,
      angle: 0,
      duration: 0.5,
      ease: 'power3.inOut',
      onUpdate: () => this.apply(),
    });
  }

  minimize(dockTarget: { x: number; y: number }) {
    if (this.state === 'minimized' || this.state === 'closed') return;
    this.tween?.kill();
    this.normalRect = this.state === 'maximized' ? this.normalRect : { x: this.x, y: this.y, w: this.w, h: this.h };
    const from = { x: this.x, y: this.y, w: this.w, h: this.h, s: 1 };
    this.state = 'minimized';
    this.onStateChange?.(this.state);
    this.programmaticUntil = this.now() + 100000;
    const proxy = { t: 0 };
    this.el.style.pointerEvents = 'none';
    this.tween = gsap.to(proxy, {
      t: 1,
      duration: 0.55,
      ease: 'power2.in',
      onUpdate: () => {
        const t = proxy.t;
        const cx = from.x + from.w / 2;
        const cy = from.y + from.h / 2;
        const tx = dockTarget.x;
        const ty = dockTarget.y;
        // a softened genie: shrink toward the dock icon along a curve
        const k = t * t;
        const ncx = cx + (tx - cx) * t;
        const ncy = cy + (ty - cy) * k;
        this.animScale = 1 - 0.94 * t;
        this.animOpacity = t > 0.85 ? 1 - (t - 0.85) / 0.15 : 1;
        this.x = ncx - this.w / 2;
        this.y = ncy - this.h / 2;
        this.apply();
      },
      onComplete: () => {
        this.el.style.visibility = 'hidden';
      },
    });
  }

  restoreFromDock(dockTarget: { x: number; y: number }) {
    if (this.state !== 'minimized' && this.state !== 'closed') return;
    this.tween?.kill();
    const to = this.normalRect;
    this.w = to.w;
    this.h = to.h;
    this.el.style.visibility = 'visible';
    this.el.style.pointerEvents = '';
    const proxy = { t: 0 };
    this.programmaticUntil = this.now() + 100000;
    this.tween = gsap.to(proxy, {
      t: 1,
      duration: 0.55,
      ease: 'power3.out',
      onUpdate: () => {
        const t = proxy.t;
        const cx = to.x + to.w / 2;
        const cy = to.y + to.h / 2;
        const u = 1 - t;
        this.animScale = 0.06 + 0.94 * t;
        this.animOpacity = Math.min(1, t * 4);
        this.x = cx + (dockTarget.x - cx) * u - this.w / 2;
        this.y = cy + (dockTarget.y - cy) * u * u - this.h / 2;
        this.apply();
      },
      onComplete: () => {
        this.animScale = 1;
        this.animOpacity = 1;
        this.state = 'normal';
        this.onStateChange?.(this.state);
        this.programmaticUntil = this.now() + 200;
        this.apply();
      },
    });
  }

  close(dockTarget: { x: number; y: number }) {
    if (this.state === 'closed') return;
    this.tween?.kill();
    if (this.state !== 'maximized' && this.state !== 'minimized') this.normalRect = { x: this.x, y: this.y, w: this.w, h: this.h };
    this.state = 'closed';
    this.onStateChange?.(this.state);
    this.programmaticUntil = this.now() + 100000;
    this.el.style.pointerEvents = 'none';
    const proxy = { t: 0 };
    this.tween = gsap.to(proxy, {
      t: 1,
      duration: 0.28,
      ease: 'power2.in',
      onUpdate: () => {
        this.animScale = 1 - 0.08 * proxy.t;
        this.animOpacity = 1 - proxy.t;
        this.apply();
      },
      onComplete: () => {
        this.el.style.visibility = 'hidden';
        void dockTarget;
      },
    });
  }

  /** programmatic move used by Shake and the demo (counts as real motion) */
  animateTo(vars: gsap.TweenVars) {
    this.tween?.kill();
    this.tween = gsap.to(this, { ...vars, onUpdate: () => this.apply() });
    return this.tween;
  }

  killTween() {
    this.tween?.kill();
  }

  setTimeline(tl: gsap.core.Timeline) {
    this.tween?.kill();
    this.tween = tl;
  }

  // ---------------------------------------------------------------- motion

  /** the phone moved: its acceleration now (stage px/s², y down) */
  feelDevice(ax: number, ay: number) {
    this.device.ax = ax;
    this.device.ay = ay;
    this.device.t = this.now();
  }

  /** forget the motion so far: the window was put somewhere (a phone turned), not moved there */
  resetMotion() {
    this.prev.t = 0;
    this.vs.x = this.vs.y = this.as.x = this.as.y = this.omegaS = 0;
    this.motion.vx = this.motion.vy = this.motion.ax = this.motion.ay = this.motion.omega = 0;
    this.device.t = -1e9;
    this.ds.x = this.ds.y = 0;
  }

  /**
   * Called once per animation frame. Estimates the content's velocity and
   * acceleration (stage px) from its actual position over time, smoothed so
   * pointer jitter does not read as huge accelerations.
   */
  sampleMotion(now: number) {
    const c = this.contentCenter();
    const t = now / 1000;
    if (this.prev.t === 0) {
      this.prev = { x: c.x, y: c.y, t, angle: this.angle };
      return this.motion;
    }
    const dt = Math.min(0.05, Math.max(1 / 240, t - this.prev.t));
    const vx = (c.x - this.prev.x) / dt;
    const vy = (c.y - this.prev.y) / dt;
    const om = (this.angle - this.prev.angle) / dt;
    const kv = 1 - Math.exp(-dt / 0.022);
    const nvx = this.vs.x + (vx - this.vs.x) * kv;
    const nvy = this.vs.y + (vy - this.vs.y) * kv;
    const ax = (nvx - this.vs.x) / dt;
    const ay = (nvy - this.vs.y) / dt;
    const ka = 1 - Math.exp(-dt / 0.03);
    this.as.x += (ax - this.as.x) * ka;
    this.as.y += (ay - this.as.y) * ka;
    this.vs.x = nvx;
    this.vs.y = nvy;
    this.omegaS += (om - this.omegaS) * kv;
    this.prev = { x: c.x, y: c.y, t, angle: this.angle };

    const programmatic = now < this.programmaticUntil;
    const damp = programmatic ? 0.15 : 1;
    this.motion.vx = this.vs.x;
    this.motion.vy = this.vs.y;
    this.motion.ax = this.as.x * damp;
    this.motion.ay = this.as.y * damp;
    this.motion.angle = this.angle;
    this.motion.omega = this.omegaS;
    // a phone's own motion, smoothed like the window's (only on a phone: a
    // desktop never feels one, and its motion stays exactly as it was)
    const age = now - this.device.t;
    if (age < 400 || this.ds.x !== 0 || this.ds.y !== 0) {
      const held = age < 150 ? 1 : Math.max(0, 1 - (age - 150) / 250);
      this.ds.x += (this.device.ax * held - this.ds.x) * ka;
      this.ds.y += (this.device.ay * held - this.ds.y) * ka;
      if (held === 0 && Math.abs(this.ds.x) + Math.abs(this.ds.y) < 1) this.ds.x = this.ds.y = 0;
      this.motion.ax += this.ds.x;
      this.motion.ay += this.ds.y;
    }
    return this.motion;
  }
}

export const MENU_BAR_H = MENU_H;
