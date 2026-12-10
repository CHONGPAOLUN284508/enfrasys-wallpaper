/**
 * Painters for the reef's bigger characters (canvas px, y down; each draws
 * in its own design box and scales to the canvas): a sea turtle, a
 * pufferfish that puffs up, an octopus that blanches and curls, a manta ray,
 * clownfish and a moray eel peeking from its rock.
 */

const box = (c: CanvasRenderingContext2D, W: number, H: number, bw: number, bh: number) => {
  c.clearRect(0, 0, W, H);
  c.save();
  c.scale(W / bw, H / bh);
};

function seeded(seed: number) {
  let t = Math.floor(seed * 1e6) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const flipper = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a: number, color: string) => {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(rx * 0.85, 0, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
};

/** a sea turtle swimming right; `stroke` -1 … 1 sweeps the flippers */
export function paintTurtle(c: CanvasRenderingContext2D, W: number, H: number, stroke: number) {
  box(c, W, H, 180, 110);
  // far flippers, behind the shell
  flipper(c, 128, 60, 34, 8, -0.7 - stroke * 0.6, '#5b7a3e');
  flipper(c, 50, 66, 20, 7, 2.6 + stroke * 0.25, '#5b7a3e');
  // head and neck
  c.fillStyle = '#86a55c';
  c.beginPath();
  c.ellipse(150, 56, 18, 11, 0.05, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(164, 54, 13, 11, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(70,90,40,0.6)';
  for (const [x, y, r] of [[160, 49, 2.5], [168, 58, 2], [152, 60, 2.2], [146, 52, 1.8]]) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = '#1b1b14';
  c.beginPath();
  c.arc(170, 51, 2.4, 0, Math.PI * 2);
  c.fill();
  // belly rim
  c.fillStyle = '#e8d79a';
  c.beginPath();
  c.ellipse(95, 66, 58, 14, 0, 0, Math.PI);
  c.fill();
  // the shell, with its plates
  const g = c.createRadialGradient(90, 40, 4, 95, 55, 70);
  g.addColorStop(0, '#a5803f');
  g.addColorStop(0.6, '#6f5326');
  g.addColorStop(1, '#3f2f15');
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(95, 58, 62, 34, 0, Math.PI, 0);
  c.quadraticCurveTo(95, 72, 33, 58);
  c.fill();
  c.strokeStyle = 'rgba(235,205,140,0.55)';
  c.lineWidth = 1.6;
  const hex = (x: number, y: number, r: number) => {
    c.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = x + Math.cos(a) * r * 1.15;
      const py = y + Math.sin(a) * r * 0.75;
      if (i) c.lineTo(px, py);
      else c.moveTo(px, py);
    }
    c.stroke();
  };
  hex(95, 38, 13);
  hex(70, 44, 11);
  hex(120, 44, 11);
  hex(50, 54, 8);
  hex(140, 54, 8);
  hex(95, 56, 8);
  // near flippers, in front
  flipper(c, 120, 70, 40, 10, 0.75 + stroke * 0.7, '#7d9b55');
  flipper(c, 52, 72, 22, 8, 2.3 - stroke * 0.25, '#7d9b55');
  c.restore();
}

/** a pufferfish facing right; `p` 0 … 1 puffs it into a spiky ball, `fin` flutters */
export function paintPuffer(c: CanvasRenderingContext2D, W: number, H: number, p: number, fin: number, seed: number) {
  box(c, W, H, 100, 100);
  const cx = 52;
  const cy = 52;
  const r = 20 * (1 + 0.6 * p);
  // tail
  c.fillStyle = '#d9a93c';
  c.beginPath();
  c.moveTo(cx - r + 4, cy);
  c.lineTo(cx - r - 12, cy - 9 + fin * 3);
  c.lineTo(cx - r - 12, cy + 9 + fin * 3);
  c.closePath();
  c.fill();
  // spikes
  if (p > 0.05) {
    c.strokeStyle = 'rgba(120,90,30,0.9)';
    c.lineWidth = 1.8;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
      c.lineTo(cx + Math.cos(a) * (r + 8 * p), cy + Math.sin(a) * (r + 8 * p));
      c.stroke();
    }
  }
  // body: golden back, pale belly
  const g = c.createLinearGradient(0, cy - r, 0, cy + r);
  g.addColorStop(0, '#e9b93f');
  g.addColorStop(0.55, '#f6dc86');
  g.addColorStop(1, '#fbf3dc');
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(cx, cy, r * (1.15 - 0.15 * p), r, 0, 0, Math.PI * 2);
  c.fill();
  // spots on the back
  const rnd = seeded(seed);
  c.fillStyle = 'rgba(110,70,20,0.55)';
  for (let i = 0; i < 12; i++) {
    const a = Math.PI + rnd() * Math.PI;
    const d = rnd() * r * 0.8;
    c.beginPath();
    c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 1.6 + rnd() * 1.6, 0, Math.PI * 2);
    c.fill();
  }
  // side fin, eye, mouth
  c.fillStyle = 'rgba(240,200,90,0.85)';
  c.beginPath();
  c.ellipse(cx + 2, cy + 4, 6, 3.5, 0.8 + fin * 0.6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(cx + r * 0.5, cy - r * 0.25, 6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#16202a';
  c.beginPath();
  c.arc(cx + r * 0.5 + 1.5, cy - r * 0.25, 3.4, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#b5652a';
  c.beginPath();
  c.arc(cx + r * 1.1 - 1, cy + 3, 2.6, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * An octopus, mantle up, arms down. `curl` 0 … 1 draws the arms in, `jet`
 * 0 … 1 streams them straight back, `flash` 0 … 1 blanches it pale.
 */
export function paintOctopus(c: CanvasRenderingContext2D, W: number, H: number, t: number, curl: number, jet: number, flash: number) {
  box(c, W, H, 140, 150);
  const col = (k: number) => {
    const r = Math.round(214 + (246 - 214) * flash);
    const g = Math.round(88 + (226 - 88) * flash);
    const b = Math.round(62 + (214 - 62) * flash);
    return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
  };
  // eight arms: chains of circles that taper, wave and curl at the tips
  for (let i = 0; i < 8; i++) {
    const f = i / 7 - 0.5;
    let x = 70 + f * 40;
    let y = 72;
    let a = Math.PI / 2 + f * (1.6 - jet * 1.3);
    const len = 64 * (1 - curl * 0.45);
    for (let j = 0; j < 22; j++) {
      const s = j / 21;
      a += (Math.sin(t * 1.6 + i * 0.9 + s * 4) * 0.09 * (1 - jet) + (curl + 0.15) * s * 0.22 * (f < 0 ? -1 : 1)) * (1 - jet * 0.8);
      x += Math.cos(a) * (len / 21);
      y += Math.sin(a) * (len / 21);
      const r = 6.2 * (1 - s * 0.8);
      c.fillStyle = col(0.88 - (i % 2) * 0.08);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      if (j % 3 === 1 && r > 2) {
        c.fillStyle = 'rgba(255,225,210,0.75)';
        c.beginPath();
        c.arc(x, y + r * 0.35, r * 0.35, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  // the mantle
  const g = c.createRadialGradient(62, 28, 3, 70, 44, 44);
  g.addColorStop(0, col(1.12));
  g.addColorStop(0.7, col(1));
  g.addColorStop(1, col(0.7));
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(70, 40 + jet * 4, 30, 36 - jet * 4, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,230,215,0.35)';
  for (const [x, y, r] of [[60, 22, 3], [78, 30, 2.4], [66, 46, 2], [84, 50, 2.6], [56, 36, 1.8]]) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  // eyes with their bar pupils
  for (const ex of [52, 88]) {
    c.fillStyle = '#fff7e8';
    c.beginPath();
    c.ellipse(ex, 62, 7, 6, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#141414';
    c.fillRect(ex - 4, 61, 8, 2.6);
  }
  c.restore();
}

/** a manta ray from above, banking; `flap` -1 … 1 lifts the wingtips */
export function paintManta(c: CanvasRenderingContext2D, W: number, H: number, flap: number) {
  box(c, W, H, 240, 130);
  const tipY = 62 - flap * 26;
  // tail
  c.strokeStyle = '#1c2a3a';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(120, 86);
  c.quadraticCurveTo(124, 108, 118, 128);
  c.stroke();
  // wings and body
  const g = c.createLinearGradient(0, 30, 0, 95);
  g.addColorStop(0, '#2e4560');
  g.addColorStop(1, '#16222f');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(120, 36);
  c.bezierCurveTo(80, 36, 40, tipY - 8, 6, tipY);
  c.bezierCurveTo(50, tipY + 10, 90, 82, 120, 90);
  c.bezierCurveTo(150, 82, 190, tipY + 10, 234, tipY);
  c.bezierCurveTo(200, tipY - 8, 160, 36, 120, 36);
  c.fill();
  // pale edges and shoulder marks
  c.strokeStyle = 'rgba(220,235,245,0.5)';
  c.lineWidth = 1.4;
  c.stroke();
  c.fillStyle = 'rgba(235,242,248,0.55)';
  for (const sx of [-1, 1]) {
    c.beginPath();
    c.ellipse(120 + sx * 26, 52, 14, 6, sx * 0.4, 0, Math.PI * 2);
    c.fill();
  }
  // the horn-like head fins
  c.fillStyle = '#22354a';
  for (const sx of [-1, 1]) {
    c.beginPath();
    c.ellipse(120 + sx * 10, 32, 4.5, 10, sx * -0.3, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** a clownfish facing right */
export function paintClown(c: CanvasRenderingContext2D, W: number, H: number) {
  box(c, W, H, 64, 38);
  const orange = '#ff7a1c';
  // tail and fins, edged black
  const fin = (pts: number[]) => {
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
    c.fillStyle = orange;
    c.fill();
    c.strokeStyle = '#151515';
    c.lineWidth = 1.6;
    c.stroke();
  };
  fin([10, 19, 1, 9, 1, 29]);
  fin([24, 9, 34, 3, 44, 9]);
  fin([28, 29, 36, 35, 42, 29]);
  // body
  c.fillStyle = orange;
  c.beginPath();
  c.ellipse(32, 19, 24, 11, 0, 0, Math.PI * 2);
  c.fill();
  // three white bands with black edges
  c.save();
  c.beginPath();
  c.ellipse(32, 19, 24, 11, 0, 0, Math.PI * 2);
  c.clip();
  for (const [x, w] of [[44, 5], [30, 6], [14, 4]]) {
    c.fillStyle = '#151515';
    c.fillRect(x - w / 2 - 1.4, 0, w + 2.8, 40);
    c.fillStyle = '#fff';
    c.fillRect(x - w / 2, 0, w, 40);
  }
  c.restore();
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(49, 16, 3, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#111';
  c.beginPath();
  c.arc(49.6, 16, 1.9, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * A moray eel coming out of a rock to the right, head to the left. `out`
 * 0 … 1 is how far it has come out, `mouth` 0 … 1 opens its jaw.
 */
export function paintEel(c: CanvasRenderingContext2D, W: number, H: number, out: number, mouth: number, t: number) {
  box(c, W, H, 220, 80);
  const len = 30 + 170 * out;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 30; i++) {
    const s = i / 30;
    pts.push([220 - s * len, 52 + Math.sin(t * 1.4 - s * 5) * 5 * s - s * 12]);
  }
  // body: a mottled ribbon, thick at the rock, a little thinner at the head
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    c.fillStyle = i % 2 ? '#5f7a34' : '#56702f';
    c.beginPath();
    c.arc(x, y, 11 - (i / 30) * 2, 0, Math.PI * 2);
    c.fill();
  }
  const rnd = seeded(7);
  c.fillStyle = 'rgba(230,220,120,0.6)';
  for (let i = 0; i < 26; i++) {
    const [x, y] = pts[Math.floor(rnd() * 28)];
    c.beginPath();
    c.arc(x + (rnd() - 0.5) * 10, y + (rnd() - 0.5) * 12, 1.4 + rnd(), 0, Math.PI * 2);
    c.fill();
  }
  // dorsal fin along the back
  c.strokeStyle = 'rgba(140,170,70,0.8)';
  c.lineWidth = 3;
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y - 10) : c.moveTo(x, y - 10)));
  c.stroke();
  // the head, with an opening jaw
  const [hx, hy] = pts[pts.length - 1];
  c.fillStyle = '#62803a';
  c.beginPath();
  c.ellipse(hx - 6, hy - 3, 16, 10, -0.12, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.translate(hx + 4, hy + 2);
  c.rotate(-0.12 + mouth * 0.45);
  c.beginPath();
  c.ellipse(-12, 3, 14, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
  if (mouth > 0.1) {
    c.fillStyle = '#7a2b2b';
    c.beginPath();
    c.ellipse(hx - 12, hy + 3 + mouth * 3, 9, 2 + mouth * 3, 0.2, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = '#f3e9b0';
  c.beginPath();
  c.arc(hx - 10, hy - 7, 3, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#111';
  c.beginPath();
  c.arc(hx - 10.5, hy - 7, 1.7, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** a puff of octopus ink */
export function paintInk(c: CanvasRenderingContext2D, W: number, H: number) {
  c.clearRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) {
    const x = W * (0.3 + Math.random() * 0.4);
    const y = H * (0.3 + Math.random() * 0.4);
    const r = W * (0.18 + Math.random() * 0.2);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(20,16,30,0.55)');
    g.addColorStop(1, 'rgba(20,16,30,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------- more characters

const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};

/** rays from above: a manta, a sandy stingray, a spotted eagle ray */
export function paintRay(c: CanvasRenderingContext2D, W: number, H: number, flap: number, kind: 'manta' | 'sting' | 'eagle') {
  if (kind === 'manta') return paintManta(c, W, H, flap);
  box(c, W, H, 240, 130);
  const sting = kind === 'sting';
  const tipY = 62 - flap * (sting ? 8 : 22);
  c.strokeStyle = sting ? '#6b5a40' : '#1d2430';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(120, 84);
  c.quadraticCurveTo(116 + flap * 6, 108, 120, 130);
  c.stroke();
  const g = c.createRadialGradient(120, 58, 4, 120, 60, 110);
  g.addColorStop(0, sting ? '#c9b48a' : '#3c4a5c');
  g.addColorStop(1, sting ? '#8f7a55' : '#1b2330');
  c.fillStyle = g;
  c.beginPath();
  if (sting) c.ellipse(120, 60, 70, 44 - flap * 4, 0, 0, Math.PI * 2);
  else {
    c.moveTo(120, 30);
    c.bezierCurveTo(90, 30, 40, tipY - 12, 8, tipY);
    c.bezierCurveTo(60, tipY + 6, 96, 84, 120, 86);
    c.bezierCurveTo(144, 84, 180, tipY + 6, 232, tipY);
    c.bezierCurveTo(200, tipY - 12, 150, 30, 120, 30);
  }
  c.fill();
  const rnd = seeded(sting ? 3 : 5);
  for (let i = 0; i < (sting ? 30 : 40); i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd());
    disc(c, 120 + Math.cos(a) * d * (sting ? 60 : 85), 60 + Math.sin(a) * d * (sting ? 36 : 20), sting ? 2 : 2.6, sting ? 'rgba(90,70,40,0.55)' : 'rgba(240,245,255,0.85)');
  }
  // eyes
  disc(c, 108, 40, 3, '#111');
  disc(c, 132, 40, 3, '#111');
  c.restore();
}

/** a garden eel standing out of its burrow; `out` 0 … 1, `sway` bends it */
export function paintGardenEel(c: CanvasRenderingContext2D, W: number, H: number, out: number, sway: number, spotted: boolean) {
  box(c, W, H, 40, 120);
  const len = 10 + 100 * out;
  // the burrow
  c.fillStyle = 'rgba(60,45,30,0.6)';
  c.beginPath();
  c.ellipse(20, 116, 10, 3, 0, 0, Math.PI * 2);
  c.fill();
  let x = 20;
  let y = 116;
  let a = -Math.PI / 2;
  for (let i = 0; i < 24; i++) {
    a += sway * 0.03 + Math.sin(i * 0.4) * 0.01;
    x += Math.cos(a) * (len / 24);
    y += Math.sin(a) * (len / 24);
    disc(c, x, y, 3.4, spotted ? (i % 4 ? '#f2eee2' : '#2a2a2a') : i % 2 ? '#ff9b5a' : '#ffffff');
  }
  // the head, looking out, a little hooked
  disc(c, x + Math.cos(a) * 2, y + Math.sin(a) * 2, 4.2, spotted ? '#f2eee2' : '#ff9b5a');
  disc(c, x + 2, y, 1.4, '#111');
  c.restore();
}

/** a dolphin swimming right; `kick` -1 … 1 beats the tail */
export function paintDolphin(c: CanvasRenderingContext2D, W: number, H: number, kick: number) {
  box(c, W, H, 200, 90);
  const g = c.createLinearGradient(0, 20, 0, 70);
  g.addColorStop(0, '#5f7488');
  g.addColorStop(0.55, '#8ea2b4');
  g.addColorStop(1, '#e8eef3');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(196, 50);
  c.quadraticCurveTo(186, 44, 172, 42);
  c.bezierCurveTo(150, 22, 90, 24, 50, 40 + kick * 4);
  c.lineTo(22, 46 + kick * 10);
  c.lineTo(50, 54 + kick * 4);
  c.bezierCurveTo(90, 66, 150, 66, 172, 56);
  c.quadraticCurveTo(186, 56, 196, 50);
  c.fill();
  // flukes, dorsal and flipper
  c.fillStyle = '#5f7488';
  c.beginPath();
  c.moveTo(26, 46 + kick * 10);
  c.lineTo(4, 30 + kick * 16);
  c.lineTo(14, 48 + kick * 10);
  c.lineTo(4, 64 + kick * 6);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(100, 28);
  c.quadraticCurveTo(108, 6, 124, 4);
  c.quadraticCurveTo(116, 14, 122, 30);
  c.fill();
  c.beginPath();
  c.ellipse(140, 62, 14, 5, 0.6, 0, Math.PI * 2);
  c.fill();
  disc(c, 168, 44, 2.4, '#111');
  c.strokeStyle = 'rgba(40,50,60,0.5)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(184, 52);
  c.quadraticCurveTo(178, 55, 170, 53);
  c.stroke();
  c.restore();
}

/** whales swimming right: a humpback, an orca, a beluga, a narwhal */
export function paintWhale(c: CanvasRenderingContext2D, W: number, H: number, kick: number, kind: 'humpback' | 'orca' | 'beluga' | 'narwhal') {
  box(c, W, H, 300, 120);
  const pal = {
    humpback: ['#2f3d4c', '#55687a', '#cfd8de'],
    orca: ['#121418', '#121418', '#f4f6f8'],
    beluga: ['#e9eff2', '#dfe8ec', '#f6f9fa'],
    narwhal: ['#6a7480', '#8c96a0', '#dfe4e8'],
  }[kind];
  const g = c.createLinearGradient(0, 30, 0, 100);
  g.addColorStop(0, pal[0]);
  g.addColorStop(0.6, pal[1]);
  g.addColorStop(1, pal[2]);
  c.fillStyle = g;
  const head = kind === 'beluga' ? 0.75 : 1;
  c.beginPath();
  c.moveTo(290, 66);
  c.bezierCurveTo(290, 40 - (kind === 'beluga' ? 10 : 0) * head, 240, 34, 200, 36);
  c.bezierCurveTo(140, 36, 80, 46, 40, 60 + kick * 4);
  c.lineTo(40, 70 + kick * 4);
  c.bezierCurveTo(100, 92, 200, 98, 260, 88);
  c.quadraticCurveTo(286, 82, 290, 66);
  c.fill();
  // flukes
  c.beginPath();
  c.moveTo(46, 64 + kick * 4);
  c.lineTo(6, 44 + kick * 18);
  c.quadraticCurveTo(20, 66 + kick * 8, 6, 88 + kick * 6);
  c.closePath();
  c.fill();
  // fins
  if (kind === 'orca') {
    c.fillStyle = pal[0];
    c.beginPath();
    c.moveTo(150, 40);
    c.lineTo(162, 0);
    c.lineTo(178, 38);
    c.fill();
    c.fillStyle = '#f4f6f8';
    c.beginPath();
    c.ellipse(250, 52, 14, 6, -0.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(200,205,210,0.8)';
    c.beginPath();
    c.ellipse(140, 46, 14, 5, 0, 0, Math.PI * 2);
    c.fill();
  } else if (kind === 'humpback') {
    c.fillStyle = pal[1];
    c.beginPath();
    c.ellipse(200, 94, 46, 8, 0.45, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(230,235,240,0.5)';
    c.lineWidth = 1.4;
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      c.moveTo(270 - i * 9, 80 + i * 0.6);
      c.lineTo(262 - i * 9, 92);
      c.stroke();
    }
    c.fillStyle = 'rgba(220,225,230,0.6)';
    for (const [x, y] of [[270, 50], [258, 44], [282, 58]]) disc(c, x, y, 2.4, 'rgba(220,225,230,0.6)');
  } else {
    c.fillStyle = pal[1];
    c.beginPath();
    c.ellipse(220, 86, 18, 6, 0.5, 0, Math.PI * 2);
    c.fill();
  }
  if (kind === 'narwhal') {
    c.strokeStyle = '#efe6cf';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(286, 60);
    c.lineTo(300, 56);
    c.stroke();
    const rnd = seeded(11);
    for (let i = 0; i < 30; i++) disc(c, 60 + rnd() * 200, 44 + rnd() * 20, 2, 'rgba(40,50,60,0.4)');
  }
  disc(c, kind === 'orca' ? 252 : 262, kind === 'beluga' ? 58 : 66, 2.6, '#111');
  c.restore();
}

/** a lobster walking left → right; `step` swings the legs */
export function paintLobster(c: CanvasRenderingContext2D, W: number, H: number, step: number, blue: boolean) {
  box(c, W, H, 160, 70);
  const shell = blue ? '#2f5fae' : '#c0392b';
  const dark = blue ? '#1d3b70' : '#7d2318';
  c.strokeStyle = dark;
  c.lineWidth = 2.2;
  for (let i = 0; i < 4; i++) {
    const s = Math.sin(step + i * 1.4) * 5;
    c.beginPath();
    c.moveTo(70 + i * 10, 46);
    c.lineTo(66 + i * 10 + s, 58);
    c.lineTo(62 + i * 10 + s, 68);
    c.stroke();
  }
  // antennae
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(128, 30);
  c.quadraticCurveTo(150, 4 + Math.sin(step) * 4, 158, 2);
  c.moveTo(126, 32);
  c.quadraticCurveTo(156, 18, 160, 12 + Math.cos(step) * 4);
  c.stroke();
  // tail fan and segments
  c.fillStyle = shell;
  c.beginPath();
  c.moveTo(12, 30);
  c.lineTo(0, 18);
  c.lineTo(0, 46);
  c.closePath();
  c.fill();
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.ellipse(20 + i * 11, 36 - i, 8, 9 + i * 0.6, 0, 0, Math.PI * 2);
    c.fill();
  }
  // carapace and head
  c.beginPath();
  c.ellipse(98, 36, 30, 14, -0.05, 0, Math.PI * 2);
  c.fill();
  // claws
  const claw = (y: number, a: number) => {
    c.save();
    c.translate(118, y);
    c.rotate(a);
    c.fillStyle = shell;
    c.fillRect(0, -3, 16, 6);
    c.beginPath();
    c.ellipse(28, 0, 14, 8, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = dark;
    c.beginPath();
    c.moveTo(34, -2);
    c.lineTo(44, -6);
    c.lineTo(36, 2);
    c.fill();
    c.restore();
  };
  claw(40, 0.15 + Math.sin(step * 0.5) * 0.1);
  claw(46, 0.35);
  disc(c, 124, 28, 2.2, '#111');
  c.restore();
}

/** a cleaner shrimp, translucent with red and white stripes */
export function paintShrimp(c: CanvasRenderingContext2D, W: number, H: number, t: number) {
  box(c, W, H, 80, 50);
  c.strokeStyle = 'rgba(255,255,255,0.9)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(62, 18);
  c.quadraticCurveTo(76, 2 + Math.sin(t * 3) * 3, 80, 4);
  c.moveTo(60, 20);
  c.quadraticCurveTo(80, 12, 80, 20 + Math.cos(t * 3) * 3);
  c.stroke();
  for (let i = 0; i < 6; i++) {
    const x = 14 + i * 9;
    const y = 26 - Math.sin((i / 5) * Math.PI) * 6;
    c.fillStyle = i % 2 ? 'rgba(220,40,40,0.85)' : 'rgba(255,235,210,0.85)';
    c.beginPath();
    c.ellipse(x, y, 6, 7, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = 'rgba(255,220,200,0.8)';
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.moveTo(24 + i * 7, 30);
    c.lineTo(22 + i * 7 + Math.sin(t * 8 + i) * 2, 42);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,240,220,0.9)';
  c.beginPath();
  c.moveTo(8, 26);
  c.lineTo(0, 18);
  c.lineTo(0, 34);
  c.fill();
  disc(c, 62, 20, 1.8, '#111');
  c.restore();
}

/** a hermit crab in a borrowed shell */
export function paintHermit(c: CanvasRenderingContext2D, W: number, H: number, step: number, hide: number) {
  box(c, W, H, 70, 60);
  if (hide < 0.9) {
    c.strokeStyle = '#c85a2c';
    c.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const s = Math.sin(step + i * 2) * 4 * (1 - hide);
      c.beginPath();
      c.moveTo(46 - hide * 10, 44);
      c.lineTo(56 + i * 4 + s - hide * 14, 58);
      c.stroke();
    }
    c.fillStyle = '#d9692f';
    c.beginPath();
    c.ellipse(54 - hide * 12, 40, 9, 6, 0, 0, Math.PI * 2);
    c.fill();
    disc(c, 60 - hide * 14, 30, 2, '#111');
    c.strokeStyle = '#d9692f';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(58 - hide * 14, 36);
    c.lineTo(60 - hide * 14, 30);
    c.stroke();
  }
  // the spiral shell
  for (let i = 0; i < 5; i++) disc(c, 30 + i * 2, 36 - i * 4, 22 - i * 4, i % 2 ? '#e8d3b0' : '#b98a5e');
  c.restore();
}

/** a sea urchin: a dark ball of spines */
export function paintUrchin(c: CanvasRenderingContext2D, W: number, H: number, wave: number, purple: boolean) {
  box(c, W, H, 70, 60);
  c.strokeStyle = purple ? '#5b2a6e' : '#1e1a26';
  c.lineWidth = 1.6;
  for (let i = 0; i < 40; i++) {
    const a = Math.PI + (i / 39) * Math.PI;
    const l = 18 + (i % 3) * 5 + Math.sin(wave + i) * 2;
    c.beginPath();
    c.moveTo(35, 46);
    c.lineTo(35 + Math.cos(a) * (14 + l), 46 + Math.sin(a) * (14 + l));
    c.stroke();
  }
  disc(c, 35, 46, 14, purple ? '#7b3a8e' : '#2c2533');
  c.restore();
}

/** a nudibranch: a frilly, brightly coloured sea slug */
export function paintNudibranch(c: CanvasRenderingContext2D, W: number, H: number, t: number, a: string, b: string) {
  box(c, W, H, 90, 40);
  c.fillStyle = a;
  c.beginPath();
  c.ellipse(45, 28, 40, 8, 0, 0, Math.PI * 2);
  c.fill();
  // frilled edge and gills
  for (let i = 0; i < 14; i++) disc(c, 10 + i * 5.4, 22 + Math.sin(t * 2 + i) * 1.2, 3, b);
  for (let i = 0; i < 6; i++) {
    c.strokeStyle = b;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(20, 22);
    c.lineTo(12 + i * 3, 10 + Math.sin(t * 2 + i) * 2);
    c.stroke();
  }
  // rhinophores
  c.strokeStyle = b;
  c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(78, 22);
  c.lineTo(82, 10);
  c.moveTo(72, 22);
  c.lineTo(74, 10);
  c.stroke();
  c.restore();
}

/** a nautilus: a striped coiled shell and a fringe of tentacles */
export function paintNautilus(c: CanvasRenderingContext2D, W: number, H: number, t: number) {
  box(c, W, H, 100, 90);
  c.strokeStyle = 'rgba(240,200,170,0.85)';
  c.lineWidth = 1.6;
  for (let i = 0; i < 12; i++) {
    c.beginPath();
    c.moveTo(70, 50);
    c.quadraticCurveTo(84, 50 + (i - 6) * 3, 96, 50 + (i - 6) * 3.5 + Math.sin(t * 2 + i) * 3);
    c.stroke();
  }
  const g = c.createRadialGradient(45, 42, 2, 45, 45, 40);
  g.addColorStop(0, '#fff6ea');
  g.addColorStop(1, '#efe0c8');
  c.fillStyle = g;
  c.beginPath();
  c.arc(45, 45, 36, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#b5552f';
  c.lineWidth = 4;
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 1.05 + i * 0.22;
    c.beginPath();
    c.moveTo(45 + Math.cos(a) * 12, 45 + Math.sin(a) * 12);
    c.quadraticCurveTo(45 + Math.cos(a + 0.3) * 26, 45 + Math.sin(a + 0.3) * 26, 45 + Math.cos(a + 0.2) * 35, 45 + Math.sin(a + 0.2) * 35);
    c.stroke();
  }
  c.strokeStyle = 'rgba(120,80,60,0.5)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(45, 45, 12, 0, Math.PI * 2);
  c.stroke();
  disc(c, 72, 40, 3, '#2a2020');
  c.restore();
}

/** a squid (long mantle, fins, streaming arms) or a cuttlefish (oval, frilled skirt) */
export function paintSquid(c: CanvasRenderingContext2D, W: number, H: number, t: number, cuttle: boolean, flash: number) {
  box(c, W, H, 160, 70);
  const base = cuttle ? [150, 120, 100] : [235, 150, 140];
  const col = (k: number) => `rgb(${Math.round((base[0] + (255 - base[0]) * flash) * k)},${Math.round((base[1] + (250 - base[1]) * flash) * k)},${Math.round((base[2] + (245 - base[2]) * flash) * k)})`;
  // arms trailing to the left (it swims right, arms first is backwards: squid jet mantle first)
  for (let i = 0; i < 8; i++) {
    c.strokeStyle = col(0.85);
    c.lineWidth = i < 2 ? 2 : 3.2;
    c.beginPath();
    c.moveTo(cuttle ? 46 : 50, 35 + (i - 3.5) * 2);
    const len = i < 2 ? 46 : cuttle ? 22 : 30;
    for (let j = 1; j <= 8; j++) c.lineTo((cuttle ? 46 : 50) - (j / 8) * len, 35 + (i - 3.5) * (2 + j * 0.5) + Math.sin(t * 3 + i + j * 0.6) * 2);
    c.stroke();
  }
  // mantle
  const g = c.createLinearGradient(0, 14, 0, 56);
  g.addColorStop(0, col(1));
  g.addColorStop(1, col(0.8));
  c.fillStyle = g;
  c.beginPath();
  if (cuttle) {
    c.ellipse(96, 35, 50, 20, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = `rgba(255,240,230,${0.35 + 0.2 * Math.sin(t * 2)})`;
    for (let i = 0; i < 18; i++) {
      c.beginPath();
      c.ellipse(52 + i * 5.2, 35 + (i % 2 ? 19 : -19), 3, 2 + Math.sin(t * 6 + i) * 1.2, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = 'rgba(80,50,40,0.35)';
    c.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.moveTo(66 + i * 9, 22);
      c.quadraticCurveTo(70 + i * 9, 35, 66 + i * 9, 48);
      c.stroke();
    }
  } else {
    c.moveTo(50, 28);
    c.lineTo(130, 26);
    c.lineTo(158, 35);
    c.lineTo(130, 44);
    c.lineTo(50, 42);
    c.closePath();
    c.fill();
    c.fillStyle = col(0.9);
    c.beginPath();
    c.moveTo(128, 26);
    c.lineTo(150, 12);
    c.lineTo(156, 35);
    c.lineTo(150, 58);
    c.lineTo(128, 44);
    c.fill();
    c.fillStyle = 'rgba(140,40,40,0.35)';
    for (let i = 0; i < 20; i++) disc(c, 60 + (i * 37) % 70, 30 + (i * 13) % 12, 1.6, 'rgba(140,40,40,0.35)');
  }
  // eye
  disc(c, cuttle ? 56 : 58, 34, cuttle ? 5 : 4.5, '#f5efe0');
  c.fillStyle = '#111';
  c.fillRect(cuttle ? 52 : 55, 33, cuttle ? 8 : 6, 2.4);
  c.restore();
}

/** a polar bear walking right; `step` swings the legs, `sit` 0 … 1 sits it down */
export function paintBear(c: CanvasRenderingContext2D, W: number, H: number, step: number, sit: number) {
  box(c, W, H, 180, 110);
  const fur = '#f3f1e8';
  const shade = '#d7d3c4';
  const leg = (x: number, ph: number, back: boolean) => {
    const s = Math.sin(step + ph) * 8 * (1 - sit);
    c.fillStyle = back ? shade : fur;
    c.beginPath();
    c.roundRect(x + s * 0.4, 62 + sit * 10, 18, 42 - sit * 12, 7);
    c.fill();
  };
  leg(44, Math.PI, true);
  leg(120, 0, true);
  // body
  c.fillStyle = fur;
  c.beginPath();
  c.ellipse(90, 58 + sit * 8, 62, 32, -sit * 0.25, 0, Math.PI * 2);
  c.fill();
  leg(36, 0, false);
  leg(112, Math.PI, false);
  // head
  c.beginPath();
  c.ellipse(154, 44 - sit * 6, 20, 16, 0.15, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(170, 50 - sit * 6, 10, 8, 0, 0, Math.PI * 2);
  c.fill();
  disc(c, 146, 30 - sit * 6, 5, fur);
  disc(c, 158, 40 - sit * 6, 2.2, '#111');
  disc(c, 178, 48 - sit * 6, 3, '#111');
  c.restore();
}

/** an arctic fox: white, a big bushy tail */
export function paintFox(c: CanvasRenderingContext2D, W: number, H: number, step: number) {
  box(c, W, H, 110, 70);
  const fur = '#f6f7f9';
  c.fillStyle = '#dfe4ea';
  c.beginPath();
  c.ellipse(20, 34, 22, 11, -0.5, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 4; i++) {
    const s = Math.sin(step + i * Math.PI * 0.5) * 5;
    c.fillStyle = i % 2 ? '#d6dbe2' : fur;
    c.beginPath();
    c.roundRect(36 + i * 14 + s, 44, 6, 24, 3);
    c.fill();
  }
  c.fillStyle = fur;
  c.beginPath();
  c.ellipse(56, 40, 28, 13, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(88, 30, 13, 11, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(96, 30);
  c.lineTo(110, 34);
  c.lineTo(96, 38);
  c.fill();
  c.beginPath();
  c.moveTo(82, 22);
  c.lineTo(84, 8);
  c.lineTo(92, 20);
  c.fill();
  disc(c, 91, 27, 2, '#111');
  disc(c, 109, 34, 2, '#111');
  c.restore();
}

export interface BirdLook {
  body: string;
  back: string;
  wing: string;
  tip: string;
  head: string;
  bill: string;
  billLen: number;
  /** wing length relative to the body */
  span: number;
  pouch?: boolean;
  fork?: boolean;
  owl?: boolean;
  neck?: number;
}

/** a bird flying right; `flap` -1 (down) … 1 (up) */
export function paintBird(c: CanvasRenderingContext2D, W: number, H: number, flap: number, b: BirdLook) {
  box(c, W, H, 160, 120);
  const cx = 74;
  const cy = 64;
  const wing = (front: boolean) => {
    const tipY = cy - flap * 52 * (front ? 1 : 0.8);
    const len = 70 * b.span;
    c.fillStyle = front ? b.wing : b.back;
    c.beginPath();
    c.moveTo(cx - 14, cy - 4);
    c.quadraticCurveTo(cx - 6, tipY + (cy - tipY) * 0.3, cx - 10 + len * 0.2, tipY);
    c.lineTo(cx + 6 + len * 0.25, tipY + 4);
    c.quadraticCurveTo(cx + 10, cy - 6, cx + 14, cy - 2);
    c.closePath();
    c.fill();
    c.fillStyle = b.tip;
    c.beginPath();
    c.ellipse(cx - 2 + len * 0.22, tipY + 2, 10, 4, 0, 0, Math.PI * 2);
    c.fill();
  };
  wing(false);
  // tail
  c.fillStyle = b.back;
  c.beginPath();
  c.moveTo(cx - 30, cy);
  c.lineTo(cx - 54, cy - (b.fork ? 10 : 6));
  if (b.fork) c.lineTo(cx - 42, cy);
  c.lineTo(cx - 54, cy + (b.fork ? 10 : 6));
  c.closePath();
  c.fill();
  // body
  const g = c.createLinearGradient(0, cy - 14, 0, cy + 14);
  g.addColorStop(0, b.back);
  g.addColorStop(0.5, b.body);
  g.addColorStop(1, b.body);
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(cx, cy, 36, b.owl ? 18 : 13, 0, 0, Math.PI * 2);
  c.fill();
  // neck and head
  const nx = cx + 34 + (b.neck ?? 0) * 18;
  const ny = cy - 6 - (b.neck ?? 0) * 6;
  if (b.neck) {
    c.strokeStyle = b.head;
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(cx + 26, cy - 2);
    c.lineTo(nx, ny);
    c.stroke();
  }
  disc(c, nx, ny, b.owl ? 15 : 11, b.head);
  // bill
  c.fillStyle = b.bill;
  c.beginPath();
  c.moveTo(nx + 7, ny - 3);
  c.lineTo(nx + 9 + b.billLen, ny + 1);
  c.lineTo(nx + 7, ny + 4);
  c.closePath();
  c.fill();
  if (b.pouch) {
    c.fillStyle = 'rgba(240,170,110,0.9)';
    c.beginPath();
    c.moveTo(nx + 6, ny + 3);
    c.quadraticCurveTo(nx + 6 + b.billLen * 0.5, ny + 18, nx + 8 + b.billLen, ny + 2);
    c.fill();
  }
  if (b.owl) {
    disc(c, nx + 4, ny - 2, 4.5, '#f2c12e');
    disc(c, nx + 4.5, ny - 2, 2.4, '#111');
    const rnd = seeded(2);
    for (let i = 0; i < 24; i++) disc(c, cx - 30 + rnd() * 60, cy - 10 + rnd() * 18, 1.4, 'rgba(40,40,40,0.6)');
  } else disc(c, nx + 3, ny - 3, 2, '#111');
  wing(true);
  c.restore();
}
