import * as THREE from 'three';
import { SHARED, ENV_GLSL, BURST_GLSL, envUniforms, colorUniforms } from '../shared';
import { sampleAsync } from './pool';
import { hashString, mulberry32 } from './sample';

/**
 * The drink. Milk and matcha are one liquid whose make-up is a field, not two
 * meshes: `matchaAt(p)` says how green the liquid is at a point of the glass
 * (0 = milk, 1 = matcha). Everything that draws the drink asks it:
 *
 * - wall points: dots sampled on the liquid's outer surface (the shape of the
 *   glass's inside), lit like any dotted surface, coloured by the field and
 *   clipped at the current level, so the drink can rise;
 * - surface points: the top, a disc moved to the level each frame, with ripples;
 * - volume points: a sparse cloud inside, shown only where milk and matcha
 *   meet, so the marbling has depth instead of being painted on the wall;
 * - backdrop: the liquid's back faces in the page colour (tinted where green),
 *   so the room does not show through the drink but ice inside it does.
 *
 * The field is a layer that settles on the milk (its lower edge reaching down
 * in noisy tongues), a plume that sinks under the stream while it pours, and a
 * film that spreads across the surface from where the stream lands. The scene
 * animates its uniforms; nothing is simulated.
 */

export const LIQUID_GLSL = /* glsl */ `
uniform float uLevel;
uniform float uLayer;
uniform float uMix;
uniform float uPlume;
uniform float uSpread;
uniform float uFlow;
uniform vec2 uImpact;
uniform mat4 uToGlass;

float lqHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float lqNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(lqHash(i), lqHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(lqHash(i + vec3(0.0, 1.0, 0.0)), lqHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(lqHash(i + vec3(0.0, 0.0, 1.0)), lqHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(lqHash(i + vec3(0.0, 1.0, 1.0)), lqHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float lqFbm(vec3 p) {
  return 0.55 * lqNoise(p) + 0.3 * lqNoise(p * 2.07 + 3.1) + 0.15 * lqNoise(p * 4.13 + 7.7);
}

// 0 = milk, 1 = matcha, at p in the glass's frame
float matchaAt(vec3 p) {
  // a slow swirl around the glass's axis, turning more toward the top
  float a = uFlow * 0.22 + p.y * 2.4;
  float ca = cos(a), sa = sin(a);
  vec3 q = vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z);
  float n = lqFbm(q * vec3(8.5, 4.2, 8.5) + vec3(0.0, uFlow * 0.07, 0.0)) - 0.5;
  // the layer: matcha rests on the milk and hangs down into it in twisting tendrils
  float iface = mix(uLevel + 0.12, uLayer, uMix);
  float ang = atan(q.z, q.x);
  float streak = pow(0.5 + 0.5 * sin(ang * 5.0 + p.y * 9.0 + n * 6.0), 4.0);
  float h = p.y + n * mix(0.08, 0.2, uMix) + streak * 0.2 * uMix;
  float layer = smoothstep(iface - 0.045, iface + 0.045, h);
  // clouds: green puffs drifting under the layer while the pattern develops
  float cl = lqNoise(q * vec3(7.0, 9.0, 7.0) + vec3(3.0, -uFlow * 0.05, 1.0));
  float band = smoothstep(iface - 0.36, iface - 0.16, p.y) * (1.0 - smoothstep(iface - 0.02, iface + 0.05, p.y));
  layer = max(layer, smoothstep(0.6, 0.8, cl) * band * uMix);
  // the plume: a column that sinks under the stream, curling as it goes
  float depth = uLevel - p.y;
  float dd = clamp(depth, 0.0, 0.35);
  vec2 centre = uImpact + vec2(sin(depth * 13.0 + uFlow * 0.9), cos(depth * 10.0 - uFlow * 0.7)) * dd * 0.2;
  float wid = 0.022 + dd * 0.34;
  float rad = length(p.xz - centre) + n * 0.07;
  float column = (1.0 - smoothstep(wid * 0.5, wid, rad)) * (1.0 - smoothstep(uPlume - 0.1, uPlume, depth)) * step(-0.03, depth);
  // a film spreading over the top from where the stream lands
  float film = (1.0 - smoothstep(0.0, 0.04, depth)) * (1.0 - smoothstep(uSpread * 0.34 - 0.06, uSpread * 0.34, length(p.xz - uImpact) + n * 0.1));
  return clamp(max(layer, max(column, film)), 0.0, 1.0);
}
`;

export interface LiquidUniforms {
  uLevel: THREE.IUniform<number>;
  uLayer: THREE.IUniform<number>;
  uMix: THREE.IUniform<number>;
  uPlume: THREE.IUniform<number>;
  uSpread: THREE.IUniform<number>;
  uFlow: THREE.IUniform<number>;
  uImpact: THREE.IUniform<THREE.Vector2>;
  uToGlass: THREE.IUniform<THREE.Matrix4>;
  /** ripple on the surface: x, z (glass frame), start time, strength */
  uRipple: THREE.IUniform<THREE.Vector4>;
  /** world units per glass unit (the glass's scale) */
  uGlassScale: THREE.IUniform<number>;
  uAppear: THREE.IUniform<number>;
  uFade: THREE.IUniform<number>;
}

export function createLiquidUniforms(): LiquidUniforms {
  return {
    uLevel: { value: 0 },
    uLayer: { value: 0.45 },
    uMix: { value: 0 },
    uPlume: { value: 0 },
    uSpread: { value: 0 },
    uFlow: { value: 0 },
    uImpact: { value: new THREE.Vector2() },
    uToGlass: { value: new THREE.Matrix4() },
    uRipple: { value: new THREE.Vector4(0, 0, -100, 0) },
    uGlassScale: { value: 1 },
    uAppear: { value: 1 },
    uFade: { value: 1 },
  };
}

const POINT_VERT = /* glsl */ `
${ENV_GLSL}
${LIQUID_GLSL}
${BURST_GLSL}
attribute float aRank;
uniform float uPx;
uniform vec2 uRes;
uniform float uProj;
uniform float uDot;
uniform float uGap;
uniform float uDensity;
uniform float uTime;
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform float uSpacing;
uniform float uKind;
uniform vec4 uRipple;
uniform float uGlassScale;
uniform float uAppear;
uniform float uFade;
varying float vSize;
varying float vAlpha;
varying float vInk;
varying float vTheme;
varying float vC;

float rippleAt(vec2 xz) {
  float age = uTime - uRipple.z;
  if (age < 0.0 || age > 3.0) return 0.0;
  float r = length(xz - uRipple.xy);
  float front = age * 0.38;
  float env = exp(-age * 1.5) * exp(-max(0.0, r - front) * 40.0) * smoothstep(front + 0.05, front - 0.02, r);
  return sin((r - front) * 90.0) * env * uRipple.w;
}

void main() {
  float h = fract(sin(aRank * 7919.0) * 43758.5453);
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 g = (uToGlass * vec4(wp, 1.0)).xyz;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  // 0 = wall, 1 = surface, 2 = volume
  bool surface = uKind > 0.5 && uKind < 1.5;
  bool volume = uKind > 1.5;
  if (surface) {
    float d = rippleAt(g.xz);
    wp.y += d * 0.02 * uGlassScale;
    // the ripple tilts the surface's normal toward its slope
    float e = 0.004;
    float dx = rippleAt(g.xz + vec2(e, 0.0)) - d;
    float dz = rippleAt(g.xz + vec2(0.0, e)) - d;
    n = normalize(vec3(-dx * 5.0, 1.0, -dz * 5.0));
  }
  float c = matchaAt(g);
  vC = c;
  float local = clamp((uAppear - h * 0.45) / 0.55, 0.0, 1.0);
  if (uBurst > 0.0) {
    vec3 dir = normalize(vec3(fract(h * 31.7) - 0.5, fract(h * 57.3) - 0.5, fract(h * 93.1) - 0.5) + 1e-4);
    float e = 1.0 - pow(1.0 - local, 3.0);
    wp = mix(wp, burstPath(wp, dir, h, e), uBurst);
  }

  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vec3 nv = normalize(mat3(viewMatrix) * n);
  vec3 v = normalize(-mv.xyz);
  float ndv = dot(nv, v);
  float depth = max(1e-4, -mv.z);
  mv.xyz += v * uSpacing * uGlassScale * 0.75;
  vec4 clip = projectionMatrix * mv;
  gl_Position = clip;
  vec2 frag = (clip.xy / clip.w * 0.5 + 0.5) * uRes;
  float th = envAt(frag);
  vTheme = th;

  float ink;
  if (volume) {
    // inside: only where milk and matcha meet, plus a little haze in the green
    float wisp = smoothstep(0.12, 0.42, c) * (1.0 - smoothstep(0.62, 0.95, c));
    ink = max(wisp * 0.75, c * 0.22);
  } else {
    float k = dot(nv, uKeyV);
    float key = clamp(k * 1.5 * 0.5 + 0.5, 0.0, 1.0);
    key = key * key * (3.0 - 2.0 * key);
    float fill = max(dot(nv, uFillV), 0.0);
    // milk scatters light: its shadow side never falls as dark as an opaque object's
    float light = 0.2 + 0.78 * key + mix(0.22, 0.16, th) * fill;
    float tone = clamp(mix(0.97, 0.6, c) * light, 0.0, 1.0);
    ink = mix(smoothstep(0.12, 0.92, tone), 1.0 - tone, th);
    // matcha always carries enough dots to read as colour
    ink = max(ink, c * mix(0.5, 0.62, th));
    ink += pow(1.0 - clamp(abs(ndv), 0.0, 1.0), 4.0) * 0.25;
  }
  ink = clamp(ink, 0.0, 1.0);
  vInk = ink;

  float gapPx = uSpacing * uGlassScale * uProj / depth;
  float want = uGap * uPx;
  float keep = clamp((gapPx * gapPx) / (want * want), 0.0, 1.0);
  float thr = ink * keep * uDensity;
  float vis = clamp((thr - aRank) / max(0.015, thr * 0.18), 0.0, 1.0);
  // nothing above the level; walls fade as they turn away (the backdrop stands in for them)
  vis *= 1.0 - smoothstep(-0.002, 0.004, g.y - uLevel - (surface ? 0.05 : 0.0));
  if (!surface && !volume) vis *= smoothstep(-0.02, 0.12, ndv);
  vis *= local * uFade;

  float size = uDot * uPx * (volume ? 0.8 : 1.0) * (0.66 + 0.6 * ink) * mix(0.86, 1.0, th);
  float a = vis;
  if (size < 1.4) { a *= (size * size) / (1.4 * 1.4); size = 1.4; }
  vSize = size;
  vAlpha = a;
  gl_PointSize = a > 0.003 ? size + 1.0 : 0.0;
  if (a <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const POINT_FRAG = /* glsl */ `
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uPaperD;
uniform vec3 uPaperL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
varying float vSize;
varying float vAlpha;
varying float vInk;
varying float vTheme;
varying float vC;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vSize + 1.0);
  float a = clamp(vSize * 0.5 - d + 0.5, 0.0, 1.0) * vAlpha;
  if (a < 0.02) discard;
  vec3 ink = mix(uInkD, uInkL, vTheme);
  vec3 paper = mix(uPaperD, uPaperL, vTheme);
  vec3 acc = mix(uAccentD, uAccentL, vTheme);
  vec3 col = mix(ink, acc, smoothstep(0.25, 0.7, vC));
  col = mix(paper, col, 0.6 + 0.4 * vInk);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

const BACK_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BACK_FRAG = /* glsl */ `
${ENV_GLSL}
${LIQUID_GLSL}
uniform vec3 uPaperD;
uniform vec3 uPaperL;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform float uFade;
uniform float uAppear;
varying vec3 vWorld;
void main() {
  vec3 g = (uToGlass * vec4(vWorld, 1.0)).xyz;
  if (g.y > uLevel || uFade < 0.01 || uAppear < 0.7) discard;
  float th = envAt(gl_FragCoord.xy);
  float c = matchaAt(g);
  vec3 paper = mix(uPaperD, uPaperL, th);
  vec3 acc = mix(uAccentD, uAccentL, th);
  vec3 ink = mix(uInkD, uInkL, th);
  // a faint body colour behind the dots: milk a touch lighter than the page on dark, matcha a green tint
  vec3 col = mix(paper, acc, c * mix(0.1, 0.1, th));
  col = mix(col, ink, 0.0 * ink.r);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export type LiquidMaterial = THREE.ShaderMaterial;

function pointMaterial(u: LiquidUniforms, spacing: number, kind: 0 | 1 | 2) {
  const cu = colorUniforms('ink', 'paper', 'accent');
  return new THREE.ShaderMaterial({
    name: `stage:liquid:${['wall', 'surface', 'volume'][kind]}`,
    uniforms: {
      ...envUniforms(),
      ...cu.uniforms,
      ...u,
      uPx: SHARED.uPx,
      uRes: SHARED.uRes,
      uProj: SHARED.uProj,
      uDot: SHARED.uDot,
      uGap: SHARED.uGap,
      uDensity: SHARED.uDensity,
      uTime: SHARED.uTime,
      uKeyV: SHARED.uKeyV,
      uFillV: SHARED.uFillV,
      uBurst: SHARED.uBurst,
      uBurstFrom: SHARED.uBurstFrom,
      uSpacing: { value: spacing },
      uKind: { value: kind },
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}

function backdropMaterial(u: LiquidUniforms) {
  const cu = colorUniforms('ink', 'paper', 'accent');
  return new THREE.ShaderMaterial({
    name: 'stage:liquid:backdrop',
    uniforms: { ...envUniforms(), ...cu.uniforms, ...u },
    vertexShader: BACK_VERT,
    fragmentShader: BACK_FRAG,
    side: THREE.BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 2,
  });
}

async function pointsOn(mesh: THREE.Mesh, spacing: number, seed: string) {
  const geo = mesh.geometry as THREE.BufferGeometry;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const f = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => {
    const o = new Float32Array(a.count * k);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) o[i * k + c] = a.getComponent(i, c);
    return o;
  };
  const out = await sampleAsync({
    position: f(pos, 3),
    normal: f(nrm, 3),
    index: geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : null,
    ao: null,
    uv: null,
    spacing,
    seed: hashString(seed),
    max: 200000,
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(out.normal, 3));
  g.setAttribute('aRank', new THREE.BufferAttribute(out.rank, 1));
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  g.boundingSphere = geo.boundingSphere!.clone();
  g.boundingSphere.radius *= 1.1;
  return { geometry: g, count: out.count };
}

export interface Liquid {
  /** the wall mesh: holds the backdrop; its children are the dots */
  body: THREE.Mesh;
  surface: THREE.Mesh;
  volume: THREE.Points;
  uniforms: LiquidUniforms;
  count: number;
  /** inner radius of the glass at a glass-frame height (for placing the surface) */
  radiusAt: (y: number) => number;
}

/**
 * Build the drink from the model's liquid wall (`body`, in the glass's frame)
 * and its unit surface disc. `radiusAt` gives the liquid's radius at a height.
 * The volume is filled up to `top`.
 */
export async function createLiquid(
  body: THREE.Mesh,
  surface: THREE.Mesh,
  opts: { spacing: number; glassScale: number; radiusAt: (y: number) => number; bottom: number; top: number },
): Promise<Liquid> {
  const u = createLiquidUniforms();
  u.uGlassScale.value = opts.glassScale;
  const s = opts.spacing;
  const [wall, top] = await Promise.all([pointsOn(body, s, 'liquid:wall'), pointsOn(surface, s / 0.28, 'liquid:surface')]);
  const wallPts = new THREE.Points(wall.geometry, pointMaterial(u, s, 0));
  wallPts.name = 'liquid:dots';
  wallPts.renderOrder = 2;
  wallPts.frustumCulled = false;
  body.material = backdropMaterial(u);
  body.renderOrder = 1;
  body.add(wallPts);

  const surfPts = new THREE.Points(top.geometry, pointMaterial(u, s, 1));
  surfPts.name = 'surface:dots';
  surfPts.renderOrder = 2;
  surfPts.frustumCulled = false;
  surface.material = new THREE.MeshBasicMaterial({ visible: false });
  surface.add(surfPts);

  // the volume: random points through the inside, ranked by a shuffle (they are sparse, so plain noise will do)
  const rnd = mulberry32(hashString('liquid:volume'));
  const N = Math.round(14000 * Math.min(1.6, Math.max(0.5, (0.0046 / s) ** 2)));
  const vp = new Float32Array(N * 3);
  const vr = new Float32Array(N);
  const vn = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const y = opts.bottom + (opts.top - opts.bottom) * rnd();
    const r = Math.sqrt(rnd()) * (opts.radiusAt(y) - 0.012);
    const a = rnd() * Math.PI * 2;
    vp[i * 3] = Math.cos(a) * r;
    vp[i * 3 + 1] = y;
    vp[i * 3 + 2] = Math.sin(a) * r;
    vn[i * 3 + 1] = 1;
    vr[i] = (i + 0.5) / N;
  }
  const vg = new THREE.BufferGeometry();
  vg.setAttribute('position', new THREE.BufferAttribute(vp, 3));
  vg.setAttribute('normal', new THREE.BufferAttribute(vn, 3));
  vg.setAttribute('aRank', new THREE.BufferAttribute(vr, 1));
  const volume = new THREE.Points(vg, pointMaterial(u, s * 1.6, 2));
  volume.name = 'liquid:volume';
  volume.renderOrder = 2;
  volume.frustumCulled = false;
  return { body, surface, volume, uniforms: u, count: wall.count + top.count + N, radiusAt: opts.radiusAt };
}
