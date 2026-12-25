import * as THREE from 'three';
import { ENV_GLSL, SHARED, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from './ink';
import { WOOL_GLSL, type Pair } from './felt';

/**
 * Satin stitch: threads laid side by side across a line, as lettering is
 * embroidered. The mesh's texture coordinates say where a place is: how far
 * along the line (m), and across it (-1..1). Thread shines along its length,
 * so the light runs over the letters when they or the viewer move.
 */

const VERT = /* glsl */ `
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
varying vec2 vAt;
void main() {
  vAt = uv;
  vRest = position;
  vec3 n = normal;
  // the ends of the threads: the edge of a line is never quite straight
  float e = abs(uv.y);
  vec3 p = position + n * 0.0012 * sin(uv.x * 900.0) * (1.0 - e) ;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNv = normalMatrix * n;
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
${WOOL_GLSL}
uniform vec3 uHiD;
uniform vec3 uHiL;
uniform vec3 uLoD;
uniform vec3 uLoL;
uniform float uPitch;
uniform float uAppear;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
varying vec2 vAt;
void main() {
  if (uAppear < 1.0 && grainOf(vRest) > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  // which way the threads run, and which way they lie side by side
  vec3 dx = dFdx(vPv), dy = dFdy(vPv);
  vec2 ax = dFdx(vAt), ay = dFdy(vAt);
  float turn = ax.x * ay.y - ay.x * ax.y;
  vec3 thread = normalize((dy * ax.x - dx * ay.x) * sign(turn) + 1e-6);
  vec3 beside = normalize((dx * ay.y - dy * ax.y) * sign(turn) + 1e-6);
  float w = vAt.x / uPitch + vAt.y * 1.1;
  float k = 1.0 - smoothstep(0.35, 0.9, fwidth(w));
  float s = fract(w) * 2.0 - 1.0;
  // each thread is round
  vec3 b = normalize(n + beside * s * 0.75 * k);
  float lit = woolLight(b, 1.0) - 0.2 * k * smoothstep(0.7, 1.0, abs(s));
  lit -= 0.22 * smoothstep(0.75, 1.0, abs(vAt.y));
  float t = dot(thread, normalize(uSunV + v));
  float shine = pow(sqrt(max(0.0, 1.0 - t * t)), 26.0);
  vec3 hi = mix(uHiD, uHiL, th);
  vec3 col = mix(mix(uLoD, uLoL, th), hi, clamp(lit * 1.12, 0.0, 1.0));
  col += hi * shine * 0.2;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** `pitch`: from one thread to the next (m) */
export function createEmbroidery(o: { light: Pair; dark: Pair; pitch?: number }) {
  const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
  return new THREE.ShaderMaterial({
    name: 'stage:embroidery',
    uniforms: {
      ...envUniforms(),
      ...grainUniforms(),
      uHiD: color(o.light[0]),
      uHiL: color(o.light[1]),
      uLoD: color(o.dark[0]),
      uLoL: color(o.dark[1]),
      uSunV: SHARED.uSunV,
      uFillV: SHARED.uFillV,
      uRimV: SHARED.uRimV,
      uPitch: { value: o.pitch ?? 0.0062 },
      uAppear: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}
