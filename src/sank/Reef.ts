import { bendPlane, moveRig, rig, type Rig } from './joints';
import * as THREE from 'three';
import type { EcoContext } from '../engine/eco/Ecosystem';
import { Critters, SHEET_INFO, drawSheet } from './Critters';

/**
 * More life in the tank, beside the Ecosystem's fish, crabs and plants:
 * jellyfish and seahorses drift in the water, and the seabed has coral,
 * sea anemones, clams, starfish and shells. Everything moves by itself, is
 * pushed by the water (the fluid's velocity where it stands), and answers a
 * hand coming close: jellyfish pulse away, seahorses turn and leave,
 * anemones pull in their tentacles, clams snap shut, starfish wriggle off.
 *
 * Content px, y up (like the fluid); sizes are drawn for k = 1 and scaled.
 */
type Kind = 'jelly' | 'seahorse' | 'star' | 'coral' | 'fan' | 'anemone' | 'clam' | 'shell' | 'snail' | 'penguin' | 'sealion' | 'seal' | 'walrus';
/** the winter animals: in the water, up on the ice, or away */
/** 'out': swimming off to a side as the water freezes, to come back walking over the ice */
type Mode = 'hidden' | 'swim' | 'ice' | 'leave' | 'out';
const POLAR: Kind[] = ['penguin', 'sealion', 'seal', 'walrus'];
export interface WinterView {
  active: boolean;
  freeze: number;
  phase: string;
}

interface Thing {
  kind: Kind;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  w: number;
  h: number;
  fx: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  wait: number;
  phase: number;
  /** a hand came close: 1, fading back to 0 */
  react: number;
  /** anemones and clams: how open, 0 … 1 */
  open: number;
  facing: number;
  color: string;
  seed: number;
  frame: number;
  /** the winter animals */
  mode: Mode;
  /** sliding on the belly (penguins) or swimming: lying along the ice */
  prone: number;
  /** penguin flippers flapping, seal head raised: 0 … 1 */
  pose: number;
  alpha: number;
  /** the seals' heads, tails and flippers (joints.ts) */
  rig?: Rig;
  /** a penguin's stride, stroke or kick: whole cycles */
  cyc: number;
  /** a standing penguin's head: which way (toward us, up, down), how far, where to, when next, which way after */
  hd?: { g: number; v: number; aim: number; next: number; pend: number };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** canvas px per drawn px: fine enough for the sprites' size on screen */
const S = Math.min(3, 2.2 * Math.max(1, Math.min(1.5, window.devicePixelRatio || 1)));

/** the decorations rendered in 3D by tools/blender/reef.py, by kind and colour (?painted shows the drawings) */
const BAKED = new URLSearchParams(location.search).has('painted')
  ? {}
  : (import.meta.glob('../assets/reef/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>);
const hex = (rgb: string) => rgb.split(',').map((v) => (+v).toString(16).padStart(2, '0')).join('');

function seeded(seed: number) {
  let t = Math.floor(seed * 1e6) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** draw the frame at `at` (0..1 through its frames) of a thing's rendered sheet
 * (`<kind>-<colour>`); false when there is none or it is still loading */
function sheet(t: Thing, at: number) {
  const look = `${t.kind}-${hex(t.color)}`;
  const n = SHEET_INFO[look]?.frames ?? 0;
  return n > 0 && drawSheet(t.ctx, t.canvas.width, t.canvas.height, look, Math.floor(at * n));
}

// ---------------------------------------------------------------- painting (canvas px, y down)

function paintJelly(c: CanvasRenderingContext2D, W: number, H: number, pulse: number, t: number, rgb: string, lean: number) {
  c.clearRect(0, 0, W, H);
  const cx = W / 2;
  const by = H * 0.3;
  const rx = W * 0.4 * (1 - 0.2 * pulse);
  const ry = H * 0.2 * (1 + 0.15 * pulse);
  // tentacles trail behind the bell
  c.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const x0 = cx + (i / 8 - 0.5) * rx * 1.7;
    c.strokeStyle = `rgba(${rgb},0.6)`;
    c.lineWidth = 1.3 * S;
    c.beginPath();
    c.moveTo(x0, by);
    for (let j = 1; j <= 14; j++) {
      const f = j / 14;
      c.lineTo(x0 + Math.sin(t * 2.2 + j * 0.55 + i) * W * 0.07 * f + lean * f * W * 0.3, by + f * H * 0.66);
    }
    c.stroke();
  }
  // frilly oral arms
  for (let i = 0; i < 3; i++) {
    const x0 = cx + (i - 1) * rx * 0.3;
    c.strokeStyle = `rgba(${rgb},0.75)`;
    c.lineWidth = 4 * S;
    c.beginPath();
    c.moveTo(x0, by);
    for (let j = 1; j <= 10; j++) {
      const f = j / 10;
      c.lineTo(x0 + Math.sin(t * 1.6 + j * 0.8 + i * 2) * W * 0.05 + lean * f * W * 0.2, by + f * H * 0.45);
    }
    c.stroke();
  }
  // the bell: a dome with a scalloped rim
  const g = c.createRadialGradient(cx, by - ry * 0.4, 0, cx, by - ry * 0.2, rx * 1.1);
  g.addColorStop(0, 'rgba(255,255,255,0.8)');
  g.addColorStop(0.5, `rgba(${rgb},0.62)`);
  g.addColorStop(1, `rgba(${rgb},0.88)`);
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(cx, by, rx, ry * 2, 0, Math.PI, 0);
  for (let i = 8; i >= 0; i--) c.quadraticCurveTo(cx + (i / 8 - 0.5) * 2 * rx + rx / 8, by + ry * 0.3, cx + (i / 8 - 0.5) * 2 * rx, by);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  c.lineWidth = 1.2 * S;
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.ellipse(cx + (i - 1.5) * rx * 0.32, by - ry * 0.5, rx * 0.12, ry * 0.3, 0, 0, Math.PI * 2);
    c.fill();
  }
}

function paintSeahorse(c: CanvasRenderingContext2D, W: number, H: number, rgb: string) {
  const sx = W / 60;
  const sy = H / 120;
  c.save();
  c.scale(sx, sy);
  // the spine: a cubic from the neck to the tail, then a curl
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const u = 1 - t;
    const x = u * u * u * 30 + 3 * u * u * t * 54 + 3 * u * t * t * 40 + t * t * t * 30;
    const y = u * u * u * 30 + 3 * u * u * t * 52 + 3 * u * t * t * 84 + t * t * t * 92;
    pts.push([x, y, 7 + 5 * Math.sin(Math.min(1, t * 1.6) * Math.PI) * (1 - t * 0.5) - t * 3]);
  }
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const a = Math.PI * 0.6 + t * Math.PI * 1.7;
    const r = 9 * (1 - t * 0.75);
    pts.push([38 + Math.cos(a) * r, 98 + Math.sin(a) * r, 3.6 * (1 - t * 0.6)]);
  }
  // dorsal fin
  c.fillStyle = 'rgba(255,240,200,0.45)';
  c.beginPath();
  c.moveTo(50, 50);
  c.quadraticCurveTo(62, 60, 50, 72);
  c.closePath();
  c.fill();
  const g = c.createLinearGradient(20, 10, 55, 110);
  g.addColorStop(0, `rgb(${rgb})`);
  g.addColorStop(1, 'rgb(150,70,30)');
  c.fillStyle = g;
  for (const [x, y, r] of pts) {
    c.beginPath();
    c.arc(x, y, Math.max(1.2, r), 0, Math.PI * 2);
    c.fill();
  }
  // ridges across the body
  c.strokeStyle = 'rgba(90,40,15,0.35)';
  c.lineWidth = 0.9;
  for (let i = 2; i < 60; i += 4) {
    const [x, y, r] = pts[i];
    c.beginPath();
    c.moveTo(x - r * 0.8, y - 1);
    c.lineTo(x + r * 0.8, y + 1);
    c.stroke();
  }
  // head, snout, crown and eye
  c.fillStyle = `rgb(${rgb})`;
  c.beginPath();
  c.ellipse(27, 22, 9, 8, -0.3, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(20, 20);
  c.lineTo(6, 25);
  c.lineTo(6, 29);
  c.lineTo(22, 28);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(26, 15);
  c.lineTo(29, 7);
  c.lineTo(33, 14);
  c.closePath();
  c.fill();
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(26, 20, 2.6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#1a1010';
  c.beginPath();
  c.arc(25.6, 20, 1.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function paintStar(c: CanvasRenderingContext2D, W: number, H: number, rgb: string, seed: number) {
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) * 0.47;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? R * 0.42 : R;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else {
      const am = a - Math.PI / 10;
      const rm = R * 0.62;
      c.quadraticCurveTo(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, x, y);
    }
  }
  c.closePath();
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, 'rgb(255,214,170)');
  g.addColorStop(0.4, `rgb(${rgb})`);
  g.addColorStop(1, 'rgb(150,50,30)');
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = 'rgba(90,25,10,0.5)';
  c.lineWidth = 1.2 * S;
  c.stroke();
  const rnd = seeded(seed);
  c.fillStyle = 'rgba(255,236,210,0.8)';
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI / 2 + Math.floor(rnd() * 5) * ((2 * Math.PI) / 5);
    const r = rnd() * R * 0.85;
    c.beginPath();
    c.arc(cx + Math.cos(a) * r + (rnd() - 0.5) * 3, cy + Math.sin(a) * r + (rnd() - 0.5) * 3, 1.1 * S, 0, Math.PI * 2);
    c.fill();
  }
}

function paintCoral(c: CanvasRenderingContext2D, W: number, H: number, rgb: string, seed: number, fan: boolean) {
  const rnd = seeded(seed);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const tips: [number, number][] = [];
  const branch = (x: number, y: number, a: number, len: number, wd: number, depth: number) => {
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    c.strokeStyle = `rgb(${rgb})`;
    c.lineWidth = wd;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x2, y2);
    c.stroke();
    if (depth <= 0) {
      tips.push([x2, y2]);
      return;
    }
    const n = fan ? 2 : rnd() < 0.4 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const spread = fan ? 0.5 : 0.65;
      const na = a + (i / (n - 1) - 0.5) * spread * 2 + (rnd() - 0.5) * 0.3;
      branch(x2, y2, na, len * (fan ? 0.78 : 0.74) * (0.85 + rnd() * 0.3), wd * (fan ? 0.6 : 0.72), depth - 1);
    }
  };
  const base = W / 2;
  if (fan) branch(base, H, -Math.PI / 2, H * 0.24, 7 * S, 5);
  else for (let i = 0; i < 3; i++) branch(base + (i - 1) * W * 0.12, H, -Math.PI / 2 + (i - 1) * 0.35, H * 0.3, 11 * S, 4);
  // polyps at the tips
  c.fillStyle = 'rgba(255,240,235,0.75)';
  for (const [x, y] of tips) {
    c.beginPath();
    c.arc(x, y, (fan ? 1.6 : 3) * S, 0, Math.PI * 2);
    c.fill();
  }
}

function paintAnemone(c: CanvasRenderingContext2D, W: number, H: number, open: number, t: number, sway: number, rgb: string) {
  c.clearRect(0, 0, W, H);
  const top = H * 0.72;
  // the column
  const g = c.createLinearGradient(0, top, 0, H);
  g.addColorStop(0, `rgb(${rgb})`);
  g.addColorStop(1, 'rgb(90,30,50)');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(W * 0.32, H);
  c.quadraticCurveTo(W * 0.3, top, W * 0.36, top - H * 0.02);
  c.lineTo(W * 0.64, top - H * 0.02);
  c.quadraticCurveTo(W * 0.7, top, W * 0.68, H);
  c.closePath();
  c.fill();
  // tentacles, a fan that pulls in when touched
  c.lineCap = 'round';
  const n = 18;
  const L = H * 0.62 * (0.18 + 0.82 * open);
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1) - 0.5;
    const a = -Math.PI / 2 + f * 2.3 * (0.5 + 0.5 * open);
    const bend = Math.sin(t * 1.7 + i * 0.7) * 0.28 + sway;
    const x0 = W / 2 + f * W * 0.3;
    const y0 = top;
    const mx = x0 + Math.cos(a + bend * 0.5) * L * 0.55;
    const my = y0 + Math.sin(a + bend * 0.5) * L * 0.55;
    const x1 = x0 + Math.cos(a + bend) * L;
    const y1 = y0 + Math.sin(a + bend) * L;
    c.strokeStyle = `rgba(${rgb},0.92)`;
    c.lineWidth = 4.2 * S;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx, my, x1, y1);
    c.stroke();
    c.fillStyle = 'rgba(255,235,245,0.9)';
    c.beginPath();
    c.arc(x1, y1, 2.6 * S, 0, Math.PI * 2);
    c.fill();
  }
}

function paintClam(c: CanvasRenderingContext2D, W: number, H: number, open: number, rgb: string) {
  c.clearRect(0, 0, W, H);
  const cx = W / 2;
  const hy = H * 0.72;
  const rx = W * 0.46;
  const ry = H * 0.26;
  const lift = open * H * 0.3;
  // the inside, and a pearl
  if (open > 0.05) {
    c.fillStyle = 'rgb(250,190,200)';
    c.beginPath();
    c.ellipse(cx, hy - lift * 0.5, rx * 0.92, lift * 0.55 + 2, 0, 0, Math.PI * 2);
    c.fill();
    const pg = c.createRadialGradient(cx - 2, hy - lift * 0.55 - 2, 0, cx, hy - lift * 0.5, 7 * S);
    pg.addColorStop(0, '#fff');
    pg.addColorStop(1, 'rgb(220,215,235)');
    c.fillStyle = pg;
    c.beginPath();
    c.arc(cx, hy - lift * 0.5, Math.min(6 * S, lift * 0.45 + 1), 0, Math.PI * 2);
    c.fill();
  }
  const shell = (y: number, down: boolean) => {
    c.fillStyle = `rgb(${rgb})`;
    c.beginPath();
    c.ellipse(cx, y, rx, ry, 0, down ? 0 : Math.PI, down ? Math.PI : Math.PI * 2);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(80,60,70,0.35)';
    c.lineWidth = 1.2 * S;
    for (let i = 1; i < 8; i++) {
      const a = (down ? 0 : Math.PI) + (i / 8) * Math.PI;
      c.beginPath();
      c.moveTo(cx, y);
      c.lineTo(cx + Math.cos(a) * rx * 0.97, y + Math.sin(a) * ry * 0.97);
      c.stroke();
    }
  };
  shell(hy, true);
  shell(hy - lift, false);
}

function paintShell(c: CanvasRenderingContext2D, W: number, H: number, rgb: string, snail: boolean) {
  const cx = W / 2;
  const cy = H * 0.6;
  if (snail) {
    for (let i = 0; i < 5; i++) {
      const r = (W * 0.42 * (5 - i)) / 5;
      c.fillStyle = i % 2 ? `rgb(${rgb})` : 'rgb(240,225,205)';
      c.beginPath();
      c.arc(cx + i * W * 0.04, cy - i * H * 0.02, r, 0, Math.PI * 2);
      c.fill();
    }
    return;
  }
  c.fillStyle = `rgb(${rgb})`;
  c.beginPath();
  c.moveTo(cx, H * 0.95);
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    c.quadraticCurveTo(cx + Math.cos(a - 0.2) * W * 0.5, H * 0.9 + Math.sin(a - 0.2) * H * 0.85, cx + Math.cos(a) * W * 0.46, H * 0.9 + Math.sin(a) * H * 0.78);
  }
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(120,70,60,0.4)';
  c.lineWidth = 1 * S;
  for (let i = 1; i < 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    c.beginPath();
    c.moveTo(cx, H * 0.95);
    c.lineTo(cx + Math.cos(a) * W * 0.44, H * 0.9 + Math.sin(a) * H * 0.75);
    c.stroke();
  }
}

function paintSeal(c: CanvasRenderingContext2D, W: number, H: number, head: number, pup: boolean, walrus = false) {
  c.clearRect(0, 0, W, H);
  c.save();
  c.scale(W / 160, H / 80);
  const body = pup ? ['#fbfcfd', '#cfd8e0'] : walrus ? ['#c2907a', '#7e5646'] : ['#8a6446', '#4e3624'];
  // hind flippers
  c.fillStyle = body[1];
  c.beginPath();
  c.moveTo(22, 58);
  c.lineTo(4, 48);
  c.lineTo(6, 66);
  c.closePath();
  c.fill();
  // body
  const g = c.createLinearGradient(0, 30, 0, 78);
  g.addColorStop(0, body[0]);
  g.addColorStop(1, body[1]);
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(78, 58, pup ? 54 : 62, pup ? 19 : 18, 0, 0, Math.PI * 2);
  c.fill();
  // neck and head, raised with `head`
  const hy = 46 - head * 20;
  c.beginPath();
  c.moveTo(108, 46);
  c.quadraticCurveTo(128, hy + 4, 134, hy + 10);
  c.lineTo(122, 62);
  c.closePath();
  c.fill();
  c.beginPath();
  c.arc(136, hy, pup ? 17 : 14, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(150, hy + 4, 10, 7, 0, 0, Math.PI * 2);
  c.fill();
  // front flipper
  c.fillStyle = body[1];
  c.beginPath();
  c.ellipse(104, 72, 12, 5, 0.5, 0, Math.PI * 2);
  c.fill();
  // face
  c.fillStyle = '#121212';
  c.beginPath();
  c.arc(140, hy - 3, pup ? 4.5 : 2.6, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(158, hy + 2, 2.4, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(40,30,20,0.5)';
  c.lineWidth = 0.8;
  for (let i = -1; i <= 1; i++) {
    c.beginPath();
    c.moveTo(152, hy + 6);
    c.lineTo(166, hy + 6 + i * 4);
    c.stroke();
  }
  if (walrus) {
    // tusks under a bristly moustache
    c.fillStyle = '#f4efe2';
    for (const dx of [-3, 3]) {
      c.beginPath();
      c.moveTo(148 + dx, hy + 8);
      c.lineTo(146 + dx * 1.6, hy + 30);
      c.lineTo(152 + dx, hy + 9);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#a87a64';
    c.beginPath();
    c.ellipse(152, hy + 7, 9, 5, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// ---------------------------------------------------------------- the reef

const CORALS = ['247,120,120', '255,150,110', '230,110,170', '170,120,230', '255,190,120'];
const JELLIES = ['175,140,255', '255,140,205', '120,210,255'];

/** where the seabed things stand: kind, x (fraction of the width), size (drawn px at k = 1), colour */
const BED: [Kind, number, number, number, string][] = [
  ['coral', 0.24, 230, 260, CORALS[0]],
  ['fan', 0.375, 200, 240, CORALS[3]],
  ['coral', 0.5, 190, 210, CORALS[1]],
  ['fan', 0.62, 180, 220, CORALS[2]],
  ['coral', 0.735, 220, 250, CORALS[4]],
  ['coral', 0.82, 170, 190, CORALS[2]],
  ['anemone', 0.155, 150, 160, '255,120,150'],
  ['anemone', 0.46, 130, 140, '140,230,190'],
  ['anemone', 0.69, 150, 160, '255,170,90'],
  ['clam', 0.28, 110, 80, '205,190,215'],
  ['clam', 0.585, 100, 74, '230,205,180'],
  ['star', 0.11, 80, 80, '240,110,60'],
  ['star', 0.52, 66, 66, '250,150,70'],
  ['star', 0.77, 74, 74, '220,80,90'],
  ['star', 0.955, 70, 70, '245,170,60'],
  ['shell', 0.2, 50, 44, '245,200,185'],
  ['snail', 0.4, 44, 40, '215,150,110'],
  ['shell', 0.555, 46, 40, '240,215,170'],
  ['snail', 0.86, 46, 42, '200,140,150'],
  ['shell', 0.44, 40, 36, '250,225,215'],
];

export class Reef {
  things: Thing[] = [];
  private W = 1;
  private H = 1;
  private floor = 0;
  private k = 1;
  private time = 0;

  /** turtles, rays, octopus, puffers, eels, lobsters, polar bear, birds … */
  critters: Critters;

  constructor(
    private groups: { seabed: THREE.Group; fish: THREE.Group },
    /** let a bubble rise (content px) */
    private bubble: (x: number, y: number, r: number) => void,
    /** drawn over the water and the ice: animals up on the ice */
    private overlay: THREE.Scene,
    /** a splash at the surface (a diving bird) */
    splash: (x: number, y: number) => void,
  ) {
    this.critters = new Critters(groups.fish, overlay, splash);
    for (const [kind, fx, w, h, color] of BED) this.add(kind, fx, w, h, color);
    for (let i = 0; i < 3; i++) this.add('jelly', rand(0.15, 0.85), 130, 190, JELLIES[i]);
    this.add('seahorse', 0.33, 70, 130, '245,170,70');
    this.add('seahorse', 0.8, 64, 120, '240,200,90');
    // winter only: they swim in when the water starts to freeze
    for (let i = 0; i < 6; i++) this.add('penguin', 0.15 + i * 0.12, 150, 150, '');
    this.add('sealion', 0.72, 230, 115, '');
    this.add('seal', 0.3, 160, 80, '');
    this.add('walrus', 0.5, 270, 135, '');
  }

  private add(kind: Kind, fx: number, w: number, h: number, color: string) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * S);
    canvas.height = Math.ceil(h * S);
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    const polar = POLAR.includes(kind);
    const geo = polar ? bendPlane(w, h) : new THREE.PlaneGeometry(w, h);
    const swimmer = kind === 'jelly' || kind === 'seahorse' || polar;
    // the seabed things stand on their base, so they sway about it
    if (!swimmer) geo.translate(0, h / 2, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 }));
    mesh.frustumCulled = false;
    mesh.renderOrder = polar ? 7.5 : swimmer ? 7 : kind === 'star' || kind === 'shell' || kind === 'snail' ? 6 : 5.5;
    (swimmer ? this.groups.fish : this.groups.seabed).add(mesh);
    const seed = Math.random();
    const t: Thing = { kind, canvas, ctx, tex, mesh, w, h, fx, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, wait: rand(1, 6), phase: rand(0, 6), react: 0, open: 1, facing: Math.random() < 0.5 ? 1 : -1, color, seed, frame: 0, mode: polar ? 'hidden' : 'swim', prone: 0, pose: 0, alpha: polar ? 0 : 1, cyc: 0 };
    if (polar && kind !== 'penguin') t.rig = rig(mesh.material as THREE.Material, kind, w, h, false);
    const cw = canvas.width;
    const ch = canvas.height;
    if (kind === 'seahorse') paintSeahorse(ctx, cw, ch, color);
    if (kind === 'star') paintStar(ctx, cw, ch, color, seed);
    if (kind === 'coral' || kind === 'fan') paintCoral(ctx, cw, ch, color, seed, kind === 'fan');
    if (kind === 'shell' || kind === 'snail') paintShell(ctx, cw, ch, color, kind === 'snail');
    if (kind === 'sealion' || kind === 'seal' || kind === 'walrus') paintSeal(ctx, cw, ch, 0, kind === 'seal', kind === 'walrus');
    tex.needsUpdate = true;
    // the 3D render of the same drawing replaces it once it has loaded
    const url = BAKED[`../assets/reef/${kind}-${hex(color)}.webp`];
    if (url) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        tex.needsUpdate = true;
      };
      img.src = url;
    }
    this.things.push(t);
  }

  /** real seconds (the water's clock stops when it freezes; the shivering does not) */
  private clock = 0;
  private jolt = 0;

  /**
   * Something sudden at (x, y): a click, a splash, a knock on the ice.
   * Everything near it flinches and flees; in the ice, it struggles.
   */
  startle(x: number, y: number, strength = 1) {
    this.jolt = Math.max(this.jolt, strength);
    this.critters.startle(x, y, strength);
    const k = this.k;
    for (const t of this.things) {
      const ty = t.kind === 'jelly' || t.kind === 'seahorse' || POLAR.includes(t.kind) ? t.y : this.floor + t.h * k * 0.4;
      const d = Math.hypot(t.x - x, ty - y);
      if (d > 320 * strength) continue;
      t.react = 1;
      const away = t.x >= x ? 1 : -1;
      if (t.kind === 'jelly') {
        t.vx += away * 140;
        t.vy += (t.y >= y ? 1 : -1) * 90;
      }
      if (t.kind === 'seahorse' || t.kind === 'star') {
        t.tx = clamp(t.x + away * 220 * k, 30, this.W - 30);
        t.wait = 3;
      }
      if (POLAR.includes(t.kind) && t.mode !== 'hidden') {
        t.tx = clamp(t.x + away * rand(200, 340) * k, 40, this.W - 40);
        t.wait = rand(1.5, 3);
        // up on the ice a penguin hops and slides off on its belly; in the water they all dart
        if (t.mode === 'ice' && t.kind === 'penguin') {
          t.vy = 260 * k;
          t.prone = 0.001;
        }
        if (t.mode === 'swim') t.vx += away * 300 * k;
        t.pose = 1;
      }
    }
  }

  /** the tank's size; k scales everything (1 = drawn size). Cheap to call every frame. */
  layout(W: number, H: number, floor: number, k: number) {
    if (W === this.W && H === this.H && floor === this.floor && k === this.k) return;
    this.critters.layout(W, H, floor, k);
    const first = this.W === 1;
    const sx = W / this.W;
    this.W = W;
    this.H = H;
    this.floor = floor;
    this.k = k;
    for (const t of this.things) {
      t.mesh.scale.set(k * t.facing, k, 1);
      if (!first) {
        t.x *= sx;
        t.tx *= sx;
        continue;
      }
      t.x = t.tx = t.fx * W;
      if (t.kind === 'jelly') t.y = t.ty = floor + rand(0.35, 0.8) * (H - floor) * 0.5;
      if (t.kind === 'seahorse') t.y = t.ty = floor + rand(0.15, 0.35) * (H - floor) * 0.5;
    }
  }

  update(dt: number, c: EcoContext, pace: number, reveal: number, real = dt, w: WinterView | null = null) {
    this.time += dt;
    this.clock += real;
    this.jolt = Math.max(0, this.jolt - real * 1.5);
    const k = this.k;
    const p = c.pointer;
    const v = { x: 0, y: 0 };
    // how frozen the water is (0 once the ice has shattered)
    const fz = w && w.active && w.phase !== 'breaking' && w.phase !== 'broken' ? w.freeze : 0;
    this.critters.update(dt, c, pace, reveal, real, w);
    // a hard shake startles everything
    if (c.shake > 9000 && Math.random() < real * 2) this.startle(rand(0, c.W), rand(this.floor, c.H * 0.6), 0.8);
    for (const t of this.things) {
      if (POLAR.includes(t.kind)) {
        this.updatePolar(t, real, c, w, reveal);
        continue;
      }
      const level = c.fluid.levelAt(clamp(t.x, 0, c.W - 1));
      // a hand close by
      const hx = t.x;
      const hy = t.kind === 'jelly' || t.kind === 'seahorse' ? t.y : this.floor + t.h * k * 0.4;
      const near = p.inside && Math.hypot(p.x - hx, p.y - hy) < Math.max(70, Math.max(t.w, t.h) * k * 0.8);
      if (near) t.react = 1;
      else t.react = Math.max(0, t.react - dt * 0.6);
      t.phase += dt * pace;
      const ph = t.phase;
      const m = t.mesh;
      const flip = t.facing * k;
      switch (t.kind) {
        case 'jelly': {
          // pulse up, sink slowly, go where the water goes; a hand makes it pulse hard and away
          const rate = 0.45 + t.react * 0.9;
          const cyc = (ph * rate) % 1;
          const pulse = cyc < 0.3 ? Math.sin((cyc / 0.3) * Math.PI) : 0;
          c.fluid.velocityAt(clamp(t.x, 0, c.W - 1), t.y, v);
          t.vy += (pulse * 90 * (1 + t.react) - 14) * dt * pace;
          t.vx += (Math.sin(ph * 0.2 + t.seed * 9) * 6 - t.vx * 0.5) * dt;
          if (near) {
            const d = Math.hypot(t.x - p.x, t.y - p.y) + 1;
            t.vx += ((t.x - p.x) / d) * 160 * dt;
            t.vy += ((t.y - p.y) / d) * 120 * dt;
          }
          t.vy *= 1 - dt * 0.8;
          t.x += (t.vx + v.x * 0.8) * dt * pace;
          t.y += (t.vy + v.y * 0.8) * dt * pace;
          const top = level - t.h * k * 0.35;
          const bot = this.floor + t.h * k * 0.6;
          if (t.y > top) t.vy -= (t.y - top) * 4 * dt;
          if (t.y < bot) t.vy += (bot - t.y) * 4 * dt;
          t.x = clamp(t.x, 20, c.W - 20);
          t.y = clamp(t.y, bot - 10, Math.max(bot, top + 20));
          m.position.set(t.x, t.y, 0);
          m.rotation.z = clamp(-t.vx * 0.004, -0.35, 0.35);
          if (t.frame++ % 2 === 0) {
            // the 3D render's beat (tools/blender/reef3d.py), or the drawing while it loads
            if (!sheet(t, cyc)) paintJelly(t.ctx, t.canvas.width, t.canvas.height, pulse, this.time, t.color, clamp(-t.vx * 0.006, -0.4, 0.4));
            t.tex.needsUpdate = true;
          }
          break;
        }
        case 'seahorse': {
          // hovers upright, bobbing, and drifts slowly between spots near the bottom
          t.wait -= dt;
          if (t.wait <= 0 || near) {
            const away = near ? (t.x > p.x ? 1 : -1) : 0;
            t.tx = clamp(away ? t.x + away * rand(160, 260) * k : rand(0.08, 0.92) * c.W, 40, c.W - 40);
            t.ty = this.floor + rand(0.12, 0.4) * (level - this.floor);
            t.wait = near ? 3 : rand(4, 9);
          }
          const sp = (14 + t.react * 50) * pace;
          const dx = t.tx - t.x;
          const dy = t.ty - t.y;
          const dl = Math.hypot(dx, dy) || 1;
          c.fluid.velocityAt(clamp(t.x, 0, c.W - 1), t.y, v);
          t.vx += ((dx / dl) * Math.min(sp, dl) - t.vx) * dt * 1.5;
          t.vy += ((dy / dl) * Math.min(sp, dl) - t.vy) * dt * 1.5;
          t.x += (t.vx + v.x * 0.5) * dt;
          t.y += (t.vy + v.y * 0.5) * dt;
          t.y = clamp(t.y, this.floor + t.h * k * 0.5, Math.max(this.floor + t.h * k * 0.5, level - t.h * k * 0.6));
          if (Math.abs(t.vx) > 3) t.facing = t.vx > 0 ? -1 : 1;
          m.scale.x += (flip - m.scale.x) * Math.min(1, dt * 4);
          m.position.set(t.x, t.y + Math.sin(ph * 1.3) * 6 * k, 0);
          m.rotation.z = Math.sin(ph * 0.9) * 0.08 + clamp(t.vx * 0.004, -0.2, 0.2) * -t.facing;
          break;
        }
        case 'coral':
        case 'fan': {
          // sways about its base with the water over it; a hand stirs it
          c.fluid.velocityAt(t.x, this.floor + t.h * k * 0.7, v);
          const lean = clamp(-v.x * 0.0009, -0.2, 0.2);
          m.position.set(t.x, this.floor - 6 * k, 0);
          m.rotation.z += (lean + Math.sin(ph * 0.7 + t.seed * 6) * 0.025 + t.react * Math.sin(ph * 7) * 0.05 - m.rotation.z) * Math.min(1, dt * 3);
          break;
        }
        case 'anemone': {
          // pulls in when a hand comes close, opens again when it has gone
          t.open += ((t.react > 0.4 ? 0 : 1) - t.open) * Math.min(1, dt * (t.react > 0.4 ? 6 : 0.8));
          c.fluid.velocityAt(t.x, this.floor + t.h * k * 0.8, v);
          m.position.set(t.x, this.floor - 8 * k, 0);
          if (t.frame++ % 2 === 0) {
            // open: the tentacles rock (8 frames); closing: 4 steps
            const shut = t.open > 0.86 ? -1 : clamp(Math.round((0.72 - t.open) / 0.24), 0, 3);
            if (!sheet(t, shut < 0 ? ((this.time * pace * 0.25 + t.seed) % 1) * (8 / 12) : (8.5 + shut) / 12))
              paintAnemone(t.ctx, t.canvas.width, t.canvas.height, t.open, this.time * pace, clamp(v.x * 0.0015, -0.5, 0.5), t.color);
            t.tex.needsUpdate = true;
          }
          break;
        }
        case 'clam': {
          // opens slowly, breathes out a few bubbles, closes; snaps shut at a touch
          t.wait -= dt * pace;
          const want = t.react > 0.4 ? 0 : t.wait > 0 ? 0.85 : 0;
          if (t.wait < -3) {
            t.wait = rand(6, 12);
            for (let i = 0; i < 4; i++) this.bubble(t.x + rand(-8, 8) * k, this.floor + 20 * k, rand(2, 4.5));
          }
          const prev = t.open;
          t.open += (want - t.open) * Math.min(1, dt * (want < t.open && t.react > 0.4 ? 12 : 1.2));
          m.position.set(t.x, this.floor - 10 * k, 0);
          if (Math.abs(prev - t.open) > 0.003 || t.frame === 0) {
            if (!sheet(t, (Math.round(clamp(t.open / 0.85, 0, 1) * 5) + 0.5) / 6)) paintClam(t.ctx, t.canvas.width, t.canvas.height, t.open, t.color);
            t.tex.needsUpdate = true;
            t.frame = 1;
          }
          break;
        }
        case 'star': {
          // creeps along the sand, turning slowly; wriggles off from a hand
          t.wait -= dt;
          if (t.wait <= 0 || (near && t.react === 1)) {
            t.tx = clamp(near ? t.x + (t.x > p.x ? 1 : -1) * 90 * k : t.x + rand(-60, 60) * k, 30, c.W - 30);
            t.wait = rand(5, 12);
          }
          const sp = (3 + t.react * 40) * pace;
          t.x += clamp(t.tx - t.x, -sp, sp) * dt;
          m.position.set(t.x, this.floor - 10 * k, 0);
          m.rotation.z = ph * 0.03 * (t.seed < 0.5 ? 1 : -1) + t.react * Math.sin(ph * 14) * 0.12;
          break;
        }
        default: {
          // shells roll a little when the water runs hard over the sand
          c.fluid.velocityAt(t.x, this.floor + 10, v);
          if (Math.abs(v.x) > 140) t.x = clamp(t.x + v.x * 0.03 * dt, 20, c.W - 20);
          m.position.set(t.x, this.floor - 8 * k, 0);
          m.rotation.z = clamp(v.x * -0.0006, -0.15, 0.15);
        }
      }
      // the cold: frosted pale, shivering as the ice closes in, struggling when the ice is knocked
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setRGB(1 - 0.3 * fz, 1 - 0.12 * fz, 1);
      const shiver = (fz > 0.02 && fz < 0.98 ? 1.2 : 0) + t.react * fz * 4 + this.jolt * fz * 2;
      if (shiver > 0) m.position.x += Math.sin(this.clock * 43 + t.seed * 50) * shiver * k;
      mat.opacity = reveal;
      m.visible = reveal > 0.01;
    }
  }

  /** penguins, the sea lion and the seal pup: winter only */
  /** a standing penguin turns its head toward us, up or down (frames 12-19 of its sheet), through ahead between */
  private penguinLook(t: Thing, dt: number) {
    const CH = [[0, 1, 2, 3], [0, 4, 5], [0, 6, 7]];
    const h = (t.hd ??= { g: 0, v: 0, aim: 0, next: 0, pend: -1 });
    h.next -= dt;
    if (h.next <= 0) {
      h.next = rand(0.8, 3.5);
      const g = Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? 1 : 2;
      if (Math.random() < 0.35) h.aim = 0;
      else if (g === h.g || h.v < 0.05) {
        h.g = g;
        h.aim = rand(0.5, 1);
      } else {
        h.aim = 0;
        h.pend = g;
      }
    }
    if (h.pend >= 0 && h.v < 0.05) {
      h.g = h.pend;
      h.pend = -1;
      h.aim = rand(0.5, 1);
    }
    if (t.react > 0.4) h.aim = 0;
    h.v += clamp(h.aim - h.v, -dt * 3, dt * 3);
    const ch = CH[h.g];
    return ch[Math.round(h.v * (ch.length - 1))];
  }

  private updatePolar(t: Thing, dt: number, c: EcoContext, w: WinterView | null, reveal: number) {
    const k = this.k;
    const m = t.mesh;
    const mat = m.material as THREE.MeshBasicMaterial;
    const on = !!w && w.active && w.phase !== 'thawing';
    const iceUp = on && w!.freeze > 0.45 && (w!.phase === 'freezing' || w!.phase === 'frozen');
    const level = c.fluid.levelAt(clamp(t.x, 0, c.W - 1));
    const v = { x: 0, y: 0 };
    // just out of sight beside the tank
    const edge = Math.max(t.w, t.h) * k * 0.5 + 40 * k;
    // what to do now
    if (t.mode === 'hidden' && on) {
      const left = Math.random() < 0.5;
      t.x = left ? -edge : c.W + edge;
      t.tx = rand(0.15, 0.85) * c.W;
      t.vx = t.vy = 0;
      if (iceUp) {
        // frozen already: it walks in over the ice
        t.mode = 'ice';
        t.y = level;
        t.prone = 0;
        t.wait = rand(4, 8);
      } else {
        t.mode = 'swim';
        t.y = this.floor + rand(0.3, 0.7) * (level - this.floor);
        t.ty = t.y;
      }
    }
    // the water freezing over: swim off to a side and come back walking on the ice (never up through it)
    if (t.mode === 'swim' && iceUp) t.mode = 'out';
    if (t.mode === 'out' && (t.x < -edge || t.x > c.W + edge)) {
      t.mode = 'ice';
      t.y = level;
      t.vx = t.vy = 0;
      t.prone = 0;
      t.tx = t.x < 0 ? rand(0.08, 0.4) * c.W : rand(0.6, 0.92) * c.W;
      t.wait = rand(4, 8);
    }
    if (t.mode === 'ice' && !iceUp) {
      // the ice broke under them: back into the water
      t.mode = 'swim';
      t.vy = -120 * k;
      t.prone = 1;
    }
    if (!on && t.mode !== 'hidden') t.mode = 'leave';
    if (t.mode === 'hidden') {
      t.alpha = 0;
      m.visible = false;
      return;
    }
    t.pose = Math.max(0, t.pose - dt * 0.8);
    t.wait -= dt;
    const penguin = t.kind === 'penguin';
    if (t.mode === 'swim' || t.mode === 'leave' || t.mode === 'out') {
      // swimming: dart from spot to spot, carried by the water
      if (t.mode !== 'swim') t.tx = t.x < c.W / 2 ? -edge - 300 : c.W + edge + 300;
      else if (t.wait <= 0 || Math.abs(t.tx - t.x) < 20) {
        t.tx = rand(0.08, 0.92) * c.W;
        t.ty = this.floor + rand(0.2, 0.8) * (level - this.floor);
        t.wait = rand(2, 5);
      }
      const sp = (penguin ? 170 : 110) * k * (1 + t.react);
      const dx = t.tx - t.x;
      const dy = t.ty - t.y;
      const dl = Math.hypot(dx, dy) || 1;
      c.fluid.velocityAt(clamp(t.x, 0, c.W - 1), clamp(t.y, 0, c.H - 1), v);
      // swim forward along the body: for a steep target keep going forward and slant, never straight up or down
      const fwd = Math.abs(dy) > Math.abs(dx) * 0.6 ? t.facing * sp * 0.8 : 0;
      t.vx += ((dx / dl) * sp + fwd - t.vx) * dt * 1.8;
      t.vy += ((dy / dl) * sp * 0.5 - t.vy) * dt * 1.8;
      const vyMax = Math.abs(t.vx) * 0.6 + 10 * k;
      t.vy = clamp(t.vy, -vyMax, vyMax);
      t.x += (t.vx + v.x * 0.6) * dt;
      t.y += (t.vy + v.y * 0.6) * dt;
      // under the surface (and under the ice, which they never come up through)
      const top = level - 30 * k;
      t.y = clamp(t.y, this.floor + 30 * k, top);
      if (Math.abs(t.vx) > 5) t.facing = t.vx > 0 ? 1 : -1;
      t.prone += (1 - t.prone) * Math.min(1, dt * 4);
      if (t.mode === 'leave' && (t.x < -200 || t.x > c.W + 200)) t.mode = 'hidden';
    } else {
      // on the ice: stand on its top
      if (t.wait <= 0) {
        t.tx = clamp(t.x + rand(-260, 260) * k, 40, c.W - 40);
        t.wait = rand(2.5, 6);
        if (penguin && Math.random() < 0.3) t.prone = 0.001;
        if (Math.random() < 0.4) t.pose = 1;
      }
      const sliding = penguin && t.prone > 0;
      const sp = (penguin ? (sliding ? 190 : 45) : 30) * k * (1 + t.react * 1.5);
      const dx = t.tx - t.x;
      t.vx += (clamp(dx * 2, -sp, sp) - t.vx) * dt * 3;
      t.x += t.vx * dt;
      if (Math.abs(t.vx) > 4) t.facing = t.vx > 0 ? 1 : -1;
      // a hop (startled), back down onto the ice
      const ground = level;
      t.vy -= 900 * k * dt;
      t.y += t.vy * dt;
      if (t.y <= ground) {
        t.y = ground;
        t.vy = 0;
      }
      // the belly slide ends when it has got there
      if (sliding && Math.abs(dx) < 15) t.prone = 0;
      if (penguin) t.prone = sliding && Math.abs(dx) >= 15 ? Math.min(1, t.prone + dt * 5) : Math.max(0, t.prone - dt * 4);
      else t.prone = 1;
    }
    t.alpha += (1 - t.alpha) * Math.min(1, dt * 2);
    const parent = t.mode === 'ice' ? this.overlay : this.groups.fish;
    if (m.parent !== parent) parent.add(m);
    const half = t.h * k * 0.5;
    const swimTilt = t.mode !== 'ice' ? clamp(Math.atan2(t.vy, Math.abs(t.vx) + 30), -0.6, 0.6) * t.facing : 0;
    m.scale.set(t.facing * k, k, 1);
    if (penguin) {
      // three 3D sheets (tools/blender/polar.py): standing (a waddle, head turns), on its belly, flying under water
      const wet = t.mode !== 'ice';
      const slide = !wet && t.prone >= 0.5;
      let sheet = 'penguin';
      let f: number;
      if (wet) {
        t.cyc += dt * (2 + t.react * 3 + Math.hypot(t.vx, t.vy) / (120 * k));
        sheet = 'penguin-swim';
        f = (t.cyc % 1) * 12;
      } else if (slide) {
        t.cyc += dt * 2.4;
        sheet = 'penguin-slide';
        f = (t.cyc % 1) * 6;
      } else if (Math.abs(t.vx) > 6 * k) {
        t.cyc += (Math.abs(t.vx) * dt) / (26 * k); // a stride every ~26 px it walks: the feet don't skate
        f = (t.cyc % 1) * 12;
      } else f = 12 + this.penguinLook(t, dt);
      // standing, it tips forward as it drops onto its belly; in the water it slants along its swim
      m.rotation.z = wet ? swimTilt : slide ? 0 : -t.facing * t.prone * 1.1;
      // the sheets stand it on their foot, 4% up
      m.position.set(t.x, t.y + (wet ? 0 : half * 0.92), 0);
      if (t.frame++ % 2 === 0 && drawSheet(t.ctx, t.canvas.width, t.canvas.height, sheet, Math.floor(f))) t.tex.needsUpdate = true;
    } else {
      // a seal lies along the ice or its swim; its head lifts (the sheet) and looks about, flippers and tail move (joints.ts)
      m.rotation.z = swimTilt;
      m.position.set(t.x, t.y + (t.mode === 'ice' ? half : 0), 0);
      if (t.rig) moveRig(t.rig, dt, { look: NaN, fright: t.react, held: !!m.userData.held, speed: Math.min(1.5, Math.hypot(t.vx, t.vy) / (90 * k)), lead: 0 });
      const pose = Math.max(t.pose, 0.35 + 0.35 * Math.sin(this.clock * 0.6 + t.seed * 9));
      if (t.frame++ % 3 === 0) {
        const W = t.canvas.width;
        const H = t.canvas.height;
        const n = SHEET_INFO[t.kind]?.frames ?? 0;
        // the 3D render of this pose (tools/blender/polar.py), or the drawing while it loads
        if (!n || !drawSheet(t.ctx, W, H, t.kind, Math.round(pose * (n - 1)))) paintSeal(t.ctx, W, H, pose, t.kind === 'seal', t.kind === 'walrus');
        t.tex.needsUpdate = true;
      }
    }
    t.react = Math.max(0, t.react - dt * 0.5);
    mat.opacity = t.alpha * reveal;
    m.visible = true;
  }
}
