import * as THREE from 'three';
import type { AquaRenderer } from '../../engine/render/AquaRenderer';
import { type Body, type BodyWorld } from '../../engine/physics/Bodies';
import { convexHull, hullSamples } from '../../engine/render/geometry';

/**
 * Chunks of the broken sheet: real floating bodies of clear ice (the 'ice'
 * material) that bob up to the surface, can be fished out and thrown like the
 * digits, and melt away: they shrink, round off and fade, then are removed.
 */

interface Floe {
  b: Body;
  geo: THREE.BufferGeometry;
  age: number;
  life: number;
  /** melting faster (a thaw) */
  rush: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Floes {
  list: Floe[] = [];
  private n = 0;

  constructor(
    private world: BodyWorld,
    private renderer: AquaRenderer,
  ) {}

  get count() {
    return this.list.length;
  }

  /** a chunk w × h (side view, content px) centred at x, y */
  spawn(x: number, y: number, w: number, h: number, life = rand(16, 26), vx = 0, vy = 0) {
    // a broken slab: a few straight fractured sides, flatter on top
    const k = 5 + Math.floor(Math.random() * 3);
    const pts: number[] = [];
    const a0 = rand(0, Math.PI * 2);
    for (let i = 0; i < k; i++) {
      const a = a0 + (i / k) * Math.PI * 2 + rand(-0.35, 0.35);
      const r = rand(0.86, 1.08);
      pts.push(Math.cos(a) * (w / 2) * r, Math.max(-h / 2, Math.min(h / 2, Math.sin(a) * (h / 2) * r * 1.25)));
    }
    const hull = convexHull(pts, 10);
    const shape = new THREE.Shape();
    for (let i = 0; i < hull.length; i += 2) {
      if (i === 0) shape.moveTo(hull[i], hull[i + 1]);
      else shape.lineTo(hull[i], hull[i + 1]);
    }
    shape.closePath();
    // a chunk is about as deep as it is tall, its edges rounded by melting
    const depth = Math.min(70, Math.max(18, (w + h) * 0.35));
    const bevel = Math.min(3.5, h * 0.14);
    const core = Math.max(1, depth - 2 * bevel);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: core, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 1 });
    geo.translate(0, 0, -core / 2);
    geo.computeVertexNormals();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < hull.length; i += 2) {
      minX = Math.min(minX, hull[i]);
      maxX = Math.max(maxX, hull[i]);
      minY = Math.min(minY, hull[i + 1]);
      maxY = Math.max(maxY, hull[i + 1]);
    }
    const bw = maxX - minX;
    const bh = maxY - minY;
    const b = this.world.add(
      {
        id: `floe-${this.n++}`,
        kind: 'chip',
        w: bw,
        h: bh,
        homeX: x,
        homeY: y,
        density: 0.9,
        hull,
        samples: hullSamples(hull, bw, bh),
        friction: 0.3,
        restitution: 0.08,
        fluidCore: 0,
      },
      true,
    );
    // floes ride at the front, with the call to action
    b.collider.setCollisionGroups((0x0008 << 16) | 0x000c);
    b.rb.setRotation(rand(-0.25, 0.25), true);
    b.rb.setLinvel({ x: vx / 100, y: vy / 100 }, true);
    b.rb.setAngvel(rand(-0.8, 0.8), true);
    b.z = 40 + (this.n % 20);
    b.userData = { solid: 1, tiltX: 0.1, tiltY: rand(-0.3, 0.3), glint: 0, wet: 1, opacity: 0, spin: 0, scale: 1, layer: 'front', floe: true };
    this.renderer.addSolid(b, { geometry: geo, mat: 'ice', depth, layer: 'front', alwaysSolid: true, rough: 0.1, tint: new THREE.Color(0.86, 0.97, 1.0) });
    this.list.push({ b, geo, age: 0, life, rush: 1 });
    return b;
  }

  /** everything melts within about `seconds` */
  meltAll(seconds: number) {
    for (const f of this.list) {
      const left = (f.life - f.age) / f.rush;
      if (left > seconds) f.rush = (f.life - f.age) / seconds;
    }
  }

  update(dt: number) {
    let w = 0;
    for (const f of this.list) {
      f.age += dt * f.rush;
      const u = f.age / f.life;
      const v = f.b.userData as Record<string, number>;
      if (u >= 1 || f.b.removed) {
        this.remove(f);
        continue;
      }
      // it fades in as the ice around it falls away, shrinks as it melts,
      // and goes clear before it is gone
      v.opacity = Math.min(1, f.age / 0.35) * (1 - Math.max(0, (u - 0.82) / 0.18));
      v.scale = 1 - 0.72 * Math.pow(u, 1.4);
      this.list[w++] = f;
    }
    this.list.length = w;
  }

  private remove(f: Floe) {
    this.renderer.removeSolid(f.b);
    this.world.remove(f.b);
    f.geo.dispose();
  }

  clear() {
    for (const f of this.list) this.remove(f);
    this.list = [];
  }
}
