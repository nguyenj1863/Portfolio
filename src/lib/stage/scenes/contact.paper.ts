import * as THREE from 'three';
import { ENV_GLSL, GATHER_GLSL, SHARED, colorUniforms, envUniforms } from '../shared';
import { Sheet } from '../stipple/sheet';
import { RECEIPT } from '@/content/receipt';
import { STAMP } from './contact.prints';
import { smooth, win } from './motion';

/**
 * One receipt. It is a strip that only bends the way paper does: along its
 * length it follows a curve given by its curvature (straight up out of the
 * printer, curled where it is free, flat when it is read), and where somebody
 * pulls it, it rolls over a cylinder. Its length and width never change.
 */

/** what it measures on the stage (m) */
export const PW = 0.61;
export const PH = (PW * RECEIPT.h) / RECEIPT.w;
const NX = 14;
const NY = 58;
const DS = PH / NY;
/** curvatures are given for a paper half a metre wide */
const PER = 0.5 / PW;

export interface Bend {
  /** how far from its lower edge it comes out of the slot (m); below that it goes straight down */
  from: number;
  /** its direction there (rad): a quarter turn is straight up, less leans toward the viewer */
  lean: number;
  /** its curvature all along, and what is added toward the free end (away from the viewer) */
  curl: number;
  tip: number;
  /** a wave that runs along it: how strong, and where it is (rad) */
  wave: number;
  phase: number;
  /** how far its free end is turned about its length (rad) */
  twist: number;
  /** it is hollow across, like a gutter */
  cup: number;
  /** it is rolled over toward the viewer on this side of its middle (a curvature, as a vector across it) */
  rollX: number;
  rollY: number;
}

export const FLAT: Readonly<Bend> = { from: 0, lean: Math.PI / 2, curl: 0, tip: 0, wave: 0, phase: 0, twist: 0, cup: 0, rollX: 0, rollY: 0 };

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
      col *= mix(vec3(1.0), vec3(0.42, 0.95, 0.66), in1 * in2 * (0.86 + 0.14 * sin(q.y * 1.9)));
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
      uStampSize: { value: new THREE.Vector2(STAMP.w, STAMP.h) },
      uStampK: { value: 0 },
      uGreen: { value: new THREE.Color('#10a05c') },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    transparent: true,
  });

/** where its middle is and how far it leans back there, in the frame of the slot (x across, y up, z to the viewer) */
export interface Mid {
  y: number;
  z: number;
  /** about x (rad): 0 upright */
  pitch: number;
}

const TH = new Float64Array(NY + 1);
const CY = new Float64Array(NY + 1);
const CZ = new Float64Array(NY + 1);

export class Paper {
  readonly sheet: Sheet;
  readonly u: Record<string, THREE.IUniform>;
  readonly mid: Mid = { y: 0, z: 0, pitch: 0 };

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

  /** the curve it follows, from the slot; `mid` is where its middle then is */
  bend(b: Bend) {
    const free = Math.max(0.02, PH - b.from);
    const at = (s: number) => {
      const k = (s - b.from) / free;
      return (b.curl + b.tip * smooth(win(k, 0.5, 1)) + b.wave * Math.sin(k * 7 - b.phase) * k) * PER;
    };
    let y = 0;
    let z = 0;
    let th = b.lean;
    let s = b.from;
    for (let j = 0; j <= NY; j++) {
      const to = j * DS;
      if (to <= b.from) {
        TH[j] = b.lean;
        CY[j] = (to - b.from) * Math.sin(b.lean);
        CZ[j] = (to - b.from) * Math.cos(b.lean);
        continue;
      }
      const step = to - s;
      const half = th + at(s + step / 4) * (step / 2);
      y += Math.sin(half) * step;
      z += Math.cos(half) * step;
      th += at(s + step / 2) * step;
      s = to;
      TH[j] = th;
      CY[j] = y;
      CZ[j] = z;
    }
    const m = NY / 2;
    const [ym, zm, tm] = [CY[m], CZ[m], TH[m]];
    this.mid.y = ym;
    this.mid.z = zm;
    this.mid.pitch = Math.PI / 2 - tm;
    // seen from its middle, where it runs straight up
    const d = Math.PI / 2 - tm;
    const c = Math.cos(d);
    const sn = Math.sin(d);
    for (let j = 0; j <= NY; j++) {
      const dy = CY[j] - ym;
      const dz = CZ[j] - zm;
      CY[j] = dz * sn + dy * c;
      CZ[j] = dz * c - dy * sn;
      TH[j] += d;
    }
    const roll = Math.hypot(b.rollX, b.rollY);
    const kx = roll > 1e-3 ? b.rollX / roll : 0;
    const ky = roll > 1e-3 ? b.rollY / roll : 0;
    const k = roll * PER;
    this.sheet.bend((x, up, out) => {
      let off = 0;
      let v = up;
      const t = x * kx + up * ky;
      if (k > 1e-3 && t > 0) {
        const a = Math.min(t * k, 2.8);
        const along = Math.sin(a) / k + (t - a / k) * Math.cos(a);
        off = (1 - Math.cos(a)) / k + (t - a / k) * Math.sin(a);
        x += kx * (along - t);
        v += ky * (along - t);
      }
      off += b.cup * PER * x * x * 0.5;
      const f = Math.max(0, Math.min(NY, (v + PH / 2) / DS));
      const j = Math.min(NY - 1, Math.floor(f));
      const r = f - j;
      const th = TH[j] + (TH[j + 1] - TH[j]) * r;
      const tw = b.twist * smooth(win(v + PH / 2, b.from, PH));
      off += x * Math.sin(tw);
      x *= Math.cos(tw);
      const past = v - (f * DS - PH / 2);
      out.set(x, CY[j] + (CY[j + 1] - CY[j]) * r + Math.sin(th) * past - Math.cos(th) * off, CZ[j] + (CZ[j + 1] - CZ[j]) * r + Math.cos(th) * past + Math.sin(th) * off);
    });
    this.u.uFrom.value = b.from / PH;
  }

  dispose() {
    this.sheet.dispose();
  }
}
