/** GLSL shared by the aquarium passes. */
import { ICE_FIELD_GLSL } from './iceField';

export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }
`;

/** fine ripples riding the surface: trains of short waves running both
 *  ways (the longer ones faster, as gravity waves do), in groups that come
 *  and go along the surface. Amplitude ~1 (times uRipple, in px). */
export const RIPPLES = /* glsl */ `
float ripples(float x, float t){
  float a = sin(x * 0.041 - t * 2.9 + 5.5) * 0.8
          + sin(x * 0.067 + t * 3.9 + 4.1) * 0.7
          + sin(x * 0.105 - t * 5.2 + 1.3) * 0.55
          + sin(x * 0.171 + t * 6.6 + 0.2) * 0.35
          + sin(x * 0.262 - t * 8.4 + 2.7) * 0.22;
  float env = 0.6 + 0.4 * sin(x * 0.013 + t * 0.7) * sin(x * 0.0071 - t * 0.43 + 2.0);
  return a * env * 0.42;
}
`;

/** the water level per column, read as a smooth Catmull-Rom curve (a
 *  straight line between columns shows kinks on a crisp waterline) */
export const LEVEL = /* glsl */ `
float levelTex(float i, float n){ return texture2D(uLevel, vec2((i + 0.5) / n, 0.5)).r; }
float levelAt(float x){
  float n = 1.0 / uLevelMap.y;
  float tc = (x * uLevelMap.x + uLevelMap.y) * n - 0.5;
  float i = floor(tc);
  float f = tc - i;
  float a = levelTex(i - 1.0, n);
  float b = levelTex(i, n);
  float c = levelTex(i + 1.0, n);
  float d = levelTex(i + 2.0, n);
  return b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a)));
}
`;

/** animated caustic network: thin bright lines where two warped Voronoi layers meet */
export const CAUSTICS = /* glsl */ `
float voronoiEdge(vec2 p, float t){
  vec2 n = floor(p); vec2 f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(n + g);
    o = 0.5 + 0.42 * sin(t * (0.6 + 0.5*o) + 6.2831 * o);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; } else if (d < d2){ d2 = d; }
  }
  return sqrt(d2) - sqrt(d1);
}
float caustic(vec2 p, float t){
  vec2 w = vec2(fbm(p*0.6 + t*0.07), fbm(p*0.6 - t*0.05 + 5.2)) - 0.5;
  vec2 q = p + w * 0.9;
  float a = voronoiEdge(q, t);
  float b = voronoiEdge(q * 1.37 + 3.1, t * 1.21 + 2.0);
  // bright, slightly soft filaments that come and go in patches
  float c = exp(-a * 7.0) + exp(-b * 8.5) * 0.6;
  float patch_ = 0.45 + 0.75 * smoothstep(0.3, 0.75, fbm(p * 0.35 + t * 0.04));
  return c * c * 0.5 * patch_;
}
`;

export const FULLSCREEN_VERT = /* glsl */ `
void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uFluid;
uniform sampler2D uFluidBlur;
uniform sampler2D uLevel;
uniform vec2 uBuf;
uniform vec4 uView;
uniform float uPR;
uniform float uDensNorm;
uniform vec2 uLevelMap;
uniform float uTime;
uniform vec2 uContent;
uniform float uWaterAmt;
uniform float uReveal;
uniform float uGlass;
uniform float uAgit;
uniform float uTint;
uniform float uFloor;
uniform vec2 uDrain;
uniform float uDrainAmt;
uniform vec3 uBgTop;
uniform float uClarity;
uniform float uRays;
uniform float uSlant;     // the sun's slant through the water: + light from the upper right, - from the upper left
uniform float uFroth;
uniform float uSmooth;
uniform float uRipple;
uniform float uLineOff;
uniform sampler2D uMask;
uniform float uReflect;
uniform float uBandH;
// winter: the water frozen into a sheet of ice (all 0 for the aquarium)
uniform float uIce;        // ice anywhere at all
uniform float uFreeze;     // the freeze front, 0..1 (see iceField.ts)
uniform float uIceTop;     // the frozen top of the sheet, seen above the line
uniform float uBreak;      // the shattered sheet turning back into water
uniform float uFreezing;   // 1 while the front still moves: feathers, frazil
uniform float uIceClock;   // the page's own clock: glints twinkle in still ice
uniform sampler2D uCrack;  // r fracture, g its plane, b broken out (open water)
uniform float uCrackOn;
${NOISE}
${CAUSTICS}
${RIPPLES}

vec2 bufOf(vec2 p){ return uView.xy + p * uPR; }
vec3 scene(vec2 p){
  p = clamp(p, vec2(0.5), uContent - 0.5);
  return texture2D(uScene, bufOf(p) / uBuf).rgb;
}
vec4 fluidRaw(vec2 p){ return texture2D(uFluid, bufOf(p) / uBuf); }
float densB(vec2 p){ return texture2D(uFluidBlur, bufOf(p) / uBuf).r * uDensNorm; }
// the solids' silhouettes: r = covered, g = where it meets the surface band
vec4 maskAt(vec2 p){ return texture2D(uMask, bufOf(clamp(p, vec2(0.5), uContent - 0.5)) / uBuf); }
${LEVEL}
${ICE_FIELD_GLSL}
vec3 crackAt(vec2 p){ return uCrackOn > 0.5 ? texture2D(uCrack, clamp(p / uContent, 0.0, 1.0)).rgb : vec3(0.0); }
// open water inside the ice: holes broken out around a released piece, and,
// once the sheet shatters, the ice dissolving outward from its fractures
float brokenAt(vec2 p, vec3 ck){
  float diss = 0.0;
  if (uBreak > 0.0) diss = smoothstep(0.0, 0.14, uBreak * 1.3 - (1.0 - ck.g) * 0.85 - vnoise(p * 0.035) * 0.3);
  return max(smoothstep(0.25, 0.75, ck.b), diss);
}
// the waterline: the smooth level plus the fine ripples on it
// (the level marks the top of the particle columns; the drawn water reaches
// a little higher, as far as the particles' own radius)
float lineAt(float x){ return levelAt(x) + uLineOff + uRipple * ripples(x, uTime); }
// a calm surface is drawn from the waterline (crisp and smooth); particles
// still draw what is clearly above it (drops, spray, a crest throwing off)
float smoothD(vec2 q, float raw, float w){
  if (w <= 0.0) return raw;
  float above = q.y - lineAt(q.x);
  float dl = clamp(0.5 - above / 12.0, 0.0, 1.0);
  return mix(raw, max(dl, raw * smoothstep(3.0, 14.0, above)), w);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uView.xy) / uPR;
  vec3 base = scene(p);
  vec4 fl = fluidRaw(p);
  float lv0 = levelAt(p.x);
  // where the water moves fast (a splash, a breaking crest) the particles
  // draw the surface; elsewhere the smooth waterline does
  float spd0 = clamp(fl.b / max(fl.r, 1e-3), 0.0, 1.0);
  float sw = uSmooth * (1.0 - smoothstep(0.3, 0.65, spd0)) * step(uFloor + 6.0, lv0);
  float dr = smoothD(p, fl.r * uDensNorm, sw);
  float db = smoothD(p, densB(p), sw);
  float d = max(dr, db);
  float m = smoothstep(0.34, 0.48, d) * uWaterAmt;
  // the sand bed lies under the water too
  float sandMask = (1.0 - smoothstep(uFloor - 1.0, uFloor + 5.0, p.y)) * smoothstep(uFloor + 8.0, uFloor + 40.0, lv0) * uWaterAmt * step(1.0, uFloor);
  m = max(m, sandMask);

  // the glass tank: thin light on the side walls and a faint diagonal sheen
  vec3 glass = vec3(0.0);
  if (uGlass > 0.0){
    float wl = exp(-p.x / 1.4) * 0.6 + exp(-(uContent.x - p.x) / 1.4) * 0.6;
    wl += exp(-abs(p.x - 6.0) / 1.0) * 0.14 + exp(-abs(uContent.x - 6.0 - p.x) / 1.0) * 0.14;
    float sheen = smoothstep(0.0, 0.55, sin((p.x * 0.9 - p.y) * 0.004 + 0.7)) * 0.02;
    glass = vec3(0.75, 0.92, 0.95) * (wl * 0.2 + sheen) * uGlass;
  }
  // ---- the surface seen from just above it, a thin band: what stands in
  // the water is mirrored in it about the line where it meets the surface,
  // and the page behind about the far edge; ripples bend both images.
  if (uReflect > 0.0 && uSmooth > 0.0){
    float lvS = lineAt(p.x);
    float B = uBandH;
    float up_ = p.y - lvS;
    if (up_ > -0.5 && up_ < B + 1.5){
      vec4 own = maskAt(p);
      // how much of this pixel is a piece (soft: the mask is half size)
      float wOwn = smoothstep(0.35, 0.75, own.r);
      float ownW = lvS + B * (own.r > 0.05 ? own.g / max(own.r, 0.05) : 0.5);
      // the surface lies in front of a piece below that piece's waterline
      float front_ = 1.0 - wOwn * smoothstep(ownW - 0.8, ownW + 0.8, p.y);
      if (front_ > 0.01){
        float v = clamp(up_ / B, 0.0, 1.0);
        float sl = (ripples(p.x + 2.0, uTime) - ripples(p.x - 2.0, uTime)) * 0.25 * uRipple;
        vec2 wob = vec2(sl * 7.0 + (vnoise(vec2(p.x * 0.06, uTime * 1.4)) - 0.5) * 3.0, sl * 2.5);
        vec3 refl = vec3(0.0);
        float got = 0.0;
        // nearest first: pieces at the front, then mid-tank, then the back
        for (int k = 0; k < 3; k++){
          float wl = k == 0 ? 0.22 : (k == 1 ? 0.5 : 0.82);
          if (got < 0.5 && v < wl){
            float yw = lvS + B * wl;
            // the farther below the waterline, the more the ripples smear it
            float dd = (wl - v) * B;
            vec2 q = vec2(p.x + wob.x * (1.0 + 0.18 * dd) + sin(p.y * 0.9 + uTime * 6.0) * 0.06 * dd, 2.0 * yw - p.y + wob.y * (1.0 + 0.1 * dd));
            vec4 mq = maskAt(q);
            if (mq.r > 0.5 && abs(mq.g - wl) < 0.12){
              // a mirror image on water: darker and a little blurred
              refl = (scene(q) * 0.5 + scene(q + vec2(1.5, 0.0)) * 0.25 + scene(q - vec2(1.5, 0.0)) * 0.25) * 0.62;
              got = 1.0;
            }
          }
        }
        // the page behind, mirrored about the far edge (foreshortened)
        vec3 wall = scene(vec2(p.x + wob.x * 2.0, lvS + B + (lvS + B - p.y) * 2.6 + wob.y * 3.0));
        refl = mix(wall, refl, got);
        // the surface's own colour: here if nothing covers it, else taken
        // from the band beside the piece, at the same height above the line
        vec3 bandC = base;
        if (wOwn > 0.01){
          vec3 acc = vec3(0.0);
          float ws = 0.0;
          for (int k = 0; k < 4; k++){
            float dx = (k < 2 ? 70.0 : 140.0) * (k == 0 || k == 2 ? 1.0 : -1.0);
            vec2 qn = vec2(p.x + dx, lineAt(p.x + dx) + up_);
            float wn = 1.0 - maskAt(qn).r;
            acc += scene(qn) * wn;
            ws += wn;
          }
          bandC = mix(base, ws > 0.3 ? acc / ws : vec3(0.07, 0.27, 0.27), wOwn);
        }
        // grazing light: the far part of the band mirrors more
        float fres = mix(0.3, 0.7, v) * (got > 0.5 ? 1.0 : 0.8);
        vec3 bc = mix(bandC, refl * vec3(0.86, 0.96, 0.97), fres);
        // a bright meniscus where a piece meets the surface
        bc += wOwn * exp(-abs(ownW - p.y) / 1.3) * vec3(0.55, 0.85, 0.85) * 0.5;
        if (uIceTop > 0.0){
          // frozen: the top of the sheet seen from a little above it: matte,
          // dusted with rime, only a dull mirror toward the back
          vec2 sq = vec2(p.x, lvS - 6.0);
          float it = uIceTop * (1.0 - brokenAt(sq, crackAt(sq)));
          float g1 = fbm(vec2(p.x * 0.018, up_ * 0.22) + 3.0);
          float g2 = vnoise(vec2(p.x * 0.11, up_ * 0.6));
          vec3 top = mix(vec3(0.6, 0.69, 0.77), vec3(0.88, 0.93, 0.97), smoothstep(0.25, 0.75, g1)) * (0.9 + 0.12 * g2);
          top = mix(top, refl * 0.7 + vec3(0.18, 0.22, 0.26), 0.22 * v);
          // glints: a soft point in a lit cell (the whole cell reads as a dash)
          vec2 gq = vec2(p.x, up_ * 2.0) / 3.0;
          vec2 gc = floor(gq);
          float gh = hash12(gc);
          float gdot = smoothstep(0.5, 0.15, length(fract(gq) - 0.5));
          top += step(0.985, gh) * gdot * pow(0.5 + 0.5 * sin(uIceClock * (1.5 + 3.0 * hash12(gc + 7.0)) + gh * 60.0), 8.0) * 1.2;
          // the near edge of the sheet catches the light
          top += exp(-up_ / 2.2) * vec3(0.35, 0.4, 0.45);
          bc = mix(bc, top, it * 0.9);
        }
        // soft edges of the band (in front of a piece it runs to its waterline)
        float ba = smoothstep(-0.5, 1.0, up_) * mix(smoothstep(B + 1.5, B - 2.0, up_), 1.0, wOwn);
        base = mix(base, bc, ba * front_);
      }
    }
  }

  if (m <= 0.002){
    gl_FragColor = vec4(base + glass, 1.0);
    return;
  }

  float lv = mix(lv0, lineAt(p.x), uSmooth);
  float depth = lv - p.y;
  float dz = max(depth, 0.0);
  float t = uTime;
  float H = max(lv - uFloor, 80.0);

  // boundary normal from the smoothed field; only near the water/air edge
  float e = 3.0;
  vec2 g = vec2(
    smoothD(p + vec2(e, 0.0), densB(p + vec2(e, 0.0)), sw) - smoothD(p - vec2(e, 0.0), densB(p - vec2(e, 0.0)), sw),
    smoothD(p + vec2(0.0, e), densB(p + vec2(0.0, e)), sw) - smoothD(p - vec2(0.0, e), densB(p - vec2(0.0, e)), sw)) / (2.0 * e);
  float onSand = step(m - sandMask, 0.0) * step(0.001, sandMask) * step(p.y, uFloor + 1.0);
  float edge = (1.0 - smoothstep(0.55, 0.95, db)) * (1.0 - onSand);   // 1 at the surface, 0 deep inside
  float thin = (1.0 - smoothstep(0.35, 0.8, db)) * (1.0 - onSand);    // spray, droplets, thin sheets
  float speed = clamp(fl.b / max(fl.r, 1e-3), 0.0, 1.0);
  float foamAmt = clamp(fl.g / max(fl.r, 1e-3), 0.0, 1.0);

  // smooth ripples: the moving surface above bends what is seen below it
  vec2 rq = p * vec2(0.010, 0.016) + vec2(t * 0.09, -t * 0.05);
  vec2 rip = vec2(fbm(rq) - 0.5, fbm(rq + 9.7) - 0.5);
  vec2 rq2 = p * 0.03 + vec2(-t * 0.25, t * 0.2);
  rip += (vec2(vnoise(rq2), vnoise(rq2 + 4.0)) - 0.5) * (0.35 + 1.3 * speed + uAgit * 0.6);
  float nearSurf = exp(-dz / 120.0);

  vec2 lens = -g * (60.0 + 220.0 * thin) * edge;
  vec2 off = lens + rip * (3.0 + 7.0 * nearSurf) + vec2(0.0, 2.0);
  vec2 rp = p + off;
  vec3 sc;
  float disp = 0.03 + 0.05 * edge;
  sc.r = scene(rp + off * disp).r;
  sc.g = scene(rp).g;
  sc.b = scene(rp - off * disp).b;

  // the underside of the surface mirrors the water below
  float tir = exp(-dz / 7.0) * smoothstep(0.0, 2.0, depth) * (1.0 - thin);
  if (tir > 0.01){
    vec3 mir = scene(vec2(p.x + rip.x * 16.0, lv + depth * 1.2 + 2.0 + rip.y * 8.0));
    sc = mix(sc, mir * 0.6 + vec3(0.14, 0.32, 0.33), tir * 0.5);
  }

  // the pieces in the water stand in the sunlight: what lies below them,
  // along the slant of the rays, is in their shadow
  float occ = 0.0;
  float selfLit = 1.0;
  if (uReflect > 0.0 && dz > 3.0){
    selfLit = 1.0 - 0.55 * step(0.5, maskAt(p).r);
    for (int k = 1; k <= 5; k++){
      float tt = float(k) / 6.0;
      occ = max(occ, maskAt(p + vec2(uSlant, 1.0) * dz * tt).r * (1.0 - 0.3 * tt));
    }
  }
  // caustics dance on everything under the water, brightest on the sand
  float cz = smoothstep(6.0, 50.0, dz);
  vec2 cp = (p + rip * 26.0) * 0.0095 + vec2(lv * 0.0015, 0.0);
  float ca = caustic(cp, t * 0.8) * cz * exp(-dz / 650.0) * (1.0 - 0.85 * occ * selfLit);
  float flo = smoothstep(uFloor + 80.0, uFloor, p.y);
  vec3 caCol = vec3(0.62, 1.0, 0.92);
  sc += ca * caCol * (0.10 + 1.1 * sc) * (0.6 + 0.7 * flo * (1.0 - uClarity * 0.7)) * uReveal;

  // absorption and sunlit in-scattering through the depth of water; clear
  // water keeps the colours of what is in it
  // the lit seabed keeps its colour (the light comes straight down there)
  float bed = smoothstep(uFloor + 150.0, uFloor + 20.0, p.y) * uClarity;
  float path = mix(mix(dz + 60.0, 70.0, bed), 95.0, onSand);
  vec3 sigma = vec3(0.0032, 0.00105, 0.00092) * (1.0 + uTint) * (1.0 - 0.75 * uClarity);
  vec3 T = exp(-sigma * path);
  float dd = smoothstep(0.0, H * 1.05, dz);
  vec3 shallow = mix(vec3(0.10, 0.40, 0.40), vec3(0.085, 0.36, 0.32), uClarity);
  vec3 deep = mix(vec3(0.016, 0.085, 0.11), vec3(0.018, 0.1, 0.098), uClarity);
  vec3 scat = mix(shallow, deep, dd);
  vec3 wc = sc * T + scat * (1.0 - dot(T, vec3(0.333))) * mix(1.35, 1.6, uClarity);
  // the water darkens toward the sides and the bottom corners
  float ex = abs(p.x / uContent.x - 0.5) * 2.0;
  wc *= 1.0 - uClarity * (0.38 * smoothstep(0.45, 1.0, ex) + 0.22 * smoothstep(0.5, 1.0, ex) * smoothstep(H * 0.6, H, dz)) * (1.0 - onSand * 0.6);

  // god rays: slanted shafts from the surface that sway with it
  float xs = p.x + dz * uSlant;
  float lvs = levelAt(xs);
  float wob = (lvs - lv) * 0.03;
  float r1 = 0.5 + 0.5 * sin(xs * 0.017 + t * 0.32 + wob);
  float r2 = 0.5 + 0.5 * sin(xs * 0.041 - t * 0.47 + 1.7 + wob * 2.0);
  float r3 = vnoise(vec2(xs * 0.011, t * 0.16));
  float rays = pow(r1 * r2, 2.0) * (0.35 + r3) * exp(-dz / 340.0) * smoothstep(0.0, 30.0, dz);
  // the shaft lights what swims through it (keeping its colour) and hazes
  // the open water around it; bright things take less haze, so a fish in
  // the light stays a fish rather than a cyan blob
  float hz = rays * 0.34 * uReveal * uRays * (1.0 - 0.8 * occ);
  float wl = dot(wc, vec3(0.299, 0.587, 0.114));
  wc *= 1.0 + 0.4 * hz;
  // a soft shade under the pieces, darkest where they nearly touch the sand
  if (uReflect > 0.0){
    float cs = 0.0;
    float nearBed = smoothstep(uFloor + 70.0, uFloor + 5.0, p.y);
    if (nearBed > 0.0){
      for (int k = 0; k < 3; k++){
        float hh = 10.0 + 26.0 * float(k);
        cs = max(cs, maskAt(p + vec2(uSlant * hh, hh)).r * (1.0 - 0.28 * float(k)));
      }
    }
    // (a piece does not sit in its own contact shadow)
    float notPiece = 1.0 - smoothstep(0.3, 0.7, maskAt(p).r);
    wc *= 1.0 - (0.16 * occ * selfLit + 0.32 * cs * nearBed * notPiece);
  }
  wc += vec3(0.45, 0.9, 0.82) * hz * 0.85 * (1.0 - 0.65 * smoothstep(0.1, 0.42, wl));

  // the bright, sunlit layer just under the surface
  wc += exp(-dz / mix(30.0, 55.0, uClarity)) * smoothstep(-2.0, 8.0, depth) * vec3(0.12, 0.36, 0.35) * mix(0.6, 0.7, uClarity) * (1.0 - onSand);

  // drain vortex: a darker swirl around the drain
  if (uDrainAmt > 0.0){
    vec2 dv = p - uDrain;
    float r = length(dv);
    float ang = atan(dv.y, dv.x);
    float sw = 0.5 + 0.5 * sin(ang * 3.0 + r * 0.06 - t * 9.0);
    float k = exp(-r / 130.0) * uDrainAmt;
    wc = mix(wc, wc * (0.55 + 0.6 * sw) + vec3(0.12, 0.24, 0.24) * sw * 0.35, k);
  }

  // droplets and thin sheets: lens-like, dark rim, bright highlight
  vec3 nrm = normalize(vec3(-g * 30.0 * edge, 1.0));
  vec3 L = normalize(vec3(-0.45, 0.75, 0.6));
  vec3 Hh = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(nrm, Hh), 0.0), 70.0) * edge;
  float rimEdge = smoothstep(0.34, 0.46, d) - smoothstep(0.46, 0.7, d);
  float fres = pow(1.0 - max(nrm.z, 0.0), 2.5);
  // (a sheet or drop always carries some of the water's own colour and the
  // light it catches: over a dark page it must not read as ink)
  vec3 drop = sc * vec3(0.86, 0.98, 1.0) * (1.0 - rimEdge * 0.5) + fres * vec3(0.35, 0.55, 0.58) + vec3(0.05, 0.15, 0.15) * uSmooth;
  wc = mix(wc, drop, thin * 0.8);
  wc += spec * vec3(1.0) * (0.5 + 0.8 * thin);

  // the meniscus: a bright line where water meets air, strongest on top
  float up = clamp(-g.y / max(length(g), 1e-4), 0.0, 1.0);
  wc += rimEdge * (0.12 + 0.55 * up) * vec3(0.6, 0.92, 0.94) * (1.0 - thin * 0.6);

  // whitewater on breaking crests and impacts
  float fn = fbm(p * 0.085 + vec2(t * 0.55, -t * 0.35));
  float fb = smoothstep(0.42, 0.78, fn + foamAmt * 0.55) * foamAmt;
  // foam lives on and just under the surface; deeper down it is bubbles
  float fmask = clamp(fb * 1.5, 0.0, 1.0) * (0.12 + 0.88 * exp(-dz / 28.0)) * (thin * 0.5 + 0.5);
  wc = mix(wc, vec3(0.9, 0.97, 0.98), fmask * 0.8);

  // froth riding the surface: a lacy white band where water meets air
  if (uFroth > 0.0){
    // a lacy foam line: connected cells of froth riding the surface, thicker
    // where the water moves, with small holes rather than separate beads
    float band = exp(-abs(depth - 2.0) / 5.0) * (1.0 - onSand);
    vec2 fq = p * vec2(0.03, 0.12) + vec2(t * 0.25, 0.0);
    // soft patches of foam, opening into small holes, gathered where the
    // water moves; at rest only a thin, broken line remains
    float patches = smoothstep(0.5, 0.78, fbm(fq) + 0.25 * speed + 0.15 * uAgit);
    float holes = smoothstep(0.25, 0.6, vnoise(p * vec2(0.16, 0.3) + t * 0.4));
    float a = band * patches * (0.55 + 0.45 * holes) * uFroth * (0.35 + 0.8 * min(1.0, uAgit * 2.0 + speed));
    wc = mix(wc, vec3(0.86, 0.95, 0.96), clamp(a, 0.0, 0.7));
    // the silver underside of the surface, seen from just below
    wc += vec3(0.25, 0.42, 0.42) * exp(-max(depth - 1.0, 0.0) / 4.0) * smoothstep(-1.0, 1.0, depth) * uFroth * 0.5;
  }

  // ---- winter: the same water, frozen into a sheet of clear ice
  if (uIce > 0.0){
    float sI = iceS(p, lv0);
    // the front is feathered: crystals grow ahead of it into the water
    float fr = ((fbm(p * vec2(0.045, 0.07) + 11.0) - 0.5) * 30.0 + (vnoise(p * vec2(0.5, 0.12)) - 0.5) * 10.0) * uFreezing;
    float sF = sI + fr;
    vec3 ck = crackAt(p);
    float brk = brokenAt(p, ck);
    float aboveBed = smoothstep(uFloor - 1.0, uFloor + 3.0, p.y);
    float iceA = smoothstep(-1.5, 1.5, sF) * (1.0 - brk) * uIce * aboveBed;
    if (iceA > 0.002){
      float edgeD = min(p.x, uContent.x - p.x);
      // the ice bends what is behind it by its own frozen relief
      vec2 iq = p * 0.011;
      vec2 ioff = (vec2(fbm(iq + 3.1), fbm(iq + 7.7)) - 0.5) * 9.0 + (vec2(vnoise(p * 0.06 + 1.0), vnoise(p * 0.06 + 9.0)) - 0.5) * 2.4;
      // a fracture shifts the image across it, like a cracked block of glass
      vec2 cg = vec2(crackAt(p + vec2(1.5, 0.0)).g - crackAt(p - vec2(1.5, 0.0)).g,
                     crackAt(p + vec2(0.0, 1.5)).g - crackAt(p - vec2(0.0, 1.5)).g) / 3.0;
      ioff += cg * 14.0;
      vec2 ip = p + ioff;
      vec3 isc = vec3(scene(ip + ioff * 0.05).r, scene(ip).g, scene(ip - ioff * 0.05).b);
      // clear ice: far less absorption than the water, a cold blue with depth
      vec3 Ti = exp(-vec3(0.0013, 0.00052, 0.00028) * (dz + 50.0));
      vec3 ic = isc * Ti * vec3(0.94, 0.985, 1.03);
      ic += vec3(0.09, 0.2, 0.27) * (1.0 - Ti.r) * 0.85;
      // the light that still gets in: frozen caustics and shafts, faint
      ic += ca * caCol * 0.35 * (0.1 + sc) * uReveal + vec3(0.5, 0.75, 0.85) * hz * 0.5;
      // milky layers: snow ice on top, cloudy where it froze fast against
      // the glass, streaks where the last currents froze
      float milk = exp(-dz / 16.0) * 0.5 + exp(-dz / 80.0) * 0.1;
      milk += exp(-edgeD / 36.0) * 0.32;
      milk += smoothstep(0.58, 0.92, fbm(vec2(p.x * 0.005, p.y * 0.028) + 4.0)) * 0.14;
      // rime gathers around what is trapped in the ice
      float own = maskAt(p).r;
      float nearP = (maskAt(p + vec2(7.0, 0.0)).r + maskAt(p - vec2(7.0, 0.0)).r + maskAt(p + vec2(0.0, 7.0)).r + maskAt(p - vec2(0.0, 7.0)).r) * 0.25;
      milk += smoothstep(0.02, 0.5, nearP) * (1.0 - smoothstep(0.3, 0.7, own)) * 0.32 * uReflect;
      ic = mix(ic, vec3(0.79, 0.88, 0.94) * (0.9 + 0.1 * vnoise(p * 0.05)), clamp(milk, 0.0, 0.82));
      // the faint boundaries between the crystals of the sheet
      float gb = voronoiEdge(p * 0.0085 + 2.0, 0.0);
      ic += vec3(0.7, 0.82, 0.9) * exp(-gb * 34.0) * 0.07;
      // trapped air: strings of tiny bubbles, and a few flat larger ones
      {
        vec2 cell = vec2(13.0, 8.0);
        vec2 bi = floor(p / cell);
        float on = step(0.8, hash12(vec2(bi.x, 3.7))) * step(0.4, hash12(bi + 11.0));
        float r = mix(0.7, 2.3, hash12(bi + 5.0));
        float d = length(p - (bi + 0.5) * cell - (hash22(bi) - 0.5) * cell * 0.6);
        float tiny = smoothstep(r, r - 0.9, d) * on;
        vec2 cell2 = vec2(70.0, 46.0);
        vec2 bj = floor(p / cell2);
        vec2 rr = vec2(mix(3.0, 7.0, hash12(bj + 2.0)), mix(1.4, 2.8, hash12(bj + 4.0)));
        float el = length((p - (bj + 0.5) * cell2 - (hash22(bj + 9.0) - 0.5) * cell2 * 0.7) / rr);
        float flat_ = (smoothstep(1.0, 0.75, el) - 0.6 * smoothstep(0.75, 0.35, el)) * step(0.7, hash12(bj + 13.0));
        ic = mix(ic, vec3(0.92, 0.96, 1.0), clamp(tiny * 0.7 + flat_ * 0.55, 0.0, 0.8));
      }
      // fractures: a bright seam, and the plane beside it catching the light
      float side = dot(cg, vec2(-0.55, 0.83));
      ic = mix(ic, vec3(0.93, 0.97, 1.0), clamp(ck.r * 0.92, 0.0, 0.92));
      ic += vec3(0.6, 0.75, 0.85) * ck.g * 0.16;
      ic += vec3(0.95, 0.98, 1.0) * clamp(side * 3.0, 0.0, 0.26);
      ic *= 1.0 - clamp(-side * 2.0, 0.0, 0.16);
      // the freezing front: frost feathers, bright where the crystals grow
      ic += vec3(0.75, 0.9, 1.0) * exp(-abs(sF) / 3.5) * 0.5 * uFreezing;
      // a white rim of rime where the top of the sheet meets the air
      ic += vec3(0.85, 0.92, 0.97) * exp(-max(depth, 0.0) / 2.5) * smoothstep(-1.0, 1.0, depth) * 0.55;
      // glints that twinkle: rime crystals near the top and along the cracks
      // (a round point at a spot in its cell, never the whole cell: on a sharp
      // screen a lit cell reads as a square)
      vec2 gcell = floor(p / 4.0);
      float gh = hash12(gcell + 1.3);
      float tw = pow(0.5 + 0.5 * sin(uIceClock * (1.3 + 2.5 * hash12(gcell + 9.0)) + gh * 50.0), 10.0);
      float gdot = smoothstep(1.9, 0.5, length(p - (gcell + 0.5 + (hash22(gcell + 3.1) - 0.5) * 0.4) * 4.0));
      ic += step(0.993 - 0.02 * ck.g - 0.01 * exp(-dz / 40.0), gh) * tw * gdot * 1.1;
      wc = mix(wc, ic, iceA);
    }
    // frazil: loose needles of ice drifting in the water ahead of the front
    vec2 fq = (p + vec2(t * 6.0, t * 9.0)) / 3.0;
    float fz = step(0.986, hash12(floor(fq) + 0.7)) * smoothstep(0.5, 0.2, length(fract(fq) - 0.5)) * exp(-max(-sF, 0.0) / 26.0) * step(sF, 0.0);
    wc += vec3(0.75, 0.88, 0.95) * fz * 0.4 * uFreezing * uIce * (1.0 - brk);
    // where ice was broken out: a rim of slush around the open water
    float rimB = smoothstep(0.08, 0.35, ck.b) * (1.0 - smoothstep(0.45, 0.8, ck.b));
    wc = mix(wc, vec3(0.8, 0.88, 0.92), rimB * 0.45 * uIce * step(0.0, sI));
  }

  vec3 col = mix(base, wc, m);
  gl_FragColor = vec4(col + glass, 1.0);
}
`;

export const BLUR_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec2 uDir;
uniform vec2 uSize;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 s = texture2D(uTex, uv) * 0.2270270270;
  s += texture2D(uTex, uv + uDir * 1.3846153846 / uSize) * 0.3162162162;
  s += texture2D(uTex, uv - uDir * 1.3846153846 / uSize) * 0.3162162162;
  s += texture2D(uTex, uv + uDir * 3.2307692308 / uSize) * 0.0702702703;
  s += texture2D(uTex, uv - uDir * 3.2307692308 / uSize) * 0.0702702703;
  gl_FragColor = s;
}
`;

export const SPLAT_VERT = /* glsl */ `
attribute vec4 aP;     // x, y, foam, speed(0..1)
uniform float uSize;
uniform float uScale;
uniform vec2 uCam;     // content size
varying float vFoam;
varying float vSpeed;
varying float vW;
void main(){
  vFoam = aP.z;
  vSpeed = aP.w;
  vW = 1.0;
  vec2 ndc = aP.xy / uCam * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = uSize * uScale;
}
`;

export const SPLAT_FRAG = /* glsl */ `
uniform float uWeight;
varying float vFoam;
varying float vSpeed;
varying float vW;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float k = 1.0 - r2; k = k * k * k * uWeight;
  gl_FragColor = vec4(k, k * vFoam, k * vSpeed, 1.0);
}
`;

/** the top of the water seen a little from above: a glossy band behind the
 *  waterline that recedes to the back glass, with waves, glints and foam */
export const SURFACE_FRAG = /* glsl */ `
uniform sampler2D uLevel;
uniform vec2 uLevelMap;
uniform vec2 uContent;
uniform float uTime;
uniform float uBand;
uniform float uAgit;
uniform float uFloor;
uniform float uRipple;
uniform float uLineOff;
uniform float uIce;
uniform float uIceClock;
uniform float uBreak;
uniform sampler2D uCrack;
uniform float uCrackOn;
varying vec2 vP;
${NOISE}
${RIPPLES}
${LEVEL}
void main(){
  vec2 p = vP;
  float lv = levelAt(p.x) + uLineOff + uRipple * ripples(p.x, uTime);
  if (lv < uFloor + 6.0) discard;
  // the far edge follows the near one, smoothed (the back of the tank moves less)
  float lvs = (levelAt(p.x - 60.0) + levelAt(p.x + 60.0) + lv * 2.0) * 0.25;
  float top = mix(lv, lvs, 0.6) + uBand * (0.82 + 0.18 * vnoise(vec2(p.x * 0.01, uTime * 0.3)));
  if (p.y < lv - 1.0 || p.y > top + 2.0) discard;
  float v = clamp((p.y - lv) / max(top - lv, 1.0), 0.0, 1.0);      // 0 near, 1 far
  // waves foreshortened with distance
  float z = 1.0 / (0.25 + v);
  vec2 q = vec2(p.x * 0.011, v * 3.2 * z * 0.35 + uTime * 0.22);
  float w1 = fbm(q + vec2(uTime * 0.05, 0.0));
  float w2 = fbm(q * 2.3 + vec2(-uTime * 0.09, uTime * 0.11) + 4.0);
  float slope = (w1 - 0.5) * 0.7 + (w2 - 0.5) * 0.45;
  // looking down into the water near the glass, reflections toward the back
  float fres = mix(0.25, 0.85, v * v);
  vec3 into = vec3(0.07, 0.30, 0.29) * (0.85 + 0.3 * w1);
  vec3 refl = mix(vec3(0.11, 0.19, 0.21), vec3(0.42, 0.58, 0.6), smoothstep(0.1, 0.9, w2));
  vec3 c = mix(into, refl, fres);
  // glints where the little waves face the light
  float glint = smoothstep(0.18, 0.36, slope) * (0.4 + 0.6 * v);
  c += vec3(0.75, 0.95, 0.95) * glint * 0.55;
  c += vec3(1.0) * pow(max(slope - 0.25, 0.0) * 4.0, 3.0) * 0.6;
  // foam: lace near the waterline and a line at the back glass
  float lace = smoothstep(0.55, 0.85, fbm(vec2(p.x * 0.035, v * 7.0 + uTime * 0.4)) + uAgit * 0.25);
  float foamNear = smoothstep(0.28, 0.0, v) * lace;
  float foamFar = smoothstep(0.82, 1.0, v) * smoothstep(0.45, 0.75, vnoise(vec2(p.x * 0.05, uTime * 0.5)));
  c = mix(c, vec3(0.88, 0.96, 0.97), clamp(foamNear * 0.8 + foamFar * 0.55, 0.0, 1.0));
  if (uIce > 0.0){
    // winter: the frozen top of the sheet, matte and rimed, a dull sheen at the back
    float b = uCrackOn > 0.5 ? texture2D(uCrack, clamp(vec2(p.x, lv - 6.0) / uContent, 0.0, 1.0)).b : 0.0;
    float it = uIce * (1.0 - smoothstep(0.25, 0.75, b)) * (1.0 - smoothstep(0.2, 0.9, uBreak));
    float g1 = fbm(vec2(p.x * 0.016, v * 4.0) + 3.0);
    vec3 top = mix(vec3(0.6, 0.69, 0.77), vec3(0.9, 0.94, 0.97), smoothstep(0.25, 0.75, g1));
    top *= 0.88 + 0.14 * vnoise(vec2(p.x * 0.09, v * 12.0));
    top = mix(top, vec3(0.55, 0.62, 0.68), fres * 0.35);
    // glints: a soft point in a lit cell (the whole cell reads as a dash)
    vec2 gq = vec2(p.x / 3.0, v * 30.0);
    vec2 gc = floor(gq);
    float gh = hash12(gc);
    float gdot = smoothstep(0.5, 0.15, length(fract(gq) - 0.5));
    top += step(0.985, gh) * gdot * pow(0.5 + 0.5 * sin(uIceClock * (1.5 + 3.0 * hash12(gc + 7.0)) + gh * 60.0), 8.0) * 1.3;
    c = mix(c, top, it);
  }
  // soft edges
  float a = smoothstep(top + 2.0, top - 3.0, p.y) * smoothstep(lv - 1.0, lv + 1.5, p.y);
  gl_FragColor = vec4(c, a);
}
`;
