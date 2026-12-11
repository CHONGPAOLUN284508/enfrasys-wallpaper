/**
 * One material shader for every physical piece. Presets:
 *   0 glass      clear glass slab, refracts what is behind, printed front
 *   1 porcelain  milky ivory glass for type (letters, words)
 *   2 lacquer    solid ivory with a deep clear coat (the CTA button)
 *   3 metal      brushed aluminium (the knob)
 *   4 plastic    glossy app-icon tile, sides take the icon's colour
 *   5 photo      print on a clear acrylic block
 *   6 crystal    thick optical glass with dispersion (the sculpture)
 *   7 tealglass  tinted glass (toggle)
 *   8 frost      frosted, milky glass (the sunken 404)
 *   9 ice        clear, cold ice with milky air inside (winter's floes)
 *
 * Everything is in content px. Refraction samples the scene rendered so far
 * (uRefr) in screen space, which is what makes the glass "real": you see the
 * fish, plants and other pieces bent through it.
 */

export const SOLID_VERT = /* glsl */ `
uniform float uSolid;      // 0 flat (looks exactly like the DOM) → 1 full 3D
varying vec3 vLocal;
varying vec3 vNormalL;
varying vec3 vWorld;
varying vec3 vNormalW;
void main(){
  vec3 p = position;
  p.z *= max(uSolid, 0.0015);
  vLocal = p;
  vNormalL = normalize(vec3(normal.xy * max(uSolid, 0.0015), normal.z));
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * vNormalL);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const SOLID_FRAG = /* glsl */ `
uniform sampler2D uRefr;
uniform vec2 uBuf;
uniform float uPR;
uniform sampler2D uPrint;
uniform float uHasPrint;
uniform vec4 uPrintRect;   // local x0, y0, w, h of the print
uniform vec3 uColor;
uniform float uAlpha;      // flat-state alpha of the colour (muted text)
uniform int uMat;
uniform float uRough;
uniform vec3 uTint;
uniform float uDepth;
uniform float uSolid;
uniform float uTime;
uniform vec3 uCam;
uniform float uGlint;
uniform float uWet;
uniform float uOpacity;
uniform float uSide;       // 1: the sun is on the right, -1: on the left
uniform float uFrost;      // winter: rime settling on a piece held in the ice
varying vec3 vLocal;
varying vec3 vNormalL;
varying vec3 vWorld;
varying vec3 vNormalW;

float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h12(i), h12(i+vec2(1,0)), u.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), u.x), u.y); }

// a soft studio with a cool underwater fill: big top softbox, two strip
// lights, a warm low key from the dusk outside, dark floor
vec3 env(vec3 d){
  float up = d.y;
  vec3 c = mix(vec3(0.05, 0.06, 0.07), vec3(0.30, 0.34, 0.38), smoothstep(-0.45, 0.9, up));
  // big top softbox
  c += vec3(1.0, 0.98, 0.95) * 3.2 * smoothstep(0.78, 0.92, up) * smoothstep(0.78, 0.35, abs(d.x));
  // a cool strip on the left, a warm dusk strip on the right
  c += vec3(0.88, 0.94, 1.0) * 2.4 * smoothstep(0.11, 0.0, abs(d.x + 0.72)) * smoothstep(-0.35, 0.2, up) * smoothstep(0.92, 0.5, up);
  c += vec3(1.0, 0.68, 0.48) * 1.6 * smoothstep(0.09, 0.0, abs(d.x - 0.78)) * smoothstep(-0.25, 0.3, up) * smoothstep(0.86, 0.5, up);
  // teal bounce from the water below, soft fill from the front
  c += vec3(0.20, 0.46, 0.48) * 0.35 * smoothstep(0.1, -0.85, up);
  c += vec3(0.45, 0.48, 0.5) * 0.35 * smoothstep(0.55, 1.0, d.z);
  // the backdrop behind a piece: a soft lit sweep
  c += vec3(0.30, 0.34, 0.37) * smoothstep(-0.2, -0.95, d.z) * (0.6 + 0.4 * smoothstep(-0.6, 0.6, up));
  return c;
}

vec2 toUV(vec2 frag){ return frag / uBuf; }
vec3 refr(vec2 frag, vec2 offPx, float lod){
  return textureLod(uRefr, toUV(frag + offPx * uPR), lod).rgb;
}

void main(){
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vWorld);
  float NdV = clamp(dot(N, V), 0.0, 1.0);
  vec2 frag = gl_FragCoord.xy;
  vec3 R = reflect(-V, N);

  bool front = vNormalL.z > 0.92;
  // print lookup (front cap + continues across the bevel)
  vec2 puv = (vLocal.xy - uPrintRect.xy) / uPrintRect.zw;
  vec4 print = vec4(0.0);
  if (uHasPrint > 0.5){
    print = texture2D(uPrint, clamp(puv, 0.002, 0.998));
  }

  // lights
  vec3 L1 = normalize(vec3(0.42 * uSide, 0.74, 0.52));
  vec3 L2 = normalize(vec3(-0.7 * uSide, 0.15, 0.7));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);
  float rough = uRough;
  float sp = mix(900.0, 18.0, rough);
  float spec1 = pow(max(dot(N, H1), 0.0), sp) * (sp + 8.0) / 60.0;
  float spec2 = pow(max(dot(N, H2), 0.0), sp * 0.6) * (sp + 8.0) / 120.0;
  float F0 = 0.04;
  float fres = F0 + (1.0 - F0) * pow(1.0 - NdV, 5.0);
  vec3 envR = env(R);

  vec3 col;
  float thickness = uDepth;
  vec3 bg0 = refr(frag, vec2(0.0), 0.0);

  if (uMat == 0 || uMat == 5 || uMat == 6 || uMat == 7 || uMat == 9){
    // ---- glass family
    float ior = uMat == 6 ? 1.62 : uMat == 9 ? 1.31 : 1.5;
    vec3 T = refract(-V, N, 1.0 / ior);
    float path = thickness / max(NdV, 0.18);
    vec2 off = T.xy * thickness * (uMat == 6 ? 1.8 : 1.15) + N.xy * thickness * 0.35 * (1.0 - NdV);
    float lod = rough * 4.0;
    float disp = uMat == 6 ? 0.06 : 0.025;
    vec3 tr;
    tr.r = refr(frag, off * (1.0 - disp), lod).r;
    tr.g = refr(frag, off, lod).g;
    tr.b = refr(frag, off * (1.0 + disp), lod).b;
    if (uMat == 6){
      // thick optical glass: the lit backdrop seen through it, and light
      // caught on its far wall
      tr = mix(tr, env(T) * 0.9, 0.45);
      vec3 Rin = reflect(T, -N);
      tr += env(Rin) * 0.18;
    }
    // Beer-Lambert in the glass: long paths at the edges read greener
    vec3 absorb = exp(-(1.0 - uTint) * path * 0.012);
    tr *= absorb;
    // light bouncing inside the slab brightens the bevels a touch
    float inner = pow(1.0 - NdV, 3.0) * 0.2;
    col = tr * (1.0 - fres) + envR * fres * 0.85 + inner * envR * 0.3;
    col += vec3(1.0) * (spec1 * 1.2 + spec2 * 0.5);
    if (uMat == 6){
      // thick optical glass gathers light inside: caustic hot spots and the
      // studio seen through it
      float hot = pow(max(dot(T, L1), 0.0), 10.0) + pow(max(dot(T, normalize(vec3(0.6, 0.5, -0.6))), 0.0), 14.0) * 0.6;
      col += hot * vec3(1.0, 0.97, 0.92) * 0.9;
      col += envR * fres * 0.8;
      // thin-film colour on the crystal's rims
      float th = 1.0 - NdV;
      vec3 irid = 0.5 + 0.5 * cos(6.2831 * (th * 1.6 + vec3(0.0, 0.33, 0.67)));
      col += irid * th * th * 0.25;
      col += envR * 0.12;
    }
    if (uMat == 7) col = mix(col, col * vec3(0.45, 1.05, 0.98) + vec3(0.02, 0.09, 0.08), 0.6);
    if (uMat == 9){
      // ice: a cold body, milky where air froze into it, white at the
      // rounded, melting edges, with a few tiny bubbles
      float cloud = vn(vLocal.xy * 0.05 + 2.0) * 0.6 + vn(vLocal.xy * 0.16 + vLocal.z * 0.05) * 0.4;
      vec3 milkI = vec3(0.82, 0.9, 0.95) * (0.72 + 0.38 * max(dot(N, L1), 0.0));
      float mk = smoothstep(0.45, 0.85, cloud) * 0.42 + pow(1.0 - NdV, 2.0) * 0.4;
      col = mix(col * vec3(0.9, 0.97, 1.03), milkI, clamp(mk, 0.0, 0.8));
      // (round, at a spot in their cell: a whole lit cell reads as a square on a sharp screen)
      vec2 bq = vLocal.xy * 0.3;
      col += step(0.94, h12(floor(bq))) * smoothstep(0.42, 0.16, length(fract(bq) - 0.5)) * 0.3 * vec3(0.9, 0.95, 1.0);
      col += vec3(1.0) * spec1 * 0.5;
    }
    if (uHasPrint > 0.5){
      // the print sits on the front face; on the photo it is an opaque image
      float pa = print.a * (uMat == 5 ? 1.0 : 0.94);
      vec3 pc = print.rgb;
      if (uMat == 5){
        // a gloss coat over the photo
        pc = pc * (0.92 + 0.08 * NdV) + envR * fres * 0.6;
      }
      float onFace = front ? 1.0 : smoothstep(0.55, 0.92, vNormalL.z);
      col = mix(col, pc + vec3(1.0) * spec1 * 0.5, pa * onFace);
    }
  } else if (uMat == 1){
    // ---- porcelain / milky glass type
    vec3 base = uColor;
    float wrap = max((dot(N, L1) + 0.35) / 1.35, 0.0);
    vec3 diff = base * (0.38 + 0.62 * wrap) + base * vec3(0.10, 0.16, 0.17) * max(-N.y, 0.0);
    // translucency: a little of what is behind glows through thin edges
    vec3 behind = refr(frag, N.xy * 8.0, 2.5);
    float thin = pow(1.0 - NdV, 1.5);
    diff = mix(diff, behind * base * 1.6 + base * 0.12, thin * 0.35);
    // subsurface warmth on the lit side
    diff += vec3(0.06, 0.04, 0.02) * wrap;
    float coat = F0 + (1.0 - F0) * pow(1.0 - NdV, 5.0);
    col = diff * (1.0 - coat * 0.6) + envR * coat * 0.9 + vec3(1.0) * (spec1 * 0.9 + spec2 * 0.35);
    // micro grain
    col *= 0.97 + 0.03 * vn(vLocal.xy * 0.9);
  } else if (uMat == 8){
    // ---- frosted glass, like milky marble: light scatters through the body
    // milky clouds inside the body: broad, slow variations, never pixel grain
    float fr = vn(vLocal.xy * 0.03 + vLocal.z * 0.02) * 0.6 + vn(vLocal.xy * 0.09 + 7.0) * 0.4;
    vec3 Nf = normalize(N + vec3(fr - 0.5, vn(vLocal.yx * 0.05 + 3.0) - 0.5, 0.0) * 0.035);
    float wrap = max((dot(Nf, L1) + 0.45) / 1.45, 0.0);
    vec3 Tt = refract(-V, Nf, 1.0 / 1.45);
    vec3 behind = refr(frag, Tt.xy * thickness * 0.8 + Nf.xy * 12.0, 3.5);
    float thinK = pow(1.0 - NdV, 1.3);
    vec3 base = vec3(0.95, 0.975, 0.98);
    // light enters the milky glass and spreads: shadows stay soft and bright
    vec3 body = base * (0.6 + 0.5 * wrap);
    // what is behind glows through, softly
    body = mix(body, behind * 1.35 + base * 0.25, 0.18 + 0.26 * thinK);
    // a cool core and a warm lit side
    body += vec3(0.03, 0.06, 0.07) * (1.0 - wrap) + vec3(0.06, 0.05, 0.035) * wrap;
    // the cloudy inside: denser milk here, clearer glass there
    body *= 0.95 + 0.08 * fr;
    // a satin frost on the surface: an even, very fine tooth
    body *= 0.99 + 0.015 * vn(vLocal.xy * 0.45 + 3.0);
    // bevels and edges glow where light runs inside the glass
    body += pow(1.0 - NdV, 2.0) * vec3(0.18, 0.24, 0.25);
    float coat = 0.04 + 0.96 * pow(1.0 - NdV, 5.0);
    col = body * (1.0 - coat * 0.45) + envR * coat * 0.75 + vec3(1.0) * (spec1 * 0.7 + spec2 * 0.25) * (0.8 + 0.2 * fr);
  } else if (uMat == 2){
    // ---- ivory lacquer with the button print
    vec3 base = uColor;
    if (uHasPrint > 0.5 && print.a > 0.01) base = mix(base, print.rgb, print.a);
    float wrap = max((dot(N, L1) + 0.25) / 1.25, 0.0);
    vec3 diff = base * (0.42 + 0.58 * wrap);
    float coat = 0.05 + 0.95 * pow(1.0 - NdV, 5.0);
    col = diff * (1.0 - coat * 0.5) + envR * coat + vec3(1.0) * (spec1 * 1.4 + spec2 * 0.5);
  } else if (uMat == 3){
    // ---- brushed aluminium
    float r = length(vLocal.xy);
    float ang = atan(vLocal.y, vLocal.x);
    float brush = vn(vec2(r * 2.2, ang * 3.0)) * 0.5 + vn(vec2(r * 9.0, ang * 0.5)) * 0.5;
    vec3 Nb = normalize(N + vec3(cos(ang), sin(ang), 0.0) * (brush - 0.5) * 0.18 * (front ? 1.0 : 0.0));
    vec3 Rb = reflect(-V, Nb);
    vec3 e = env(Rb);
    // anisotropic streak: blur the env along the brushing direction
    e = mix(e, env(normalize(Rb + vec3(-sin(ang), cos(ang), 0.0) * 0.25)), 0.5);
    vec3 metalCol = vec3(0.86, 0.87, 0.9);
    col = e * metalCol * (0.75 + 0.25 * brush) + vec3(1.0) * (spec1 * 1.6 + spec2 * 0.8) * metalCol;
    if (front){
      // a machined face: the radial grain throws a bow-tie highlight
      float la = atan(L1.y, L1.x);
      float bow = pow(abs(cos(ang - la)), 6.0);
      col = col * 0.55 + metalCol * (0.28 + 0.55 * bow) * (0.85 + 0.3 * brush);
      col *= 0.92 + 0.08 * sin(r * 1.8);
    }
    if (!front){
      // knurled rim
      float k = 0.5 + 0.5 * sin(ang * 90.0);
      col *= 0.55 + 0.45 * k;
    }
    if (front && uHasPrint > 0.5) col = mix(col, print.rgb * (0.8 + 0.4 * e), print.a * 0.5);
  } else {
    // ---- glossy plastic icon tile
    vec3 base = print.rgb;
    if (!front){
      // the sides take the colour of the icon's nearest edge
      vec2 e = clamp(puv, 0.04, 0.96);
      base = texture2D(uPrint, e).rgb * 0.82;
    }
    float wrap = max((dot(N, L1) + 0.3) / 1.3, 0.0);
    col = base * (0.55 + 0.45 * wrap);
    float coat = 0.04 + 0.96 * pow(1.0 - NdV, 5.0);
    col = col * (1.0 - coat * 0.5) + envR * coat * 0.8 + vec3(1.0) * (spec1 * 1.1 + spec2 * 0.4);
  }

  // wet film: a just-surfaced piece is glossier for a few seconds
  if (uWet > 0.01){
    col += envR * fres * 0.6 * uWet + vec3(1.0) * spec1 * 0.6 * uWet;
  }

  // winter: rime on a piece frozen into the ice, thickest on its edges and
  // its top, with a fine sparkle
  if (uFrost > 0.001){
    float rn = vn(vLocal.xy * 0.16 + 5.0) * 0.55 + vn(vLocal.xy * 0.55 + 1.0) * 0.3 + vn(vLocal.xy * 2.1) * 0.15;
    float rime = smoothstep(0.42, 0.8, rn + 0.22 * max(N.y, 0.0) + 0.3 * (1.0 - NdV)) * uFrost;
    vec3 frostC = vec3(0.87, 0.92, 0.96) * (0.82 + 0.25 * max(dot(N, L1), 0.0)) + vec3(1.0) * spec1 * 0.25;
    col = mix(col, frostC, rime * 0.72);
    vec2 sq = vLocal.xy * 0.8;
    col += step(0.985, h12(floor(sq))) * smoothstep(0.5, 0.2, length(fract(sq) - 0.5)) * rime * 0.6 * pow(max(dot(N, H1), 0.0), 6.0);
  }

  // restore glint: one light sweep across the piece
  if (uGlint > 0.0 && uGlint < 1.0){
    float g = (vLocal.x / max(uPrintRect.z, 1.0)) + (vLocal.y / max(uPrintRect.w, 1.0)) * 0.4 + 0.5 - (uGlint * 2.2 - 0.6);
    col += exp(-g * g * 40.0) * 0.45;
  }

  // flat: exactly what the DOM showed
  vec3 flat_;
  if (uMat == 1){
    flat_ = mix(bg0, uColor, uAlpha);
  } else if (uMat == 3 || uMat == 6 || uMat == 8){
    flat_ = col;
  } else if (uHasPrint > 0.5){
    flat_ = mix(bg0, print.rgb, print.a);
  } else {
    flat_ = mix(bg0, uColor, uAlpha);
  }
  float s = clamp(uSolid, 0.0, 1.0);
  vec3 outc = mix(flat_, col, s);
  // plates are invisible outside their print while flat
  float a = 1.0;
  if (uHasPrint > 0.5 && uMat != 4 && uMat != 3) a = mix(print.a > 0.003 ? 1.0 : 0.0, 1.0, s);
  if (uMat == 4) a = mix(print.a, 1.0, s * step(0.02, print.a));
  gl_FragColor = vec4(outc, a * uOpacity);
}
`;
