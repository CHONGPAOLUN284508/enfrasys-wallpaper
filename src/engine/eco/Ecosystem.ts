import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FlipFluid } from '../fluid/FlipFluid';
import type { Body } from '../physics/Bodies';
import { NOISE } from '../render/shaders';
import { paintBlade, paintCrab, paintFish, type FishSkin, type Species } from './paint';

/**
 * The tank's living world: a sand bed with pebbles, rocks, plants whose
 * stems bend in the same water velocity field the simulation produces,
 * fish that swim, school, avoid the floating UI and react to you, and a crab.
 * Everything is in content px, y up, drawn in the renderer's environment pass.
 */

export interface EcoContext {
  fluid: FlipFluid;
  bodies: Body[];
  W: number;
  H: number;
  floorY: number;
  pointer: { x: number; y: number; inside: boolean; vx: number; vy: number };
  /** 0 calm … 1 violent */
  energy: number;
  /** window acceleration magnitude, px/s² */
  shake: number;
  gx: number;
  gy: number;
  waterOn: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const tmpV = { x: 0, y: 0 };

// ------------------------------------------------------------------ seabed

const SAND_FRAG = /* glsl */ `
uniform float uFloor; uniform float uReveal; uniform float uTime; uniform vec2 uDrain; uniform float uDrainOpen; uniform float uW; uniform float uPebbles; uniform float uGrate; uniform float uBand; uniform float uDune;
varying vec2 vP;
${NOISE}
float profile(float x){
  float p = uFloor + (fbm(vec2(x * 0.0055, 1.7)) - 0.5) * uDune + (vnoise(vec2(x * 0.035, 3.1)) - 0.5) * 4.0;
  // banks up against the side glass
  p += smoothstep(90.0, 0.0, x) * 10.0 + smoothstep(uW - 90.0, uW, x) * 10.0;
  // a little crater around the drain
  p -= exp(-pow((x - uDrain.x) / 46.0, 2.0)) * 5.0;
  return p;
}
vec3 stone(vec2 p, float scale, float dens, out float mask){
  vec2 q = p / scale;
  vec2 n = floor(q); vec2 f = fract(q);
  float best = 9.0; vec2 bc = vec2(0.0); vec2 bo = vec2(0.0);
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(n + g);
    vec2 r = g + o - f;
    float d = length(r * vec2(1.0, 1.35));
    if (d < best){ best = d; bc = n + g; bo = r; }
  }
  float h = hash12(bc * 1.7 + 3.0);
  float rad = mix(0.22, 0.5, hash12(bc + 9.1));
  mask = (h < dens) ? smoothstep(rad, rad - 0.06, best) : 0.0;
  // rounded pebble shading
  vec2 nrm2 = -bo * vec2(1.0, 1.35) / max(rad, 1e-3);
  float nz = sqrt(max(0.0, 1.0 - dot(nrm2, nrm2)));
  vec3 N = normalize(vec3(nrm2, nz + 0.2));
  float light = clamp(dot(N, normalize(vec3(-0.4, 0.7, 0.6))), 0.0, 1.0);
  float pick = hash12(bc + 4.4);
  vec3 col = pick < 0.25 ? vec3(0.86, 0.84, 0.80) : pick < 0.5 ? vec3(0.55, 0.47, 0.38) : pick < 0.7 ? vec3(0.28, 0.27, 0.27) : pick < 0.85 ? vec3(0.72, 0.58, 0.40) : vec3(0.62, 0.64, 0.66);
  col *= 0.75 + 0.1 * vnoise(p * 0.8);
  return col * (0.35 + 0.85 * light) + pow(light, 24.0) * 0.35;
}
void main(){
  float off = (1.0 - uReveal) * (uFloor + 40.0);
  vec2 p = vec2(vP.x, vP.y + off);
  float top = profile(p.x);
  float aa = smoothstep(top + 0.8, top - 0.8, p.y);
  if (aa <= 0.0) discard;
  float depth = top - p.y;
  // grains
  float g1 = hash12(floor(p * 1.0));
  float g2 = hash12(floor(p * 0.5) + 13.0);
  float g3 = vnoise(p * 0.12);
  vec3 sandA = vec3(0.83, 0.74, 0.58);
  vec3 sandB = vec3(0.66, 0.56, 0.42);
  vec3 c = mix(sandB, sandA, clamp(g3 * 0.7 + g1 * 0.25 + g2 * 0.15, 0.0, 1.0));
  c *= 0.86 + 0.14 * g1;
  // strata and compaction with depth
  c *= 0.78 + 0.22 * smoothstep(60.0, 6.0, depth);
  c *= 0.96 + 0.04 * sin(p.y * 0.9 + vnoise(p * vec2(0.02, 0.3)) * 6.0);
  // pebbles, denser deeper down
  float m1; vec3 s1 = stone(p + vec2(0.0, 3.0), 7.0, (0.42 + 0.25 * smoothstep(4.0, 40.0, depth)) * uPebbles, m1);
  c = mix(c, s1, m1);
  float m2; vec3 s2 = stone(p + 31.0, 15.0, 0.22 * smoothstep(8.0, 30.0, depth) * uPebbles, m2);
  c = mix(c, s2, m2);
  // the top surface, seen at a grazing angle: brighter, rippled
  float band = smoothstep(uBand, 0.0, depth);
  float rip = sin(p.x * 0.11 + p.y * 0.4 + vnoise(p * 0.03) * 5.0) * 0.5 + 0.5;
  // the top of the bed, seen from a little above: lit, finely rippled sand
  c = mix(c, vec3(0.86, 0.79, 0.64) * (0.92 + 0.16 * rip) * (0.9 + 0.1 * g1), band * step(20.0, uBand) * 0.85);
  c = mix(c, c * (1.08 + 0.12 * rip), band);
  c += band * smoothstep(3.0, 0.0, depth) * 0.06;
  // sparkle of quartz
  float sp = step(0.996, hash12(floor(p * 1.5) + floor(uTime * 2.0)));
  c += sp * 0.25 * band;
  // drain grate
  vec2 dq = (p - vec2(uDrain.x, top - 4.0)) / vec2(34.0, 8.0);
  float dr = length(dq);
  if (dr < 1.0 && uGrate > 0.5){
    float ring = smoothstep(0.78, 0.86, dr) * smoothstep(1.0, 0.92, dr);
    float slots = step(0.5, fract(dq.x * 4.0 + 0.5)) * smoothstep(0.78, 0.7, dr);
    vec3 metal = vec3(0.62, 0.64, 0.66) * (0.6 + 0.6 * smoothstep(0.0, -0.8, dq.y));
    vec3 hole = mix(vec3(0.05, 0.06, 0.07), vec3(0.01), uDrainOpen);
    vec3 g = mix(hole, metal * 0.75, slots * (1.0 - uDrainOpen * 0.85));
    g = mix(g, metal + 0.15, ring);
    c = mix(c, g, smoothstep(1.0, 0.96, dr));
  }
  gl_FragColor = vec4(c, aa);
}
`;

const ROCK_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
varying vec3 vW;
void main(){
  vN = normalize(mat3(modelMatrix) * normal);
  vP = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const ROCK_FRAG = /* glsl */ `
uniform float uSeed; uniform float uReveal;
varying vec3 vN; varying vec3 vP; varying vec3 vW;
${NOISE}
float n3(vec3 p){ return vnoise(p.xy + p.z * 1.7) * 0.5 + vnoise(p.yz * 1.3 + 7.0) * 0.3 + vnoise(p.zx * 2.1 + 3.0) * 0.2; }
void main(){
  vec3 N = normalize(vN);
  // fine bumps: perturb the normal with a little 3D noise
  vec3 q = vP * 3.0 + uSeed;
  float e = 0.08;
  vec3 b = vec3(n3(q + vec3(e,0,0)) - n3(q - vec3(e,0,0)), n3(q + vec3(0,e,0)) - n3(q - vec3(0,e,0)), n3(q + vec3(0,0,e)) - n3(q - vec3(0,0,e)));
  N = normalize(N - b * 1.6);
  vec3 L = normalize(vec3(-0.35, 0.85, 0.4));
  float wrap = max((dot(N, L) + 0.25) / 1.25, 0.0);
  float tone = n3(vP * 1.6 + uSeed * 2.0);
  vec3 base = mix(vec3(0.20, 0.21, 0.22), vec3(0.47, 0.45, 0.41), tone);
  base = mix(base, vec3(0.33, 0.28, 0.22), smoothstep(0.55, 0.8, n3(vP * 3.4 - uSeed)));
  // veins of lighter mineral
  base += smoothstep(0.035, 0.0, abs(n3(vP * 2.2 + uSeed) - 0.5)) * 0.12;
  // algae on the faces that look up
  float moss = smoothstep(0.25, 0.8, N.y) * smoothstep(0.42, 0.68, n3(vP * 5.0 + uSeed));
  base = mix(base, vec3(0.17, 0.30, 0.11), moss * 0.85);
  vec3 c = base * (0.16 + 0.95 * wrap);
  // wet stone: a sharp, broken specular
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float sp = pow(max(dot(N, H), 0.0), 60.0) * (1.0 - moss) * smoothstep(0.3, 0.7, n3(vP * 9.0));
  c += sp * 0.35;
  // ambient occlusion toward the sand
  c *= 0.5 + 0.5 * smoothstep(-0.6, 0.35, vP.y);
  gl_FragColor = vec4(c, uReveal > 0.01 ? 1.0 : 0.0);
}`;

function rockGeometry(seed: number) {
  // shared vertices so the stone shades smoothly instead of in facets
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 6).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const h = (x: number, y: number, z: number) => {
    // a cheap 3D value noise from sines, a few octaves
    let s = 0;
    let a = 1;
    let f = 1.3;
    for (let o = 0; o < 5; o++) {
      s += a * Math.sin(x * f + seed * 1.7 + o) * Math.sin(y * f * 1.13 + seed * 0.9 + o * 2.1) * Math.sin(z * f * 0.87 + seed * 2.3 + o * 0.7);
      a *= 0.5;
      f *= 2.03;
    }
    return s;
  };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 1 + h(v.x, v.y, v.z) * 0.42;
    v.multiplyScalar(d);
    // chipped facets: flatten a little toward a few planes
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.15;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ plants

export interface PlantSpot {
  /** x as a fraction of the width */
  x: number;
  /** 0 ribbon (eelgrass), 1 feather (cabomba), 2 round leaf (bacopa) */
  kind: number;
  n: number;
  /** length as a fraction of the water depth */
  len: number;
  front?: boolean;
  spread?: number;
}

// plant motion: blades are pliant ribbons pushed by a smoothed current.
// The drive is a "virtual" current (it works against the blade's bending
// stiffness), so the water's own current is scaled up to the same terms.
const IDLE_A = 210; // idle drift
const PLANT_K = 6; // drag coupling, per second
const PLANT_ST = 0.12; // bending stiffness near the root
const FLOW_GAIN = 2.5;
const FLOW_MAX = 500;

interface Plant {
  rootX: number;
  len: number;
  width: number;
  nodes: Float32Array; // x,y
  prev: Float32Array;
  /** the current each node feels: the water's velocity, smoothed over
   *  most of a second (a blade has mass and drag; it does not follow every
   *  eddy) */
  flow: Float32Array;
  n: number;
  grow: number;
  delay: number;
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  twist: number;
  phase: number;
  front: boolean;
}

const PLANT_VERT = /* glsl */ `
attribute float aSide;
varying vec2 vUv;
varying float vShade;
void main(){
  vUv = uv;
  vShade = aSide;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const PLANT_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform float uTone; uniform float uAlpha; uniform float uBaseFade;
varying vec2 vUv; varying float vShade;
void main(){
  vec4 c = texture2D(uTex, vUv);
  c.a *= mix(1.0, smoothstep(0.0, 0.06, vUv.y), uBaseFade);
  if (c.a < 0.08) discard;
  // light from above: tips glow, the base sits in shade; a hint of
  // translucency where the blade turns edge-on
  // a gently rounded blade: brighter across its middle, darker at the edges
  float across = vShade * 2.0 - 1.0;
  float round_ = 1.0 - across * across;
  float lit = (0.5 + 0.62 * vUv.y) * (0.72 + 0.4 * round_) * (0.9 + 0.2 * vShade);
  vec3 col = c.rgb * lit * uTone;
  // light coming through the thin leaf near the top glows yellow-green
  col += vec3(0.1, 0.2, 0.05) * pow(vUv.y, 2.5) * (0.6 + 0.4 * round_);
  // a soft sheen down the midrib
  col += vec3(0.6, 0.8, 0.5) * exp(-across * across * 60.0) * 0.06 * vUv.y;
  // occlusion where the plant meets the sand and its neighbours
  col *= 0.42 + 0.58 * smoothstep(0.0, 0.28, vUv.y);
  gl_FragColor = vec4(col, c.a * uAlpha);
}`;

// ------------------------------------------------------------------ fish

interface Fish {
  species: string;
  skin: FishSkin;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  scaleX: number;
  /** the body's slant, which follows where it swims a moment late (the head leads) */
  tilt: number;
  size: number;
  speed: number;
  tx: number;
  ty: number;
  retarget: number;
  phase: number;
  beat: number;
  panic: number;
  alpha: number;
  school: number;
  mascot: boolean;
  away: number;
  /** swimming off the side: -1 left, 1 right (0: at home); it comes back as another species */
  leaving: number;
  /** seconds until it may wander off */
  roam: number;
}

const FISH_VERT = /* glsl */ `
uniform float uPhase; uniform float uTail; uniform float uAmp; uniform float uLen; uniform float uBend;
varying vec2 vUv; varying float vFold;
void main(){
  vUv = uv;
  vec3 p = position;
  // x from -len/2 (tail tip) to +len/2 (head)
  float u = uv.x;
  float tailness = clamp((uTail - u) / max(uTail, 1e-3), 0.0, 1.0);
  // the tail beats toward and away from the glass: seen from the side it
  // foreshortens; the body undulates a little
  float s = sin(uPhase);
  float fold = 1.0 - (0.62 * abs(s)) * tailness;
  float pivot = (uTail - 0.5) * uLen;
  if (u < uTail) p.x = pivot + (p.x - pivot) * fold;
  p.y += sin(uPhase - u * 5.0) * uAmp * (1.0 - u) * 0.6;
  // the head leads a climb or a dive: the front of the body bends ahead of the rest
  float hb = smoothstep(0.4, 1.0, u);
  p.y += uBend * hb * hb * uLen * 0.3;
  vFold = tailness * abs(s);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const FISH_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform float uAlpha; uniform float uIrid; uniform float uTime; uniform float uBodyH; uniform float uBaked;
varying vec2 vUv; varying float vFold;
void main(){
  vec4 c = texture2D(uTex, vUv);
  if (c.a < 0.02) discard;
  vec3 col = c.rgb;
  // the body is a rounded volume lit from above: a normal from the height
  // across the flank, brighter along the back, shaded toward the belly
  float body = smoothstep(0.75, 0.95, c.a);
  float ny = clamp((vUv.y - 0.5) / max(uBodyH, 0.05), -1.0, 1.0);
  float nz = sqrt(max(0.0, 1.0 - ny * ny));
  vec3 N = normalize(vec3(0.0, ny, nz * 1.3));
  vec3 L = normalize(vec3(-0.25, 0.85, 0.5));
  float dif = 0.55 + 0.6 * max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 26.0);
  col = mix(col, col * dif + spec * 0.35, body);
  // fins let the light through: they glow a little where they are thin
  col += (1.0 - body) * c.rgb * 0.25;
  // a skin rendered in Blender already has its light, shine and shadows
  col = mix(col, c.rgb, uBaked);
  // a fin turned edge-on is darker and more see-through
  col *= 1.0 - vFold * 0.35;
  // iridescence along the flank, strongest on tetras
  float band = exp(-pow((vUv.y - 0.58) * 9.0, 2.0)) * smoothstep(0.3, 0.9, vUv.x);
  vec3 irid = 0.5 + 0.5 * cos(6.2831 * (vUv.x * 1.3 + uTime * 0.15 + vec3(0.0, 0.33, 0.67)));
  col += band * mix(vec3(0.1), irid * 0.35, uIrid) * body * (1.0 - 0.6 * uBaked);
  gl_FragColor = vec4(col, c.a * uAlpha * (1.0 - vFold * 0.25));
}`;

// ------------------------------------------------------------------ crab

interface Crab {
  scale: number;
  home: number;
  range: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  x: number;
  vx: number;
  target: number;
  phase: number;
  claw: number;
  clawT: number;
  wait: number;
  alpha: number;
  active: boolean;
  frame: number;
}

export class Ecosystem {
  sand: THREE.Mesh;
  sandMat: THREE.ShaderMaterial;
  rocks: { mesh: THREE.Mesh; x: number; w: number; h: number; mat: THREE.ShaderMaterial; sink: number }[] = [];
  plants: Plant[] = [];
  /** a blade in a hand: node i pulled toward (x, y) */
  plantGrip: { p: Plant; i: number; x: number; y: number } | null = null;
  fish: Fish[] = [];
  crabs: Crab[] = [];
  shadows: THREE.Mesh[] = [];
  private shadowMat: THREE.ShaderMaterial;
  reveal = 0;
  /** the tank's fill (0..1), so plants stay under the surface */
  fillHint = 0.56;
  /** overall brightness of the plants */
  plantTone = 1;
  /** the water depth plants are grown for (px); null: from the tank and fillHint */
  plantDepth: number | null = null;
  /** fish size against a 1536 × 720 tank; null: from the tank's own size */
  fishTank: number | null = null;
  plantsOn = false;
  fishOn = false;
  drainX = 0;
  drainOpen = 0;
  floorY = 30;
  W = 1;
  H = 1;
  time = 0;
  clicks: { x: number; y: number; t: number }[] = [];
  private skins = new Map<string, { skin: FishSkin; tex: THREE.CanvasTexture<HTMLCanvasElement | HTMLImageElement>; baked: number }>();
  /** skins rendered in Blender (tools/blender/fish.py), by species: laid over the painted ones once loaded */
  bakedSkins = new Map<string, string>();
  /** draws a crab's frame from rendered images (phase: its walk, claw: 0..1 raised, time: s); false paints it */
  crabSheet: ((ctx: CanvasRenderingContext2D, w: number, h: number, phase: number, claw: number, time: number) => boolean) | null = null;
  /** more species, painted on demand: a skin, a cruising speed, a size, how iridescent */
  catalog = new Map<string, { skin: () => FishSkin & { bodyH?: number }; speed: number; size: number; irid: number }>();
  /** the species a fish that swims off may come back as (repeat an id to make it likelier) */
  pool: string[] = ['ember', 'tang', 'angel', 'gold'];
  private blades: THREE.Texture[];
  private groups: { seabed: THREE.Group; plantsBack: THREE.Group; plantsFront: THREE.Group; fish: THREE.Group; shadows: THREE.Group };

  constructor(groups: { seabed: THREE.Group; plantsBack: THREE.Group; plantsFront: THREE.Group; fish: THREE.Group; shadows: THREE.Group }) {
    this.groups = groups;
    // sand
    this.sandMat = new THREE.ShaderMaterial({
      uniforms: {
        uFloor: { value: 30 },
        uReveal: { value: 0 },
        uTime: { value: 0 },
        uDrain: { value: new THREE.Vector2() },
        uDrainOpen: { value: 0 },
        uW: { value: 1 },
        uPebbles: { value: 1 },
        uGrate: { value: 1 },
        uBand: { value: 14 },
        uDune: { value: 22 },
      },
      vertexShader: `varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: SAND_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sg = new THREE.PlaneGeometry(1, 1);
    sg.translate(0.5, 0.5, 0);
    this.sand = new THREE.Mesh(sg, this.sandMat);
    this.sand.frustumCulled = false;
    this.sand.renderOrder = 5;
    groups.seabed.add(this.sand);

    // plant blades
    this.blades = (['ribbon', 'feather', 'round'] as const).map((k) => {
      const t = new THREE.CanvasTexture(paintBlade(k));
      t.anisotropy = 4;
      return t;
    });

    // shadows
    this.shadowMat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uA; varying vec2 vUv; void main(){ vec2 q = vUv * 2.0 - 1.0; float d = dot(q, q); gl_FragColor = vec4(0.0, 0.0, 0.0, exp(-d * 3.2) * 0.55 * uA); }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });

    this.setRocks([
      { fx: 0.075, w: 150, h: 104, seed: 1.3 },
      { fx: 0.145, w: 86, h: 58, seed: 7.9 },
      { fx: 0.905, w: 128, h: 92, seed: 4.2 },
    ]);
  }

  /** replace the rocks (fx: centre as a fraction of the width, w/h in px) */
  setRocks(specs: { fx: number; w: number; h: number; seed: number; sink?: number }[]) {
    for (const r of this.rocks) {
      r.mesh.parent?.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    this.rocks = [];
    for (const r of specs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uSeed: { value: r.seed }, uReveal: { value: 0 } },
        vertexShader: ROCK_VERT,
        fragmentShader: ROCK_FRAG,
        side: THREE.FrontSide,
        depthTest: true,
        depthWrite: true,
      });
      const mesh = new THREE.Mesh(rockGeometry(r.seed), mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.groups.seabed.add(mesh);
      this.rocks.push({ mesh, x: r.fx, w: r.w, h: r.h, mat, sink: r.sink ?? 0 });
    }
    if (this.W > 1) this.layout(this.W, this.H, this.floorY);
  }

  private makeCrab(scale: number, home: number, range: number): Crab {
    const S = Math.min(6, Math.max(3, Math.ceil(scale * 2.2)));
    const cc = document.createElement('canvas');
    cc.width = 96 * S;
    cc.height = 60 * S;
    const cctx = cc.getContext('2d')!;
    const ctex = new THREE.CanvasTexture(cc);
    ctex.anisotropy = 4;
    const cmat = new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
    const cmesh = new THREE.Mesh(new THREE.PlaneGeometry(96, 60), cmat);
    cmesh.frustumCulled = false;
    cmesh.renderOrder = 6;
    cmesh.scale.set(scale, scale, 1);
    this.groups.seabed.add(cmesh);
    return { scale, home, range, canvas: cc, ctx: cctx, tex: ctex, mesh: cmesh, x: 0, vx: 0, target: 0, phase: Math.random() * 6, claw: 0, clawT: 0, wait: rand(0.5, 3), alpha: 0, active: false, frame: 0 };
  }

  layout(W: number, H: number, floorY: number) {
    this.W = W;
    this.H = H;
    this.floorY = floorY;
    this.drainX = W * 0.5;
    this.sand.scale.set(W, floorY + 40, 1);
    const u = this.sandMat.uniforms;
    u.uFloor.value = floorY;
    u.uW.value = W;
    u.uDrain.value.set(this.drainX, floorY);
    for (const r of this.rocks) {
      r.mesh.scale.set(r.w * 0.55, r.h * 0.62, r.w * 0.4);
      r.mesh.position.set(W * r.x, floorY + r.h * 0.12 - r.sink, -200);
    }
  }

  /** rock obstacles for the physics: centre, half size (content px) */
  rockBoxes() {
    return this.rocks.map((r) => ({ x: this.W * r.x, y: this.floorY + r.h * 0.28, hx: r.w * 0.4, hy: r.h * 0.3 }));
  }

  // ---------------------------------------------------------------- plants

  /** swap the painted plant textures for images (ribbon, feather, round: base at the bottom) as they load */
  setBladeImages(urls: Record<string, string>) {
    (['ribbon', 'feather', 'round'] as const).forEach((k, i) => {
      if (!urls[k]) return;
      const img = new Image();
      img.onload = () => {
        this.blades[i].image = img;
        this.blades[i].needsUpdate = true;
      };
      img.src = urls[k];
    });
  }

  spawnPlants(custom?: PlantSpot[]) {
    this.clearPlants();
    const W = this.W;
    const spots: PlantSpot[] = custom ?? [
      { x: 0.03, kind: 0, n: 4, len: 0.62 },
      { x: 0.11, kind: 1, n: 2, len: 0.5 },
      { x: 0.2, kind: 2, n: 2, len: 0.36 },
      { x: 0.31, kind: 0, n: 3, len: 0.44 },
      { x: 0.62, kind: 1, n: 2, len: 0.42 },
      { x: 0.7, kind: 0, n: 4, len: 0.56 },
      { x: 0.8, kind: 2, n: 3, len: 0.4 },
      { x: 0.87, kind: 0, n: 3, len: 0.66 },
      { x: 0.95, kind: 1, n: 2, len: 0.52 },
      { x: 0.015, kind: 0, n: 2, len: 0.42, front: true },
      { x: 0.975, kind: 0, n: 2, len: 0.48, front: true },
      { x: 0.42, kind: 2, n: 1, len: 0.22, front: true },
    ];
    const waterH = this.plantDepth ?? Math.max(120, (this.H - this.floorY) * this.fillHint);
    let k = 0;
    for (const s of spots) {
      for (let i = 0; i < s.n; i++) {
        const kind = s.kind;
        const len = waterH * s.len * rand(0.75, 1.1);
        const width = kind === 0 ? rand(17, 25) : kind === 1 ? rand(46, 60) : rand(34, 44);
        const sp = s.spread ?? 14;
        this.plants.push(this.makePlant(W * s.x + rand(-sp, sp) + i * rand(-8, 8), len, width, kind, !!s.front, k++ * 0.09));
      }
    }
    this.plantsOn = true;
  }

  private makePlant(x: number, len: number, width: number, kind: number, front: boolean, delay: number): Plant {
    const n = 14;
    const R = 3; // render vertices per segment
    const nodes = new Float32Array(n * 2);
    const prev = new Float32Array(n * 2);
    const flow = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      nodes[2 * i] = x;
      nodes[2 * i + 1] = this.floorY - 4;
      prev[2 * i] = x;
      prev[2 * i + 1] = this.floorY - 4;
    }
    const geo = new THREE.BufferGeometry();
    const m = (n - 1) * R + 1;
    const pos = new THREE.BufferAttribute(new Float32Array(m * 2 * 3), 3);
    pos.setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(m * 2 * 2);
    const side = new Float32Array(m * 2);
    const idx: number[] = [];
    for (let i = 0; i < m; i++) {
      const v = i / (m - 1);
      uv.set([0, v, 1, v], i * 4);
      side[2 * i] = 0;
      side[2 * i + 1] = 1;
      if (i < m - 1) {
        const a = 2 * i;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geo.setAttribute('position', pos);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.blades[kind] }, uTone: { value: rand(0.8, 1.1) * (front ? 0.92 : 1) * this.plantTone }, uAlpha: { value: 1 }, uBaseFade: { value: front ? 1 : 0 } },
      vertexShader: PLANT_VERT,
      fragmentShader: PLANT_FRAG,
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = front ? 50 : 4;
    (front ? this.groups.plantsFront : this.groups.plantsBack).add(mesh);
    return { rootX: x, len, width, nodes, prev, flow, n, grow: 0, delay, mesh, pos, twist: rand(0, 6), phase: rand(0, 6), front };
  }

  clearPlants() {
    for (const p of this.plants) {
      p.mesh.parent?.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.plants = [];
    this.plantsOn = false;
  }

  private plantG = { x: 0, y: -980 };
  /** how briskly the fish and crabs go about (1 = the AQUA page) */
  pace = 1;
  /** how much of the water's flow carries a fish along */
  drift = 0.35;

  private updatePlants(dt: number, c: EcoContext) {
    const f = c.fluid;
    // the plants feel gravity through the water: a shake turns it only
    // gradually (the blades are slowed by the water around them)
    const gk = 1 - Math.exp(-dt / 0.35);
    this.plantG.x += (c.gx - this.plantG.x) * gk;
    this.plantG.y += (c.gy - this.plantG.y) * gk;
    const gMag = Math.hypot(this.plantG.x, this.plantG.y) || 1;
    const gnx = this.plantG.x / gMag;
    const gny = this.plantG.y / gMag;
    const gAir = Math.min(gMag, 1600);
    for (const p of this.plants) {
      const target = this.plantsOn ? 1 : 0;
      const t = this.time - p.delay;
      if (this.plantsOn && t > 0) p.grow = Math.min(1, p.grow + dt * 0.55);
      else if (!this.plantsOn) p.grow = Math.max(0, p.grow - dt * 0.9);
      void target;
      const n = p.n;
      const seg = (p.len * p.grow) / (n - 1);
      const N = p.nodes;
      const P = p.prev;
      const F = p.flow;
      // the current follows the water with a lag of ~0.8 s
      const fk = 1 - Math.exp(-dt / 0.8);
      // velocities carry over per 1/60 s, whatever the frame rate
      const keep = Math.pow(0.9, dt * 60);
      // plants drawn in front of everything grow from the top of the sand
      const rootY = (p.front ? this.floorY + 8 : this.floorY - 6) + (1 - this.reveal) * -50;
      N[0] = p.rootX;
      N[1] = rootY;
      P[0] = p.rootX;
      P[1] = rootY;
      for (let i = 1; i < n; i++) {
        const x = N[2 * i];
        const y = N[2 * i + 1];
        let vx = (x - P[2 * i]) * keep;
        let vy = (y - P[2 * i + 1]) * keep;
        const level = c.waterOn ? f.levelAt(x) : -1e9;
        // how far under the water this node is: blended over a few px, so a
        // tip crossing a passing wave eases between floating and flopping
        const wetK = Math.min(1, Math.max(0, (level - y) / 16 + 0.5));
        const tip = i / (n - 1);
        // buoyant blades stand against (smoothed) effective gravity
        let ax = -gnx * 260 * (0.6 + tip) * wetK;
        let ay = -gny * 260 * (0.6 + tip) * wetK;
        if (wetK > 0) {
          f.velocityAt(x, y, tmpV);
          F[2 * i] += (tmpV.x - F[2 * i]) * fk;
          F[2 * i + 1] += (tmpV.y - F[2 * i + 1]) * fk;
          // a strong slosh bends the blades, it does not whip them
          const fm = Math.hypot(F[2 * i], F[2 * i + 1]) * FLOW_GAIN;
          const lim = fm > 1e-3 ? (FLOW_MAX * Math.tanh(fm / FLOW_MAX) * FLOW_GAIN) / fm : 0;
          // plus a slow idle drift in the tank, two long periods so it
          // never looks mechanical
          const idle = (Math.sin(this.time * 0.5 + p.phase + i * 0.22) * IDLE_A + Math.sin(this.time * 0.21 + p.phase * 1.7) * IDLE_A * 0.6) * (0.3 + tip);
          const k = PLANT_K * dt * wetK;
          vx += ((F[2 * i] * lim + idle) * dt - vx) * k;
          vy += (F[2 * i + 1] * lim * dt - vy) * k;
          // a fish swimming through pushes the blades aside and drags them a little its way
          for (const o of this.fish) {
            const r = o.skin.len * o.size * 0.4;
            const dx = x - o.x;
            const dy = y - o.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < r * r) {
              const fall = (1 - Math.sqrt(d2) / r) * wetK * dt;
              vx += (o.vx * 0.5 + (dx / r) * 60) * fall;
              vy += (o.vy * 0.5 + (dy / r) * 60) * fall;
            }
          }
        }
        if (wetK < 1) {
          // out of the water a blade has no support: it flops over, slowed
          // by its own weight of water
          const dry = 1 - wetK;
          ax += gnx * gAir * 0.6 * dry;
          ay += gny * gAir * 0.6 * dry;
          const dk = 1 - 0.1 * dry * Math.min(2, dt * 60);
          vx *= dk;
          vy *= dk;
        }
        // never faster than a blade can move through water
        const vm = Math.hypot(vx, vy);
        const vmax = 5 * dt * 60;
        if (vm > vmax) {
          vx *= vmax / vm;
          vy *= vmax / vm;
        }
        P[2 * i] = x;
        P[2 * i + 1] = y;
        N[2 * i] = x + vx + ax * dt * dt;
        N[2 * i + 1] = y + vy + ay * dt * dt;
      }
      // smooth out kinks the flow may have put in
      for (let i = 1; i < n - 1; i++) {
        N[2 * i] += ((N[2 * (i - 1)] + N[2 * (i + 1)]) * 0.5 - N[2 * i]) * 0.22;
        N[2 * i + 1] += ((N[2 * (i - 1) + 1] + N[2 * (i + 1) + 1]) * 0.5 - N[2 * i + 1]) * 0.22;
      }
      // constraints: segment length, then bending stiffness toward straight
      for (let it = 0; it < 6; it++) {
        for (let i = 1; i < n; i++) {
          const ax = N[2 * (i - 1)];
          const ay = N[2 * (i - 1) + 1];
          let dx = N[2 * i] - ax;
          let dy = N[2 * i + 1] - ay;
          const d = Math.hypot(dx, dy) || 1e-3;
          dx /= d;
          dy /= d;
          N[2 * i] = ax + dx * seg;
          N[2 * i + 1] = ay + dy * seg;
          if (i >= 2) {
            const bx = N[2 * (i - 2)];
            const by = N[2 * (i - 2) + 1];
            const ex = ax + (ax - bx);
            const ey = ay + (ay - by);
            const st = PLANT_ST * (1 - i / n) + 0.02;
            N[2 * i] += (ex - N[2 * i]) * st;
            N[2 * i + 1] += (ey - N[2 * i + 1]) * st;
          } else {
            // the first segment leaves the sand upward
            N[2 * i] += (p.rootX - N[2 * i]) * 0.3;
            if (N[2 * i + 1] < rootY + seg * 0.5) N[2 * i + 1] = rootY + seg * 0.5;
          }
          if (N[2 * i + 1] < this.floorY - 8) N[2 * i + 1] = this.floorY - 8;
          N[2 * i] = clamp(N[2 * i], 2, this.W - 2);
          N[2 * i + 1] = Math.min(N[2 * i + 1], this.H - 2);
        }
      }
      // a hand pulling a blade: the nodes up to the one it holds lean along the line toward it, past
      // the blade's own stiffness, its segments kept their length
      const g = this.plantGrip;
      if (g && g.p === p) {
        for (let j = 1; j < n; j++) {
          const u = j / g.i;
          const k = 0.9 * Math.min(1, u);
          N[2 * j] += (N[0] + (g.x - N[0]) * u - N[2 * j]) * k;
          N[2 * j + 1] += (N[1] + (g.y - N[1]) * u - N[2 * j + 1]) * k;
        }
        for (let j = 1; j < n; j++) {
          const dx = N[2 * j] - N[2 * j - 2];
          const dy = N[2 * j + 1] - N[2 * j - 1];
          const d = Math.hypot(dx, dy) || 1e-3;
          N[2 * j] = N[2 * j - 2] + (dx / d) * seg;
          N[2 * j + 1] = N[2 * j - 1] + (dy / d) * seg;
        }
      }
      // ribbon vertices along a Catmull-Rom curve through the nodes
      const arr = p.pos.array as Float32Array;
      const R = 3;
      const M = (n - 1) * R + 1;
      const px = (i: number) => N[2 * Math.max(0, Math.min(n - 1, i))];
      const py = (i: number) => N[2 * Math.max(0, Math.min(n - 1, i)) + 1];
      let lx = 0;
      let ly = 0;
      for (let k = 0; k < M; k++) {
        const seg = Math.min(n - 2, Math.floor(k / R));
        const t = k / R - seg;
        const t2 = t * t;
        const t3 = t2 * t;
        const cr = (a: number, b: number, c2: number, d: number) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (-a + 3 * b - 3 * c2 + d) * t3);
        const x = cr(px(seg - 1), px(seg), px(seg + 1), px(seg + 2));
        const y = cr(py(seg - 1), py(seg), py(seg + 1), py(seg + 2));
        let tx = k === 0 ? px(1) - px(0) : x - lx;
        let ty = k === 0 ? py(1) - py(0) : y - ly;
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl;
        ty /= tl;
        lx = x;
        ly = y;
        const v = k / (M - 1);
        // blades twist as they rise: a little narrower where they turn
        const tw = 0.7 + 0.3 * Math.abs(Math.cos(p.twist + v * 2.6 + Math.sin(this.time * 0.6 + p.phase) * 0.4));
        const taper = p.width * (1 - v * 0.3) * (p.width < 30 ? tw : 1) * (0.25 + 0.75 * p.grow);
        const nx = -ty * taper * 0.5;
        const ny = tx * taper * 0.5;
        arr[k * 6] = x + nx;
        arr[k * 6 + 1] = y + ny;
        arr[k * 6 + 2] = 0;
        arr[k * 6 + 3] = x - nx;
        arr[k * 6 + 4] = y - ny;
        arr[k * 6 + 5] = 0;
      }
      p.pos.needsUpdate = true;
      p.mesh.visible = p.grow > 0.01;
    }
  }

  // ---------------------------------------------------------------- fish

  private skinFor(species: string) {
    let cached = this.skins.get(species);
    if (!cached) {
      const sk = this.catalog.get(species)?.skin() ?? paintFish(species as Species);
      const tx = new THREE.CanvasTexture<HTMLCanvasElement | HTMLImageElement>(sk.canvas);
      tx.anisotropy = 4;
      const entry = (cached = { skin: sk, tex: tx, baked: 0 });
      this.skins.set(species, entry);
      const url = this.bakedSkins.get(species);
      if (url) {
        const img = new Image();
        img.onload = () => {
          // same layout as the drawing at twice its resolution: use the render itself, sharp
          tx.image = img;
          tx.needsUpdate = true;
          entry.baked = 1;
          for (const f of this.fish) if (f.species === species) f.mat.uniforms.uBaked.value = 1;
        };
        img.src = url;
      }
    }
    return cached;
  }

  private skinUniforms(species: string, skin: FishSkin, tex: THREE.Texture) {
    const cat = this.catalog.get(species);
    if (cat)
      return {
        uTex: { value: tex },
        uTail: { value: skin.tailStart },
        uAmp: { value: skin.ht * 0.03 },
        uLen: { value: skin.len },
        uIrid: { value: cat.irid },
        uBodyH: { value: (skin as FishSkin & { bodyH?: number }).bodyH ?? 0.2 },
        uBaked: { value: this.skins.get(species)?.baked ?? 0 },
      };
    return {
      uTex: { value: tex },
      uTail: { value: skin.tailStart },
      uAmp: { value: skin.ht * 0.03 },
      uLen: { value: skin.len },
      uIrid: { value: species === 'tetra' ? 1 : species === 'ember' ? 0.3 : species === 'tang' ? 0.35 : 0.1 },
      // half the body's height as a fraction of the texture height
      uBodyH: { value: species === 'angel' ? 0.125 : species === 'ember' ? 0.155 : 0.21 },
      uBaked: { value: this.skins.get(species)?.baked ?? 0 },
    };
  }

  /** a fish that swam off comes back from the other side as another species */
  private changeFish(fish: Fish, c: EcoContext) {
    const others = this.pool.filter((sp) => sp !== fish.species);
    const species = others.length ? others[Math.floor(Math.random() * others.length)] : fish.species;
    const { skin, tex } = this.skinFor(species);
    const u = this.skinUniforms(species, skin, tex);
    for (const k of Object.keys(u) as (keyof typeof u)[]) fish.mat.uniforms[k].value = u[k].value;
    fish.mesh.geometry.dispose();
    fish.mesh.geometry = new THREE.PlaneGeometry(skin.len, skin.ht, 18, 1);
    fish.species = species;
    fish.skin = skin;
    fish.speed = this.speedOf(species, false);
    fish.size = this.sizeOf(species, false);
    fish.beat = 8;
    const fromLeft = Math.random() < 0.5;
    fish.x = fromLeft ? -skin.len * fish.size * 0.5 : c.W + skin.len * fish.size * 0.5;
    fish.y = this.floorY + rand(60, Math.max(80, (c.H - this.floorY) * 0.5));
    fish.vx = fromLeft ? 120 : -120;
    fish.vy = 0;
    fish.facing = fish.scaleX = fromLeft ? 1 : -1;
    fish.tx = rand(c.W * 0.3, c.W * 0.7);
    fish.ty = fish.y;
    fish.retarget = rand(3, 6);
    fish.leaving = 0;
    fish.roam = rand(25, 60);
  }

  private speedOf(species: string, mascot: boolean) {
    const cat = this.catalog.get(species);
    if (cat) return cat.speed * rand(0.85, 1.1);
    return species === 'tetra' ? rand(70, 95) : mascot ? 58 : rand(42, 68);
  }

  private sizeOf(species: string, mascot: boolean) {
    // fish scale with the tank so a small window is not a goldfish bowl
    const tank = this.fishTank ?? Math.max(0.62, Math.min(1.1, Math.sqrt((this.W * (this.H - this.floorY)) / (1536 * 720))));
    const cat = this.catalog.get(species);
    return (mascot ? 1.25 : rand(0.85, 1.1)) * (species === 'tetra' ? 1.5 : 1.45) * tank * (cat?.size ?? 1);
  }

  spawnFish(fromRight = true, set?: { species: string; count: number; school?: number; mascot?: boolean }[]) {
    this.clearFish();
    const add = (species: string, count: number, school: number, mascot = false) => {
      const { skin, tex } = this.skinFor(species);
      for (let i = 0; i < count; i++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            ...this.skinUniforms(species, skin, tex),
            uPhase: { value: 0 },
            uBend: { value: 0 },
            uAlpha: { value: 0 },
            uTime: { value: 0 },
          },
          vertexShader: FISH_VERT,
          fragmentShader: FISH_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(skin.len, skin.ht, 18, 1), mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 8 + this.fish.length;
        this.groups.fish.add(mesh);
        const size = this.sizeOf(species, mascot);
        const fx = fromRight ? this.W - rand(20, 160) : rand(40, this.W - 40);
        this.fish.push({
          species,
          skin,
          mesh,
          mat,
          x: fx,
          y: this.floorY + rand(80, (this.H - this.floorY) * 0.45),
          vx: fromRight ? -rand(200, 420) : 0,
          vy: 0,
          facing: fromRight ? -1 : 1,
          scaleX: fromRight ? -1 : 1,
          tilt: 0,
          size,
          speed: this.speedOf(species, mascot),
          tx: rand(80, this.W - 80),
          ty: this.floorY + rand(80, 300),
          retarget: rand(1, 4),
          phase: rand(0, 6),
          beat: species === 'tetra' ? 13 : 8,
          panic: 0,
          alpha: 0,
          school,
          mascot,
          away: 0,
          leaving: 0,
          roam: rand(15, 60),
        });
      }
    };
    if (set) for (const f of set) add(f.species, f.count, f.school ?? -1, !!f.mascot);
    else {
      add('ember', 1, -1, true);
      add('tetra', 9, 1);
      add('tang', 2, -1);
      add('angel', 2, -1);
      add('gold', 2, -1);
    }
    this.fishOn = true;
  }

  clearFish() {
    for (const f of this.fish) {
      f.mesh.parent?.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mat.dispose();
    }
    this.fish = [];
    this.fishOn = false;
  }

  /** fish swim away into the depth and fade (restore) */
  sendFishAway() {
    for (const f of this.fish) f.away = 0.001;
  }

  click(x: number, y: number) {
    this.clicks.push({ x, y, t: this.time });
    for (const f of this.fish) {
      const d = Math.hypot(f.x - x, f.y - y);
      if (d < 220) {
        f.panic = 1;
        const k = 900 / Math.max(40, d);
        f.vx += ((f.x - x) / Math.max(d, 1)) * k * 1.4;
        f.vy += ((f.y - y) / Math.max(d, 1)) * k;
      }
    }
    for (const cr of this.crabs) {
      if (cr.active && Math.abs(cr.x - x) < 90 * cr.scale && y < this.floorY + 80 * cr.scale) {
        cr.claw = 1;
        cr.clawT = 1.2;
        cr.target = clamp(cr.x + (cr.x > x ? 160 : -160), 60, this.W - 60);
      }
    }
  }

  private updateFish(dt: number, c: EcoContext) {
    const f = c.fluid;
    const calm = 1 - clamp(c.energy, 0, 1);
    const shake = clamp(c.shake / 9000, 0, 1);
    for (const fish of this.fish) {
      const level = c.waterOn ? f.levelAt(fish.x) : this.floorY;
      const waterTop = level - 12 - fish.skin.ht * 0.4 * fish.size;
      const waterBot = this.floorY + 22;
      const hasWater = waterTop - waterBot > 30;
      // ---- target selection
      fish.retarget -= dt;
      if (fish.retarget <= 0 || Math.hypot(fish.tx - fish.x, fish.ty - fish.y) < 30) {
        fish.tx = rand(60, c.W - 60);
        fish.ty = rand(waterBot + 10, Math.max(waterBot + 20, waterTop - 10));
        fish.retarget = rand(2.5, 6);
      }
      // now and then a lone fish swims off the side, to come back as another
      if (!fish.mascot && fish.school < 0 && !fish.leaving && this.pace > 0.5) {
        fish.roam -= dt;
        if (fish.roam <= 0) fish.leaving = fish.x < c.W / 2 ? -1 : 1;
      }
      if (fish.leaving) {
        fish.tx = fish.leaving > 0 ? c.W + 400 : -400;
        fish.ty = fish.y;
        fish.retarget = 1;
      }
      let tx = fish.tx;
      let ty = fish.ty;
      // the mascot comes to say hello when the water is calm
      if (fish.mascot && c.pointer.inside && calm > 0.45 && c.pointer.y < level - 10) {
        tx = c.pointer.x + (fish.x < c.pointer.x ? -46 : 46);
        ty = c.pointer.y - 6;
      }
      // tetras school around their centre
      if (fish.school > 0) {
        let sx = 0;
        let sy = 0;
        let svx = 0;
        let svy = 0;
        let n = 0;
        for (const o of this.fish) {
          if (o.school !== fish.school || o === fish) continue;
          sx += o.x;
          sy += o.y;
          svx += o.vx;
          svy += o.vy;
          n++;
          const d = Math.hypot(o.x - fish.x, o.y - fish.y);
          if (d < 18) {
            fish.vx -= ((o.x - fish.x) / (d + 1)) * 140 * dt;
            fish.vy -= ((o.y - fish.y) / (d + 1)) * 140 * dt;
          }
        }
        if (n) {
          const leader = this.fish.find((o) => o.school === fish.school)!;
          if (leader !== fish) {
            tx = sx / n * 0.5 + leader.tx * 0.5;
            ty = sy / n * 0.5 + leader.ty * 0.5;
          }
          fish.vx += (svx / n - fish.vx) * 0.6 * dt;
          fish.vy += (svy / n - fish.vy) * 0.6 * dt;
        }
      }
      // ---- steering
      const speed = fish.speed * fish.size * this.pace * (1 + fish.panic * 2.6 + shake * 1.5);
      const dx = tx - fish.x;
      const dy = ty - fish.y;
      const dl = Math.hypot(dx, dy) || 1;
      let ax = (dx / dl) * speed * 1.6 - fish.vx * 0.8;
      let ay = (dy / dl) * speed * 0.9 - fish.vy * 0.8;
      // a fish can't rise or sink straight up: for a steep target it keeps swimming forward and slants
      if (Math.abs(dy) > Math.abs(dx) * 0.6) ax += fish.facing * speed * 1.2;
      // keep inside the water and off the glass
      if (fish.y > waterTop) ay -= (fish.y - waterTop) * 9;
      if (fish.y < waterBot) ay += (waterBot - fish.y) * 9;
      if (!fish.leaving) {
        if (fish.x < 40) ax += (40 - fish.x) * 8;
        if (fish.x > c.W - 40) ax -= (fish.x - (c.W - 40)) * 8;
      }
      // a hand coming close: dart aside (the mascot is curious instead)
      if (!fish.mascot && c.pointer.inside) {
        const ox = fish.x - c.pointer.x;
        const oy = fish.y - c.pointer.y;
        const d = Math.hypot(ox, oy);
        if (d < 140) {
          const k = (1 - d / 140) * 1400;
          ax += (ox / (d + 1)) * k;
          ay += (oy / (d + 1)) * k * 0.7;
          fish.panic = Math.max(fish.panic, 0.4 * (1 - d / 140));
        }
      }
      // avoid floating UI pieces
      for (const b of c.bodies) {
        // a piece far behind (the back layer) does not get in the way
        if ((b.userData as { layer?: string }).layer === 'back') continue;
        const r = Math.max(b.spec.w, b.spec.h) * 0.55 + 26;
        const ox = fish.x - b.x;
        const oy = fish.y - b.y;
        const d2 = ox * ox + oy * oy;
        if (d2 < r * r) {
          const d = Math.sqrt(d2) + 1e-3;
          const k = (1 - d / r) * 900 * this.pace;
          ax += (ox / d) * k;
          ay += (oy / d) * k;
        }
      }
      // panic: a frightened dart in a random direction on a hard shake
      if (shake > 0.45 && Math.random() < shake * dt * 3) {
        fish.panic = 1;
        const a = rand(0, Math.PI * 2);
        fish.vx += Math.cos(a) * 260;
        fish.vy += Math.sin(a) * 160;
      }
      fish.panic = Math.max(0, fish.panic - dt * 0.8);
      fish.vx += ax * dt;
      fish.vy += ay * dt;
      // carried by strong currents
      if (hasWater && c.waterOn) {
        f.velocityAt(fish.x, fish.y, tmpV);
        fish.x += tmpV.x * this.drift * dt;
        fish.y += tmpV.y * this.drift * dt;
      }
      // climb or dive no steeper than about 30 degrees to where it's going
      const vyMax = Math.abs(fish.vx) * 0.6 + 6;
      fish.vy = clamp(fish.vy, -vyMax, vyMax);
      const vmax = speed * 2.2;
      const vl = Math.hypot(fish.vx, fish.vy);
      if (vl > vmax) {
        fish.vx *= vmax / vl;
        fish.vy *= vmax / vl;
      }
      fish.x += fish.vx * dt;
      fish.y += fish.vy * dt;
      if (!hasWater) {
        // stranded while draining: sink to the floor
        fish.y = Math.max(this.floorY + 10, fish.y - 80 * dt);
      }
      const off = fish.skin.len * fish.size * 0.6;
      if (fish.leaving && (fish.x < -off || fish.x > c.W + off)) this.changeFish(fish, c);
      if (!fish.leaving) fish.x = clamp(fish.x, 10, c.W - 10);
      fish.y = clamp(fish.y, this.floorY + 8, c.H - 10);

      // ---- facing and turning
      if (Math.abs(fish.vx) > 12) fish.facing = fish.vx > 0 ? 1 : -1;
      fish.scaleX += (fish.facing - fish.scaleX) * Math.min(1, dt * 7);
      // ---- tail beat follows speed
      const sp = Math.hypot(fish.vx, fish.vy);
      fish.phase += dt * (fish.beat * (0.35 + sp / (fish.speed * 1.6)));
      // ---- render state
      const awayK = fish.away > 0 ? Math.min(1, fish.away) : 0;
      if (fish.away > 0) fish.away += dt * 0.8;
      fish.alpha += ((this.fishOn && fish.away === 0 ? 1 : 0) - fish.alpha) * Math.min(1, dt * 2.5);
      const sc = fish.size * (1 - awayK * 0.7);
      const m = fish.mesh;
      m.position.set(fish.x, fish.y, 0);
      m.scale.set(fish.scaleX * sc, sc, 1);
      const slant = clamp(Math.atan2(fish.vy, Math.abs(fish.vx) + 12), -0.55, 0.55);
      fish.tilt += (slant - fish.tilt) * Math.min(1, dt * 3);
      m.rotation.z = fish.tilt * Math.sign(fish.scaleX || 1);
      // the head turns first, and a hovering fish keeps adjusting
      fish.mat.uniforms.uBend.value = clamp(slant - fish.tilt, -0.3, 0.3) + Math.sin(this.time * 0.9 + fish.phase * 0.05) * 0.03;
      fish.mat.uniforms.uPhase.value = fish.phase;
      fish.mat.uniforms.uAlpha.value = fish.alpha * (1 - awayK);
      fish.mat.uniforms.uTime.value = this.time;
    }
    this.fish = this.fish.filter((fi) => {
      if (fi.away > 1.2) {
        fi.mesh.parent?.remove(fi.mesh);
        fi.mesh.geometry.dispose();
        fi.mat.dispose();
        return false;
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- crab

  /** a crab walks in from the right and patrols */
  startCrab() {
    const cr = this.makeCrab(1, this.W * 0.78, 260);
    cr.active = true;
    cr.x = this.W + 30;
    cr.target = this.W * 0.78;
    this.crabs.push(cr);
  }

  /** a crab already sitting on the sand at x (fraction), shuffling near home */
  addCrab(fx: number, scale: number, range = 60) {
    const cr = this.makeCrab(scale, this.W * fx, range);
    cr.active = true;
    cr.x = this.W * fx;
    cr.target = cr.x;
    cr.alpha = 1;
    this.crabs.push(cr);
  }

  crabsActive() {
    return this.crabs.some((c) => c.active);
  }

  stopCrab() {
    for (const c of this.crabs) {
      c.active = false;
      c.target = this.W + 60;
    }
  }

  clearCrabs() {
    for (const c of this.crabs) {
      c.mesh.parent?.remove(c.mesh);
      c.tex.dispose();
      (c.mesh.material as THREE.Material).dispose();
    }
    this.crabs = [];
  }

  private updateCrabs(dt: number, c: EcoContext) {
    for (const cr of this.crabs) this.updateCrab(cr, dt, c);
  }

  private updateCrab(cr: Crab, dt: number, c: EcoContext) {
    const want = cr.active ? 1 : 0;
    cr.alpha += (want * this.reveal - cr.alpha) * Math.min(1, dt * 2);
    if (cr.alpha < 0.01 && !cr.active) {
      cr.mesh.visible = false;
      return;
    }
    cr.mesh.visible = true;
    // a landing piece nearby startles it
    for (const b of c.bodies) {
      if (Math.abs(b.x - cr.x) < 80 * cr.scale && b.y - b.spec.h / 2 < this.floorY + 40 && Math.abs(b.rb.linvel().y) > 1.5) {
        cr.claw = 1;
        cr.clawT = 1;
        cr.target = clamp(cr.x + (cr.x > b.x ? 140 : -140), 60, c.W - 60);
      }
    }
    if (cr.active && Math.abs(cr.target - cr.x) < 4) {
      cr.wait -= dt;
      if (cr.wait <= 0) {
        cr.target = clamp(cr.home + rand(-cr.range, cr.range), 60, c.W - 60);
        cr.wait = rand(1.8, 5);
        if (Math.random() < 0.45) {
          cr.claw = 1;
          cr.clawT = 0.9;
        }
      }
    }
    // a hand reaching down to it: claws up, and it scuttles off
    const p = c.pointer;
    if (cr.active && p.inside && cr.clawT <= 0 && Math.abs(p.x - cr.x) < 70 * cr.scale && p.y < this.floorY + 90 * cr.scale) {
      cr.claw = 1;
      cr.clawT = 1;
      cr.target = clamp(cr.x + (cr.x > p.x ? 150 : -150), 60, c.W - 60);
    }
    // a hard shake knocks it over a little: it scuttles
    if (c.shake > 9000 && Math.random() < dt * 2) cr.target = clamp(cr.x + rand(-120, 120), 60, c.W - 60);
    const dx = cr.target - cr.x;
    const vc = 70 * Math.max(0.5, this.pace);
    const v = clamp(dx * 3, -vc, vc);
    cr.vx += (v - cr.vx) * Math.min(1, dt * 6);
    cr.x += cr.vx * dt;
    cr.phase += Math.abs(cr.vx) * dt * 0.22 / cr.scale;
    cr.clawT -= dt;
    if (cr.clawT <= 0) cr.claw += (0 - cr.claw) * Math.min(1, dt * 5);
    const y = this.floorY + 60 * cr.scale * 0.5 - 8 * cr.scale + Math.sin(cr.phase * 2) * 0.6 - (1 - this.reveal) * 80;
    cr.mesh.position.set(cr.x, y, 0);
    cr.frame++;
    if (cr.frame % 2 === 0) {
      if (!this.crabSheet?.(cr.ctx, cr.canvas.width, cr.canvas.height, cr.phase, cr.claw, this.time + cr.home))
        paintCrab(cr.ctx, cr.canvas.width, cr.canvas.height, cr.phase, cr.claw * (0.6 + 0.4 * Math.sin(this.time * 9)) + 0.15 * Math.sin(this.time * 1.3 + cr.home), cr.canvas.width / 96);
      cr.tex.needsUpdate = true;
    }
    (cr.mesh.material as THREE.MeshBasicMaterial).opacity = cr.alpha;
  }

  // ---------------------------------------------------------------- shadows

  private updateShadows(c: EcoContext) {
    const bodies = c.bodies;
    while (this.shadows.length < bodies.length) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.shadowMat.clone());
      m.frustumCulled = false;
      m.renderOrder = 6;
      this.groups.shadows.add(m);
      this.shadows.push(m);
    }
    for (let i = 0; i < this.shadows.length; i++) {
      const m = this.shadows[i];
      const b = bodies[i];
      if (!b || this.reveal < 0.05) {
        m.visible = false;
        continue;
      }
      const ext = Math.abs(Math.sin(b.angle)) * b.spec.w * 0.5 + Math.abs(Math.cos(b.angle)) * b.spec.h * 0.5;
      const gap = b.y - ext - this.floorY;
      if (gap > 90) {
        m.visible = false;
        continue;
      }
      const k = clamp(1 - gap / 90, 0, 1) * this.reveal;
      const wx = Math.abs(Math.cos(b.angle)) * b.spec.w + Math.abs(Math.sin(b.angle)) * b.spec.h;
      m.visible = true;
      m.position.set(b.x, this.floorY + 2, 0);
      m.scale.set(wx * (1.05 + gap * 0.006), 18 + gap * 0.2, 1);
      (m.material as THREE.ShaderMaterial).uniforms.uA.value = k;
      m.visible = k > 0.02;
    }
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, c: EcoContext) {
    this.time += dt;
    const su = this.sandMat.uniforms;
    su.uReveal.value = this.reveal;
    su.uTime.value = this.time;
    su.uDrainOpen.value = this.drainOpen;
    this.sand.visible = this.reveal > 0.001;
    for (const r of this.rocks) {
      r.mat.uniforms.uReveal.value = this.reveal;
      r.mesh.visible = this.reveal > 0.01;
      r.mesh.position.y = this.floorY + r.h * 0.12 - r.sink - (1 - this.reveal) * (r.h + 40);
    }
    if (this.plants.length) this.updatePlants(dt, c);
    if (this.fish.length) this.updateFish(dt, c);
    this.updateCrabs(dt, c);
    this.updateShadows(c);
  }
}
