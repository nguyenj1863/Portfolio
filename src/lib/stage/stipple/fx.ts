import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from '../shared';
import { mulberry32 } from './sample';

/**
 * Small dotted effects: a pouring stream, a whirlwind and loose particles
 * (powder, splashes, droplets, bubbles). All are drawn with the same round
 * anti-aliased dots as the surfaces, in ink or accent, so they belong to the
 * illustration.
 */

const DOT_FRAG = /* glsl */ `
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform vec3 uMatchaD;
uniform vec3 uMatchaL;
varying float vSize;
varying float vAlpha;
varying float vTheme;
varying float vAcc;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vSize + 1.0);
  float a = clamp(vSize * 0.5 - d + 0.5, 0.0, 1.0) * vAlpha;
  if (a < 0.02) discard;
  // 0 ink, 1 the accent, 2 the drink's green
  vec3 col = vAcc > 1.5 ? mix(uMatchaD, uMatchaL, vTheme) : mix(mix(uInkD, uInkL, vTheme), mix(uAccentD, uAccentL, vTheme), vAcc);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Stream: a thin falling column of dots along a cubic curve
// ---------------------------------------------------------------------------

const STREAM_VERT = /* glsl */ `
${ENV_GLSL}
attribute float aU;
attribute vec2 aOff;
attribute float aRank;
uniform vec3 uP0;
uniform vec3 uP1;
uniform vec3 uP2;
uniform vec3 uP3;
uniform float uHead;
uniform float uTail;
uniform float uWidth;
uniform float uFlowT;
uniform float uAccent;
uniform float uPx;
uniform vec2 uRes;
uniform float uDot;
uniform mat4 uFrame;
varying float vSize;
varying float vAlpha;
varying float vTheme;
varying float vAcc;
vec3 bez(float t) {
  float s = 1.0 - t;
  return s * s * s * uP0 + 3.0 * s * s * t * uP1 + 3.0 * s * t * t * uP2 + t * t * t * uP3;
}
vec3 bezT(float t) {
  float s = 1.0 - t;
  return 3.0 * s * s * (uP1 - uP0) + 6.0 * s * t * (uP2 - uP1) + 3.0 * t * t * (uP3 - uP2);
}
void main() {
  // the dots travel down the stream, so it reads as falling liquid
  float u = fract(aU + uFlowT);
  vec3 p = bez(u);
  vec3 t = normalize(bezT(u) + vec3(1e-5));
  vec3 side = normalize(cross(t, vec3(0.0, 0.0, 1.0)) + vec3(1e-5, 0.0, 0.0));
  vec3 up = normalize(cross(side, t));
  // a falling stream thins and wavers
  float r = uWidth * mix(1.0, 0.55, u) * (1.0 + 0.2 * sin(u * 60.0 - uFlowT * 50.0 + aRank * 2.0));
  p += (side * aOff.x + up * aOff.y) * r;
  vec4 clip = projectionMatrix * viewMatrix * uFrame * vec4(p, 1.0);
  gl_Position = clip;
  vec2 frag = (clip.xy / clip.w * 0.5 + 0.5) * uRes;
  vTheme = envAt(frag);
  vAcc = uAccent;
  float vis = smoothstep(uTail, uTail + 0.04, u) * (1.0 - smoothstep(uHead - 0.04, uHead, u));
  vis *= step(aRank, 0.9);
  float size = uDot * uPx * 0.95;
  vSize = size;
  vAlpha = vis;
  gl_PointSize = vis > 0.003 ? size + 1.0 : 0.0;
  if (vis <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export class Stream {
  readonly points: THREE.Points;
  readonly u: {
    uP0: THREE.IUniform<THREE.Vector3>;
    uP1: THREE.IUniform<THREE.Vector3>;
    uP2: THREE.IUniform<THREE.Vector3>;
    uP3: THREE.IUniform<THREE.Vector3>;
    uHead: THREE.IUniform<number>;
    uTail: THREE.IUniform<number>;
    uWidth: THREE.IUniform<number>;
    uFlowT: THREE.IUniform<number>;
    uAccent: THREE.IUniform<number>;
  };

  /** `accent` true takes the accent, 'matcha' the drink's green; `local` leaves the curve in the parent's frame */
  constructor(opts: { count?: number; width: number; accent: boolean | 'matcha'; seed?: number; local?: boolean }) {
    const n = opts.count ?? 2600;
    const rnd = mulberry32(opts.seed ?? 7);
    const aU = new Float32Array(n);
    const aOff = new Float32Array(n * 2);
    const aRank = new Float32Array(n);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      aU[i] = rnd();
      // mostly on the skin of the column, some inside
      const r = rnd() < 0.7 ? 0.85 + 0.15 * rnd() : Math.sqrt(rnd()) * 0.85;
      const a = rnd() * Math.PI * 2;
      aOff[i * 2] = Math.cos(a) * r;
      aOff[i * 2 + 1] = Math.sin(a) * r;
      aRank[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    g.setAttribute('aOff', new THREE.BufferAttribute(aOff, 2));
    g.setAttribute('aRank', new THREE.BufferAttribute(aRank, 1));
    this.u = {
      uP0: { value: new THREE.Vector3() },
      uP1: { value: new THREE.Vector3() },
      uP2: { value: new THREE.Vector3() },
      uP3: { value: new THREE.Vector3() },
      uHead: { value: 0 },
      uTail: { value: 0 },
      uWidth: { value: opts.width },
      uFlowT: { value: 0 },
      uAccent: { value: opts.accent === 'matcha' ? 2 : opts.accent ? 1 : 0 },
    };
    const cu = colorUniforms('ink', 'accent', 'matcha');
    const m = new THREE.ShaderMaterial({
      name: 'stage:stream',
      uniforms: { ...envUniforms(), ...cu.uniforms, ...this.u, uFrame: { value: new THREE.Matrix4() }, uPx: SHARED.uPx, uRes: SHARED.uRes, uDot: SHARED.uDot },
      vertexShader: STREAM_VERT,
      fragmentShader: DOT_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.visible = false;
    if (opts.local) m.uniforms.uFrame.value = this.points.matrixWorld;
  }

  /** a falling arc from `from` (moving along `dir`) to `to` */
  aim(from: THREE.Vector3, dir: THREE.Vector3, to: THREE.Vector3) {
    const d = from.distanceTo(to);
    this.u.uP0.value.copy(from);
    this.u.uP1.value.copy(from).addScaledVector(dir, d * 0.25);
    this.u.uP2.value.set(to.x, to.y + d * 0.35, to.z);
    this.u.uP3.value.copy(to);
  }

  set(head: number, tail: number, flow: number) {
    this.u.uHead.value = head;
    this.u.uTail.value = tail;
    this.u.uFlowT.value = flow;
    this.points.visible = head > tail + 0.001;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

// ---------------------------------------------------------------------------
// Twister: dots drawn up out of a whirlpool, wider toward the top
// ---------------------------------------------------------------------------

const TWISTER_VERT = /* glsl */ `
${ENV_GLSL}
attribute float aU;
attribute float aA;
attribute float aJ;
uniform float uK;
uniform float uSpin;
uniform float uHigh;
uniform vec2 uR;
uniform float uAccent;
uniform float uPx;
uniform vec2 uRes;
uniform float uDot;
varying float vSize;
varying float vAlpha;
varying float vTheme;
varying float vAcc;
void main() {
  // it climbs as it grows stronger; what is higher turns slower
  float u = aU;
  float r = mix(uR.x, uR.y, pow(u, 1.5)) * (0.86 + 0.28 * aJ) * mix(0.8, 1.0, uK);
  float a = aA + u * 6.5 - uSpin * mix(1.0, 0.62, u);
  float sway = u * u * 0.2 * uR.y;
  vec3 p = vec3(cos(a) * r + sin(uSpin * 0.31 + u * 3.0) * sway, u * uHigh * uK, sin(a) * r + cos(uSpin * 0.27 + u * 3.0) * sway);
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_Position = clip;
  vec2 frag = (clip.xy / clip.w * 0.5 + 0.5) * uRes;
  vTheme = envAt(frag);
  vAcc = uAccent;
  float vis = smoothstep(0.02, 0.2, uK) * (1.0 - smoothstep(0.62, 1.0, u + aJ * 0.12)) * step(aJ, 0.35 + uK * 0.65);
  float size = max(1.4, uDot * uPx * (0.85 + 0.9 * aJ));
  vSize = size;
  vAlpha = vis;
  gl_PointSize = vis > 0.003 ? size + 1.0 : 0.0;
  if (vis <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export class Twister {
  readonly points: THREE.Points;
  readonly u = {
    /** how strong it is, 0..1, and how far it has turned (rad) */
    uK: { value: 0 },
    uSpin: { value: 0 },
    uHigh: { value: 0.5 },
    /** its radius at the foot and at the top */
    uR: { value: new THREE.Vector2(0.1, 0.3) },
  };

  constructor(o: { count?: number; high: number; foot: number; top: number; accent: boolean | 'matcha'; seed?: number }) {
    const n = o.count ?? 1500;
    const rnd = mulberry32(o.seed ?? 5);
    const aU = new Float32Array(n);
    const aA = new Float32Array(n);
    const aJ = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      aU[i] = Math.pow(rnd(), 1.15);
      // three arms, so the turning can be seen
      aA[i] = (Math.floor(rnd() * 3) * Math.PI * 2) / 3 + (rnd() + rnd() - 1) * 0.95;
      aJ[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    g.setAttribute('aA', new THREE.BufferAttribute(aA, 1));
    g.setAttribute('aJ', new THREE.BufferAttribute(aJ, 1));
    this.u.uHigh.value = o.high;
    this.u.uR.value.set(o.foot, o.top);
    const cu = colorUniforms('ink', 'accent', 'matcha');
    const m = new THREE.ShaderMaterial({
      name: 'stage:twister',
      uniforms: { ...envUniforms(), ...cu.uniforms, ...this.u, uAccent: { value: o.accent === 'matcha' ? 2 : o.accent ? 1 : 0 }, uPx: SHARED.uPx, uRes: SHARED.uRes, uDot: SHARED.uDot },
      vertexShader: TWISTER_VERT,
      fragmentShader: DOT_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.visible = false;
  }

  set(k: number, spin: number) {
    this.u.uK.value = k;
    this.u.uSpin.value = spin;
    this.points.visible = k > 0.02;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

// ---------------------------------------------------------------------------
// Particles: a pool of loose dots under gravity
// ---------------------------------------------------------------------------

const PARTICLE_VERT = /* glsl */ `
${ENV_GLSL}
attribute float aAlpha;
attribute float aSize;
attribute float aAcc;
uniform float uPx;
uniform vec2 uRes;
uniform float uDot;
uniform mat4 uFrame;
varying float vSize;
varying float vAlpha;
varying float vTheme;
varying float vAcc;
void main() {
  vec4 clip = projectionMatrix * viewMatrix * uFrame * vec4(position, 1.0);
  gl_Position = clip;
  vec2 frag = (clip.xy / clip.w * 0.5 + 0.5) * uRes;
  vTheme = envAt(frag);
  vAcc = aAcc;
  float size = max(1.4, uDot * uPx * aSize);
  vSize = size;
  vAlpha = aAlpha;
  gl_PointSize = aAlpha > 0.003 ? size + 1.0 : 0.0;
  if (aAlpha <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size?: number;
  /** true: the accent; 'matcha': the drink's green */
  accent?: boolean | 'matcha';
  /** gravity multiplier (powder drifts, bubbles rise: negative) */
  g?: number;
  /** air drag per second */
  drag?: number;
  /** below this y (world) the particle ends, as if absorbed */
  floor?: number;
}

export class Particles {
  readonly points: THREE.Points;
  private readonly n: number;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly floor: Float32Array;
  private readonly alpha: Float32Array;
  private readonly size: Float32Array;
  private readonly acc: Float32Array;
  private next = 0;
  private live = 0;
  /** nothing flies about for visitors who asked for less motion */
  quiet = () => false;

  constructor(n = 600) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.age = new Float32Array(n).fill(1);
    this.life = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.floor = new Float32Array(n).fill(-100);
    this.alpha = new Float32Array(n);
    this.size = new Float32Array(n).fill(1);
    this.acc = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    const aa = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pa);
    g.setAttribute('aAlpha', aa);
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAcc', new THREE.BufferAttribute(this.acc, 1).setUsage(THREE.DynamicDrawUsage));
    const cu = colorUniforms('ink', 'accent', 'matcha');
    const m = new THREE.ShaderMaterial({
      name: 'stage:particles',
      uniforms: { ...envUniforms(), ...cu.uniforms, uFrame: { value: new THREE.Matrix4() }, uPx: SHARED.uPx, uRes: SHARED.uRes, uDot: SHARED.uDot },
      vertexShader: PARTICLE_VERT,
      fragmentShader: DOT_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  /** positions are in the parent's frame from now on (it may turn with a sculpture) */
  local() {
    (this.points.material as THREE.ShaderMaterial).uniforms.uFrame.value = this.points.matrixWorld;
  }

  spawn(p: Particle) {
    if (this.quiet()) return;
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = p.vx;
    this.vel[i * 3 + 1] = p.vy;
    this.vel[i * 3 + 2] = p.vz;
    this.age[i] = 0;
    this.life[i] = p.life;
    this.size[i] = p.size ?? 1;
    this.acc[i] = p.accent === 'matcha' ? 2 : p.accent ? 1 : 0;
    this.grav[i] = p.g ?? 1;
    this.drag[i] = p.drag ?? 0.4;
    this.floor[i] = p.floor ?? -100;
    this.live = Math.max(this.live, 1);
  }

  clear() {
    this.age.fill(1);
    this.life.fill(1);
    this.alpha.fill(0);
    this.live = 0;
    this.flag();
  }

  update(dt: number) {
    if (!this.live) return;
    let any = 0;
    const G = -3.4;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] >= this.life[i]) {
        this.alpha[i] = 0;
        continue;
      }
      any++;
      this.age[i] += dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k + G * this.grav[i] * dt;
      this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < this.floor[i]) this.age[i] = this.life[i];
      const f = this.age[i] / this.life[i];
      this.alpha[i] = f >= 1 ? 0 : Math.min(1, (1 - f) * 3) * Math.min(1, this.age[i] * 30);
    }
    this.live = any;
    this.flag();
  }

  private flag() {
    const g = this.points.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('aAlpha').needsUpdate = true;
    g.getAttribute('aSize').needsUpdate = true;
    g.getAttribute('aAcc').needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
