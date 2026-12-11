import * as THREE from 'three';

/**
 * Heads, tails and flippers that move on their own, on top of an animal's
 * drawn frames: the part of the picture inside a box turns about a pivot
 * (a bend in the vertex shader, on a finely divided plane).
 *
 * A joint is [pivot x, pivot y, box x0, x1, y0, y1, blend], all in the
 * picture's own -0.5 … 0.5 with y up, the animal facing +x. Three per
 * animal at most: 0 the head, 1 the tail, 2 a flipper.
 */
type Joint = readonly [number, number, number, number, number, number, number];
interface Spec {
  head?: Joint;
  tail?: Joint;
  limb?: Joint;
  /** how far the head turns up or down (radians) */
  reach?: number;
  /** -1: the head is at -x (the moray, looking out of its rock to the left) */
  dir?: number;
  /** tail: swing (radians) and beats per second at rest */
  tailA?: number;
  tailF?: number;
  /** flipper: swing (radians) and strokes per second at rest */
  limbA?: number;
  limbF?: number;
}

const H = 2; // a box edge past the picture's edge
const bird = (neck: [number, number], tail: [number, number], ceil = 0.02): Spec => ({
  head: [neck[0], neck[1], neck[0], H, -H, neck[1] + 0.09 + ceil, 0.04],
  tail: [tail[0], tail[1], -H, tail[0], tail[1] - 0.12, tail[1] + 0.06, 0.03],
  reach: 0.3, tailA: 0.12, tailF: 0.6,
});
/** the body's front half flexes toward where it is going (no neck to speak of) */
const flex = (reach: number): Spec => ({ head: [0.05, 0, 0.05, H, -H, H, 0.2], reach });

export const JOINTS: Record<string, Spec> = {
  bear: { head: [0.22, 0.15, 0.22, H, 0.0, H, 0.07], reach: 0.25 },
  fox: { head: [0.25, 0.18, 0.25, H, 0.02, H, 0.06], tail: [-0.22, 0.05, -H, -0.22, -0.08, 0.3, 0.05], reach: 0.3, tailA: 0.16, tailF: 0.45 },
  turtle: { head: [0.17, -0.04, 0.17, H, -0.2, 0.15, 0.04], reach: 0.35 },
  gull: bird([0.28, -0.07], [-0.17, -0.11]),
  tern: bird([0.27, -0.06], [-0.17, -0.07]),
  albatross: bird([0.3, -0.08], [-0.2, -0.09]),
  pelican: { ...bird([0.18, -0.05], [-0.22, -0.06]), reach: 0.18 },
  kingfisher: bird([0.22, -0.07], [-0.22, -0.06]),
  cormorant: bird([0.22, -0.05], [-0.25, -0.05]),
  owl: bird([0.27, -0.05], [-0.2, -0.11], -0.04),
  goose: bird([0.22, -0.06], [-0.15, -0.1], -0.02),
  beluga: { head: [0.3, 0.03, 0.3, H, -H, H, 0.07], reach: 0.18 },
  moray: { head: [-0.3, 0.1, -H, -0.3, -H, H, 0.08], reach: 0.25, dir: -1 },
  dolphin: flex(0.1),
  orca: flex(0.08),
  humpback: flex(0.06),
  narwhal: flex(0.08),
  lobster: { tail: [-0.1, -0.03, -H, -0.1, -0.4, 0.2, 0.04], tailA: 0.05, tailF: 0.3 },
  blueLobster: { tail: [-0.1, -0.03, -H, -0.1, -0.4, 0.2, 0.04], tailA: 0.05, tailF: 0.3 },
  shrimp: { tail: [-0.08, -0.18, -H, -0.08, -0.5, 0.1, 0.04], tailA: 0.08, tailF: 0.8 },
  seal: {
    head: [0.27, -0.02, 0.27, H, -H, H, 0.07], tail: [-0.36, -0.06, -H, -0.36, -0.3, 0.15, 0.04],
    limb: [0.1, -0.08, 0.02, 0.2, -0.3, -0.07, 0.03], reach: 0.25, tailA: 0.15, tailF: 0.5, limbA: 0.25, limbF: 0.4,
  },
  sealion: {
    head: [0.25, 0.12, 0.25, H, 0.0, H, 0.07], tail: [-0.3, -0.25, -H, -0.3, -0.5, -0.1, 0.04],
    limb: [0.12, -0.12, 0.05, 0.38, -0.5, -0.12, 0.03], reach: 0.25, tailA: 0.15, tailF: 0.5, limbA: 0.22, limbF: 0.4,
  },
  walrus: {
    head: [0.28, 0.04, 0.28, H, -H, H, 0.07], tail: [-0.33, -0.08, -H, -0.33, -0.3, 0.12, 0.04],
    limb: [0.08, -0.15, 0.0, 0.22, -0.35, -0.15, 0.03], reach: 0.2, tailA: 0.13, tailF: 0.4, limbA: 0.22, limbF: 0.35,
  },
};

const VERT = /* glsl */ `
uniform vec4 uJa[3]; uniform vec4 uJb[3]; uniform vec2 uAsp;`;
const BEND = /* glsl */ `
#include <begin_vertex>
for (int i = 0; i < 3; i++) {
  vec4 a = uJa[i]; vec4 b = uJb[i];
  float s = a.z;
  float w = smoothstep(b.x - s, b.x + s, transformed.x) * (1.0 - smoothstep(b.y - s, b.y + s, transformed.x))
          * smoothstep(b.z - s, b.z + s, transformed.y) * (1.0 - smoothstep(b.w - s, b.w + s, transformed.y));
  float g = a.w * w;
  vec2 q = (transformed.xy - a.xy) * uAsp;
  q = vec2(cos(g) * q.x - sin(g) * q.y, sin(g) * q.x + cos(g) * q.y);
  transformed.xy = a.xy + q / uAsp;
}`;

/** a plane fine enough to bend smoothly */
export const bendPlane = (w = 1, h = 1) => new THREE.PlaneGeometry(w, h, 32, 16);

export interface Rig {
  spec: Spec;
  ja: THREE.Vector4[];
  head: number;
  hv: number;
  aim: number;
  next: number;
  tail: number;
  limb: number;
  t: number;
  seed: number;
}

/**
 * Give an animal's material its joints, or change them for another look (the
 * same uniforms, refilled). w, h: the picture's size; unit: the mesh is a
 * 1 × 1 plane scaled to w × h (Critters), else a w × h plane (Reef).
 */
export function rig(mat: THREE.Material, look: string, w: number, h: number, unit: boolean): Rig {
  const spec = JOINTS[look] ?? {};
  let u = mat.userData.joints as { ja: THREE.Vector4[]; jb: THREE.Vector4[]; asp: THREE.Vector2 } | undefined;
  if (!u) {
    const uu = { ja: [0, 1, 2].map(() => new THREE.Vector4()), jb: [0, 1, 2].map(() => new THREE.Vector4()), asp: new THREE.Vector2() };
    mat.userData.joints = u = uu;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uJa = { value: uu.ja };
      sh.uniforms.uJb = { value: uu.jb };
      sh.uniforms.uAsp = { value: uu.asp };
      sh.vertexShader = sh.vertexShader.replace('void main() {', `${VERT}\nvoid main() {`).replace('#include <begin_vertex>', BEND);
    };
  }
  const sx = unit ? 1 : w;
  const sy = unit ? 1 : h;
  [spec.head, spec.tail, spec.limb].forEach((j, i) => {
    // an empty box where it has no such joint
    if (j) {
      u.ja[i].set(j[0] * sx, j[1] * sy, j[6] * sx, 0);
      u.jb[i].set(j[2] * sx, j[3] * sx, j[4] * sy, j[5] * sy);
    } else {
      u.ja[i].set(0, 0, 0.01, 0);
      u.jb[i].set(1e4, -1e4, 1e4, -1e4);
    }
  });
  u.asp.set(unit ? w : 1, unit ? h : 1);
  return { spec, ja: u.ja, head: 0, hv: 0, aim: 0, next: 0, tail: 0, limb: 0, t: Math.random() * 10, seed: Math.random() * 6.28 };
}

export interface Drive {
  /** where to look (radians, + up), or NaN to look about by itself */
  look: number;
  /** a fright, 1 fading to 0 */
  fright: number;
  held: boolean;
  /** how hard it is moving, 0 at rest, about 1 at cruise */
  speed: number;
  /** the head leads a turn, or holds level against the body's tilt (radians) */
  lead: number;
}

/** move the joints one step: the head eases toward where it looks, the tail and flipper beat */
export function moveRig(r: Rig, dt: number, d: Drive) {
  const s = r.spec;
  r.t += dt;
  const reach = s.reach ?? 0.25;
  let aim: number;
  if (d.held) aim = Math.sin(r.t * 13 + r.seed) * reach * 1.4; // thrashing in the hand
  else if (d.fright > 0.45) aim = -reach * 0.6 + Math.sin(r.t * 9) * reach * 0.3; // head pulled in, darting looks
  else if (!Number.isNaN(d.look)) aim = Math.max(-reach, Math.min(reach, d.look));
  else {
    // now and then it looks somewhere else: up, down, or ahead
    if (r.t > r.next) {
      r.aim = Math.random() < 0.35 ? 0 : (Math.random() - 0.42) * reach * 1.6;
      r.next = r.t + 0.8 + Math.random() * 3.2;
    }
    aim = r.aim;
  }
  aim += d.lead;
  // a quick, damped turn of the head (it overshoots a touch, like a real one)
  const k = d.held ? 260 : 70;
  r.hv += ((aim - r.head) * k - r.hv * 1.7 * Math.sqrt(k)) * dt;
  r.head += r.hv * dt;
  // the tail swings faster and wider when it moves, is frightened or is held
  const urge = 1 + d.speed * 1.5 + d.fright * 2 + (d.held ? 4 : 0);
  const tw = (s.tailF ?? 0.5) * Math.PI * 2;
  r.tail = (s.tailA ?? 0) * Math.min(3, 0.6 + urge * 0.5) * Math.sin(r.t * tw * Math.min(4, urge) + r.seed) - d.lead * 0.6;
  const lw = (s.limbF ?? 0.4) * Math.PI * 2;
  r.limb = (s.limbA ?? 0) * Math.min(2.2, 0.35 + urge * 0.45) * Math.sin(r.t * lw * Math.min(4, urge) + r.seed * 1.3);
  r.ja[0].w = r.head * (s.dir ?? 1);
  r.ja[1].w = r.tail;
  r.ja[2].w = r.limb;
}
