import * as THREE from 'three';
import { SHARED, ENV_GLSL, GATHER_GLSL, COLORS, envUniforms } from '../shared';

/**
 * Two plain materials beside the drawn ones (ink.ts): a solid surface for what
 * is pressed or carries weight (rubber, steel, buttons, nameplates), and an
 * outline of constant width on the screen for thin things that would be lost
 * on a page of their own colour.
 */

const HULL_VERT = /* glsl */ `
attribute vec3 outlineNormal;
uniform float uPx;
uniform vec2 uRes;
uniform float uWidth;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec2 d = (projectionMatrix * vec4(normalize(normalMatrix * outlineNormal), 0.0)).xy;
  float l = length(d);
  if (l > 1e-5) clip.xy += d / l * (uWidth * uPx * 2.0 / uRes) * clip.w;
  gl_Position = clip;
}
`;

const HULL_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uInkD;
uniform vec3 uInkL;
void main() {
  gl_FragColor = vec4(mix(uInkD, uInkL, envAt(gl_FragCoord.xy)), 1.0);
  #include <colorspace_fragment>
}
`;

export function createHullMaterial(width: number) {
  return new THREE.ShaderMaterial({
    name: 'stage:hull',
    uniforms: {
      ...envUniforms(),
      uInkD: COLORS.ink.d,
      uInkL: COLORS.ink.l,
      uPx: SHARED.uPx,
      uRes: SHARED.uRes,
      uWidth: { value: width },
    },
    vertexShader: HULL_VERT,
    fragmentShader: HULL_FRAG,
    side: THREE.BackSide,
  });
}

/**
 * Average the normals of coincident vertices (to 0.1 mm) so a hull doesn't
 * split at hard edges. Positions are welded through a numeric hash.
 */
export function addOutlineNormals(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  if (!pos || !nrm || geo.getAttribute('outlineNormal')) return;
  const n = pos.count;
  const q = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    q[i * 3] = Math.round(pos.getX(i) * 1e4);
    q[i * 3 + 1] = Math.round(pos.getY(i) * 1e4);
    q[i * 3 + 2] = Math.round(pos.getZ(i) * 1e4);
  }
  const group = new Int32Array(n);
  const slots = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    for (;;) {
      const j = slots.get(h);
      if (j === undefined) {
        slots.set(h, i);
        group[i] = i;
        break;
      }
      if (q[j * 3] === x && q[j * 3 + 1] === y && q[j * 3 + 2] === z) {
        group[i] = j;
        break;
      }
      h = (h + 1) >>> 0;
    }
  }
  const acc = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const g = group[i] * 3;
    acc[g] += nrm.getX(i);
    acc[g + 1] += nrm.getY(i);
    acc[g + 2] += nrm.getZ(i);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const g = group[i] * 3;
    const l = Math.hypot(acc[g], acc[g + 1], acc[g + 2]) || 1;
    out[i * 3] = acc[g] / l;
    out[i * 3 + 1] = acc[g + 1] / l;
    out[i * 3 + 2] = acc[g + 2] / l;
  }
  geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
}

const SOLID_VERT = /* glsl */ `
#ifdef USE_BAKED
attribute vec4 color;
varying vec2 vBaked;
#endif
#ifdef PAINTED
flat varying int vPaint;
#endif
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPv;
void main() {
  #ifdef USE_BAKED
  vBaked = color.rg;
  #endif
  #ifdef PAINTED
  // which paint a detail has (kit.py): 0 is the mesh's own colour
  vPaint = int((1.0 - color.a) * 8.0 + 0.5);
  #endif
  vNv = normalize(normalMatrix * normal);
  vNo = normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const SOLID_FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform vec3 uFaceD;
uniform vec3 uFaceL;
uniform vec3 uSideD;
uniform vec3 uSideL;
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform float uOpacity;
uniform float uSpec;
uniform float uTint;
uniform vec3 uTintColor;
uniform float uDepth;
#ifdef USE_BAKED
varying vec2 vBaked;
#endif
#ifdef PAINTED
uniform vec3 uPaintD[PAINTED];
uniform vec3 uPaintL[PAINTED];
flat varying int vPaint;
#endif
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPv;
void main() {
  gather(gl_FragCoord.xy);
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  // what points forward (in the object's own frame) takes the face colour, the rest the side colour
  float facing = smoothstep(0.55, 0.92, normalize(vNo).z);
  vec3 face = mix(uFaceD, uFaceL, th);
  vec3 side = mix(uSideD, uSideL, th);
  vec3 base = mix(side, face, facing);
  float tint = uTint;
  #ifdef PAINTED
  if (vPaint > 0) {
    base = mix(uPaintD[vPaint - 1], uPaintL[vPaint - 1], th);
    tint = 0.0;
  }
  #endif
  #ifdef USE_BAKED
  // the painted tone darkens a detail, as strongly as the eye would expect rather than linearly
  base *= vBaked.g * vBaked.g;
  #endif
  base = mix(base, uTintColor, tint);
  float k = max(dot(n, uKeyV), 0.0);
  float f = max(dot(n, uFillV), 0.0);
  float light = 0.62 + 0.42 * k + 0.12 * f;
  #ifdef USE_BAKED
  light = mix(light, 0.36 + 0.66 * k + 0.2 * f, uDepth) * mix(1.0, vBaked.r, 0.85);
  #endif
  vec3 h = normalize(uKeyV + v);
  float spec = pow(max(dot(n, h), 0.0), 40.0) * uSpec;
  gl_FragColor = vec4(base * light + spec, uOpacity);
  #include <colorspace_fragment>
}
`;

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

/** every colour on a dark page and on a light one */
export interface SolidOpts {
  face: Pair;
  side: Pair;
  spec?: number;
  /** the mesh carries baked occlusion and tone in its vertex colours (assets-src/blender/stage/kit.py) */
  baked?: boolean;
  /** the colours of details that have a paint of their own */
  paints?: Pair[];
  /** 0..1: how deep the shading goes on a baked mesh */
  depth?: number;
}

export function createSolidMaterial(o: SolidOpts) {
  const uniforms: Record<string, THREE.IUniform> = {
    ...envUniforms(),
    uFaceD: { value: new THREE.Color(o.face[0]) },
    uFaceL: { value: new THREE.Color(o.face[1]) },
    uSideD: { value: new THREE.Color(o.side[0]) },
    uSideL: { value: new THREE.Color(o.side[1]) },
    uKeyV: SHARED.uKeyV,
    uFillV: SHARED.uFillV,
    uOpacity: { value: 1 },
    uSpec: { value: o.spec ?? 0.06 },
    uTint: { value: 0 },
    uTintColor: { value: new THREE.Color('#1FA866') },
    uAppear: { value: 1 },
    uDepth: { value: o.depth ?? 0.6 },
  };
  const defines: Record<string, string> = {};
  if (o.baked) defines.USE_BAKED = '';
  if (o.paints) {
    uniforms.uPaintD = { value: o.paints.map((p) => new THREE.Color(p[0])) };
    uniforms.uPaintL = { value: o.paints.map((p) => new THREE.Color(p[1])) };
    defines.PAINTED = String(o.paints.length);
  }
  return new THREE.ShaderMaterial({ name: 'stage:solid', uniforms, defines, vertexShader: SOLID_VERT, fragmentShader: SOLID_FRAG });
}
