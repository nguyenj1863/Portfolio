import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from '../stipple/ink';
import { Cracks, SUGAR_R } from './dessert.cracks.ts';

/**
 * Burnt sugar: gold at the wall, amber, and almost black where the flame
 * stayed longest. The darker places are drawn with the same dots as every
 * shadow on the site; over them lies the shine of something hard and a little
 * uneven. A tap leaves a few cracks, and after a while it flows shut again.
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
uniform vec3 uCustard;
uniform sampler2D uCracks;
uniform float uCrack;
uniform float uHeal;
uniform float uAppear;
uniform float uUnit;
uniform vec4 uOver;
varying vec3 vP;
varying vec3 vNv;
varying vec3 vPv;
varying float vAo;
#ifdef CUT
uniform vec4 uCut;
#endif

float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloud(vec2 p) { return n2(p) * 0.55 + n2(p * 2.1 + 7.3) * 0.3 + n2(p * 4.3 + 1.7) * 0.15; }

void main() {
  #ifdef CUT
  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;
  #endif
  float t = grainOf(vP * uUnit);
  if (uAppear < 1.0 && t > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec2 p = vP.xz;
  float r = length(p) / ${SUGAR_R.toFixed(3)};
  float c = cloud(p * 9.0 + 3.0);
  float fine = cloud(p * 26.0);
  // the flame stood in front of the cream, a little to one side
  float d = length((p - vec2(0.03, 0.2)) * vec2(0.8, 1.05)) / 0.44 + (c - 0.5) * 0.85;
  float burn = 1.0 - smoothstep(0.3, 1.02, d);
  // small scorched spots, most of them along the wall
  float spot = smoothstep(0.6, 0.72, n2(p * 34.0 + 4.0) * 0.7 + n2(p * 15.0) * 0.3) * smoothstep(0.55, 0.93, r + (c - 0.5) * 0.35);
  vec3 col = mix(uGold, uAmber, smoothstep(0.12, 0.62, burn * 0.8 + c * 0.55 + (1.0 - r) * 0.15));
  col = mix(col, uBrown, smoothstep(0.35, 0.95, burn + (fine - 0.5) * 0.5) * 0.85);

  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  // bubbles that set hard
  vec2 e = vec2(0.0035, 0.0);
  float b0 = n2(p * 46.0) + 0.6 * n2(p * 21.0 + 2.0);
  vec2 slope = vec2(n2((p + e) * 46.0) + 0.6 * n2((p + e) * 21.0 + 2.0) - b0, n2((p + e.yx) * 46.0) + 0.6 * n2((p + e.yx) * 21.0 + 2.0) - b0);
  vec3 bump = normalize(n - (mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y)) * 1.1);
  float key = clamp((dot(bump, uSunV) + 0.3) / 1.3, 0.0, 1.0);
  // what stands or hangs over it: where (xz), how wide its shadow is, how dark
  float over = uOver.w * (1.0 - smoothstep(0.15, 1.0, length(p - uOver.xy) / uOver.z));
  float shade = clamp(over * 0.55 + burn * burn * 0.92 + spot * 0.9 + (1.0 - vAo) * 1.05 + (0.62 - key) * 0.5, 0.0, 1.0);

  // cracks: r how close to one, g how far along it from where the spoon hit, b the piece's own tilt
  vec4 k = texture2D(uCracks, p / ${(SUGAR_R * 2).toFixed(3)} + 0.5);
  float there = smoothstep(k.g - 0.02, k.g + 0.05, uCrack * 1.05) * uHeal;
  col *= 1.0 + (k.b - 0.5) * 0.7 * there;
  float gap = smoothstep(0.5, 0.78, k.r) * there;
  float lip = smoothstep(0.16, 0.44, k.r) * (1.0 - gap) * there;

  col = mix(col * (0.86 + 0.24 * key), uBurnt, inkedAt(shade * 0.97, t, vP * uUnit));
  col *= 1.0 - 0.5 * over;
  // the pale custard shows between the pieces, whose edges are dark
  col = mix(col, uBurnt * 0.7, lip * 0.75);
  col = mix(col, uCustard, gap);

  // it shines: the window along it, and a glint on every bubble that faces the light
  vec3 h = normalize(uSunV + v);
  float glint = pow(max(dot(bump, h), 0.0), 60.0) * 0.6;
  // lying flat it mirrors what is behind it: a lamp up there, broken into glints by the bubbles
  vec3 ref = reflect(-v, bump);
  float lamp = dot(ref, normalize(vec3(-0.3, 0.52, -0.8)));
  glint = max(glint, smoothstep(0.962, 0.985, lamp) * 0.8);
  float sheen = smoothstep(0.6, 1.0, lamp) * 0.07;
  col += vec3(1.0, 0.9, 0.74) * (glint + sheen) * vAo * vAo * (1.0 - gap) * (1.0 - over);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** what a tap leaves behind, for the shader above (dessert.cracks.ts) */
export function crackTexture(c: Cracks) {
  const tex = new THREE.DataTexture(c.data, c.size, c.size, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createSugar(cracks: THREE.Texture | THREE.Vector2, unit: number) {
  if (!(cracks instanceof THREE.Texture)) {
    const one = new Cracks();
    one.star(cracks.x, cracks.y);
    one.work();
    cracks = crackTexture(one);
  }
  const color = (c: string) => ({ value: new THREE.Color(c) });
  return new THREE.ShaderMaterial({
    name: 'stage:sugar',
    uniforms: {
      ...envUniforms(),
      ...grainUniforms(),
      uSunV: SHARED.uSunV,
      uGold: color('#D7A046'),
      uAmber: color('#BF7A2E'),
      uBrown: color('#7C3F16'),
      uBurnt: color('#24110A'),
      uCustard: color('#F3DFAE'),
      uCracks: { value: cracks },
      /** 0..1 how far they have run, and how open they still are */
      uCrack: { value: 0 },
      uHeal: { value: 1 },
      uAppear: { value: 1 },
      uUnit: { value: unit },
      uOver: { value: new THREE.Vector4(0, 0, 0.1, 0) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}
