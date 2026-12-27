import * as THREE from 'three';
import { Bench, refine, type Points } from './fine.ts';
import { RINGS, WIDE, type Ripple } from './ripple.ts';

/**
 * Lets the rings of ripple.ts run through a sculpture, whatever it is made of.
 *
 * Where a ring pushes a point depends only on where that point is, never on
 * what it belongs to. So nothing opens at an edge, and a word printed on a
 * wall stays on it: every part moves the way its neighbours do. That is why
 * one step after a material's own shader is enough for all of them, and why
 * none of them had to be changed. While nothing runs that step does nothing.
 *
 * A wall has points only at its corners. For as long as a ring runs, every
 * surface is therefore drawn with more of them (fine.ts). They are worked out
 * and handed to the graphics card in the meantime, a little in every frame.
 * Only drawn lines stay as they are (`userData.strips`): each is one strip with
 * a point at either end, laid there by its shader, and there are thousands.
 */

/** how much of a ring is drawn as light and shade on the surface it runs over: less than its true slope would be */
const RELIEF = 1.15;
/** what is close to the plate isn't pushed into it */
const FLOOR = 0.4;
/** about so much is handed to the graphics card at a time (bytes) */
const PORTION = 1e6;

const RUN = /* glsl */ `
uniform vec4 uRings[${RINGS}];
uniform float uPush[${RINGS}];
void main() {
  asItStands();
  if (${Array.from({ length: RINGS }, (_, i) => `uPush[${i}]`).join(' + ')} > 0.0) {
    // from the window back to the camera's frame, and into the room
    float w = gl_Position.w;
    vec3 p = vec3((gl_Position.xy + projectionMatrix[2].xy * w) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -w);
    float nearer = gl_Position.z - projectionMatrix[2][2] * p.z - projectionMatrix[3][2];
    vec3 at = (p - viewMatrix[3].xyz) * mat3(viewMatrix);
    vec3 go = vec3(0.0);
    vec3 slope = vec3(0.0);
    for (int i = 0; i < ${RINGS}; i++) {
      vec3 d = at - uRings[i].xyz;
      float r = length(d);
      float s = (r - uRings[i].w) / ${WIDE.toFixed(4)};
      float a = uPush[i] * exp(-s * s);
      d /= max(r, 1e-4);
      go += d * a * smoothstep(0.0, ${(WIDE * 0.7).toFixed(4)}, r);
      slope -= d * a * s * ${(2 / WIDE).toFixed(4)};
    }
    go.y = max(go.y, -max(at.y, 0.0) * ${FLOOR.toFixed(2)});
    p += mat3(viewMatrix) * go;
    gl_Position = projectionMatrix * vec4(p, 1.0);
    gl_Position.z += nearer;
    #ifdef HAS_PLACE
    vPv = p;
    #endif
    #ifdef HAS_FACING
    vec3 n = normalize(vNv);
    slope = mat3(viewMatrix) * slope;
    vNv = n - (slope - n * dot(n, slope)) * ${RELIEF.toFixed(2)};
    #endif
  }
}
`;
const MAIN = /void\s+main\s*\(\s*(void)?\s*\)/;

/** a shader, and the ring after it */
function after(vertex: string) {
  const has = [/varying\s+vec3\s+vPv\s*;/.test(vertex) && '#define HAS_PLACE', /varying\s+vec3\s+vNv\s*;/.test(vertex) && '#define HAS_FACING'].filter(Boolean);
  return `${vertex.replace(MAIN, 'void asItStands()')}\n${has.join('\n')}\n${RUN}`;
}

const M = new THREE.Matrix4();
const V = new THREE.Vector3();

const materials = (o: THREE.Object3D) => {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  return Array.isArray(m) ? m : m ? [m] : [];
};

/** all there is of a sculpture, but for what is a world of its own (`userData.apart`: the game behind its window) */
function all(o: THREE.Object3D, see: (o: THREE.Object3D) => void, shown = false) {
  if (o.userData.apart || (shown && !o.visible)) return;
  see(o);
  for (const c of o.children) all(c, see, shown);
}

/** what of it is drawn as a surface; `shown`: only what can be seen at the moment */
function surfaces(art: THREE.Object3D, shown: boolean) {
  const out: THREE.Mesh[] = [];
  all(
    art,
    (o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material) && m.material?.visible && m.geometry.getAttribute('position')) out.push(m);
    },
    shown,
  );
  return out;
}

/** the numbers of an attribute one after the other, as its shader reads them */
function numbers(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Points {
  const { array, count, itemSize: size } = a;
  const { data, offset = 0 } = a as Partial<THREE.InterleavedBufferAttribute>;
  if (!data && array instanceof Float32Array && array.length === count * size) return { size, of: array };
  const stride = data?.stride ?? size;
  // (whole numbers that stand for 0 to 1, or -1 to 1: `one` is what stands for 1)
  const one = a.normalized && !(array instanceof Float32Array) ? Math.round(1 / THREE.MathUtils.denormalize(1, array as Int16Array)) : 0;
  const of = new Float32Array(count * size);
  for (let i = 0, k = 0; i < count; i++) for (let j = offset + i * stride, end = j + size; j < end; j++) of[k++] = one ? Math.max(array[j] / one, -1) : array[j];
  return { size, of };
}

/** how large a mesh stands in the room, along each of its axes */
function form(m: THREE.Mesh) {
  M.copy(m.matrixWorld);
  const many = m as unknown as THREE.InstancedMesh;
  if (many.isInstancedMesh) {
    // the largest of its copies
    const { array, count } = many.instanceMatrix;
    const most = [0, 0, 0];
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) most[k] = Math.max(most[k], Math.hypot(array[i * 16 + k * 4], array[i * 16 + k * 4 + 1], array[i * 16 + k * 4 + 2]));
    M.scale(V.set(most[0], most[1], most[2]));
  }
  const e = M.elements;
  return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];
}

/** a shape and what it is drawn with */
export interface Shape {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

interface Dense {
  geometry: THREE.BufferGeometry;
  /** the names of what belongs to its copies and not to its points: shared with the first one */
  shared: string[];
  /** sheets that bend: which two points each new one is between, and what was last copied */
  moves: { name: string; from: THREE.BufferAttribute; to: THREE.BufferAttribute; version: number }[];
  parents: Uint32Array;
  bytes: number;
}

export class Swell {
  readonly uniforms = {
    uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4()) },
    uPush: { value: new Array<number>(RINGS).fill(0) },
  };
  private readonly met = new WeakSet<THREE.Material>();
  /** the finer surfaces that are there (null: one that is fine enough as it is), and those still to come */
  private readonly dense = new Map<THREE.BufferGeometry, Dense | null>();
  private job: Generator<void, void> | null = null;
  private done = false;
  private seen = false;
  /** the surfaces that are drawn with more points at the moment, and what they had before */
  private readonly worn = new Map<THREE.Mesh, { plain: THREE.BufferGeometry; dense: Dense }>();

  private readonly most: number;

  /** `most`: how long the side of a triangle may be while a ring runs (m) */
  constructor(most: number) {
    this.most = most;
  }

  /** from now on a ring can run through this, too. Before its shaders are built */
  let(art: THREE.Object3D) {
    all(art, (o) => {
      for (const m of materials(o)) {
        if (this.met.has(m) || !m.visible) continue;
        this.met.add(m);
        const own = m.onBeforeCompile;
        const key = m.customProgramCacheKey();
        m.onBeforeCompile = (shader, r) => {
          own.call(m, shader, r);
          Object.assign(shader.uniforms, this.uniforms);
          shader.vertexShader = after(shader.vertexShader);
        };
        m.customProgramCacheKey = () => `${key}:ring`;
        if (m.version) m.needsUpdate = true;
      }
    });
  }

  /** all that can be seen is there, on the graphics card too: a ring can run, and no frame has to wait for anything */
  get fit() {
    return this.seen;
  }

  /** work out a little more of the finer surfaces (for so many ms), and `hand` them over. True: they are all there */
  ahead(art: THREE.Object3D, ms: number, hand?: (shapes: readonly Shape[]) => void) {
    if (this.done) return true;
    this.job ??= this.work(art, hand);
    const t0 = performance.now();
    while (performance.now() - t0 < ms)
      if (this.job.next().done) {
        this.job = null;
        this.done = true;
        return true;
      }
    return false;
  }

  /** all of its surfaces, and first those that can be seen now */
  private *work(art: THREE.Object3D, hand?: (shapes: readonly Shape[]) => void): Generator<void, void> {
    const bench = new Bench();
    for (const shown of [true, false]) {
      let ready: Shape[] = [];
      let bytes = 0;
      for (const m of surfaces(art, shown)) {
        if (this.dense.has(m.geometry)) continue;
        yield* this.one(m, bench);
        yield;
        const finer = this.dense.get(m.geometry);
        // (what is hidden now is handed over if a ring ever meets it. So are copies, which have a shader of their own)
        if (!hand || !shown || !finer || (m as unknown as THREE.InstancedMesh).isInstancedMesh) continue;
        ready.push({ geometry: finer.geometry, material: m.material as THREE.Material });
        bytes += finer.bytes;
        if (bytes < PORTION) continue;
        hand(ready);
        [ready, bytes] = [[], 0];
        yield;
      }
      if (ready.length) {
        hand!(ready);
        yield;
      }
      this.seen = true;
    }
  }

  private *one(m: THREE.Mesh, bench?: Bench): Generator<void, void> {
    const g = m.geometry;
    if (m.userData.strips) {
      this.dense.set(g, null);
      return;
    }
    const names = Object.keys(g.attributes).sort((a, b) => Number(b === 'position') - Number(a === 'position'));
    const shared = names.filter((n) => (g.getAttribute(n) as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    const own = names.filter((n) => !shared.includes(n));
    const points: Points[] = [];
    for (const n of own) {
      points.push(numbers(g.getAttribute(n)));
      yield;
    }
    const found = yield* refine(points, g.index?.array ?? null, form(m), this.most, bench);
    this.dense.set(g, found && this.build(g, own, shared, found));
  }

  private build(g: THREE.BufferGeometry, own: string[], shared: string[], fine: { points: Points[]; index: Uint32Array; parents: Uint32Array }): Dense {
    const many = g as THREE.InstancedBufferGeometry;
    const geometry = many.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    if (many.isInstancedBufferGeometry) (geometry as THREE.InstancedBufferGeometry).instanceCount = many.instanceCount;
    const moves: Dense['moves'] = [];
    own.forEach((name, k) => {
      const from = g.getAttribute(name) as THREE.BufferAttribute;
      const to = new THREE.BufferAttribute(fine.points[k].of, fine.points[k].size);
      if (from.usage === THREE.DynamicDrawUsage) moves.push({ name, from, to: to.setUsage(THREE.DynamicDrawUsage), version: from.version });
      geometry.setAttribute(name, to);
    });
    for (const name of shared) geometry.setAttribute(name, g.getAttribute(name));
    geometry.setIndex(new THREE.BufferAttribute(fine.index, 1));
    geometry.boundingSphere = g.boundingSphere;
    geometry.boundingBox = g.boundingBox;
    return { geometry, shared, moves, parents: fine.parents, bytes: fine.points.reduce((sum, p) => sum + p.of.byteLength, fine.index.byteLength) };
  }

  /** once a frame, after the sculpture has moved: where its rings are now (`frame`: the sculpture's own) */
  update(ripple: Ripple, art: THREE.Object3D, frame: THREE.Matrix4) {
    const { uRings, uPush } = this.uniforms;
    // (one that hasn't set off yet moves nothing either)
    if (ripple.rings.every((r) => !r.push)) {
      if (this.worn.size) this.rest();
      uPush.value.fill(0);
      return;
    }
    this.dress(art);
    ripple.rings.forEach((r, i) => {
      V.set(r.x, r.y, r.z).applyMatrix4(frame);
      uRings.value[i].set(V.x, V.y, V.z, r.r);
      uPush.value[i] = r.push;
    });
    for (const [m, { plain, dense }] of this.worn) {
      // (the scene has given it another shape meanwhile)
      if (m.geometry !== dense.geometry) this.worn.delete(m);
      else if (dense.moves.length) this.follow(dense, plain);
    }
  }

  /** what can be seen is drawn with more points, also what has only just come into view */
  private dress(art: THREE.Object3D) {
    for (const m of surfaces(art, true)) {
      if (this.worn.has(m)) continue;
      // (it hasn't been worked out yet)
      if (!this.dense.has(m.geometry)) for (const it = this.one(m); !it.next().done; );
      const dense = this.dense.get(m.geometry);
      if (!dense) continue;
      this.worn.set(m, { plain: m.geometry, dense });
      m.geometry = dense.geometry;
    }
  }

  private rest() {
    for (const [m, { plain, dense }] of this.worn) if (m.geometry === dense.geometry) m.geometry = plain;
    this.worn.clear();
  }

  /** a sheet of paper that is being bent: its finer one is bent the same way */
  private follow({ moves, parents }: Dense, plain: THREE.BufferGeometry) {
    for (const v of moves) {
      if (v.version === v.from.version) continue;
      v.version = v.from.version;
      const size = v.from.itemSize;
      const [a, b] = [v.from.array, v.to.array];
      b.set(a);
      let k = (plain.getAttribute(v.name) as THREE.BufferAttribute).count * size;
      for (let i = 0; i < parents.length; i += 2) for (let j = 0; j < size; j++) b[k++] = (b[parents[i] * size + j] + b[parents[i + 1] * size + j]) / 2;
      v.to.needsUpdate = true;
    }
  }

  /** nobody is here any more: the finer surfaces are only worth their space while somebody is */
  forget() {
    this.rest();
    this.uniforms.uPush.value.fill(0);
    this.job = null;
    this.done = this.seen = false;
    for (const d of this.dense.values()) {
      if (!d) continue;
      // (what it shares with the first one stays with that)
      for (const name of d.shared) d.geometry.deleteAttribute(name);
      d.geometry.dispose();
    }
    this.dense.clear();
  }
}
