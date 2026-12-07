import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import opentype from 'opentype.js';

/**
 * Geometry for the physical pieces: rounded glass slabs, real extruded type
 * built from the page's own font outlines, and two sculpted objects.
 * All in local px, y up, centred on the body's centre, front face at +z.
 */

const fonts = new Map<string, Promise<opentype.Font>>();

export function loadFont(url: string) {
  let p = fonts.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => opentype.parse(b));
    fonts.set(url, p);
  }
  return p;
}

export function roundedRectShape(w: number, h: number, r: number) {
  r = Math.max(0.01, Math.min(r, w / 2 - 0.01, h / 2 - 0.01));
  const s = new THREE.Shape();
  const x0 = -w / 2;
  const y0 = -h / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0);
  s.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x0 + w, y0 + h - r);
  s.absarc(x0 + w - r, y0 + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y0 + h);
  s.absarc(x0 + r, y0 + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + r);
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function extrude(shapes: THREE.Shape | THREE.Shape[], depth: number, bevel: number, curveSegments: number, bevelSegments = 4, inset = true) {
  const bt = Math.min(bevel, depth * 0.45);
  const core = Math.max(0.01, depth - 2 * bt);
  // plates inset their cap so the outline matches the element exactly; type
  // keeps its true outline for the cap (an inward offset folds over itself
  // in the narrow notches of a serif face) and bevels outward a hair
  const g = new THREE.ExtrudeGeometry(shapes, {
    depth: core,
    bevelEnabled: bt > 0.05,
    bevelThickness: bt,
    bevelSize: bevel,
    bevelOffset: inset ? -bevel : -bevel * 0.5,
    bevelSegments,
    curveSegments,
  });
  g.translate(0, 0, -core / 2);
  g.computeVertexNormals();
  return g;
}

export function plateGeometry(w: number, h: number, radius: number, depth: number) {
  const bevel = Math.min(depth * 0.32, 7, Math.min(w, h) * 0.12);
  return extrude(roundedRectShape(w, h, radius), depth, bevel, radius > 14 ? 14 : 8, 5);
}

export function pathToShapes(path: opentype.Path, ox: number, oy: number): THREE.Shape[] {
  // opentype paths are y-down; flip to y-up around the baseline. Zero-length
  // segments (common in TrueType outlines) are dropped: they upset the
  // triangulator and leave slivers.
  const sp = new THREE.ShapePath();
  let cx = NaN;
  let cy = NaN;
  let sx = NaN;
  let sy = NaN;
  const eps = 1e-3;
  const same = (x: number, y: number) => Math.abs(x - cx) < eps && Math.abs(y - cy) < eps;
  for (const c of path.commands) {
    switch (c.type) {
      case 'M':
        sp.moveTo(c.x - ox, -(c.y - oy));
        cx = sx = c.x;
        cy = sy = c.y;
        break;
      case 'L':
        if (same(c.x, c.y)) break;
        sp.lineTo(c.x - ox, -(c.y - oy));
        cx = c.x;
        cy = c.y;
        break;
      case 'Q':
        if (same(c.x, c.y) && same(c.x1, c.y1)) break;
        sp.quadraticCurveTo(c.x1 - ox, -(c.y1 - oy), c.x - ox, -(c.y - oy));
        cx = c.x;
        cy = c.y;
        break;
      case 'C':
        if (same(c.x, c.y) && same(c.x1, c.y1) && same(c.x2, c.y2)) break;
        sp.bezierCurveTo(c.x1 - ox, -(c.y1 - oy), c.x2 - ox, -(c.y2 - oy), c.x - ox, -(c.y - oy));
        cx = c.x;
        cy = c.y;
        break;
      case 'Z':
        // close back to the start explicitly if needed
        if (!same(sx, sy)) {
          sp.lineTo(sx - ox, -(sy - oy));
          cx = sx;
          cy = sy;
        }
        break;
      default:
        break;
    }
  }
  if (!sp.subPaths.length) return [];
  // three resolves holes and overlapping contours with the nonzero rule
  const shapes = sp.toShapes();
  return shapes;
}

export interface GlyphRun {
  /** characters with their x offset (local, y-down element coords) */
  chars: { ch: string; x: number }[];
  /** baseline y in element coords (y down) */
  baseline: number;
  fontSize: number;
}

export interface TypeGeometry {
  geometry: THREE.BufferGeometry;
  /** bbox of the outlines in element coords, y down */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  hull: number[];
  /** outline points for buoyancy sampling (y up, centred) */
  area: number;
}

export async function typeGeometry(
  fontUrl: string,
  run: GlyphRun,
  depth: number,
  opts: { bevel?: number; bevelSegments?: number; curveSegments?: number } = {},
): Promise<TypeGeometry | null> {
  const font = await loadFont(fontUrl);
  const shapes: THREE.Shape[] = [];
  for (const { ch, x } of run.chars) {
    if (!ch.trim()) continue;
    const p = font.getPath(ch, x, run.baseline, run.fontSize, { kerning: false });
    shapes.push(...pathToShapes(p, 0, 0));
  }
  if (!shapes.length) return null;
  // bbox in y-up element coords
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const pts: number[] = [];
  for (const s of shapes) {
    for (const v of s.getPoints(6)) {
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
      pts.push(v.x, v.y);
    }
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const fs = run.fontSize;
  const bevel = opts.bevel ?? Math.max(0.3, Math.min(0.9, fs * 0.007));
  const segs = opts.curveSegments ?? (fs > 60 ? 10 : 5);
  const geos = shapes.map((s) => extrude(s, depth, bevel, segs, opts.bevelSegments ?? (fs > 60 ? 3 : 2), false));
  const geometry = geos.length === 1 ? geos[0] : mergeGeometries(geos, false)!;
  geometry.translate(-cx, -cy, 0);
  for (let i = 0; i < pts.length; i += 2) {
    pts[i] -= cx;
    pts[i + 1] -= cy;
  }
  const hull = convexHull(pts);
  return {
    geometry,
    // back to y-down element coords
    minX,
    maxX,
    minY: -maxY,
    maxY: -minY,
    hull,
    area: polygonArea(hull),
  };
}

/** Andrew's monotone chain; returns a flat CCW list, simplified */
export function convexHull(flat: number[], maxPts = 20): number[] {
  const pts: [number, number][] = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  let hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  // drop the least important vertices until small enough
  while (hull.length > maxPts) {
    let best = 0;
    let bestA = Infinity;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[(i + hull.length - 1) % hull.length];
      const b = hull[i];
      const c = hull[(i + 1) % hull.length];
      const area = Math.abs(cross(a, b, c));
      if (area < bestA) {
        bestA = area;
        best = i;
      }
    }
    hull.splice(best, 1);
  }
  if (hull.length < 3) hull = pts.slice(0, 3);
  return hull.flat();
}

export function polygonArea(flat: number[]) {
  let a = 0;
  const n = flat.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += flat[2 * i] * flat[2 * j + 1] - flat[2 * j] * flat[2 * i + 1];
  }
  return Math.abs(a) / 2;
}

export function pointInPolygon(x: number, y: number, flat: number[]) {
  let inside = false;
  const n = flat.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = flat[2 * i];
    const yi = flat[2 * i + 1];
    const xj = flat[2 * j];
    const yj = flat[2 * j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** buoyancy sample points inside a hull */
export function hullSamples(hull: number[], w: number, h: number) {
  const nx = Math.max(2, Math.min(7, Math.round(w / 16)));
  const ny = Math.max(2, Math.min(6, Math.round(h / 16)));
  const out: number[] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x = ((i + 0.5) / nx - 0.5) * w;
      const y = ((j + 0.5) / ny - 0.5) * h;
      if (pointInPolygon(x, y, hull)) out.push(x, y);
    }
  if (out.length < 4) out.push(0, 0, 0, 0);
  return out;
}

/** a machined knob: disc with a chamfer and knurled rim, axis along z */
export function knobGeometry(d: number, depth: number) {
  const r = d / 2;
  const pts: THREE.Vector2[] = [];
  const ch = Math.min(3, r * 0.12);
  // lathe profile (x = radius, y = z) from back centre to front centre
  pts.push(new THREE.Vector2(0.001, -depth / 2));
  pts.push(new THREE.Vector2(r - ch, -depth / 2));
  pts.push(new THREE.Vector2(r, -depth / 2 + ch));
  pts.push(new THREE.Vector2(r, depth / 2 - ch * 1.5));
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - ch * 1.5 + Math.cos(a) * ch * 1.5, depth / 2 - ch * 1.5 + Math.sin(a) * ch * 1.5));
  }
  pts.push(new THREE.Vector2(r * 0.86, depth / 2));
  pts.push(new THREE.Vector2(r * 0.84, depth / 2 - 0.8));
  pts.push(new THREE.Vector2(r * 0.8, depth / 2 - 0.8));
  pts.push(new THREE.Vector2(r * 0.78, depth / 2));
  pts.push(new THREE.Vector2(0.001, depth / 2));
  const g = new THREE.LatheGeometry(pts, 96);
  // lathe spins around y; we want the axis along z
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** "Undertow": a blown-glass torus knot */
export function sculptureGeometry(size: number) {
  const g = new THREE.TorusKnotGeometry(size * 0.27, size * 0.085, 360, 40, 2, 5);
  g.rotateX(0.5);
  g.rotateY(0.35);
  g.computeVertexNormals();
  return g;
}
