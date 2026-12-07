import * as THREE from 'three';

/**
 * Fractures in the ice, kept as lines in content px (y up) and painted into
 * a canvas the composite shader reads:
 *   r  the fracture itself, a thin seam
 *   g  its plane: wider steps that the shader turns into refraction across it
 *   b  ice broken out (open water): holes around a released piece
 * Channels are painted with 'lighten' (a per-channel max), so overlapping
 * strokes never add up into beads at the joints.
 *
 * A crack zips out from where it starts at a few thousand px/s; only the part
 * that grew since the last frame is painted, and the texture is uploaded only
 * on the frames something changed.
 */

interface Seg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** seam width, px */
  w: number;
  /** distance from the crack's start to this segment's start */
  d0: number;
  len: number;
}

interface Crack {
  segs: Seg[];
  born: number;
  speed: number;
  total: number;
  /** how far it has been painted */
  drawn: number;
}

export interface Hole {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  /** the jagged outline, as radius factors around the ellipse */
  jag: number[];
  born: number;
  /** how far it had opened when last painted (0..1) */
  drawn: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

export class IceCracks {
  canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture | null = null;
  W = 0;
  H = 0;
  floor = 0;
  /** canvas px per content px */
  cs: number;
  cracks: Crack[] = [];
  holes: Hole[] = [];
  time = 0;
  /** the canvas changed since the texture was last uploaded */
  private dirty = false;
  /** how many fractures have been made (for the hint and the tests) */
  count = 0;

  constructor(cs: number) {
    this.cs = cs;
    this.ctx = this.canvas.getContext('2d')!;
  }

  get empty() {
    return this.cracks.length === 0 && this.holes.length === 0;
  }

  /** match the tank; a new size repaints everything */
  resize(W: number, H: number, floor: number) {
    this.floor = floor;
    const cw = Math.max(2, Math.ceil(W * this.cs));
    const ch = Math.max(2, Math.ceil(H * this.cs));
    const same = this.canvas.width === cw && this.canvas.height === ch;
    this.W = W;
    this.H = H;
    if (same && this.tex) return;
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.tex?.dispose();
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.repaint();
  }

  clear() {
    this.cracks = [];
    this.holes = [];
    this.count = 0;
    this.repaint();
  }

  /** stretch everything sideways when the tank is resized */
  scaleX(sx: number) {
    for (const c of this.cracks)
      for (const s of c.segs) {
        s.x0 *= sx;
        s.x1 *= sx;
      }
    for (const h of this.holes) {
      h.x *= sx;
      h.rx *= sx;
    }
  }

  private repaint() {
    const c = this.ctx;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    for (const k of this.cracks) {
      const d = k.drawn;
      k.drawn = 0;
      this.paintCrack(k, d);
    }
    for (const h of this.holes) {
      const d = h.drawn;
      h.drawn = 0;
      this.paintHole(h, d);
    }
    this.dirty = true;
  }

  /**
   * A crack from (x, y) heading `dir` (radians, y up), wandering and forking
   * as it goes. `inIce` stops it where the ice ends.
   */
  add(x: number, y: number, dir: number, len: number, width: number, inIce: (x: number, y: number) => boolean, delay = 0) {
    const segs: Seg[] = [];
    this.walk(x, y, dir, len, width, 0, 0, segs, inIce);
    if (!segs.length) return null;
    let total = 0;
    for (const s of segs) total = Math.max(total, s.d0 + s.len);
    const k: Crack = { segs, born: this.time + delay, speed: rand(2200, 3600), total, drawn: 0 };
    this.cracks.push(k);
    this.count++;
    return k;
  }

  /** a star of short fractures round a point: a tap, an impact */
  star(x: number, y: number, n: number, len: number, width: number, inIce: (x: number, y: number) => boolean) {
    const a0 = rand(0, Math.PI * 2);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
      this.add(x, y, a, len * rand(0.55, 1.15), width * rand(0.7, 1.1), inIce);
    }
  }

  private walk(x: number, y: number, dir: number, len: number, w: number, depth: number, d0: number, out: Seg[], inIce: (x: number, y: number) => boolean) {
    let d = 0;
    let a = dir;
    while (d < len) {
      const s = rand(6, 12);
      a += gauss() * 0.2;
      if (Math.random() < 0.06) a += rand(-0.6, 0.6);
      const nx = x + Math.cos(a) * s;
      const ny = y + Math.sin(a) * s;
      if (nx < 3 || nx > this.W - 3 || ny < this.floor + 3 || ny > this.H - 3 || !inIce(nx, ny)) break;
      const ww = w * (1 - (0.6 * d) / len);
      out.push({ x0: x, y0: y, x1: nx, y1: ny, w: ww, d0: d0 + d, len: s });
      x = nx;
      y = ny;
      d += s;
      if (depth < 2 && Math.random() < 0.075) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.walk(x, y, a + side * rand(0.45, 1.1), (len - d) * rand(0.3, 0.6), ww * 0.7, depth + 1, d0 + d, out, inIce);
      }
    }
  }

  /** ice broken out round a piece (an ellipse with a jagged edge) */
  hole(x: number, y: number, rx: number, ry: number, angle = 0, delay = 0) {
    const n = 28;
    const jag: number[] = [];
    for (let i = 0; i < n; i++) jag.push(rand(0.86, 1.1));
    const h: Hole = { x, y, rx, ry, angle, jag, born: this.time + delay, drawn: 0 };
    this.holes.push(h);
    return h;
  }

  inHole(x: number, y: number, pad = 0) {
    for (const h of this.holes) {
      if (h.drawn <= 0) continue;
      const k = h.drawn;
      const c = Math.cos(-h.angle);
      const s = Math.sin(-h.angle);
      const dx = x - h.x;
      const dy = y - h.y;
      const lx = (c * dx - s * dy) / (h.rx * k + pad);
      const ly = (s * dx + c * dy) / (h.ry * k + pad);
      if (lx * lx + ly * ly < 0.92) return true;
    }
    return false;
  }

  update(dt: number) {
    this.time += dt;
    for (const k of this.cracks) {
      if (k.drawn >= k.total || this.time < k.born) continue;
      this.paintCrack(k, Math.min(k.total, (this.time - k.born) * k.speed));
    }
    for (const h of this.holes) {
      if (h.drawn >= 1 || this.time < h.born) continue;
      // a hole opens in a few frames, the ice falling away from its middle
      const u = Math.min(1, (this.time - h.born) / 0.22);
      this.paintHole(h, 1 - (1 - u) * (1 - u));
    }
    if (this.dirty && this.tex) {
      this.tex.needsUpdate = true;
      this.dirty = false;
    }
  }

  /** paint a crack up to distance `to` from its start */
  private paintCrack(k: Crack, to: number) {
    const from = k.drawn;
    if (to <= from) return;
    const c = this.ctx;
    const cs = this.cs;
    const H = this.H;
    c.globalCompositeOperation = 'lighten';
    c.lineCap = 'round';
    c.lineJoin = 'round';
    // the plane (g) in three widening steps, then the seam (r) on top
    const passes: [string, (w: number) => number][] = [
      ['rgb(0,55,0)', (w) => (w * 4 + 5) * cs],
      ['rgb(0,125,0)', (w) => (w * 2 + 2.5) * cs],
      ['rgb(0,205,0)', (w) => (w * 1.1 + 1) * cs],
      ['rgb(240,0,0)', (w) => Math.max(0.8, w) * cs],
    ];
    for (const [col, width] of passes) {
      c.strokeStyle = col;
      for (const s of k.segs) {
        const a = Math.max(from, s.d0);
        const b = Math.min(to, s.d0 + s.len);
        if (b <= a) continue;
        const ta = (a - s.d0) / s.len;
        const tb = (b - s.d0) / s.len;
        c.lineWidth = width(s.w);
        c.beginPath();
        c.moveTo((s.x0 + (s.x1 - s.x0) * ta) * cs, (H - (s.y0 + (s.y1 - s.y0) * ta)) * cs);
        c.lineTo((s.x0 + (s.x1 - s.x0) * tb) * cs, (H - (s.y0 + (s.y1 - s.y0) * tb)) * cs);
        c.stroke();
      }
    }
    k.drawn = to;
    this.dirty = true;
  }

  private paintHole(h: Hole, k: number) {
    if (k <= h.drawn) return;
    const c = this.ctx;
    const cs = this.cs;
    const n = h.jag.length;
    const path = new Path2D();
    const ca = Math.cos(h.angle);
    const sa = Math.sin(h.angle);
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * Math.PI * 2;
      const j = h.jag[i % n];
      const lx = Math.cos(a) * h.rx * j * k;
      const ly = Math.sin(a) * h.ry * j * k;
      const x = (h.x + ca * lx - sa * ly) * cs;
      const y = (this.H - (h.y + sa * lx + ca * ly)) * cs;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    c.globalCompositeOperation = 'lighten';
    // a soft rim of slush, then the open water
    c.lineJoin = 'round';
    c.strokeStyle = 'rgb(0,0,110)';
    c.lineWidth = 14 * cs;
    c.stroke(path);
    c.fillStyle = 'rgb(0,0,255)';
    c.fill(path);
    h.drawn = k;
    this.dirty = true;
  }
}
