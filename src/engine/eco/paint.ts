/**
 * Procedural paintings for the ecosystem: fish skins, plant blades, the crab.
 * Painted once on 2D canvases at 2x and uploaded as textures.
 */

export interface FishSkin {
  canvas: HTMLCanvasElement;
  /** body length and height in px (1x) */
  len: number;
  ht: number;
  /** where the tail fin starts (0..1 along the body, from the head) */
  tailStart: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function fishPath(ctx: CanvasRenderingContext2D, L: number, H: number, ox: number, oy: number, shape: number) {
  // head at the right (x = L), body ends at the peduncle (~0.22 L)
  const p = 0.24 * L;
  ctx.beginPath();
  ctx.moveTo(ox + L, oy);
  ctx.bezierCurveTo(ox + L * 0.98, oy - H * 0.42 * shape, ox + L * 0.72, oy - H * 0.52, ox + L * 0.5, oy - H * 0.5);
  ctx.bezierCurveTo(ox + L * 0.33, oy - H * 0.46, ox + p + L * 0.04, oy - H * 0.2, ox + p, oy - H * 0.11);
  ctx.lineTo(ox + p, oy + H * 0.11);
  ctx.bezierCurveTo(ox + p + L * 0.04, oy + H * 0.2, ox + L * 0.33, oy + H * 0.44, ox + L * 0.5, oy + H * 0.46);
  ctx.bezierCurveTo(ox + L * 0.74, oy + H * 0.48, ox + L * 0.98, oy + H * 0.36 * shape, ox + L, oy);
  ctx.closePath();
}

function finRays(ctx: CanvasRenderingContext2D, pts: [number, number][], from: [number, number], color: string, n: number) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.9;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const idx = t * (pts.length - 1);
    const a = pts[Math.floor(idx)];
    const b = pts[Math.min(pts.length - 1, Math.ceil(idx))];
    const f = idx - Math.floor(idx);
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
    ctx.stroke();
  }
  ctx.restore();
}

function scales(ctx: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number, s: number, color: string) {
  ctx.save();
  // overlapping scales: each one catches light on its upper rim and casts a
  // thin shadow under it, which is what makes a fish read as scaled
  for (let y = y0; y < y1; y += s * 0.62) {
    const row = Math.round((y - y0) / (s * 0.62));
    for (let x = x0 + (row % 2) * s * 0.5; x < x1; x += s * 0.95) {
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = s * 0.12;
      ctx.beginPath();
      ctx.arc(x + s * 0.06, y + s * 0.08, s * 0.55, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = s * 0.09;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.55, Math.PI * 0.62, Math.PI * 1.25);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export type Species = 'ember' | 'tetra' | 'tang' | 'angel' | 'gold';

/** a fish skin; texture is laid out head → right, tail fin at the left */
export function paintFish(species: Species): FishSkin {
  const S = 5; // texture px per px
  let L = 60;
  let H = 24;
  let tailLen = 0.36;
  let shape = 1;
  if (species === 'ember') {
    L = 66;
    H = 30;
    tailLen = 0.62;
  } else if (species === 'tetra') {
    L = 30;
    H = 9;
    tailLen = 0.28;
    shape = 0.8;
  } else if (species === 'tang') {
    L = 50;
    H = 27;
    tailLen = 0.32;
  } else if (species === 'angel') {
    L = 46;
    H = 40;
    tailLen = 0.34;
    shape = 1.25;
  } else if (species === 'gold') {
    L = 40;
    H = 17;
    tailLen = 0.36;
  }
  const tail = L * tailLen;
  const total = L + tail;
  const finH = species === 'angel' ? H * 1.6 : species === 'ember' ? H * 1.1 : H * 0.7;
  const TH = H + finH * 2;
  const c = document.createElement('canvas');
  c.width = Math.ceil(total * S);
  c.height = Math.ceil(TH * S);
  const ctx = c.getContext('2d')!;
  ctx.scale(S, S);
  const ox = tail;
  const oy = TH / 2;
  const p = 0.24 * L;

  // ---- palette
  type Pal = { top: string; mid: string; belly: string; fin: string; finEdge: string; stripe?: string };
  const pal: Record<Species, Pal> = {
    ember: { top: '#c73a12', mid: '#ff7a1f', belly: '#ffd2a1', fin: 'rgba(255,128,48,0.55)', finEdge: 'rgba(255,214,170,0.75)' },
    tetra: { top: '#4a5b63', mid: '#b9c7cc', belly: '#e9eef0', fin: 'rgba(220,235,240,0.28)', finEdge: 'rgba(255,255,255,0.35)' },
    tang: { top: '#06266e', mid: '#1766e6', belly: '#8cc4ff', fin: 'rgba(40,110,235,0.55)', finEdge: 'rgba(6,20,60,0.85)' },
    angel: { top: '#8f948f', mid: '#d9dbd3', belly: '#f3f1e6', fin: 'rgba(215,215,200,0.45)', finEdge: 'rgba(40,40,40,0.65)' },
    gold: { top: '#b8860b', mid: '#ffcf3a', belly: '#fff0b0', fin: 'rgba(255,205,60,0.6)', finEdge: 'rgba(255,240,190,0.7)' },
  };
  const P = pal[species];

  // ---- fins (behind the body)
  ctx.save();
  // tail fin
  const tailPts: [number, number][] = [];
  if (species === 'ember') {
    // long flowing veil tail
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const a = -1 + 2 * t;
      const r = tail * (0.82 + 0.18 * Math.cos(a * Math.PI * 1.5));
      tailPts.push([ox + p - r * (0.85 + 0.15 * Math.abs(a)), oy + a * finH * 0.95 * (0.9 + 0.1 * Math.sin(t * 9))]);
    }
  } else {
    const fork = species === 'tang' ? 0.25 : species === 'gold' ? 0.55 : 0.4;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const a = -1 + 2 * t;
      const depth = 1 - fork * (1 - Math.abs(a)) ** 2;
      tailPts.push([ox + p - tail * depth, oy + a * H * (species === 'tetra' ? 0.9 : 0.75)]);
    }
  }
  const g = ctx.createLinearGradient(ox + p, 0, ox + p - tail, 0);
  g.addColorStop(0, P.fin.replace(/[\d.]+\)$/, '0.85)'));
  g.addColorStop(1, P.fin);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(ox + p + 2, oy - H * 0.12);
  for (const pt of tailPts) ctx.lineTo(pt[0], pt[1]);
  ctx.lineTo(ox + p + 2, oy + H * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = P.finEdge;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  finRays(ctx, tailPts, [ox + p + 1, oy], 'rgba(255,255,255,0.22)', species === 'ember' ? 26 : 12);

  // dorsal & anal fins
  const dorsal = (sign: number, start: number, end: number, hgt: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = ox + L * (start + (end - start) * t);
      const prof = Math.sin(t * Math.PI) ** 0.7 * (1 - 0.3 * t);
      pts.push([x - hgt * 0.4 * t, oy + sign * (H * 0.42 + hgt * prof)]);
    }
    ctx.fillStyle = P.fin;
    ctx.beginPath();
    ctx.moveTo(ox + L * start, oy + sign * H * 0.4);
    for (const pt of pts) ctx.lineTo(pt[0], pt[1]);
    ctx.lineTo(ox + L * end, oy + sign * H * 0.38);
    ctx.closePath();
    ctx.fill();
    finRays(ctx, pts, [ox + L * (start + end) * 0.5, oy + sign * H * 0.2], 'rgba(255,255,255,0.16)', 9);
  };
  if (species === 'angel') {
    dorsal(-1, 0.25, 0.62, finH * 0.95);
    dorsal(1, 0.25, 0.6, finH * 0.85);
  } else if (species === 'ember') {
    dorsal(-1, 0.3, 0.66, finH * 0.65);
    dorsal(1, 0.28, 0.45, finH * 0.5);
  } else if (species === 'tang') {
    dorsal(-1, 0.18, 0.8, H * 0.22);
    dorsal(1, 0.2, 0.62, H * 0.2);
  } else {
    dorsal(-1, 0.42, 0.58, H * 0.45);
    dorsal(1, 0.32, 0.44, H * 0.35);
  }
  ctx.restore();

  // ---- body
  fishPath(ctx, L, H, ox, oy, shape);
  const bg = ctx.createLinearGradient(0, oy - H / 2, 0, oy + H / 2);
  bg.addColorStop(0, P.top);
  bg.addColorStop(0.45, P.mid);
  bg.addColorStop(1, P.belly);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  fishPath(ctx, L, H, ox, oy, shape);
  ctx.clip();
  // species patterns
  if (species === 'tetra') {
    const lg = ctx.createLinearGradient(ox + L * 0.25, 0, ox + L * 0.95, 0);
    lg.addColorStop(0, 'rgba(40,200,255,0.2)');
    lg.addColorStop(0.3, 'rgba(70,220,255,0.95)');
    lg.addColorStop(1, 'rgba(120,240,255,0.9)');
    ctx.fillStyle = lg;
    ctx.fillRect(ox + L * 0.24, oy - H * 0.2, L * 0.72, H * 0.2);
    ctx.fillStyle = 'rgba(230,30,40,0.85)';
    ctx.fillRect(ox + L * 0.22, oy + H * 0.02, L * 0.42, H * 0.4);
  } else if (species === 'angel') {
    ctx.fillStyle = 'rgba(25,25,25,0.75)';
    for (const fx of [0.36, 0.58, 0.8]) {
      ctx.beginPath();
      ctx.ellipse(ox + L * fx, oy, L * 0.035, H * 0.62, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (species === 'tang') {
    // electric blue damsel: a darker saddle, a scatter of bright iridescent
    // specks on the head, a faint dark spot at the base of the dorsal fin
    const sad = ctx.createLinearGradient(0, oy - H * 0.5, 0, oy);
    sad.addColorStop(0, 'rgba(4,16,60,0.55)');
    sad.addColorStop(1, 'rgba(4,16,60,0)');
    ctx.fillStyle = sad;
    ctx.fillRect(ox + L * 0.25, oy - H * 0.55, L * 0.6, H * 0.55);
    for (let i = 0; i < 40; i++) {
      const sx = ox + L * (0.55 + Math.random() * 0.4);
      const sy = oy + (Math.random() - 0.6) * H * 0.7;
      ctx.fillStyle = `rgba(${140 + Math.random() * 60},${220 + Math.random() * 35},255,${0.35 + Math.random() * 0.4})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.35 + Math.random() * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(5,12,40,0.6)';
    ctx.beginPath();
    ctx.ellipse(ox + L * 0.33, oy - H * 0.3, L * 0.05, H * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (species === 'ember') {
    // pearly gold sheen and a pale saddle
    const sh = ctx.createRadialGradient(ox + L * 0.62, oy - H * 0.18, 1, ox + L * 0.62, oy - H * 0.18, H * 0.9);
    sh.addColorStop(0, 'rgba(255,235,180,0.55)');
    sh.addColorStop(1, 'rgba(255,235,180,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(ox, oy - H, L, H * 2);
  }
  scales(ctx, ox + p, ox + L * 0.8, oy - H * 0.5, oy + H * 0.5, Math.max(1.4, H * 0.1), 'rgba(255,255,255,0.2)');
  // the gill cover casts a soft shadow onto the flank
  const gs = ctx.createRadialGradient(ox + L * 0.8, oy, H * 0.1, ox + L * 0.8, oy, H * 0.5);
  gs.addColorStop(0, 'rgba(0,0,0,0)');
  gs.addColorStop(0.75, 'rgba(0,0,0,0.12)');
  gs.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gs;
  ctx.fillRect(ox + L * 0.5, oy - H, L * 0.5, H * 2);
  // lateral line
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(ox + L * 0.82, oy - H * 0.16);
  ctx.quadraticCurveTo(ox + L * 0.5, oy - H * 0.2, ox + p, oy);
  ctx.stroke();
  // gill cover
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(ox + L * 0.95, oy, H * 0.42, Math.PI * 0.62, Math.PI * 1.38);
  ctx.stroke();
  // top light, belly shade
  const lt = ctx.createLinearGradient(0, oy - H / 2, 0, oy + H / 2);
  lt.addColorStop(0, 'rgba(255,255,255,0.22)');
  lt.addColorStop(0.3, 'rgba(255,255,255,0.0)');
  lt.addColorStop(0.75, 'rgba(0,0,0,0.0)');
  lt.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = lt;
  ctx.fillRect(ox, oy - H, L, H * 2);
  ctx.restore();

  // pectoral fin
  ctx.fillStyle = P.fin;
  ctx.beginPath();
  ctx.moveTo(ox + L * 0.74, oy + H * 0.08);
  ctx.quadraticCurveTo(ox + L * 0.58, oy + H * 0.35, ox + L * 0.56, oy + H * 0.2);
  ctx.quadraticCurveTo(ox + L * 0.64, oy + H * 0.1, ox + L * 0.74, oy + H * 0.08);
  ctx.fill();

  // eye: a dark pupil in a thin metallic iris, a tiny catch light
  const ex = ox + L * 0.86;
  const ey = oy - H * 0.1;
  const er = Math.max(1.3, H * 0.085);
  const iris = species === 'tetra' ? '#b9c9cf' : species === 'tang' ? '#2a3550' : '#c79a4a';
  const ig = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.3, er * 0.2, ex, ey, er * 1.25);
  ig.addColorStop(0, iris);
  ig.addColorStop(1, 'rgba(30,20,10,0.9)');
  ctx.fillStyle = ig;
  ctx.beginPath();
  ctx.arc(ex, ey, er * 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#060607';
  ctx.beginPath();
  ctx.arc(ex, ey, er * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(ex - er * 0.32, ey - er * 0.36, er * 0.22, 0, Math.PI * 2);
  ctx.fill();
  // mouth
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(ox + L * 0.995, oy + H * 0.04);
  ctx.lineTo(ox + L * 0.95, oy + H * 0.06);
  ctx.stroke();

  return { canvas: c, len: total, ht: TH, tailStart: tail / total + (p / total) * 0.6 };
}

/** a plant blade texture, base at the bottom (v = 0) */
export function paintBlade(kind: 'ribbon' | 'feather' | 'round'): HTMLCanvasElement {
  const W = kind === 'ribbon' ? 64 : 192;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  // natural aquarium greens: olive at the base to a sunlit yellow-green tip
  const green = (t: number, a = 1, k = 1) => {
    const r = Math.round((40 + 105 * t) * k);
    const g = Math.round((78 + 104 * t) * k);
    const b = Math.round((34 + 40 * t) * k);
    return `rgba(${r},${g},${b},${a})`;
  };
  if (kind === 'ribbon') {
    // a long eelgrass blade: full width, parallel fibres, a faint midrib
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, green(0.0, 1, 0.8));
    g.addColorStop(0.35, green(0.35));
    g.addColorStop(0.8, green(0.75));
    g.addColorStop(1, green(0.95));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(W * 0.1, H);
    ctx.bezierCurveTo(W * 0.04, H * 0.6, W * 0.06, H * 0.08, W * 0.5, 0);
    ctx.bezierCurveTo(W * 0.94, H * 0.08, W * 0.96, H * 0.6, W * 0.9, H);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.clip();
    // darker towards the edges (the blade curls), lighter in the middle
    const e = ctx.createLinearGradient(0, 0, W, 0);
    e.addColorStop(0, 'rgba(0,20,0,0.35)');
    e.addColorStop(0.3, 'rgba(0,0,0,0)');
    e.addColorStop(0.5, 'rgba(255,255,220,0.08)');
    e.addColorStop(0.7, 'rgba(0,0,0,0)');
    e.addColorStop(1, 'rgba(0,20,0,0.35)');
    ctx.fillStyle = e;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) {
      const x = W * (0.16 + (0.68 * i) / 8);
      ctx.strokeStyle = `rgba(${i % 2 ? 210 : 20},${i % 2 ? 255 : 50},${i % 2 ? 190 : 10},0.12)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(W * 0.5 + (x - W * 0.5) * 0.15, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(220,255,200,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H);
    ctx.lineTo(W * 0.5, 10);
    ctx.stroke();
    // a little brown at the edges and specks of algae
    for (let i = 0; i < 160; i++) {
      const y = rnd(0, H);
      ctx.fillStyle = `rgba(${rnd(60, 110)},${rnd(60, 80)},20,${rnd(0.08, 0.22)})`;
      ctx.beginPath();
      ctx.ellipse(rnd(W * 0.1, W * 0.9), y, rnd(0.6, 2), rnd(1, 4), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (kind === 'feather') {
    // a stem with dense whorls of fine, forked leaflets (like cabomba)
    ctx.lineCap = 'round';
    for (let y = H - 14; y > 8; y -= 18) {
      const t = 1 - y / H;
      const len = W * (0.46 - 0.18 * t) * rnd(0.85, 1.05);
      for (let k = 0; k < 7; k++) {
        const a = Math.PI * (0.06 + (0.88 * k) / 6) + rnd(-0.06, 0.06);
        const lx = W / 2 + Math.cos(a) * len;
        const ly = y - Math.sin(a) * len * 0.32 - 10;
        const col = green(0.25 + 0.65 * t, 0.95);
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(W / 2, y);
        ctx.quadraticCurveTo((W / 2 + lx) / 2, y - 6, lx, ly);
        ctx.stroke();
        // the fork at the tip
        ctx.lineWidth = 2;
        for (const f of [-0.35, 0.35]) {
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + Math.cos(a + f) * len * 0.22, ly - Math.sin(a + f) * len * 0.1 - 3);
          ctx.stroke();
        }
      }
    }
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, green(0.05, 1, 0.75));
    g.addColorStop(1, green(0.7));
    ctx.strokeStyle = g;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(W / 2, H);
    ctx.lineTo(W / 2, 0);
    ctx.stroke();
  } else {
    // a stem with pairs of oval, fleshy leaves (like bacopa): pairs turn by a
    // quarter around the stem, so every other pair is seen edge-on
    ctx.strokeStyle = green(0.15, 1, 0.8);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(W / 2, H);
    ctx.lineTo(W / 2, 0);
    ctx.stroke();
    let pair = 0;
    for (let y = H - 30; y > 18; y -= 34 + Math.random() * 10, pair++) {
      const t = 1 - y / H;
      const size = (0.85 + 0.3 * Math.random()) * (1 - 0.25 * t);
      const faceOn = pair % 2 === 0;
      for (const side of [-1, 1]) {
        const lx = W / 2 + side * W * (faceOn ? 0.2 : 0.07) * size;
        const ly = y - 8 - (faceOn ? 0 : 6);
        const rx = W * (faceOn ? 0.2 : 0.075) * size;
        const ry = W * (faceOn ? 0.11 : 0.13) * size;
        const lg = ctx.createRadialGradient(lx - side * rx * 0.3, ly - ry * 0.5, 1, lx, ly, Math.max(rx, ry));
        lg.addColorStop(0, green(0.8 + 0.2 * t));
        lg.addColorStop(0.65, green(0.45 + 0.35 * t));
        lg.addColorStop(1, green(0.15 + 0.3 * t, 1, 0.75));
        ctx.fillStyle = lg;
        ctx.beginPath();
        // a pointed oval: two curves meeting at the tip
        const tipX = lx + side * rx;
        const baseX = lx - side * rx;
        ctx.moveTo(baseX, ly);
        ctx.quadraticCurveTo(lx, ly - ry * 1.4, tipX, ly - ry * 0.25);
        ctx.quadraticCurveTo(lx, ly + ry * 1.2, baseX, ly);
        ctx.fill();
        // the midrib and a lighter edge
        ctx.strokeStyle = 'rgba(225,255,205,0.32)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(baseX, ly);
        ctx.quadraticCurveTo(lx, ly - ry * 0.35, tipX, ly - ry * 0.25);
        ctx.stroke();
      }
    }
  }
  return c;
}

/** deterministic per-crab speckle so the shell texture does not flicker */
function seeded(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * The crab, seen from the front, for one walk phase. Drawn in a 96 × 60 box
 * (scaled by s): a soft shadow on the sand, eight jointed legs, a mottled
 * shell with a serrated rim, raised claws with toothed pincers and eyes on
 * stalks. `claw` (0..1) lifts and opens the claws.
 */
export function paintCrab(ctx: CanvasRenderingContext2D, w: number, h: number, phase: number, claw: number, s: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.scale(s, s);
  const W = w / s;
  const H = h / s;
  const cx = W / 2;
  const cy = H * 0.6;
  const ground = H - 3;
  // contact shadow
  const sh = ctx.createRadialGradient(cx, ground, 2, cx, ground, W * 0.42);
  sh.addColorStop(0, 'rgba(0,0,0,0.45)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, ground, W * 0.42, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // legs: four per side, three tapered segments each, banded and jointed,
  // with fine hairs on the outer segments
  const seg = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, light: number) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    const g = ctx.createLinearGradient(x0 + nx * w0, y0 + ny * w0, x0 - nx * w0, y0 - ny * w0);
    g.addColorStop(0, `rgb(${Math.round(150 + 90 * light)},${Math.round(44 + 50 * light)},${Math.round(16 + 24 * light)})`);
    g.addColorStop(0.45, `rgb(${Math.round(222 + 33 * light)},${Math.round(96 + 50 * light)},${Math.round(44 + 30 * light)})`);
    g.addColorStop(1, `rgb(${Math.round(110 + 50 * light)},${Math.round(30 + 20 * light)},10)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0 + nx * w0, y0 + ny * w0);
    ctx.lineTo(x1 + nx * w1, y1 + ny * w1);
    ctx.lineTo(x1 - nx * w1, y1 - ny * w1);
    ctx.lineTo(x0 - nx * w0, y0 - ny * w0);
    ctx.closePath();
    ctx.fill();
    // a darker joint
    ctx.fillStyle = 'rgba(70,16,5,0.75)';
    ctx.beginPath();
    ctx.arc(x1, y1, w1 * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,210,170,0.5)';
    ctx.beginPath();
    ctx.arc(x1 - nx * w1 * 0.3, y1 - ny * w1 * 0.3, w1 * 0.4, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const side of [-1, 1]) {
    for (let i = 3; i >= 0; i--) {
      const ph = phase * 1.4 + i * 1.25 + (side > 0 ? Math.PI : 0);
      const lift = Math.max(0, Math.sin(ph)) * 3.5;
      const bx = cx + side * (11 + i * 2.2);
      const by = cy + 2 + i * 1.1;
      const reach = 17 + i * 3.2;
      const kx = bx + side * reach * 0.5;
      const ky = by - 10 + i * 1.4 - lift;
      const fx = bx + side * reach + Math.cos(ph) * 1.6 * side;
      const fy = ground - 1 - lift * 0.5;
      const mx = (kx + fx) / 2 + side * 2;
      const my = (ky + fy) / 2 - 2;
      const light = 0.35 + 0.2 * (3 - i) / 3;
      seg(bx, by, kx, ky, 1.7, 1.35, light + 0.15);
      seg(kx, ky, mx, my, 1.3, 1.0, light);
      seg(mx, my, fx, fy, 1.0, 0.35, light - 0.1);
      // fine hairs along the last segment
      ctx.strokeStyle = 'rgba(120,40,15,0.55)';
      ctx.lineWidth = 0.3;
      for (let k = 1; k < 5; k++) {
        const t = k / 5;
        const hx = mx + (fx - mx) * t;
        const hy = my + (fy - my) * t;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + side * 1.4, hy - 0.8);
        ctx.stroke();
      }
    }
  }

  // claws on their arms
  for (const side of [-1, 1]) {
    const up = 6 + claw * 9;
    const ax = cx + side * 15;
    const ay = cy - 3;
    const ex = cx + side * (27 + claw * 2);
    const ey = cy - 12 - up;
    ctx.strokeStyle = 'rgba(70,15,5,0.6)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx + side * 30, cy - 4 - up * 0.2, ex, ey + 6);
    ctx.stroke();
    const ag = ctx.createLinearGradient(ax, ay, ex, ey);
    ag.addColorStop(0, '#c23a12');
    ag.addColorStop(1, '#ff6a2c');
    ctx.strokeStyle = ag;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx + side * 30, cy - 4 - up * 0.2, ex, ey + 6);
    ctx.stroke();
    // the hand
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * (0.35 - claw * 0.15));
    const hg = ctx.createRadialGradient(-side * 2, -2, 1, 0, 0, 10);
    hg.addColorStop(0, '#f09868');
    hg.addColorStop(0.5, '#de4c1c');
    hg.addColorStop(1, '#7c1c08');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // pincers: a fixed finger and a moving one, opening with `claw`
    const open = 0.25 + claw * 0.45;
    for (const f of [-1, 1]) {
      ctx.save();
      ctx.rotate(f * open * 0.6);
      ctx.fillStyle = f < 0 ? '#c94b22' : '#d85a2c';
      ctx.beginPath();
      ctx.moveTo(-3.2, -6);
      ctx.quadraticCurveTo(-4, -15, f * 1.2, -17);
      ctx.quadraticCurveTo(3.6, -13, 3, -6);
      ctx.closePath();
      ctx.fill();
      // teeth along the inner edge
      ctx.fillStyle = 'rgba(255,226,196,0.5)';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(f * -1.2 + (f < 0 ? 2.2 : -2.2) * 0.4, -8.5 - k * 2.4, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // a dark tip
      ctx.fillStyle = 'rgba(40,10,5,0.8)';
      ctx.beginPath();
      ctx.arc(f * 1.1, -16.4, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // knobs and pits on the palm
    for (let k = 0; k < 14; k++) {
      const a = seeded(k + side * 31) * Math.PI * 2;
      const r = Math.sqrt(seeded(k + 7 + side * 13)) * 5.5;
      ctx.fillStyle = seeded(k + 3) > 0.5 ? 'rgba(255,190,150,0.22)' : 'rgba(90,20,6,0.35)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.8, Math.sin(a) * r, 0.45 + seeded(k + 11) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // a narrow wet highlight along the top of the palm
    const ph = ctx.createRadialGradient(-side * 2.4, -3.5, 0.2, -side * 2.4, -3.5, 3.2);
    ph.addColorStop(0, 'rgba(255,246,236,0.42)');
    ph.addColorStop(1, 'rgba(255,246,236,0)');
    ctx.fillStyle = ph;
    ctx.beginPath();
    ctx.ellipse(-side * 2.4, -3.5, 1.3, 3.2, -side * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // shell
  const shellW = 22;
  const shellH = 13.5;
  ctx.save();
  ctx.beginPath();
  // a serrated front rim
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI + (i / 40) * Math.PI;
    const r = 1 + (i % 4 === 0 && i > 3 && i < 37 ? 0.06 : 0);
    const x = cx + Math.cos(a) * shellW * r;
    const y = cy - 2 + Math.sin(a) * shellH * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.quadraticCurveTo(cx + shellW * 0.9, cy + shellH * 0.55, cx, cy + shellH * 0.62);
  ctx.quadraticCurveTo(cx - shellW * 0.9, cy + shellH * 0.55, cx - shellW, cy - 2);
  ctx.closePath();
  const sg = ctx.createRadialGradient(cx - 6, cy - 10, 2, cx, cy - 2, shellW * 1.1);
  sg.addColorStop(0, '#f2a070');
  sg.addColorStop(0.3, '#e65a1e');
  sg.addColorStop(0.72, '#b9370c');
  sg.addColorStop(1, '#5c1404');
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.clip();
  // mottling
  for (let i = 0; i < 140; i++) {
    const a = seeded(i) * Math.PI * 2;
    const r = Math.sqrt(seeded(i + 99)) * shellW;
    const x = cx + Math.cos(a) * r;
    const y = cy - 4 + Math.sin(a) * r * 0.6;
    const big = seeded(i + 7) > 0.8;
    ctx.fillStyle = big ? `rgba(110,26,8,${0.1 + seeded(i + 3) * 0.12})` : `rgba(255,${180 + seeded(i + 5) * 30},140,${0.06 + seeded(i + 4) * 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, big ? 1.1 + seeded(i + 8) * 1.0 : 0.4 + seeded(i + 9) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // the grooves of the carapace
  // (the H-shaped groove of the carapace, faint so it does not read as a face)
  ctx.strokeStyle = 'rgba(90,20,8,0.2)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(cx - 8, cy - 8);
  ctx.quadraticCurveTo(cx - 3, cy - 4, cx - 3.5, cy + 1);
  ctx.moveTo(cx + 8, cy - 8);
  ctx.quadraticCurveTo(cx + 3, cy - 4, cx + 3.5, cy + 1);
  ctx.moveTo(cx - 3.2, cy - 3);
  ctx.lineTo(cx + 3.2, cy - 3);
  ctx.stroke();
  // a soft top light and a darker underside
  const tl = ctx.createLinearGradient(0, cy - shellH - 2, 0, cy + shellH * 0.6);
  tl.addColorStop(0, 'rgba(255,236,220,0.2)');
  tl.addColorStop(0.35, 'rgba(255,255,255,0)');
  tl.addColorStop(1, 'rgba(40,5,0,0.4)');
  ctx.fillStyle = tl;
  ctx.fillRect(cx - shellW - 2, cy - shellH - 4, shellW * 2 + 4, shellH * 2 + 6);
  ctx.restore();
  // a wet gloss on the carapace and a rim of reflected light
  const gl = ctx.createRadialGradient(cx - 7, cy - 9.5, 0.3, cx - 7, cy - 9.5, 6);
  gl.addColorStop(0, 'rgba(255,248,240,0.62)');
  gl.addColorStop(0.5, 'rgba(255,248,240,0.16)');
  gl.addColorStop(1, 'rgba(255,248,240,0)');
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.ellipse(cx - 7, cy - 9.5, 6, 1.8, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,228,0.32)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(cx + 1, cy - 1, shellW * 0.72, shellH * 0.7, 0, Math.PI * 1.15, Math.PI * 1.55);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,150,0.35)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 2, shellW - 0.8, shellH - 0.8, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  // eyes on stalks
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#c44d24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + side * 4, cy - 12);
    ctx.lineTo(cx + side * 6, cy - 20);
    ctx.stroke();
    ctx.fillStyle = '#0c0b0b';
    ctx.beginPath();
    ctx.arc(cx + side * 6.3, cy - 21.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx + side * 5.5, cy - 22.5, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
