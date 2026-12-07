import gsap from 'gsap';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier2d-compat';
import { FlipFluid, type FluidObstacle } from './fluid/FlipFluid';
import { BodyWorld, PX, type Body, type BodySpec } from './physics/Bodies';
import { AquaRenderer } from './render/AquaRenderer';
import { WindowManager } from './WindowManager';
import { collectPieces, rasterize, rasterizeBackground, type Piece } from './pieces';
import { hullSamples, knobGeometry, plateGeometry, sculptureGeometry, typeGeometry } from './render/geometry';
import { Ecosystem } from './eco/Ecosystem';
import { Effects } from './fx/Effects';
import { AudioEngine } from './audio/AudioEngine';

/**
 * Aqua OS engine: the state machine and the fixed-step loop that couples
 * the window's motion, the FLIP water, the Rapier bodies, the ecosystem,
 * effects and sound. Physics state lives here, outside React.
 */

export type Phase = 'loading' | 'calm' | 'rumble' | 'flood' | 'aquarium' | 'draining' | 'restoring';

interface Prepared {
  piece: Piece;
  geometry: THREE.BufferGeometry;
  /** body box (physics) in px, and its centre relative to the element's top-left (y down) */
  w: number;
  h: number;
  cx: number;
  cy: number;
  hull?: number[];
  samples?: number[];
  print?: THREE.Texture;
  printRect?: [number, number, number, number];
  color?: THREE.Color;
  alpha?: number;
  radius: number;
  alwaysSolid?: boolean;
  ball?: number;
}

interface Vis {
  scale: number;
  solid: number;
  tiltX: number;
  tiltY: number;
  glint: number;
  wet: number;
  opacity: number;
  spin: number;
  extra?: boolean;
  homeX?: number;
  homeY?: number;
  prepared: Prepared;
  releasedAt?: number;
  layer: 'far' | 'back' | 'mid' | 'front';
}

type Listener = (e: string, data?: unknown) => void;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export class Engine {
  wm: WindowManager;
  content: HTMLElement;
  site: HTMLElement;
  canvas: HTMLCanvasElement;
  renderer: AquaRenderer;
  fluid: FlipFluid;
  world: BodyWorld;
  eco: Ecosystem;
  fx: Effects;
  audio: AudioEngine;

  phase: Phase = 'loading';
  phaseT = 0;
  fast = false;
  time = 0;
  g = 7600;
  gravityScale = 1;
  inertia = 1.1;
  fill = 0.56;
  targetFill = 0.56;
  maxW: number;
  maxH: number;
  floorBase = 32;
  floorY = 0;
  sandReveal = 0;
  reveal = 0;
  glass = 0;
  dark = 0;
  waterAmt = 1;
  drainAmt = 0;
  unit = 1;

  private prepared = new Map<string, Prepared>();
  private preparing: Promise<void> | null = null;
  private prepKey = '';
  prepReady = false;
  private bg: { tex: THREE.Texture; w: number; h: number } | null = null;
  private obstacles: FluidObstacle[] = [];
  private rockObs: FluidObstacle[] = [];
  private rockColliders: RAPIER.Collider[] = [];
  private emit = { active: false, acc: 0, left: 0, v: 0, band: 0, t: 0, speedK: 1 };
  private pour = { acc: 0 };
  private targetCount = 0;
  private initialCount = 0;
  private listeners = new Set<Listener>();
  private raf = 0;
  private last = 0;
  private acc = 0;
  private readonly fixed = 1 / 60;
  private pendingSwap = false;
  private swapBack = false;
  private gEff = { x: 0, y: -7600 };
  private gAccel = 0;
  stats = { fluidMs: 0, bodyMs: 0, renderMs: 0, frameMs: 0, substeps: 1, fps: 60, particles: 0 };

  // pointer, content px y-up
  pointer = { x: 0, y: 0, inside: false, vx: 0, vy: 0, down: false, lastT: 0, sx: 0, sy: 0 };
  grab: { body: Body; lx: number; ly: number } | null = null;
  trashRect: (() => DOMRect | null) | null = null;
  private trashHot = false;
  manual = false;

  constructor(wm: WindowManager, content: HTMLElement, site: HTMLElement, canvas: HTMLCanvasElement, maxW: number, maxH: number, mute: boolean, quality: 'high' | 'med' | 'low', prOverride?: number, msaa?: number) {
    this.wm = wm;
    this.content = content;
    this.site = site;
    this.canvas = canvas;
    this.maxW = maxW;
    this.maxH = maxH;
    const W = wm.contentW;
    const H = wm.contentH;
    const cells = quality === 'high' ? 7600 : quality === 'med' ? 5600 : 3800;
    const h = Math.max(9, Math.sqrt((W * H) / cells));
    this.fluid = new FlipFluid(maxW, maxH, h, 48000);
    const pr = prOverride ?? Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1.25 : 2);
    this.renderer = new AquaRenderer(canvas, maxW, maxH, 48000, this.fluid.fNumX, pr, msaa ?? 4);
    this.world = new BodyWorld();
    this.eco = new Ecosystem(this.renderer.groups);
    this.fx = new Effects(this.renderer.overlay, pr);
    this.audio = new AudioEngine(mute);
    this.audio.onBeat = (b) => this.onBeat(b);
  }

  on(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private fire(e: string, d?: unknown) {
    for (const l of this.listeners) l(e, d);
  }

  setPhase(p: Phase) {
    this.phase = p;
    this.phaseT = 0;
    this.fire('phase', p);
  }

  get W() {
    return this.wm.contentW;
  }
  get H() {
    return this.wm.contentH;
  }

  // ---------------------------------------------------------------- prepare

  /**
   * Build everything the flood needs before it is asked for: real 3D
   * geometry for every piece (extruded from the page's font outlines or
   * rounded slabs), pixel-exact prints of plates, and the back wall.
   */
  prepare(force = false): Promise<void> {
    const key = `${Math.round(this.W)}x${Math.round(this.H)}:${this.site.className}`;
    if (!force && key === this.prepKey && this.preparing) return this.preparing;
    this.prepKey = key;
    const run = async () => {
      const scale = this.wm.stageScale;
      const pieces = collectPieces(this.site, scale);
      this.unit = parseFloat(getComputedStyle(this.site).getPropertyValue('--u')) || 1;
      const res = Math.min(2.5, Math.max(2, (window.devicePixelRatio || 1) * 1.25));
      const next = new Map<string, Prepared>();
      for (const p of pieces) {
        const old = this.prepared.get(p.id);
        if (old && Math.abs(old.piece.w - p.w) < 0.5 && Math.abs(old.piece.h - p.h) < 0.5 && old.piece.mat === p.mat) {
          old.piece = p;
          next.set(p.id, old);
          continue;
        }
        const prep = await this.preparePiece(p, res);
        if (prep) {
          next.set(p.id, prep);
          if (prep.print) this.renderer.renderer.initTexture(prep.print);
        }
      }
      // dispose what is gone
      for (const [id, old] of this.prepared) {
        if (!next.has(id) || next.get(id) !== old) {
          if (!this.isInUse(old)) {
            old.geometry.dispose();
            old.print?.dispose();
          }
        }
      }
      this.prepared = next;
      const bgc = await rasterizeBackground(this.site, this.W, this.H, Math.min(2, window.devicePixelRatio || 1));
      const tex = new THREE.CanvasTexture(bgc);
      tex.colorSpace = THREE.NoColorSpace;
      this.bg?.tex.dispose();
      this.bg = { tex, w: this.W, h: this.H };
      this.renderer.setBackground(tex, this.W, this.H);
      this.renderer.renderer.initTexture(tex);
      if (this.phase === 'calm') this.warmup();
    };
    this.prepReady = false;
    this.preparing = run()
      .then(() => {
        this.prepReady = true;
      })
      .catch((e) => {
        console.error('prepare failed', e);
      });
    return this.preparing;
  }

  private isInUse(p: Prepared) {
    for (const b of this.world.bodies) if ((b.userData as unknown as Vis).prepared === p) return true;
    return false;
  }

  private async preparePiece(p: Piece, res: number): Promise<Prepared | null> {
    if ((p.kind === 'glyph' || p.kind === 'text') && p.run) {
      const tg = await typeGeometry(p.run.fontUrl, p.run, p.depth);
      if (!tg) return null;
      const w = tg.maxX - tg.minX;
      const h = tg.maxY - tg.minY;
      const [r, g, b, a] = p.run.color;
      return {
        piece: p,
        geometry: tg.geometry,
        w,
        h,
        cx: (tg.minX + tg.maxX) / 2,
        cy: (tg.minY + tg.maxY) / 2,
        hull: tg.hull,
        samples: hullSamples(tg.hull, w, h),
        color: new THREE.Color(r, g, b),
        alpha: a,
        radius: 0,
      };
    }
    if (p.kind === 'object') {
      if (p.mat === 'metal') {
        return { piece: p, geometry: knobGeometry(p.w, p.depth), w: p.w, h: p.h, cx: p.w / 2, cy: p.h / 2, radius: p.w / 2, alwaysSolid: true, ball: p.w / 2 };
      }
      const size = Math.min(p.w, p.h);
      return { piece: p, geometry: sculptureGeometry(size), w: size * 0.74, h: size * 0.74, cx: p.w / 2, cy: p.h / 2, radius: size * 0.37, alwaysSolid: true, ball: size * 0.37 };
    }
    // plate: rounded slab with a pixel-exact print of the element
    const canvas = await rasterize(p.el, this.site, p.w, p.h, res);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    const radius = p.mat === 'icon' ? p.w * 0.225 : p.radius;
    return {
      piece: p,
      geometry: plateGeometry(p.w, p.h, radius, p.depth),
      w: p.w,
      h: p.h,
      cx: p.w / 2,
      cy: p.h / 2,
      print: tex,
      printRect: [-p.w / 2, -p.h / 2, p.w, p.h],
      radius,
    };
  }

  /** previews of the 3D objects for the DOM (knob, sculpture) */
  objectPreviews(knob: number, sculpt: number) {
    const k = this.renderer.renderPreview(knobGeometry(knob, 24), 'metal', knob, knob, '#16181b', new THREE.Euler(0, 0, 0), 3);
    const s = this.renderer.renderPreview(sculptureGeometry(sculpt), 'crystal', sculpt, sculpt, '#191b1e', new THREE.Euler(0, 0, 0), 2);
    return { knob: k, sculpture: s };
  }

  // ---------------------------------------------------------------- loop

  start() {
    this.warmup();
    this.setPhase('calm');
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (!this.manual) this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  /**
   * Render one hidden frame with everything the flood will show (a piece in
   * each material, water, fish, plants, the crab), so shaders compile and
   * textures upload now rather than on the click.
   */
  warmup() {
    const W = this.W;
    const H = this.H;
    this.eco.layout(W, H, this.floorBase);
    this.eco.reveal = 1;
    this.eco.spawnFish(false);
    this.eco.spawnPlants();
    this.eco.startCrab();
    // every piece, so all vertex buffers are on the GPU before the click
    const fakes: Body[] = [];
    for (const prep of this.prepared.values()) {
      const fake = {
        spec: { w: prep.w, h: prep.h, id: 'warm' },
        x: W / 2,
        y: H / 2,
        angle: 0.3,
        jitter: 0,
        z: fakes.length,
        userData: { solid: 1 },
      } as unknown as Body;
      this.renderer.addSolid(fake, {
        geometry: prep.geometry,
        mat: prep.piece.mat,
        depth: prep.piece.depth,
        layer: prep.piece.layer,
        color: prep.color,
        alpha: prep.alpha,
        print: prep.print ?? null,
        printRect: prep.printRect,
        alwaysSolid: prep.alwaysSolid,
      });
      fakes.push(fake);
    }
    this.fluid.setBounds(W, H, this.floorBase);
    this.fluid.fillRect(0, this.floorBase, W, this.floorBase + 60);
    this.fluid.computeLevel();
    this.fx.splash(W / 2, 100, 4, 200, 20);
    this.fx.burst(W / 2, 100, 4);
    this.eco.update(1 / 60, {
      fluid: this.fluid,
      bodies: [],
      W,
      H,
      floorY: this.floorBase,
      pointer: this.pointer,
      energy: 0,
      shake: 0,
      gx: 0,
      gy: -this.g,
      waterOn: true,
    });
    this.fx.update(1 / 60, this.fluid, 0, -this.g, W, H, this.floorBase, true, 0);
    this.renderer.render({
      fluid: this.fluid,
      bodies: fakes,
      spray: this.fx.spray,
      W,
      H,
      time: 0,
      water: true,
      waterAmt: 1,
      reveal: 1,
      glass: 1,
      agit: 0,
      floorY: this.floorBase,
      drain: { x: W / 2, amt: 0.5 },
      dark: 1,
    });
    for (const f of fakes) this.renderer.removeSolid(f);
    this.fluid.numParticles = 0;
    this.fx.clear();
    this.eco.clearFish();
    this.eco.clearPlants();
    this.eco.stopCrab();
    this.eco.clearCrabs();
    this.eco.reveal = 0;
  }

  private gsapT = 0;
  private simNow = 0;

  /**
   * Take the clock away from requestAnimationFrame: the loop, GSAP and the
   * window's motion tracking all advance only through advance(). Used for
   * frame-exact capture and for testing in a throttled tab.
   */
  manualClock(on = true) {
    if (on === this.manual) return;
    this.manual = on;
    if (on) {
      gsap.ticker.remove(gsap.updateRoot);
      this.gsapT = gsap.ticker.time;
      this.simNow = this.last ? this.last * 1000 : performance.now();
    } else {
      gsap.ticker.add(gsap.updateRoot);
      this.last = 0;
    }
  }

  /** run the simulation forward synchronously (tests, capture) */
  advance(seconds: number, fps = 60) {
    if (!this.manual) this.manualClock(true);
    const n = Math.max(1, Math.round(seconds * fps));
    for (let i = 0; i < n; i++) {
      this.simNow += 1000 / fps;
      this.gsapT += 1 / fps;
      gsap.updateRoot(this.gsapT);
      this.frame(this.simNow);
    }
  }

  private effectiveGravity() {
    const m = this.wm.motion;
    const g = this.g * this.gravityScale;
    // inertial force opposite to the container's acceleration, softly
    // limited so a wild flick stays stable
    let ax = -m.ax * this.inertia;
    let ay = -m.ay * this.inertia;
    const a = Math.hypot(ax, ay);
    const aMax = 2.6 * this.g;
    if (a > 1e-3) {
      const k = (aMax * Math.tanh(a / aMax)) / a;
      ax *= k;
      ay *= k;
    }
    this.gAccel = Math.hypot(m.ax, m.ay);
    const sx = ax;
    const sy = g + ay; // stage frame, y down
    const c = Math.cos(-m.angle);
    const s = Math.sin(-m.angle);
    const lx = c * sx - s * sy;
    const ly = s * sx + c * sy;
    this.gEff.x = lx;
    this.gEff.y = -ly;
    return this.gEff;
  }

  frame(now: number) {
    const f0 = performance.now();
    const t = now / 1000;
    if (!this.last) this.last = t;
    let dt = t - this.last;
    this.last = t;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) dt = 1 / 60;
    this.stats.fps += (1 / dt - this.stats.fps) * 0.05;
    this.wm.sampleMotion(now);

    if (this.phase === 'calm' || this.phase === 'loading') {
      this.audio.update(dt, 0, 0, 0, 0);
      return;
    }
    const W = this.W;
    const H = this.H;
    this.floorY = this.floorBase * this.sandReveal;
    this.fluid.setBounds(W, H, this.floorY);
    this.world.setBounds(W, H, this.floorY);
    this.eco.layout(W, H, this.floorBase);

    this.acc += dt;
    let steps = 0;
    const tf0 = performance.now();
    let bodyMs = 0;
    const maxSteps = this.stats.frameMs > 13 ? 1 : 2;
    while (this.acc >= this.fixed && steps < maxSteps) {
      this.acc -= this.fixed;
      steps++;
      bodyMs += this.fixedStep(this.fixed);
    }
    if (steps === maxSteps) this.acc = Math.min(this.acc, this.fixed * 0.5);
    const tf1 = performance.now();
    this.stats.fluidMs += (tf1 - tf0 - bodyMs - this.stats.fluidMs) * 0.1;
    this.stats.bodyMs += (bodyMs - this.stats.bodyMs) * 0.1;

    // per-frame visuals
    const g = this.gEff;
    this.eco.reveal = this.reveal;
    this.eco.fillHint = this.fill;
    this.eco.update(dt, {
      fluid: this.fluid,
      bodies: this.world.bodies,
      W,
      H,
      floorY: this.floorBase,
      pointer: this.pointer,
      energy: clamp(Math.sqrt(this.fluid.kinetic) / 700, 0, 1),
      shake: this.gAccel,
      gx: g.x,
      gy: g.y,
      waterOn: this.waterAmt > 0.05,
    });
    this.fx.bubbler.x = W * 0.885;
    this.fx.update(dt, this.fluid, g.x, g.y, W, H, this.floorY, this.waterAmt > 0.05, this.time);
    if (this.fx.pops > 0) {
      if (Math.random() < 0.3) this.audio.bubble();
      this.fx.pops = 0;
    }
    this.updateVisuals(dt);
    const energy = Math.sqrt(this.fluid.kinetic);
    this.audio.update(dt, energy, this.fluid.wallImpact, this.initialCount ? this.fluid.numParticles / this.initialCount : 0, this.drainAmt);

    const r0 = performance.now();
    this.renderer.render({
      fluid: this.fluid,
      bodies: this.world.bodies,
      spray: this.fx.spray,
      W,
      H,
      time: this.time,
      water: true,
      waterAmt: this.waterAmt,
      reveal: this.reveal,
      glass: this.glass,
      agit: clamp(energy / 900, 0, 1),
      floorY: this.floorY,
      drain: { x: this.eco.drainX, amt: this.drainAmt },
      dark: this.dark,
    });
    this.stats.renderMs += (performance.now() - r0 - this.stats.renderMs) * 0.1;
    if (this.pendingSwap) {
      // the GL frame that matches the page is on screen: hide the DOM pieces
      this.pendingSwap = false;
      this.canvas.classList.add('on');
      this.site.classList.add('aq-hidden');
      this.content.classList.add('aquarium');
    }
    if (this.swapBack) {
      this.swapBack = false;
      this.finishRestore();
    }
    this.stats.frameMs += (performance.now() - f0 - this.stats.frameMs) * 0.1;
    this.adapt(dt);
    this.stats.particles = this.fluid.numParticles;
  }

  /** one fixed physics step; returns ms spent on bodies */
  private fixedStep(dt: number) {
    this.time += dt;
    this.phaseT += dt;
    this.runPhase(dt);
    const g = this.effectiveGravity();
    const fluid = this.fluid;

    // fluid substeps, more when the water moves fast
    const sub = clamp(Math.ceil((fluid.maxSpeed * dt) / (fluid.h * 1.6)), 1, 2);
    this.stats.substeps = sub;
    // smaller substeps leave less divergence to remove
    const baseIters = this.qualityLevel >= 2 ? 22 : this.qualityLevel >= 1 ? 30 : 40;
    fluid.pressureIters = sub > 1 ? Math.round(baseIters * 0.62) : baseIters;
    const sdt = dt / sub;
    this.world.obstacles(this.obstacles);
    for (const r of this.rockObs) this.obstacles.push(r);
    fluid.separationIters = sub > 1 || this.qualityLevel >= 3 ? 1 : 2;
    for (let k = 0; k < sub; k++) {
      if (this.emit.active) this.emitStep(sdt);
      fluid.setSolids(this.obstacles);
      fluid.step(sdt, g.x, g.y, this.obstacles);
    }
    if (this.phase === 'draining') this.drainStep(dt);
    if (Math.abs(this.targetFill - this.fill) > 0.005 && this.phase === 'aquarium') this.levelStep(dt);
    fluid.updateFoam(dt);
    fluid.computeLevel();

    const b0 = performance.now();
    this.grabStep();
    this.world.applyWater(fluid, g.x, g.y);
    this.world.step(g.x, g.y);
    for (const s of this.world.splashes) this.onSplash(s.x, s.y, s.speed, s.size, s.mass);
    this.world.splashes.length = 0;
    // wall crashes
    const imp = fluid.wallImpactL + fluid.wallImpactR;
    if (imp > 1.4e6 && this.waterAmt > 0.5) {
      const side = fluid.wallImpactL > fluid.wallImpactR ? 0 : this.W;
      this.audio.crash(Math.min(1, imp / 6e6));
      if (imp > 3e6) this.fx.burst(side === 0 ? 20 : this.W - 20, fluid.levelAt(side) - 60, 10, 30, 4);
    }
    return performance.now() - b0;
  }

  // ---------------------------------------------------------------- phases

  private runPhase(dt: number) {
    const T = this.phaseT / (this.fast ? 0.6 : 1);
    if (this.phase === 'rumble') {
      // 0–1.5 s: trembling, glass forms, droplets bead at the bottom edge
      const k = clamp(T / 1.5, 0, 1);
      for (const b of this.world.bodies) b.jitter = 0.6 + 2.8 * k * k;
      this.sandReveal = clamp((T - 0.5) / 1.0, 0, 1);
      this.glass = Math.min(1, T / 1.5);
      this.dark = this.glass;
      // water starts to seep in: beads gather along the bottom edge and
      // hop with the trembling
      if (T > 0.5 && Math.random() < 0.35) {
        const x = rand(30, this.W - 30);
        const n = 3 + Math.floor(Math.random() * 5);
        for (let i = 0; i < n; i++) this.fluid.addParticle(x + rand(-4, 4), this.floorY + this.fluid.r * (1.2 + i * 0.9), rand(-20, 20), rand(40, 160) * k);
        if (Math.random() < 0.35) this.fx.splash(x, this.floorY + 4, 3, 220 + 260 * k, 8);
      }
      if (T >= 1.5) this.startFlood();
    } else if (this.phase === 'flood') {
      this.sandReveal = 1;
      this.reveal = clamp((T - 0.8) / 3.2, 0, 1);
      for (const b of this.world.bodies) if (!b.released) b.jitter = 3.2;
      // release pieces as the water reaches them
      for (const b of this.world.bodies) {
        if (b.released) continue;
        const bottom = b.y - b.spec.h / 2;
        const wet = this.fluid.levelAt(b.x) > bottom + 4 || this.fluid.densityAt(b.x, b.y) > 0.25 || this.fluid.densityAt(b.x + b.spec.w * 0.45, b.y) > 0.3;
        const late = T > 2.2 + (b.y / this.H) * 0.8;
        if (wet || late) this.releaseBody(b);
      }
      if (T > 2.1 && !this.eco.fishOn) {
        this.eco.spawnFish(true);
        this.fx.seedMotes(this.W, this.floorBase, this.H);
      }
      if (T > 3.0 && !this.eco.plantsOn) {
        this.eco.spawnPlants();
        this.fx.bubbler.on = true;
      }
      if (T > 3.8 && !this.eco.crabsActive()) this.eco.startCrab();
      if (T > 5.5) {
        this.setPhase('aquarium');
        this.fire('ready');
      }
    } else if (this.phase === 'aquarium') {
      this.reveal = Math.min(1, this.reveal + dt * 0.3);
      this.sandReveal = 1;
    } else if (this.phase === 'restoring') {
      // driven by tweens
    }
  }

  /** the flood: water pours in from the right wall */
  private startFlood() {
    this.setPhase('flood');
    const W = this.W;
    const H = this.H;
    let displaced = 0;
    for (const b of this.world.bodies) displaced += b.spec.w * b.spec.h * Math.min(1, b.spec.density) * 0.55;
    const area = Math.max(0, W * (H - this.floorBase) * this.fill - displaced * 0.6);
    this.targetCount = Math.min(this.fluid.maxParticles - 500, this.fluid.particlesForArea(area));
    this.initialCount = this.targetCount;
    const dur = this.fast ? 1.05 : 1.35;
    const band = (H - this.floorBase) * 0.86;
    const r = this.fluid.r;
    const perArea = 2 * r * Math.sqrt(3) * r;
    const v = (this.targetCount * perArea) / (band * 0.75 * dur);
    this.emit = { active: true, acc: 0, left: this.targetCount - this.fluid.numParticles, v: Math.min(2500, v), band, t: 0, speedK: 1 };
    this.audio.rumble(0.2);
    this.fire('flood');
  }

  private emitStep(dt: number) {
    const e = this.emit;
    const f = this.fluid;
    if (e.left <= 0) {
      e.active = false;
      return;
    }
    e.t += dt;
    // the wall of water arrives fast and tall, then the flow eases off
    const prog = 1 - e.left / Math.max(1, this.targetCount);
    const vx = e.v * (1.25 - 0.55 * prog);
    const bandNow = e.band * (0.55 + 0.45 * Math.sin(Math.min(1, prog * 1.6) * Math.PI * 0.5)) * (1 - 0.35 * prog);
    e.acc += vx * dt;
    const dx = 2 * f.r;
    const dy = Math.sqrt(3) * f.r;
    let row = 0;
    while (e.acc >= dx && e.left > 0) {
      e.acc -= dx;
      const x0 = this.W - f.r - e.acc;
      for (let y = this.floorY + f.r + (row % 2) * dy * 0.5; y < this.floorY + bandNow && e.left > 0; y += dy) {
        const top = (y - this.floorY) / bandNow;
        // the top of the wall leans forward: a breaking crest
        const lean = 1 + 0.22 * top * top;
        if (f.densityAt(x0, y) > 1.7) continue;
        if (!f.addParticle(x0 + rand(-0.3, 0.3) * f.r, y, -vx * lean, 60 + top * 120, top > 0.85 ? 0.6 : 0)) {
          e.left = 0;
          break;
        }
        e.left--;
      }
      row++;
    }
  }

  // ---------------------------------------------------------------- tsunami

  async tsunami(fast = false) {
    if (this.phase === 'aquarium') {
      this.wave();
      return;
    }
    if (this.phase !== 'calm') return;
    this.fast = fast;
    this.audio.unlock();
    if (!this.prepReady) await this.prepare();
    this.buildBodies();
    this.fluid.numParticles = 0;
    this.sandReveal = 0;
    this.reveal = 0;
    this.glass = 0;
    this.dark = 0;
    this.waterAmt = 1;
    this.drainAmt = 0;
    this.fill = this.targetFill;
    this.eco.drainOpen = 0;
    this.addRocks();
    this.setPhase('rumble');
    this.audio.rumble(fast ? 1.1 : 1.7);
    this.pendingSwap = true;
    // render the swap frame immediately if the loop is manual / throttled
    this.last = 0;
    this.fire('tsunami');
  }

  /** a second wave while flooded: shove the water from the right */
  wave() {
    const f = this.fluid;
    const W = this.W;
    for (let i = 0; i < f.numParticles; i++) {
      const x = f.pos[2 * i] / W;
      f.vel[2 * i] -= 2600 * x * x * x;
      f.vel[2 * i + 1] += 500 * x * x;
      if (x > 0.7) f.foam[i] = Math.min(1, f.foam[i] + 0.4);
    }
    this.audio.crash(0.8);
    this.fx.burst(W - 60, f.levelAt(W - 60) - 40, 30, 40, 5);
  }

  private builtUnit = 1;

  private buildBodies() {
    this.builtUnit = parseFloat(getComputedStyle(this.site).getPropertyValue('--u')) || 1;
    this.world.clear();
    for (const b of [...this.renderer.solids.keys()]) this.renderer.removeSolid(b);
    // fresh positions (the window may have moved/resized since prepare)
    const scale = this.wm.stageScale;
    const pieces = collectPieces(this.site, scale);
    const H = this.H;
    const rank = { far: 0, back: 1, mid: 2, front: 3 } as const;
    const order = [...pieces].sort((a, b) => rank[a.layer] - rank[b.layer]);
    let z = 0;
    for (const p of order) {
      const prep = this.prepared.get(p.id);
      if (!prep) continue;
      prep.piece = p;
      const homeX = p.x + prep.cx;
      const homeYdown = p.y + prep.cy;
      const spec: BodySpec = {
        id: p.id,
        kind: p.kind === 'glyph' ? 'letter' : p.mat === 'icon' ? 'icon' : p.mat === 'metal' ? 'metal' : p.mat === 'crystal' ? 'glass' : p.kind === 'text' ? 'text' : 'card',
        w: prep.w,
        h: prep.h,
        homeX,
        homeY: H - homeYdown,
        density: p.density,
        radius: prep.radius,
        hull: prep.hull,
        samples: prep.samples,
        // wet glass and porcelain slide off each other; metal grips
        friction: p.mat === 'metal' ? 0.45 : p.mat === 'ivory' || p.mat === 'icon' ? 0.2 : 0.1,
        restitution: p.mat === 'porcelain' ? 0.15 : 0.08,
      };
      const b = this.addBody(spec, prep, p.layer, false, prep.ball);
      b.z = z++;
      const vis = b.userData as unknown as Vis;
      vis.homeX = homeX;
      vis.homeY = homeYdown;
    }
  }

  private addBody(spec: BodySpec, prep: Prepared, layer: 'far' | 'back' | 'mid' | 'front', dynamic: boolean, ball?: number) {
    let b: Body;
    if (ball) {
      // round objects get a ball collider
      b = this.world.add({ ...spec, hull: undefined, samples: undefined }, dynamic);
      this.world.world.removeCollider(b.collider, false);
      const cd = RAPIER.ColliderDesc.ball(ball / PX).setDensity(spec.density).setFriction(spec.friction ?? 0.5).setRestitution(0.08);
      b.collider = this.world.world.createCollider(cd, b.rb);
      b.mass = b.collider.mass();
      b.area = b.collider.volume();
      b.sampleArea = b.area / (b.samples.length / 2);
    } else {
      b = this.world.add(spec, dynamic);
    }
    // three depth layers pass in front of each other; walls and rocks (0x4)
    // stop everything
    const mem = layer === 'far' ? 0x0010 : layer === 'back' ? 0x0001 : layer === 'mid' ? 0x0002 : 0x0008;
    b.collider.setCollisionGroups((mem << 16) | (mem | 0x0004));
    const vis: Vis = { scale: 1, solid: 0, tiltX: 0, tiltY: 0, glint: 0, wet: 0, opacity: 1, spin: 0, prepared: prep, layer };
    b.userData = vis as unknown as Record<string, unknown>;
    this.renderer.addSolid(b, {
      geometry: prep.geometry,
      mat: prep.piece.mat,
      depth: prep.piece.depth,
      layer,
      color: prep.color,
      alpha: prep.alpha,
      print: prep.print ?? null,
      printRect: prep.printRect,
      alwaysSolid: prep.alwaysSolid,
    });
    return b;
  }

  private releaseBody(b: Body) {
    const vis = b.userData as unknown as Vis;
    b.jitter = 0;
    this.world.release(b, rand(-60, 60), rand(20, 120), rand(-1.2, 1.2));
    vis.releasedAt = this.time;
    gsap.to(vis, { solid: 1, duration: this.fast ? 0.35 : 0.55, ease: 'power2.out' });
  }

  private addRocks() {
    this.removeRocks();
    this.eco.layout(this.W, this.H, this.floorBase);
    for (const r of this.eco.rockBoxes()) {
      const cd = RAPIER.ColliderDesc.roundCuboid((r.hx * 0.8) / PX, (r.hy * 0.7) / PX, (Math.min(r.hx, r.hy) * 0.25) / PX).setTranslation(r.x / PX, r.y / PX);
      cd.setCollisionGroups((0x0004 << 16) | 0x001b);
      this.rockColliders.push(this.world.world.createCollider(cd, this.world.wallBody));
    }
  }

  private removeRocks() {
    for (const c of this.rockColliders) this.world.world.removeCollider(c, false);
    this.rockColliders = [];
    this.rockObs = [];
  }

  // ---------------------------------------------------------------- interactions

  private onSplash(x: number, y: number, speed: number, size: number, mass: number) {
    const k = clamp(speed / 2400, 0, 1.5);
    this.fx.splash(x, y, Math.round(10 + 50 * k * Math.min(1, size / 200)), 500 + speed * 0.55, Math.min(size, 160));
    this.fx.burst(x, y - 30, Math.round(6 + 20 * k), Math.min(60, size * 0.4), 4.5);
    this.fluid.blast(x, y - 10, Math.min(140, 40 + size * 0.5), Math.min(900, speed * 0.25));
    this.audio.splash(size, speed);
    void mass;
  }

  private onBeat(beat: number) {
    if (this.phase === 'calm' || this.phase === 'loading' || this.waterAmt < 0.2) return;
    // a gentle pulse on the surface on every beat, stronger on the downbeat
    const f = this.fluid;
    const n = beat % 4 === 0 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const x = (this.W * (i + 0.5 + (beat % 2) * 0.3)) / n;
      const lv = f.levelAt(x);
      const s = beat % 4 === 0 ? 170 : 110;
      const r2 = 70 * 70;
      for (let p = 0; p < f.numParticles; p++) {
        const dx = f.pos[2 * p] - x;
        const dy = f.pos[2 * p + 1] - lv;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) f.vel[2 * p + 1] += s * (1 - d2 / r2);
      }
    }
  }

  /** content-local pointer (px, y up) from client coords */
  private toContent(clientX: number, clientY: number) {
    const sp = this.wm.clientToStage(clientX, clientY);
    const c = this.wm.stageToContent(sp.x, sp.y);
    return { x: c.x, y: this.H - c.y, sx: sp.x, sy: sp.y };
  }

  pointerDown(clientX: number, clientY: number) {
    this.audio.unlock();
    if (!this.isFlooded()) return false;
    const p = this.toContent(clientX, clientY);
    this.pointer.down = true;
    this.pointer.x = p.x;
    this.pointer.y = p.y;
    this.pointer.vx = 0;
    this.pointer.vy = 0;
    this.pointer.lastT = performance.now();
    // drain grate
    if (Math.abs(p.x - this.eco.drainX) < 40 && p.y < this.floorBase + 22 && this.phase === 'aquarium') {
      this.drainAndRestore();
      return true;
    }
    const b = this.world.pick(p.x, p.y);
    if (b && b.released) {
      // music card: the play button still works
      if (b.spec.id === 'music' && this.hitPlay(b, p.x, p.y)) {
        this.toggleMusic();
      }
      const c = Math.cos(-b.angle);
      const s = Math.sin(-b.angle);
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      this.grab = { body: b, lx: c * dx - s * dy, ly: s * dx + c * dy };
      this.audio.click();
      this.fire('grab', true);
      return true;
    }
    if (this.fluid.isWater(p.x, p.y) || p.y < this.fluid.levelAt(p.x)) {
      this.eco.click(p.x, p.y);
      this.fluid.blast(p.x, p.y, 60, 220);
      this.fx.burst(p.x, p.y, 6, 10, 3);
      this.audio.bubble();
    }
    return true;
  }

  private hitPlay(b: Body, x: number, y: number) {
    const el = this.site.querySelector<HTMLElement>('[data-play]');
    const card = b.userData as unknown as Vis;
    if (!el) return false;
    const pr = el.getBoundingClientRect();
    const cr = card.prepared.piece.el.getBoundingClientRect();
    const sc = this.wm.stageScale;
    const lx0 = (pr.left - cr.left) / sc - b.spec.w / 2;
    const ly0 = b.spec.h / 2 - (pr.top - cr.top) / sc;
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const dx = x - b.x;
    const dy = y - b.y;
    const lx = c * dx - s * dy;
    const ly = s * dx + c * dy;
    return lx > lx0 - 6 && lx < lx0 + pr.width / sc + 6 && ly < ly0 + 6 && ly > ly0 - pr.height / sc - 6;
  }

  pointerMove(clientX: number, clientY: number) {
    const p = this.toContent(clientX, clientY);
    const now = performance.now();
    const dt = Math.max(1, now - this.pointer.lastT) / 1000;
    const vx = (p.x - this.pointer.x) / dt;
    const vy = (p.y - this.pointer.y) / dt;
    const k = 1 - Math.exp(-dt / 0.05);
    this.pointer.vx += (vx - this.pointer.vx) * k;
    this.pointer.vy += (vy - this.pointer.vy) * k;
    this.pointer.x = p.x;
    this.pointer.y = p.y;
    this.pointer.sx = p.sx;
    this.pointer.sy = p.sy;
    this.pointer.lastT = now;
    this.pointer.inside = p.x >= 0 && p.x <= this.W && p.y >= 0 && p.y <= this.H;
    if (!this.isFlooded()) return;
    if (this.grab) {
      // over the dock's trash?
      const tr = this.trashRect?.();
      const hot = !!tr && this.grab.body.spec.kind === 'icon' && clientX >= tr.left && clientX <= tr.right && clientY >= tr.top && clientY <= tr.bottom;
      if (hot !== this.trashHot) {
        this.trashHot = hot;
        this.fire('trashHover', hot);
      }
      return;
    }
    // moving through the water stirs it
    const sp = Math.hypot(this.pointer.vx, this.pointer.vy);
    if (this.pointer.inside && sp > 30 && p.y < this.fluid.levelAt(p.x) + 10) {
      this.fluid.stir(p.x, p.y, 46, this.pointer.vx * 0.9, this.pointer.vy * 0.9, Math.min(0.35, sp / 6000));
      if (Math.random() < sp / 9000) this.fx.bubble(p.x + rand(-6, 6), p.y + rand(-6, 6), rand(1, 2.5));
    }
  }

  pointerUp(clientX: number, clientY: number) {
    this.pointer.down = false;
    if (!this.grab) return;
    const b = this.grab.body;
    const tr = this.trashRect?.();
    if (tr && b.spec.kind === 'icon' && clientX >= tr.left && clientX <= tr.right && clientY >= tr.top && clientY <= tr.bottom) {
      this.trashBody(b);
    } else {
      // throw with the pointer's velocity
      const sp = Math.hypot(this.pointer.vx, this.pointer.vy);
      const k = sp > 3600 ? 3600 / sp : 1;
      b.rb.setLinvel({ x: (this.pointer.vx * k) / PX, y: (this.pointer.vy * k) / PX }, true);
    }
    this.grab = null;
    if (this.trashHot) {
      this.trashHot = false;
      this.fire('trashHover', false);
    }
    this.fire('grab', false);
  }

  private grabStep() {
    const gr = this.grab;
    if (!gr) return;
    const b = gr.body;
    if (b.removed) {
      this.grab = null;
      return;
    }
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const ax = b.x + c * gr.lx - s * gr.ly;
    const ay = b.y + s * gr.lx + c * gr.ly;
    const tx = clamp(this.pointer.x, 4, this.W - 4);
    const ty = clamp(this.pointer.y, this.floorY + 4, this.H - 4);
    let dvx = (tx - ax) / 0.06;
    let dvy = (ty - ay) / 0.06;
    const dl = Math.hypot(dvx, dvy);
    if (dl > 4200) {
      dvx *= 4200 / dl;
      dvy *= 4200 / dl;
    }
    const pv = this.world.velocityAt(b, ax, ay);
    const m = b.mass;
    const jx = (m * (dvx - pv.x) * 0.45) / PX;
    const jy = (m * (dvy - pv.y) * 0.45 - this.gEff.y * m * this.fixed * 0) / PX;
    // hold against gravity and buoyancy
    b.rb.applyImpulseAtPoint({ x: jx, y: jy }, { x: ax / PX, y: ay / PX }, true);
    b.rb.setAngvel(b.rb.angvel() * 0.92, true);
  }

  private trashBody(b: Body) {
    this.world.remove(b);
    this.renderer.removeSolid(b);
    this.audio.trash();
    this.fire('trash', b.spec.id);
  }

  /** a new object dropped in from above */
  addObject() {
    if (!this.isFlooded()) return;
    const pool = [...this.prepared.values()].filter((p) => ['icon', 'porcelain', 'metal', 'glass'].includes(p.piece.mat) && p.piece.kind !== 'text' && p.w < 160);
    if (!pool.length) return;
    const prep = pool[Math.floor(Math.random() * pool.length)];
    const x = rand(this.W * 0.2, this.W * 0.8);
    const spec: BodySpec = {
      id: `extra-${Math.random().toString(36).slice(2, 7)}`,
      kind: prep.piece.mat === 'icon' ? 'icon' : 'chip',
      w: prep.w,
      h: prep.h,
      homeX: x,
      homeY: this.H - prep.h,
      density: prep.piece.density,
      radius: prep.radius,
      hull: prep.hull,
      samples: prep.samples,
    };
    const b = this.addBody(spec, prep, 'front', true, prep.ball);
    b.z = 999;
    b.rb.setAngvel(rand(-3, 3), true);
    const vis = b.userData as unknown as Vis;
    vis.extra = true;
    vis.solid = 1;
  }

  toggleMusic() {
    this.audio.unlock();
    const on = this.audio.toggleMusic();
    this.fire('music', on);
    return on;
  }

  isFlooded() {
    return this.phase === 'flood' || this.phase === 'aquarium' || this.phase === 'draining';
  }

  setFill(f: number) {
    this.targetFill = clamp(f, 0.25, 0.8);
  }

  private levelStep(dt: number) {
    const f = this.fluid;
    const area = this.W * (this.H - this.floorBase) * this.targetFill;
    const want = Math.min(f.maxParticles - 200, f.particlesForArea(area));
    const diff = want - f.numParticles;
    if (Math.abs(diff) < 40) {
      this.fill = this.targetFill;
      return;
    }
    if (diff > 0) {
      // a pour from the top
      this.pour.acc += dt * 2600;
      const x0 = this.W * 0.5;
      while (this.pour.acc > 1 && f.numParticles < want) {
        this.pour.acc--;
        f.addParticle(x0 + rand(-14, 14), this.H - 6 - rand(0, 10), rand(-20, 20), -rand(300, 500));
      }
    } else {
      f.drain(this.eco.drainX, dt, 0.4, Math.ceil(dt * 2600));
    }
  }

  // ---------------------------------------------------------------- drain & restore

  drainAndRestore(fast = false) {
    if (this.phase !== 'aquarium' && this.phase !== 'flood') return;
    this.fast = fast;
    this.setPhase('draining');
    this.initialCount = Math.max(1, this.fluid.numParticles);
    gsap.to(this, { drainAmt: 1, duration: 0.6 });
    gsap.to(this.eco, { drainOpen: 1, duration: 0.4 });
    this.audio.click();
    this.fire('drain');
  }

  private drainStep(dt: number) {
    const f = this.fluid;
    const dur = this.fast ? 1.1 : 4.6;
    const rate = (this.initialCount / dur) * 1.15;
    const removed = f.drain(this.eco.drainX, dt, 0.9 + this.drainAmt * 0.6, Math.ceil(rate * dt * 0.6));
    // spiral bubbles in the vortex
    if (Math.random() < 0.6 && f.numParticles > 50) {
      const a = this.time * 9;
      this.fx.bubble(this.eco.drainX + Math.cos(a) * rand(10, 40), this.floorBase + rand(10, 60), rand(1, 3), -Math.sin(a) * 200, rand(-60, 40));
    }
    // the drain cannot keep up with a full tank: lower the rest evenly too
    const want = this.initialCount * Math.max(0, 1 - this.phaseT / dur);
    let extra = Math.ceil(f.numParticles - want - removed);
    let tries = 0;
    while (extra > 0 && f.numParticles > 0 && tries < 4000) {
      // take from the top so the surface really goes down
      let best = -1;
      let by = -1;
      for (let k = 0; k < 6; k++) {
        const i = Math.floor(Math.random() * f.numParticles);
        if (f.pos[2 * i + 1] > by) {
          by = f.pos[2 * i + 1];
          best = i;
        }
      }
      if (best >= 0) f.removeParticle(best);
      extra--;
      tries++;
    }
    if (f.numParticles < this.initialCount * 0.03 || this.phaseT > dur + 1.5) this.startRestore();
  }

  /** reverse time: every piece flies home and turns back into the page */
  startRestore() {
    if (this.phase === 'restoring') return;
    this.setPhase('restoring');
    const fast = this.fast;
    this.audio.rewind();
    this.eco.sendFishAway();
    this.eco.plantsOn = false;
    this.eco.stopCrab();
    this.fx.bubbler.on = false;
    gsap.to(this, { waterAmt: 0, duration: fast ? 0.4 : 0.8, ease: 'power1.in' });
    gsap.to(this, { drainAmt: 0, duration: 0.5 });
    gsap.to(this.eco, { drainOpen: 0, duration: 0.4 });
    const bodies = [...this.world.bodies];
    // extras dissolve; the rest go home in reading order
    const home = bodies.filter((b) => !(b.userData as unknown as Vis).extra);
    const extras = bodies.filter((b) => (b.userData as unknown as Vis).extra);
    for (const b of extras) {
      const v = b.userData as unknown as Vis;
      gsap.to(v, { opacity: 0, duration: 0.5, onComplete: () => this.disposeBody(b) });
    }
    // re-measure homes against the live page (the window may have changed);
    // if the page rescaled meanwhile, the pieces grow or shrink on the way
    const pieces = collectPieces(this.site, this.wm.stageScale);
    const unitNow = parseFloat(getComputedStyle(this.site).getPropertyValue('--u')) || 1;
    const rescale = unitNow / (this.builtUnit || unitNow);
    const byId = new Map(pieces.map((p) => [p.id, p]));
    home.sort((a, b) => {
      const va = a.userData as unknown as Vis;
      const vb = b.userData as unknown as Vis;
      return (va.homeY ?? 0) - (vb.homeY ?? 0) || (va.homeX ?? 0) - (vb.homeX ?? 0);
    });
    const total = home.length;
    const base = fast ? 0.15 : 0.5;
    const each = fast ? 0.75 : 1.35;
    const stagger = fast ? 0.01 : 0.035;
    let done = 0;
    home.forEach((b, i) => {
      const v = b.userData as unknown as Vis;
      const p = byId.get(b.spec.id);
      if (p) {
        v.homeX = p.x + v.prepared.cx * rescale;
        v.homeY = p.y + v.prepared.cy * rescale;
      }
      if (Math.abs(rescale - 1) > 0.002) gsap.to(v, { scale: rescale, duration: each, delay: base + i * stagger, ease: 'power2.inOut' });
      this.world.hold(b);
      const from = { x: b.x, y: b.y, angle: b.angle };
      // unwind the angle the short way round
      const tau = Math.PI * 2;
      let a = from.angle % tau;
      if (a > Math.PI) a -= tau;
      if (a < -Math.PI) a += tau;
      from.angle = a;
      b.override = { ...from };
      const o = b.override;
      const tx = v.homeX ?? b.x;
      const ty = this.H - (v.homeY ?? 0);
      const lift = 40 + Math.random() * 60;
      const proxy = { t: 0 };
      const delay = base + i * stagger;
      gsap.to(proxy, {
        t: 1,
        duration: each,
        delay,
        ease: 'power3.inOut',
        onUpdate: () => {
          const t = proxy.t;
          // a lifted arc home, turning back square as it lands
          const H2 = this.H;
          const tyNow = H2 - (v.homeY ?? 0);
          o.x = from.x + (tx - from.x) * t;
          o.y = from.y + (tyNow - from.y) * t + Math.sin(t * Math.PI) * lift;
          o.angle = from.angle * (1 - t) * (1 - t);
          v.tiltX = v.tiltX * (1 - t);
          v.tiltY = v.tiltY * (1 - t);
          v.spin = v.spin * (1 - t);
        },
        onComplete: () => {
          o.x = tx;
          o.y = this.H - (v.homeY ?? 0);
          o.angle = 0;
          this.audio.chime(i, total);
          gsap.to(v, { glint: 1, duration: 0.6, ease: 'power1.inOut', onComplete: () => (v.glint = 0) });
          gsap.to(v, {
            solid: 0,
            duration: 0.45,
            delay: 0.1,
            ease: 'power2.inOut',
            onComplete: () => {
              done++;
              if (done >= total) {
                gsap.to(this, {
                  reveal: 0,
                  sandReveal: 0,
                  glass: 0,
                  dark: 0,
                  duration: fast ? 0.3 : 0.5,
                  onComplete: () => {
                    this.swapBack = true;
                  },
                });
              }
            },
          });
        },
      });
      void ty;
    });
    if (total === 0) this.swapBack = true;
    // the seabed sinks away once most pieces have lifted off it
    gsap.to(this, { reveal: 0.0, duration: 0.9, delay: base + each * 0.55 + total * stagger * 0.6, ease: 'power2.in' });
    this.fire('restore');
  }

  private disposeBody(b: Body) {
    this.world.remove(b);
    this.renderer.removeSolid(b);
  }

  private finishRestore() {
    // the GL frame now matches the page: give the page back
    this.site.classList.remove('aq-hidden');
    this.canvas.classList.remove('on');
    this.content.classList.remove('aquarium', 'grabbing');
    for (const b of [...this.world.bodies]) this.disposeBody(b);
    this.removeRocks();
    this.fluid.numParticles = 0;
    this.fx.clear();
    this.eco.clearFish();
    this.eco.clearPlants();
    this.audio.toggleMusic(this.audio.musicOn);
    this.setPhase('calm');
    this.fire('restored');
    if (Math.abs((parseFloat(getComputedStyle(this.site).getPropertyValue('--u')) || 1) - this.builtUnit) > 0.002) void this.prepare(true);
  }

  /** fast reset from anywhere */
  reset() {
    if (this.phase === 'aquarium' || this.phase === 'flood') this.drainAndRestore(true);
    else if (this.phase === 'rumble') {
      this.setPhase('aquarium');
      this.drainAndRestore(true);
    }
  }

  // ---------------------------------------------------------------- visuals

  private updateVisuals(dt: number) {
    const f = this.fluid;
    for (const b of this.world.bodies) {
      const v = b.userData as unknown as Vis;
      if (!b.released || b.override) continue;
      const lv = b.rb.linvel();
      // tumble a little in 3D: lean into sideways motion, rock with the
      // surface slope while floating
      const slope = (f.levelAt(b.x + 30) - f.levelAt(b.x - 30)) / 60;
      const floating = b.submerged > 0.05 && b.submerged < 0.98 ? 1 : 0;
      const onFloor = b.y - b.spec.h / 2 < this.floorY + 6 ? 1 : 0;
      const tyT = clamp(lv.x * 0.06, -0.45, 0.45) * (1 - onFloor * 0.8) + Math.sin(this.time * 0.7 + b.z) * 0.12 * floating;
      const txT = clamp(-lv.y * 0.04 + slope * 0.8 * floating, -0.4, 0.4) * (1 - onFloor * 0.8);
      const k = Math.min(1, dt * 3);
      v.tiltY += (tyT - v.tiltY) * k;
      v.tiltX += (txT - v.tiltX) * k;
      if (b.spec.kind === 'glass') v.spin += dt * (0.15 + Math.abs(lv.x) * 0.2);
      // wet sheen after coming out of the water
      if (b.submerged > 0.6) v.wet = 1;
      else v.wet = Math.max(0, v.wet - dt * 0.25);
    }
    if (this.grab) this.content.classList.add('grabbing');
    else this.content.classList.remove('grabbing');
  }

  // ---------------------------------------------------------------- quality

  private slowFor = 0;
  qualityLevel = 0;

  /** a slower machine: trade solver iterations for frame rate, step by step */
  private adapt(dt: number) {
    if (this.manual || !this.isFlooded()) return;
    const slow = this.stats.frameMs > 15 || this.stats.fps < 50;
    this.slowFor = slow ? this.slowFor + dt : Math.max(0, this.slowFor - dt * 0.5);
    if (this.slowFor > 2.5 && this.qualityLevel < 3) {
      this.slowFor = 0;
      this.qualityLevel++;
      const f = this.fluid;
      void f;
      console.info(`[aqua] quality step ${this.qualityLevel}`);
    }
  }

  // ---------------------------------------------------------------- debug

  debugState() {
    return {
      phase: this.phase,
      t: +this.phaseT.toFixed(2),
      particles: this.fluid.numParticles,
      bodies: this.world.bodies.length,
      released: this.world.bodies.filter((b) => b.released).length,
      stats: Object.fromEntries(Object.entries(this.stats).map(([k, v]) => [k, +(+v).toFixed(2)])),
      level: +this.fluid.levelAt(this.W / 2).toFixed(1),
      W: this.W,
      H: this.H,
    };
  }
}
