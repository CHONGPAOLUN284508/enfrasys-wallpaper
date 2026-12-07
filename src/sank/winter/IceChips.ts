import * as THREE from 'three';

/**
 * Chips of ice thrown off a fracture or an impact: small bright shards that
 * spin, fall with the tank's gravity and fade. Drawn in the renderer's
 * overlay (content px, y up), so the window's glass clips them.
 */

const VERT = /* glsl */ `
attribute vec4 aC;   // x, y, size (px), alpha
attribute float aR;  // spin
uniform float uPR;
varying float vA;
varying float vR;
void main(){
  vA = aC.w;
  vR = aR;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aC.xy, 0.0, 1.0);
  gl_PointSize = aC.z * uPR;
}`;

const FRAG = /* glsl */ `
varying float vA;
varying float vR;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vR), s = sin(vR);
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  // an elongated, faceted shard
  float d = abs(q.x) + abs(q.y) * 2.1 + abs(q.x - q.y) * 0.25;
  float a = smoothstep(1.0, 0.78, d) * vA;
  if (a < 0.01) discard;
  vec3 col = mix(vec3(0.68, 0.82, 0.93), vec3(1.0), smoothstep(0.75, 0.05, d) * 0.9 + step(q.x, -0.1) * 0.15);
  gl_FragColor = vec4(col, a);
}`;

interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
  size: number;
  life: number;
  max: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class IceChips {
  chips: Chip[] = [];
  private max = 700;
  private attr: THREE.BufferAttribute;
  private rot: THREE.BufferAttribute;
  private points: THREE.Points;

  constructor(overlay: THREE.Scene, pr: number) {
    const g = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(new Float32Array(this.max * 4), 4);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    this.rot = new THREE.BufferAttribute(new Float32Array(this.max), 1);
    this.rot.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aC', this.attr);
    g.setAttribute('aR', this.rot);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.max * 3), 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uPR: { value: pr } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    g.setDrawRange(0, 0);
    overlay.add(this.points);
  }

  /** a spray of chips from (x, y), thrown mostly along `dir` (radians, y up) */
  burst(x: number, y: number, n: number, speed: number, dir = Math.PI / 2, spread = 1.2) {
    for (let i = 0; i < n; i++) {
      if (this.chips.length >= this.max) this.chips.shift();
      const a = dir + rand(-spread, spread);
      const s = speed * rand(0.3, 1);
      this.chips.push({ x: x + rand(-4, 4), y: y + rand(-4, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rand(0, 6.28), vr: rand(-14, 14), size: rand(2, 5), life: 0, max: rand(0.3, 0.75) });
    }
  }

  clear() {
    this.chips.length = 0;
  }

  update(dt: number, gx: number, gy: number, W: number, floor: number) {
    const C = this.chips;
    let w = 0;
    // chips are small and light: they slow quickly and sparkle where they broke off
    const drag = Math.exp(-5 * dt);
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      c.life += dt;
      if (c.life >= c.max) continue;
      c.vx = c.vx * drag + gx * 0.55 * dt;
      c.vy = c.vy * drag + gy * 0.55 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += c.vr * dt;
      if (c.x < 2 || c.x > W - 2) c.vx *= -0.4;
      if (c.y < floor) {
        c.y = floor;
        c.vy *= -0.2;
      }
      C[w++] = c;
    }
    C.length = w;
    const a = this.attr.array as Float32Array;
    const r = this.rot.array as Float32Array;
    for (let i = 0; i < w; i++) {
      const c = C[i];
      const u = c.life / c.max;
      a[4 * i] = c.x;
      a[4 * i + 1] = c.y;
      a[4 * i + 2] = c.size * (1 - 0.4 * u);
      // a glint as it turns
      a[4 * i + 3] = (1 - u * u) * (0.55 + 0.45 * Math.abs(Math.sin(c.r * 1.7)));
      r[i] = c.r;
    }
    this.attr.needsUpdate = true;
    this.rot.needsUpdate = true;
    this.points.geometry.setDrawRange(0, w);
  }
}
