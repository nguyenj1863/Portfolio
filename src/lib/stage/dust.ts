import * as THREE from 'three';
import { ENV_GLSL, SHARED, envUniforms } from './shared';

/**
 * What a sculpture comes to when the plate turns on: a cloud of its own dots.
 *
 * Its surfaces thin out (uAppear in the materials); from the same places dots
 * lift off, spread and are carried round with the plate until nothing is left.
 * The next sculpture gathers the same way, in reverse, from the other side.
 *
 * The places are found once, a little at a time while nothing else happens
 * (`grind`): random points on every surface, as many as its area asks for,
 * each with the colour of what it lies on.
 */

const COUNT = 9000;
/** triangles of one mesh that are looked at: a finer one is sampled */
const FACES = 2600;

const VERT = /* glsl */ `
${ENV_GLSL}
attribute vec4 aGo;
attribute vec3 aDark;
attribute vec3 aLight;
uniform float uT;
uniform float uSwirl;
uniform float uPx;
uniform vec2 uRes;
varying vec3 vColor;
void main() {
  // each has its own moment
  float t = clamp(uT * 1.5 - aGo.w * 0.5, 0.0, 1.0);
  float e = t * t;
  vec3 p = position + aGo.xyz * (0.34 * e) + vec3(0.0, 0.1 * e, 0.0);
  p.xz *= 1.0 + 0.3 * e;
  float a = uSwirl * e * (0.45 + 0.9 * aGo.w);
  float c = cos(a), s = sin(a);
  p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vec2 frag = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uRes;
  vColor = mix(aDark, aLight, envAt(frag));
  gl_PointSize = t <= 0.0 || t >= 1.0 ? 0.0 : uPx * 2.5 * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.5, 1.0, t));
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  if (dot(q, q) > 0.25) discard;
  gl_FragColor = vec4(vColor, 1.0);
  #include <colorspace_fragment>
}
`;

let seeds: THREE.BufferAttribute | null = null;
/** where each dot goes, and when: the same for every cloud */
function goes() {
  if (seeds) return seeds;
  const a = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const y = Math.random() * 2 - 1;
    const f = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const far = 0.25 + 0.75 * Math.random();
    a.set([r * Math.cos(f) * far, y * far * 0.8, r * Math.sin(f) * far, Math.random()], i * 4);
  }
  return (seeds = new THREE.BufferAttribute(a, 4));
}

const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
const GREY_D = new THREE.Color('#d8dbd6');
const GREY_L = new THREE.Color('#1b1e1c');

/** the colours a surface leaves behind, on a dark page and on a light one: its own, unless that is the page's */
function colours(m: THREE.Material | THREE.Material[] | undefined): [THREE.Color, THREE.Color] | null {
  const mat = (Array.isArray(m) ? m[0] : m) as THREE.ShaderMaterial | undefined;
  if (!mat || !mat.visible) return null;
  const u = mat.uniforms ?? {};
  const pick = (...names: string[]) => names.map((n) => u[n]?.value as THREE.Color | undefined).find((c) => c?.isColor);
  const d = pick('uHiD', 'uFaceD') ?? GREY_D;
  const l = pick('uHiL', 'uFaceL') ?? GREY_L;
  const deep = pick('uLoL') ?? GREY_L;
  return [lum(d) > 0.06 ? d : GREY_D, lum(l) < 0.42 ? l : deep];
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const AB = new THREE.Vector3();
const AC = new THREE.Vector3();
const M = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const COPY = new THREE.Matrix4();

interface Surface {
  mesh: THREE.Mesh;
  copy: number;
  /** its triangles that were looked at, and their areas added up */
  tri: Uint32Array;
  sum: Float32Array;
  area: number;
}

export class Dust {
  readonly points: THREE.Points;
  ready = false;
  private readonly mat: THREE.ShaderMaterial;
  private work: Generator<void> | null;

  /** `art`: the sculpture; `frame`: what it is turned by, whose frame the dots are in */
  constructor(art: THREE.Object3D | null, frame: THREE.Object3D) {
    this.mat = new THREE.ShaderMaterial({
      name: 'stage:dust',
      uniforms: { ...envUniforms(), uPx: SHARED.uPx, uRes: SHARED.uRes, uT: { value: 0 }, uSwirl: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.points = new THREE.Points(new THREE.BufferGeometry(), this.mat);
    this.points.name = 'dust';
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.work = art ? this.sample(art, frame) : null;
    if (!art) this.fill(new Float32Array(3), new Uint8Array(3), new Uint8Array(3), 1);
  }

  /** go on looking for places, for about this long (ms); false once there is nothing left to do */
  grind(ms: number) {
    if (!this.work) return false;
    for (const t0 = performance.now(); performance.now() - t0 < ms; )
      if (this.work.next().done) {
        this.work = null;
        this.ready = true;
        return false;
      }
    return true;
  }

  private fill(at: Float32Array, dark: Uint8Array, light: Uint8Array, n: number) {
    const g = this.points.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('aDark', new THREE.BufferAttribute(dark, 3, true));
    g.setAttribute('aLight', new THREE.BufferAttribute(light, 3, true));
    g.setAttribute('aGo', goes());
    g.setDrawRange(0, n);
  }

  private *sample(art: THREE.Object3D, frame: THREE.Object3D): Generator<void> {
    frame.updateWorldMatrix(true, false);
    art.updateMatrixWorld(true);
    INV.copy(frame.matrixWorld).invert();
    const toFrame = INV.clone();
    const list: Surface[] = [];
    const meshes: THREE.Mesh[] = [];
    art.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry?.getAttribute('position') && !m.name.endsWith(':hull') && !m.name.endsWith(':far') && !m.name.endsWith(':fuzz') && m.name !== 'cable' && colours(m.material)) meshes.push(m);
    });
    for (const mesh of meshes) {
      const many = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
      const { index } = mesh.geometry;
      const pos = mesh.geometry.getAttribute('position');
      const total = Math.floor((index ? index.count : pos.count) / 3);
      const every = Math.max(1, Math.ceil(total / FACES));
      const n = Math.ceil(total / every);
      // (copies differ in place, not in shape: the first one speaks for all)
      const tri = new Uint32Array(n);
      const sum = new Float32Array(n);
      M.multiplyMatrices(toFrame, mesh.matrixWorld);
      if (many > 1) {
        (mesh as THREE.InstancedMesh).getMatrixAt(0, COPY);
        M.multiply(COPY);
      }
      let s = 0;
      for (let k = 0; k < n; k++) {
        const t = k * every * 3;
        tri[k] = t;
        corner(pos, index, t, A).applyMatrix4(M);
        corner(pos, index, t + 1, B).applyMatrix4(M);
        corner(pos, index, t + 2, C).applyMatrix4(M);
        s += AB.subVectors(B, A).cross(AC.subVectors(C, A)).length() * 0.5;
        sum[k] = s;
      }
      for (let copy = 0; copy < Math.min(many, 60); copy++) list.push({ mesh, copy: many > 1 ? copy : -1, tri, sum, area: s * every });
      yield;
    }
    let all = 0;
    for (const s of list) all += s.area;
    const at = new Float32Array(COUNT * 3);
    const dark = new Uint8Array(COUNT * 3);
    const light = new Uint8Array(COUNT * 3);
    let n = 0;
    for (const s of list) {
      const want = all ? Math.min(COUNT - n, Math.round((s.area / all) * COUNT)) : 0;
      if (!want) continue;
      const { mesh, tri, sum } = s;
      const { index } = mesh.geometry;
      const pos = mesh.geometry.getAttribute('position');
      const [d, l] = colours(mesh.material)!;
      M.multiplyMatrices(toFrame, mesh.matrixWorld);
      if (s.copy >= 0) {
        (mesh as THREE.InstancedMesh).getMatrixAt(s.copy, COPY);
        M.multiply(COPY);
      }
      for (let i = 0; i < want; i++, n++) {
        const t = tri[find(sum, Math.random() * sum[sum.length - 1])];
        corner(pos, index, t, A);
        corner(pos, index, t + 1, B);
        corner(pos, index, t + 2, C);
        let u = Math.random();
        let v = Math.random();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        A.addScaledVector(AB.subVectors(B, A), u).addScaledVector(AC.subVectors(C, A), v).applyMatrix4(M);
        at.set([A.x, A.y, A.z], n * 3);
        dark.set([d.r * 255, d.g * 255, d.b * 255], n * 3);
        light.set([l.r * 255, l.g * 255, l.b * 255], n * 3);
      }
      yield;
    }
    // (every dot has its own way and moment, and those are the same in every cloud: no order of the surfaces shows)
    for (let i = n - 1; i > 0; i--) {
      const k = Math.floor(Math.random() * (i + 1));
      for (const a of [at, dark, light])
        for (let j = 0; j < 3; j++) {
          const x = a[i * 3 + j];
          a[i * 3 + j] = a[k * 3 + j];
          a[k * 3 + j] = x;
        }
    }
    this.fill(at, dark, light, n);
  }

  /** `t`: 0 the sculpture is whole, 1 nothing is left of it; `swirl`: how far round it is carried (rad) */
  blow(t: number, swirl: number, yaw: number, scale: number) {
    const { points, mat } = this;
    points.visible = this.ready && t > 0.004 && t < 0.996;
    if (!points.visible) return;
    points.rotation.y = yaw;
    points.scale.setScalar(scale);
    mat.uniforms.uT.value = t;
    mat.uniforms.uSwirl.value = swirl;
  }

  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

function corner(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute | null, i: number, out: THREE.Vector3) {
  return out.fromBufferAttribute(pos, index ? index.getX(i) : i);
}

/** the first place where the sum reaches x */
function find(sum: Float32Array, x: number) {
  let lo = 0;
  let hi = sum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sum[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
