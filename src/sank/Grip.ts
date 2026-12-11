import * as THREE from 'three';
import type { Ecosystem } from '../engine/eco/Ecosystem';
import type { Reef } from './Reef';
import type { SankEngine } from './SankEngine';

/**
 * A hand in the tank: press on an animal and it is picked up. It struggles
 * the way its kind does (a tang wriggles, a shark or a crab bites, a puffer
 * pricks, an octopus inks and slips away, a whale is simply too strong), and
 * once let go it falls back into the water or sinks home before carrying on
 * with its life, frightened. Corals, sea fans and the plants bend after the
 * hand and spring back; a moray bites, a clam pinches, eels and anemones hide.
 */

type Fish = Ecosystem['fish'][number];
type Crab = Ecosystem['crabs'][number];
type Critter = Reef['critters']['list'][number];
type Thing = Reef['things'][number];

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

type Temper = 'bite' | 'spiky' | 'inky' | 'shy' | 'giant' | 'timid';

/** how an animal takes being picked up: fish by species, critters by look, reef animals by kind (the rest wriggle free) */
const TEMPER: Record<string, Temper> = {
  white: 'bite', blacktip: 'bite', barracuda: 'bite', grouper: 'bite', angler: 'bite', clown: 'bite', damsel: 'bite',
  sergeant: 'bite', picasso: 'bite', snapper: 'bite', lobster: 'bite', blueLobster: 'bite', crab: 'bite', orca: 'bite',
  bear: 'bite', fox: 'bite', penguin: 'bite', sealion: 'bite', seal: 'bite', walrus: 'bite',
  gull: 'bite', tern: 'bite', cormorant: 'bite', pelican: 'bite', albatross: 'bite', goose: 'bite', owl: 'bite', kingfisher: 'bite', puffin: 'bite',
  puffer: 'spiky', lion: 'spiky', boxfish: 'spiky', cowfish: 'spiky', urchin: 'spiky', purpleUrchin: 'spiky', jelly: 'spiky', sting: 'spiky',
  octopus: 'inky', squid: 'inky', cuttle: 'inky',
  hermit: 'shy', nautilus: 'shy', nudiA: 'shy', nudiB: 'shy', star: 'shy', snail: 'shy', shell: 'shy', seahorse: 'shy',
  humpback: 'giant', whaleshark: 'giant', mola: 'giant', manta: 'giant', eagle: 'giant', dolphin: 'giant', beluga: 'giant',
  narwhal: 'giant', turtle: 'giant', sword: 'giant', sail: 'giant', tuna: 'giant', mahi: 'giant',
};

/** per temper: how hard it pulls, how long a hand can hold it (s), how far it twists (rad) */
const STYLE: Record<Temper, { pull: number; hold: [number, number]; twist: number }> = {
  bite: { pull: 1, hold: [1.8, 3.4], twist: 0.32 },
  spiky: { pull: 0.6, hold: [0.25, 0.4], twist: 0.16 },
  inky: { pull: 0.9, hold: [0.5, 0.9], twist: 0.28 },
  shy: { pull: 0.12, hold: [Infinity, Infinity], twist: 0.05 },
  giant: { pull: 2.2, hold: [0.4, 0.8], twist: 0.16 },
  timid: { pull: 1, hold: [1.2, 2.6], twist: 0.4 },
};

/** something alive in the hand */
interface Body {
  key: string;
  mesh: THREE.Object3D;
  /** its length, px */
  size: number;
  /** swim: free in the water; fly: a bird; rest: back to the spot it was taken from (the sand, the ice) */
  moves: 'swim' | 'fly' | 'rest';
  /** its own reaction to the grab (a puffer puffs up, a hermit crab hides) */
  start(): void;
  /** where it is (its picture's centre) and how fast it goes, written into its own state */
  put(x: number, y: number, vx: number, vy: number): void;
  /** fins, legs or wings going hard */
  hurry(dt: number): void;
  /** back to its own life, frightened */
  free(vx: number, vy: number): void;
}

interface Held {
  b: Body;
  temper: Temper;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** where the hand holds it: its centre less the pointer */
  ox: number;
  oy: number;
  t: number;
  limit: number;
  /** the way it is pulling now, and for how much longer */
  px: number;
  py: number;
  pullT: number;
  biteT: number;
  /** a bite's sharp twist, fading */
  snap: number;
  rot: number;
  spin: number;
  restY: number;
  done: boolean;
}

const box = new THREE.Box3();

/** the area of its picture's box when (x, y) is on it, 0 when not; the clear margin round the animal doesn't count */
function hit(m: THREE.Mesh, x: number, y: number) {
  if (!m.visible) return 0;
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  m.updateWorldMatrix(true, false);
  box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
  const hw = (box.max.x - box.min.x) * 0.38;
  const hh = (box.max.y - box.min.y) * 0.38;
  return Math.abs(x - (box.min.x + box.max.x) / 2) < hw && Math.abs(y - (box.min.y + box.max.y) / 2) < hh ? hw * hh : 0;
}

export class Grip {
  private held: Held | null = null;
  /** let go: falling back into the water, or sinking to where it lives */
  private loose: Held[] = [];
  /** a coral or a sea fan held: its lean and how fast that changes */
  private bend: { t: Thing; a: number; w: number; on: boolean } | null = null;

  constructor(private e: SankEngine) {}

  /** the pointer is over something a hand could take */
  over(x: number, y: number) {
    return !!this.find(x, y) || this.plantAt(x, y) !== null;
  }

  /** a press at (x, y), content px (y up): false when nothing alive is there */
  press(x: number, y: number) {
    const e = this.e;
    const take = this.find(x, y);
    if (!take) {
      const g = this.plantAt(x, y);
      if (!g) return false;
      e.eco.plantGrip = { ...g, x, y };
      return true;
    }
    const b = take();
    if (!b) return true;
    const m = b.mesh.position;
    const temper = TEMPER[b.key] ?? 'timid';
    const st = STYLE[temper];
    this.held = {
      b, temper, x: m.x, y: m.y, vx: 0, vy: 0, ox: m.x - x, oy: m.y - y, t: 0, limit: rand(...st.hold),
      px: 0, py: 0, pullT: 0, biteT: rand(0.15, 0.35), snap: 0, rot: b.mesh.rotation.z, spin: rand(-5, 5), restY: m.y, done: false,
    };
    b.start();
    b.mesh.userData.held = true;
    // the others nearby take fright
    e.eco.click(x, y);
    e.reef?.startle(x, y, 0.5);
    if (temper === 'spiky') this.prick(x, y);
    if (temper === 'inky') e.reef?.critters.inkAt(m.x, m.y);
    if (y < e.fluid.levelAt(clamp(x, 0, e.W - 1))) {
      e.fx.burst(x, y, 5, 10, 2.5);
      e.audio.bubble();
    }
    return true;
  }

  /** the hand opens: whatever it held goes with the hand's speed */
  release(vx: number, vy: number) {
    this.e.eco.plantGrip = null;
    if (this.bend) this.bend.on = false;
    const h = this.held;
    if (!h) return;
    // a quick grab of a biter: it snaps at the hand as it goes
    if (h.temper === 'bite' && h.t < 0.3) this.bite(this.e.pointer.x, this.e.pointer.y);
    const s = Math.hypot(vx, vy);
    const k = s > 1800 ? 1800 / s : 1;
    this.letGo(false, vx * k, vy * k);
  }

  /** each frame, after the animals' own update: the hand has the say over what it holds or has just dropped */
  step(dt: number) {
    if (dt <= 0) return;
    const e = this.e;
    const P = e.pointer;
    const h = this.held;
    if (h) {
      h.t += dt;
      const air = h.y > e.fluid.levelAt(clamp(h.x, 0, e.W - 1)) + 4;
      const st = STYLE[h.temper];
      // it tries to get away: a new way every fraction of a second, harder out of the water
      h.pullT -= dt;
      if (h.pullT <= 0) {
        h.pullT = rand(0.25, 0.6) * (h.temper === 'giant' ? 0.6 : 1);
        const a = rand(0, Math.PI * 2);
        const s = st.pull * rand(0.5, 1.2) * (air ? 1.4 : 1);
        h.px = Math.cos(a) * s;
        h.py = Math.sin(a) * s * 0.6;
      }
      // held where the hand took it, tugged off by its struggle (a stiff spring, in small steps)
      const reach = 8 + h.b.size * 0.08;
      const tx = clamp(P.x + h.ox + h.px * reach, 6, e.W - 6);
      const ty = clamp(P.y + h.oy + h.py * reach, e.floor + 4, e.H - 6);
      const n = Math.ceil(dt * 120);
      const s = dt / n;
      for (let i = 0; i < n; i++) {
        h.vx += ((tx - h.x) * 160 - h.vx * 14) * s;
        h.vy += ((ty - h.y) * 160 - h.vy * 14) * s;
        h.x += h.vx * s;
        h.y += h.vy * s;
      }
      // it twists in the hand, harder and faster out of the water; a bite snaps it round
      h.snap *= Math.exp(-dt * 8);
      h.rot = Math.sin(h.t * (h.temper === 'giant' ? 9 : 15)) * st.twist * (air ? 1.6 : 1) + h.snap;
      h.b.hurry(dt * (air ? 1.6 : 1));
      if (h.temper === 'bite' && (h.biteT -= dt) <= 0) {
        h.biteT = rand(0.7, 1.3);
        h.snap = (Math.random() < 0.5 ? -1 : 1) * 0.6;
        this.bite(P.x, P.y);
        // and now and then the hand lets go
        if (h.t > 0.5 && Math.random() < 0.35) h.limit = 0;
      }
      if (h.t >= h.limit) this.letGo(h.temper !== 'spiky', h.vx * 0.3, h.vy * 0.3);
      else this.place(h);
    }
    for (const f of this.loose) this.fall(f, dt);
    this.loose = this.loose.filter((f) => !f.done);
    this.stepBend(dt);
    // a plant pulled further than it reaches slips out of the fingers and springs back
    const g = e.eco.plantGrip;
    if (g) {
      g.x = P.x;
      g.y = P.y;
      const nx = g.p.nodes[2 * g.i];
      const ny = g.p.nodes[2 * g.i + 1];
      if (Math.hypot(nx - P.x, ny - P.y) > 40) {
        e.eco.plantGrip = null;
        e.fx.burst(nx, ny, 4, 10, 2.5);
      }
    }
  }

  // ---------------------------------------------------------------- picking

  /** the animal under (x, y), smallest first: a way to take it (null: an anchored one that only reacts) */
  private find(x: number, y: number): (() => Body | null) | null {
    const e = this.e;
    const reef = e.reef;
    let best: (() => Body | null) | null = null;
    let bestA = Infinity;
    const consider = (m: THREE.Mesh, take: () => Body | null) => {
      const a = hit(m, x, y);
      if (a > 0 && a < bestA) {
        bestA = a;
        best = take;
      }
    };
    for (const f of e.eco.fish) if (f.alpha > 0.5 && f.away === 0) consider(f.mesh, () => this.fish(f));
    for (const cr of e.eco.crabs) if (cr.active && cr.alpha > 0.5) consider(cr.mesh, () => this.crab(cr));
    if (reef) {
      for (const t of reef.critters.list) {
        if (!t.on || t.alpha < 0.5) continue;
        if (t.look === 'moray' || t.look === 'garden') consider(t.mesh, () => this.burrow(t, x, y));
        else consider(t.mesh as THREE.Mesh, () => this.critter(t));
      }
      for (const t of reef.things) {
        if (t.alpha < 0.5 || t.mode === 'hidden') continue;
        if (t.kind === 'coral' || t.kind === 'fan' || t.kind === 'anemone' || t.kind === 'clam') consider(t.mesh, () => this.rooted(t, x, y));
        else consider(t.mesh, () => this.thing(t));
      }
    }
    return best;
  }

  /** the plant blade within a fingertip of (x, y): which node */
  private plantAt(x: number, y: number) {
    let best: { p: Ecosystem['plants'][number]; i: number } | null = null;
    let bd = 14;
    for (const p of this.e.eco.plants) {
      if (p.grow < 0.6) continue;
      for (let i = 2; i < p.n; i++) {
        const d = Math.hypot(p.nodes[2 * i] - x, p.nodes[2 * i + 1] - y);
        if (d < bd) {
          bd = d;
          best = { p, i };
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- bodies

  private fish(f: Fish): Body {
    const W = this.e.W;
    return {
      key: f.species, mesh: f.mesh, size: f.skin.len * f.size, moves: 'swim',
      start: () => (f.panic = 1),
      put: (x, y, vx, vy) => {
        f.x = x;
        f.y = y;
        f.vx = vx;
        f.vy = vy;
        f.panic = 1;
      },
      hurry: (dt) => (f.phase += dt * f.beat * 2.5),
      free: (vx, vy) => {
        f.vx = vx;
        f.vy = vy;
        f.panic = 1;
        f.tx = clamp(f.x + (vx >= 0 ? 1 : -1) * 320, 60, W - 60);
        f.ty = f.y;
        f.retarget = 2.5;
      },
    };
  }

  private crab(cr: Crab): Body {
    const W = this.e.W;
    return {
      key: 'crab', mesh: cr.mesh, size: 70 * cr.scale, moves: 'rest',
      start: () => {
        cr.claw = 1;
        cr.clawT = 1;
      },
      put: (x) => {
        cr.x = x;
        cr.vx = 0;
        cr.target = x;
      },
      // legs going, claws up
      hurry: (dt) => {
        cr.phase += dt * 5;
        cr.claw = 1;
        cr.clawT = 0.4;
      },
      free: () => {
        cr.target = clamp(cr.x + (Math.random() < 0.5 ? -150 : 150), 60, W - 60);
        cr.claw = 1;
        cr.clawT = 1.2;
      },
    };
  }

  private critter(t: Critter): Body {
    const crit = this.e.reef.critters;
    const dy = t.mesh.position.y - t.y;
    return {
      key: t.look, mesh: t.mesh, size: Math.abs(t.mesh.scale.x),
      moves: t.role === 'bird' ? 'fly' : t.role === 'visitor' || t.role === 'drift' ? 'swim' : 'rest',
      // its own fright: the puffer puffs up, the octopus jets, the hermit crab hides, the ray lifts off
      start: () => {
        t.react = 0;
        crit.startle(t.x, t.y, 0.05);
      },
      put: (x, y, vx, vy) => {
        t.x = x;
        t.y = y - dy;
        t.vx = vx;
        t.vy = vy;
        t.react = 1;
      },
      hurry: (dt) => (t.phase += dt * 3),
      free: (vx, vy) => {
        t.vx = vx;
        t.vy = vy;
        t.react = 0;
        crit.startle(t.x, t.y, 0.05);
      },
    };
  }

  private thing(t: Thing): Body {
    const reef = this.e.reef;
    const dy = t.mesh.position.y - t.y;
    const swims = t.kind === 'jelly' || t.kind === 'seahorse' || ((t.kind === 'penguin' || t.kind === 'sealion' || t.kind === 'seal' || t.kind === 'walrus') && t.mode !== 'ice');
    return {
      key: t.kind, mesh: t.mesh, size: Math.max(t.w, t.h) * Math.abs(t.mesh.scale.y), moves: swims ? 'swim' : 'rest',
      start: () => (t.react = 1),
      put: (x, y, vx, vy) => {
        t.x = x;
        t.y = y - dy;
        t.vx = vx;
        t.vy = vy;
        t.react = 1;
      },
      hurry: (dt) => (t.phase += dt * 3),
      free: (vx, vy) => {
        t.vx = vx;
        t.vy = vy;
        reef.startle(t.x, t.y, 0.3);
      },
    };
  }

  /** a moray bites and goes back into its rock; garden eels drop into their burrows */
  private burrow(t: Critter, x: number, y: number) {
    if (t.look === 'moray') {
      t.a = 1;
      this.bite(x, y);
    }
    t.react = 0;
    this.e.reef.critters.startle(t.x, t.y, t.look === 'garden' ? 0.3 : 0.05);
    return null;
  }

  /** a clam pinches and snaps shut, an anemone pulls in, a coral or sea fan bends after the hand */
  private rooted(t: Thing, x: number, y: number) {
    if (t.kind === 'clam' && t.open > 0.3) this.bite(x, y);
    t.react = 1;
    if (t.kind === 'coral' || t.kind === 'fan') this.bend = { t, a: t.mesh.rotation.z, w: 0, on: true };
    else this.e.reef.startle(x, y, 0.4);
    return null;
  }

  // ---------------------------------------------------------------- the struggle

  private place(h: Held) {
    const m = h.b.mesh;
    m.position.x = h.x;
    m.position.y = h.y;
    m.rotation.z = h.rot;
    h.b.put(h.x, h.y, h.vx, h.vy);
  }

  /** a bite or a pinch at the hand */
  private bite(x: number, y: number) {
    const e = this.e;
    e.fx.burst(x, y, 10, 14, 3);
    if (y < e.fluid.levelAt(clamp(x, 0, e.W - 1))) e.fluid.blast(x, y, 36, 160);
    e.audio.snap();
  }

  /** spines or a sting: the hand lets go */
  private prick(x: number, y: number) {
    this.e.fx.burst(x, y, 6, 8, 2);
    this.e.audio.snap();
  }

  /** out of the hand: breaking free kicks off away from it */
  private letGo(escape: boolean, vx: number, vy: number) {
    const h = this.held;
    if (!h) return;
    this.held = null;
    h.b.mesh.userData.held = false;
    const e = this.e;
    if (escape) {
      const a = Math.atan2(h.py, h.px || 1e-3);
      const sp = h.temper === 'giant' ? 520 : h.temper === 'inky' ? 460 : 320;
      vx = Math.cos(a) * sp;
      vy = Math.sin(a) * sp * 0.5;
      const big = h.temper === 'giant';
      e.fx.burst(h.x, h.y, big ? 22 : 8, big ? 40 : 16, big ? 5 : 3);
      if (big && h.y < e.fluid.levelAt(clamp(h.x, 0, e.W - 1))) {
        e.fluid.blast(h.x, h.y, 90, 420);
        e.audio.splash(h.b.size, 900);
      }
      if (h.temper === 'inky') e.reef?.critters.inkAt(h.x, h.y);
    }
    h.vx = vx;
    h.vy = vy;
    this.loose.push(h);
  }

  /** dropped: it falls through the air, splashes in, and swims off or sinks home */
  private fall(f: Held, dt: number) {
    const e = this.e;
    const b = f.b;
    if (b.moves === 'fly') return this.done(f);
    const level = e.fluid.levelAt(clamp(f.x, 0, e.W - 1));
    // standing on the ice: it lands back on it
    const ground = b.moves === 'rest' && f.restY > level ? f.restY : -Infinity;
    if (f.y > Math.max(level, ground)) {
      f.vy -= 1500 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.spin * dt;
      if (f.y <= ground) {
        f.y = ground;
        this.place(f);
        return this.done(f);
      }
      if (f.y <= level) {
        const sp = Math.abs(f.vy);
        e.fx.splash(f.x, level, Math.round(8 + b.size * 0.05), 260 + sp * 0.3, 16 + b.size * 0.15);
        e.fluid.stir(f.x, level - 10, 30 + b.size * 0.2, f.vx * 0.3, -sp * 0.5, 0.5);
        e.audio.splash(b.size, sp);
        f.vx *= 0.5;
        f.vy *= 0.3;
      }
    } else if (b.moves === 'swim') {
      return this.done(f);
    } else {
      // in the water: it sinks home, slowed by the water, righting itself
      const k = Math.min(1, dt * 3);
      f.vx -= f.vx * k;
      f.vy += (-220 - f.vy) * k;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot -= f.rot * k;
      if (f.y <= f.restY) {
        f.y = f.restY;
        e.fx.burst(f.x, f.y, 5, 16, 2.5);
        this.place(f);
        return this.done(f);
      }
    }
    f.x = clamp(f.x, 6, e.W - 6);
    this.place(f);
  }

  private done(f: Held) {
    f.done = true;
    f.b.mesh.rotation.z = 0;
    f.b.free(f.vx, f.vy);
  }

  /** a coral or a sea fan: a springy stem that leans after the hand and wobbles back when let go */
  private stepBend(dt: number) {
    const b = this.bend;
    if (!b) return;
    const t = b.t;
    const P = this.e.pointer;
    const tall = t.h * Math.abs(t.mesh.scale.y);
    const want = b.on ? clamp(-(P.x - t.x) / tall * 1.2, -0.55, 0.55) : 0;
    const n = Math.ceil(dt * 120);
    const s = dt / n;
    for (let i = 0; i < n; i++) {
      b.w += ((want - b.a) * 90 - b.w * 5) * s;
      b.a += b.w * s;
    }
    t.mesh.rotation.z = b.a;
    if (!b.on && Math.abs(b.a) < 0.01 && Math.abs(b.w) < 0.05) this.bend = null;
  }
}
