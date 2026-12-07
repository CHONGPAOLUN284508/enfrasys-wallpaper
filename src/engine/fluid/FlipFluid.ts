/**
 * 2D FLIP/PIC fluid on a MAC grid, with particle separation and density-based
 * drift compensation (after Müller's "Ten Minute Physics" FLIP).
 *
 * Coordinates are the browser content area in CSS px, y up, origin at the
 * content's bottom-left. The grid is shifted one cell left/down so cell 0 is
 * the solid wall outside the tank. The grid is allocated for the largest tank
 * the stage allows, and only the active part (the current content size) is
 * simulated, so resizing the window just moves the walls.
 *
 * Extras over the textbook version:
 *  - a gravity *vector* (window acceleration enters as an inertial force),
 *  - moving rigid obstacles (oriented boxes) marked as solid cells and
 *    pushing particles out with their own velocity,
 *  - a per-particle foam value, emitters, a drain with a vortex and stirring,
 *  - a water-level field per column that ignores floating bodies.
 */

export const FLUID_CELL = 0;
export const AIR_CELL = 1;
export const SOLID_CELL = 2;

export interface FluidObstacle {
  /** centre in content px (y up) */
  x: number;
  y: number;
  angle: number;
  hx: number;
  hy: number;
  vx: number;
  vy: number;
  omega: number;
  /** filled in by the fluid: average velocity of the water around the body */
  fluidVx: number;
  fluidVy: number;
  fluidCount: number;
  /** filled in: momentum the body handed to the water this step (for splashes) */
  pushed: number;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export class FlipFluid {
  readonly h: number;
  readonly invH: number;
  readonly fNumX: number;
  readonly fNumY: number;
  readonly fNumCells: number;

  u: Float32Array;
  v: Float32Array;
  du: Float32Array;
  dv: Float32Array;
  prevU: Float32Array;
  prevV: Float32Array;
  s: Float32Array;
  cellType: Int32Array;
  cellBody: Int16Array;
  particleDensity: Float32Array;
  restDensity: number;

  readonly maxParticles: number;
  numParticles = 0;
  pos: Float32Array;
  vel: Float32Array;
  foam: Float32Array;
  /** per-particle age in seconds (spray look / emitters) */
  age: Float32Array;

  readonly r: number;
  readonly pInvSpacing: number;
  readonly pNumX: number;
  readonly pNumY: number;
  readonly pNumCells: number;
  numCellParticles: Int32Array;
  firstCellParticle: Int32Array;
  cellParticleIds: Int32Array;

  /** active tank in content px */
  W: number;
  H: number;
  floorY = 0;
  /** level per grid column, content px (y up) */
  level: Float32Array;
  levelCovered: Uint8Array;
  /** stats */
  maxSpeed = 0;
  kinetic = 0;
  wallImpact = 0;
  wallImpactL = 0;
  wallImpactR = 0;
  surfaceAgitation = 0;

  flipRatio = 0.9;
  pressureIters = 40;
  separationIters = 2;
  overRelaxation = 1.9;
  maxVel = 5200;

  constructor(maxW: number, maxH: number, h: number, maxParticles: number) {
    this.h = h;
    this.invH = 1 / h;
    this.fNumX = Math.ceil(maxW / h) + 3;
    this.fNumY = Math.ceil(maxH / h) + 3;
    this.fNumCells = this.fNumX * this.fNumY;
    const n = this.fNumCells;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.du = new Float32Array(n);
    this.dv = new Float32Array(n);
    this.prevU = new Float32Array(n);
    this.prevV = new Float32Array(n);
    this.s = new Float32Array(n);
    this.cellType = new Int32Array(n);
    this.cellBody = new Int16Array(n);
    this.particleDensity = new Float32Array(n);

    this.r = 0.3 * h;
    // particles per cell for a hex packing at spacing 2r
    this.restDensity = (h * h) / (2 * this.r * Math.sqrt(3) * this.r);

    this.maxParticles = maxParticles;
    this.pos = new Float32Array(2 * maxParticles);
    this.vel = new Float32Array(2 * maxParticles);
    this.foam = new Float32Array(maxParticles);
    this.age = new Float32Array(maxParticles);

    this.pInvSpacing = 1 / (2.2 * this.r);
    this.pNumX = Math.floor((maxW + 2 * h) * this.pInvSpacing) + 2;
    this.pNumY = Math.floor((maxH + 2 * h) * this.pInvSpacing) + 2;
    this.pNumCells = this.pNumX * this.pNumY;
    this.numCellParticles = new Int32Array(this.pNumCells);
    this.firstCellParticle = new Int32Array(this.pNumCells + 1);
    this.cellParticleIds = new Int32Array(maxParticles);

    this.level = new Float32Array(this.fNumX);
    this.levelCovered = new Uint8Array(this.fNumX);
    this.W = maxW;
    this.H = maxH;
  }

  /** number of particles for a given water area in px² */
  particlesForArea(area: number) {
    return Math.floor(area / (2 * this.r * Math.sqrt(3) * this.r));
  }

  setBounds(W: number, H: number, floorY: number) {
    this.W = Math.min(W, (this.fNumX - 3) * this.h);
    this.H = Math.min(H, (this.fNumY - 3) * this.h);
    this.floorY = floorY;
  }

  /** active grid extents (exclusive) */
  get nxA() {
    return Math.min(this.fNumX, Math.ceil(this.W * this.invH) + 3);
  }
  get nyA() {
    return Math.min(this.fNumY, Math.ceil(this.H * this.invH) + 3);
  }

  // ---------------------------------------------------------------- particles

  addParticle(x: number, y: number, vx: number, vy: number, foam = 0): boolean {
    if (this.numParticles >= this.maxParticles) return false;
    const i = this.numParticles++;
    this.pos[2 * i] = x;
    this.pos[2 * i + 1] = y;
    this.vel[2 * i] = vx;
    this.vel[2 * i + 1] = vy;
    this.foam[i] = foam;
    this.age[i] = 0;
    return true;
  }

  /**
   * Hooks for state kept per particle outside the solver (the winter mode's
   * frozen particles): told when particles are stored in a new order (new
   * slot k holds old particle ids[k]) and when one is removed (slot i takes
   * the last particle). Off (null) by default.
   */
  onReorder: ((ids: Int32Array, n: number) => void) | null = null;
  onRemove: ((i: number, last: number) => void) | null = null;
  /** extra solid cells, by cell centre in content px (ice); null: none */
  solidMask: ((x: number, y: number) => boolean) | null = null;

  removeParticle(i: number) {
    this.onRemove?.(i, this.numParticles - 1);
    const last = --this.numParticles;
    if (i !== last) {
      this.pos[2 * i] = this.pos[2 * last];
      this.pos[2 * i + 1] = this.pos[2 * last + 1];
      this.vel[2 * i] = this.vel[2 * last];
      this.vel[2 * i + 1] = this.vel[2 * last + 1];
      this.foam[i] = this.foam[last];
      this.age[i] = this.age[last];
    }
  }

  /** fill a rectangle with a hex lattice of particles */
  fillRect(x0: number, y0: number, x1: number, y1: number, vx = 0, vy = 0, jitter = 0.15) {
    const r = this.r;
    const dx = 2 * r;
    const dy = Math.sqrt(3) * r;
    let row = 0;
    for (let y = y0 + r; y < y1 - r; y += dy, row++) {
      for (let x = x0 + r + (row % 2) * r; x < x1 - r; x += dx) {
        if (!this.addParticle(x + (Math.random() - 0.5) * jitter * r, y, vx, vy)) return;
      }
    }
  }

  // ---------------------------------------------------------------- forces

  /** bulk damping per second (viscosity + friction on the glass) */
  damping = 0.22;

  integrate(dt: number, gx: number, gy: number) {
    const n = this.numParticles;
    const damp = Math.exp(-this.damping * dt);
    const pos = this.pos;
    const vel = this.vel;
    const age = this.age;
    const mv = this.maxVel;
    const mv2 = mv * mv;
    let maxS2 = 0;
    for (let i = 0; i < n; i++) {
      let vx = vel[2 * i] * damp + dt * gx;
      let vy = vel[2 * i + 1] * damp + dt * gy;
      const s2 = vx * vx + vy * vy;
      if (s2 > mv2) {
        const k = mv / Math.sqrt(s2);
        vx *= k;
        vy *= k;
      } else if (s2 > maxS2) maxS2 = s2;
      vel[2 * i] = vx;
      vel[2 * i + 1] = vy;
      pos[2 * i] += vx * dt;
      pos[2 * i + 1] += vy * dt;
      age[i] += dt;
    }
    this.maxSpeed = Math.sqrt(maxS2);
  }

  /** add velocity toward (vx,vy) for particles near (x,y) */
  stir(x: number, y: number, radius: number, vx: number, vy: number, strength: number) {
    const n = this.numParticles;
    const pos = this.pos;
    const vel = this.vel;
    const r2 = radius * radius;
    for (let i = 0; i < n; i++) {
      const dx = pos[2 * i] - x;
      const dy = pos[2 * i + 1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const w = (1 - d2 / r2) * strength;
      vel[2 * i] += (vx - vel[2 * i]) * w;
      vel[2 * i + 1] += (vy - vel[2 * i + 1]) * w;
    }
  }

  /** radial impulse (splash, explosion) */
  blast(x: number, y: number, radius: number, speed: number) {
    const n = this.numParticles;
    const pos = this.pos;
    const vel = this.vel;
    const r2 = radius * radius;
    for (let i = 0; i < n; i++) {
      const dx = pos[2 * i] - x;
      const dy = pos[2 * i + 1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const w = (1 - d / radius) * speed;
      vel[2 * i] += (dx / d) * w;
      vel[2 * i + 1] += (dy / d) * w;
      this.foam[i] = Math.min(1, this.foam[i] + 0.5 * (1 - d / radius));
    }
  }

  /**
   * Drain at (x, floor): swirl, pull and remove particles.
   * Returns the number removed.
   */
  drain(x: number, dt: number, strength: number, maxRemove: number): number {
    const n = this.numParticles;
    const pos = this.pos;
    const vel = this.vel;
    const y = this.floorY;
    const R = 260 * strength + 60;
    const R2 = R * R;
    const sink = this.h * 1.6;
    let removed = 0;
    for (let i = n - 1; i >= 0; i--) {
      const dx = pos[2 * i] - x;
      const dy = pos[2 * i + 1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < sink * sink && removed < maxRemove) {
        this.removeParticle(i);
        removed++;
        continue;
      }
      if (d2 > R2) continue;
      const d = Math.sqrt(d2) + 1e-3;
      const w = 1 - d / R;
      const pull = 2600 * strength * w * w;
      // pull toward the drain, swirl around it
      vel[2 * i] += (-dx / d) * pull * dt + (-dy / d) * pull * 0.9 * dt;
      vel[2 * i + 1] += (-dy / d) * pull * dt + (dx / d) * pull * 0.9 * dt;
    }
    return removed;
  }

  // ---------------------------------------------------------------- separation

  private buildHash() {
    const n = this.numParticles;
    const pos = this.pos;
    const inv = this.pInvSpacing;
    const pnx = this.pNumX;
    const pny = this.pNumY;
    const off = this.h; // grid is shifted by one cell
    const count = this.numCellParticles;
    const first = this.firstCellParticle;
    const ids = this.cellParticleIds;
    count.fill(0);
    for (let i = 0; i < n; i++) {
      const xi = clamp(Math.floor((pos[2 * i] + off) * inv), 0, pnx - 1);
      const yi = clamp(Math.floor((pos[2 * i + 1] + off) * inv), 0, pny - 1);
      count[xi * pny + yi]++;
    }
    let f = 0;
    for (let i = 0; i < this.pNumCells; i++) {
      f += count[i];
      first[i] = f;
    }
    first[this.pNumCells] = f;
    for (let i = 0; i < n; i++) {
      const xi = clamp(Math.floor((pos[2 * i] + off) * inv), 0, pnx - 1);
      const yi = clamp(Math.floor((pos[2 * i + 1] + off) * inv), 0, pny - 1);
      const c = xi * pny + yi;
      first[c]--;
      ids[first[c]] = i;
    }
  }

  /**
   * Separate overlapping particles. Walks the hash cell by cell with a half
   * stencil so every pair is handled once, which is about twice as fast as
   * visiting pairs from both sides.
   */
  pushParticlesApart(iters: number) {
    this.buildHash();
    if (++this.reorderCounter >= 24) {
      this.reorderCounter = 0;
      this.reorderByCell();
      this.buildHash();
    }
    const pos = this.pos;
    const pnx = this.pNumX;
    const pny = this.pNumY;
    const first = this.firstCellParticle;
    const ids = this.cellParticleIds;
    const minDist = 2 * this.r;
    const minDist2 = minDist * minDist;
    for (let it = 0; it < iters; it++) {
      for (let xi = 0; xi < pnx; xi++) {
        for (let yi = 0; yi < pny; yi++) {
          const c = xi * pny + yi;
          const a = first[c];
          const b = first[c + 1];
          if (a === b) continue;
          for (let k = a; k < b; k++) {
            const i = ids[k];
            let px = pos[2 * i];
            let py = pos[2 * i + 1];
            // same cell, later particles
            for (let m = k + 1; m < b; m++) {
              const id = ids[m];
              let dx = pos[2 * id] - px;
              let dy = pos[2 * id + 1] - py;
              const d2 = dx * dx + dy * dy;
              if (d2 > minDist2 || d2 === 0) continue;
              const d = Math.sqrt(d2);
              const sc = (0.5 * (minDist - d)) / d;
              dx *= sc;
              dy *= sc;
              px -= dx;
              py -= dy;
              pos[2 * id] += dx;
              pos[2 * id + 1] += dy;
            }
            // half stencil of neighbour cells
            for (let nb = 0; nb < 4; nb++) {
              const nx = nb === 3 ? xi : xi + 1;
              const ny = nb === 0 ? yi - 1 : nb === 1 ? yi : yi + 1;
              if (nx >= pnx || ny < 0 || ny >= pny) continue;
              const cc = nx * pny + ny;
              const a2 = first[cc];
              const b2 = first[cc + 1];
              for (let m = a2; m < b2; m++) {
                const id = ids[m];
                let dx = pos[2 * id] - px;
                let dy = pos[2 * id + 1] - py;
                const d2 = dx * dx + dy * dy;
                if (d2 > minDist2 || d2 === 0) continue;
                const d = Math.sqrt(d2);
                const sc = (0.5 * (minDist - d)) / d;
                dx *= sc;
                dy *= sc;
                px -= dx;
                py -= dy;
                pos[2 * id] += dx;
                pos[2 * id + 1] += dy;
              }
            }
            pos[2 * i] = px;
            pos[2 * i + 1] = py;
          }
        }
      }
    }
  }

  private reorderCounter = 0;
  private scratch2: Float32Array | null = null;
  private scratch1: Float32Array | null = null;

  /** store particles in hash-cell order so neighbours sit close in memory */
  private reorderByCell() {
    const n = this.numParticles;
    if (!this.scratch2) {
      this.scratch2 = new Float32Array(2 * this.maxParticles);
      this.scratch1 = new Float32Array(this.maxParticles);
    }
    const ids = this.cellParticleIds;
    this.onReorder?.(ids, n);
    const s2 = this.scratch2;
    const s1 = this.scratch1!;
    const perm = (src: Float32Array, stride: number, tmp: Float32Array) => {
      if (stride === 2) {
        for (let k = 0; k < n; k++) {
          const i = ids[k];
          tmp[2 * k] = src[2 * i];
          tmp[2 * k + 1] = src[2 * i + 1];
        }
        src.set(tmp.subarray(0, 2 * n));
      } else {
        for (let k = 0; k < n; k++) tmp[k] = src[ids[k]];
        src.set(tmp.subarray(0, n));
      }
    };
    perm(this.pos, 2, s2);
    perm(this.vel, 2, s2);
    perm(this.foam, 1, s1);
    perm(this.age, 1, s1);
  }

  // ---------------------------------------------------------------- obstacles

  /** mark walls and bodies as solid; write body velocities on their faces */
  setSolids(bodies: FluidObstacle[]) {
    const h = this.h;
    const nY = this.fNumY;
    const nxA = this.nxA;
    const nyA = this.nyA;
    const s = this.s;
    const u = this.u;
    const v = this.v;
    const cb = this.cellBody;
    const W = this.W;
    const H = this.H;
    const floor = this.floorY;
    // cell (i,j) centre in content coords: ((i-0.5)h, (j-0.5)h)
    for (let i = 0; i < this.fNumX; i++) {
      const cx = (i - 0.5) * h;
      for (let j = 0; j < nY; j++) {
        const cy = (j - 0.5) * h;
        const idx = i * nY + j;
        cb[idx] = -1;
        const solid = i === 0 || j === 0 || i >= nxA - 1 || j >= nyA - 1 || cx > W || cy > H || cy < floor;
        s[idx] = solid ? 0 : 1;
        if (solid) {
          // static walls: no flow through any face of a wall cell
          u[idx] = 0;
          v[idx] = 0;
          if (i + 1 < this.fNumX) u[idx + nY] = 0;
          if (j + 1 < nY) v[idx + 1] = 0;
        }
      }
    }
    // cells the mask turns solid (ice) are static walls too
    const mask = this.solidMask;
    if (mask) {
      for (let i = 1; i < nxA - 1; i++) {
        const cx = (i - 0.5) * h;
        if (cx > W) break;
        for (let j = 1; j < nyA - 1; j++) {
          const idx = i * nY + j;
          if (s[idx] === 0) continue;
          if (!mask(cx, (j - 0.5) * h)) continue;
          s[idx] = 0;
          u[idx] = 0;
          v[idx] = 0;
          u[idx + nY] = 0;
          v[idx + 1] = 0;
        }
      }
    }
    for (let b = 0; b < bodies.length; b++) {
      const o = bodies[b];
      const c = Math.cos(o.angle);
      const sn = Math.sin(o.angle);
      const ex = Math.abs(c) * o.hx + Math.abs(sn) * o.hy;
      const ey = Math.abs(sn) * o.hx + Math.abs(c) * o.hy;
      const i0 = clamp(Math.floor((o.x - ex) * this.invH + 1), 1, nxA - 2);
      const i1 = clamp(Math.ceil((o.x + ex) * this.invH + 1), 1, nxA - 2);
      const j0 = clamp(Math.floor((o.y - ey) * this.invH + 1), 1, nyA - 2);
      const j1 = clamp(Math.ceil((o.y + ey) * this.invH + 1), 1, nyA - 2);
      // shrink a little so thin bodies do not wall off the water
      const hx = o.hx - 0.35 * h;
      const hy = o.hy - 0.35 * h;
      if (hx <= 0 || hy <= 0) continue;
      for (let i = i0; i <= i1; i++) {
        const cx = (i - 0.5) * h - o.x;
        for (let j = j0; j <= j1; j++) {
          const cy = (j - 0.5) * h - o.y;
          const lx = c * cx + sn * cy;
          const ly = -sn * cx + c * cy;
          if (lx < -hx || lx > hx || ly < -hy || ly > hy) continue;
          const idx = i * nY + j;
          if (s[idx] === 0) continue;
          s[idx] = 0;
          cb[idx] = b;
          // rigid velocity on the cell's faces (u faces share the centre's y,
          // v faces share its x)
          const uf = o.vx - o.omega * cy;
          const vf = o.vy + o.omega * cx;
          u[idx] = uf;
          u[idx + nY] = uf;
          v[idx] = vf;
          v[idx + 1] = vf;
        }
      }
    }
  }

  handleCollisions(bodies: FluidObstacle[]) {
    const n = this.numParticles;
    const pos = this.pos;
    const vel = this.vel;
    const r = this.r;
    const minX = r;
    const maxX = this.W - r;
    const minY = this.floorY + r;
    const maxY = this.H - r;

    // bodies first: push particles out of each oriented box through the
    // nearest face that opens into the tank (never into a wall or the floor,
    // which would trap water under a piece resting there)
    if (bodies.length) {
      const inv = this.pInvSpacing;
      const pnx = this.pNumX;
      const pny = this.pNumY;
      const off = this.h;
      const first = this.firstCellParticle;
      const ids = this.cellParticleIds;
      const band = 1.6 * this.h;
      for (let b = 0; b < bodies.length; b++) {
        const o = bodies[b];
        o.fluidVx = 0;
        o.fluidVy = 0;
        o.fluidCount = 0;
        o.pushed = 0;
        const c = Math.cos(o.angle);
        const sn = Math.sin(o.angle);
        const hx = o.hx + r;
        const hy = o.hy + r;
        const ex = Math.abs(c) * hx + Math.abs(sn) * hy + band;
        const ey = Math.abs(sn) * hx + Math.abs(c) * hy + band;
        const x0 = clamp(Math.floor((o.x - ex + off) * inv), 0, pnx - 1);
        const x1 = clamp(Math.floor((o.x + ex + off) * inv), 0, pnx - 1);
        const y0 = clamp(Math.floor((o.y - ey + off) * inv), 0, pny - 1);
        const y1 = clamp(Math.floor((o.y + ey + off) * inv), 0, pny - 1);
        let fvx = 0;
        let fvy = 0;
        let fc = 0;
        let pushed = 0;
        for (let xi = x0; xi <= x1; xi++) {
          for (let yi = y0; yi <= y1; yi++) {
            const cc = xi * pny + yi;
            const a = first[cc];
            const e = first[cc + 1];
            for (let k = a; k < e; k++) {
              const id = ids[k];
              const dx = pos[2 * id] - o.x;
              const dy = pos[2 * id + 1] - o.y;
              const lx = c * dx + sn * dy;
              const ly = -sn * dx + c * dy;
              const ax = Math.abs(lx);
              const ay = Math.abs(ly);
              if (ax > hx + band || ay > hy + band) continue;
              if (ax >= hx || ay >= hy) {
                fvx += vel[2 * id];
                fvy += vel[2 * id + 1];
                fc++;
                continue;
              }
              // the four exits, nearest first; take the first that lands in
              // open water (inside the tank, outside every other piece)
              const d0 = hx - lx;
              const d1 = hx + lx;
              const d2 = hy - ly;
              const d3 = hy + ly;
              let order = 0;
              // sort the four distances (tiny insertion sort on indices)
              const ds = [d0, d1, d2, d3];
              const ord = [0, 1, 2, 3];
              for (let q = 1; q < 4; q++) {
                const oq = ord[q];
                let r2 = q - 1;
                while (r2 >= 0 && ds[ord[r2]] > ds[oq]) {
                  ord[r2 + 1] = ord[r2];
                  r2--;
                }
                ord[r2 + 1] = oq;
              }
              let bx = 0;
              let by = 0;
              let bnx = 0;
              let bny = 0;
              let found = false;
              let upBest = -2;
              for (let q = 0; q < 4; q++) {
                const f = ord[q];
                const qx = f === 0 ? hx : f === 1 ? -hx : lx;
                const qy = f === 2 ? hy : f === 3 ? -hy : ly;
                const nlx = f === 0 ? 1 : f === 1 ? -1 : 0;
                const nly = f === 2 ? 1 : f === 3 ? -1 : 0;
                const wx = o.x + c * qx - sn * qy;
                const wy = o.y + sn * qx + c * qy;
                const wnx = c * nlx - sn * nly;
                const wny = sn * nlx + c * nly;
                if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;
                if (!this.insideOther(bodies, b, wx, wy)) {
                  bx = wx;
                  by = wy;
                  bnx = wnx;
                  bny = wny;
                  found = true;
                  break;
                }
                // remember the most upward exit as the way out of a jam
                if (wny > upBest) {
                  upBest = wny;
                  bx = wx;
                  by = wy;
                  bnx = wnx;
                  bny = wny;
                  order = 1;
                }
              }
              if (!found && !order) {
                // every exit is outside the tank: leave through the nearest anyway
                const f = ord[0];
                const qx = f === 0 ? hx : f === 1 ? -hx : lx;
                const qy = f === 2 ? hy : f === 3 ? -hy : ly;
                bx = o.x + c * qx - sn * qy;
                by = o.y + sn * qx + c * qy;
                const nlx = f === 0 ? 1 : f === 1 ? -1 : 0;
                const nly = f === 2 ? 1 : f === 3 ? -1 : 0;
                bnx = c * nlx - sn * nly;
                bny = sn * nlx + c * nly;
              }
              pos[2 * id] = bx;
              pos[2 * id + 1] = by;
              const rx = bx - o.x;
              const ry = by - o.y;
              const bvx = o.vx - o.omega * ry;
              const bvy = o.vy + o.omega * rx;
              const pvx = vel[2 * id];
              const pvy = vel[2 * id + 1];
              const relN = (pvx - bvx) * bnx + (pvy - bvy) * bny;
              if (relN < 0) {
                vel[2 * id] = pvx - relN * bnx;
                vel[2 * id + 1] = pvy - relN * bny;
                pushed += -relN;
                this.foam[id] = Math.min(1, this.foam[id] + Math.min(0.35, Math.max(0, -relN - 500) * 0.00018));
              }
            }
          }
        }
        if (fc > 0) {
          o.fluidVx = fvx / fc;
          o.fluidVy = fvy / fc;
        }
        o.fluidCount = fc;
        o.pushed = pushed;
      }
    }

    // the glass walls have the last word
    let impact = 0;
    let impL = 0;
    let impR = 0;
    for (let i = 0; i < n; i++) {
      let x = pos[2 * i];
      let y = pos[2 * i + 1];
      if (x < minX) {
        x = minX;
        const vx = vel[2 * i];
        if (vx < 0) {
          impL += -vx;
          vel[2 * i] = 0;
        }
      }
      if (x > maxX) {
        x = maxX;
        const vx = vel[2 * i];
        if (vx > 0) {
          impR += vx;
          vel[2 * i] = 0;
        }
      }
      if (y < minY) {
        y = minY;
        if (vel[2 * i + 1] < 0) vel[2 * i + 1] = 0;
      }
      if (y > maxY) {
        y = maxY;
        const vy = vel[2 * i + 1];
        if (vy > 0) {
          impact += vy;
          vel[2 * i + 1] = 0;
        }
      }
      pos[2 * i] = x;
      pos[2 * i + 1] = y;
    }
    this.wallImpactL = impL;
    this.wallImpactR = impR;
    this.wallImpact = impL + impR + impact;
  }

  /** is a point inside any obstacle other than `skip`? */
  private insideOther(bodies: FluidObstacle[], skip: number, x: number, y: number) {
    for (let k = 0; k < bodies.length; k++) {
      if (k === skip) continue;
      const o = bodies[k];
      const dx = x - o.x;
      const dy = y - o.y;
      const rr = o.hx + o.hy + this.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      const c = Math.cos(o.angle);
      const sn = Math.sin(o.angle);
      const lx = c * dx + sn * dy;
      const ly = -sn * dx + c * dy;
      if (Math.abs(lx) < o.hx && Math.abs(ly) < o.hy) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- grid

  private updateParticleDensity() {
    const n = this.fNumY;
    const h = this.h;
    const h1 = this.invH;
    const h2 = 0.5 * h;
    const d = this.particleDensity;
    const pos = this.pos;
    const nxA = this.nxA;
    const nyA = this.nyA;
    d.fill(0);
    for (let i = 0; i < this.numParticles; i++) {
      const x = clamp(pos[2 * i] + h, h, (nxA - 1) * h);
      const y = clamp(pos[2 * i + 1] + h, h, (nyA - 1) * h);
      const x0 = Math.floor((x - h2) * h1);
      const tx = (x - h2 - x0 * h) * h1;
      const x1 = Math.min(x0 + 1, nxA - 2);
      const y0 = Math.floor((y - h2) * h1);
      const ty = (y - h2 - y0 * h) * h1;
      const y1 = Math.min(y0 + 1, nyA - 2);
      const sx = 1 - tx;
      const sy = 1 - ty;
      d[x0 * n + y0] += sx * sy;
      d[x1 * n + y0] += tx * sy;
      d[x1 * n + y1] += tx * ty;
      d[x0 * n + y1] += sx * ty;
    }
  }

  private transferVelocities(toGrid: boolean, flipRatio: number) {
    const n = this.fNumY;
    const h = this.h;
    const h1 = this.invH;
    const h2 = 0.5 * h;
    const pos = this.pos;
    const vel = this.vel;
    const cellType = this.cellType;
    const nxA = this.nxA;
    const nyA = this.nyA;
    const np = this.numParticles;

    if (toGrid) {
      this.prevU.set(this.u);
      this.prevV.set(this.v);
      this.du.fill(0);
      this.dv.fill(0);
      this.u.fill(0);
      this.v.fill(0);
      const s = this.s;
      for (let i = 0; i < this.fNumCells; i++) cellType[i] = s[i] === 0 ? SOLID_CELL : AIR_CELL;
      for (let i = 0; i < np; i++) {
        const xi = clamp(Math.floor((pos[2 * i] + h) * h1), 0, this.fNumX - 1);
        const yi = clamp(Math.floor((pos[2 * i + 1] + h) * h1), 0, this.fNumY - 1);
        const c = xi * n + yi;
        if (cellType[c] === AIR_CELL) cellType[c] = FLUID_CELL;
      }
    }

    for (let comp = 0; comp < 2; comp++) {
      const dx = comp === 0 ? 0 : h2;
      const dy = comp === 0 ? h2 : 0;
      const f = comp === 0 ? this.u : this.v;
      const prevF = comp === 0 ? this.prevU : this.prevV;
      const d = comp === 0 ? this.du : this.dv;
      const offset = comp === 0 ? n : 1;
      for (let i = 0; i < np; i++) {
        const x = clamp(pos[2 * i] + h, h, (nxA - 1) * h);
        const y = clamp(pos[2 * i + 1] + h, h, (nyA - 1) * h);
        const x0 = Math.min(Math.floor((x - dx) * h1), nxA - 2);
        const tx = (x - dx - x0 * h) * h1;
        const x1 = Math.min(x0 + 1, nxA - 2);
        const y0 = Math.min(Math.floor((y - dy) * h1), nyA - 2);
        const ty = (y - dy - y0 * h) * h1;
        const y1 = Math.min(y0 + 1, nyA - 2);
        const sx = 1 - tx;
        const sy = 1 - ty;
        const d0 = sx * sy;
        const d1 = tx * sy;
        const d2 = tx * ty;
        const d3 = sx * ty;
        const nr0 = x0 * n + y0;
        const nr1 = x1 * n + y0;
        const nr2 = x1 * n + y1;
        const nr3 = x0 * n + y1;
        if (toGrid) {
          const pv = vel[2 * i + comp];
          f[nr0] += pv * d0;
          d[nr0] += d0;
          f[nr1] += pv * d1;
          d[nr1] += d1;
          f[nr2] += pv * d2;
          d[nr2] += d2;
          f[nr3] += pv * d3;
          d[nr3] += d3;
        } else {
          const v0 = cellType[nr0] !== AIR_CELL || cellType[nr0 - offset] !== AIR_CELL ? 1 : 0;
          const v1 = cellType[nr1] !== AIR_CELL || cellType[nr1 - offset] !== AIR_CELL ? 1 : 0;
          const v2 = cellType[nr2] !== AIR_CELL || cellType[nr2 - offset] !== AIR_CELL ? 1 : 0;
          const v3 = cellType[nr3] !== AIR_CELL || cellType[nr3 - offset] !== AIR_CELL ? 1 : 0;
          const vv = vel[2 * i + comp];
          const dd = v0 * d0 + v1 * d1 + v2 * d2 + v3 * d3;
          if (dd > 0) {
            const picV = (v0 * d0 * f[nr0] + v1 * d1 * f[nr1] + v2 * d2 * f[nr2] + v3 * d3 * f[nr3]) / dd;
            const corr =
              (v0 * d0 * (f[nr0] - prevF[nr0]) +
                v1 * d1 * (f[nr1] - prevF[nr1]) +
                v2 * d2 * (f[nr2] - prevF[nr2]) +
                v3 * d3 * (f[nr3] - prevF[nr3])) /
              dd;
            const flipV = vv + corr;
            vel[2 * i + comp] = (1 - flipRatio) * picV + flipRatio * flipV;
          }
        }
      }
      if (toGrid) {
        for (let i = 0; i < f.length; i++) if (d[i] > 0) f[i] /= d[i];
        // solid cells keep the velocity written by setSolids (prev)
        for (let i = 0; i < nxA; i++) {
          for (let j = 0; j < nyA; j++) {
            const idx = i * n + j;
            const solid = cellType[idx] === SOLID_CELL;
            if (comp === 0 && (solid || (i > 0 && cellType[idx - n] === SOLID_CELL))) this.u[idx] = this.prevU[idx];
            if (comp === 1 && (solid || (j > 0 && cellType[idx - 1] === SOLID_CELL))) this.v[idx] = this.prevV[idx];
          }
        }
      }
    }
  }

  /** drift compensation strength, as a fraction of a cell per step */
  driftK = 0.45;

  private solveIdx = new Int32Array(0);
  private solveFlags = new Uint8Array(0);
  private solveInvS = new Float32Array(0);
  private solveDrift = new Float32Array(0);

  /**
   * Gauss-Seidel pressure projection. The water cells, their open faces,
   * 1/(open faces) and the drift-compensation term are gathered once, so the
   * iterations run over a tight list instead of the whole grid.
   */
  private solveIncompressibility(iters: number, dt: number) {
    const n = this.fNumY;
    const u = this.u;
    const v = this.v;
    const s = this.s;
    const cellType = this.cellType;
    const dens = this.particleDensity;
    const rest = this.restDensity;
    const omega = this.overRelaxation;
    const nxA = this.nxA;
    const nyA = this.nyA;
    if (this.solveIdx.length < this.fNumCells) {
      this.solveIdx = new Int32Array(this.fNumCells);
      this.solveFlags = new Uint8Array(this.fNumCells);
      this.solveInvS = new Float32Array(this.fNumCells);
      this.solveDrift = new Float32Array(this.fNumCells);
    }
    const idx = this.solveIdx;
    const flags = this.solveFlags;
    const invS = this.solveInvS;
    const drift = this.solveDrift;
    // over-packed cells push apart: (particles per cell over rest) is turned
    // into a velocity divergence in px/s, scaled by cell size per step
    const kd = (this.driftK * this.h) / dt / rest;
    let m = 0;
    for (let i = 1; i < nxA - 1; i++) {
      for (let j = 1; j < nyA - 1; j++) {
        const c = i * n + j;
        if (cellType[c] !== FLUID_CELL) continue;
        const sx0 = s[c - n];
        const sx1 = s[c + n];
        const sy0 = s[c - 1];
        const sy1 = s[c + 1];
        const ss = sx0 + sx1 + sy0 + sy1;
        if (ss === 0) continue;
        idx[m] = c;
        flags[m] = (sx0 > 0 ? 1 : 0) | (sx1 > 0 ? 2 : 0) | (sy0 > 0 ? 4 : 0) | (sy1 > 0 ? 8 : 0);
        invS[m] = omega / ss;
        const comp = dens[c] - rest;
        drift[m] = comp > 0 ? comp * kd : 0;
        m++;
      }
    }
    this.prevU.set(u);
    this.prevV.set(v);
    for (let it = 0; it < iters; it++) {
      for (let k = 0; k < m; k++) {
        const c = idx[k];
        const p = -(u[c + n] - u[c] + v[c + 1] - v[c] - drift[k]) * invS[k];
        const f = flags[k];
        if (f === 15) {
          u[c] -= p;
          u[c + n] += p;
          v[c] -= p;
          v[c + 1] += p;
        } else {
          if (f & 1) u[c] -= p;
          if (f & 2) u[c + n] += p;
          if (f & 4) v[c] -= p;
          if (f & 8) v[c + 1] += p;
        }
      }
    }
  }

  // ---------------------------------------------------------------- step

  step(dt: number, gx: number, gy: number, bodies: FluidObstacle[]) {
    this.integrate(dt, gx, gy);
    this.pushParticlesApart(this.separationIters);
    this.handleCollisions(bodies);
    this.transferVelocities(true, 0);
    this.updateParticleDensity();
    this.solveIncompressibility(this.pressureIters, dt);
    this.transferVelocities(false, this.flipRatio);
  }

  /** foam: grows where water is aerated or hit hard, decays over time */
  updateFoam(dt: number) {
    const n = this.numParticles;
    const pos = this.pos;
    const vel = this.vel;
    const foam = this.foam;
    const dens = this.particleDensity;
    const nY = this.fNumY;
    const h1 = this.invH;
    const rest = this.restDensity;
    const decay = Math.exp(-dt / 0.85);
    let ke = 0;
    let agit = 0;
    for (let i = 0; i < n; i++) {
      const vx = vel[2 * i];
      const vy = vel[2 * i + 1];
      const s2 = vx * vx + vy * vy;
      ke += s2;
      const xi = clamp(Math.floor((pos[2 * i] + this.h) * h1), 0, this.fNumX - 1);
      const yi = clamp(Math.floor((pos[2 * i + 1] + this.h) * h1), 0, nY - 1);
      const d = dens[xi * nY + yi] / rest;
      let f = foam[i] * decay;
      if (d < 0.55) {
        // airborne or at a broken surface: aerated
        const sp = Math.sqrt(s2);
        if (sp > 900) {
          f += (sp - 900) * 0.0009 * dt * 60 * (0.55 - d);
          agit += sp;
        }
      }
      foam[i] = f > 1 ? 1 : f;
    }
    this.kinetic = n > 0 ? ke / n : 0;
    this.surfaceAgitation = agit;
  }

  /**
   * Still water (the winter mode while it holds the water calm) has no spray
   * or crests, and a thin patch or a pocket inside it must not read as a dip
   * in the surface that then freezes in. With levelBridge > 0 only nearly
   * empty cells count as air, and a pocket of up to 2 + levelBridge cells
   * with real water above it is still water. 0 (the default): any two cells
   * under 0.3 of the rest density end a column's run.
   */
  levelBridge = 0;

  /**
   * Water level per grid column. Scans each column up from the floor through
   * water and body cells and stops at the first air gap, so spray and
   * overturning crests do not count. Columns whose run ends inside a body are
   * filled in from their neighbours (a floating card is not "the surface").
   */
  computeLevel() {
    const n = this.fNumY;
    const h = this.h;
    const dens = this.particleDensity;
    const cb = this.cellBody;
    const rest = this.restDensity;
    const nxA = this.nxA;
    const nyA = this.nyA;
    const L = this.level;
    const cov = this.levelCovered;
    const j0 = Math.max(1, Math.floor(this.floorY * this.invH + 1));
    // the last column whose centre is still inside the glass: the cells
    // beyond it are wall and must not be read as an empty tank
    const iMax = Math.max(1, Math.min(nxA - 2, Math.floor(this.W * this.invH + 0.5)));
    const maxGap = 2 + Math.max(0, Math.floor(this.levelBridge));
    const thin = this.levelBridge > 0 ? 0.15 : 0.3;
    for (let i = 1; i <= iMax; i++) {
      let top = this.floorY;
      let covered = 0;
      let gap = 0;
      for (let j = j0; j < nyA - 1; j++) {
        const idx = i * n + j;
        const d = dens[idx] / rest;
        const isBody = cb[idx] >= 0;
        if (d > thin || isBody) {
          // past a pocket (only reached with levelBridge): real water above
          // it carries the run on, a half-filled cell is still the pocket's
          // edge, and a body ends it
          if (gap >= 2) {
            if (isBody) break;
            if (d <= 0.5) {
              if (++gap >= maxGap) break;
              continue;
            }
          }
          gap = 0;
          if (isBody && d < 0.3) {
            covered = 1;
            top = (j - 1) * h;
          } else {
            covered = 0;
            // sub-cell estimate from the cell's fill
            top = (j - 1.5) * h + Math.min(1, d) * h;
          }
        } else {
          gap++;
          if (gap >= maxGap) break;
        }
      }
      L[i] = top;
      cov[i] = covered;
    }
    L[0] = L[1];
    cov[0] = cov[1];
    for (let i = iMax + 1; i < this.fNumX; i++) {
      L[i] = L[iMax];
      cov[i] = cov[iMax];
    }
    // inpaint covered spans
    let i = 0;
    while (i <= iMax) {
      if (!cov[i]) {
        i++;
        continue;
      }
      let k = i;
      while (k <= iMax && cov[k]) k++;
      const left = i > 0 ? L[i - 1] : k <= iMax ? L[k] : this.floorY;
      const right = k <= iMax ? L[k] : left;
      for (let m = i; m < k; m++) {
        const t = (m - i + 1) / (k - i + 1);
        L[m] = left + (right - left) * t;
      }
      i = k;
    }
  }

  /** water level at content x (px) */
  levelAt(x: number): number {
    const f = x * this.invH + 0.5; // column centre (i-0.5)h
    const i0 = clamp(Math.floor(f), 0, this.fNumX - 1);
    const i1 = clamp(i0 + 1, 0, this.fNumX - 1);
    const t = clamp(f - Math.floor(f), 0, 1);
    return this.level[i0] * (1 - t) + this.level[i1] * t;
  }

  /** grid velocity at content point (bilinear on the MAC grid) */
  velocityAt(x: number, y: number, out: { x: number; y: number }) {
    out.x = this.sampleField(x + this.h, y + this.h, 0);
    out.y = this.sampleField(x + this.h, y + this.h, 1);
    return out;
  }

  private sampleField(x: number, y: number, comp: number) {
    const n = this.fNumY;
    const h = this.h;
    const h1 = this.invH;
    const h2 = 0.5 * h;
    x = clamp(x, h, (this.fNumX - 1) * h);
    y = clamp(y, h, (this.fNumY - 1) * h);
    const dx = comp === 0 ? 0 : h2;
    const dy = comp === 0 ? h2 : 0;
    const f = comp === 0 ? this.u : this.v;
    const x0 = Math.min(Math.floor((x - dx) * h1), this.fNumX - 2);
    const tx = (x - dx - x0 * h) * h1;
    const x1 = Math.min(x0 + 1, this.fNumX - 2);
    const y0 = Math.min(Math.floor((y - dy) * h1), this.fNumY - 2);
    const ty = (y - dy - y0 * h) * h1;
    const y1 = Math.min(y0 + 1, this.fNumY - 2);
    const sx = 1 - tx;
    const sy = 1 - ty;
    return sx * sy * f[x0 * n + y0] + tx * sy * f[x1 * n + y0] + tx * ty * f[x1 * n + y1] + sx * ty * f[x0 * n + y1];
  }

  /** normalised particle density at a content point (0 = air, ~1 = water) */
  densityAt(x: number, y: number) {
    const xi = clamp(Math.floor((x + this.h) * this.invH), 0, this.fNumX - 1);
    const yi = clamp(Math.floor((y + this.h) * this.invH), 0, this.fNumY - 1);
    return this.particleDensity[xi * this.fNumY + yi] / this.restDensity;
  }

  /** is a content point inside a fluid cell? */
  isWater(x: number, y: number) {
    return this.densityAt(x, y) > 0.35;
  }
}
