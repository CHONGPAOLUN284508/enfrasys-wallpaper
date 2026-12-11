import { bendPlane, moveRig, rig, type Rig } from './joints';
import * as THREE from 'three';
import type { EcoContext } from '../engine/eco/Ecosystem';
import { currentTime, currentSeason, scene } from './ambience';
import * as L from './reefLife';
import type { WinterView } from './Reef';
import SHEETS from '../assets/critters/manifest.json';

/**
 * The reef's bigger characters, beside Reef's jellies, seahorses and polar
 * animals:
 * - visitors cruise through now and then (a turtle, rays, a dolphin, a
 *   humpback; orcas, belugas and narwhals in winter while the water is open)
 * - drifters live in the water (pufferfish puff up, an octopus blanches,
 *   inks and jets off, a squid and a cuttlefish flash and dart backwards)
 * - the seabed has a stingray that lifts off the sand, a moray in the rock,
 *   garden eels that duck into their burrows, lobsters that tail-flip,
 *   hermit crabs that hide in their shells, urchins, sea slugs, shrimp and
 *   clownfish that dive into their anemone
 * - in winter a polar bear and an arctic fox walk out onto the ice
 * - birds fly over the water, dive for fish and splash, and flee a hand
 * Everything is carried by the water, startles and flees, shivers as the
 * water freezes and stops dead when it has frozen.
 *
 * Content px, y up; sizes are drawn px at k = 1.
 */
type Role = 'visitor' | 'drift' | 'bed' | 'ice' | 'bird';

/** drawn width, height at k = 1 (the painter's design box, scaled) */
const SIZE = {
  turtle: [150, 92],
  manta: [230, 125],
  eagle: [170, 92],
  dolphin: [210, 95],
  humpback: [420, 168],
  orca: [330, 132],
  beluga: [260, 104],
  narwhal: [280, 112],
  puffer: [64, 64],
  octopus: [110, 118],
  squid: [120, 52],
  cuttle: [100, 44],
  nautilus: [66, 60],
  sting: [150, 81],
  moray: [190, 69],
  garden: [22, 66],
  lobster: [96, 42],
  blueLobster: [90, 40],
  shrimp: [44, 28],
  hermit: [46, 40],
  urchin: [46, 40],
  purpleUrchin: [40, 34],
  nudiA: [54, 24],
  nudiB: [46, 20],
  clown: [38, 23],
  bear: [170, 104],
  fox: [90, 57],
  gull: [107, 131],
  tern: [83, 109],
  albatross: [185, 174],
  pelican: [146, 120],
  puffin: [60, 45],
  kingfisher: [59, 61],
  cormorant: [100, 100],
  owl: [130, 164],
  goose: [120, 138],
} as const;
type Look = keyof typeof SIZE;

const BIRDS: Partial<Record<Look, L.BirdLook>> = {
  gull: { body: '#f4f6f8', back: '#b8c2cc', wing: '#c4ccd4', tip: '#222', head: '#ffffff', bill: '#f2c230', billLen: 12, span: 1.3 },
  tern: { body: '#f8f9fa', back: '#d4dae0', wing: '#dde2e7', tip: '#555', head: '#1a1a1a', bill: '#e8452a', billLen: 14, span: 1.25, fork: true },
  albatross: { body: '#ffffff', back: '#3a3a3a', wing: '#3e3e40', tip: '#222', head: '#ffffff', bill: '#f0c8a0', billLen: 16, span: 1.8 },
  pelican: { body: '#f0ede6', back: '#d8d2c6', wing: '#e4dfd4', tip: '#2a2a2a', head: '#f6f2e8', bill: '#f2b84a', billLen: 30, span: 1.5, pouch: true, neck: 1.1 },
  puffin: { body: '#ffffff', back: '#151515', wing: '#1c1c1c', tip: '#101010', head: '#e8e8e8', bill: '#f26b1d', billLen: 10, span: 0.9 },
  kingfisher: { body: '#f07a2a', back: '#1f8fd0', wing: '#2a9ae0', tip: '#14608c', head: '#1f8fd0', bill: '#1a1a1a', billLen: 16, span: 0.9 },
  cormorant: { body: '#1a1d20', back: '#24282c', wing: '#2a2e33', tip: '#111', head: '#1a1d20', bill: '#c8a050', billLen: 14, span: 1.2, neck: 1.2 },
  owl: { body: '#ffffff', back: '#f2f2f0', wing: '#f4f4f2', tip: '#c8c8c0', head: '#ffffff', bill: '#2a2a2a', billLen: 5, span: 1.3, owl: true },
  goose: { body: '#ffffff', back: '#f4f4f4', wing: '#f6f6f6', tip: '#111', head: '#ffffff', bill: '#f08a9a', billLen: 12, span: 1.4, neck: 1.4 },
};
/** each kind drawn this much bigger than the reef's scale: the visitors and birds have to read from across the room */
const GROW: Record<Role, number> = { visitor: 1.8, drift: 1.4, bed: 1.35, ice: 1.3, bird: 1.9 };
const DIVERS: Look[] = ['gull', 'tern', 'pelican', 'kingfisher', 'cormorant'];
/** the animals modelled and animated in Blender (tools/blender/critters.py): each a grid of
 * frames (w × h px, cols across, row by row) for one cycle of its motion */
type SheetInfo = { frames: number; cols: number; rows: number; w: number; h: number };
export const SHEET_INFO = SHEETS as Record<string, SheetInfo>;
const SHEET_URLS = import.meta.glob('../assets/critters/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const sheetImages = new Map<string, HTMLImageElement>();
/** draw frame f (wrapped) of a look's sheet over the canvas; false while the sheet loads */
export function drawSheet(c: CanvasRenderingContext2D, W: number, H: number, look: string, f: number) {
  const info = SHEET_INFO[look];
  let img = sheetImages.get(look);
  if (!img) {
    img = new Image();
    img.src = SHEET_URLS[`../assets/critters/${look}.webp`] ?? '';
    sheetImages.set(look, img);
  }
  c.clearRect(0, 0, W, H);
  if (!img.complete || img.naturalWidth === 0) return false;
  const n = ((Math.floor(f) % info.frames) + info.frames) % info.frames;
  c.drawImage(img, (n % info.cols) * info.w, Math.floor(n / info.cols) * info.h, info.w, info.h, 0, 0, W, H);
  return true;
}
/** where a beat of `rate` × phase is, as a frame of an n-frame cycle */
const cycle = (phase: number, rate: number, n: number) => ((((phase * rate) / (Math.PI * 2)) % 1) + 1) % 1 * n;
const RAYS: Look[] = ['manta', 'eagle', 'sting'];
/** cruising speed, px/s at k = 1 */
const CRUISE: Partial<Record<Look, number>> = { turtle: 40, manta: 55, eagle: 70, dolphin: 150, humpback: 38, orca: 95, beluga: 60, narwhal: 65 };

/** the steepest a visitor climbs or dives (radians): big whales stay nearly level */
const PITCH: Partial<Record<Look, number>> = { humpback: 0.14, orca: 0.24, beluga: 0.2, narwhal: 0.2, dolphin: 0.36, turtle: 0.3, manta: 0.22, eagle: 0.26 };

interface Critter {
  role: Role;
  look: Look;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  /** where it lives, a fraction of the width */
  home: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  wait: number;
  phase: number;
  /** a fright: 1, fading to 0 */
  react: number;
  facing: number;
  seed: number;
  frame: number;
  alpha: number;
  /** per look: puffed, out of the burrow, hidden in the shell, jetting, lifted, sitting: 0 … 1 */
  a: number;
  /** per look: blanched (octopus, squid), diving (birds) */
  b: number;
  /** visitors: nose up (+) or down (-), radians; they swim along it */
  pitch: number;
  /** visitors, ice animals and birds come and go */
  on: boolean;
  /** one of the extras the menu's Sea life: Few leaves out */
  extra: boolean;
  /** its head, tail and flipper */
  rig: Rig;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const pickOf = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
/** canvas px per drawn px: the sprites are shown at up to twice their drawn size, so paint them that fine */
const S = Math.min(3, 2.2 * Math.max(1, Math.min(1.5, window.devicePixelRatio || 1)));
const PLANE = bendPlane();

export class Critters {
  list: Critter[] = [];
  private W = 1;
  private floor = 0;
  private k = 1;
  private clock = 0;
  private ink: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number };

  constructor(
    private fish: THREE.Group,
    private overlay: THREE.Scene,
    /** a splash at the water's surface (content px) */
    private splash: (x: number, y: number) => void,
  ) {
    const add = (role: Role, look: Look, home: number, extra = false) => this.add(role, look, home, extra);
    add('visitor', 'turtle', 0);
    add('visitor', 'dolphin', 0, true);
    add('drift', 'puffer', 0.3);
    add('drift', 'puffer', 0.66, true);
    add('drift', 'octopus', 0.42);
    add('drift', 'squid', 0.75);
    add('drift', 'cuttle', 0.22, true);
    add('drift', 'nautilus', 0.55);
    add('bed', 'sting', 0.34);
    add('bed', 'moray', 0.905);
    for (let i = 0; i < 5; i++) add('bed', 'garden', 0.565 + i * 0.016, i > 2);
    add('bed', 'lobster', 0.13);
    add('bed', 'blueLobster', 0.8, true);
    add('bed', 'hermit', 0.26);
    add('bed', 'hermit', 0.71, true);
    add('bed', 'urchin', 0.49);
    add('bed', 'purpleUrchin', 0.93, true);
    add('bed', 'nudiA', 0.4);
    add('bed', 'nudiB', 0.63, true);
    add('bed', 'shrimp', 0.47);
    add('bed', 'shrimp', 0.7, true);
    // clownfish live in the anemones (Reef's BED: 0.155, 0.46, 0.69)
    add('bed', 'clown', 0.155);
    add('bed', 'clown', 0.155);
    add('bed', 'clown', 0.69, true);
    add('ice', 'bear', 0.3);
    add('ice', 'fox', 0.7);
    for (let i = 0; i < 3; i++) add('bird', 'gull', 0);
    // the octopus's ink: one cloud, reused
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    L.paintInk(canvas.getContext('2d')!, 128, 128);
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
    const mesh = new THREE.Mesh(PLANE, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7.6;
    mesh.visible = false;
    fish.add(mesh);
    this.ink = { mesh, mat, life: 0 };
  }

  private add(role: Role, look: Look, home: number, extra: boolean) {
    const canvas = document.createElement('canvas');
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
    const mesh = new THREE.Mesh(PLANE, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = role === 'bed' ? 6.5 : role === 'visitor' ? 7.2 : 7.4;
    (role === 'ice' || role === 'bird' ? this.overlay : this.fish).add(mesh);
    const t: Critter = {
      role, look, canvas, ctx: canvas.getContext('2d')!, tex: new THREE.CanvasTexture(canvas), mesh, mat, home,
      x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, wait: rand(2, 14), phase: rand(0, 6), react: 0,
      facing: Math.random() < 0.5 ? 1 : -1, seed: Math.random(), frame: 0, alpha: 0,
      a: look === 'garden' || look === 'moray' ? 1 : 0, b: 0, pitch: 0,
      on: role === 'drift' || role === 'bed', extra, rig: rig(mat, look, SIZE[look][0], SIZE[look][1], true),
    };
    this.setLook(t, look);
    this.list.push(t);
  }

  /** a visitor or a bird changes into another animal: a new canvas of its size */
  private setLook(t: Critter, look: Look) {
    t.look = look;
    t.rig = rig(t.mat, look, SIZE[look][0], SIZE[look][1], true);
    const [w, h] = SIZE[look];
    t.canvas.width = Math.ceil(w * S);
    t.canvas.height = Math.ceil(h * S);
    // a texture cannot change size once uploaded
    t.tex.dispose();
    t.tex = new THREE.CanvasTexture(t.canvas);
    t.tex.anisotropy = 4;
    t.mat.map = t.tex;
    t.mat.needsUpdate = true;
    this.paint(t);
  }

  layout(W: number, H: number, floor: number, k: number) {
    const first = this.W === 1;
    const sx = W / this.W;
    this.W = W;
    this.floor = floor;
    this.k = k;
    for (const t of this.list) {
      if (!first) {
        t.x *= sx;
        t.tx *= sx;
        continue;
      }
      t.x = t.tx = t.home * W;
      t.y = t.ty = floor + rand(0.2, 0.5) * (H - floor) * 0.5;
      if (t.role === 'bed') t.ty = 0;
    }
  }

  /** an ink cloud at (x, y): an octopus, squid or cuttlefish in a hand */
  inkAt(x: number, y: number) {
    this.ink.mesh.position.set(x, y, 0);
    this.ink.life = 1;
  }

  /** something sudden at (x, y): everything near it takes fright */
  startle(x: number, y: number, strength: number) {
    for (const t of this.list) {
      if (!t.on) continue;
      if (Math.hypot(t.x - x, t.y - y) < 320 * strength) this.spook(t, t.x >= x ? 1 : -1, y);
    }
  }

  private spook(t: Critter, away: number, fromY: number) {
    const k = this.k;
    const fresh = t.react < 0.5;
    t.react = 1;
    switch (t.look) {
      case 'puffer':
        t.wait = rand(3, 5);
        break;
      case 'octopus':
        if (fresh && t.a < 0.2) {
          // blanch, ink, and jet off
          t.a = 1;
          t.b = 1;
          t.vx = away * 320 * k;
          t.vy = 240 * k;
          this.ink.mesh.position.set(t.x, t.y, 0);
          this.ink.life = 1;
        }
        break;
      case 'squid':
      case 'cuttle':
      case 'nautilus':
        // jet backwards, away
        t.b = 1;
        t.vx = away * (t.look === 'nautilus' ? 120 : 360) * k;
        t.vy += (t.y >= fromY ? 1 : -1) * 80 * k;
        t.facing = -away;
        break;
      case 'sting':
        t.a = Math.max(t.a, 0.01);
        t.vx = away * 200 * k;
        t.facing = away;
        t.wait = rand(2.5, 4);
        break;
      case 'moray':
      case 'garden':
      case 'hermit':
        t.b = rand(2.5, 5);
        break;
      case 'lobster':
      case 'blueLobster':
      case 'shrimp':
        // a flick of the tail: backwards, fast
        if (fresh) {
          t.vx = -t.facing * (t.look === 'shrimp' ? 260 : 460) * k;
          t.vy = 140 * k;
        }
        break;
      case 'bear':
      case 'fox':
        t.tx = clamp(t.x + away * rand(260, 420) * k, 50, this.W - 50);
        t.a = 0;
        if (t.look === 'fox') t.vy = 220 * k;
        break;
      default:
        if (t.role === 'visitor') t.ty += (t.y >= fromY ? 1 : -1) * 140 * k;
        else if (t.role === 'bird') t.vy += (t.y >= fromY ? 1 : -1) * 160 * k;
    }
  }

  update(dt: number, c: EcoContext, pace: number, reveal: number, real: number, w: WinterView | null) {
    this.clock += real;
    const k = this.k;
    const p = c.pointer;
    const v = { x: 0, y: 0 };
    const cold = !!w && w.active && w.phase !== 'thawing';
    const fz = cold && w!.phase !== 'breaking' && w!.phase !== 'broken' ? w!.freeze : 0;
    const iceUp = cold && w!.freeze > 0.55 && (w!.phase === 'freezing' || w!.phase === 'frozen');
    const night = currentTime() === 'night';
    const birdsWanted = !scene.birds ? 0 : night ? 1 : currentSeason() === 'rainy' ? 2 : 3;
    let birdSlot = 0;
    // ink fades and spreads
    const ink = this.ink;
    ink.life = Math.max(0, ink.life - dt * 0.35);
    ink.mesh.visible = ink.life > 0;
    ink.mat.opacity = ink.life * 0.8 * reveal;
    ink.mesh.scale.setScalar((60 + (1 - ink.life) * 140) * k);
    for (const t of this.list) {
      const m = t.mesh;
      const [w0, h0] = SIZE[t.look];
      const tw = w0 * k * GROW[t.role];
      const th = h0 * k * GROW[t.role];
      const lv = c.fluid.levelAt(clamp(t.x, 0, c.W - 1));
      const level = Math.max(lv, this.floor + 60 * k);
      // the extras the menu's Sea life: Few leaves out, and the birds beyond how many the sky has now
      const hidden = (t.extra && scene.life === 0) || (t.role === 'bird' && birdSlot++ >= birdsWanted);
      // a hand close by
      const near = p.inside && t.on && Math.hypot(p.x - t.x, p.y - t.y) < Math.max(80, Math.max(tw, th) * 0.7);
      if (near && t.react < 0.5) this.spook(t, t.x >= p.x ? 1 : -1, p.y);
      t.react = Math.max(0, t.react - dt * 0.5);
      t.phase += dt * pace;
      let rot = 0;
      let sx = tw;
      let sy = th;
      let repaint = 3;
      if (t.role === 'visitor') {
        if (!t.on) {
          t.wait -= dt;
          if (hidden || fz >= 0.3 || t.wait > 0) {
            m.visible = false;
            continue;
          }
          const others = this.list.filter((o) => o.role === 'visitor' && o.on).map((o) => o.look);
          const pool: Look[] = cold ? ['orca', 'beluga', 'narwhal', 'orca', 'beluga', 'narwhal', 'humpback'] : ['turtle', 'turtle', 'manta', 'eagle', 'dolphin', 'humpback', 'eagle'];
          this.setLook(t, pickOf(pool.filter((l) => !others.includes(l))));
          const [nw] = SIZE[t.look];
          t.facing = Math.random() < 0.5 ? 1 : -1;
          t.x = t.facing > 0 ? -nw * k * GROW.visitor * 0.6 : c.W + nw * k * GROW.visitor * 0.6;
          t.y = t.ty = this.floor + rand(0.35, 0.7) * (level - this.floor);
          t.vx = t.facing * (CRUISE[t.look] ?? 60) * k;
          t.vy = 0;
          t.pitch = 0;
          t.alpha = 0;
          t.on = true;
          continue;
        }
        // swim along the body: speed eases to cruise (faster when frightened), the nose turns slowly
        // up or down toward the depth it wants, and the body moves the way the nose points
        const cruise = (CRUISE[t.look] ?? 60) * k;
        const maxP = PITCH[t.look] ?? 0.25;
        const lo = this.floor + th * 0.5;
        const hi = Math.max(lo, level - th * 0.45);
        t.ty += Math.sin(t.phase * 0.35 + t.seed * 9) * 10 * k * dt;
        t.ty = clamp(t.ty, lo + th * 0.3, Math.max(lo + th * 0.3, hi - th * 0.3));
        let s = Math.hypot(t.vx, t.vy);
        s += (cruise * (1 + t.react * 1.6) - s) * dt * 0.8;
        const want = clamp(Math.atan2((t.ty - t.y) * 0.5, cruise), -maxP, maxP);
        t.pitch += clamp(want - t.pitch, -maxP * dt, maxP * dt);
        t.vx = t.facing * s * Math.cos(t.pitch);
        t.vy = s * Math.sin(t.pitch);
        // the water pushes small animals about; a whale hardly notices
        const push = clamp(50 / w0, 0.06, 0.3);
        c.fluid.velocityAt(clamp(t.x, 0, c.W - 1), clamp(t.y, 0, c.H - 1), v);
        t.x += (t.vx + v.x * push) * dt;
        t.y = clamp(t.y + (t.vy + v.y * push) * dt, lo, hi);
        // flukes and flippers beat faster when it hurries
        t.phase += dt * pace * clamp(s / cruise - 1, -0.4, 1.5);
        if (t.x < -tw || t.x > c.W + tw) {
          t.on = false;
          t.wait = rand(5, 16);
        }
        rot = t.pitch * t.facing;
        repaint = 2;
      } else if (t.role === 'drift') {
        this.drift(t, dt, c, level, th, v);
        rot = t.look === 'octopus' ? clamp(-t.vx * 0.002, -0.5, 0.5) : clamp(Math.atan2(t.vy, Math.abs(t.vx) + 40), -0.35, 0.35) * t.facing * 0.6;
        if (t.look === 'puffer') {
          sx = sy = tw * (1 + t.a * 0.5);
        }
        repaint = t.look === 'puffer' ? 2 : 3;
      } else if (t.role === 'bed') {
        const r = this.bed(t, dt, c, level, tw, th, v);
        rot = r.rot;
        sx = r.sx;
        sy = r.sy;
        repaint = r.repaint;
      } else if (t.role === 'ice') {
        if (!this.ice(t, real, c, iceUp, level, th)) {
          m.visible = false;
          continue;
        }
        repaint = 3;
      } else {
        if (!this.bird(t, real, c, !hidden, cold, fz, level, th)) {
          m.visible = false;
          continue;
        }
        rot = clamp(Math.atan2(t.vy, Math.abs(t.vx) + 30), -1.1, 0.7) * t.facing;
        repaint = 2;
      }
      // fade in, or out for the extras the menu has left out
      t.alpha += ((hidden ? 0 : 1) - t.alpha) * Math.min(1, real * 2);
      if (t.alpha < 0.01 && hidden) {
        m.visible = false;
        continue;
      }
      if (t.frame++ % repaint === 0) this.paint(t);
      // painted rays are drawn from above: turned to swim along, seen edge-on at a slant
      // (the rendered ones are already seen from the side and a little above)
      if (RAYS.includes(t.look) && !SHEET_INFO[t.look]) {
        const slant = t.look === 'sting' ? 0.32 + t.a * 0.25 : 0.5;
        m.rotation.z = -t.facing * (Math.PI / 2) + rot;
        m.scale.set(sx * slant, sy, 1);
      } else {
        m.rotation.z = rot;
        m.scale.set(sx * t.facing, sy, 1);
      }
      // the head watches a hand close by or looks about, leads a climb (a bird holds it level); the tail and flippers beat
      const hj = t.rig.spec.head;
      const look = near && hj ? Math.atan2(p.y - (t.y + hj[1] * sy), Math.max(20 * k, (p.x - t.x) * t.facing - hj[0] * sx)) : NaN;
      const lead = t.role === 'bird' ? -rot * t.facing * 0.7 : t.role === 'visitor' ? clamp(Math.atan2(t.vy, Math.abs(t.vx) + 20 * k) - t.pitch, -0.2, 0.2) : 0;
      moveRig(t.rig, real, { look, fright: t.react, held: !!m.userData.held, speed: Math.min(1.5, Math.hypot(t.vx, t.vy) / (60 * k)), lead });
      m.position.set(t.x, t.y, 0);
      // the cold: frosted pale and shivering under the closing ice (not the polar animals or the birds)
      if (t.role !== 'ice' && t.role !== 'bird') {
        t.mat.color.setRGB(1 - 0.3 * fz, 1 - 0.12 * fz, 1);
        const shiver = (fz > 0.02 && fz < 0.98 ? 1.2 : 0) + t.react * fz * 4;
        if (shiver > 0) m.position.x += Math.sin(this.clock * 43 + t.seed * 50) * shiver * k;
      }
      t.mat.opacity = t.alpha * reveal;
      m.visible = reveal > 0.01;
    }
  }

  /** the pufferfish, octopus, squid, cuttlefish and nautilus */
  private drift(t: Critter, dt: number, c: EcoContext, level: number, th: number, v: { x: number; y: number }) {
    const k = this.k;
    t.wait -= dt;
    t.b = Math.max(0, t.b - dt * 0.5);
    c.fluid.velocityAt(clamp(t.x, 0, c.W - 1), clamp(t.y, 0, c.H - 1), v);
    const lo = this.floor + th * 0.5;
    const hi = Math.max(lo, level - th * 0.6);
    if (t.look === 'octopus') {
      // crawls about the seabed; after a jet it sinks back down
      t.a = Math.max(0, t.a - dt * 0.9);
      if (t.wait <= 0) {
        t.tx = clamp(t.home * c.W + rand(-160, 160) * k, 60, c.W - 60);
        t.wait = rand(5, 10);
      }
      const ground = this.floor + th * 0.42;
      t.vx += (clamp((t.tx - t.x) * 0.4, -18 * k, 18 * k) - t.vx) * dt * (t.a > 0.1 ? 0.6 : 2);
      t.vy -= 160 * k * dt;
      t.x += (t.vx + v.x * 0.3) * dt;
      t.y += (t.vy + v.y * 0.3) * dt;
      if (t.y < ground) {
        t.y = ground;
        t.vy = 0;
      }
      t.y = Math.min(t.y, hi);
      t.x = clamp(t.x, 40, c.W - 40);
      return;
    }
    if (t.look === 'puffer') {
      // puffed up for a while after a fright, then slowly back down
      t.a += ((t.react > 0.05 && t.wait > 0 ? 1 : 0) - t.a) * Math.min(1, dt * (t.react > 0.05 ? 5 : 0.6));
    }
    if (t.wait <= 0 && t.react < 0.1) {
      t.tx = clamp(t.home * c.W + rand(-260, 260) * k, 40, c.W - 40);
      t.ty = lo + rand(0.1, 0.8) * (hi - lo);
      t.wait = rand(4, 9);
    }
    const sp = (t.look === 'puffer' ? 22 * (1 - t.a * 0.7) : t.look === 'nautilus' ? 14 : 26) * k;
    const dx = t.tx - t.x;
    const dy = t.ty - t.y;
    const dl = Math.hypot(dx, dy) || 1;
    t.vx += ((dx / dl) * Math.min(sp, dl) - t.vx) * dt * (t.b > 0.4 ? 0.4 : 1.2);
    t.vy += ((dy / dl) * Math.min(sp, dl) * 0.6 - t.vy) * dt * 1.2;
    // a puffed-up puffer is a ball the water pushes about
    const carry = t.look === 'puffer' ? 0.5 + t.a * 0.5 : 0.5;
    t.x += (t.vx + v.x * carry) * dt;
    t.y += (t.vy + v.y * carry + (t.look === 'nautilus' ? Math.sin(t.phase * 0.4 + t.seed * 6) * 8 * k : 0)) * dt;
    t.x = clamp(t.x, 30, c.W - 30);
    t.y = clamp(t.y, lo, hi);
    // they face the way they swim (a squid jetting backwards keeps facing the hand)
    if (t.b < 0.3 && Math.abs(t.vx) > 4) t.facing = t.vx > 0 ? 1 : -1;
  }

  /** the seabed: stingray, moray, garden eels, lobsters, hermit crabs, urchins, sea slugs, shrimp, clownfish */
  private bed(t: Critter, dt: number, c: EcoContext, level: number, tw: number, th: number, v: { x: number; y: number }) {
    const k = this.k;
    const f = this.floor;
    t.wait -= dt;
    t.b = Math.max(0, t.b - dt);
    let rot = 0;
    let sx = tw;
    let sy = th;
    let repaint = 4;
    c.fluid.velocityAt(clamp(t.x, 0, c.W - 1), f + th, v);
    // crawlers: wander along the sand, nudged by the water running over it
    const crawl = (speed: number, reach: number) => {
      if (t.wait <= 0) {
        t.tx = clamp(t.home * c.W + rand(-reach, reach) * k, 30, c.W - 30);
        t.wait = rand(4, 10);
      }
      const want = clamp((t.tx - t.x) * 0.5, -speed * k, speed * k);
      t.vx += (want - t.vx) * dt * 2;
      t.x = clamp(t.x + (t.vx + v.x * 0.05) * dt, 20, c.W - 20);
      if (Math.abs(want) > 2) t.facing = want > 0 ? 1 : -1;
    };
    switch (t.look) {
      case 'sting': {
        // lies flat on the sand; startled, it lifts off, glides away and settles
        const up = t.wait > 0 && t.a > 0;
        t.a += ((up ? 1 : 0) - t.a) * Math.min(1, dt * (up ? 3 : 0.8));
        t.vx *= 1 - dt * (up ? 0.3 : 2);
        t.x = clamp(t.x + (t.vx + v.x * 0.1) * dt, 60, c.W - 60);
        t.y = f + tw * (0.32 + t.a * 0.25) * 0.3 + t.a * 70 * k;
        repaint = t.a > 0.02 ? 2 : 8;
        break;
      }
      case 'moray': {
        // leans out of its rock, breathing; a hand sends it back in
        const want = t.b > 0 ? 0 : 0.6 + 0.35 * Math.sin(t.phase * 0.2 + t.seed * 6);
        t.a += (want - t.a) * Math.min(1, dt * (want < t.a ? 6 : 0.7));
        t.x = t.home * c.W - tw * 0.32;
        t.y = f + th * 0.55;
        t.facing = 1;
        repaint = 3;
        break;
      }
      case 'garden': {
        // stands out of its burrow, swaying with the water; ducks in at a fright
        const want = t.b > 0 ? 0 : 0.92;
        t.a += (want - t.a) * Math.min(1, dt * (want < t.a ? 9 : 0.5));
        t.x = t.home * c.W;
        t.y = f + th * 0.5 - 4 * k;
        t.facing = 1;
        repaint = 3;
        break;
      }
      case 'lobster':
      case 'blueLobster':
      case 'shrimp': {
        // walks; a fright flicks it backwards off the sand
        if (Math.abs(t.vx) > 120 * k) {
          t.x = clamp(t.x + t.vx * dt, 20, c.W - 20);
          t.vx *= 1 - dt * 3;
        } else crawl(t.look === 'shrimp' ? 16 : 12, t.look === 'shrimp' ? 70 : 220);
        t.vy -= 600 * k * dt;
        t.ty = Math.max(0, t.ty + t.vy * dt);
        if (t.ty === 0) t.vy = 0;
        t.y = f + th * 0.42 + t.ty;
        rot = t.ty > 0 ? -0.2 * t.facing : 0;
        repaint = 3;
        break;
      }
      case 'hermit': {
        // hides in its shell at a fright, then walks on
        const hide = t.b > 0 ? 1 : 0;
        t.a += (hide - t.a) * Math.min(1, dt * (hide ? 8 : 1));
        if (t.a < 0.5) crawl(9, 180);
        t.y = f + th * 0.42;
        repaint = 3;
        break;
      }
      case 'urchin':
      case 'purpleUrchin': {
        // creeps; bristles at a hand
        t.a = t.react;
        crawl(2, 60);
        t.y = f + th * 0.38;
        repaint = t.a > 0.05 ? 2 : 6;
        break;
      }
      case 'nudiA':
      case 'nudiB': {
        // glides along; pulls itself short at a touch
        if (t.react < 0.3) crawl(5, 160);
        t.y = f + th * 0.4;
        sx = tw * (1 - t.react * 0.25);
        sy = th * (1 + t.react * 0.15);
        repaint = 4;
        break;
      }
      case 'clown': {
        // hovers over its anemone; at a fright dives into it
        const ax = t.home * c.W;
        const hide = t.react > 0.3;
        t.tx = ax + Math.sin(t.phase * 0.6 + t.seed * 9) * 40 * k;
        t.ty = f + (hide ? 40 : 95 + Math.sin(t.phase * 0.9 + t.seed * 5) * 25) * k;
        t.vx += ((t.tx - t.x) * 1.4 - t.vx) * dt * (hide ? 6 : 2);
        t.vy += ((t.ty - t.y) * 1.4 - t.vy) * dt * (hide ? 6 : 2);
        t.x += (t.vx + v.x * 0.3) * dt;
        t.y += (t.vy + v.y * 0.3) * dt;
        if (Math.abs(t.vx) > 4) t.facing = t.vx > 0 ? 1 : -1;
        rot = Math.sin(t.phase * (hide ? 18 : 5)) * 0.08;
        repaint = 30;
        break;
      }
    }
    return { rot, sx, sy, repaint };
  }

  /** the polar bear and the arctic fox, out on the ice; false while they are away */
  private ice(t: Critter, dt: number, c: EcoContext, iceUp: boolean, level: number, th: number) {
    const k = this.k;
    if (!t.on) {
      if (!iceUp) return false;
      t.on = true;
      t.facing = t.home < 0.5 ? 1 : -1;
      // from just out of sight, so it walks in rather than appearing at the edge
      const off = SIZE[t.look][0] * k * GROW.ice * 0.5 + 30 * k;
      t.x = t.facing > 0 ? -off : c.W + off;
      t.tx = t.home * c.W;
      t.alpha = 0;
      t.vy = 0;
      t.ty = 0;
    }
    t.wait -= dt;
    if (!iceUp) t.tx = t.x < c.W / 2 ? -300 * k : c.W + 300 * k;
    else if (t.wait <= 0) {
      t.tx = clamp(t.x + rand(-280, 280) * k, 60, c.W - 60);
      t.wait = rand(3, 8);
      // the bear sits down a while now and then
      if (t.look === 'bear') t.a = Math.random() < 0.4 ? 0.01 : 0;
    }
    const run = t.react > 0.1 || !iceUp;
    const sp = (t.look === 'fox' ? (run ? 260 : 60) : run ? 170 : 34) * k;
    const dx = t.tx - t.x;
    const sitting = t.look === 'bear' && t.a > 0 && Math.abs(dx) < 20;
    t.a = sitting ? Math.min(1, t.a + dt) : Math.max(0, t.a - dt * 3);
    t.vx += (clamp(dx * 2, -sp, sp) - t.vx) * dt * 3;
    t.x += t.vx * dt;
    if (Math.abs(t.vx) > 6) t.facing = t.vx > 0 ? 1 : -1;
    t.phase += (Math.abs(t.vx) / (20 * k)) * dt;
    // a pounce (the fox, startled), back onto the ice
    t.vy -= 900 * k * dt;
    t.ty = Math.max(0, t.ty + t.vy * dt);
    if (t.ty === 0) t.vy = 0;
    t.y = level + th * 0.5 - 4 * k + t.ty;
    if (!iceUp && (t.x < -200 * k || t.x > c.W + 200 * k)) {
      t.on = false;
      return false;
    }
    return true;
  }

  /** a bird; false while it is away */
  private bird(t: Critter, dt: number, c: EcoContext, wanted: boolean, cold: boolean, fz: number, level: number, th: number) {
    const k = this.k;
    // over the water, under the headline
    const sky = (H: number) => level + rand(0.14, 0.4) * Math.max(0, H - level);
    if (!t.on) {
      t.wait -= dt;
      if (!wanted || t.wait > 0) return false;
      const night = currentTime() === 'night';
      const pool: Look[] = cold ? (night ? ['owl'] : ['owl', 'goose', 'goose', 'gull']) : night ? ['albatross', 'gull'] : ['gull', 'gull', 'tern', 'tern', 'albatross', 'pelican', 'kingfisher', 'cormorant'];
      const others = this.list.filter((o) => o.role === 'bird' && o.on).map((o) => o.look);
      const choice = pool.filter((l) => !others.includes(l));
      this.setLook(t, pickOf(choice.length ? choice : pool));
      t.facing = Math.random() < 0.5 ? 1 : -1;
      t.x = t.facing > 0 ? -150 * k : c.W + 150 * k;
      t.y = t.ty = sky(c.H);
      t.vx = t.facing * rand(110, 170) * k;
      t.vy = 0;
      t.b = 0;
      t.alpha = 0;
      t.on = true;
      // the fishers mark a spot to dive at, if the water is open
      t.tx = DIVERS.includes(t.look) && fz < 0.2 && Math.random() < 0.55 ? rand(0.2, 0.8) * c.W : -1e9;
    }
    const glide = t.look === 'albatross' || t.look === 'pelican';
    const flapRate = (glide ? 4 : t.look === 'kingfisher' || t.look === 'puffin' ? 16 : 8) * (1 + t.react);
    t.phase += dt * flapRate * (t.b > 0 ? 0.2 : 1);
    if (t.b === 0 && t.tx > -1e8 && Math.abs(t.x - t.tx) < 30 * k) {
      // dive
      t.b = 1;
      t.vy = -380 * k;
      t.vx *= 0.5;
    }
    if (t.b === 1) {
      t.vy -= 300 * k * dt;
      // the rendered frames are tall (room for the wing beat): the belly sits about a tenth of the width below centre
      if (t.y - SIZE[t.look][0] * k * GROW.bird * 0.1 <= level) {
        this.splash(t.x, level);
        t.b = 2;
        t.vy = 260 * k;
        t.tx = -1e9;
      }
    } else {
      // cruise at its height, climb away from a hand
      t.vy += ((t.ty - t.y) * 0.8 - t.vy) * dt * 1.5;
      if (t.b === 2 && t.vy < 20 * k) t.b = 0;
      t.vx += (t.facing * (glide ? 120 : 150) * k * (1 + t.react) - t.vx) * dt;
    }
    if (t.react > 0.9) t.ty = Math.min(c.H - 40 * k, t.y + 120 * k);
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    // a gliding bird holds its wings out; the rest flap
    t.a = glide ? Math.sin(t.phase) * 0.35 : Math.sin(t.phase);
    if (t.x < -200 * k || t.x > c.W + 200 * k || (!wanted && t.alpha <= 0.02)) {
      t.on = false;
      t.wait = rand(2, 9);
      return false;
    }
    return true;
  }

  private paint(t: Critter) {
    this.draw(t);
    t.tex.needsUpdate = true;
  }

  /** which frame of its rendered sheet a critter shows: the same beats the painters used */
  private sheetFrame(t: Critter, n: number) {
    // birds: one beat per turn of the phase; bear and fox: a stride per the ground they cover
    if (t.role === 'bird') return cycle(t.phase, 1, n);
    switch (t.look) {
      case 'bear':
        return t.a > 0.5 ? 12 : cycle(t.phase, 2.8, 12);
      case 'fox':
        return cycle(t.phase, 3.7, n);
      case 'manta':
      case 'eagle':
        return cycle(t.phase, 1.4, n);
      case 'dolphin':
        return cycle(t.phase, 4, n);
      case 'sting':
        return t.a > 0.05 ? cycle(t.phase, 5, n) : 0;
      // the reef animals (tools/blender/reef3d.py): an idle beat first, then the fright
      // (puffing up, jetting, ducking into the burrow or shell) in steps
      case 'puffer':
        return t.a < 0.08 ? cycle(t.phase, 9, 6) : 5 + clamp(Math.round(t.a * 6), 1, 6);
      case 'octopus':
        return t.a > 0.1 ? 8 + clamp(Math.round(t.a * 4) - 1, 0, 3) : cycle(t.phase, 0.7, 8);
      case 'moray':
        return t.a > 0.55 ? cycle(t.phase, 1.5, 6) : 6 + Math.round((t.a / 0.55) * 5);
      case 'garden':
        return t.a > 0.8 ? cycle(t.phase + t.seed * 8, 0.8, 8) : 8 + clamp(Math.round((0.72 - t.a) / 0.24), 0, 3);
      case 'hermit':
        return t.a > 0.12 ? 8 + clamp(Math.round(t.a * 4) - 1, 0, 3) : cycle(t.x * t.facing * 0.15, 1, 8);
      case 'lobster':
      case 'blueLobster':
        return cycle(t.x * t.facing * 0.08, 1, n);
      case 'urchin':
      case 'purpleUrchin':
        return cycle(t.phase * (1 + t.a * 8), 1, n);
      default:
        return cycle(t.phase, 1.6, n);
    }
  }

  private draw(t: Critter) {
    const c = t.ctx;
    const W = t.canvas.width;
    const H = t.canvas.height;
    const tm = this.clock + t.seed * 10;
    // half the garden eels are the orange-banded kind
    const look = t.look === 'garden' && t.seed >= 0.5 ? 'garden2' : t.look;
    const sheet = SHEET_INFO[look];
    if (sheet) {
      if (drawSheet(c, W, H, look, this.sheetFrame(t, sheet.frames)) && t.b > 0.02 && (look === 'octopus' || look === 'squid' || look === 'cuttle')) {
        // a startled cephalopod flashes pale
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = `rgba(246,226,214,${Math.min(1, t.b) * 0.6})`;
        c.fillRect(0, 0, W, H);
        c.globalCompositeOperation = 'source-over';
      }
      return;
    }
    switch (t.look) {
      case 'turtle':
        return L.paintTurtle(c, W, H, Math.sin(t.phase * 1.6));
      case 'manta':
      case 'eagle':
        return L.paintRay(c, W, H, Math.sin(t.phase * 1.4), t.look);
      case 'sting':
        return L.paintRay(c, W, H, Math.sin(t.phase * 5) * t.a, 'sting');
      case 'dolphin':
        return L.paintDolphin(c, W, H, Math.sin(t.phase * 4));
      case 'humpback':
      case 'orca':
      case 'beluga':
      case 'narwhal':
        return L.paintWhale(c, W, H, Math.sin(t.phase * 1.6), t.look);
      case 'puffer':
        return L.paintPuffer(c, W, H, t.a, Math.sin(t.phase * 9), t.seed);
      case 'octopus':
        return L.paintOctopus(c, W, H, tm, clamp(0.35 + 0.25 * Math.sin(t.phase * 0.7) - t.a * 0.35, 0, 1), t.a, t.b);
      case 'squid':
      case 'cuttle':
        return L.paintSquid(c, W, H, tm, t.look === 'cuttle', t.b);
      case 'nautilus':
        return L.paintNautilus(c, W, H, tm);
      case 'moray':
        return L.paintEel(c, W, H, t.a, 0.5 + 0.5 * Math.sin(t.phase * 1.5), tm);
      case 'garden':
        return L.paintGardenEel(c, W, H, t.a, Math.sin(t.phase * 0.8 + t.seed * 6) * 1.5, t.seed < 0.5);
      case 'lobster':
      case 'blueLobster':
        return L.paintLobster(c, W, H, t.x * 0.08, t.look === 'blueLobster');
      case 'shrimp':
        return L.paintShrimp(c, W, H, tm);
      case 'hermit':
        return L.paintHermit(c, W, H, t.x * 0.15, t.a);
      case 'urchin':
      case 'purpleUrchin':
        return L.paintUrchin(c, W, H, t.phase * (1 + t.a * 8), t.look === 'purpleUrchin');
      case 'nudiA':
        return L.paintNudibranch(c, W, H, tm, '#6a2ad8', '#ffb020');
      case 'nudiB':
        return L.paintNudibranch(c, W, H, tm, '#f05a8a', '#ffffff');
      case 'clown':
        return L.paintClown(c, W, H);
      case 'bear':
        return L.paintBear(c, W, H, t.phase, t.a);
      case 'fox':
        return L.paintFox(c, W, H, t.phase);
      default:
        return L.paintBird(c, W, H, t.a, BIRDS[t.look]!);
    }
  }
}
