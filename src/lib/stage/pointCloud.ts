import * as THREE from 'three';
import type { Shape } from './shapes';

/**
 * One persistent point cloud that morphs between targets on the GPU.
 *
 * Particle i follows a closed-form path (evaluated in the vertex shader):
 *   t    = clamp((T - delay * stagger) / dur, 0, 1)
 *   e    = smootherstep(t)
 *   bump = sin(pi t)^2
 *   p(T) = mix(from, to, e) + (scatter * rand + lift) * bump + swirl * bump
 *        + vel * T * exp(-T / tau)
 * The last term carries the velocity a particle had when a morph was
 * interrupted, so a new target can be chosen at any moment without a visible
 * jump or stop (C1 continuity). `pathAt` mirrors the shader on the CPU and is
 * only used at the moment of interruption.
 */

const VERT = /* glsl */ `
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec3 aFromN;
attribute vec3 aToN;
attribute vec4 aTone;
attribute vec3 aVel;
attribute vec4 aRand;
attribute float aDelay;
uniform float uT;
uniform float uDur;
uniform float uStagger;
uniform float uScatter;
uniform float uLift;
uniform float uSwirl;
uniform float uTau;
uniform float uTime;
uniform float uSize;
uniform float uDpr;
uniform float uIdle;
uniform vec3 uLight;
uniform vec2 uPointer;
uniform float uPointerR;
uniform float uPointerF;
varying float vAlpha;
varying vec3 vColorMix;

float smootherstep01(float x) { return x * x * x * (x * (x * 6.0 - 15.0) + 10.0); }

void main() {
  float t = clamp((uT - aDelay * uStagger) / uDur, 0.0, 1.0);
  float e = smootherstep01(t);
  float s = sin(3.14159265 * t);
  float bump = s * s;
  vec3 p = mix(aFrom, aTo, e);
  vec3 off = aRand.xyz * uScatter + vec3(0.0, uLift, 0.0);
  vec3 sw = vec3(-p.z, 0.0, p.x) * uSwirl * (aRand.w - 0.35);
  p += (off + sw) * bump;
  p += aVel * uT * exp(-uT / uTau);
  p += aRand.xyz * (0.006 * uIdle) * sin(uTime * 1.3 + aRand.w * 40.0);

  vec3 n = normalize(mix(aFromN, aToN, e) + 1e-5);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // pointer: push points away from the cursor in view space (px)
  vec2 d = mv.xy - uPointer;
  float dl = length(d);
  float push = uPointerF * pow(max(0.0, 1.0 - dl / uPointerR), 2.0);
  mv.xy += (dl > 1e-3 ? d / dl : vec2(0.0)) * push;

  vec3 nv = normalize(normalMatrix * n);
  float facing = nv.z;
  float lit = clamp(dot(nv, uLight) * 0.65 + 0.45, 0.0, 1.0);
  float rim = pow(1.0 - abs(facing), 3.0);
  float tone = mix(aTone.x, aTone.y, e);
  float accent = mix(aTone.z, aTone.w, e);
  float b = clamp(tone * lit + rim * 0.5 + accent * 0.35, 0.0, 1.0);
  // stochastic stipple: a particle shows when brightness beats its own threshold
  float show = smoothstep(aRand.w - 0.06, aRand.w + 0.06, b);
  float front = smoothstep(-0.3, 0.12, facing);
  vAlpha = mix(show * mix(0.35, 1.0, front), 0.8, bump * 0.9);
  vColorMix = vec3(mix(0.62 + 0.38 * b, 1.0, bump), accent * (1.0 - bump * 0.7), 0.0);
  gl_PointSize = uSize * uDpr * (1.0 + 0.5 * bump) * (0.7 + 0.6 * aRand.w);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uOpacity;
varying float vAlpha;
varying vec3 vColorMix;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = 1.0 - smoothstep(0.34, 0.5, length(c));
  float alpha = a * vAlpha * uOpacity;
  if (alpha < 0.02) discard;
  vec3 col = mix(uColor, uAccent, vColorMix.y) * vColorMix.x;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

export interface MorphParams {
  dur: number;
  stagger: number;
  scatter: number;
  lift: number;
  swirl: number;
  tau: number;
}

export const MORPH_DEFAULTS: MorphParams = { dur: 0.7, stagger: 0.4, scatter: 0.16, lift: 0.06, swirl: 0.7, tau: 0.14 };
export const MORPH_REDUCED: MorphParams = { dur: 0.35, stagger: 0, scatter: 0, lift: 0, swirl: 0, tau: 0.1 };

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type DelayFn = (x: number, y: number, z: number, i: number) => number;

export class MorphCloud {
  readonly count: number;
  readonly points: THREE.Points;
  readonly geometry = new THREE.BufferGeometry();
  readonly material: THREE.ShaderMaterial;
  readonly uniforms;
  shape: Shape | null = null;
  params: MorphParams = { ...MORPH_DEFAULTS };
  T = 100;
  private attr: Record<string, THREE.BufferAttribute>;
  private scratchA = [0, 0, 0];
  private scratchB = [0, 0, 0];

  constructor(count: number) {
    this.count = count;
    const f = (n: number) => new THREE.BufferAttribute(new Float32Array(count * n), n);
    this.attr = {
      aFrom: f(3),
      aTo: f(3),
      aFromN: f(3),
      aToN: f(3),
      aVel: f(3),
      aTone: f(4),
      aRand: f(4),
      aDelay: f(1),
    };
    for (const [k, v] of Object.entries(this.attr)) {
      if (k !== 'aRand') v.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(k, v);
    }
    this.geometry.setAttribute('position', this.attr.aTo);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    const rand = mulberry32(7);
    const r = this.attr.aRand.array as Float32Array;
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0, z = 0, l = 0;
      do {
        x = rand() * 2 - 1;
        y = rand() * 2 - 1;
        z = rand() * 2 - 1;
        l = x * x + y * y + z * z;
      } while (l > 1 || l < 0.05);
      l = Math.sqrt(l);
      const m = 0.4 + 0.6 * rand();
      r[i * 4] = (x / l) * m;
      r[i * 4 + 1] = (y / l) * m;
      r[i * 4 + 2] = (z / l) * m;
      r[i * 4 + 3] = rand();
    }
    this.uniforms = {
      uT: { value: this.T },
      uDur: { value: this.params.dur },
      uStagger: { value: this.params.stagger },
      uScatter: { value: this.params.scatter },
      uLift: { value: this.params.lift },
      uSwirl: { value: this.params.swirl },
      uTau: { value: this.params.tau },
      uTime: { value: 0 },
      uSize: { value: 2.0 },
      uDpr: { value: 1 },
      uIdle: { value: 1 },
      uLight: { value: new THREE.Vector3(-0.45, 0.6, 0.65).normalize() },
      uPointer: { value: new THREE.Vector2(1e5, 1e5) },
      uPointerR: { value: 70 },
      uPointerF: { value: 0 },
      uColor: { value: new THREE.Color('#f4f4f1') },
      uAccent: { value: new THREE.Color('#c9a27f') },
      uOpacity: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.matrixAutoUpdate = false;
    this.points.renderOrder = 10;
  }

  private setParams(p: MorphParams) {
    this.params = { ...p };
    this.uniforms.uDur.value = p.dur;
    this.uniforms.uStagger.value = p.stagger;
    this.uniforms.uScatter.value = p.scatter;
    this.uniforms.uLift.value = p.lift;
    this.uniforms.uSwirl.value = p.swirl;
    this.uniforms.uTau.value = p.tau;
  }

  /** CPU mirror of the vertex path (idle and pointer offsets excluded). */
  private pathAt(i: number, T: number, out: number[]) {
    const p = this.params;
    const d = (this.attr.aDelay.array as Float32Array)[i];
    const t = Math.min(1, Math.max(0, (T - d * p.stagger) / p.dur));
    const e = t * t * t * (t * (t * 6 - 15) + 10);
    const s = Math.sin(Math.PI * t);
    const bump = s * s;
    const f = this.attr.aFrom.array as Float32Array;
    const to = this.attr.aTo.array as Float32Array;
    const r = this.attr.aRand.array as Float32Array;
    const v = this.attr.aVel.array as Float32Array;
    const k = i * 3;
    let x = f[k] + (to[k] - f[k]) * e;
    let y = f[k + 1] + (to[k + 1] - f[k + 1]) * e;
    let z = f[k + 2] + (to[k + 2] - f[k + 2]) * e;
    const sw = p.swirl * (r[i * 4 + 3] - 0.35);
    const ox = r[i * 4] * p.scatter - z * sw;
    const oy = r[i * 4 + 1] * p.scatter + p.lift;
    const oz = r[i * 4 + 2] * p.scatter + x * sw;
    x += ox * bump;
    y += oy * bump;
    z += oz * bump;
    const c = T * Math.exp(-T / p.tau);
    out[0] = x + v[k] * c;
    out[1] = y + v[k + 1] * c;
    out[2] = z + v[k + 2] * c;
    return e;
  }

  /** Show a shape immediately. */
  setShape(shape: Shape) {
    const n = Math.min(this.count, shape.count);
    const A = this.attr;
    (A.aFrom.array as Float32Array).set(shape.positions.subarray(0, n * 3));
    (A.aTo.array as Float32Array).set(shape.positions.subarray(0, n * 3));
    (A.aFromN.array as Float32Array).set(shape.normals.subarray(0, n * 3));
    (A.aToN.array as Float32Array).set(shape.normals.subarray(0, n * 3));
    const tn = A.aTone.array as Float32Array;
    for (let i = 0; i < n; i++) {
      tn[i * 4] = tn[i * 4 + 1] = shape.tone[i];
      tn[i * 4 + 2] = tn[i * 4 + 3] = shape.accent[i];
    }
    (A.aVel.array as Float32Array).fill(0);
    (A.aDelay.array as Float32Array).fill(0);
    for (const a of Object.values(A)) a.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
    this.T = 100;
    this.uniforms.uT.value = this.T;
    this.shape = shape;
  }

  /** Morph from wherever every particle is right now to `shape`. */
  morphTo(shape: Shape, params: MorphParams, delayFn?: DelayFn) {
    if (!this.shape) {
      this.setShape(shape);
      return;
    }
    const n = Math.min(this.count, shape.count);
    const A = this.attr;
    const from = A.aFrom.array as Float32Array;
    const vel = A.aVel.array as Float32Array;
    const fromN = A.aFromN.array as Float32Array;
    const toN = A.aToN.array as Float32Array;
    const tn = A.aTone.array as Float32Array;
    const T = this.T;
    const h = 1 / 240;
    const nextFrom = new Float32Array(n * 3);
    const nextVel = new Float32Array(n * 3);
    const cur = this.scratchA;
    const nxt = this.scratchB;
    const settled = T > this.params.dur + this.params.stagger + this.params.tau * 8;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (settled) {
        nextFrom[k] = (A.aTo.array as Float32Array)[k];
        nextFrom[k + 1] = (A.aTo.array as Float32Array)[k + 1];
        nextFrom[k + 2] = (A.aTo.array as Float32Array)[k + 2];
        continue;
      }
      const e = this.pathAt(i, T, cur);
      this.pathAt(i, T + h, nxt);
      nextFrom[k] = cur[0];
      nextFrom[k + 1] = cur[1];
      nextFrom[k + 2] = cur[2];
      nextVel[k] = (nxt[0] - cur[0]) / h;
      nextVel[k + 1] = (nxt[1] - cur[1]) / h;
      nextVel[k + 2] = (nxt[2] - cur[2]) / h;
      fromN[k] = fromN[k] + (toN[k] - fromN[k]) * e;
      fromN[k + 1] = fromN[k + 1] + (toN[k + 1] - fromN[k + 1]) * e;
      fromN[k + 2] = fromN[k + 2] + (toN[k + 2] - fromN[k + 2]) * e;
      tn[i * 4] = tn[i * 4] + (tn[i * 4 + 1] - tn[i * 4]) * e;
      tn[i * 4 + 2] = tn[i * 4 + 2] + (tn[i * 4 + 3] - tn[i * 4 + 2]) * e;
    }
    if (settled) {
      fromN.set(toN.subarray(0, n * 3));
      for (let i = 0; i < n; i++) {
        tn[i * 4] = tn[i * 4 + 1];
        tn[i * 4 + 2] = tn[i * 4 + 3];
      }
    }
    from.set(nextFrom);
    vel.set(nextVel);
    this.setParams(params);
    (A.aTo.array as Float32Array).set(shape.positions.subarray(0, n * 3));
    toN.set(shape.normals.subarray(0, n * 3));
    const d = A.aDelay.array as Float32Array;
    const p = shape.positions;
    for (let i = 0; i < n; i++) {
      tn[i * 4 + 1] = shape.tone[i];
      tn[i * 4 + 3] = shape.accent[i];
      d[i] = delayFn ? delayFn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], i) : 0;
    }
    for (const a of Object.values(A)) a.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
    this.T = 0;
    this.uniforms.uT.value = 0;
    this.shape = shape;
  }

  update(dt: number, time: number) {
    this.T = Math.min(this.T + dt, 100);
    this.uniforms.uT.value = this.T;
    this.uniforms.uTime.value = time;
  }

  get morphing() {
    return this.T < this.params.dur + this.params.stagger;
  }

  /** 0..1 progress of the current morph (approximate, ignores velocity carry). */
  get progress() {
    return Math.min(1, this.T / (this.params.dur + this.params.stagger));
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
