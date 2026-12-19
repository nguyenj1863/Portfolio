import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';
import { mulberry32 } from './stipple/sample';

/**
 * The opening formation: a dense knot of points that keeps changing shape
 * inside a faint sphere of dust, then collapses into one bright point. The
 * stage takes over from there and bursts the homepage's own surface points
 * out of that point (SHARED.uBurst), so the formation becomes the drink.
 *
 * Everything moves in the vertex shader from a handful of uniforms; the CPU
 * only advances time.
 */

const KNOT_VERT = /* glsl */ `
${ENV_GLSL}
attribute float aU;
attribute float aA;
attribute float aR;
attribute float aRank;
attribute float aHalo;
uniform float uT;
uniform float uContract;
uniform float uReveal;
uniform float uHaloReveal;
uniform float uScale;
uniform vec3 uCentre;
uniform float uPx;
uniform vec2 uRes;
uniform float uDot;
varying float vAlpha;
varying float vSize;
varying float vTheme;

const float TAU = 6.28318530718;

// a (2, 5) torus knot whose radii breathe and twist with time
vec3 knot(float u, float t) {
  float ph = u * TAU;
  float q = 5.0;
  float p = 2.0;
  float r = 0.42 + 0.1 * sin(3.0 * ph + t * 1.3) + 0.05 * sin(7.0 * ph - t * 0.9);
  float R = 1.0 + 0.09 * sin(2.0 * ph - t * 0.8);
  float tw = 0.35 * sin(t * 0.7 + ph * 2.0);
  float c = R + r * cos(q * ph + tw);
  return vec3(c * cos(p * ph), r * sin(q * ph + tw) * 1.15, c * sin(p * ph));
}

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

void main() {
  float t = uT;
  vec3 p;
  float vis;
  if (aHalo > 0.5) {
    // the dust sphere: points on a shell, drifting slowly
    vec3 d = normalize(vec3(cos(aU * TAU) * sqrt(1.0 - aA * aA), aA, sin(aU * TAU) * sqrt(1.0 - aA * aA)));
    p = rotY(t * 0.12) * d * (1.75 + 0.12 * aR);
    vis = step(aRank, uHaloReveal) * 0.42;
  } else {
    vec3 c = knot(aU, t);
    vec3 tng = normalize(knot(aU + 0.002, t) - c);
    vec3 nrm = normalize(cross(tng, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
    vec3 bin = cross(tng, nrm);
    // dense core, softer skin
    float rad = 0.17 * pow(aR, 0.7) * (1.0 + 0.25 * sin(aU * 40.0 + t * 3.0));
    p = c + (cos(aA * TAU) * nrm + sin(aA * TAU) * bin) * rad;
    vis = step(aRank, uReveal);
  }
  p = rotY(t * 0.55) * rotX(0.5 + 0.18 * sin(t * 0.6)) * p;
  // collapse: accelerating toward the centre, the tube first, the dust a beat later
  float k = aHalo > 0.5 ? clamp(uContract * 1.15, 0.0, 1.0) : uContract;
  p *= 1.0 - k;
  vec3 wp = uCentre + p * uScale;
  vec4 clip = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  gl_Position = clip;
  vTheme = envAt((clip.xy / clip.w * 0.5 + 0.5) * uRes);
  // nearer points are brighter: the formation reads as a volume
  float depth = (viewMatrix * vec4(wp, 1.0)).z;
  float dc = (viewMatrix * vec4(uCentre, 1.0)).z;
  float near = clamp((depth - dc) / (uScale * 2.0) + 0.5, 0.0, 1.0);
  // additive: where the tube crowds together it glows
  float a = vis * mix(0.16, 0.62, near) * (aHalo > 0.5 ? 0.9 : 1.0);
  float size = uDot * uPx * mix(0.75, 1.15, near) * (aHalo > 0.5 ? 0.8 : 1.0) * (1.0 + max(uContract, 0.0) * 0.6);
  if (size < 1.4) { a *= size * size / (1.4 * 1.4); size = 1.4; }
  vAlpha = a;
  vSize = size;
  gl_PointSize = a > 0.003 ? size + 1.0 : 0.0;
  if (a <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const KNOT_FRAG = /* glsl */ `
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform float uFade;
varying float vAlpha;
varying float vSize;
varying float vTheme;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vSize + 1.0);
  float a = clamp(vSize * 0.5 - d + 0.5, 0.0, 1.0) * vAlpha * uFade;
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(uInkD, uInkL, vTheme), a);
  #include <colorspace_fragment>
}
`;

/** the moments of the opening, in seconds from its start */
export const INTRO = {
  firstDots: 0.05,
  knot: 0.3,
  contract: 1.5,
  burst: 1.92,
  room: 2.3,
  letters: 2.35,
  pour: 2.45,
  reveal: 3.0,
  done: 3.8,
  /** the knot may wait this long past its cue for the homepage's models */
  maxHold: 1.4,
} as const;

export class IntroFormation {
  readonly points: THREE.Points;
  private readonly u: Record<string, THREE.IUniform>;

  constructor(centre: THREE.Vector3, scale = 0.42, count = 26000, halo = 7000) {
    const n = count + halo;
    const rnd = mulberry32(1863);
    const aU = new Float32Array(n);
    const aA = new Float32Array(n);
    const aR = new Float32Array(n);
    const aRank = new Float32Array(n);
    const aHalo = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const h = i >= count;
      aU[i] = rnd();
      aA[i] = h ? rnd() * 2 - 1 : rnd();
      aR[i] = rnd();
      aRank[i] = rnd();
      aHalo[i] = h ? 1 : 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    g.setAttribute('aA', new THREE.BufferAttribute(aA, 1));
    g.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
    g.setAttribute('aRank', new THREE.BufferAttribute(aRank, 1));
    g.setAttribute('aHalo', new THREE.BufferAttribute(aHalo, 1));
    const cu = colorUniforms('ink');
    this.u = {
      ...envUniforms(),
      ...cu.uniforms,
      uT: { value: 0 },
      uContract: { value: 0 },
      uReveal: { value: 0 },
      uHaloReveal: { value: 0 },
      uScale: { value: scale },
      uCentre: { value: centre.clone() },
      uFade: { value: 1 },
      uPx: SHARED.uPx,
      uRes: SHARED.uRes,
      uDot: SHARED.uDot,
    };
    const m = new THREE.ShaderMaterial({
      name: 'stage:intro',
      uniforms: this.u,
      vertexShader: KNOT_VERT,
      fragmentShader: KNOT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;

    // the flare at the moment of collapse: one soft sprite at the centre
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(centre.toArray()), 3));
    this.flareU = { uFlare: { value: 0 }, uPx: SHARED.uPx, uSize: { value: 260 } };
    const fm = new THREE.ShaderMaterial({
      name: 'stage:intro-flare',
      uniforms: { ...this.flareU, ...cu.uniforms, ...envUniforms() },
      vertexShader: /* glsl */ `
        uniform float uFlare;
        uniform float uPx;
        uniform float uSize;
        void main() {
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
          gl_PointSize = uSize * uPx * (0.35 + 0.65 * uFlare);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFlare;
        uniform vec3 uInkD;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float core = exp(-r * r * 38.0);
          float glow = exp(-r * r * 7.0) * 0.32;
          float a = (core + glow) * uFlare * (1.0 - smoothstep(0.85, 1.0, r));
          if (a < 0.003) discard;
          gl_FragColor = vec4(uInkD, a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.flare = new THREE.Points(fg, fm);
    this.flare.frustumCulled = false;
    this.flare.renderOrder = 11;
    this.points.add(this.flare);
  }

  private readonly flare: THREE.Points;
  private readonly flareU: { uFlare: { value: number }; uPx: { value: number }; uSize: { value: number } };

  /**
   * t: seconds since the intro began; contract: 0..1 collapse progress
   * (driven by the stage, which may hold it while the models load).
   */
  set(t: number, contract: number, flare = 0) {
    const u = this.u;
    u.uT.value = t;
    // a few dots first, then the whole knot, then the dust around it
    const seed = Math.min(1, Math.max(0, (t - INTRO.firstDots) / 0.25)) * 0.025;
    const grow = Math.min(1, Math.max(0, (t - INTRO.knot) / 0.55));
    u.uReveal.value = seed + (1 - seed) * grow * grow;
    u.uHaloReveal.value = Math.min(1, Math.max(0, (t - INTRO.knot - 0.3) / 0.6));
    u.uContract.value = contract;
    this.flareU.uFlare.value = flare;
    this.flare.visible = flare > 0.002;
    // the knot's own points are gone once collapsed; the flare (a child) outlives them
    (this.points.material as THREE.ShaderMaterial).visible = contract < 0.999;
    this.points.visible = contract < 0.999 || flare > 0.002;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.flare.geometry.dispose();
    (this.flare.material as THREE.Material).dispose();
  }
}
