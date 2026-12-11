import { PX, type Body } from '../../engine/physics/Bodies';
import { iceS } from '../../engine/render/iceField';
import type { SankEngine } from '../SankEngine';
import { IceCracks } from './Cracks';
import { IceChips } from './IceChips';
import { Floes } from './Floes';
import { Frost } from './Frost';
import { Snowfall } from './Snowfall';

/**
 * Winter Edition: the desktop turns to winter (the snowy wallpaper, snow
 * falling in front of and behind the window, frost growing in from its
 * edges, snow settling on it and on the Dock), and then the water freezes.
 *
 * The freeze is one front (iceField.ts) shared with the composite shader:
 * a skin on the surface first, then a sheet that thickens downward and in
 * from the cold glass. Water the front passes is held where it is (its
 * particles pinned), and the digits, the call to action and the card it
 * passes are held in the ice (their bodies locked).
 *
 * Shaking the window strains the ice: it cracks, and at each step of strain
 * the ice breaks out round one trapped piece (top first), which comes free.
 * Past the last step the whole sheet shatters into floes that melt away.
 * A thaw melts everything and turns the desktop back.
 *
 * Nothing here keeps its own time: the engine calls update(dt) on its clock,
 * pin() after each fluid step and holdBodies() before each physics step.
 */

export type WinterPhase = 'off' | 'freezing' | 'frozen' | 'breaking' | 'broken' | 'thawing';

export interface WinterDom {
  /** the winter wallpaper layer, over the usual one */
  wall: HTMLElement;
  wallpaper: string;
  snowBack: HTMLCanvasElement;
  snowFront: HTMLCanvasElement;
  frost: HTMLCanvasElement;
  haze: HTMLElement;
  hint: HTMLElement;
  dock: () => HTMLElement | null;
  chromeH: number;
  /** the window's reflection in the lake (it fades: the window stands over snow) */
  lake: { fade: number };
}

export interface WinterState {
  active: boolean;
  phase: WinterPhase;
  /** the freeze front, 0..1 */
  freeze: number;
  target: number;
  /** strain from shaking, 0..1 (1 shatters the sheet) */
  stress: number;
  /** the desktop turned to winter, 0..1 */
  env: number;
  frost: number;
  snow: number;
  cracks: number;
  holes: number;
  /** pieces held in the ice, and set free */
  locked: string[];
  freed: string[];
  floes: number;
  pinned: number;
  wallpaper: 'none' | 'loading' | 'ready';
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** a fixed 0..1 value per particle: the order in which the shattered sheet lets go */
const hash = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** strain at which the trapped pieces break free, one at a time, top first */
const RELEASE_AT = [0.16, 0.32, 0.48, 0.64, 0.8];

interface Lock {
  x: number;
  y: number;
  a: number;
}

type Ud = Record<string, unknown> & { frost?: number; frostTarget?: number; iceFree?: boolean; trailX?: number; trailY?: number };

export class WinterMode {
  active = false;
  phase: WinterPhase = 'off';
  /** the desktop turned to winter: wallpaper, snow, wind (0..1) */
  env = 0;
  /** the frost grown over the window (0..1) */
  frostP = 0;
  /** the freeze front (0..1) and where it is heading */
  freeze = 0;
  target = 0;
  stress = 0;
  /** the shattered sheet turning back into water (0..1) */
  breakAmt = 0;
  /** the water stilling as it chills (0..1) */
  calm = 0;
  /** how fast the water's own time runs: it slows to a stop as it freezes */
  flow = 1;
  /** seconds for a full freeze, and for a thaw */
  freezeTime = 16;
  thawTime = 5;
  /** seconds after the sheet shatters before the water freezes over again (0: never) */
  refreezeAfter = 24;
  /** how strongly the window's shaking reads (a phone's screen is small, so a finger's shake moves it less) */
  shakeGain = 1;
  /**
   * How hard a tap knocks (1: as a click). A phone has no window to shake
   * (and may not let the page feel its motion), so its taps knock harder,
   * and quick taps one after another (under 0.6 s apart) harder still, up
   * to 2.5× more: tapping fast breaks the ice.
   */
  tapGain = 1;
  private lastTapAt = -1e9;
  private tapRun = 0;
  /** a press held on the ice: cracks keep spreading from it, it breaks through, and held on, the sheet goes */
  private hold: { x: number; y: number; t: number; next: number; holed: boolean } | null = null;
  onChange: ((s: WinterState) => void) | null = null;

  cracks: IceCracks;
  chips: IceChips;
  floes: Floes;
  frost: Frost;
  snow: Snowfall;

  private rate = 1 / 16;
  private delay = 0;
  private envTarget = 0;
  private snapEnv = false;
  private frostFade = 1;
  private wallState: 'none' | 'loading' | 'ready' = 'none';
  private wallPromise: Promise<void> | null = null;
  private pinned: Uint8Array;
  private anchor: Float32Array;
  private pinTmp: Uint8Array;
  private anchorTmp: Float32Array;
  private pinCount = 0;
  private lastN = 0;
  /** the ice shrank or opened somewhere: pinned water must be checked again */
  private recheck = false;
  private holesSeen = 0;
  private locks = new Map<Body, Lock>();
  private freed = 0;
  private crackAcc = 0;
  private brokenT = 0;
  private tickAcc = 0;
  private hintT = 0;
  private hintA = 0;
  private freezingA = 0;
  private lastKey = '';
  private mask = (x: number, y: number) => this.maskAt(x, y);

  constructor(
    private e: SankEngine,
    private dom: WinterDom,
  ) {
    const f = e.fluid;
    this.pinned = new Uint8Array(f.maxParticles);
    this.anchor = new Float32Array(f.maxParticles * 2);
    this.pinTmp = new Uint8Array(f.maxParticles);
    this.anchorTmp = new Float32Array(f.maxParticles * 2);
    // the solver reorders its particles now and then: the held ones follow
    f.onReorder = (ids, n) => this.permute(ids, n);
    f.onRemove = (i, last) => {
      if (!this.pinCount) return;
      this.pinned[i] = this.pinned[last];
      this.anchor[2 * i] = this.anchor[2 * last];
      this.anchor[2 * i + 1] = this.anchor[2 * last + 1];
      this.pinned[last] = 0;
    };
    this.cracks = new IceCracks(e.prOverride ?? 1);
    this.chips = new IceChips(e.renderer.overlay, e.renderer.pr);
    this.floes = new Floes(e.world, e.renderer);
    this.frost = new Frost(dom.frost, dom.haze, e.prOverride);
    this.snow = new Snowfall(dom.snowBack, dom.snowFront, e.wm, dom.dock, e.prOverride);
    e.fx.frozenAt = (x, y) => this.isIce(x, y);
  }

  // ---------------------------------------------------------------- queries

  /** is there ice at (x, y) (content px, y up), counting a sheet that is shattering */
  private iceAt(x: number, y: number) {
    if (this.freeze <= 0) return false;
    const e = this.e;
    const lv = e.fluid.levelAt(x);
    if (y > lv + 2) return false;
    return iceS(x, y, lv, e.floor, e.W, this.freeze) > 0 && !this.cracks.inHole(x, y, 0);
  }

  /** is the water at (x, y) frozen (and still holding) */
  isIce(x: number, y: number) {
    return this.phase !== 'breaking' && this.iceAt(x, y);
  }

  isLocked(b: Body | null | undefined) {
    return !!b && this.locks.has(b);
  }

  /** ice holds the water (no pouring or draining, no idle waves) */
  get holding() {
    return this.freeze > 0 || this.phase === 'breaking';
  }

  /** every particle is held: the fluid step can be skipped */
  get solid() {
    return this.pinCount > 0 && this.pinCount >= this.e.fluid.numParticles && !this.recheck && this.phase !== 'breaking' && this.phase !== 'thawing';
  }

  /** the idle waves die down as the water chills */
  get ambientScale() {
    return 1 - this.calm;
  }

  /** the surface's fine ripples are gone where it is frozen over */
  get rippleScale() {
    return 1 - 0.9 * this.iceTop;
  }

  private get iceTop() {
    return smooth(0, 0.04, this.freeze) * (1 - this.breakAmt);
  }

  // ---------------------------------------------------------------- controls

  /** decode the winter wallpaper (once); the desktop turns only when it is ready */
  loadWallpaper() {
    // a phone shows no desktop: no wallpaper to wait for
    if (!this.wallPromise && !this.dom.wallpaper) {
      this.wallState = 'ready';
      this.wallPromise = Promise.resolve();
    }
    if (!this.wallPromise) {
      this.wallState = 'loading';
      const img = new Image();
      img.src = this.dom.wallpaper;
      this.wallPromise = img
        .decode()
        .catch(() => undefined)
        .then(() => {
          this.dom.wall.style.backgroundImage = `url(${this.dom.wallpaper})`;
          this.wallState = 'ready';
        });
    }
    return this.wallPromise;
  }

  /**
   * Turn the desktop to winter and let the water freeze over (`frozen`: at
   * once, for a still). Resolves when the winter wallpaper is ready.
   */
  start(o: { frozen?: boolean } = {}) {
    const p = this.loadWallpaper();
    this.turnWinter();
    if (o.frozen) this.setFreeze(1, { instant: true });
    else if (this.target < 1 || this.phase === 'broken' || this.phase === 'breaking') this.beginFreeze(1, 1 / this.freezeTime, this.freeze > 0 ? 0 : 2.5);
    this.changed();
    return p;
  }

  /** move the freeze front to p (0..1): quickly, or `instant`ly */
  setFreeze(p: number, o: { instant?: boolean } = {}) {
    p = clamp(p, 0, 1);
    this.loadWallpaper();
    this.turnWinter();
    if (p > 0) this.beginFreeze(p, 1 / 1.2, 0);
    else {
      if (this.phase === 'breaking') this.endBreak();
      this.target = 0;
      this.rate = 1 / 1.2;
      this.delay = 0;
      if (this.phase === 'frozen') this.phase = 'freezing';
    }
    if (o.instant) {
      if (this.freeze > p) this.recheck = true;
      this.freeze = p;
      this.delay = 0;
      if (p > 0) {
        this.calm = 1;
        this.snapEnv = true;
        this.frostP = Math.max(this.frostP, p);
        this.snow.target = 1;
        this.snow.amount = Math.max(this.snow.amount, 0.9);
      }
    }
    this.changed();
  }

  /** melt the ice and turn the desktop back (`instant`: at once) */
  thaw(o: { instant?: boolean } = {}) {
    if (!this.active) return;
    if (o.instant) {
      this.off();
      return;
    }
    if (this.phase === 'breaking') this.endBreak();
    this.phase = 'thawing';
    this.target = 0;
    this.rate = 1 / this.thawTime;
    this.delay = 0;
    this.envTarget = 0;
    this.snow.target = 0;
    this.snow.melt = 9;
    this.floes.meltAll(2.5);
    this.recheck = true;
    this.changed();
  }

  /** the panel's Reset: the ice goes; in winter the water starts to freeze again */
  reset() {
    this.clearIce();
    if (this.active && this.phase !== 'thawing') this.beginFreeze(1, 1 / this.freezeTime, 2.5);
    this.changed();
  }

  /** a knock on the ice (a click, or the API): a star of cracks and some strain */
  crack(x: number, y: number, strength = 0.5, gain = 1) {
    if (!this.iceAt(x, y) || this.phase === 'breaking') return false;
    const k = clamp(strength, 0.1, 1);
    this.cracks.star(x, y, 3 + Math.round(3 * k), 40 + 90 * k, 0.8 + 0.8 * k, (a, b) => this.iceAt(a, b));
    this.chips.burst(x, y, Math.round(5 + 9 * k), 140 + 180 * k, Math.PI / 2, Math.PI);
    this.e.audio.crack(0.3 + 0.5 * k);
    this.strain((0.02 * k + 0.008) * gain);
    return true;
  }

  /** a click on the tank: true if the ice took it (no grab, no stir) */
  tap(x: number, y: number, body: Body | null) {
    if (!this.active) return false;
    let g = 1;
    if (this.tapGain !== 1) {
      const t = this.e.time;
      this.tapRun = t - this.lastTapAt < 0.6 ? Math.min(6, this.tapRun + 1) : 0;
      this.lastTapAt = t;
      g = this.tapGain * (1 + 0.25 * this.tapRun);
    }
    if (body && this.locks.has(body)) {
      this.crack(x, y, 0.6, g);
      return true;
    }
    if (body) return false;
    return this.crack(x, y, 0.45, g);
  }

  /** the press that knocked stays down: it keeps working at the ice (see holdStep) */
  press(x: number, y: number) {
    this.hold = this.iceAt(x, y) ? { x, y, t: 0, next: 0.3, holed: false } : null;
  }

  /** the held press moves over the ice: the cracking follows it */
  drag(x: number, y: number) {
    if (this.hold && this.iceAt(x, y)) Object.assign(this.hold, { x, y });
  }

  lift() {
    this.hold = null;
  }

  private holdStep(dt: number) {
    const h = this.hold;
    if (!h) return;
    if (this.phase === 'breaking' || this.phase === 'thawing' || !this.iceAt(h.x, h.y)) {
      this.hold = null;
      return;
    }
    h.t += dt;
    h.next -= dt;
    // harder the longer it is held: longer cracks, closer together, more strain
    const k = Math.min(1, h.t / 2.5);
    const inIce = (a: number, b: number) => this.iceAt(a, b);
    if (h.next <= 0) {
      h.next = 0.24 - 0.13 * k;
      this.cracks.add(h.x, h.y, rand(0, Math.PI * 2), 30 + 160 * k, 0.7 + 0.9 * k, inIce);
      this.chips.burst(h.x, h.y, 2 + Math.round(5 * k), 80 + 160 * k, Math.PI / 2, Math.PI);
      this.e.audio.crack(0.12 + 0.4 * k);
      this.strain((0.006 + 0.015 * k) * this.tapGain);
    }
    // held long enough, it breaks through where the press is
    if (!h.holed && h.t > 2.6) {
      h.holed = true;
      this.cracks.hole(h.x, h.y, rand(34, 46), rand(20, 28), rand(-0.3, 0.3));
      this.cracks.star(h.x, h.y, 6, 170, 1.6, inIce);
      this.chips.burst(h.x, h.y, 22, 340, Math.PI / 2, Math.PI);
      this.e.audio.crack(0.95);
      this.strain(0.12 * this.tapGain);
    }
  }

  /** a piece hit the water: on intact ice it cracks it instead of splashing */
  impact(s: { x: number; y: number; speed: number; size: number }) {
    if (!this.active || this.phase === 'breaking') return false;
    const y = s.y - 6;
    if (!this.iceAt(s.x, y)) return false;
    const k = clamp(s.speed / 2400, 0.15, 1);
    this.cracks.star(s.x, y, 4 + Math.round(4 * k), 60 + 160 * k, 1 + k, (a, b) => this.iceAt(a, b));
    this.chips.burst(s.x, s.y + 4, Math.round(10 + 22 * k), 240 + 300 * k, Math.PI / 2, 1.1);
    if (s.speed > 600) this.cracks.hole(s.x, y - s.size * 0.12, Math.min(140, s.size * 0.55), Math.min(80, s.size * 0.3), rand(-0.2, 0.2));
    this.e.audio.crack(k);
    this.strain(0.04 * k);
    return true;
  }

  // ---------------------------------------------------------------- per frame

  update(dt: number) {
    const e = this.e;
    // the winter wallpaper is fetched a few seconds in, so the switch is instant
    if (this.wallState === 'none' && e.time > 4) void this.loadWallpaper();
    if (!this.active) return;
    const W = e.W;
    const H = e.H;
    this.cracks.resize(W, H, e.floor);
    this.holdStep(dt);
    const ready = this.wallState === 'ready';

    // ---- the desktop
    if (this.snapEnv && ready) {
      this.env = this.envTarget;
      this.snapEnv = false;
    }
    if (this.envTarget > this.env) {
      if (ready) this.env = Math.min(this.envTarget, this.env + dt / 3.5);
    } else this.env = Math.max(this.envTarget, this.env - dt / this.thawTime);
    const envS = smooth(0, 1, this.env);
    this.dom.wall.style.opacity = envS.toFixed(4);
    this.dom.lake.fade = 1 - 0.85 * envS;
    e.audio.winter = envS;

    const thawing = this.phase === 'thawing';
    if (thawing) {
      this.frostFade = Math.max(0, this.frostFade - dt / (this.thawTime * 0.8));
      this.snow.fade = Math.max(0, this.snow.fade - dt / 3);
    } else if (this.env > 0.15) {
      this.frostP = Math.min(1, this.frostP + dt / 14);
      this.snow.target = 1;
    }
    const wm = e.wm;
    this.frost.progress = this.frostP;
    this.frost.opacity = this.frostFade;
    this.frost.update(wm.w, wm.h, this.dom.chromeH);
    this.snow.icicles = this.frostP * this.frostFade;
    this.snow.update(dt, wm.motion);

    // ---- the water chills, then freezes
    const calmT = this.target > 0 && (this.phase === 'freezing' || this.phase === 'frozen') ? 1 : 0;
    this.calm = calmT > this.calm ? Math.min(1, this.calm + dt / 2.5) : Math.max(0, this.calm - dt / 3);
    e.fluid.damping = 0.22 + 1.6 * this.calm;
    // calm or frozen water has no spray or crests: a thin patch or a pocket
    // in it is still water, so the surface (and the ice laid from it) does
    // not dip, and a void frozen into the ice does not show as one later
    e.fluid.levelBridge = this.calm > 0.5 || this.pinCount > 0 ? 3 : 0;

    let moving = false;
    if (this.delay > 0) this.delay -= dt;
    else if (this.phase !== 'breaking') {
      const prev = this.freeze;
      if (this.freeze < this.target) this.freeze = Math.min(this.target, this.freeze + dt * this.rate);
      else if (this.freeze > this.target) {
        this.freeze = Math.max(this.target, this.freeze - dt * this.rate);
        this.recheck = true;
      }
      moving = this.freeze !== prev;
      // faint ticks of ice forming
      if (moving && this.freeze > prev) {
        this.tickAcc += dt * 2.2;
        if (this.tickAcc > 1) {
          this.tickAcc -= rand(0.4, 1.6);
          e.audio.tick();
        }
      }
    }
    this.freezingA += ((moving ? 1 : 0) - this.freezingA) * Math.min(1, dt / 0.6);
    if (this.phase === 'freezing' && this.delay <= 0 && this.freeze === this.target && this.target > 0) this.phase = 'frozen';
    else if (this.phase === 'frozen' && this.freeze !== this.target) this.phase = 'freezing';
    // a new hole, or one still opening, lets the water in it go
    if (this.cracks.holes.length !== this.holesSeen || this.cracks.holes.some((h) => h.drawn < 1)) {
      this.holesSeen = this.cracks.holes.length;
      this.recheck = true;
    }

    // ---- shaking the window strains the ice
    if ((this.phase === 'freezing' || this.phase === 'frozen') && this.freeze >= 0.3) {
      const A = Math.hypot(wm.motion.ax, wm.motion.ay) * this.shakeGain;
      if (A > 5500) this.strain((dt * (A - 5500)) / 26000 * 0.55);
    }

    // ---- the sheet shatters, and melts into the water
    if (this.phase === 'breaking') {
      this.breakAmt = Math.min(1, this.breakAmt + dt / 2.2);
      if (this.breakAmt >= 1) this.endBreak();
    }
    if (this.phase === 'broken') {
      this.brokenT += dt;
      if (this.refreezeAfter > 0 && this.brokenT > this.refreezeAfter) this.beginFreeze(1, 1 / this.freezeTime, 2.5);
    }
    if (thawing && this.freeze <= 0) {
      if (this.locks.size) this.unlockAll();
      if (!this.cracks.empty) this.cracks.clear();
    }

    // ---- the ice is a wall for the water still under it
    e.fluid.solidMask = this.freeze > 0 && this.phase !== 'breaking' ? this.mask : null;

    // ---- the water's own time slows to a stop
    this.flow = 1 - smooth(0.12, 0.8, this.freeze) * (1 - this.breakAmt);
    e.audio.ice = this.iceTop;

    this.cracks.update(dt);
    this.chips.update(dt, 0, -e.g * e.gravityScale, W, e.floor);
    this.floes.update(dt);
    // a freed piece moving through the ice breaks its way out
    this.carve();
    this.uniforms();
    this.hint(dt);

    if (thawing && this.freeze <= 0 && this.env <= 0 && this.frostFade <= 0 && this.floes.count === 0 && !this.snow.active) this.off();
    this.changed();
  }

  private uniforms() {
    const e = this.e;
    const cu = e.renderer.composite.uniforms;
    const su = e.renderer.surfaceMat.uniforms;
    const ice = this.phase === 'breaking' ? 1 : smooth(0, 0.015, this.freeze);
    const tex = this.cracks.tex;
    const on = this.cracks.empty ? 0 : 1;
    cu.uIce.value = ice;
    cu.uFreeze.value = this.freeze;
    cu.uIceTop.value = this.iceTop;
    cu.uBreak.value = this.breakAmt;
    cu.uFreezing.value = this.freezingA;
    cu.uIceClock.value = e.time;
    cu.uCrack.value = tex;
    cu.uCrackOn.value = on;
    su.uIce.value = this.iceTop;
    su.uIceClock.value = e.time;
    su.uBreak.value = this.breakAmt;
    su.uCrack.value = tex;
    su.uCrackOn.value = on;
  }

  private hint(dt: number) {
    const frozen = this.phase === 'frozen' && this.freeze > 0.99;
    if (frozen) this.hintT += dt;
    const want = frozen && this.cracks.count === 0 && this.stress < 0.02 && this.hintT < 9 ? 1 : 0;
    this.hintA += (want - this.hintA) * Math.min(1, dt / 0.5);
    if (this.hintA < 0.002 && want === 0) this.hintA = 0;
    const el = this.dom.hint;
    el.style.opacity = this.hintA.toFixed(3);
    el.style.visibility = this.hintA > 0 ? 'visible' : 'hidden';
  }

  // ---------------------------------------------------------------- water

  /** after each fluid step: water the front has passed stays where it was */
  pin() {
    const f = this.e.fluid;
    const n = f.numParticles;
    if (n < this.lastN) {
      for (let i = n; i < this.lastN; i++) this.pinned[i] = 0;
      this.pinCount = 0;
      for (let i = 0; i < n; i++) this.pinCount += this.pinned[i];
    }
    this.lastN = n;
    if (this.freeze <= 0 && this.pinCount === 0) return;
    const e = this.e;
    const W = e.W;
    const floor = e.floor;
    const fr = this.freeze;
    const breaking = this.phase === 'breaking';
    const thaw = this.recheck || breaking;
    const brk = this.breakAmt * 1.15;
    const pos = f.pos;
    const vel = f.vel;
    const P = this.pinned;
    const A = this.anchor;
    const cracks = this.cracks;
    const holes = cracks.holes.length > 0;
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (P[i]) {
        if (thaw) {
          const ax = A[2 * i];
          const ay = A[2 * i + 1];
          const free = breaking ? hash(i) < brk : iceS(ax, ay, f.levelAt(ax), floor, W, fr) < -3 || (holes && cracks.inHole(ax, ay, 2));
          if (free) {
            P[i] = 0;
            if (breaking) {
              // the sheet lets go with a little slump
              vel[2 * i] = rand(-30, 30);
              vel[2 * i + 1] = rand(-60, 10);
            }
            continue;
          }
        }
        pos[2 * i] = A[2 * i];
        pos[2 * i + 1] = A[2 * i + 1];
        vel[2 * i] = 0;
        vel[2 * i + 1] = 0;
        count++;
      } else if (!breaking && fr > 0) {
        const x = pos[2 * i];
        const y = pos[2 * i + 1];
        const lv = f.levelAt(x);
        if (y > lv + 10) continue;
        if (iceS(x, y, lv, floor, W, fr) <= 0) continue;
        if (holes && cracks.inHole(x, y, 2)) continue;
        P[i] = 1;
        A[2 * i] = x;
        A[2 * i + 1] = y;
        vel[2 * i] = 0;
        vel[2 * i + 1] = 0;
        count++;
      }
    }
    this.pinCount = count;
    this.recheck = false;
  }

  private permute(ids: Int32Array, n: number) {
    if (!this.pinCount) return;
    const P = this.pinned;
    const A = this.anchor;
    const tp = this.pinTmp;
    const ta = this.anchorTmp;
    for (let k = 0; k < n; k++) {
      const i = ids[k];
      tp[k] = P[i];
      ta[2 * k] = A[2 * i];
      ta[2 * k + 1] = A[2 * i + 1];
    }
    P.set(tp.subarray(0, n));
    A.set(ta.subarray(0, 2 * n));
  }

  /** the ice as walls for the fluid solver: the water under it cannot rise into it */
  private maskAt(x: number, y: number) {
    const e = this.e;
    const lv = e.fluid.levelAt(x);
    if (y > lv + 4) return false;
    return iceS(x, y, lv, e.floor, e.W, this.freeze) > 4 && !this.cracks.inHole(x, y, 6);
  }

  private unpinAll() {
    this.pinned.fill(0);
    this.pinCount = 0;
  }

  // ---------------------------------------------------------------- pieces

  /** before each physics step: pieces the front has passed are held in the ice */
  holdBodies(dt: number) {
    if (!this.active && this.locks.size === 0) return;
    const e = this.e;
    const W = e.W;
    const floor = e.floor;
    for (const b of [...e.digits, ...e.extras]) {
      const u = b.userData as Ud;
      const lock = this.locks.get(b);
      if (lock) {
        const s = iceS(lock.x, lock.y, e.fluid.levelAt(lock.x), floor, W, this.freeze);
        if (this.freeze <= 0 || s < -2 || this.cracks.inHole(lock.x, lock.y, 0)) this.unlock(b);
        else {
          b.rb.setTranslation({ x: lock.x / PX, y: lock.y / PX }, false);
          b.rb.setRotation(lock.a, false);
          b.rb.setLinvel({ x: 0, y: 0 }, false);
          b.rb.setAngvel(0, false);
        }
      } else if (!u.iceFree && this.freeze > 0 && this.phase !== 'breaking' && b !== e.grab?.body) {
        const s = iceS(b.x, b.y, e.fluid.levelAt(b.x), floor, W, this.freeze);
        if (s > 0 && !this.cracks.inHole(b.x, b.y, 0)) this.lock(b);
        else if (s > -50) {
          // the slush ahead of the front slows it
          const v = b.rb.linvel();
          const k = Math.exp(-dt * 3 * (1 + s / 50));
          b.rb.setLinvel({ x: v.x * k, y: v.y * k }, true);
          b.rb.setAngvel(b.rb.angvel() * k, true);
        }
      }
      // rime on a piece held in the ice
      const ft = u.frostTarget ?? 0;
      u.frost = (u.frost ?? 0) + (ft - (u.frost ?? 0)) * Math.min(1, dt * 1.5);
    }
  }

  private lock(b: Body) {
    const t = b.rb.translation();
    this.locks.set(b, { x: t.x * PX, y: t.y * PX, a: b.rb.rotation() });
    b.rb.setLinvel({ x: 0, y: 0 }, true);
    b.rb.setAngvel(0, true);
    b.rb.lockTranslations(true, true);
    b.rb.lockRotations(true, true);
    (b.userData as Ud).frostTarget = 0.55;
  }

  private unlock(b: Body) {
    if (!this.locks.delete(b)) return;
    b.rb.lockTranslations(false, true);
    b.rb.lockRotations(false, true);
    b.rb.wakeUp();
    (b.userData as Ud).frostTarget = 0;
  }

  private unlockAll() {
    for (const b of [...this.locks.keys()]) this.unlock(b);
  }

  /** the ice breaks out round a trapped piece, and it comes free */
  private release(b: Body, loud = true) {
    const lock = this.locks.get(b);
    const x = lock ? lock.x : b.x;
    const y = lock ? lock.y : b.y;
    const a = lock ? lock.a : b.angle;
    const w = b.spec.w;
    const h = b.spec.h;
    const u = b.userData as Ud;
    u.iceFree = true;
    u.trailX = x;
    u.trailY = y;
    if (loud) {
      // the ice round it falls away, and a channel opens up to the surface
      this.cracks.hole(x, y, w * 0.62 + 12, h * 0.58 + 12, a);
      const lv = this.e.fluid.levelAt(x);
      const cw = Math.max(26, Math.min(w, h) * 0.42);
      let d = 0;
      for (let yy = y + h * 0.4; yy < lv + 10; yy += cw * 0.8) {
        this.cracks.hole(x + rand(-8, 8), yy, cw * rand(0.9, 1.25), cw * rand(0.7, 0.9), rand(-0.4, 0.4), 0.05 + d * 0.035);
        d++;
      }
      const n = 5 + Math.round(Math.random() * 3);
      const r0 = Math.min(w, h) * 0.45;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
        this.cracks.add(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0, ang, rand(90, 240), rand(1, 1.8), (p, q) => this.iceAt(p, q));
      }
      this.chips.burst(x, y + h * 0.3, 18, 320, Math.PI / 2, Math.PI * 0.8);
      this.e.fx.burst(x, y, 26, Math.min(70, w * 0.4), 6);
      this.e.audio.crack(0.85);
      // a loose chunk or two bobs up to the surface
      for (let i = 0; i < 1 + (Math.random() < 0.5 ? 1 : 0); i++) this.floes.spawn(x + rand(-w * 0.3, w * 0.3), lv - 10, rand(40, 72), rand(14, 22), rand(10, 16), rand(-60, 60), 120);
    }
    this.unlock(b);
    // it pops loose
    b.rb.setLinvel({ x: rand(-40, 40) / PX, y: rand(160, 320) / PX }, true);
    b.rb.setAngvel(rand(-1.2, 1.2), true);
  }

  /** freed pieces still inside the ice break their way through it */
  private carve() {
    if (this.freeze <= 0 || this.phase === 'breaking' || this.phase === 'thawing') return;
    for (const b of [...this.e.digits, ...this.e.extras]) {
      const u = b.userData as Ud;
      if (!u.iceFree || this.locks.has(b)) continue;
      const dx = b.x - (u.trailX ?? b.x);
      const dy = b.y - (u.trailY ?? b.y);
      const step = Math.min(b.spec.w, b.spec.h) * 0.3;
      if (dx * dx + dy * dy < step * step) continue;
      u.trailX = b.x;
      u.trailY = b.y;
      if (!this.iceAt(b.x, b.y)) continue;
      this.cracks.hole(b.x, b.y, b.spec.w * 0.55 + 8, b.spec.h * 0.5 + 8, b.angle);
      this.chips.burst(b.x, b.y, 3, 140);
      if (Math.random() < 0.5) this.e.audio.crack(0.35);
    }
  }

  // ---------------------------------------------------------------- strain

  private strain(ds: number) {
    if (this.phase !== 'freezing' && this.phase !== 'frozen') return;
    this.stress = Math.min(1, this.stress + ds);
    this.crackAcc += ds;
    while (this.crackAcc > 0.038) {
      this.crackAcc -= rand(0.03, 0.046);
      this.stressCrack();
    }
    while (this.freed < RELEASE_AT.length && this.stress >= RELEASE_AT[this.freed]) {
      this.freed++;
      const b = this.topLocked();
      if (b) this.release(b);
      else this.looseChunk();
    }
    if (this.stress >= 1) this.shatter();
  }

  private topLocked() {
    let best: Body | null = null;
    for (const [b, l] of this.locks) if (!best || l.y > this.locks.get(best)!.y) best = b;
    return best;
  }

  /** nothing left to free: a chunk breaks off the top instead */
  private looseChunk() {
    const e = this.e;
    const x = rand(0.15, 0.85) * e.W;
    const lv = e.fluid.levelAt(x);
    this.cracks.hole(x, lv - 18, rand(40, 70), rand(18, 26), rand(-0.2, 0.2));
    this.cracks.star(x, lv - 18, 5, 120, 1.3, (p, q) => this.iceAt(p, q));
    this.floes.spawn(x, lv - 8, rand(50, 80), rand(16, 22), rand(10, 16), rand(-40, 40), 100);
    this.chips.burst(x, lv, 14, 300);
    e.audio.crack(0.7);
  }

  /** one fracture from the strain: from the glass, from a trapped piece, or down from the surface */
  private stressCrack() {
    const e = this.e;
    const W = e.W;
    const r = Math.random();
    const inIce = (p: number, q: number) => this.iceAt(p, q);
    const len = rand(80, 260) * (0.6 + this.stress);
    const wd = rand(0.8, 1.6);
    let made = false;
    if (r < 0.45) {
      const right = Math.random() < 0.5;
      const x = right ? W - 4 : 4;
      const top = e.fluid.levelAt(x);
      const y = rand(e.floor + 20, top - 6);
      made = !!this.cracks.add(x, y, (right ? Math.PI : 0) + rand(-0.6, 0.6), len, wd, inIce);
    } else if (r < 0.8 && this.locks.size) {
      const ls = [...this.locks.entries()];
      const [b, l] = ls[Math.floor(Math.random() * ls.length)];
      const ang = rand(0, Math.PI * 2);
      const rr = Math.min(b.spec.w, b.spec.h) * 0.48;
      made = !!this.cracks.add(l.x + Math.cos(ang) * rr, l.y + Math.sin(ang) * rr, ang, len, wd, inIce);
    }
    if (!made) {
      const x = rand(0.05, 0.95) * W;
      made = !!this.cracks.add(x, e.fluid.levelAt(x) - 3, -Math.PI / 2 + rand(-0.7, 0.7), len, wd, inIce);
    }
    if (made) e.audio.crack(rand(0.25, 0.6));
  }

  /** the whole sheet goes */
  private shatter() {
    const e = this.e;
    const W = e.W;
    const inIce = (p: number, q: number) => this.iceAt(p, q);
    for (let i = 0; i < 10; i++) {
      const x = rand(0.05, 0.95) * W;
      const y = rand(e.floor + 30, e.fluid.levelAt(x) - 10);
      this.cracks.add(x, y, rand(0, Math.PI * 2), rand(300, 700), rand(1.4, 2.2), inIce, rand(0, 0.25));
    }
    for (const b of [...this.locks.keys()]) this.release(b, false);
    // the top of the sheet breaks into floes
    const n = Math.max(4, Math.round(W / 170));
    for (let i = 0; i < n; i++) {
      const x = ((i + rand(0.2, 0.8)) / n) * W;
      const w = rand(70, 150);
      const h = rand(18, 32);
      this.floes.spawn(x, e.fluid.levelAt(x) - h * 0.3, w, h, rand(16, 26), rand(-80, 80), rand(40, 160));
    }
    for (let i = 0; i < 8; i++) {
      const x = rand(0.05, 0.95) * W;
      this.chips.burst(x, e.fluid.levelAt(x), 12, 380);
    }
    e.audio.shatter();
    this.phase = 'breaking';
    this.breakAmt = 0;
    this.stress = 1;
    this.recheck = true;
    this.changed();
  }

  /** the sheet has melted into the water */
  private endBreak() {
    this.breakAmt = 0;
    this.freeze = 0;
    this.target = 0;
    this.stress = 0;
    this.freed = 0;
    this.crackAcc = 0;
    this.unpinAll();
    this.unlockAll();
    this.cracks.clear();
    for (const b of [...this.e.digits, ...this.e.extras]) (b.userData as Ud).iceFree = false;
    this.phase = 'broken';
    this.brokenT = 0;
  }

  // ---------------------------------------------------------------- states

  private turnWinter() {
    if (!this.active) {
      this.active = true;
      this.phase = 'freezing';
      this.frostFade = 1;
      this.snow.fade = 1;
      this.snow.melt = 0;
    }
    if (this.phase === 'thawing') {
      this.phase = 'freezing';
      this.frostFade = 1;
      this.snow.fade = 1;
      this.snow.melt = 0;
    }
    this.envTarget = 1;
  }

  private beginFreeze(target: number, rate: number, delay: number) {
    if (this.phase === 'breaking') this.endBreak();
    if (this.phase === 'broken') this.floes.meltAll(4);
    if (this.freeze <= 0) {
      // a fresh sheet: everything can be caught again
      this.stress = 0;
      this.freed = 0;
      this.crackAcc = 0;
      this.hintT = 0;
      if (!this.cracks.empty) this.cracks.clear();
      for (const b of [...this.e.digits, ...this.e.extras]) (b.userData as Ud).iceFree = false;
    }
    this.phase = 'freezing';
    this.target = target;
    this.rate = rate;
    this.delay = delay;
  }

  /** no ice at all: no cracks, chunks, chips, held water or pieces */
  private clearIce() {
    this.freeze = 0;
    this.target = 0;
    this.stress = 0;
    this.breakAmt = 0;
    this.freed = 0;
    this.crackAcc = 0;
    this.delay = 0;
    this.hintT = 0;
    this.freezingA = 0;
    this.unpinAll();
    this.unlockAll();
    this.cracks.clear();
    this.chips.clear();
    this.floes.clear();
    this.e.fluid.solidMask = null;
    for (const b of [...this.e.digits, ...this.e.extras]) {
      const u = b.userData as Ud;
      u.iceFree = false;
      u.frost = 0;
      u.frostTarget = 0;
    }
    if (this.phase === 'breaking' || this.phase === 'broken') this.phase = this.active ? 'freezing' : 'off';
    this.flow = 1;
    this.uniforms();
  }

  /** back to the aquarium, at once */
  off() {
    this.clearIce();
    this.active = false;
    this.phase = 'off';
    this.env = 0;
    this.envTarget = 0;
    this.snapEnv = false;
    this.calm = 0;
    this.frostP = 0;
    this.frostFade = 1;
    this.frost.clear();
    this.snow.clear();
    this.e.fluid.damping = 0.22;
    this.e.fluid.levelBridge = 0;
    this.e.audio.winter = 0;
    this.e.audio.ice = 0;
    this.dom.wall.style.opacity = '0';
    this.dom.lake.fade = 1;
    this.hintA = 0;
    this.dom.hint.style.opacity = '0';
    this.dom.hint.style.visibility = 'hidden';
    this.changed();
  }

  /** the window was resized: the ice stretches with the tank */
  onRelayout(sx: number) {
    this.cracks.scaleX(sx);
    this.cracks.resize(this.e.W, this.e.H, this.e.floor);
    const pos = this.e.fluid.pos;
    for (let i = 0; i < this.lastN; i++)
      if (this.pinned[i]) {
        this.anchor[2 * i] *= sx;
        pos[2 * i] = this.anchor[2 * i];
      }
    for (const l of this.locks.values()) l.x *= sx;
    // one real fluid step, so the solver's grid (and the level) follows
    this.recheck = true;
  }

  // ---------------------------------------------------------------- state

  state(): WinterState {
    const r = (v: number) => +v.toFixed(3);
    const name = (b: Body) => b.spec.id;
    const pieces = [...this.e.digits, ...this.e.extras];
    return {
      active: this.active,
      phase: this.phase,
      freeze: r(this.freeze),
      target: r(this.target),
      stress: r(this.stress),
      env: r(this.env),
      frost: r(this.frostP * this.frostFade),
      snow: r(this.snow.amount),
      cracks: this.cracks.count,
      holes: this.cracks.holes.length,
      locked: pieces.filter((b) => this.locks.has(b)).map(name),
      freed: pieces.filter((b) => (b.userData as Ud).iceFree).map(name),
      floes: this.floes.count,
      pinned: this.pinCount,
      wallpaper: this.wallState,
    };
  }

  /** tell the panel when something it shows has changed */
  private changed() {
    if (!this.onChange) return;
    const key = `${this.active}|${this.phase}|${Math.round(this.target * 100)}|${Math.round(this.freeze * 100)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.onChange(this.state());
  }
}
