import * as THREE from 'three';
import { SHARED } from '../shared';

/**
 * The crystal one aims at: the shape and the colours it has in the game
 * (GameCrystal.tsx), the few sparks that circle it, and the pieces it breaks
 * into. All of it lives in the frame of the set's window.
 */

/** the three crystals, in the order the game hands them out */
export const GEMS = [
  { name: 'red', color: '#FF6B6B' },
  { name: 'blue', color: '#45B7D1' },
  { name: 'green', color: '#95E1D3' },
] as const;

/** how tall it is (m) */
const TALL = 0.25;
const SPARKS = 7;
const PIECES = 18;
/** how long the pieces are there (s) */
const LIFE = 1.15;

const VERT = /* glsl */ `
#ifdef BITS
attribute vec4 tone;
varying vec4 vTone;
#endif
varying vec3 vPv;
void main() {
  #ifdef BITS
  vTone = tone;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  #else
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  #endif
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uSunV;
#ifdef BITS
varying vec4 vTone;
#else
uniform vec4 uTone;
#endif
varying vec3 vPv;
void main() {
  #ifdef BITS
  vec4 tone = vTone;
  #else
  vec4 tone = uTone;
  #endif
  // cut faces: each one is as light all over
  vec3 n = normalize(cross(dFdx(vPv), dFdy(vPv)));
  float k = dot(n, uSunV) * 0.5 + 0.5;
  vec3 c = tone.rgb * (0.3 + 0.95 * k * k);
  float s = pow(max(dot(n, normalize(uSunV + vec3(0.0, 0.0, 1.0))), 0.0), 9.0);
  c = mix(c, vec3(1.0), s * 0.62);
  // the sparks are only light
  c = mix(c, tone.rgb * 1.25, tone.a);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

/** `bits`: many small ones, each with a tone of its own */
const material = (own: Record<string, THREE.IUniform>, bits = false) =>
  new THREE.ShaderMaterial({ name: 'stage:gem', defines: bits ? { BITS: '' } : {}, vertexShader: VERT, fragmentShader: FRAG, uniforms: { uSunV: SHARED.uSunV, ...own }, side: THREE.DoubleSide });

/** six sides, a point at each end; as in the game, 0.6 of its units tall */
function crystal() {
  const k = TALL / 0.6;
  const p = [[0, -0.3], [0.12, -0.18], [0.21, 0], [0.09, 0.18], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x * k, y * k));
  return new THREE.LatheGeometry(p, 6);
}

const halo = () =>
  new THREE.ShaderMaterial({
    name: 'stage:halo',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color() }, uK: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uK; varying vec2 vUv; void main() { float d = max(0.0, 1.0 - length(vUv)); gl_FragColor = vec4(uColor * d * d * uK, 1.0);
      #include <colorspace_fragment>
    }`,
  });

interface Piece {
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  axis: THREE.Vector3;
  w: number;
  s: THREE.Vector3;
}

const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const M = new THREE.Matrix4();
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
/** the same scatter every time: it was looked at */
const chance = (i: number, k: number) => (Math.abs(Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) * 2 - 1;

export class Gem {
  readonly group = new THREE.Group();
  readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly bits: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly tone: THREE.InstancedBufferAttribute;
  private readonly pieces: Piece[];
  readonly at = new THREE.Vector3();
  readonly color = new THREE.Color();
  /** 0 nothing there, 1 all of it */
  size = 0;
  /** since it broke (s) */
  broken = LIFE;
  private calm = false;

  constructor() {
    this.body = new THREE.Mesh(crystal(), material({ uTone: { value: new THREE.Vector4() } }));
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), halo());
    this.glow.renderOrder = 2;
    const n = SPARKS + PIECES;
    this.bits = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), material({}, true), n);
    this.tone = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.bits.geometry.setAttribute('tone', this.tone);
    this.bits.frustumCulled = false;
    this.group.add(this.body, this.glow, this.bits);
    this.pieces = Array.from({ length: PIECES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), w: 0, s: new THREE.Vector3() }));
  }

  /** the colour it has from now on */
  paint(color: string) {
    this.color.set(color);
    const c = this.color;
    (this.body.material.uniforms.uTone.value as THREE.Vector4).set(c.r, c.g, c.b, 0.1);
    this.glow.material.uniforms.uColor.value.copy(c);
    for (let i = 0; i < SPARKS; i++) this.tone.setXYZW(i, c.r, c.g, c.b, 1);
    this.tone.needsUpdate = true;
  }

  /** it breaks; `push` is the way the shot went (m/s, in the window's frame); `calm`: fewer pieces, and all of them stay in the window */
  burst(push: THREE.Vector3, calm = false) {
    this.broken = 0;
    const size = Math.min(1, 0.45 + 0.6 * this.size);
    this.size = 0;
    this.calm = calm;
    const c = this.color;
    this.pieces.forEach((o, i) => {
      const y = chance(i, 1);
      const a = chance(i, 2) * Math.PI;
      const r = TALL * 0.32 * (1 - Math.abs(y) * 0.8);
      o.p.set(Math.cos(a) * r, y * TALL * 0.42, Math.sin(a) * r).add(this.at);
      // mostly toward the viewer: they come out of the window
      o.v.set(Math.cos(a) * 0.62, 0.72 + y * 0.45 + chance(i, 3) * 0.2, 0.72 + Math.sin(a) * 0.42).addScaledVector(push, 0.16);
      if (calm) o.v.set(o.v.x * 0.72, o.v.y * 0.72, 0);
      o.axis.set(chance(i, 4), chance(i, 5), chance(i, 6)).normalize();
      o.w = 5 + chance(i, 7) * 6;
      o.q.setFromAxisAngle(o.axis, a);
      const s = calm && i % 2 ? 0 : (i < 6 ? 0.03 : 0.0165) * size;
      o.s.set(s * (1 + chance(i, 8) * 0.35), s * (1.5 + chance(i, 9) * 0.5), s * (0.75 + chance(i, 10) * 0.3));
      const light = 0.9 + chance(i, 11) * 0.22;
      this.tone.setXYZW(SPARKS + i, c.r * light, c.g * light, c.b * light, 0.08);
    });
    this.tone.needsUpdate = true;
  }

  /** `floor`: how far below the middle of the window the platform is */
  step(dt: number, t: number, floor: number) {
    const s = this.size;
    this.body.visible = this.glow.visible = s > 0.001;
    if (s > 0.001) {
      this.body.position.copy(this.at);
      this.body.scale.setScalar(s);
      this.body.rotation.set(Math.sin(t * 0.5) * 0.15, t * 0.6, 0);
      this.glow.position.copy(this.at).setZ(this.at.z - 0.03);
      this.glow.scale.setScalar(0.52 * s);
      this.glow.material.uniforms.uK.value = 0.34 * s;
    }
    for (let i = 0; i < SPARKS; i++) {
      // they circle it slowly, each on its own way
      const a = t * 0.34 * (1 + 0.3 * chance(i, 20)) + (i / SPARKS) * Math.PI * 2;
      const tilt = chance(i, 21) * 0.9;
      const r = TALL * (0.62 + 0.14 * chance(i, 22)) * (1.7 - 0.7 * s);
      V.set(Math.cos(a) * r, Math.sin(a) * r * Math.sin(tilt) + chance(i, 23) * 0.05, Math.sin(a) * r * Math.cos(tilt)).add(this.at);
      const k = s * (0.011 + 0.0035 * chance(i, 24)) * (0.8 + 0.2 * Math.sin(t * 2.2 + i * 2.1));
      this.bits.setMatrixAt(i, k > 0.0005 ? M.compose(V, Q.setFromAxisAngle(S.set(0.6, 0.8, 0), t + i), S.set(k, k * 1.25, k)) : NONE);
    }
    if (this.broken < LIFE) {
      this.broken += dt;
      const u = Math.min(1, this.broken / LIFE);
      const left = u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45;
      this.pieces.forEach((o, i) => {
        o.v.y -= 3.1 * dt;
        o.p.addScaledVector(o.v, dt);
        // on the platform, once they are out of the window
        if (!this.calm && o.p.z > 0.02 && o.p.y < floor + o.s.x) {
          o.p.y = floor + o.s.x;
          if (o.v.y < 0) o.v.y *= -0.36;
          o.v.x *= 0.7;
          o.v.z *= 0.7;
          o.w *= 0.6;
        }
        o.q.premultiply(Q.setFromAxisAngle(o.axis, o.w * dt));
        this.bits.setMatrixAt(SPARKS + i, left > 0.01 ? M.compose(o.p, o.q, S.copy(o.s).multiplyScalar(left)) : NONE);
      });
    } else for (let i = 0; i < PIECES; i++) this.bits.setMatrixAt(SPARKS + i, NONE);
    this.bits.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of [this.body, this.glow, this.bits]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.bits.dispose();
  }
}
