import * as THREE from 'three';
import { COLORS, ENV_GLSL, GATHER_GLSL, SHARED, colorUniforms, envUniforms } from '../shared';

/**
 * Things light goes through: drinking glasses, lenses, covers and ice.
 *
 * Glass has almost no colour of its own. What shows it is its edge, where the
 * eye looks along the wall, and the light it mirrors. Against a dark room the
 * edge is pale; against a light one it is dark, as if drawn in ink, and only
 * the reflections stay white. Both sides of a wall are drawn, the far one
 * first, so a tumbler has a front and a back.
 */

const VERT = /* glsl */ `
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vPo;
void main() {
  vNv = normalize(normalMatrix * normal);
  vPo = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform float uAlpha;
uniform float uBody;
uniform float uTint;
uniform float uIce;
uniform vec3 uHalf;
uniform float uFar;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vPo;

float pane(vec3 r, vec2 at, vec2 size, float soft) {
  // a window in the room, seen in the reflection
  vec2 d = abs(r.xy - at) - size;
  return (1.0 - smoothstep(-soft, soft, max(d.x, d.y))) * step(0.0, r.z + 0.55);
}

void main() {
  gather(gl_FragCoord.xy);
  float th = envAt(gl_FragCoord.xy);
  // the far wall is seen from inside (its winding is turned round, so gl_FrontFacing can't tell)
  vec3 n = normalize(vNv) * (uFar > 0.5 ? -1.0 : 1.0);
  vec3 v = normalize(-vPv);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  vec3 r = reflect(-v, n);
  float edge = pow(1.0 - ndv, mix(2.6, 3.4, uIce));
  float light = pane(r, vec2(-0.62, 0.34), vec2(0.13, 0.42), 0.07) * 0.8 + pane(r, vec2(0.74, 0.26), vec2(0.04, 0.36), 0.05) * 0.5;
  #ifdef ICE
  // the worn edges of a cube catch the light; its faces hold a little cloud
  vec3 q = abs(vPo) / uHalf;
  float hi = max(q.x, max(q.y, q.z));
  float lo = min(q.x, min(q.y, q.z));
  float mid = q.x + q.y + q.z - hi - lo;
  float rim = smoothstep(0.74, 0.93, mid);
  float cloud = 0.5 + 0.5 * sin(vPo.x * 71.0 + sin(vPo.y * 53.0) * 2.0 + vPo.z * 47.0);
  // on a dark page they shine; on a light one they are drawn, with the shine just inside the line
  float line = smoothstep(0.86, 0.96, mid) * th;
  light = max(light * 0.8, rim * mix(0.75, 0.42, th) * (1.0 - line)) + pow(max(dot(n, normalize(vec3(-0.5, 0.75, 0.45))), 0.0), 3.0) * mix(0.35, 0.6, th);
  edge = max(max(edge * 0.6, rim * 0.5 * (1.0 - th)), line * 0.62) + cloud * 0.05;
  #endif
  light *= mix(1.0, 0.45, uFar);
  vec3 ink = mix(uInkD, uInkL, th);
  vec3 body = mix(ink, mix(uAccentD, uAccentL, th), uTint);
  // on paper the light has to be put back as white over the drawn edge
  float a = clamp(uBody + edge * mix(0.62, 0.78, th) * mix(1.0, 0.55, uFar) + light * mix(0.9, 0.85, th), 0.0, 1.0);
  vec3 col = mix(body, vec3(1.0), clamp(light * 1.4 * th + light * (1.0 - th), 0.0, 1.0));
  gl_FragColor = vec4(col, a * uAlpha);
  #include <colorspace_fragment>
}
`;

export interface GlassOpts {
  /** how much of the background the glass itself takes away */
  body?: number;
  alpha?: number;
  /** half the size of an ice cube (its edges are worn) */
  ice?: THREE.Vector3;
}

function material(o: GlassOpts, far: boolean) {
  const cu = colorUniforms('ink', 'accent');
  return new THREE.ShaderMaterial({
    name: 'stage:glass',
    uniforms: {
      ...envUniforms(),
      ...cu.uniforms,
      uAppear: { value: 1 },
      uAlpha: { value: o.alpha ?? 1 },
      uBody: { value: o.body ?? 0.02 },
      uTint: { value: 0 },
      uIce: { value: o.ice ? 1 : 0 },
      uHalf: { value: o.ice ?? new THREE.Vector3(1, 1, 1) },
      uFar: { value: far ? 1 : 0 },
    },
    defines: o.ice ? { ICE: '' } : {},
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: far ? THREE.BackSide : THREE.FrontSide,
  });
}

export interface Glass {
  mesh: THREE.Mesh;
  far: THREE.Mesh;
  materials: THREE.ShaderMaterial[];
}

/** turn a closed mesh into glass; `order` places it among other see-through things (what is inside comes first) */
export function glassMesh(mesh: THREE.Mesh, o: GlassOpts = {}, order = 6): Glass {
  const near = material(o, false);
  const back = material(o, true);
  mesh.material = near;
  mesh.renderOrder = order;
  const far = new THREE.Mesh(mesh.geometry, back);
  far.name = `${mesh.name}:far`;
  far.renderOrder = order - 3;
  mesh.add(far);
  return { mesh, far, materials: [near, back] };
}

// ---------------------------------------------------------------------------
// The drink
// ---------------------------------------------------------------------------

/**
 * Milk and matcha are one liquid whose make-up is a field: `matchaAt(p)` says
 * how green it is at a point of the glass. The body is drawn as the wall of
 * the liquid, cut off at its surface, which leans and ripples; ice inside it
 * is found by following the line of sight a short way in, so a cube fades
 * into the drink with depth instead of being hidden by it.
 */
export const DRINK_ICE = 5;

const DRINK_GLSL = /* glsl */ `
uniform float uLevel;
uniform vec2 uLean;
uniform float uLayer;
uniform float uMix;
uniform float uPlume;
uniform float uSpread;
uniform float uFlow;
uniform float uTea;
uniform vec2 uImpact;
uniform vec4 uRipple;
uniform float uTime;
uniform mat4 uIceAt[${DRINK_ICE}];
uniform vec3 uIceHalf[${DRINK_ICE}];

float dkHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float dkNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dkHash(i), dkHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(dkHash(i + vec3(0.0, 1.0, 0.0)), dkHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(dkHash(i + vec3(0.0, 0.0, 1.0)), dkHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(dkHash(i + vec3(0.0, 1.0, 1.0)), dkHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}

float rippleAt(vec2 xz) {
  float age = uTime - uRipple.z;
  if (age < 0.0 || age > 3.0) return 0.0;
  float r = length(xz - uRipple.xy);
  float front = age * 0.42;
  float env = exp(-age * 1.7) * smoothstep(front + 0.04, front - 0.03, r);
  return sin((r - front) * 62.0) * env * uRipple.w * 0.012;
}

/** the height of the surface over a point of the glass's floor */
float surfaceAt(vec2 xz) {
  return uLevel + dot(uLean, xz) + rippleAt(xz);
}

float matchaAt(vec3 p) {
  float a = uFlow * 0.22 + p.y * 2.4;
  float ca = cos(a), sa = sin(a);
  vec3 q = vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z);
  float n = dkNoise(q * vec3(8.5, 4.2, 8.5) + vec3(0.0, uFlow * 0.07, 0.0)) * 0.62 + dkNoise(q * vec3(18.0, 9.0, 18.0) + 3.1) * 0.3 - 0.46;
  float iface = mix(uLevel + 0.12, uLayer, uMix);
  float ang = atan(q.z, q.x);
  float streak = pow(0.5 + 0.5 * sin(ang * 5.0 + p.y * 9.0 + n * 6.0), 4.0);
  float h = p.y + n * mix(0.08, 0.24, uMix) + streak * 0.2 * uMix;
  float layer = smoothstep(iface - 0.075, iface + 0.06, h);
  float depth = uLevel - p.y;
  float dd = clamp(depth, 0.0, 0.35);
  vec2 centre = uImpact + vec2(sin(depth * 13.0 + uFlow * 0.9), cos(depth * 10.0 - uFlow * 0.7)) * dd * 0.2;
  float wid = 0.022 + dd * 0.4;
  float rad = length(p.xz - centre) + n * 0.09;
  float column = (1.0 - smoothstep(wid * 0.4, wid, rad)) * (1.0 - smoothstep(uPlume - 0.1, uPlume, depth)) * step(-0.05, depth);
  float film = (1.0 - smoothstep(0.0, 0.05, depth)) * (1.0 - smoothstep(uSpread * 0.36 - 0.06, uSpread * 0.36, length(p.xz - uImpact) + n * 0.1));
  return clamp(max(uTea, max(layer, max(column, film))), 0.0, 1.0);
}

/** the first ice cube along a line of sight: distance (negative: none) and its face's normal */
float iceOn(vec3 ro, vec3 rd, out vec3 normalAt) {
  float best = 1e3;
  normalAt = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < ${DRINK_ICE}; i++) {
    if (uIceHalf[i].x <= 0.0) continue;
    vec3 o = (uIceAt[i] * vec4(ro, 1.0)).xyz;
    vec3 d = mat3(uIceAt[i]) * rd;
    vec3 inv = 1.0 / (d + step(abs(d), vec3(1e-5)) * 1e-5);
    vec3 a = (-uIceHalf[i] - o) * inv;
    vec3 b = (uIceHalf[i] - o) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    float t0 = max(lo.x, max(lo.y, lo.z));
    float t1 = min(hi.x, min(hi.y, hi.z));
    if (t1 < max(t0, 0.0) || t0 > best) continue;
    best = max(t0, 0.0);
    vec3 f = step(lo.yzx, lo.xyz) * step(lo.zxy, lo.xyz) * -sign(d);
    normalAt = normalize(transpose(mat3(uIceAt[i])) * f);
  }
  return best < 1e2 ? best : -1.0;
}
`;

const DRINK_VERT = /* glsl */ `
${DRINK_GLSL}
uniform vec3 uEye;
uniform float uTop;
varying vec3 vG;
varying vec3 vNg;
varying vec3 vNv;
void main() {
  vG = position;
  vNg = normal;
  if (uTop > 0.5) {
    // the surface: a unit disc laid over the glass's bore, leaning with the drink
    float R = 0.247 + (uLevel - 0.115) * 0.0503 - 0.006;
    vG = vec3(position.x * R, 0.0, position.z * R);
    vG.y = surfaceAt(vG.xz);
    float e = 0.006;
    vNg = normalize(vec3(surfaceAt(vG.xz - vec2(e, 0.0)) - surfaceAt(vG.xz + vec2(e, 0.0)), 2.0 * e, surfaceAt(vG.xz - vec2(0.0, e)) - surfaceAt(vG.xz + vec2(0.0, e))));
  }
  vNv = normalize(normalMatrix * vNg);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vG, 1.0);
}
`;

const DRINK_FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
${DRINK_GLSL}
uniform vec3 uEye;
uniform float uTop;
uniform vec3 uKeyV;
uniform vec3 uMilk;
uniform vec3 uMatcha;
uniform vec3 uDeep;
varying vec3 vG;
varying vec3 vNg;
varying vec3 vNv;
void main() {
  gather(gl_FragCoord.xy);
  float th = envAt(gl_FragCoord.xy);
  if (uTop < 0.5 && vG.y > surfaceAt(vG.xz)) discard;
  vec3 rd = normalize(vG - uEye);
  // a little of what is behind the wall shows too, so the marbling is soft
  float c = mix(matchaAt(vG), matchaAt(vG + rd * 0.05), 0.4);
  vec3 col = mix(uMilk, uMatcha, c);
  col = mix(col, uDeep, c * smoothstep(0.35, 1.0, c) * smoothstep(uLevel, uLevel - 0.5, vG.y) * 0.35);

  vec3 iceN;
  float t = iceOn(vG, rd, iceN);
  if (t >= 0.0 && vG.y + rd.y * t < surfaceAt(vG.xz + rd.xz * t) + 0.002) {
    float seen = exp(-t * 11.0);
    vec3 face = mix(col, vec3(0.93, 0.97, 0.93), 0.62) * (0.78 + 0.3 * iceN.y + 0.16 * dot(iceN, vec3(-0.7, 0.2, 0.6)));
    col = mix(col, face, seen * 0.9);
  }

  vec3 n = normalize(vNv);
  float k = 0.5 + 0.5 * dot(n, uKeyV);
  if (uTop > 0.5) {
    float r = length(vG.xz) / 0.27;
    // froth gathers at the wall and round the ice
    float foam = smoothstep(0.8, 1.0, r + dkNoise(vG * 60.0) * 0.12);
    col = mix(col, mix(col, vec3(0.97, 0.99, 0.94), 0.55), foam);
    col *= 0.9 + 0.2 * k;
  } else {
    col *= mix(0.62, 1.06, smoothstep(0.12, 0.86, k));
    // the wall of the glass darkens the drink where it turns away
    float ndv = abs(dot(normalize(vNg), rd));
    col *= mix(0.74, 1.0, smoothstep(0.0, 0.45, ndv));
    // a bright line where the drink meets the glass
    col = mix(col, vec3(1.0), (1.0 - smoothstep(0.0, 0.012, surfaceAt(vG.xz) - vG.y)) * 0.45);
  }
  gl_FragColor = vec4(col * mix(0.94, 1.0, th), 1.0);
  #include <colorspace_fragment>
}
`;

export interface Drink {
  body: THREE.Mesh;
  surface: THREE.Mesh;
  u: {
    uLevel: { value: number };
    uLean: { value: THREE.Vector2 };
    uLayer: { value: number };
    uMix: { value: number };
    uPlume: { value: number };
    uSpread: { value: number };
    uFlow: { value: number };
    /** 1: matcha through and through */
    uTea: { value: number };
    uImpact: { value: THREE.Vector2 };
    /** x, z, when it began (engine time), strength */
    uRipple: { value: THREE.Vector4 };
    uIceAt: { value: THREE.Matrix4[] };
    uIceHalf: { value: THREE.Vector3[] };
    uEye: { value: THREE.Vector3 };
    uAppear: { value: number };
  };
}

/** `body` is the liquid's wall in the glass's frame, `surface` a unit disc */
export function createDrink(body: THREE.Mesh, surface: THREE.Mesh): Drink {
  const u: Drink['u'] = {
    uLevel: { value: 0.6 },
    uLean: { value: new THREE.Vector2() },
    uLayer: { value: 0.42 },
    uMix: { value: 1 },
    uPlume: { value: 0 },
    uSpread: { value: 1 },
    uFlow: { value: 0 },
    uTea: { value: 0 },
    uImpact: { value: new THREE.Vector2() },
    uRipple: { value: new THREE.Vector4(0, 0, -10, 0) },
    uIceAt: { value: Array.from({ length: DRINK_ICE }, () => new THREE.Matrix4()) },
    uIceHalf: { value: Array.from({ length: DRINK_ICE }, () => new THREE.Vector3()) },
    uEye: { value: new THREE.Vector3(0, 1, 5) },
    uAppear: { value: 1 },
  };
  const make = (top: boolean) =>
    new THREE.ShaderMaterial({
      name: `stage:drink:${top ? 'surface' : 'body'}`,
      uniforms: {
        ...envUniforms(),
        ...u,
        uTime: SHARED.uTime,
        uKeyV: SHARED.uKeyV,
        uTop: { value: top ? 1 : 0 },
        uMilk: { value: new THREE.Color('#F1F0E6') },
        uMatcha: { value: new THREE.Color('#86BD5C') },
        uDeep: { value: new THREE.Color('#4F7F33') },
      },
      vertexShader: DRINK_VERT,
      fragmentShader: DRINK_FRAG,
      side: top ? THREE.DoubleSide : THREE.FrontSide,
    });
  body.material = make(false);
  surface.material = make(true);
  body.renderOrder = 1;
  surface.renderOrder = 1;
  surface.frustumCulled = false;
  return { body, surface, u };
}

// ---------------------------------------------------------------------------
// Matcha in the bowl: froth that can be whipped into a whirlpool
// ---------------------------------------------------------------------------

const BROTH_VERT = /* glsl */ `
uniform float uFunnel;
uniform float uSwirl;
uniform float uSpan;
uniform vec2 uLean;
varying vec2 vP;
varying vec3 vNv;
varying vec3 vPv;
float heightAt(vec2 p) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float dip = -uFunnel * (0.62 * exp(-r * r * 9.0) - 0.3 * smoothstep(0.35, 1.0, r));
  float wave = sin(a * 2.0 + r * 7.0 - uSwirl) * 0.05 * uFunnel * smoothstep(0.05, 0.5, r);
  return (dip + wave) * 0.6 + dot(uLean, p);
}
void main() {
  vP = position.xz;
  vec3 p = vec3(position.x * uSpan, 0.0, position.z * uSpan);
  p.y = heightAt(vP) * uSpan;
  float e = 0.02;
  float hx = heightAt(vP + vec2(e, 0.0)) - heightAt(vP - vec2(e, 0.0));
  float hz = heightAt(vP + vec2(0.0, e)) - heightAt(vP - vec2(0.0, e));
  vNv = normalize(normalMatrix * normalize(vec3(-hx, 2.0 * e, -hz)));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const BROTH_FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform float uFunnel;
uniform float uSwirl;
uniform float uFroth;
uniform vec3 uKeyV;
uniform vec3 uMatcha;
uniform vec3 uDeep;
varying vec2 vP;
varying vec3 vNv;
varying vec3 vPv;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  gather(gl_FragCoord.xy);
  float r = length(vP);
  float a = atan(vP.y, vP.x);
  // streaks are drawn out along the turning
  float tw = a + uSwirl * mix(1.0, 0.45, r) + (1.0 - r) * (1.0 + uFunnel * 5.0);
  vec2 q = vec2(cos(tw), sin(tw)) * r;
  float streak = n2(vec2(tw * 2.2 + 40.0, r * 11.0)) * 0.6 + n2(q * 9.0 + 7.0) * 0.4;
  float bubbles = step(0.72, n2(q * 34.0)) * (0.4 + 0.6 * n2(q * 6.0));
  vec3 col = mix(uDeep, uMatcha, 0.55 + 0.45 * streak);
  col = mix(col, vec3(0.88, 0.94, 0.72), clamp(uFroth * (0.18 + 0.5 * smoothstep(0.45, 0.8, streak) + 0.35 * bubbles), 0.0, 0.75));
  vec3 n = normalize(vNv);
  float k = 0.5 + 0.5 * dot(n, uKeyV);
  col *= 0.62 + 0.55 * k;
  vec3 h = normalize(uKeyV + normalize(-vPv));
  col += pow(max(dot(n, h), 0.0), 60.0) * 0.35;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export interface Broth {
  mesh: THREE.Mesh;
  u: {
    /** how deep the whirlpool is, 0..1 */
    uFunnel: { value: number };
    /** how far it has turned (rad) */
    uSwirl: { value: number };
    /** its radius (m, in the bowl's frame) */
    uSpan: { value: number };
    uFroth: { value: number };
    uLean: { value: THREE.Vector2 };
    uAppear: { value: number };
  };
}

/** the tea in the bowl, drawn on a unit disc */
export function createBroth(disc: THREE.Mesh): Broth {
  const u: Broth['u'] = {
    uFunnel: { value: 0 },
    uSwirl: { value: 0 },
    uSpan: { value: 0.2 },
    uFroth: { value: 1 },
    uLean: { value: new THREE.Vector2() },
    uAppear: { value: 1 },
  };
  disc.material = new THREE.ShaderMaterial({
    name: 'stage:broth',
    uniforms: {
      ...envUniforms(),
      ...u,
      uKeyV: SHARED.uKeyV,
      uMatcha: { value: new THREE.Color(COLORS.matcha.d.value) },
      uDeep: { value: new THREE.Color('#557F38') },
    },
    vertexShader: BROTH_VERT,
    fragmentShader: BROTH_FRAG,
    side: THREE.DoubleSide,
  });
  disc.frustumCulled = false;
  return { mesh: disc, u };
}
