import type { FishSkin } from '../engine/eco/paint';

/**
 * The fish catalogue: each species is a short description (body, tail and
 * fins, colours, pattern, a feature or two), painted into a FishSkin the
 * ecosystem's fish swim with. Head to the right, tail fin to the left.
 */
type Tail = 'fork' | 'round' | 'lunate' | 'square' | 'shark' | 'none' | 'long';
type Fin = 'low' | 'tall' | 'sail' | 'spiny' | 'shark' | 'trail' | 'none';
type Pattern =
  | { kind: 'bands'; color: string; edge?: string; at: number[]; w: number }
  | { kind: 'hlines'; color: string; n: number }
  | { kind: 'spots'; color: string; n: number; r: number; seed: number }
  | { kind: 'waves'; color: string; n: number }
  | { kind: 'split'; color: string; at: number }
  | { kind: 'mottle'; color: string; n: number };
type Feature = 'bill' | 'lure' | 'teeth' | 'beak' | 'spines' | 'wings' | 'horns' | 'snout' | 'whiskers' | 'finlets' | 'gills' | 'lips';

export interface FishDef {
  id: string;
  name: string;
  /** body length and height (px at fish scale 1; a regal tang is 50 × 27) */
  L: number;
  H: number;
  /** how blunt the head is (1 normal, higher blunter, lower pointed) */
  head?: number;
  /** a box-shaped body (boxfish, cowfish) */
  box?: boolean;
  tail: Tail;
  tailLen?: number;
  dorsal: Fin;
  anal?: Fin;
  /** top, flank, belly */
  colors: [string, string, string];
  fin: string;
  pattern?: Pattern[];
  features?: Feature[];
  eye?: number;
  speed: number;
  /** drawn bigger or smaller than its catalogue size */
  size?: number;
  irid?: number;
  /** winter-only species, schooling species, or a rare big visitor */
  winter?: boolean;
  school?: boolean;
  rare?: boolean;
}

export const FISH: FishDef[] = [
  { id: 'clown', name: 'Clownfish', L: 44, H: 22, tail: 'round', dorsal: 'low', colors: ['#e65c0c', '#ff7a1c', '#ffa050'], fin: 'rgba(255,120,40,0.85)', pattern: [{ kind: 'bands', color: '#ffffff', edge: '#151515', at: [0.82, 0.55, 0.28], w: 0.09 }], speed: 50 },
  { id: 'ytang', name: 'Yellow tang', L: 44, H: 34, head: 1.2, tail: 'square', dorsal: 'tall', anal: 'tall', colors: ['#f2c500', '#ffd91a', '#ffe766'], fin: 'rgba(255,214,20,0.8)', features: ['snout'], speed: 52 },
  { id: 'idol', name: 'Moorish idol', L: 40, H: 40, head: 1.3, tail: 'fork', dorsal: 'trail', anal: 'tall', colors: ['#f4f1e6', '#fff7d6', '#f2e8c2'], fin: 'rgba(250,240,200,0.8)', pattern: [{ kind: 'bands', color: '#151515', at: [0.75, 0.35], w: 0.16 }, { kind: 'split', color: 'rgba(255,200,40,0.6)', at: 0.15 }], features: ['snout'], speed: 44 },
  { id: 'mandarin', name: 'Mandarin dragonet', L: 36, H: 16, tail: 'round', dorsal: 'tall', colors: ['#ff7a1a', '#2b6be0', '#ff9b3a'], fin: 'rgba(60,110,230,0.8)', pattern: [{ kind: 'waves', color: '#ff8a2a', n: 6 }], eye: 1.3, speed: 34 },
  { id: 'lion', name: 'Lionfish', L: 52, H: 26, tail: 'round', dorsal: 'spiny', anal: 'spiny', colors: ['#7a2a1a', '#e9d2c0', '#fff1e6'], fin: 'rgba(200,80,60,0.55)', pattern: [{ kind: 'bands', color: '#8a2a18', at: [0.9, 0.78, 0.66, 0.54, 0.42, 0.3], w: 0.05 }], features: ['spines'], speed: 30 },
  { id: 'parrot', name: 'Parrotfish', L: 60, H: 26, tail: 'lunate', dorsal: 'low', colors: ['#178a7a', '#2fc0a0', '#f28ab0'], fin: 'rgba(240,120,170,0.75)', pattern: [{ kind: 'mottle', color: 'rgba(255,170,200,0.5)', n: 30 }], features: ['beak'], speed: 46 },
  { id: 'emperor', name: 'Emperor angelfish', L: 48, H: 36, head: 1.15, tail: 'round', dorsal: 'tall', anal: 'tall', colors: ['#122a7a', '#2848b8', '#1a2f8a'], fin: 'rgba(40,70,190,0.8)', pattern: [{ kind: 'hlines', color: '#ffd400', n: 9 }], features: ['gills'], speed: 40 },
  { id: 'copperband', name: 'Copperband butterflyfish', L: 40, H: 34, head: 1.2, tail: 'square', dorsal: 'tall', anal: 'tall', colors: ['#f6f2ea', '#fffaf0', '#f2ece0'], fin: 'rgba(250,245,235,0.8)', pattern: [{ kind: 'bands', color: '#e8801a', edge: '#151515', at: [0.82, 0.58, 0.36], w: 0.1 }, { kind: 'spots', color: '#151515', n: 1, r: 3.5, seed: 0.42 }], features: ['snout'], speed: 38 },
  { id: 'picasso', name: 'Picasso triggerfish', L: 50, H: 28, tail: 'square', dorsal: 'low', anal: 'low', colors: ['#7a6a52', '#d9cdb8', '#f5efe4'], fin: 'rgba(220,210,190,0.7)', pattern: [{ kind: 'bands', color: '#2a6bd0', at: [0.5], w: 0.04 }, { kind: 'bands', color: '#151515', at: [0.35, 0.28], w: 0.05 }, { kind: 'split', color: 'rgba(240,200,60,0.55)', at: 0.92 }], features: ['lips'], speed: 42 },
  { id: 'boxfish', name: 'Yellow boxfish', L: 34, H: 22, box: true, tail: 'round', dorsal: 'none', colors: ['#f0c400', '#ffd820', '#ffe666'], fin: 'rgba(255,220,60,0.75)', pattern: [{ kind: 'spots', color: '#151515', n: 22, r: 1.8, seed: 0.11 }], eye: 1.2, speed: 26 },
  { id: 'gramma', name: 'Royal gramma', L: 34, H: 14, tail: 'round', dorsal: 'low', colors: ['#7a1fc8', '#9b3ae0', '#b45cf0'], fin: 'rgba(150,60,220,0.7)', pattern: [{ kind: 'split', color: '#ffc81a', at: 0.45 }], speed: 44 },
  { id: 'flame', name: 'Flame angelfish', L: 38, H: 24, tail: 'round', dorsal: 'tall', anal: 'tall', colors: ['#d8200c', '#ff4a14', '#ff7a2a'], fin: 'rgba(255,70,20,0.8)', pattern: [{ kind: 'bands', color: '#1a0a2a', at: [0.72, 0.6, 0.48], w: 0.025 }], speed: 42 },
  { id: 'sergeant', name: 'Sergeant major', L: 40, H: 24, tail: 'fork', dorsal: 'low', colors: ['#c8c41a', '#e8ecd8', '#f6f8f0'], fin: 'rgba(220,230,200,0.6)', pattern: [{ kind: 'bands', color: '#151515', at: [0.78, 0.62, 0.46, 0.3], w: 0.045 }], speed: 50 },
  { id: 'barracuda', name: 'Barracuda', L: 96, H: 16, head: 0.6, tail: 'fork', dorsal: 'low', colors: ['#5a6a78', '#c6d0d8', '#f0f4f6'], fin: 'rgba(150,165,180,0.6)', pattern: [{ kind: 'bands', color: 'rgba(40,50,60,0.35)', at: [0.7, 0.6, 0.5, 0.4, 0.3], w: 0.03 }], features: ['teeth'], speed: 70, rare: true },
  { id: 'blacktip', name: 'Blacktip reef shark', L: 110, H: 24, head: 0.7, tail: 'shark', dorsal: 'shark', anal: 'shark', colors: ['#6c7b88', '#9aa8b4', '#f2f4f6'], fin: 'rgba(110,125,140,0.95)', features: ['gills'], speed: 64, rare: true },
  { id: 'white', name: 'Great white shark', L: 130, H: 32, head: 0.75, tail: 'shark', dorsal: 'shark', anal: 'shark', colors: ['#56606a', '#7c8894', '#f4f5f6'], fin: 'rgba(90,100,112,0.95)', features: ['gills', 'teeth'], speed: 60, rare: true },
  { id: 'whaleshark', name: 'Whale shark', L: 170, H: 40, head: 1.4, tail: 'shark', dorsal: 'shark', anal: 'low', colors: ['#2e3f52', '#4a6078', '#d8e0e8'], fin: 'rgba(50,70,90,0.95)', pattern: [{ kind: 'spots', color: 'rgba(240,245,250,0.85)', n: 70, r: 2.2, seed: 0.7 }], features: ['gills'], eye: 0.7, speed: 34, rare: true },
  { id: 'sword', name: 'Swordfish', L: 110, H: 24, head: 0.7, tail: 'lunate', dorsal: 'tall', colors: ['#3a3f5a', '#6c7294', '#d8dbe8'], fin: 'rgba(60,64,90,0.9)', features: ['bill'], speed: 80, rare: true },
  { id: 'sail', name: 'Sailfish', L: 104, H: 22, head: 0.7, tail: 'lunate', dorsal: 'sail', colors: ['#1c3a6a', '#3a6aa8', '#d8e6f4'], fin: 'rgba(40,90,170,0.8)', pattern: [{ kind: 'bands', color: 'rgba(120,180,240,0.5)', at: [0.7, 0.6, 0.5, 0.4], w: 0.02 }], features: ['bill'], speed: 84, rare: true },
  { id: 'tuna', name: 'Bluefin tuna', L: 80, H: 26, head: 0.85, tail: 'lunate', dorsal: 'low', anal: 'low', colors: ['#14244a', '#5a6e8a', '#e8ecf0'], fin: 'rgba(30,50,90,0.9)', features: ['finlets'], speed: 76, rare: true },
  { id: 'mahi', name: 'Mahi-mahi', L: 76, H: 24, head: 1.6, tail: 'fork', dorsal: 'trail', colors: ['#1e8a6a', '#7ac83a', '#f4d63a'], fin: 'rgba(40,150,120,0.85)', pattern: [{ kind: 'spots', color: 'rgba(40,110,200,0.7)', n: 30, r: 1.6, seed: 0.3 }], speed: 72, rare: true },
  { id: 'mola', name: 'Ocean sunfish', L: 70, H: 60, head: 1.3, tail: 'none', dorsal: 'shark', anal: 'shark', colors: ['#8a96a2', '#b4bec8', '#dfe5ea'], fin: 'rgba(130,145,160,0.95)', pattern: [{ kind: 'mottle', color: 'rgba(255,255,255,0.25)', n: 24 }], speed: 22, rare: true },
  { id: 'angler', name: 'Anglerfish', L: 48, H: 34, head: 1.4, tail: 'round', dorsal: 'low', colors: ['#2a1e1a', '#4a3a30', '#6a5446'], fin: 'rgba(60,46,38,0.85)', features: ['lure', 'teeth'], eye: 0.8, speed: 20 },
  { id: 'flying', name: 'Flying fish', L: 50, H: 13, head: 0.9, tail: 'fork', dorsal: 'low', colors: ['#1e4a8a', '#7aa6d8', '#eef4fa'], fin: 'rgba(150,190,240,0.65)', features: ['wings'], speed: 78 },
  { id: 'sardine', name: 'Sardine', L: 30, H: 8, head: 0.85, tail: 'fork', dorsal: 'low', colors: ['#2a5a7a', '#c8d8e2', '#f4f8fa'], fin: 'rgba(200,220,230,0.4)', pattern: [{ kind: 'spots', color: 'rgba(20,40,60,0.6)', n: 5, r: 0.9, seed: 0.5 }], speed: 88, school: true, irid: 0.8 },
  { id: 'mackerel', name: 'Mackerel', L: 40, H: 10, head: 0.8, tail: 'fork', dorsal: 'low', colors: ['#1a5a5a', '#9ac8c8', '#f2f6f6'], fin: 'rgba(160,200,200,0.5)', pattern: [{ kind: 'waves', color: 'rgba(10,40,40,0.75)', n: 9 }], features: ['finlets'], speed: 80, school: true, irid: 0.5 },
  { id: 'grouper', name: 'Grouper', L: 76, H: 32, head: 1.2, tail: 'round', dorsal: 'low', anal: 'low', colors: ['#4a3a2a', '#7a6248', '#c8b090'], fin: 'rgba(110,90,66,0.85)', pattern: [{ kind: 'mottle', color: 'rgba(30,20,10,0.35)', n: 40 }], features: ['lips'], speed: 26 },
  { id: 'snapper', name: 'Red snapper', L: 56, H: 22, tail: 'fork', dorsal: 'spiny', colors: ['#b8202a', '#e8505a', '#fbc0c0'], fin: 'rgba(230,80,90,0.75)', speed: 56 },
  { id: 'wrasse', name: 'Cleaner wrasse', L: 30, H: 8, head: 0.8, tail: 'round', dorsal: 'low', colors: ['#1a5ad0', '#e8f0ff', '#f6f8ff'], fin: 'rgba(120,170,255,0.55)', pattern: [{ kind: 'hlines', color: '#151515', n: 1 }], speed: 60 },
  { id: 'goby', name: 'Yellow goby', L: 24, H: 8, tail: 'round', dorsal: 'tall', colors: ['#e8c81a', '#ffe23a', '#fff07a'], fin: 'rgba(255,220,40,0.7)', pattern: [{ kind: 'spots', color: 'rgba(30,140,220,0.8)', n: 6, r: 0.8, seed: 0.2 }], eye: 1.3, speed: 40 },
  { id: 'cowfish', name: 'Longhorn cowfish', L: 36, H: 22, box: true, tail: 'long', dorsal: 'none', colors: ['#d8a81a', '#f2c83a', '#fde27a'], fin: 'rgba(250,200,60,0.75)', pattern: [{ kind: 'spots', color: 'rgba(40,120,200,0.8)', n: 14, r: 1.6, seed: 0.9 }], features: ['horns'], eye: 1.2, speed: 24 },
  { id: 'trumpet', name: 'Trumpetfish', L: 90, H: 9, head: 0.5, tail: 'round', dorsal: 'low', colors: ['#8a6a2a', '#c8a050', '#f0d88a'], fin: 'rgba(200,160,80,0.6)', pattern: [{ kind: 'hlines', color: 'rgba(120,80,30,0.5)', n: 3 }], features: ['snout'], speed: 34 },
  { id: 'damsel', name: 'Blue damselfish', L: 30, H: 16, tail: 'fork', dorsal: 'low', colors: ['#0a3ad8', '#1a6aff', '#5a9aff'], fin: 'rgba(30,110,255,0.7)', irid: 0.6, speed: 58 },
  { id: 'banggai', name: 'Banggai cardinalfish', L: 34, H: 22, tail: 'fork', dorsal: 'trail', anal: 'trail', colors: ['#c8ccd0', '#eef0f2', '#ffffff'], fin: 'rgba(230,235,240,0.6)', pattern: [{ kind: 'bands', color: '#151515', at: [0.82, 0.55, 0.3], w: 0.06 }, { kind: 'spots', color: 'rgba(255,255,255,0.9)', n: 14, r: 1, seed: 0.33 }], eye: 1.3, speed: 36 },
  { id: 'char', name: 'Arctic char', L: 56, H: 16, tail: 'square', dorsal: 'low', colors: ['#3a5a4a', '#8a9a7a', '#f07a4a'], fin: 'rgba(240,120,80,0.75)', pattern: [{ kind: 'spots', color: 'rgba(255,190,170,0.85)', n: 22, r: 1.3, seed: 0.6 }], speed: 54, winter: true },
  { id: 'icefish', name: 'Icefish', L: 50, H: 12, head: 0.6, tail: 'round', dorsal: 'tall', colors: ['#b8ccd8', '#dce8f0', '#f4f9fc'], fin: 'rgba(220,235,245,0.4)', eye: 1.3, speed: 30, winter: true, irid: 0.4 },
  { id: 'cod', name: 'Atlantic cod', L: 64, H: 18, tail: 'square', dorsal: 'tall', anal: 'low', colors: ['#6a6a3a', '#a8a070', '#eae6d4'], fin: 'rgba(150,140,100,0.75)', pattern: [{ kind: 'mottle', color: 'rgba(60,50,20,0.35)', n: 30 }], features: ['whiskers'], speed: 46, winter: true },
];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function seeded(seed: number) {
  let t = Math.floor(seed * 1e6) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** the body outline, head at x = ox + L, peduncle at ox + 0.22 L */
function bodyPath(c: CanvasRenderingContext2D, d: FishDef, ox: number, oy: number) {
  const { L, H } = d;
  const h = d.head ?? 1;
  const p = 0.22 * L;
  c.beginPath();
  if (d.box) {
    c.roundRect(ox + p, oy - H / 2, L - p, H, H * 0.3);
    return;
  }
  c.moveTo(ox + L, oy + H * 0.04);
  c.bezierCurveTo(ox + L * (1 - 0.03 / h), oy - H * 0.4 * h, ox + L * 0.72, oy - H * 0.52, ox + L * 0.5, oy - H * 0.5);
  c.bezierCurveTo(ox + L * 0.33, oy - H * 0.46, ox + p + L * 0.04, oy - H * 0.2, ox + p, oy - H * 0.1);
  c.lineTo(ox + p, oy + H * 0.1);
  c.bezierCurveTo(ox + p + L * 0.04, oy + H * 0.2, ox + L * 0.33, oy + H * 0.44, ox + L * 0.5, oy + H * 0.46);
  c.bezierCurveTo(ox + L * 0.74, oy + H * 0.48, ox + L * (1 - 0.03 / h), oy + H * 0.34 * h, ox + L, oy + H * 0.04);
  c.closePath();
}

function fin(c: CanvasRenderingContext2D, pts: number[], color: string, rays?: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fill();
  if (rays) {
    c.strokeStyle = rays;
    c.lineWidth = 0.5;
    for (let i = 2; i < pts.length - 2; i += 2) {
      c.beginPath();
      c.moveTo(pts[0], pts[1]);
      c.lineTo(pts[i], pts[i + 1]);
      c.stroke();
    }
  }
}

/** paint one species into a skin the ecosystem's fish shader can swim */
export function paintSpecies(d: FishDef): FishSkin & { bodyH: number } {
  const S = 4;
  const { L, H } = d;
  const tailLen = d.tail === 'none' ? 0.04 : d.tail === 'long' ? 0.3 : d.tail === 'shark' ? 0.34 : (d.tailLen ?? 0.32);
  const tail = L * tailLen;
  const bill = d.features?.includes('bill') ? L * 0.32 : d.features?.includes('snout') ? L * 0.12 : 0;
  const finH = d.dorsal === 'sail' ? H * 1.6 : d.dorsal === 'trail' || d.dorsal === 'spiny' ? H * 1.2 : d.dorsal === 'shark' ? H * 0.9 : H * 0.6;
  const wings = d.features?.includes('wings');
  const TH = H + Math.max(finH, wings ? H * 1.4 : 0) * 2;
  const total = tail + L + bill;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(total * S);
  cv.height = Math.ceil(TH * S);
  const c = cv.getContext('2d')!;
  c.scale(S, S);
  const ox = tail;
  const oy = TH / 2;
  const p = 0.22 * L;
  const top = oy - H / 2;
  const bot = oy + H / 2;
  const rays = 'rgba(0,0,0,0.18)';

  // ---- tail fin
  const tx = ox + p;
  if (d.tail === 'fork') fin(c, [tx + 2, oy, ox - tail * 0.9, oy - H * 0.62, ox - tail * 0.25, oy, ox - tail * 0.9, oy + H * 0.62], d.fin, rays);
  else if (d.tail === 'lunate') fin(c, [tx + 2, oy, ox - tail * 0.7, oy - H * 0.85, ox - tail * 0.35, oy, ox - tail * 0.7, oy + H * 0.85], d.fin, rays);
  else if (d.tail === 'square') fin(c, [tx + 2, oy, ox - tail * 0.8, oy - H * 0.45, ox - tail * 0.8, oy + H * 0.45], d.fin, rays);
  else if (d.tail === 'shark') fin(c, [tx + 2, oy - 2, ox - tail, oy - H * 1.0, ox - tail * 0.55, oy, ox - tail * 0.35, oy + H * 0.5, tx + 2, oy + 2], d.fin);
  else if (d.tail === 'round' || d.tail === 'long') {
    c.fillStyle = d.fin;
    c.beginPath();
    c.ellipse(tx - tail * 0.45, oy, tail * 0.6, H * (d.tail === 'long' ? 0.3 : 0.42), 0, 0, Math.PI * 2);
    c.fill();
  }

  // ---- dorsal and anal fins
  const dorsal = (kind: Fin, up: boolean) => {
    const s = up ? -1 : 1;
    const y0 = up ? top + H * 0.08 : bot - H * 0.08;
    const a = ox + L * 0.35;
    const b = ox + L * 0.7;
    if (kind === 'low') fin(c, [a, y0, a + L * 0.08, y0 + s * finH * 0.55, b - L * 0.05, y0 + s * finH * 0.5, b, y0], d.fin, rays);
    if (kind === 'tall') fin(c, [a, y0, a + L * 0.05, y0 + s * finH * 0.9, b - L * 0.12, y0 + s * finH * 0.95, b, y0], d.fin, rays);
    if (kind === 'sail') fin(c, [ox + L * 0.3, y0, ox + L * 0.45, y0 + s * finH, ox + L * 0.75, y0 + s * finH * 0.95, ox + L * 0.85, y0], d.fin, rays);
    if (kind === 'trail') fin(c, [a, y0, ox + L * 0.55, y0 + s * finH * 0.6, ox + L * 0.15, y0 + s * finH * 1.05, ox + L * 0.5, y0 + s * finH * 0.4, b, y0], d.fin, rays);
    if (kind === 'shark') fin(c, [ox + L * 0.5, y0, ox + L * 0.58, y0 + s * finH * (up ? 0.85 : 0.4), ox + L * 0.64, y0], d.fin);
    if (kind === 'spiny') {
      c.strokeStyle = d.fin;
      c.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const x = a + (b - a) * (i / 11);
        c.beginPath();
        c.moveTo(x, y0);
        c.lineTo(x - 2, y0 + s * finH * (0.6 + 0.4 * Math.sin((i / 11) * Math.PI)));
        c.stroke();
      }
      fin(c, [a, y0, a, y0 + s * finH * 0.4, b, y0 + s * finH * 0.3, b, y0], d.fin.replace(/[\d.]+\)$/, '0.35)'));
    }
  };
  if (d.dorsal !== 'none') dorsal(d.dorsal, true);
  if (d.anal && d.anal !== 'none') dorsal(d.anal, false);

  // ---- flying-fish wings and lionfish fans, behind the body
  if (wings) fin(c, [ox + L * 0.72, oy, ox + L * 0.2, oy - H * 1.3, ox + L * 0.35, oy - H * 0.2], d.fin, rays);
  if (d.features?.includes('spines')) {
    c.strokeStyle = 'rgba(210,120,90,0.75)';
    c.lineWidth = 0.9;
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * 0.5 + (i / 13) * Math.PI * 0.9;
      c.beginPath();
      c.moveTo(ox + L * 0.68, oy + H * 0.2);
      c.lineTo(ox + L * 0.68 + Math.cos(a) * H * 1.2, oy + H * 0.2 + Math.sin(a) * H * 0.9);
      c.stroke();
    }
  }

  // ---- the body, shaded top to belly
  const g = c.createLinearGradient(0, top, 0, bot);
  g.addColorStop(0, d.colors[0]);
  g.addColorStop(0.5, d.colors[1]);
  g.addColorStop(1, d.colors[2]);
  bodyPath(c, d, ox, oy);
  c.fillStyle = g;
  c.fill();
  // the pattern, inside the body
  c.save();
  bodyPath(c, d, ox, oy);
  c.clip();
  for (const pt of d.pattern ?? []) {
    if (pt.kind === 'bands')
      for (const f of pt.at) {
        const x = ox + L * f;
        const w = L * pt.w;
        if (pt.edge) {
          c.fillStyle = pt.edge;
          c.fillRect(x - w / 2 - 1, top - 2, w + 2, H + 4);
        }
        c.fillStyle = pt.color;
        c.fillRect(x - w / 2, top - 2, w, H + 4);
      }
    if (pt.kind === 'hlines') {
      c.strokeStyle = pt.color;
      c.lineWidth = pt.n === 1 ? H * 0.18 : H / (pt.n * 3);
      for (let i = 0; i < pt.n; i++) {
        const y = pt.n === 1 ? oy : top + ((i + 1) / (pt.n + 1)) * H;
        c.beginPath();
        c.moveTo(ox, y);
        c.quadraticCurveTo(ox + L * 0.5, y - H * 0.08, ox + L, y);
        c.stroke();
      }
    }
    if (pt.kind === 'spots') {
      const r = seeded(pt.seed);
      c.fillStyle = pt.color;
      for (let i = 0; i < pt.n; i++) {
        c.beginPath();
        c.arc(ox + p + r() * (L - p) * 0.9, top + r() * H, pt.r, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (pt.kind === 'waves') {
      c.strokeStyle = pt.color;
      c.lineWidth = H * 0.08;
      for (let i = 0; i < pt.n; i++) {
        const x = ox + p + ((i + 0.5) / pt.n) * (L - p);
        c.beginPath();
        c.moveTo(x, top);
        c.bezierCurveTo(x + 3, top + H * 0.25, x - 3, top + H * 0.35, x + 1, top + H * 0.55);
        c.stroke();
      }
    }
    if (pt.kind === 'split') {
      c.fillStyle = pt.color;
      c.fillRect(ox, top - 2, L * pt.at, H + 4);
    }
    if (pt.kind === 'mottle') {
      c.fillStyle = pt.color;
      for (let i = 0; i < pt.n; i++) {
        c.beginPath();
        c.ellipse(ox + p + Math.random() * (L - p), top + Math.random() * H, rand(1.5, 4), rand(1, 3), rand(0, 3), 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  c.restore();

  // ---- features
  const hx = ox + L;
  const f = d.features ?? [];
  if (f.includes('bill') || f.includes('snout')) {
    c.fillStyle = d.colors[0];
    c.beginPath();
    c.moveTo(hx - 2, oy - H * (f.includes('bill') ? 0.06 : 0.1));
    c.lineTo(hx + bill, oy);
    c.lineTo(hx - 2, oy + H * 0.08);
    c.closePath();
    c.fill();
  }
  if (f.includes('beak')) {
    c.fillStyle = '#e8f4f0';
    c.beginPath();
    c.ellipse(hx - 2, oy + H * 0.06, H * 0.14, H * 0.1, 0, 0, Math.PI * 2);
    c.fill();
  }
  if (f.includes('lips')) {
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(hx - H * 0.18, oy + H * 0.04, H * 0.18, H * 0.05);
  }
  if (f.includes('teeth')) {
    c.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.moveTo(hx - 2 - i * 2.2, oy + H * 0.08);
      c.lineTo(hx - 3 - i * 2.2, oy + H * 0.18);
      c.lineTo(hx - 4 - i * 2.2, oy + H * 0.08);
      c.fill();
    }
  }
  if (f.includes('lure')) {
    c.strokeStyle = d.colors[1];
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(hx - L * 0.15, top + 2);
    c.quadraticCurveTo(hx + L * 0.05, top - H * 0.6, hx + L * 0.12, top - H * 0.2);
    c.stroke();
    const lg = c.createRadialGradient(hx + L * 0.12, top - H * 0.2, 0, hx + L * 0.12, top - H * 0.2, 6);
    lg.addColorStop(0, 'rgba(220,255,240,1)');
    lg.addColorStop(1, 'rgba(120,255,200,0)');
    c.fillStyle = lg;
    c.fillRect(hx + L * 0.12 - 6, top - H * 0.2 - 6, 12, 12);
  }
  if (f.includes('horns')) {
    c.fillStyle = d.colors[1];
    c.beginPath();
    c.moveTo(hx - 4, top + 3);
    c.lineTo(hx + 8, top - 5);
    c.lineTo(hx - 1, top + 6);
    c.fill();
  }
  if (f.includes('whiskers')) {
    c.strokeStyle = d.colors[2];
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(hx - 3, oy + H * 0.2);
    c.lineTo(hx - 5, oy + H * 0.5);
    c.stroke();
  }
  if (f.includes('finlets')) {
    c.fillStyle = '#f2d23a';
    for (let i = 0; i < 6; i++) {
      c.fillRect(ox + p + i * 3, top + H * 0.12, 1.4, 2);
      c.fillRect(ox + p + i * 3, bot - H * 0.16, 1.4, 2);
    }
  }
  if (f.includes('gills')) {
    c.strokeStyle = 'rgba(0,0,0,0.25)';
    c.lineWidth = 0.7;
    for (let i = 0; i < (d.tail === 'shark' ? 5 : 1); i++) {
      c.beginPath();
      c.moveTo(hx - L * 0.2 - i * 2.4, oy - H * 0.2);
      c.lineTo(hx - L * 0.21 - i * 2.4, oy + H * 0.2);
      c.stroke();
    }
  }
  // pectoral fin (sharks have a big one)
  fin(c, d.tail === 'shark' ? [hx - L * 0.28, oy + H * 0.2, hx - L * 0.42, oy + H * 0.75, hx - L * 0.34, oy + H * 0.22] : [hx - L * 0.28, oy + H * 0.08, hx - L * 0.42, oy + H * 0.22, hx - L * 0.36, oy + H * 0.02], d.fin);
  // the eye
  const er = Math.max(1.4, H * 0.09) * (d.eye ?? 1);
  const ex = hx - Math.max(er * 2.2, L * (d.tail === 'shark' ? 0.08 : 0.12));
  const ey = oy - H * 0.12;
  c.fillStyle = d.tail === 'shark' ? '#111' : '#f6f6f0';
  c.beginPath();
  c.arc(ex, ey, er, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#111';
  c.beginPath();
  c.arc(ex + er * 0.15, ey, er * 0.62, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.8)';
  c.beginPath();
  c.arc(ex + er * 0.35, ey - er * 0.3, er * 0.22, 0, Math.PI * 2);
  c.fill();
  return { canvas: cv, len: total, ht: TH, tailStart: (tail + p * 0.6) / total, bodyH: H / 2 / TH };
}
