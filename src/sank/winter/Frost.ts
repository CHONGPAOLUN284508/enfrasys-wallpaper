/**
 * Frost on the browser window: fern-like ice crystals that grow in from its
 * edges, longest in the corners, over a soft white haze. The pattern is made
 * once for the window's size, as line segments each with a birth (0..1), and
 * painted onto a canvas inside the window as the frost's progress passes
 * their birth, so the crystals visibly grow. A thaw fades the canvas out.
 *
 * Window-local px, y down. Nothing here keeps its own time: the winter mode
 * sets `progress` and `opacity` from the engine's clock.
 */

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** segment record: x0 y0 x1 y1 width alpha birth */
const REC = 7;

export class Frost {
  progress = 0;
  opacity = 1;
  /** the crystals' line weight (a phone's small window wants finer ones) */
  lineScale = 1;
  private ctx: CanvasRenderingContext2D;
  private segs = new Float32Array(0);
  private nSegs = 0;
  private dots = new Float32Array(0);
  private nDots = 0;
  private blobs: { x: number; y: number; r: number; a: number; b: number }[] = [];
  private segAt = 0;
  private dotAt = 0;
  private blobAt = 0;
  private drawnP = 0;
  private w = 0;
  private h = 0;
  private q = 1;
  private shown = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private haze: HTMLElement,
    /** an explicit pixel ratio (`?pr=`) lifts the usual 2× cap */
    private pr?: number,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  /** forget the pattern and the paint */
  clear() {
    this.progress = 0;
    this.drawnP = 0;
    this.segAt = 0;
    this.dotAt = 0;
    this.blobAt = 0;
    this.w = 0;
    this.h = 0;
    this.canvas.width = 1;
    this.canvas.height = 1;
    this.show(false);
  }

  private show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.canvas.style.display = on ? 'block' : 'none';
    this.haze.style.display = on ? 'block' : 'none';
  }

  update(w: number, h: number, chromeH: number) {
    if (this.progress <= 0.0005 && this.drawnP <= 0) {
      this.show(false);
      return;
    }
    const q = this.pr ?? Math.min(2, window.devicePixelRatio || 1);
    if (Math.abs(w - this.w) > 1 || Math.abs(h - this.h) > 1 || q !== this.q) {
      this.q = q;
      this.generate(w, h, chromeH);
    }
    this.show(true);
    // grow: paint what was born since the last frame
    if (this.progress > this.drawnP) this.paintTo(this.progress);
    this.canvas.style.opacity = String(this.opacity);
    this.haze.style.opacity = String(Math.min(1, this.drawnP * 1.25) * this.opacity * 0.9);
  }

  // ---------------------------------------------------------------- pattern

  private generate(w: number, h: number, chromeH: number) {
    this.w = w;
    this.h = h;
    const q = this.q;
    this.canvas.width = Math.round(w * q);
    this.canvas.height = Math.round(h * q);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    const segs: number[] = [];
    const dots: number[] = [];
    this.blobs = [];
    const k = Math.min(w, h) / 830;
    const corners = [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ];
    const cornerK = (x: number, y: number) => {
      let d = Infinity;
      for (const [cx, cy] of corners) d = Math.min(d, Math.hypot(x - cx, y - cy));
      return Math.exp(-d / (150 * k + 40));
    };
    const seg = (x0: number, y0: number, x1: number, y1: number, wd: number, a: number, b: number) => {
      segs.push(x0, y0, x1, y1, wd, a, Math.min(0.999, b));
    };
    // one crystal: a stem with side branches at the ice's 60°, and twigs on those
    const grow = (x: number, y: number, dir: number, len: number, wd: number, a: number, b0: number, span: number, depth: number) => {
      let d = 0;
      let ang = dir;
      let next = rand(4, 9);
      let side = Math.random() < 0.5 ? 1 : -1;
      const bend = rand(-0.012, 0.012);
      while (d < len) {
        const s = rand(3.5, 6.5);
        ang += bend * s + rand(-0.05, 0.05);
        const nx = x + Math.cos(ang) * s;
        const ny = y + Math.sin(ang) * s;
        if (nx < -2 || ny < -2 || nx > w + 2 || ny > h + 2) break;
        const u = d / len;
        seg(x, y, nx, ny, wd * (1 - 0.6 * u), a * (1 - 0.45 * u), b0 + span * u);
        x = nx;
        y = ny;
        d += s;
        if (depth < 2 && d >= next) {
          next = d + rand(4, 10) * (depth ? 0.8 : 1);
          side = -side;
          const bl = (len - d) * rand(0.28, 0.55) * (depth ? 0.6 : 1);
          if (bl > 3) grow(x, y, ang + side * (Math.PI / 3 + rand(-0.12, 0.12)), bl, wd * 0.62, a * 0.85, b0 + span * u, span * (bl / len) * 0.9, depth + 1);
          if (depth === 0 && Math.random() < 0.35 && bl > 6) grow(x, y, ang - side * (Math.PI / 3 + rand(-0.12, 0.12)), bl * 0.7, wd * 0.55, a * 0.8, b0 + span * u, span * (bl / len) * 0.8, depth + 1);
        }
      }
    };
    // seeds round the edge; the toolbar's edge grows shorter crystals
    const edges: [number, number, number, number, number, number][] = [
      // x0, y0, x1, y1, inward normal angle, reach factor
      [0, 0, w, 0, Math.PI / 2, 0.55],
      [0, h, w, h, -Math.PI / 2, 1],
      [0, 0, 0, h, 0, 1],
      [w, 0, w, h, Math.PI, 1],
    ];
    for (const [x0, y0, x1, y1, nrm, rf] of edges) {
      const L = Math.hypot(x1 - x0, y1 - y0);
      for (let t = rand(0, 12); t < L; t += rand(12, 22)) {
        const x = x0 + ((x1 - x0) * t) / L;
        const y = y0 + ((y1 - y0) * t) / L;
        const c = cornerK(x, y);
        // over the toolbar the side edges reach less far, so it stays legible
        const inBar = y < chromeH ? 0.6 : 1;
        const reach = (24 + 120 * c + rand(0, 30)) * k * rf * inBar * (Math.random() < 0.18 ? 1.5 : 1);
        const b0 = (1 - c) * 0.32 + rand(0, 0.1);
        const span = 0.62 - 0.12 * c;
        grow(x, y, nrm + rand(-0.55, 0.55), reach, rand(1.0, 1.6) * this.lineScale, rand(0.55, 0.85), b0, span, 0);
        // rime: fine dots scattered in the band this crystal covers
        for (let i = 0; i < 6; i++) {
          const dd = reach * Math.pow(Math.random(), 1.6);
          const aa = nrm + rand(-1.2, 1.2);
          dots.push(x + Math.cos(aa) * dd, y + Math.sin(aa) * dd, rand(0.5, 1.3), rand(0.25, 0.7), Math.min(0.999, b0 + span * (dd / Math.max(1, reach))));
        }
        if (Math.random() < 0.25) this.blobs.push({ x, y, r: reach * rand(1.0, 1.8), a: rand(0.05, 0.11), b: b0 + 0.15 });
      }
    }
    // paint in the order they are born
    const n = segs.length / REC;
    const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => segs[a * REC + 6] - segs[b * REC + 6]);
    this.segs = new Float32Array(n * REC);
    idx.forEach((s, i) => this.segs.set(segs.slice(s * REC, s * REC + REC), i * REC));
    this.nSegs = n;
    const nd = dots.length / 5;
    const di = Array.from({ length: nd }, (_, i) => i).sort((a, b) => dots[a * 5 + 4] - dots[b * 5 + 4]);
    this.dots = new Float32Array(nd * 5);
    di.forEach((s, i) => this.dots.set(dots.slice(s * 5, s * 5 + 5), i * 5));
    this.nDots = nd;
    this.blobs.sort((a, b) => a.b - b.b);
    this.segAt = 0;
    this.dotAt = 0;
    this.blobAt = 0;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const p = this.drawnP;
    this.drawnP = 0;
    if (p > 0) this.paintTo(Math.max(p, this.progress));
  }

  private paintTo(p: number) {
    const c = this.ctx;
    const q = this.q;
    c.setTransform(q, 0, 0, q, 0, 0);
    c.lineCap = 'round';
    // the haze first, then the crystals and the rime over it
    while (this.blobAt < this.blobs.length && this.blobs[this.blobAt].b <= p) {
      const b = this.blobs[this.blobAt++];
      const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, `rgba(232,242,252,${b.a})`);
      g.addColorStop(1, 'rgba(232,242,252,0)');
      c.fillStyle = g;
      c.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    const S = this.segs;
    const from = this.segAt;
    let to = from;
    while (to < this.nSegs && S[to * REC + 6] <= p) to++;
    if (to > from) {
      // a soft glow under each crystal, then its bright line
      for (const glow of [true, false]) {
        for (let i = from; i < to; i++) {
          const o = i * REC;
          const a = S[o + 5];
          c.strokeStyle = glow ? `rgba(220,236,252,${(a * 0.16).toFixed(3)})` : `rgba(240,248,255,${a.toFixed(3)})`;
          c.lineWidth = glow ? S[o + 4] * 3.4 : S[o + 4];
          c.beginPath();
          c.moveTo(S[o], S[o + 1]);
          c.lineTo(S[o + 2], S[o + 3]);
          c.stroke();
        }
      }
      this.segAt = to;
    }
    const D = this.dots;
    while (this.dotAt < this.nDots && D[this.dotAt * 5 + 4] <= p) {
      const o = this.dotAt++ * 5;
      c.fillStyle = `rgba(245,250,255,${D[o + 3].toFixed(3)})`;
      c.beginPath();
      c.arc(D[o], D[o + 1], D[o + 2], 0, Math.PI * 2);
      c.fill();
    }
    this.drawnP = p;
  }
}
