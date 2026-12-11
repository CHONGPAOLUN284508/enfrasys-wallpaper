import * as THREE from 'three';
import type { FlipFluid } from '../fluid/FlipFluid';
import type { SprayParticle } from '../render/AquaRenderer';

/**
 * Bubbles, spray and suspended motes. Bubbles rise against the effective
 * gravity, wobble, ride the water's velocity field and pop at the surface.
 * Spray droplets are ballistic and are drawn into the water field, so they
 * render as real droplets. Motes drift with the flow and catch the light.
 */

interface Bubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  wob: number;
}

const BUBBLE_VERT = /* glsl */ `
attribute vec4 aB; // x, y, radius, alpha
uniform float uPR;
varying float vA;
void main(){
  vA = aB.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aB.xy, 0.0, 1.0);
  gl_PointSize = aB.z * 2.0 * uPR + 1.0;
}`;
const BUBBLE_FRAG = /* glsl */ `
varying float vA;
uniform float uSide;   // the sun's side: 1 right, -1 left
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  q.y = -q.y;
  float r = length(q);
  if (r > 1.0) discard;
  // a thin bright rim (total reflection at the edge), a dark transparent body,
  // a sharp window highlight and a soft bounce light at the bottom
  float rim = smoothstep(0.68, 0.94, r) * (1.0 - smoothstep(0.94, 1.0, r));
  vec2 hp = vec2(0.34 * uSide, 0.38);
  vec2 lp = vec2(-0.2 * uSide, -0.55);
  float hi = exp(-dot(q - hp, q - hp) * 38.0);
  float lo = exp(-dot(q - lp, q - lp) * 20.0) * 0.35;
  vec3 c = vec3(0.82, 0.96, 1.0) * rim + vec3(1.0) * hi + vec3(0.6, 0.9, 0.95) * lo;
  float a = rim * 0.75 + hi * 0.95 + lo * 0.5 + 0.05;
  gl_FragColor = vec4(c, a * vA);
}`;

const MOTE_FRAG = /* glsl */ `
varying float vA;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vec3(0.82, 0.95, 0.92), exp(-d * 3.0) * vA);
}`;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const tmp = { x: 0, y: 0 };

export class Effects {
  bubbles: Bubble[] = [];
  spray: SprayParticle[] = [];
  motes: { x: number; y: number; vx: number; vy: number; a: number; tw: number }[] = [];
  maxBubbles = 900;
  private bAttr: THREE.BufferAttribute;
  private bPoints: THREE.Points;
  private bMat: THREE.ShaderMaterial;
  private mAttr: THREE.BufferAttribute;
  private mPoints: THREE.Points;
  private mMat: THREE.ShaderMaterial;
  /** bubbler stone: a steady stream (x, rate) */
  bubbler: { x: number; on: boolean } = { x: 0, on: false };
  private bubblerAcc = 0;
  pops = 0;
  motesOn = false;
  /** where the water is frozen: bubbles and motes there are caught and hold still */
  frozenAt: ((x: number, y: number) => boolean) | null = null;

  constructor(overlay: THREE.Scene, pr: number) {
    const g = new THREE.BufferGeometry();
    this.bAttr = new THREE.BufferAttribute(new Float32Array(this.maxBubbles * 4), 4);
    this.bAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aB', this.bAttr);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxBubbles * 3), 3));
    this.bMat = new THREE.ShaderMaterial({
      uniforms: { uPR: { value: pr }, uSide: { value: 1 } },
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.bPoints = new THREE.Points(g, this.bMat);
    this.bPoints.frustumCulled = false;
    overlay.add(this.bPoints);

    const mg = new THREE.BufferGeometry();
    this.mAttr = new THREE.BufferAttribute(new Float32Array(260 * 4), 4);
    this.mAttr.setUsage(THREE.DynamicDrawUsage);
    mg.setAttribute('aB', this.mAttr);
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(260 * 3), 3));
    this.mMat = new THREE.ShaderMaterial({
      uniforms: { uPR: { value: pr } },
      vertexShader: BUBBLE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mPoints = new THREE.Points(mg, this.mMat);
    this.mPoints.frustumCulled = false;
    overlay.add(this.mPoints);
  }

  /** which side the sun is on (1 right, -1 left): the bubbles' highlight faces it */
  set side(s: number) {
    this.bMat.uniforms.uSide.value = s;
  }

  bubble(x: number, y: number, r = rand(1.5, 4.5), vx = 0, vy = 0) {
    if (this.bubbles.length >= this.maxBubbles) this.bubbles.shift();
    this.bubbles.push({ x, y, vx, vy, r, life: 0, wob: rand(0, 6) });
  }

  burst(x: number, y: number, n: number, spread = 30, rMax = 5) {
    for (let i = 0; i < n; i++) this.bubble(x + rand(-spread, spread), y + rand(-spread * 0.6, spread * 0.3), rand(1.2, rMax), rand(-60, 60), rand(-40, 80));
  }

  splash(x: number, y: number, n: number, speed: number, width: number) {
    for (let i = 0; i < n; i++) {
      const a = rand(-0.55, 0.55) + Math.PI / 2;
      const s = speed * rand(0.35, 1.0);
      this.spray.push({ x: x + rand(-width / 2, width / 2), y: y + rand(0, 6), vx: Math.cos(a) * s + rand(-80, 80), vy: Math.sin(a) * s, life: 0, size: rand(0.6, 1.2) });
    }
    if (this.spray.length > 3800) this.spray.splice(0, this.spray.length - 3800);
  }

  seedMotes(W: number, floorY: number, H: number) {
    this.motes = [];
    for (let i = 0; i < 220; i++) this.motes.push({ x: rand(0, W), y: rand(floorY, H * 0.7), vx: 0, vy: 0, a: rand(0.15, 0.6), tw: rand(0, 6) });
    this.motesOn = true;
  }

  clear() {
    this.bubbles = [];
    this.spray = [];
  }

  update(dt: number, fluid: FlipFluid, gx: number, gy: number, W: number, H: number, floorY: number, waterOn: boolean, time: number) {
    const gl = Math.hypot(gx, gy) || 1;
    const ux = -gx / gl;
    const uy = -gy / gl;
    // bubbler stone
    if (this.bubbler.on && waterOn) {
      this.bubblerAcc += dt * 9;
      while (this.bubblerAcc > 1) {
        this.bubblerAcc--;
        this.bubble(this.bubbler.x + rand(-3, 3), floorY + 8, rand(1.4, 3.6));
      }
    }
    // bubbles
    const B = this.bubbles;
    const frozen = this.frozenAt;
    let w = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (frozen && frozen(b.x, b.y)) {
        // caught in the ice: it stays where it is, a little flattened
        b.vx = 0;
        b.vy = 0;
        B[w++] = b;
        continue;
      }
      b.life += dt;
      const level = waterOn ? fluid.levelAt(b.x) : -1;
      if (b.y > level - b.r * 0.5 || b.life > 14) {
        if (b.y > level - 6 && b.life > 0.1) this.pops++;
        continue;
      }
      const rise = 60 + b.r * 34;
      fluid.velocityAt(b.x, b.y, tmp);
      b.vx += (tmp.x - b.vx) * Math.min(1, dt * 4) + Math.sin(b.life * 9 + b.wob) * b.r * 14 * dt;
      b.vy += (tmp.y - b.vy) * Math.min(1, dt * 4);
      b.x += (b.vx + ux * rise) * dt;
      b.y += (b.vy + uy * rise) * dt;
      if (b.x < 2 || b.x > W - 2) b.x = Math.min(W - 2, Math.max(2, b.x));
      if (b.y < floorY) b.y = floorY;
      B[w++] = b;
    }
    B.length = w;
    // spray
    const S = this.spray;
    w = 0;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      s.life += dt;
      s.vx += gx * dt;
      s.vy += gy * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 1 || s.x > W - 1) s.vx *= -0.3;
      s.x = Math.min(W - 1, Math.max(1, s.x));
      if (s.y > H - 1) {
        s.y = H - 1;
        s.vy = 0;
      }
      const level = fluid.levelAt(s.x);
      if ((s.y < level && s.vy < 0) || s.life > 2.5 || s.y < floorY) continue;
      S[w++] = s;
    }
    S.length = w;
    // motes
    for (const m of this.motes) {
      if (frozen && frozen(m.x, m.y)) continue;
      fluid.velocityAt(m.x, m.y, tmp);
      m.vx += (tmp.x * 0.8 - m.vx) * Math.min(1, dt * 2) + rand(-6, 6) * dt;
      m.vy += (tmp.y * 0.8 - m.vy) * Math.min(1, dt * 2) + rand(-6, 6) * dt - 2 * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += W;
      if (m.x > W) m.x -= W;
      if (m.y < floorY) m.y = floorY + 2;
    }

    // upload
    const ba = this.bAttr.array as Float32Array;
    const nb = Math.min(B.length, this.maxBubbles);
    for (let i = 0; i < nb; i++) {
      const b = B[i];
      const fadeIn = Math.min(1, b.life * 6);
      ba[4 * i] = b.x;
      ba[4 * i + 1] = b.y;
      ba[4 * i + 2] = b.r * (0.96 + 0.08 * Math.sin(b.life * 20 + b.wob));
      ba[4 * i + 3] = fadeIn * 0.9;
    }
    this.bAttr.needsUpdate = true;
    this.bPoints.geometry.setDrawRange(0, nb);
    const ma = this.mAttr.array as Float32Array;
    let nm = 0;
    if (this.motesOn && waterOn) {
      for (const m of this.motes) {
        const level = fluid.levelAt(m.x);
        if (m.y > level - 4) continue;
        ma[4 * nm] = m.x;
        ma[4 * nm + 1] = m.y;
        ma[4 * nm + 2] = 1.1;
        ma[4 * nm + 3] = m.a * (0.55 + 0.45 * Math.sin(time * 1.3 + m.tw));
        nm++;
      }
    }
    this.mAttr.needsUpdate = true;
    this.mPoints.geometry.setDrawRange(0, nm);
  }
}
