import * as THREE from 'three';
import { ENV_GLSL, GATHER_GLSL, SHARED, colorUniforms, envUniforms } from '../shared';

/**
 * Things light goes through: the tumbler, and the ice in it.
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
  // on paper the light has to be put back as white over the drawn edge
  float a = clamp(0.02 + edge * mix(0.62, 0.78, th) * mix(1.0, 0.55, uFar) + light * mix(0.9, 0.85, th), 0.0, 1.0);
  vec3 col = mix(mix(uInkD, uInkL, th), vec3(1.0), clamp(light * 1.4 * th + light * (1.0 - th), 0.0, 1.0));
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

/** `half`: half the size of an ice cube (its edges are worn) */
function material(far: boolean, half?: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    name: 'stage:glass',
    uniforms: {
      ...envUniforms(),
      ...colorUniforms('ink').uniforms,
      uAppear: { value: 1 },
      uIce: { value: half ? 1 : 0 },
      uHalf: { value: half ?? new THREE.Vector3(1, 1, 1) },
      uFar: { value: far ? 1 : 0 },
    },
    defines: half ? { ICE: '' } : {},
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: far ? THREE.BackSide : THREE.FrontSide,
  });
}

/** turn a closed mesh into glass, or into a cube of ice; returns its materials */
export function glassMesh(mesh: THREE.Mesh, half?: THREE.Vector3) {
  const [near, back] = [material(false, half), material(true, half)];
  mesh.material = near;
  mesh.renderOrder = 6;
  const far = new THREE.Mesh(mesh.geometry, back);
  far.name = `${mesh.name}:far`;
  far.renderOrder = 3;
  mesh.add(far);
  return [near, back];
}

// ---------------------------------------------------------------------------
// The drink
// ---------------------------------------------------------------------------

/**
 * Milk and matcha are one liquid whose make-up is a field: `matchaAt(p)` says
 * how green it is at a point of the glass. The body is drawn as the wall of
 * the liquid, cut off at its surface, which leans; ice inside it is found by
 * following the line of sight a short way in, so a cube fades into the drink
 * with depth instead of being hidden by it.
 */
export const DRINK_ICE = 5;

const DRINK_GLSL = /* glsl */ `
uniform float uLevel;
uniform vec2 uLean;
uniform float uFlow;
uniform float uTea;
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

/** the height of the surface over a point of the glass's floor */
float surfaceAt(vec2 xz) {
  return uLevel + dot(uLean, xz);
}

float matchaAt(vec3 p) {
  float a = uFlow * 0.22 + p.y * 2.4;
  float ca = cos(a), sa = sin(a);
  vec3 q = vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z);
  float n = dkNoise(q * vec3(8.5, 4.2, 8.5) + vec3(0.0, uFlow * 0.07, 0.0)) * 0.62 + dkNoise(q * vec3(18.0, 9.0, 18.0) + 3.1) * 0.3 - 0.46;
  float ang = atan(q.z, q.x);
  float streak = pow(0.5 + 0.5 * sin(ang * 5.0 + p.y * 9.0 + n * 6.0), 4.0);
  // matcha over milk, running down into it, and green all over at the top
  float layer = smoothstep(0.345, 0.48, p.y + n * 0.24 + streak * 0.2);
  float film = 1.0 - smoothstep(0.0, 0.05, uLevel - p.y);
  return max(uTea, max(layer, film));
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
    vNg = normalize(vec3(-uLean.x, 1.0, -uLean.y));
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
    /** how far the marbling has drifted */
    uFlow: { value: number };
    /** 1: matcha through and through */
    uTea: { value: number };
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
    uFlow: { value: 0 },
    uTea: { value: 0 },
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
        uKeyV: SHARED.uKeyV,
        uTop: { value: top ? 1 : 0 },
        uMilk: { value: new THREE.Color('#F1F0E6') },
        uMatcha: { value: new THREE.Color('#9BC36C') },
        uDeep: { value: new THREE.Color('#5E8C3F') },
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
