import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from './ink';

/**
 * An eye: a glossy dark glass bead that can change its shape. Open it is
 * round, with a large and a small light in it. A flat lid can come down over
 * it (it concentrates), it can shut to a thin line (a blink), and it can bend
 * to a crescent (it laughs).
 *
 * uOpen: how high it stands (1 round, 0 a line). uLid: how far the lid has come
 * down, uSlope: how much further on the inside. uArch: 1 a crescent.
 */

const SHAPE = /* glsl */ `
uniform vec3 uHalf;
uniform float uOpen;
uniform float uArch;
uniform float uLid;
uniform float uSlope;
uniform float uSide;
// where a point of the round bead goes (in half sizes), and the lid's edge over it
float lidAt(float x) { return mix(1.7, 0.02, uLid) + uSlope * x * uSide; }
vec2 shaped(vec2 q) {
  float y = q.y * mix(max(0.085, uOpen), 0.27, uArch);
  y += uArch * (0.42 - 0.86 * q.x * q.x);
  float lid = lidAt(q.x);
  // a soft edge, so the bead bulges a little under the lid
  y = lid - log(1.0 + exp(clamp((lid - y) * 9.0, -30.0, 30.0))) / 9.0;
  return vec2(q.x * mix(1.0, 1.08, uArch), y);
}
`;

const VERT = /* glsl */ `
${SHAPE}
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
varying vec2 vQ;
void main() {
  vec3 q = position / uHalf;
  vec2 s = shaped(q.xy);
  vRest = position;
  vQ = s;
  // flatter where it is thin
  float low = clamp((0.3 + 0.7 * max(uOpen, 0.0)) * (1.0 - 0.45 * uArch), 0.3, 1.0);
  vec3 p = vec3(s, q.z * low) * uHalf;
  vec3 n = normalize(q / uHalf * vec3(1.0, 1.0 / max(0.35, uOpen), 1.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNv = normalMatrix * n;
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
${SHAPE}
uniform vec3 uSunV;
uniform float uAppear;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
varying vec2 vQ;
float spot(vec2 c, vec2 r) {
  float d = length((vQ - c) / r);
  return 1.0 - smoothstep(0.86, 1.06, d);
}
void main() {
  if (uAppear < 1.0 && grainOf(vRest * 3.0) > uAppear * 1.02 - 0.01) discard;
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  float turned = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  // black glass: a little brown where light comes through at the foot, a little of the room at the rim
  vec3 col = mix(vec3(0.0055, 0.0042, 0.0036), vec3(0.052, 0.03, 0.02), smoothstep(0.05, -0.95, vQ.y) * (1.0 - uArch));
  col += vec3(0.05, 0.046, 0.042) * pow(turned, 3.0);
  // the lights: they stay under the lid, and go out when it is nearly shut or laughs
  float there = smoothstep(0.34, 0.66, uOpen) * (1.0 - smoothstep(0.25, 0.6, uArch));
  float top = min(0.4, lidAt(-0.3) - 0.36);
  float light = max(spot(vec2(-0.3, top), vec2(0.27, 0.27)), 0.75 * spot(vec2(0.3, -0.42), vec2(0.115, 0.115)));
  col = mix(col, vec3(1.0, 0.985, 0.96), light * there);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createBead(own: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    name: 'stage:bead',
    uniforms: { ...envUniforms(), ...grainUniforms(), uSunV: SHARED.uSunV, uAppear: { value: 1 }, ...own },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}
