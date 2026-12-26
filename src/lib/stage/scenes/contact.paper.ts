import * as THREE from 'three';
import { ENV_GLSL, GATHER_GLSL, SHARED, colorUniforms, envUniforms } from '../shared';
import { TECH_ACTIVE } from '../palette';
import { Sheet } from '../stipple/sheet';
import { RECEIPT } from '@/content/receipt';
import { STAMP } from './contact.prints';
import { NX, NY, PH, PW, Strip, type Bend } from './contact.strip.ts';

/** One receipt as it is drawn: thermal paper, printed, torn off along the teeth of the bar. How it bends is in contact.strip.ts. */

const FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform sampler2D uStamp;
uniform vec2 uSize;
uniform float uFrom;
uniform float uTaken;
uniform float uLine;
uniform float uShade;
uniform float uFade;
uniform float uPx;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uKeyV;
uniform vec4 uSpot;
uniform float uSpotK;
uniform vec3 uStampAt;
uniform vec2 uStampSize;
uniform float uStampK;
uniform vec3 uGreen;
varying vec2 vUv;
varying vec3 vNv;
varying vec3 vPv;

void main() {
  gather(gl_FragCoord.xy);
  // what is still in the printer
  if (vUv.y < uFrom) discard;
  // the receipt's own measure, from its upper left corner
  vec2 q = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  // both ends were torn off along the teeth of the bar, so one fits the other
  float tooth = abs(fract(q.x / 9.5238) - 0.5) * 9.0;
  float ends = min(q.y - tooth, mix(100.0, uSize.y - q.y - 4.5 + tooth, uTaken));
  float aa = max(fwidth(ends), 1e-4);
  float a = clamp(ends / aa + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;

  vec3 n = normalize(vNv);
  bool back = !gl_FrontFacing;
  if (back) n = -n;
  vec3 col = back ? texture2D(uBack, vec2(1.0 - vUv.x, vUv.y), -0.6).rgb : texture2D(uFront, vUv, -0.6).rgb;

  if (!back) {
    if (uSpotK > 0.0) {
      // a marker goes over the line that is pointed at
      vec2 h = (q - uSpot.xy) / uSpot.zw;
      float shake = sin(q.x * 0.071) * 0.035 + sin(q.x * 0.23 + 1.3) * 0.02;
      float in1 = smoothstep(-0.015, 0.012, h.x) * (1.0 - smoothstep(uSpotK - 0.02, uSpotK + 0.008, h.x));
      float in2 = smoothstep(0.03, 0.1, h.y + shake) * (1.0 - smoothstep(0.9, 0.97, h.y + shake));
      col *= mix(vec3(1.0), vec3(0.62, 0.81, 0.7), in1 * in2 * (0.92 + 0.08 * sin(q.y * 1.9)));
    }
    if (uStampK > 0.0) {
      // it comes down out of the air: large and faint, then all there
      float c = cos(uStampAt.z), s = sin(uStampAt.z);
      vec2 d = mat2(c, s, -s, c) * (q - uStampAt.xy) / mix(2.1, 1.0, uStampK);
      vec2 st = d / uStampSize + 0.5;
      // (looked up everywhere: next to a branch the texture's size on the screen is not known)
      float ink = texture2D(uStamp, vec2(st.x, 1.0 - st.y), -0.4).a * uStampK * uStampK * 0.92;
      vec2 on = step(vec2(0.0), st) * step(st, vec2(1.0));
      col *= mix(vec3(1.0), uGreen, ink * on.x * on.y);
    }
  }

  float k = 0.5 + 0.5 * dot(n, uKeyV);
  col *= mix(1.0, 0.6 + 0.5 * k, uShade);
  // thermal paper has a faint sheen
  vec3 v = normalize(-vPv);
  col += pow(max(dot(n, normalize(uKeyV + v)), 0.0), 26.0) * 0.05 * uShade;
  // darker where it dives into the slot
  col *= mix(1.0, 0.7 + 0.3 * smoothstep(0.0, 0.05, vUv.y - uFrom), step(0.0001, uFrom));
  col *= mix(0.93, 1.0, envAt(gl_FragCoord.xy));

  // its outline: as wide on the screen as everybody else's
  float side = min(q.x, uSize.x - q.x) / max(fwidth(q.x), 1e-4);
  float rim = 1.0 - smoothstep(0.7 * uPx, 0.7 * uPx + 1.0, min(side, ends / aa));
  col = mix(col, mix(uInkD, uInkL, envAt(gl_FragCoord.xy)), rim * uLine);
  gl_FragColor = vec4(col, a * uFade);
  #include <colorspace_fragment>
}
`;

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  vUv = uv;
  vNv = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export interface Prints {
  front: THREE.Texture;
  back: THREE.Texture;
  stamp: THREE.Texture;
}

const material = (p: Prints) =>
  new THREE.ShaderMaterial({
    name: 'stage:receipt',
    uniforms: {
      ...envUniforms(),
      ...(({ uInkD, uInkL }) => ({ uInkD, uInkL }))(colorUniforms('ink').uniforms as Record<string, THREE.IUniform>),
      uPx: SHARED.uPx,
      uKeyV: SHARED.uKeyV,
      uFront: { value: p.front },
      uBack: { value: p.back },
      uStamp: { value: p.stamp },
      uSize: { value: new THREE.Vector2(RECEIPT.w, RECEIPT.h) },
      uFrom: { value: 0 },
      uTaken: { value: 0 },
      uLine: { value: 0.8 },
      uShade: { value: 1 },
      uFade: { value: 1 },
      uAppear: { value: 1 },
      uSpot: { value: new THREE.Vector4(0, 0, 1, 1) },
      uSpotK: { value: 0 },
      uStampAt: { value: new THREE.Vector3(196, 424, -0.16) },
      uStampSize: { value: new THREE.Vector2(STAMP.w, STAMP.h).multiplyScalar(0.76) },
      uStampK: { value: 0 },
      uGreen: { value: new THREE.Color(TECH_ACTIVE) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    transparent: true,
  });

export class Paper {
  readonly sheet: Sheet;
  readonly strip = new Strip();
  readonly u: Record<string, THREE.IUniform>;

  constructor(prints: Prints) {
    const m = material(prints);
    this.u = m.uniforms;
    this.sheet = new Sheet(PW, PH, m, NX, NY);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }

  get mesh() {
    return this.sheet.mesh;
  }

  get mid() {
    return this.strip.mid;
  }

  bend(b: Bend) {
    this.strip.bend(b);
    this.sheet.bend(this.strip.at);
    this.u.uFrom.value = b.from / PH;
  }

  dispose() {
    this.sheet.dispose();
  }
}
