import RAPIER from '@dimforge/rapier2d-compat';
import type { FlipFluid, FluidObstacle } from '../fluid/FlipFluid';

/**
 * Rigid bodies (Rapier 2D) and their coupling to the FLIP water:
 * buoyancy from the local water level, drag against the water's velocity,
 * and displacement (bodies are solid cells for the fluid).
 *
 * Units: Rapier works in metres-ish numbers, so 1 unit = 100 px. Everything
 * outside this file is in content px, y up.
 */

export const PX = 100;

export type BodyKind = 'letter' | 'card' | 'icon' | 'button' | 'metal' | 'glass' | 'chip' | 'text';

export interface BodySpec {
  id: string;
  kind: BodyKind;
  /** box size in px */
  w: number;
  h: number;
  /** home centre, content px, y up */
  homeX: number;
  homeY: number;
  /** relative to water (1 = neutral) */
  density: number;
  /** corner radius px (cards) */
  radius?: number;
  /** convex hull in local px (y up), optional */
  hull?: number[];
  /** area-weighted sample mask: points in local px inside the shape */
  samples?: number[];
  /** friction / bounciness */
  friction?: number;
  restitution?: number;
  /** fraction of the box that displaces water (overrides the defaults) */
  fluidCore?: number;
  /** displace water only while the body moves (thrown, dropped, sinking):
   *  at rest the water flows back into it, so a glyph's holes and the core
   *  itself read as water instead of a dry gap */
  fluidWhileMoving?: boolean;
}

export interface Body {
  spec: BodySpec;
  rb: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  obstacle: FluidObstacle;
  samples: Float32Array;
  sampleArea: number;
  area: number;
  mass: number;
  released: boolean;
  /** how much of the water-displacing core is out (fluidWhileMoving) */
  coreK: number;
  removed: boolean;
  /** last frame's submerged fraction 0..1 */
  submerged: number;
  prevSubmerged: number;
  /** render state */
  x: number;
  y: number;
  angle: number;
  /** when the restore tween drives the body */
  override: { x: number; y: number; angle: number } | null;
  /** jitter used during the rumble */
  jitter: number;
  z: number;
  userData: Record<string, unknown>;
}

export interface SplashEvent {
  x: number;
  y: number;
  /** px/s downward speed at impact */
  speed: number;
  /** px, body width */
  size: number;
  mass: number;
  body: Body;
}

const tmpV = { x: 0, y: 0 };

export class BodyWorld {
  world: RAPIER.World;
  bodies: Body[] = [];
  walls: RAPIER.Collider[] = [];
  wallBody: RAPIER.RigidBody;
  W = 0;
  H = 0;
  floorY = 0;
  splashes: SplashEvent[] = [];
  /** coupling constants */
  /** drag rate (1/s) per unit of submerged area/mass: linear + quadratic in px/s */
  linDrag = 4;
  quadDrag = 0.2;
  angDrag = 4;
  airDrag = 0.12;
  dragModel: 'legacy' | 'physical' = 'legacy';
  heaveDrag = 0;
  waterOn = true;

  static async init() {
    await RAPIER.init();
  }

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -70 });
    this.world.timestep = 1 / 60;
    this.world.numSolverIterations = 6;
    this.wallBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  }

  setBounds(W: number, H: number, floorY: number) {
    if (Math.abs(W - this.W) < 0.5 && Math.abs(H - this.H) < 0.5 && Math.abs(floorY - this.floorY) < 0.5) return;
    this.W = W;
    this.H = H;
    this.floorY = floorY;
    for (const c of this.walls) this.world.removeCollider(c, false);
    this.walls = [];
    const t = 4; // wall thickness in units
    const w = W / PX;
    const h = H / PX;
    const f = floorY / PX;
    const mk = (cx: number, cy: number, hx: number, hy: number) => {
      const d = RAPIER.ColliderDesc.cuboid(hx, hy).setTranslation(cx, cy).setFriction(0.6).setRestitution(0.05);
      this.walls.push(this.world.createCollider(d, this.wallBody));
    };
    mk(w / 2, f - t, w / 2 + t, t); // floor
    mk(w / 2, h + t, w / 2 + t, t); // ceiling
    mk(-t, h / 2, t, h / 2 + t); // left
    mk(w + t, h / 2, t, h / 2 + t); // right
    for (const b of this.bodies) b.rb.wakeUp();
  }

  add(spec: BodySpec, dynamic: boolean): Body {
    const desc = dynamic ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased();
    desc
      .setTranslation(spec.homeX / PX, spec.homeY / PX)
      .setLinearDamping(0.02)
      .setAngularDamping(0.05)
      .setCcdEnabled(spec.w < 40 || spec.h < 40)
      .setCanSleep(false);
    const rb = this.world.createRigidBody(desc);
    let cdesc: RAPIER.ColliderDesc | null = null;
    if (spec.hull && spec.hull.length >= 6) {
      cdesc = RAPIER.ColliderDesc.convexHull(new Float32Array(spec.hull.map((v) => v / PX)));
    }
    if (!cdesc) {
      const r = Math.min(spec.radius ?? 0, Math.min(spec.w, spec.h) * 0.45) / PX;
      const hx = spec.w / 2 / PX;
      const hy = spec.h / 2 / PX;
      cdesc = r > 0.01 ? RAPIER.ColliderDesc.roundCuboid(hx - r, hy - r, r) : RAPIER.ColliderDesc.cuboid(hx, hy);
    }
    cdesc
      .setDensity(spec.density)
      .setFriction(spec.friction ?? 0.45)
      .setRestitution(spec.restitution ?? 0.12);
    const collider = this.world.createCollider(cdesc, rb);
    const mass = collider.mass();
    const area = collider.volume(); // units²

    // buoyancy sample points
    let pts: number[];
    if (spec.samples && spec.samples.length >= 2) pts = spec.samples;
    else {
      pts = [];
      const nx = Math.max(2, Math.min(8, Math.round(spec.w / 20)));
      const ny = Math.max(2, Math.min(6, Math.round(spec.h / 20)));
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) pts.push(((i + 0.5) / nx - 0.5) * spec.w, ((j + 0.5) / ny - 0.5) * spec.h);
    }
    const samples = new Float32Array(pts);
    const body: Body = {
      spec,
      rb,
      collider,
      obstacle: {
        x: spec.homeX,
        y: spec.homeY,
        angle: 0,
        // type is mostly air inside its box: displace a tighter core; the
        // open glass knot lets water through, the round knob a disc's worth
        hx: spec.fluidCore !== undefined ? spec.w * spec.fluidCore : spec.kind === 'glass' ? 1 : spec.kind === 'metal' ? spec.w * 0.33 : spec.hull ? spec.w * 0.4 : spec.w / 2 - 1,
        hy: spec.fluidCore !== undefined ? spec.h * spec.fluidCore : spec.kind === 'glass' ? 1 : spec.kind === 'metal' ? spec.h * 0.33 : spec.hull ? spec.h * 0.4 : spec.h / 2 - 1,
        vx: 0,
        vy: 0,
        omega: 0,
        fluidVx: 0,
        fluidVy: 0,
        fluidCount: 0,
        pushed: 0,
      },
      samples,
      sampleArea: area / (samples.length / 2),
      area,
      mass,
      released: dynamic,
      coreK: 0,
      removed: false,
      submerged: 0,
      prevSubmerged: 0,
      x: spec.homeX,
      y: spec.homeY,
      angle: 0,
      override: null,
      jitter: 0,
      z: this.bodies.length,
      userData: {},
    };
    this.bodies.push(body);
    return body;
  }

  release(b: Body, vx = 0, vy = 0, omega = 0) {
    if (b.released) return;
    b.released = true;
    b.rb.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.rb.setLinvel({ x: vx / PX, y: vy / PX }, true);
    b.rb.setAngvel(omega, true);
  }

  /** park a body back as kinematic (restore) */
  hold(b: Body) {
    b.released = false;
    b.rb.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    b.rb.setLinvel({ x: 0, y: 0 }, false);
    b.rb.setAngvel(0, false);
  }

  remove(b: Body) {
    if (b.removed) return;
    b.removed = true;
    this.world.removeRigidBody(b.rb);
    this.bodies = this.bodies.filter((x) => x !== b);
  }

  clear() {
    for (const b of [...this.bodies]) this.remove(b);
  }

  /** active (simulated) bodies as fluid obstacles; the back layer sits
   *  behind the water volume and does not displace it */
  obstacles(out: FluidObstacle[], fluid?: FlipFluid) {
    out.length = 0;
    const wv = { x: 0, y: 0 };
    for (const b of this.bodies) {
      if (b.removed || b.userData.layer === 'back' || b.userData.layer === 'far' || b.spec.kind === 'glass' || b.spec.fluidCore === 0) continue;
      const o = b.obstacle;
      if (b.spec.fluidWhileMoving) {
        // grow the core quickly once the body moves, shrink it slowly once
        // it rests, so water is neither popped out nor sucked in at once
        // "moving" means moving through the water: a digit bobbing on the
        // waves rides with the water, one resting on the sand has water
        // flowing past it, and neither needs to push water aside
        let moving = 1;
        if (b.released) {
          const lv = b.rb.linvel();
          const vx = lv.x * PX;
          const vy = lv.y * PX;
          let rel = Math.hypot(vx, vy);
          if (fluid) {
            fluid.velocityAt(b.x, b.y, wv);
            rel = Math.min(rel, Math.hypot(vx - wv.x, vy - wv.y));
          }
          moving = rel > 90 ? 1 : 0;
        }
        const k0 = b.coreK;
        b.coreK += (moving - b.coreK) * (moving ? 0.2 : 0.02);
        if (b.coreK < 0.04) {
          b.coreK = k0 > b.coreK ? 0 : b.coreK;
          continue;
        }
        const base = b.spec.fluidCore ?? 0.4;
        o.hx = b.spec.w * base * b.coreK;
        o.hy = b.spec.h * base * b.coreK;
      }
      o.x = b.x;
      o.y = b.y;
      o.angle = b.angle;
      if (b.released) {
        const lv = b.rb.linvel();
        o.vx = lv.x * PX;
        o.vy = lv.y * PX;
        o.omega = b.rb.angvel();
      } else {
        o.vx = 0;
        o.vy = 0;
        o.omega = 0;
      }
      out.push(o);
    }
    return out;
  }

  /**
   * Water forces for one step. gx, gy: effective gravity (px/s², y up).
   */
  /** bodies that do not push water aside still feel drag from its flow */
  dragFromField = false;
  private tmpV = { x: 0, y: 0 };

  applyWater(fluid: FlipFluid, gx: number, gy: number) {
    const gxu = gx / PX;
    const gyu = gy / PX;
    const dt = this.world.timestep;
    for (const b of this.bodies) {
      if (!b.released || b.removed) continue;
      const rb = b.rb;
      rb.resetForces(false);
      rb.resetTorques(false);
      const t = rb.translation();
      const ang = rb.rotation();
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const n = b.samples.length / 2;
      const As = b.sampleArea;
      const cx = t.x * PX;
      const cy = t.y * PX;
      let sub = 0;
      const dz = Math.max(6, Math.min(b.spec.h, 40) * 0.5);
      for (let k = 0; k < n; k++) {
        const lx = b.samples[2 * k];
        const ly = b.samples[2 * k + 1];
        const wx = cx + c * lx - s * ly;
        const wy = cy + s * lx + c * ly;
        const level = this.waterOn ? fluid.levelAt(wx) : -1e9;
        const depth = level - wy;
        const f = depth <= -dz ? 0 : depth >= dz ? 1 : (depth + dz) / (2 * dz);
        if (f <= 0) continue;
        sub += f;
        // buoyancy: the displaced water pushes against effective gravity,
        // applied where it acts so floating pieces right themselves
        const fb = As * f;
        rb.addForceAtPoint({ x: -fb * gxu, y: -fb * gyu }, { x: wx / PX, y: wy / PX }, false);
      }
      sub /= n;
      b.prevSubmerged = b.submerged;
      b.submerged = sub;
      const lv = rb.linvel();
      const om = rb.angvel();
      if (sub > 0) {
        // drag toward the surrounding water's velocity, integrated exactly
        // (exponential decay) so it can never overshoot and pump energy in
        const o = b.obstacle;
        const hasFlow = o.fluidCount > 2;
        // an optional steady current (px/s) a scene can add to the water's flow
        const cur = (b.userData.currentX as number | undefined) ?? 0;
        let fvx = (hasFlow ? o.fluidVx / PX : lv.x) + cur / PX;
        let fvy = hasFlow ? o.fluidVy / PX : lv.y;
        if (!hasFlow && this.dragFromField) {
          // a piece the water flows through: drag toward the water's own
          // velocity where it floats
          fluid.velocityAt(cx, Math.min(cy, fluid.levelAt(cx) - 4), this.tmpV);
          fvx = this.tmpV.x / PX + cur / PX;
          fvy = this.tmpV.y / PX;
        }
        const rx = fvx - lv.x;
        const ry = fvy - lv.y;
        const rel = Math.hypot(rx, ry) * PX; // px/s
        // legacy: a strong, size-blind drag (the AQUA page is tuned to it);
        // physical: quadratic drag falls off with size like ½ρCdA·v²/m
        const k =
          this.dragModel === 'physical'
            ? (sub / b.spec.density) * (this.linDrag + (this.quadDrag * rel) / Math.sqrt(b.spec.w * b.spec.h))
            : (sub / b.spec.density) * (this.linDrag + this.quadDrag * rel);
        const damp = 1 - Math.exp(-k * dt);
        // a floating body loses its bobbing quickly to the waves it makes;
        // the extra heave damping keeps the coupling from feeding on itself
        const dampY = this.dragModel === 'physical' ? 1 - Math.exp(-(k + this.heaveDrag * sub) * dt) : damp;
        rb.applyImpulse({ x: b.mass * rx * damp, y: b.mass * ry * dampY }, false);
        rb.setAngvel(om * Math.exp(-this.angDrag * sub * dt * (1 + Math.abs(om) * 0.15)), false);
      } else {
        // a little air drag
        const d = Math.exp(-this.airDrag * dt);
        rb.setLinvel({ x: lv.x * d, y: lv.y * d }, false);
      }
      // entering the water fast: splash
      if (b.prevSubmerged < 0.08 && sub >= 0.08 && lv.y < -1.2) {
        this.splashes.push({ x: cx, y: fluid.levelAt(cx), speed: -lv.y * PX, size: b.spec.w, mass: b.mass, body: b });
      }
    }
  }

  step(gx: number, gy: number) {
    this.world.gravity = { x: gx / PX, y: gy / PX };
    this.world.step();
    this.sync();
  }

  /** copy Rapier state into render state */
  sync() {
    for (const b of this.bodies) {
      if (b.override) {
        b.x = b.override.x;
        b.y = b.override.y;
        b.angle = b.override.angle;
        if (!b.released) {
          b.rb.setNextKinematicTranslation({ x: b.x / PX, y: b.y / PX });
          b.rb.setNextKinematicRotation(b.angle);
        }
        continue;
      }
      const t = b.rb.translation();
      b.x = t.x * PX;
      b.y = t.y * PX;
      b.angle = b.rb.rotation();
    }
  }

  /** point velocity of a body at a content point */
  velocityAt(b: Body, x: number, y: number, out = tmpV) {
    const lv = b.rb.linvel();
    const om = b.rb.angvel();
    const rx = (x - b.x) / PX;
    const ry = (y - b.y) / PX;
    out.x = (lv.x - om * ry) * PX;
    out.y = (lv.y + om * rx) * PX;
    return out;
  }

  /** topmost body under a content point */
  pick(x: number, y: number, pad = 4): Body | null {
    let best: Body | null = null;
    for (const b of this.bodies) {
      if (b.removed) continue;
      const c = Math.cos(-b.angle);
      const s = Math.sin(-b.angle);
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = c * dx - s * dy;
      const ly = s * dx + c * dy;
      if (Math.abs(lx) <= b.spec.w / 2 + pad && Math.abs(ly) <= b.spec.h / 2 + pad) {
        if (!best || b.z > best.z) best = b;
      }
    }
    return best;
  }
}
