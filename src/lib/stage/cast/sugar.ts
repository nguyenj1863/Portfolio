import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from '../stipple/ink';

/**
 * Burnt sugar on a crème brûlée: gold at the wall, amber, and almost black
 * where the flame stayed longest, under the shine of something hard and a
 * little uneven. What comes near it from above throws a soft shadow on it.
 */

const VERT = /* glsl */ `
attribute vec4 color;
varying vec3 vP;
varying vec3 vNv;
varying vec3 vPv;
varying float vAo;
void main() {
  vP = position;
  vAo = color.r;
  vNv = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
uniform vec3 uSunV;
uniform vec3 uGold;
uniform vec3 uAmber;
uniform vec3 uBrown;
uniform vec3 uBurnt;
uniform float uR;
uniform vec4 uOver;
uniform float uAppear;
varying vec3 vP;
varying vec3 vNv;
varying vec3 vPv;
varying float vAo;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloud(vec2 p) { return n2(p) * 0.55 + n2(p * 2.1 + 7.3) * 0.3 + n2(p * 4.3 + 1.7) * 0.15; }
void main() {
  float t = grainOf(vP);
  if (uAppear < 1.0 && t > uAppear * 1.02 - 0.01) discard;
  // (everything below is for a dish of 0.592 m)
  vec2 p = vP.xz / uR * 0.592;
  float r = length(vP.xz) / uR;
  float c = cloud(p * 7.0 + 3.0);
  float fine = cloud(p * 18.0);
  float d = length((p - vec2(0.1, 0.16)) * vec2(0.8, 1.05)) / 0.44 + (c - 0.5) * 0.95;
  float burn = 1.0 - smoothstep(0.3, 1.02, d);
  float spot = smoothstep(0.6, 0.72, n2(p * 22.0 + 4.0) * 0.7 + n2(p * 11.0) * 0.3) * smoothstep(0.55, 0.93, r + (c - 0.5) * 0.35);
  vec3 col = mix(uGold, uAmber, smoothstep(0.12, 0.62, burn * 0.8 + c * 0.55 + (1.0 - r) * 0.15));
  col = mix(col, uBrown, smoothstep(0.35, 0.95, burn + (fine - 0.5) * 0.5) * 0.85);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  // bubbles that set hard
  vec2 e = vec2(0.006, 0.0);
  float b0 = n2(p * 28.0) + 0.6 * n2(p * 14.0 + 2.0);
  vec2 slope = vec2(n2((p + e) * 28.0) + 0.6 * n2((p + e) * 14.0 + 2.0) - b0, n2((p + e.yx) * 28.0) + 0.6 * n2((p + e.yx) * 14.0 + 2.0) - b0);
  vec3 bump = normalize(n - (mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y)) * 1.1);
  float key = clamp((dot(bump, uSunV) + 0.3) / 1.3, 0.0, 1.0);
  // what hangs over it: xz, how wide its shadow is, how dark
  float over = uOver.w * (1.0 - smoothstep(0.2, 1.0, length(vP.xz - uOver.xy) / uOver.z));
  float shade = clamp(burn * burn * 0.7 + spot * 0.75 + (1.0 - vAo) * 0.9 + (0.62 - key) * 0.5, 0.0, 1.0);
  col = mix(col * (0.86 + 0.24 * key), uBurnt, shade * shade * 0.7 + 0.3 * inkedAt(shade * 0.97, t, vP));
  col *= 1.0 - 0.62 * over;
  vec3 h = normalize(uSunV + v);
  float glint = pow(max(dot(bump, h), 0.0), 60.0) * 0.6;
  // lying flat it mirrors what is behind it: a lamp up there, broken into glints by the bubbles
  float lamp = dot(reflect(-v, bump), normalize(vec3(-0.3, 0.52, -0.8)));
  glint = max(glint, smoothstep(0.955, 0.985, lamp) * 0.85);
  float sheen = smoothstep(0.6, 1.0, lamp) * 0.1;
  col += vec3(1.0, 0.9, 0.74) * (glint + sheen) * vAo * (1.0 - over);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createSugar(radius: number) {
  const color = (c: string) => ({ value: new THREE.Color(c) });
  return new THREE.ShaderMaterial({
    name: 'stage:sugar',
    uniforms: {
      ...envUniforms(),
      ...grainUniforms(),
      uSunV: SHARED.uSunV,
      uGold: color('#E0A94C'),
      uAmber: color('#C67F31'),
      uBrown: color('#81421A'),
      uBurnt: color('#24110A'),
      uR: { value: radius },
      uOver: { value: new THREE.Vector4(0, 0, 0.1, 0) },
      uAppear: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}
