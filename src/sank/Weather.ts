import type { SankEngine } from './SankEngine';
import { currentTime, type Season } from './ambience';
import petalsUrl from '../assets/air/petals.webp';
import leavesUrl from '../assets/air/leaves.webp';
import seedsUrl from '../assets/air/seeds.webp';
import rainUrl from '../assets/air/rain.webp';

/**
 * The season's weather over the page, on a 2D canvas above the water:
 * spring petals and autumn leaves fall and float on the surface, rain falls
 * and pocks it, summer has motes of light and dandelion seeds in the air and
 * glints on the water. Petals, leaves, seeds and drops are Blender renders
 * (tools/blender/particles.py), played through their tumble as they fall.
 * Winter has none here: the Winter Edition brings its own snow.
 * Content px, y down (the engine's water is y up: H - levelAt(x)).
 */
interface P {
  kind: 'petal' | 'leaf' | 'rain' | 'mote' | 'glint' | 'seed';
  /** which colour row of the rendered sprites */
  v: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  color: string;
  ph: number;
  life: number;
  max: number;
  /** seconds spent floating on the surface (petals, leaves) */
  afloat: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** how long a rain ring spreads, seconds */
const RING = 0.8;
const PETALS = ['255,196,214', '255,214,226', '250,178,200', '255,232,238'];
const LEAVES = ['#d9622b', '#e8a23a', '#b8401f', '#c97a2a', '#9e3d1c'];
/** the rendered sprites: rows of colours, AIR_FRAMES frames of a tumble across */
const AIR_FRAMES = 16;
const sprite = (url: string) => Object.assign(new Image(), { src: url });
const AIR = { petal: sprite(petalsUrl), leaf: sprite(leavesUrl), seed: sprite(seedsUrl), rain: sprite(rainUrl) };
const loaded = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;
/** the frame of a tumble for an angle */
const frameOf = (a: number) => Math.floor(((((a / (Math.PI * 2)) % 1) + 1) % 1) * AIR_FRAMES) % AIR_FRAMES;
/** the light on the air's bits by the time of day (their renders are lit by day) */
const TINT = { morning: 'rgba(255,186,140,0.10)', day: '', evening: 'rgba(255,120,60,0.16)', night: 'rgba(6,10,24,0.55)' } as const;
/** new particles a second, and the most alive at once */
const RATE: Record<Season, [string, number, number][]> = {
  spring: [['petal', 5, 70]],
  autumn: [['leaf', 3, 45]],
  rainy: [['rain', 260, 400]],
  summer: [['mote', 9, 80], ['glint', 12, 34], ['seed', 0.7, 9]],
  winter: [],
};

export class Weather {
  private ps: P[] = [];
  /** rain rings spreading on the surface: x, and seconds since the drop */
  private rings: { x: number; life: number }[] = [];
  private gust = 0;
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private t = 0;
  private acc: Record<string, number> = {};
  private w = 0;
  private h = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private engine: SankEngine,
    private season: Season,
  ) {
    this.ctx = canvas.getContext('2d')!;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
      this.last = now;
      this.update(dt);
      this.draw();
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** a new season from the menu: the old weather clears at once */
  setSeason(season: Season) {
    this.season = season;
    this.ps = [];
    this.rings = [];
  }

  dispose() {
    cancelAnimationFrame(this.raf);
  }

  /** the water's surface at x, content px from the top */
  private surface(x: number) {
    return this.engine.H - this.engine.fluid.levelAt(Math.min(this.engine.W - 1, Math.max(0, x)));
  }

  private spawn(kind: P['kind']) {
    const W = this.engine.W;
    const p: P = { kind, v: 0, x: rand(-40, W + 40), y: -20, vx: 0, vy: 0, rot: rand(0, 6.28), vr: rand(-2, 2), size: 1, color: '', ph: rand(0, 6.28), life: 0, max: 30, afloat: 0 };
    if (kind === 'petal') {
      const i = Math.floor(Math.random() * PETALS.length);
      Object.assign(p, { vy: rand(28, 55), vx: rand(10, 35), size: rand(5, 9), color: PETALS[i], v: i % 3 });
    }
    if (kind === 'leaf') {
      const i = Math.floor(Math.random() * LEAVES.length);
      Object.assign(p, { vy: rand(40, 75), vx: rand(-15, 25), size: rand(9, 15), color: LEAVES[i], vr: rand(-3, 3), v: i });
    }
    // a dandelion seed riding the breeze in from one side, high over the water
    if (kind === 'seed') {
      const fromLeft = Math.random() < 0.6;
      Object.assign(p, { x: fromLeft ? -30 : W + 30, y: rand(0.08, 0.5) * this.surface(W / 2), vx: (fromLeft ? 1 : -1) * rand(22, 48), vy: rand(-4, 6), size: rand(11, 16), vr: rand(-0.8, 0.8), max: 60 });
    }
    if (kind === 'rain') Object.assign(p, { y: rand(-60, 0), vy: rand(1100, 1450), vx: -110, size: rand(12, 24) });
    if (kind === 'mote') Object.assign(p, { y: rand(0, this.surface(p.x) - 20), vy: rand(-14, -4), vx: rand(-6, 6), size: rand(2.2, 4.5), max: rand(5, 9) });
    if (kind === 'glint') Object.assign(p, { x: rand(0, W), size: rand(4, 9), max: rand(0.5, 0.9) });
    if (kind === 'glint') p.y = this.surface(p.x) + rand(0, 4);
    this.ps.push(p);
  }

  private update(dt: number) {
    const e = this.engine;
    const W = e.W;
    this.t += dt;
    // frozen over: the weather waits for the thaw
    const iced = !!e.winter?.active;
    for (const [kind, rate, cap] of RATE[this.season]) {
      this.acc[kind] = (this.acc[kind] ?? 0) + rate * dt;
      const alive = this.ps.reduce((n, p) => n + (p.kind === kind ? 1 : 0), 0);
      for (; this.acc[kind] >= 1; this.acc[kind]--) if (!iced && alive < cap) this.spawn(kind as P['kind']);
    }
    // rain: the rings spread and fade, and gusts keep the surface choppy
    for (const r of this.rings) r.life += dt;
    this.rings = this.rings.filter((r) => r.life < RING);
    if (this.season === 'rainy' && !iced) {
      this.gust -= dt;
      if (this.gust <= 0) {
        this.gust = rand(0.25, 0.6);
        const x = rand(0, W);
        e.fluid.stir(x, e.H - this.surface(x) - 14, 46, rand(-150, 150), -60, 0.12);
      }
    }
    for (const p of this.ps) {
      p.life += dt;
      const sy = this.surface(p.x);
      if (p.kind === 'rain') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y >= sy) {
          p.life = p.max;
          // a drop pocks the surface (content y up for the water)
          if (Math.random() < 0.3) e.fx.splash(p.x, e.H - sy, 2, 140, 4);
          if (Math.random() < 0.25) e.fluid.stir(p.x, e.H - sy - 6, 16, 0, -220, 0.18);
          if (Math.random() < 0.45 && this.rings.length < 140) this.rings.push({ x: p.x, life: 0 });
        }
        continue;
      }
      if (p.kind === 'seed') {
        p.x += (p.vx + Math.sin(this.t * 0.7 + p.ph) * 12) * dt;
        p.y += (p.vy + Math.sin(this.t * 1.1 + p.ph * 2) * 9) * dt;
        p.y = Math.min(p.y, sy - 30);
        p.rot += p.vr * dt;
        continue;
      }
      if (p.kind === 'petal' || p.kind === 'leaf') {
        if (p.afloat > 0 || p.y >= sy) {
          // floating: ride the surface, drift, then fade away
          if (p.afloat === 0) e.fluid.stir(p.x, e.H - sy - 4, 10, 0, -40, 0.04);
          p.afloat += dt;
          p.y = sy - 1;
          p.x += Math.sin(this.t * 0.4 + p.ph) * 6 * dt;
          p.rot += p.vr * 0.05 * dt;
          if (p.afloat > 9) p.life = p.max;
        } else {
          p.x += (p.vx + Math.sin(this.t * 1.3 + p.ph) * 30) * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
        }
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.ps = this.ps.filter((p) => p.life < p.max && p.x > -60 && p.x < W + 60);
  }

  private draw() {
    const e = this.engine;
    const pr = Math.min(2, devicePixelRatio || 1);
    if (this.w !== e.W || this.h !== e.H) {
      this.w = e.W;
      this.h = e.H;
      this.canvas.width = Math.ceil(e.W * pr);
      this.canvas.height = Math.ceil(e.H * pr);
      this.canvas.style.width = `${e.W}px`;
      this.canvas.style.height = `${e.H}px`;
    }
    const c = this.ctx;
    c.setTransform(pr, 0, 0, pr, 0, 0);
    c.clearRect(0, 0, e.W, e.H);
    // a ring where each drop fell, riding the waves (seen at a slant: flat ellipses)
    c.lineWidth = 1;
    for (const r of this.rings) {
      const f = r.life / RING;
      const rx = 3 + f * 24;
      c.strokeStyle = `rgba(220,236,246,${(1 - f) * 0.6})`;
      c.beginPath();
      c.ellipse(r.x, this.surface(r.x) - 5, rx, rx * 0.28, 0, 0, Math.PI * 2);
      c.stroke();
    }
    for (const p of this.ps) {
      const fade = p.afloat > 6 ? Math.max(0, 1 - (p.afloat - 6) / 3) : 1;
      const art = p.kind === 'petal' || p.kind === 'leaf' || p.kind === 'seed' || p.kind === 'rain' ? AIR[p.kind] : null;
      if (art && loaded(art)) {
        // the rendered bit: the frame of its tumble (lying flat once afloat), turned as it goes
        const fs = art.naturalHeight / (p.kind === 'leaf' ? 5 : p.kind === 'petal' ? 3 : 1);
        c.save();
        c.translate(p.x, p.y);
        c.globalAlpha = fade * (p.kind === 'rain' ? 0.75 : 1);
        if (p.kind === 'rain') {
          // a streak along its fall (one of four drops)
          const len = p.size * 1.7;
          c.rotate(-Math.atan2(p.vx, p.vy));
          c.drawImage(art, (Math.floor(p.ph) % 4) * fs, 0, fs, fs, -len * 0.3, -len, len * 0.6, len);
        } else {
          const f = p.afloat ? 0 : frameOf(p.rot * (p.kind === 'seed' ? 1 : 0.8) + p.ph);
          const d = p.size * (p.kind === 'seed' ? 2.4 : 2.7);
          c.rotate(p.kind === 'seed' ? Math.sin(p.rot) * 0.25 : p.rot * 0.35);
          if (p.afloat) c.scale(1, 0.45);
          c.drawImage(art, f * fs, p.v * fs, fs, fs, -d / 2, -d / 2, d, d);
        }
        c.restore();
      } else if (p.kind === 'rain') {
        c.strokeStyle = 'rgba(205,220,235,0.42)';
        c.lineWidth = 1.1;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - (p.vx / p.vy) * p.size, p.y - p.size);
        c.stroke();
      } else if (p.kind === 'seed') {
        continue;
      } else if (p.kind === 'petal') {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.scale(1, p.afloat ? 0.45 : 0.35 + 0.65 * Math.abs(Math.cos(p.rot * 1.3)));
        c.fillStyle = `rgba(${p.color},${0.92 * fade})`;
        c.beginPath();
        c.ellipse(0, 0, p.size, p.size * 0.62, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      } else if (p.kind === 'leaf') {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.scale(1, p.afloat ? 0.5 : 0.3 + 0.7 * Math.abs(Math.cos(p.rot)));
        c.globalAlpha = fade;
        c.fillStyle = p.color;
        const s = p.size;
        c.beginPath();
        c.moveTo(-s, 0);
        c.quadraticCurveTo(0, -s * 0.75, s, 0);
        c.quadraticCurveTo(0, s * 0.75, -s, 0);
        c.fill();
        c.strokeStyle = 'rgba(90,40,15,0.5)';
        c.lineWidth = 0.8;
        c.beginPath();
        c.moveTo(-s * 1.2, 0);
        c.lineTo(s * 0.9, 0);
        c.stroke();
        c.restore();
      } else {
        // a mote of light, or a glint on the water: both twinkle in and out
        const k = Math.sin((p.life / p.max) * Math.PI);
        const a = (p.kind === 'glint' ? 1 : 0.85) * k * (0.7 + 0.3 * Math.sin(this.t * 6 + p.ph));
        const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.5);
        g.addColorStop(0, `rgba(255,246,214,${a})`);
        g.addColorStop(1, 'rgba(255,246,214,0)');
        c.fillStyle = g;
        c.fillRect(p.x - p.size * 2.5, p.y - p.size * 2.5, p.size * 5, p.size * 5);
      }
    }
    // the hour's light on all of it (only where something is drawn)
    const tint = TINT[currentTime()];
    if (tint && this.ps.length) {
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = tint;
      c.fillRect(0, 0, e.W, e.H);
      c.globalCompositeOperation = 'source-over';
    }
  }
}
