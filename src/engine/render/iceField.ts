/**
 * Where the ice is: one freeze front, shared by the physics (which particles
 * and pieces are held) and the composite shader (what is drawn as ice), so
 * the two always agree.
 *
 * Ice forms the way it does in a cold tank: a skin on the surface first, then
 * a sheet that thickens downward, and faster along the cold glass walls. At
 * a front of 1 the whole tank is solid.
 *
 * All in content px, y up. `iceS` is signed: > 0 inside the ice, < 0 in the
 * water, roughly in px from the front.
 */

/** a slow, smooth 0..1 variation along the front, so it is never a ruled line */
export function iceNoise(x: number) {
  return 0.5 + 0.25 * Math.sin(x * 0.0131 + 1.7) + 0.15 * Math.sin(x * 0.0337 + 0.4) + 0.1 * Math.sin(x * 0.0719 + 2.2);
}

/** the front's reach as a function of its progress: quick at first, then steady */
export const frontEase = (f: number) => Math.pow(Math.max(0, Math.min(1, f)), 0.85);

export function iceS(x: number, y: number, level: number, floor: number, W: number, f: number) {
  if (f <= 0) return -1e4;
  const e = frontEase(f);
  const hw = Math.max(30, level - floor);
  const depth = level - y;
  const reach = e * 1.42 * (hw + 30) * (0.8 + 0.2 * iceNoise(x));
  const sTop = reach - depth;
  const edge = Math.min(x, W - x);
  const sWall = e * 0.3 * W * (0.7 + 0.3 * iceNoise(y * 1.7 + 300)) - edge;
  return Math.max(sTop, sWall);
}

/** the same front in GLSL (needs uFreeze, uFloor, uContent) */
export const ICE_FIELD_GLSL = /* glsl */ `
float iceNoise(float x){ return 0.5 + 0.25 * sin(x * 0.0131 + 1.7) + 0.15 * sin(x * 0.0337 + 0.4) + 0.1 * sin(x * 0.0719 + 2.2); }
float iceS(vec2 p, float lv){
  if (uFreeze <= 0.0) return -1e4;
  float e = pow(clamp(uFreeze, 0.0, 1.0), 0.85);
  float hw = max(30.0, lv - uFloor);
  float depth = lv - p.y;
  float reach = e * 1.42 * (hw + 30.0) * (0.8 + 0.2 * iceNoise(p.x));
  float sTop = reach - depth;
  float edge = min(p.x, uContent.x - p.x);
  float sWall = e * 0.3 * uContent.x * (0.7 + 0.3 * iceNoise(p.y * 1.7 + 300.0)) - edge;
  return max(sTop, sWall);
}
`;
