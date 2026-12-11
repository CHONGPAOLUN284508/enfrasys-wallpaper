import * as THREE from 'three';
import type { FlipFluid, FluidObstacle } from '../fluid/FlipFluid';
import type { Body } from '../physics/Bodies';
import { BLUR_FRAG, COMPOSITE_FRAG, FULLSCREEN_VERT, SURFACE_FRAG } from './shaders';
import { SOLID_FRAG, SOLID_VERT } from './solidShader';

/**
 * The aquarium renderer.
 *
 *   environment  → sceneRT   back wall, seabed, plants, fish (orthographic)
 *   copy         → refrRT    (mipmapped: frosted glass samples blurrier levels)
 *   back solids  → sceneRT   3D glass cards, photos (perspective, refract refrRT)
 *   copy         → refrRT
 *   front solids → sceneRT   3D type, icons, button, knob, crystal
 *   front plants → sceneRT
 *   splat        → fluidRT   particle density / foam / speed (half res)
 *   composite    → canvas    water: refraction, absorption, caustics, rays,
 *                            meniscus, droplets, foam, glass walls
 *   overlay      → canvas    bubbles, motes
 *
 * Coordinates are content px with y up. The perspective camera is placed so
 * the z = 0 plane maps 1:1 onto content px. The canvas is allocated once at
 * the largest size the window can reach, and the content is a viewport in
 * its top-left corner, so resizing the window never reallocates.
 */

export interface SprayParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
}

export const MAT_ID: Record<string, number> = {
  glass: 0,
  clear: 0,
  porcelain: 1,
  ivory: 2,
  metal: 3,
  icon: 4,
  photo: 5,
  crystal: 6,
  tealglass: 7,
  frost: 8,
  ice: 9,
};

export interface SolidOpts {
  geometry: THREE.BufferGeometry;
  mat: string;
  depth: number;
  layer: 'far' | 'back' | 'mid' | 'front';
  color?: THREE.Color;
  alpha?: number;
  print?: THREE.Texture | null;
  printRect?: [number, number, number, number];
  rough?: number;
  tint?: THREE.Color;
  /** objects keep their full 3D shape even when "flat" */
  alwaysSolid?: boolean;
}

export interface SolidVisual {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  depth: number;
  layer: 'far' | 'back' | 'mid' | 'front';
  zc: number;
  alwaysSolid: boolean;
  /** its silhouette in the mask */
  twin: THREE.Mesh;
}

export class AquaRenderer {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  maxW: number;
  maxH: number;
  pr: number;
  bufW: number;
  bufH: number;

  sceneRT: THREE.WebGLRenderTarget;
  refrRT: THREE.WebGLRenderTarget;
  fluidRT: THREE.WebGLRenderTarget;
  blurRT: THREE.WebGLRenderTarget;
  blur2RT: THREE.WebGLRenderTarget;
  private blurScene = new THREE.Scene();
  private blurMat: THREE.ShaderMaterial;

  /** orthographic environment, content px, y up */
  env = new THREE.Scene();
  front = new THREE.Scene();
  camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1000, 1000);
  bgMesh: THREE.Mesh;
  bgMat: THREE.ShaderMaterial;
  groups = {
    back: new THREE.Group(),
    seabed: new THREE.Group(),
    plantsBack: new THREE.Group(),
    fish: new THREE.Group(),
    shadows: new THREE.Group(),
    plantsFront: new THREE.Group(),
  };

  /** solids: perspective, two depth layers */
  persp = new THREE.PerspectiveCamera(16, 1, 10, 10000);
  camDist = 1;
  solidsBack = new THREE.Scene();
  solidsFront = new THREE.Scene();
  solids = new Map<Body, SolidVisual>();
  private blitScene = new THREE.Scene();
  private blitMat: THREE.ShaderMaterial;

  // fluid splat
  splatScene = new THREE.Scene();
  splatAttr: THREE.BufferAttribute;
  splatPoints: THREE.Points;
  splatMat: THREE.RawShaderMaterial;
  sprayAttr: THREE.BufferAttribute;
  sprayPoints: THREE.Points;
  sprayMat: THREE.RawShaderMaterial;
  maxSpray = 4000;

  // composite
  quadScene = new THREE.Scene();
  quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  composite: THREE.ShaderMaterial;
  levelTex: THREE.DataTexture;
  /** draw the calm surface from a smoothed waterline (see the composite) */
  smoothSurface = false;
  /** the solids reflect in the surface and shade the light under it */
  reflections = false;
  maskRT: THREE.WebGLRenderTarget;
  maskScene = new THREE.Scene();
  /** how far above the level (in cells) the drawn waterline sits */
  lineOff = 0.6;
  private levelS: Float32Array | null = null;

  overlay = new THREE.Scene();
  /** the far water surface band (off unless a scene turns it on) */
  surface: THREE.Mesh;
  surfaceMat: THREE.ShaderMaterial;

  densNorm = 1;
  W = 1;
  H = 1;
  time = 0;

  constructor(canvas: HTMLCanvasElement, maxW: number, maxH: number, maxParticles: number, levelLen: number, pr: number, msaa = 4) {
    this.canvas = canvas;
    this.maxW = Math.ceil(maxW);
    this.maxH = Math.ceil(maxH);
    this.pr = pr;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.maxW, this.maxH, false);
    canvas.style.width = `${this.maxW}px`;
    canvas.style.height = `${this.maxH}px`;
    this.renderer.autoClear = false;
    this.renderer.sortObjects = true;
    this.bufW = Math.floor(this.maxW * pr);
    this.bufH = Math.floor(this.maxH * pr);

    this.sceneRT = new THREE.WebGLRenderTarget(this.bufW, this.bufH, {
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      samples: msaa,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.refrRT = new THREE.WebGLRenderTarget(this.bufW, this.bufH, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.fluidRT = new THREE.WebGLRenderTarget(Math.floor(this.bufW / 2), Math.floor(this.bufH / 2), {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    // where the solids are (R) and where they meet the surface (G, as a
    // fraction of the surface band: front pieces nearer, back pieces farther)
    this.maskRT = new THREE.WebGLRenderTarget(Math.floor(this.bufW / 2), Math.floor(this.bufH / 2), {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.blurRT = this.fluidRT.clone();
    this.blur2RT = this.fluidRT.clone();
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uSize: { value: new THREE.Vector2(this.fluidRT.width, this.fluidRT.height) } },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const blq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blurMat);
    blq.frustumCulled = false;
    this.blurScene.add(blq);

    // ---- environment
    this.env.add(this.groups.back, this.groups.seabed, this.groups.shadows, this.groups.plantsBack, this.groups.fish);
    this.front.add(this.groups.plantsFront);
    this.bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: null as THREE.Texture | null },
        uHasTex: { value: 0 },
        uColor: { value: new THREE.Color(0x0f1113) },
        uSize: { value: new THREE.Vector2(1, 1) },
        uTexSize: { value: new THREE.Vector2(1, 1) },
        uDark: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        uniform vec2 uSize;
        void main(){ vP = position.xy * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uHasTex; uniform vec3 uColor; uniform vec2 uSize; uniform vec2 uTexSize; uniform float uDark;
        varying vec2 vP;
        void main(){
          vec3 c = uColor;
          if (uHasTex > 0.5){
            vec2 uv = vec2(vP.x / uTexSize.x, 1.0 - (uSize.y - vP.y) / uTexSize.y);
            c = texture2D(uTex, clamp(uv, 0.0, 1.0)).rgb;
          }
          // the back wall of the tank darkens toward the bottom once flooded
          c *= 1.0 - uDark * 0.35 * smoothstep(uSize.y, 0.0, vP.y);
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    const bgGeo = new THREE.PlaneGeometry(1, 1);
    bgGeo.translate(0.5, 0.5, 0);
    this.bgMesh = new THREE.Mesh(bgGeo, this.bgMat);
    this.bgMesh.frustumCulled = false;
    this.bgMesh.renderOrder = -100;
    this.groups.back.add(this.bgMesh);

    // ---- blit (scene → refraction copy)
    this.blitMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.sceneRT.texture }, uBuf: { value: new THREE.Vector2(this.bufW, this.bufH) } },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `uniform sampler2D uTex; uniform vec2 uBuf;
        void main(){ gl_FragColor = vec4(texture2D(uTex, gl_FragCoord.xy / uBuf).rgb, 1.0); }`,
      depthTest: false,
      depthWrite: false,
    });
    const bq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blitMat);
    bq.frustumCulled = false;
    this.blitScene.add(bq);

    // ---- splat
    const mkSplat = (count: number) => {
      const attr = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
      attr.setUsage(THREE.DynamicDrawUsage);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', attr);
      const mat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: {
          uSize: { value: 18 },
          uScale: { value: 1 },
          uCam: { value: new THREE.Vector2(1, 1) },
          uWeight: { value: 1 },
        },
        vertexShader: /* glsl */ `
          precision highp float;
          in vec4 position;
          uniform float uSize; uniform float uScale; uniform vec2 uCam;
          out float vFoam; out float vSpeed;
          void main(){
            vFoam = position.z; vSpeed = position.w;
            gl_Position = vec4(position.xy / uCam * 2.0 - 1.0, 0.0, 1.0);
            gl_PointSize = uSize * uScale;
          }`,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform float uWeight;
          in float vFoam; in float vSpeed;
          out vec4 fragColor;
          void main(){
            vec2 q = gl_PointCoord * 2.0 - 1.0;
            float r2 = dot(q, q);
            if (r2 > 1.0) discard;
            float k = 1.0 - r2; k = k * k * k * uWeight;
            fragColor = vec4(k, k * vFoam, k * vSpeed, 1.0);
          }`,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.splatScene.add(pts);
      return { attr, pts, mat };
    };
    const a = mkSplat(maxParticles);
    this.splatAttr = a.attr;
    this.splatPoints = a.pts;
    this.splatMat = a.mat;
    const b = mkSplat(this.maxSpray);
    this.sprayAttr = b.attr;
    this.sprayPoints = b.pts;
    this.sprayMat = b.mat;

    this.levelTex = new THREE.DataTexture(new Float32Array(levelLen * 4), levelLen, 1, THREE.RGBAFormat, THREE.FloatType);
    this.levelTex.magFilter = THREE.LinearFilter;
    this.levelTex.minFilter = THREE.LinearFilter;
    this.levelTex.needsUpdate = true;

    this.composite = new THREE.ShaderMaterial({
      uniforms: {
        uScene: { value: this.sceneRT.texture },
        uFluid: { value: this.fluidRT.texture },
        uFluidBlur: { value: null as THREE.Texture | null },
        uMask: { value: this.maskRT.texture },
        uReflect: { value: 0 },
        uBandH: { value: 40 },
        uLevel: { value: this.levelTex },
        uBuf: { value: new THREE.Vector2(this.bufW, this.bufH) },
        uView: { value: new THREE.Vector4() },
        uPR: { value: pr },
        uDensNorm: { value: 1 },
        uLevelMap: { value: new THREE.Vector2(1, 0) },
        uTime: { value: 0 },
        uContent: { value: new THREE.Vector2(1, 1) },
        uWaterAmt: { value: 1 },
        uReveal: { value: 0 },
        uGlass: { value: 0 },
        uAgit: { value: 0 },
        uTint: { value: 0 },
        uFloor: { value: 0 },
        uDrain: { value: new THREE.Vector2(0, 0) },
        uDrainAmt: { value: 0 },
        uBgTop: { value: new THREE.Color(0x111315) },
        uClarity: { value: 0 },
        uRays: { value: 1 },
        uSlant: { value: 0.34 },
        uFroth: { value: 0 },
        uSmooth: { value: 0 },
        uRipple: { value: 0 },
        uLineOff: { value: 0 },
        uIce: { value: 0 },
        uFreeze: { value: 0 },
        uIceTop: { value: 0 },
        uBreak: { value: 0 },
        uFreezing: { value: 0 },
        uIceClock: { value: 0 },
        uCrack: { value: null as THREE.Texture | null },
        uCrackOn: { value: 0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composite);
    quad.frustumCulled = false;
    this.quadScene.add(quad);

    this.surfaceMat = new THREE.ShaderMaterial({
      uniforms: {
        uLevel: { value: this.levelTex },
        uLevelMap: { value: new THREE.Vector2(1, 0) },
        uContent: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uBand: { value: 44 },
        uRipple: { value: 0 },
        uLineOff: { value: 0 },
        uAgit: { value: 0 },
        uFloor: { value: 0 },
        uIce: { value: 0 },
        uIceClock: { value: 0 },
        uBreak: { value: 0 },
        uCrack: { value: null as THREE.Texture | null },
        uCrackOn: { value: 0 },
      },
      vertexShader: `varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: SURFACE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sg = new THREE.PlaneGeometry(1, 1);
    sg.translate(0.5, 0.5, 0);
    this.surface = new THREE.Mesh(sg, this.surfaceMat);
    this.surface.frustumCulled = false;
    this.surface.renderOrder = 7;
    this.surface.visible = false;
    this.groups.fish.add(this.surface);
  }

  /** which side the sun is on (1 right, -1 left): the shadows, light shafts and glints follow it */
  sunSide = 1;

  setBackground(tex: THREE.Texture | null, texW: number, texH: number, color?: string) {
    const u = this.bgMat.uniforms;
    if (color) (u.uColor.value as THREE.Color).set(color);
    u.uTex.value = tex;
    u.uHasTex.value = tex ? 1 : 0;
    (u.uTexSize.value as THREE.Vector2).set(texW, texH);
  }

  // ---------------------------------------------------------------- solids

  addSolid(b: Body, o: SolidOpts): SolidVisual {
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uRefr: { value: this.refrRT.texture },
        uBuf: { value: new THREE.Vector2(this.bufW, this.bufH) },
        uPR: { value: this.pr },
        uPrint: { value: o.print ?? null },
        uHasPrint: { value: o.print ? 1 : 0 },
        uPrintRect: { value: new THREE.Vector4(...(o.printRect ?? [-b.spec.w / 2, -b.spec.h / 2, b.spec.w, b.spec.h])) },
        uColor: { value: o.color ?? new THREE.Color(0xefe9de) },
        uAlpha: { value: o.alpha ?? 1 },
        uMat: { value: MAT_ID[o.mat] ?? 0 },
        uRough: { value: o.rough ?? (o.mat === 'porcelain' ? 0.35 : o.mat === 'metal' ? 0.25 : 0.04) },
        uTint: { value: o.tint ?? new THREE.Color(0.93, 0.985, 0.97) },
        uDepth: { value: o.depth },
        uSolid: { value: o.alwaysSolid ? 1 : 0 },
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uGlint: { value: 0 },
        uWet: { value: 0 },
        uOpacity: { value: 1 },
        uFrost: { value: 0 },
        uSide: { value: 1 },
      },
      vertexShader: SOLID_VERT,
      fragmentShader: SOLID_FRAG
        .replace(/gl_FragColor/g, 'fragOut')
        .replace(/texture2D\(/g, 'texture(')
        .replace(/varying /g, 'in ')
        .replace('uniform sampler2D uRefr;', 'out vec4 fragOut;\nuniform sampler2D uRefr;'),
      side: THREE.FrontSide,
      transparent: true,
      depthTest: true,
      depthWrite: true,
    });
    // vertex shader goes through three's prefix (attribute/varying)
    const mesh = new THREE.Mesh(o.geometry, mat);
    mesh.frustumCulled = false;
    mesh.rotation.order = 'ZYX';
    const zc = o.layer === 'far' ? -70 : o.layer === 'back' ? -34 : o.layer === 'mid' ? 4 : 30;
    const wl = o.layer === 'front' ? 0.22 : o.layer === 'mid' ? 0.5 : 0.82;
    const twin = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, wl, 0), depthTest: false, depthWrite: false }));
    twin.matrixAutoUpdate = false;
    twin.frustumCulled = false;
    twin.renderOrder = o.layer === 'front' ? 3 : o.layer === 'mid' ? 2 : 1;
    this.maskScene.add(twin);
    const v: SolidVisual = { mesh, mat, depth: o.depth, layer: o.layer, zc, alwaysSolid: !!o.alwaysSolid, twin };
    (o.layer === 'back' || o.layer === 'far' ? this.solidsBack : this.solidsFront).add(mesh);
    this.solids.set(b, v);
    return v;
  }

  removeSolid(b: Body) {
    const v = this.solids.get(b);
    if (!v) return;
    v.mesh.parent?.remove(v.mesh);
    v.mat.dispose();
    this.maskScene.remove(v.twin);
    (v.twin.material as THREE.Material).dispose();
    // geometry is shared with the prepared piece and reused next flood
    this.solids.delete(b);
  }

  private syncSolids(bodies: Body[]) {
    const D = this.camDist;
    const cx = this.W / 2;
    const cy = this.H / 2;
    const cam = this.persp.position;
    for (const b of bodies) {
      const v = this.solids.get(b);
      if (!v) continue;
      const vis = b.userData as { scale?: number; solid?: number; tiltX?: number; tiltY?: number; glint?: number; wet?: number; opacity?: number; spin?: number; frost?: number };
      const solid = v.alwaysSolid ? 1 : vis.solid ?? 0;
      const zf = v.zc + (v.depth / 2) * solid;
      const k = (D - zf) / D; // keeps the front face at its DOM size and place
      const ks = k * (vis.scale ?? 1);
      const jx = b.jitter ? (Math.random() - 0.5) * b.jitter : 0;
      const jy = b.jitter ? (Math.random() - 0.5) * b.jitter : 0;
      const m = v.mesh;
      m.position.set(cx + (b.x + jx - cx) * k, cy + (b.y + jy - cy) * k, v.zc);
      m.scale.set(ks, ks, 1);
      m.rotation.set(vis.tiltX ?? 0, vis.tiltY ?? 0, b.angle + (b.jitter ? (Math.random() - 0.5) * b.jitter * 0.003 : 0), 'ZYX');
      if (vis.spin) m.rotateOnAxis(new THREE.Vector3(0, 1, 0), vis.spin);
      m.renderOrder = b.z;
      const u = v.mat.uniforms;
      u.uSolid.value = solid;
      u.uGlint.value = vis.glint ?? 0;
      u.uWet.value = vis.wet ?? 0;
      u.uOpacity.value = vis.opacity ?? 1;
      u.uFrost.value = vis.frost ?? 0;
      u.uSide.value = this.sunSide;
      u.uTime.value = this.time;
      (u.uCam.value as THREE.Vector3).copy(cam);
    }
  }

  /** render one solid on its own into a transparent image (DOM previews) */
  renderPreview(geometry: THREE.BufferGeometry, mat: string, w: number, h: number, bg: string, rotation: THREE.Euler, scale = 2): string {
    const pw = Math.ceil(w * scale);
    const ph = Math.ceil(h * scale);
    const rt = new THREE.WebGLRenderTarget(pw, ph, { samples: 4, depthBuffer: true });
    const bgRT = new THREE.WebGLRenderTarget(pw, ph, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const r = this.renderer;
    const prevPR = r.getPixelRatio();
    // background the glass refracts: the card it sits on
    r.setRenderTarget(bgRT);
    r.setClearColor(new THREE.Color(bg), 1);
    r.clear();
    const fov = 16;
    const D = h / 2 / Math.tan(((fov / 2) * Math.PI) / 180);
    const cam = new THREE.PerspectiveCamera(fov, w / h, 1, D * 4);
    cam.position.set(0, 0, D);
    cam.lookAt(0, 0, 0);
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uRefr: { value: bgRT.texture },
        uBuf: { value: new THREE.Vector2(pw, ph) },
        uPR: { value: scale },
        uPrint: { value: null },
        uHasPrint: { value: 0 },
        uPrintRect: { value: new THREE.Vector4(-w / 2, -h / 2, w, h) },
        uColor: { value: new THREE.Color(0xefe9de) },
        uAlpha: { value: 1 },
        uMat: { value: MAT_ID[mat] },
        uRough: { value: mat === 'metal' ? 0.25 : 0.03 },
        uTint: { value: new THREE.Color(0.93, 0.985, 0.97) },
        uDepth: { value: Math.min(w, h) * 0.3 },
        uSolid: { value: 1 },
        uTime: { value: 0 },
        uCam: { value: cam.position.clone() },
        uGlint: { value: 0 },
        uWet: { value: 0 },
        uOpacity: { value: 1 },
        uFrost: { value: 0 },
        uSide: { value: 1 },
      },
      vertexShader: SOLID_VERT,
      fragmentShader: SOLID_FRAG.replace(/gl_FragColor/g, 'fragOut')
        .replace(/texture2D\(/g, 'texture(')
        .replace(/varying /g, 'in ')
        .replace('uniform sampler2D uRefr;', 'out vec4 fragOut;\nuniform sampler2D uRefr;'),
      transparent: true,
    });
    const mesh = new THREE.Mesh(geometry, m);
    mesh.rotation.copy(rotation);
    const sc = new THREE.Scene();
    sc.add(mesh);
    r.setPixelRatio(1);
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(sc, cam);
    const px = new Uint8Array(pw * ph * 4);
    r.readRenderTargetPixels(rt, 0, 0, pw, ph, px);
    r.setPixelRatio(prevPR);
    r.setRenderTarget(null);
    const c = document.createElement('canvas');
    c.width = pw;
    c.height = ph;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(pw, ph);
    for (let y = 0; y < ph; y++) img.data.set(px.subarray((ph - 1 - y) * pw * 4, (ph - y) * pw * 4), y * pw * 4);
    ctx.putImageData(img, 0, 0);
    rt.dispose();
    bgRT.dispose();
    m.dispose();
    return c.toDataURL('image/png');
  }

  // ---------------------------------------------------------------- frame

  render(opts: {
    fluid: FlipFluid;
    bodies: Body[];
    spray: SprayParticle[];
    W: number;
    H: number;
    time: number;
    water: boolean;
    waterAmt: number;
    reveal: number;
    glass: number;
    agit: number;
    floorY: number;
    drain: { x: number; amt: number };
    dark: number;
    /** water-displacing cores to draw as water where they are under the
     *  surface (a moving glyph's core is empty of particles, but what is
     *  seen through its holes is water) */
    cores?: FluidObstacle[];
  }) {
    const { fluid, W, H } = opts;
    this.W = W;
    this.H = H;
    const frameDt = opts.time - this.time;
    this.time = opts.time;
    const pr = this.pr;
    const r = this.renderer;
    const vw = Math.round(W * pr);
    const vh = Math.round(H * pr);
    const vy = this.bufH - vh;

    this.camera.left = 0;
    this.camera.right = W;
    this.camera.bottom = 0;
    this.camera.top = H;
    this.camera.updateProjectionMatrix();
    const fov = this.persp.fov;
    this.camDist = H / 2 / Math.tan(((fov / 2) * Math.PI) / 180);
    this.persp.aspect = W / H;
    this.persp.near = this.camDist - 900;
    this.persp.far = this.camDist + 900;
    this.persp.position.set(W / 2, H / 2, this.camDist);
    this.persp.lookAt(W / 2, H / 2, 0);
    this.persp.updateProjectionMatrix();
    this.bgMesh.scale.set(W, H, 1);
    this.bgMat.uniforms.uSize.value.set(W, H);
    this.bgMat.uniforms.uDark.value = opts.dark;
    this.syncSolids(opts.bodies);

    const setVP = (rt: THREE.WebGLRenderTarget, scale = 1) => {
      const x = 0;
      const y = Math.floor(vy * scale);
      const w = Math.ceil(vw * scale);
      const h = Math.ceil(vh * scale);
      rt.viewport.set(x, y, w, h);
      rt.scissor.set(x, y, w, h);
      rt.scissorTest = true;
    };
    setVP(this.sceneRT);
    setVP(this.refrRT);

    // ---- level texture (the environment's surface band reads it too)
    {
      const L = this.levelTex.image.data as Float32Array;
      const n = fluid.fNumX;
      const src = fluid.level;
      if (this.smoothSurface) {
        // a drawn waterline without the particles' grain: smoothed over a
        // few columns and a couple of frames (the physics keeps the raw one)
        if (!this.levelS || this.levelS.length !== n) this.levelS = Float32Array.from(src.subarray(0, n));
        const S = this.levelS;
        const k = 1 - Math.exp(-Math.min(0.1, Math.max(0, frameDt)) / 0.03);
        for (let i = 0; i < n; i++) {
          const a = src[Math.max(i - 2, 0)];
          const b = src[Math.max(i - 1, 0)];
          const c = src[i];
          const d = src[Math.min(i + 1, n - 1)];
          const e = src[Math.min(i + 2, n - 1)];
          S[i] += ((a + 4 * b + 6 * c + 4 * d + e) / 16 - S[i]) * (frameDt > 0 ? k : 1);
          L[i * 4] = S[i];
        }
      } else {
        for (let i = 0; i < n; i++) L[i * 4] = src[i];
      }
      this.levelTex.needsUpdate = true;
      const off = this.smoothSurface ? fluid.h * this.lineOff : 0;
      this.composite.uniforms.uLineOff.value = off;
      this.surfaceMat.uniforms.uLineOff.value = off;
    }
    if (this.surface.visible) {
      const su = this.surfaceMat.uniforms;
      this.surface.scale.set(W, H, 1);
      su.uLevelMap.value.set(1 / (fluid.h * fluid.fNumX), 1 / fluid.fNumX);
      su.uContent.value.set(W, H);
      su.uTime.value = opts.time;
      su.uAgit.value = opts.agit;
      su.uFloor.value = opts.floorY;
    }

    // ---- environment
    r.setRenderTarget(this.sceneRT);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(this.env, this.camera);

    // ---- solids, back then front, each refracting what is already there
    const hasBack = this.solidsBack.children.length > 0;
    const hasFront = this.solidsFront.children.length > 0;
    if (hasBack || hasFront) {
      for (const layer of [this.solidsBack, this.solidsFront]) {
        if (!layer.children.length) continue;
        r.setRenderTarget(this.refrRT);
        r.render(this.blitScene, this.quadCam);
        r.setRenderTarget(this.sceneRT);
        r.clearDepth();
        r.render(layer, this.persp);
      }
    }
    if (this.groups.plantsFront.children.length) {
      r.setRenderTarget(this.sceneRT);
      r.render(this.front, this.camera);
    }
    // ---- the solids' silhouettes, for reflections and shadows
    if (this.reflections) {
      for (const v of this.solids.values()) {
        v.twin.matrix.copy(v.mesh.matrixWorld);
        v.twin.matrixWorldNeedsUpdate = true;
        v.twin.visible = v.mesh.visible;
      }
      setVP(this.maskRT, 0.5);
      r.setRenderTarget(this.maskRT);
      r.setClearColor(0x000000, 0);
      r.clear(true, false, false);
      r.render(this.maskScene, this.persp);
    }

    // ---- splat
    const n = opts.water ? fluid.numParticles : 0;
    const arr = this.splatAttr.array as Float32Array;
    const inv = 1 / 2600;
    for (let i = 0; i < n; i++) {
      const vx = fluid.vel[2 * i];
      const vy2 = fluid.vel[2 * i + 1];
      const s = Math.sqrt(vx * vx + vy2 * vy2) * inv;
      arr[4 * i] = fluid.pos[2 * i];
      arr[4 * i + 1] = fluid.pos[2 * i + 1];
      arr[4 * i + 2] = fluid.foam[i];
      arr[4 * i + 3] = s > 1 ? 1 : s;
    }
    // fill submerged cores with still water on the particles' own hex lattice
    let nn = n;
    if (opts.water && opts.cores) {
      const cap = arr.length / 4;
      const rr = fluid.r;
      const dy = Math.sqrt(3) * rr;
      for (const o of opts.cores) {
        const c = Math.cos(o.angle);
        const sn = Math.sin(o.angle);
        let row = 0;
        for (let v = -o.hy + rr; v <= o.hy - rr && nn < cap; v += dy, row++) {
          for (let u = -o.hx + rr + (row & 1) * rr; u <= o.hx - rr && nn < cap; u += 2 * rr) {
            const x = o.x + u * c - v * sn;
            const y = o.y + u * sn + v * c;
            if (y > fluid.levelAt(x) - rr) continue;
            arr[4 * nn] = x;
            arr[4 * nn + 1] = y;
            arr[4 * nn + 2] = 0;
            arr[4 * nn + 3] = 0;
            nn++;
          }
        }
      }
    }
    this.splatAttr.needsUpdate = true;
    this.splatAttr.clearUpdateRanges();
    this.splatAttr.addUpdateRange(0, Math.max(4, nn * 4));
    this.splatPoints.geometry.setDrawRange(0, nn);
    const sp = opts.water ? opts.spray : [];
    const m = Math.min(sp.length, this.maxSpray);
    const sa = this.sprayAttr.array as Float32Array;
    for (let i = 0; i < m; i++) {
      const s = sp[i];
      sa[4 * i] = s.x;
      sa[4 * i + 1] = s.y;
      sa[4 * i + 2] = 0.15;
      sa[4 * i + 3] = 0.8;
    }
    this.sprayAttr.needsUpdate = true;
    this.sprayAttr.clearUpdateRanges();
    this.sprayAttr.addUpdateRange(0, Math.max(4, m * 4));
    this.sprayPoints.geometry.setDrawRange(0, m);

    const Rk = fluid.r * 2.7;
    this.densNorm = (8 * Math.sqrt(3) * fluid.r * fluid.r) / (Math.PI * Rk * Rk);
    for (const mat of [this.splatMat, this.sprayMat]) {
      mat.uniforms.uCam.value.set(W, H);
      mat.uniforms.uScale.value = pr * 0.5;
    }
    this.splatMat.uniforms.uSize.value = 2 * Rk;
    this.sprayMat.uniforms.uSize.value = 2 * Rk * 0.95;
    this.sprayMat.uniforms.uWeight.value = 1.7;
    setVP(this.fluidRT, 0.5);
    r.setRenderTarget(this.fluidRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    if (nn > 0 || m > 0) r.render(this.splatScene, this.camera);
    // a separable blur for smooth surface normals (two passes, twice)
    setVP(this.blurRT, 0.5);
    setVP(this.blur2RT, 0.5);
    let src: THREE.WebGLRenderTarget = this.fluidRT;
    for (let k = 0; k < 2; k++) {
      this.blurMat.uniforms.uTex.value = src.texture;
      this.blurMat.uniforms.uDir.value.set(k === 0 ? 1.6 : 2.4, 0);
      r.setRenderTarget(this.blurRT);
      r.render(this.blurScene, this.quadCam);
      this.blurMat.uniforms.uTex.value = this.blurRT.texture;
      this.blurMat.uniforms.uDir.value.set(0, k === 0 ? 1.6 : 2.4);
      r.setRenderTarget(this.blur2RT);
      r.render(this.blurScene, this.quadCam);
      src = this.blur2RT;
      if (k === 0) {
        // ping-pong: copy into blurRT's partner for the second round
        this.blurMat.uniforms.uTex.value = this.blur2RT.texture;
      }
    }
    this.composite.uniforms.uFluidBlur.value = this.blur2RT.texture;


    // ---- composite
    const u = this.composite.uniforms;
    u.uView.value.set(0, vy, vw, vh);
    u.uDensNorm.value = this.densNorm;
    const len = fluid.fNumX;
    u.uLevelMap.value.set(1 / (fluid.h * len), 1 / len);
    u.uTime.value = opts.time;
    u.uSlant.value = 0.34 * this.sunSide;
    u.uContent.value.set(W, H);
    u.uWaterAmt.value = opts.waterAmt;
    u.uReveal.value = opts.reveal;
    u.uGlass.value = opts.glass;
    u.uAgit.value = opts.agit;
    u.uFloor.value = opts.floorY;
    u.uDrain.value.set(opts.drain.x, opts.floorY);
    u.uDrainAmt.value = opts.drain.amt;
    r.setRenderTarget(null);
    r.setScissorTest(true);
    r.setScissor(0, this.maxH - H, W, H);
    r.setViewport(0, this.maxH - H, W, H);
    r.render(this.quadScene, this.quadCam);
    r.render(this.overlay, this.camera);
    r.setScissorTest(false);
  }

  dispose() {
    this.renderer.dispose();
    this.sceneRT.dispose();
    this.refrRT.dispose();
    this.fluidRT.dispose();
    this.maskRT.dispose();
  }
}
