import * as THREE from 'three';

/**
 * Illustrated rendering for the character: two-tone shading whose terminator
 * dissolves into a screen-space halftone (the same dot language as the point
 * clouds), an inked inverted-hull outline, and a face drawn procedurally in
 * the head's spherical coordinates so expressions are continuous uniforms.
 */

// Light in VIEW space: upper left, like the original illustration.
export const LIGHT_VIEW = new THREE.Vector3(-0.55, 0.6, 0.58).normalize();

export interface FaceState {
  eyeOpen: number; // 0 closed .. 1 open oval eyes
  eyeArc: number; // relaxed closed-eye arcs (the listening face)
  happy: number; // ^ ^ eyes
  lookX: number;
  lookY: number;
  brow: number; // raise
  smile: number;
  mouthOpen: number;
}

export const FACE_DEFAULTS: FaceState = {
  eyeOpen: 0,
  eyeArc: 1,
  happy: 0,
  lookX: 0,
  lookY: 0,
  brow: 0,
  smile: 1,
  mouthOpen: 0,
};

const TOON_VERT = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vObj;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vObj = position;
  gl_Position = projectionMatrix * mv;
}
`;

const TOON_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uShadow;
uniform vec3 uHiColor;
uniform float uHi;
uniform vec3 uLight;
uniform float uHalftone;
uniform float uCell;
uniform float uDpr;
uniform float uFace;
uniform float uEyeOpen;
uniform float uEyeArc;
uniform float uHappy;
uniform vec2 uLook;
uniform float uBrow;
uniform float uSmile;
uniform float uMouthOpen;
uniform vec3 uInk;
varying vec3 vNormalV;
varying vec3 vObj;

float gPx = 0.002;
float aa(float d) { return 1.0 - smoothstep(-gPx, gPx, d); }
float sdArc(vec2 p, vec2 sc, float ra, float rb) {
  p.x = abs(p.x);
  return ((sc.y * p.x > sc.x * p.y) ? length(p - sc * ra) : abs(length(p) - ra)) - rb;
}
float sdEllipseApprox(vec2 p, vec2 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec2 eye(vec2 q, float side) {
  vec2 c = vec2(side * 0.43, -0.06);
  float ink = 0.0;
  float hi = 0.0;
  vec2 p = q - c - uLook * vec2(0.07, 0.045);
  float open = clamp(uEyeOpen, 0.0, 1.0);
  float e = sdEllipseApprox(p, vec2(0.092, 0.138 * open + 0.006));
  ink = max(ink, aa(e) * step(0.001, open));
  vec2 hp = p - vec2(-0.030, 0.052) * open;
  hi = max(hi, aa(length(hp) - 0.028 * open) * smoothstep(0.3, 0.6, open));
  vec2 a = q - c;
  a.y -= 0.075;
  float arc = sdArc(vec2(a.x, -a.y), vec2(sin(0.80), cos(0.80)), 0.125, 0.021);
  ink = max(ink, aa(arc) * uEyeArc);
  vec2 h = q - c;
  h.y += 0.11;
  float arcH = sdArc(h, vec2(sin(0.82), cos(0.82)), 0.13, 0.021);
  ink = max(ink, aa(arcH) * uHappy);
  vec2 b = q - vec2(side * 0.44, 0.215 + 0.05 * uBrow);
  b = rot(side * (0.10 - 0.12 * uBrow)) * b;
  b.y += 0.17;
  float brow = sdArc(b, vec2(sin(0.45), cos(0.45)), 0.175, 0.034);
  ink = max(ink, aa(brow));
  return vec2(ink, hi);
}

vec2 face(vec3 o) {
  vec3 d = normalize(o);
  vec2 q = vec2(atan(d.x, d.z), asin(clamp(d.y, -1.0, 1.0)));
  gPx = max(length(fwidth(q)) * 0.75, 1e-4);
  if (d.z < 0.05) return vec2(0.0);
  vec2 l = eye(q, -1.0);
  vec2 r = eye(q, 1.0);
  float ink = max(l.x, r.x);
  float hi = max(l.y, r.y);
  vec2 n = q - vec2(0.045, -0.215);
  n = rot(-1.25) * n;
  float nose = sdArc(n, vec2(sin(1.1), cos(1.1)), 0.042, 0.013);
  ink = max(ink, aa(nose));
  vec2 m = q - vec2(0.0, -0.40);
  float open = clamp(uMouthOpen, 0.0, 1.0);
  float ap = mix(0.40, 0.62, clamp(uSmile, 0.0, 1.0));
  vec2 mm = m;
  mm.y -= 0.15;
  float smile = sdArc(vec2(mm.x, -mm.y), vec2(sin(ap), cos(ap)), 0.15, 0.018);
  ink = max(ink, aa(smile) * (1.0 - smoothstep(0.0, 0.25, open)));
  vec2 mo = m - vec2(0.0, -0.02);
  float bowl = sdEllipseApprox(mo, vec2(0.095, 0.075 * open + 0.012));
  float dmouth = max(bowl, mo.y - 0.018);
  ink = max(ink, aa(dmouth) * smoothstep(0.0, 0.25, open));
  return vec2(ink, hi);
}

uniform float uFade;
// stipple dissolve: same halftone language as the shading, no blending or sorting needed
float stipple(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  if (uFade < 0.999 && stipple(gl_FragCoord.xy) > uFade) discard;
  vec3 n = normalize(vNormalV);
  if (!gl_FrontFacing) n = -n;
  float ndl = dot(n, uLight);
  float shade = 1.0 - smoothstep(-0.02, 0.22, ndl);
  vec2 g = gl_FragCoord.xy / (uCell * uDpr);
  g = rot(0.785398) * g;
  float dd = length(fract(g) - 0.5);
  float r = sqrt(shade) * 0.74;
  float wDot = fwidth(dd) * 0.8 + 0.02;
  float dots = 1.0 - smoothstep(r - wDot, r + wDot, dd);
  float hard = smoothstep(0.45, 0.55, shade);
  float sh = mix(hard, max(dots, smoothstep(0.85, 1.0, shade)), uHalftone);
  vec3 col = mix(uColor, uShadow, sh);
  col = mix(col, uHiColor, smoothstep(0.78, 0.84, ndl) * uHi);
  if (uFace > 0.5) {
    vec2 f = face(vObj);
    col = mix(col, uInk, f.x);
    col = mix(col, vec3(1.0), f.y);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const OUTLINE_VERT = /* glsl */ `
attribute vec3 outlineNormal;
uniform float uWidth;
uniform vec2 uRes;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 nv = normalize(normalMatrix * outlineNormal);
  vec2 dir = (projectionMatrix * vec4(nv, 0.0)).xy;
  float l = length(dir);
  dir = l > 1e-5 ? dir / l : vec2(0.0);
  clip.xy += dir * uWidth * 2.0 / uRes * clip.w;
  gl_Position = clip;
}
`;

const OUTLINE_FRAG = /* glsl */ `
uniform vec3 uInk;
uniform float uFade;
float stipple(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  if (uFade < 0.999 && stipple(gl_FragCoord.xy) > uFade) discard;
  gl_FragColor = vec4(uInk, 1.0);
  #include <colorspace_fragment>
}
`;

interface Swatch {
  color: string;
  shadow: string;
  hi?: number;
  hiColor?: string;
}

/** Lit colour, shadow colour and a rim highlight for dark materials. */
export const PALETTE: Record<string, Swatch> = {
  M_Skin: { color: '#f4f2ee', shadow: '#c9c6c1' },
  M_Shirt: { color: '#fbfbfb', shadow: '#cfd0d3' },
  M_Hair: { color: '#111113', shadow: '#0b0b0c', hi: 0.9, hiColor: '#4a4a4f' },
  M_Dark: { color: '#2a2a2e', shadow: '#151517', hi: 0.8, hiColor: '#5a5a60' },
  M_Pants: { color: '#34343a', shadow: '#1d1d21', hi: 0.6, hiColor: '#55555c' },
  M_Shoe: { color: '#26262a', shadow: '#141416', hi: 0.6, hiColor: '#4d4d53' },
  M_Player: { color: '#45454b', shadow: '#2a2a2f', hi: 0.7, hiColor: '#6a6a72' },
  M_Vinyl: { color: '#101012', shadow: '#0a0a0b', hi: 0.6, hiColor: '#3a3a40' },
  M_Label: { color: '#c9a27f', shadow: '#9c7a5c' },
  M_Metal: { color: '#b9b9bf', shadow: '#7c7c84', hi: 0.5, hiColor: '#f0f0f4' },
};

export type SharedUniforms = ReturnType<typeof createSharedUniforms>;

export function createSharedUniforms() {
  return {
    uLight: { value: LIGHT_VIEW.clone() },
    uHalftone: { value: 1 },
    uCell: { value: 5.0 },
    uDpr: { value: 1 },
    uInk: { value: new THREE.Color('#0d0d0f') },
    uRes: { value: new THREE.Vector2(1, 1) },
    uEyeOpen: { value: FACE_DEFAULTS.eyeOpen },
    uEyeArc: { value: FACE_DEFAULTS.eyeArc },
    uHappy: { value: FACE_DEFAULTS.happy },
    uLook: { value: new THREE.Vector2() },
    uBrow: { value: FACE_DEFAULTS.brow },
    uSmile: { value: FACE_DEFAULTS.smile },
    uMouthOpen: { value: FACE_DEFAULTS.mouthOpen },
    uOutline: { value: 2.0 },
    /** 1 = solid; lower values dissolve the character in a stipple pattern. */
    uFade: { value: 1 },
  };
}

const materialCache = new Map<string, THREE.ShaderMaterial>();

export function toonMaterial(name: string, shared: SharedUniforms, face = false) {
  const key = name + (face ? ':face' : '');
  const cached = materialCache.get(key);
  if (cached) return cached;
  const p = PALETTE[name] ?? { color: '#dddddd', shadow: '#aaaaaa' };
  const mat = new THREE.ShaderMaterial({
    name: key,
    vertexShader: TOON_VERT,
    fragmentShader: TOON_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(p.color) },
      uShadow: { value: new THREE.Color(p.shadow) },
      uHiColor: { value: new THREE.Color(p.hiColor ?? '#ffffff') },
      uHi: { value: p.hi ?? 0 },
      uFace: { value: face ? 1 : 0 },
      uLight: shared.uLight,
      uHalftone: shared.uHalftone,
      uCell: shared.uCell,
      uDpr: shared.uDpr,
      uInk: shared.uInk,
      uEyeOpen: shared.uEyeOpen,
      uEyeArc: shared.uEyeArc,
      uHappy: shared.uHappy,
      uLook: shared.uLook,
      uBrow: shared.uBrow,
      uSmile: shared.uSmile,
      uMouthOpen: shared.uMouthOpen,
      uFade: shared.uFade,
    },
  });
  materialCache.set(key, mat);
  return mat;
}

let outlineMat: THREE.ShaderMaterial | null = null;
export function outlineMaterial(shared: SharedUniforms) {
  if (outlineMat) return outlineMat;
  outlineMat = new THREE.ShaderMaterial({
    name: 'outline',
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    uniforms: { uWidth: shared.uOutline, uRes: shared.uRes, uInk: shared.uInk, uFade: shared.uFade },
  });
  return outlineMat;
}

export function disposeToonMaterials() {
  materialCache.forEach((m) => m.dispose());
  materialCache.clear();
  outlineMat?.dispose();
  outlineMat = null;
}

/** Average normals over coincident positions so the hull never splits at hard edges. */
export function computeOutlineNormals(geometry: THREE.BufferGeometry) {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const nrm = geometry.attributes.normal as THREE.BufferAttribute;
  const acc = new Map<number, number>();
  const sums: number[] = [];
  const slot = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    // pack a quantised position (0.1 mm, |p| < 6 units) into one exact integer key (< 2^51)
    const x = Math.round(pos.getX(i) * 1e4) + 2 ** 16;
    const y = Math.round(pos.getY(i) * 1e4) + 2 ** 16;
    const z = Math.round(pos.getZ(i) * 1e4) + 2 ** 16;
    const key = (x * 2 ** 17 + y) * 2 ** 17 + z;
    let s = acc.get(key);
    if (s === undefined) {
      s = sums.length / 3;
      acc.set(key, s);
      sums.push(0, 0, 0);
    }
    slot[i] = s;
    sums[s * 3] += nrm.getX(i);
    sums[s * 3 + 1] += nrm.getY(i);
    sums[s * 3 + 2] += nrm.getZ(i);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = slot[i] * 3;
    const l = Math.hypot(sums[s], sums[s + 1], sums[s + 2]) || 1;
    out[i * 3] = sums[s] / l;
    out[i * 3 + 1] = sums[s + 1] / l;
    out[i * 3 + 2] = sums[s + 2] / l;
  }
  geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
}
