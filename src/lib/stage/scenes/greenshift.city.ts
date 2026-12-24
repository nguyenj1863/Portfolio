import * as THREE from 'three';
import { COLORS, ENV_GLSL, GATHER_GLSL, PLACE_GLSL, POKE_GLSL, RIDE_GLSL, SHARED, envUniforms } from '../shared';
import { addOutlineNormals, createHullMaterial, createSolidMaterial, createStippleMaterial, onTiles } from '../stipple/materials';
import { hashString, mulberry32 } from '../stipple/sample';
import { Spring } from '../../motion/spring';
import { clamp01, lerp } from './motion';
import type { Dotted } from '../stipple/dotted';

/**
 * Toronto, small enough to stand in a basin: the real outlines of its 158
 * neighbourhoods as columns that go up and down, its parks as green dots, its
 * tall buildings where the city is tall. Everything comes from
 * public/data/toronto.json (made by assets-src/data/toronto.py).
 *
 * The columns are one mesh, and the trees, houses and towers a few more. What
 * moves is a texture with one texel for every neighbourhood: how high it is,
 * its tint, its light and how much its trees have grown. Whatever belongs to a
 * neighbourhood reads it and goes along.
 */

export interface CityData {
  credit: string;
  since: number;
  /** lengths are tenths of a millimetre */
  tiles: { name: string; at: [number, number]; green: number; rent: number; new: number; km2: number; shape: number[][] }[];
  /** x, z, tile */
  dots: number[];
  /** x, z, size (%), tile */
  trees: number[];
  /** x, z, which way it faces, tile */
  houses: number[];
  /** x, z, width, depth, height, tile */
  towers: number[];
  tram: number[];
  cn: [number, number];
  dome: [number, number];
}

const UNIT = 1e-4;
/** the surface of the lake, and the radius it fills */
export const WATER = 0.18;
export const LAKE = 1.143;
/** half of the gap between two neighbourhoods */
const GAP = 0.0022;
/** the lowest neighbourhood, and how much higher the one furthest from the lake is */
export const LOW = 0.222;
const RISE = 0.36;

/** an outline (x, z, x, z, ...), how high its top is at rest, and what it lies within */
interface Slab {
  tile: number;
  pts: Float32Array;
  top: number;
  box: [number, number, number, number];
}

export interface Tile {
  name: string;
  /** a point well inside it */
  x: number;
  z: number;
  top: number;
  green: number;
  rent: number;
  fresh: number;
  /** the same three, 0..1, as heights */
  v: [number, number, number];
  lift: Spring;
  tint: Spring;
  lit: Spring;
  grow: Spring;
  /** what it goes to once the wave gets there (s from now) */
  wait: number;
  next: { lift: number; tint: number; grow: number };
}

export interface Tower {
  x: number;
  z: number;
  w: number;
  l: number;
  h: number;
  base: number;
  tile: number;
  /** how much of it is lit, and what it is going to */
  lit: number;
  to: number;
}

const inv = new THREE.Matrix4();
const ray = new THREE.Ray();
const P = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function inside(pts: Float32Array, x: number, z: number) {
  let odd = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const zi = pts[i + 1], zj = pts[j + 1];
    if (zi > z !== zj > z && x < ((pts[j] - pts[i]) * (z - zi)) / (zj - zi) + pts[i]) odd = !odd;
  }
  return odd;
}

/** where a ray in the city's frame meets a prism standing on an outline: the distance along it, or Infinity */
function meets(r: THREE.Ray, s: Slab, top: number, ts: number[]) {
  const { origin: o, direction: d } = r;
  ts.length = 0;
  const p = s.pts;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1];
    const den = d.x * ez - d.z * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ax = p[j] - o.x, az = p[j + 1] - o.z;
    const u = (ax * d.z - az * d.x) / den;
    if (u >= 0 && u < 1) ts.push((ax * ez - az * ex) / den);
  }
  ts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < ts.length; i += 2) {
    const [t0, t1] = [Math.max(0, ts[i]), ts[i + 1]];
    if (t1 <= 0) continue;
    const y = o.y + d.y * t0;
    if (y <= top) return y > WATER - 0.02 ? t0 : Infinity;
    const t = (top - o.y) / d.y;
    if (d.y < 0 && t <= t1) return t;
  }
  return Infinity;
}

export class City {
  readonly root = new THREE.Group();
  readonly tiles: Tile[] = [];
  readonly towers: Tower[] = [];
  readonly state: THREE.DataTexture;
  readonly columns: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly skyline: THREE.InstancedMesh;
  /** the neighbourhood and the building under the pointer, from the last time it was looked for */
  over = -1;
  overTower = -1;
  /** the lake's distance to the shore, 0 (land) .. 1 */
  readonly shore: THREE.DataTexture;
  private readonly slabs: Slab[] = [];
  private readonly data: Float32Array;
  private readonly lights: THREE.InstancedBufferAttribute;
  private readonly own: THREE.ShaderMaterial[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(readonly src: CityData) {
    const fit = (x: number, lo: number, hi: number, k = 1) => clamp01((x - lo) / (hi - lo)) ** k;
    src.tiles.forEach((t, i) => {
      const slabs = t.shape.map((flat): Slab => {
        const pts = Float32Array.from(flat, (v) => v * UNIT);
        const box: Slab['box'] = [Infinity, -Infinity, Infinity, -Infinity];
        let cz = 0;
        for (let k = 0; k < pts.length; k += 2) {
          box[0] = Math.min(box[0], pts[k]);
          box[1] = Math.max(box[1], pts[k]);
          box[2] = Math.min(box[2], pts[k + 1]);
          box[3] = Math.max(box[3], pts[k + 1]);
          cz += pts[k + 1] / (pts.length / 2);
        }
        // like a theatre: the further from the lake, the higher; no two neighbours quite the same
        const step = ((hashString(t.name) % 97) / 97 - 0.5) * 0.014;
        return { tile: i, pts, box, top: cz > 0.42 ? 0.205 : LOW + step + RISE * clamp01((0.42 - cz) / 0.92) ** 1.06 };
      });
      this.slabs.push(...slabs);
      const spring = (hz: number, damping: number, at = 0) => new Spring(at, { frequency: hz, damping });
      this.tiles.push({
        name: t.name,
        x: t.at[0] * UNIT,
        z: t.at[1] * UNIT,
        top: 0,
        green: t.green,
        rent: t.rent,
        fresh: t.new,
        v: [fit(t.green, 0, 46, 0.8), fit(t.rent, 980, 2420), fit(t.new / Math.max(0.6, t.km2), 0, 34, 0.62)],
        lift: spring(1.7, 0.55),
        tint: spring(1.5, 1),
        lit: spring(3, 1),
        grow: spring(1.8, 0.5),
        wait: 0,
        next: { lift: 0, tint: 0, grow: 0 },
      });
      const main = slabs.find((s) => inside(s.pts, t.at[0] * UNIT, t.at[1] * UNIT)) ?? slabs[0];
      this.tiles[i].top = main.top;
    });
    this.data = new Float32Array(this.tiles.length * 4);
    this.state = new THREE.DataTexture(this.data, this.tiles.length, 1, THREE.RGBAFormat, THREE.FloatType);
    this.state.needsUpdate = true;

    const mat = this.keep(createSolidMaterial({ face: ['#E2E4DF', '#FCFCFA'], side: ['#7E8581', '#A9AFAB'], faceAxis: [0, 1, 0], baked: true, depth: 0.42, spec: 0.03, poked: true }));
    onTiles(mat, this.state, { tint: true });
    this.columns = new THREE.Mesh(this.prisms(), mat);
    this.columns.name = 'city:columns';
    addOutlineNormals(this.columns.geometry);
    this.columns.add(new THREE.Mesh(this.columns.geometry, this.keep(onTiles(createHullMaterial(0.8), this.state))));
    this.columns.children[0].name = 'city:columns:hull';
    // the shader moves them, so the usual bounds and tests don't hold
    this.columns.frustumCulled = this.columns.children[0].frustumCulled = false;
    this.columns.raycast = (caster, hits) => this.find(caster, hits);

    this.shore = this.distances();
    [this.skyline, this.lights] = this.build();
    this.root.add(this.columns, this.skyline);
  }

  private keep<T extends THREE.ShaderMaterial>(m: T) {
    this.own.push(m);
    return m;
  }

  /** every material that gathers out of dots */
  get materials(): readonly THREE.ShaderMaterial[] {
    return this.own;
  }

  // --- making it ---------------------------------------------------------------

  private prisms() {
    const at: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const tile: number[] = [];
    const index: number[] = [];
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number, t: number) => {
      at.push(x, y, z);
      nor.push(nx, ny, nz);
      col.push(ao, 1, 1, 1);
      tile.push(t);
      return tile.length - 1;
    };
    for (const s of this.slabs) {
      const n = s.pts.length / 2;
      // a little smaller than its outline, so there is a dark line between neighbours
      const ring: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) {
        const [a, b, c] = [(i + n - 1) % n, i, (i + 1) % n].map((k) => [s.pts[k * 2], s.pts[k * 2 + 1]]);
        const n1 = [b[1] - a[1], a[0] - b[0]], n2 = [c[1] - b[1], b[0] - c[0]];
        const l1 = Math.hypot(n1[0], n1[1]) || 1, l2 = Math.hypot(n2[0], n2[1]) || 1;
        const x = n1[0] / l1 + n2[0] / l2, z = n1[1] / l1 + n2[1] / l2;
        const k = GAP / Math.max(0.5, 1 + (n1[0] * n2[0] + n1[1] * n2[1]) / (l1 * l2));
        ring.push(new THREE.Vector2(b[0] - x * k, b[1] - z * k));
      }
      const cap = ring.map((p) => put(p.x, s.top, p.y, 0, 1, 0, 1, s.tile));
      for (const f of THREE.ShapeUtils.triangulateShape(ring, [])) {
        const [a, b, c] = f.map((i) => ring[i]);
        const flip = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
        index.push(cap[f[0]], cap[f[flip ? 2 : 1]], cap[f[flip ? 1 : 2]]);
      }
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = (b.y - a.y) / l, nz = (a.x - b.x) / l;
        // the foot stays under water while the top moves
        const v = [put(a.x, s.top, a.y, nx, 0, nz, 0.96, s.tile), put(b.x, s.top, b.y, nx, 0, nz, 0.96, s.tile), put(b.x, WATER - 0.02, b.y, nx, 0, nz, 0.5, -1), put(a.x, WATER - 0.02, a.y, nx, 0, nz, 0.5, -1)];
        index.push(v[0], v[1], v[2], v[0], v[2], v[3]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('aTile', new THREE.Float32BufferAttribute(tile, 1));
    g.setIndex(index);
    this.geometries.push(g);
    return g;
  }

  /** how far every place in the lake is from the land (exact, by columns and then rows) */
  private distances() {
    const n = 256;
    const far = 1e9;
    const d = new Float64Array(n * n).fill(far);
    const cell = 2.4 / n;
    for (const s of this.slabs) {
      const [i0, i1, j0, j1] = s.box.map((v, k) => Math.max(0, Math.min(n - 1, Math.floor((v + 1.2) / cell) + (k % 2))));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inside(s.pts, (i + 0.5) * cell - 1.2, (j + 0.5) * cell - 1.2)) d[j * n + i] = 0;
    }
    const f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    const pass = (start: number, step: number) => {
      for (let q = 0; q < n; q++) f[q] = d[start + q * step];
      let k = 0;
      v[0] = 0;
      z[0] = -far;
      z[1] = far;
      for (let q = 1; q < n; q++) {
        let x = 0;
        do x = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (x <= z[k] && k-- > 0);
        v[++k] = q;
        z[k] = x;
        z[k + 1] = far;
      }
      k = 0;
      for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        d[start + q * step] = (q - v[k]) ** 2 + f[v[k]];
      }
    };
    for (let i = 0; i < n; i++) pass(i, n);
    for (let j = 0; j < n; j++) pass(j * n, 1);
    const out = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) out[i] = Math.round(clamp01((Math.sqrt(d[i]) * cell) / 0.6) * 255);
    const t = new THREE.DataTexture(out, n, n, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }

  /** how far a place is from the shore (m); 0 on land, up to 0.6 */
  offshore(x: number, z: number) {
    const n = 256;
    const i = Math.floor(((x + 1.2) / 2.4) * n), j = Math.floor(((z + 1.2) / 2.4) * n);
    if (i < 0 || j < 0 || i >= n || j >= n) return 0.6;
    return ((this.shore.image.data as Uint8Array)[j * n + i] / 255) * 0.6;
  }

  private slabAt(x: number, z: number) {
    return this.slabs.find((s) => x >= s.box[0] && x <= s.box[1] && z >= s.box[2] && z <= s.box[3] && inside(s.pts, x, z));
  }

  /** the neighbourhood at a place (-1: none) */
  at(x: number, z: number) {
    return this.slabAt(x, z)?.tile ?? -1;
  }

  /** the ground there: at rest, or as high as it is now */
  ground(x: number, z: number, now = false) {
    const s = this.slabAt(x, z);
    if (!s) return WATER;
    return s.top + (now ? this.tiles[s.tile].lift.value : 0);
  }

  private build(): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] {
    const rnd = mulberry32(501);
    const t = this.src.towers;
    for (let i = 0; i < t.length; i += 6) {
      const [x, z, w, l, h] = [0, 1, 2, 3, 4].map((k) => t[i + k] * UNIT);
      this.towers.push({ x, z, w, l, h, base: this.ground(x, z), tile: t[i + 5], lit: 0, to: 0 });
    }
    // most have something on the roof
    const huts = this.towers.filter((b, i) => b.h > 0.1 && i % 5 !== 2);
    const n = this.towers.length + huts.length;
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    addOutlineNormals(g);
    const size = new Float32Array(n * 3);
    const tile = new Float32Array(n);
    const seed = new Float32Array(n);
    const lit = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    const mat = this.keep(onTiles(createFacade(), this.state));
    const mesh = new THREE.InstancedMesh(g, mat, n);
    const place = (i: number, b: Tower, x: number, y: number, z: number, w: number, h: number, l: number, s: number) => {
      mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.identity(), S.set(w, h, l)));
      size.set([w, h, l], i * 3);
      tile[i] = b.tile;
      seed[i] = s;
    };
    this.towers.forEach((b, i) => place(i, b, b.x, b.base, b.z, b.w, b.h, b.l, 1 + Math.floor(rnd() * 90) + (rnd() < 0.3 ? 100 : 0)));
    huts.forEach((b, k) => {
      const w = b.w * lerp(0.4, 0.7, rnd()), l = b.l * lerp(0.4, 0.7, rnd());
      place(this.towers.length + k, b, b.x + (b.w - w) * (rnd() - 0.5) * 0.7, b.base + b.h, b.z, w, 0.008 + rnd() * 0.012, l, 0);
    });
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(tile, 1));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    g.setAttribute('aLit', lit);
    this.geometries.push(g);
    mesh.name = 'city:skyline';
    mesh.frustumCulled = false;
    const hull = new THREE.InstancedMesh(g, this.keep(onTiles(createHullMaterial(0.9), this.state)), n);
    hull.instanceMatrix = mesh.instanceMatrix;
    hull.frustumCulled = false;
    hull.raycast = () => {};
    hull.name = 'city:skyline:hull';
    mesh.add(hull);
    mesh.raycast = (caster, hits) => this.findTower(caster, hits);
    return [mesh, lit];
  }

  /** the parks: a dot wherever the city keeps a piece of green, at every place they were sampled */
  parks(): Dotted {
    const d = this.src.dots;
    const n = d.length / 3;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rank = new Float32Array(n), tile = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = d[i * 3] * UNIT, z = d[i * 3 + 1] * UNIT;
      pos.set([x, this.ground(x, z) + 0.0008, z], i * 3);
      nor[i * 3 + 1] = 1;
      rank[i] = (i + 0.5) / n;
      tile[i] = d[i * 3 + 2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aAo', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    g.setAttribute('aRank', new THREE.BufferAttribute(rank, 1));
    g.setAttribute('aTile', new THREE.BufferAttribute(tile, 1));
    const material = onTiles(createStippleMaterial({ spacing: 0.0085, matcha: true, flat: 1, rim: 0, ao: 0, density: 2.3, size: 1.12 }), this.state);
    const points = new THREE.Points(g, material);
    points.name = 'city:parks';
    points.renderOrder = 2;
    points.frustumCulled = false;
    this.root.add(points);
    // it has no body of its own: the columns are
    return { mesh: new THREE.Group() as unknown as THREE.Mesh, points, material, paper: null, hull: null, count: n, ms: 0 };
  }

  /** many copies of one piece, standing on the neighbourhoods: [x, z, turn, size] and which one */
  stand(piece: THREE.Mesh, where: { x: number; z: number; turn: number; size: number; tile: number }[], o: { grows?: boolean; hull?: number } = {}) {
    const g = piece.geometry.clone();
    const n = where.length;
    const tile = new Float32Array(n);
    const mat = this.keep(onTiles((piece.material as THREE.ShaderMaterial).clone(), this.state, { grows: o.grows }));
    share(mat, piece.material as THREE.ShaderMaterial);
    mat.uniforms.uTiles.value = this.state;
    const mesh = new THREE.InstancedMesh(g, mat, n);
    where.forEach((w, i) => {
      mesh.setMatrixAt(i, M.compose(P.set(w.x, this.ground(w.x, w.z), w.z), Q.setFromAxisAngle(UP, w.turn), S.setScalar(w.size)));
      tile[i] = w.tile;
    });
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(tile, 1));
    this.geometries.push(g);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.name = `city:${piece.name}`;
    if (o.hull) {
      addOutlineNormals(g);
      const hull = new THREE.InstancedMesh(g, this.keep(onTiles(createHullMaterial(o.hull), this.state, { grows: o.grows })), n);
      hull.instanceMatrix = mesh.instanceMatrix;
      hull.frustumCulled = false;
      hull.raycast = () => {};
      hull.name = `city:${piece.name}:hull`;
      mesh.add(hull);
    }
    this.root.add(mesh);
    return mesh;
  }

  // --- the pointer -----------------------------------------------------------------

  private find(caster: THREE.Raycaster, hits: THREE.Intersection[]) {
    ray.copy(caster.ray).applyMatrix4(inv.copy(this.columns.matrixWorld).invert());
    const ts: number[] = [];
    let best = Infinity;
    this.over = -1;
    for (const s of this.slabs) {
      const t = meets(ray, s, s.top + this.tiles[s.tile].lift.value, ts);
      if (t >= best) continue;
      best = t;
      this.over = s.tile;
    }
    if (this.over >= 0) this.report(caster, hits, best, this.columns);
  }

  private findTower(caster: THREE.Raycaster, hits: THREE.Intersection[]) {
    ray.copy(caster.ray).applyMatrix4(inv.copy(this.skyline.matrixWorld).invert());
    const { origin: o, direction: d } = ray;
    let best = Infinity;
    this.overTower = -1;
    this.towers.forEach((b, i) => {
      const y = b.base + this.tiles[b.tile].lift.value;
      let t0 = 0, t1 = best;
      const lo = [b.x - b.w / 2, y, b.z - b.l / 2], hi = [b.x + b.w / 2, y + b.h, b.z + b.l / 2];
      const from = [o.x, o.y, o.z], to = [d.x, d.y, d.z];
      for (let k = 0; k < 3; k++) {
        const a = (lo[k] - from[k]) / to[k], c = (hi[k] - from[k]) / to[k];
        t0 = Math.max(t0, Math.min(a, c));
        t1 = Math.min(t1, Math.max(a, c));
      }
      if (t0 < t1) {
        best = t0;
        this.overTower = i;
      }
    });
    if (this.overTower >= 0) this.report(caster, hits, best, this.skyline);
  }

  private report(caster: THREE.Raycaster, hits: THREE.Intersection[], t: number, object: THREE.Object3D) {
    const point = ray.at(t, new THREE.Vector3()).applyMatrix4(object.matrixWorld);
    hits.push({ distance: caster.ray.origin.distanceTo(point), point, object });
  }

  // --- moving it ----------------------------------------------------------------------

  /** a wave of change that sets out from a place */
  set(from: { x: number; z: number }, speed: number, to: (t: Tile, i: number) => Tile['next']) {
    this.tiles.forEach((t, i) => {
      t.next = to(t, i);
      t.wait = Math.max(1e-6, Math.hypot(t.x - from.x, t.z - from.z) / speed);
    });
  }

  /** the neighbourhoods round a place get a knock that runs outward */
  knock(x: number, z: number, k: number, reach = 0.5) {
    for (const t of this.tiles) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < reach) t.lift.kick(k * (1 - d / reach) ** 1.5);
    }
  }

  update(dt: number) {
    const d = this.data;
    let moved = false;
    this.tiles.forEach((t, i) => {
      if (t.wait > 0) {
        t.wait -= dt;
        if (t.wait <= 0) {
          t.lift.target = t.next.lift;
          t.tint.target = t.next.tint;
          t.grow.target = t.next.grow;
        }
      }
      for (const s of [t.lift, t.tint, t.lit, t.grow]) s.step(dt);
      const k = i * 4;
      if (d[k] !== t.lift.value || d[k + 1] !== t.tint.value || d[k + 2] !== t.lit.value || d[k + 3] !== t.grow.value) {
        d[k] = t.lift.value;
        d[k + 1] = t.tint.value;
        d[k + 2] = t.lit.value;
        d[k + 3] = t.grow.value;
        moved = true;
      }
    });
    if (moved) this.state.needsUpdate = true;
    let lit = false;
    this.towers.forEach((b, i) => {
      if (b.lit === b.to) return;
      b.lit = b.lit < b.to ? Math.min(b.to, b.lit + dt * 1.5) : Math.max(b.to, b.lit - dt * 2.2);
      this.lights.setX(i, b.lit);
      lit = true;
    });
    if (lit) this.lights.needsUpdate = true;
  }

  /** everything where it is going, at once */
  settle() {
    for (const t of this.tiles) {
      t.wait = 0;
      t.lift.snap(t.next.lift);
      t.tint.snap(t.next.tint);
      t.grow.snap(t.next.grow);
      t.lit.snap(t.lit.target);
    }
    this.towers.forEach((b, i) => {
      b.lit = b.to;
      this.lights.setX(i, b.lit);
    });
    this.lights.needsUpdate = true;
    this.update(0);
  }

  dispose() {
    for (const m of this.own) m.dispose();
    for (const g of this.geometries) g.dispose();
    this.state.dispose();
    this.shore.dispose();
  }
}

/** a cloned material keeps reading the stage's shared values */
function share(m: THREE.ShaderMaterial, from: THREE.ShaderMaterial) {
  for (const k of Object.keys(from.uniforms)) if (k !== 'uAppear') m.uniforms[k] = from.uniforms[k];
}

// ---------------------------------------------------------------------------
// Buildings: a box each, with as many windows as fit
// ---------------------------------------------------------------------------

const FACADE_VERT = /* glsl */ `
${POKE_GLSL}
${PLACE_GLSL}
${RIDE_GLSL}
attribute vec3 aSize;
attribute float aSeed;
attribute float aLit;
varying vec3 vNv;
varying vec2 vUv;
flat varying vec2 vWindows;
flat varying float vSeed;
varying float vLit;
void main() {
  mat4 m = placeOf();
  vec4 at = vec4(ride(m, position, normal), 1.0);
  vNv = viewNormal(normal);
  vUv = uv;
  float across = abs(normal.x) > 0.5 ? aSize.z : aSize.x;
  // none on the roof, or on what stands on it
  vWindows = abs(normal.y) > 0.5 || aSeed < 0.5 ? vec2(0.0) : max(vec2(1.0), floor(vec2(across / 0.0122, aSize.y / 0.0150) + 0.5));
  vSeed = aSeed;
  vLit = aLit;
  gl_Position = projectionMatrix * viewMatrix * at;
}
`;

const FACADE_FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform vec3 uPale[2];
uniform vec3 uDark[2];
uniform vec3 uGlow;
varying vec3 vNv;
varying vec2 vUv;
flat varying vec2 vWindows;
flat varying float vSeed;
varying float vLit;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed * 7.13) * 43758.5453); }
void main() {
  gather(gl_FragCoord.xy);
  int th = envAt(gl_FragCoord.xy) > 0.5 ? 1 : 0;
  bool black = vSeed > 99.5;
  vec3 wall = black ? uDark[th] : uPale[th] * (0.9 + 0.1 * hash(vec2(3.0, 9.0)));
  vec3 glass = black ? mix(uDark[th], uPale[th], 0.42) : uDark[th];
  vec3 n = normalize(vNv);
  float light = 0.52 + 0.52 * max(dot(n, uKeyV), 0.0) + 0.16 * max(dot(n, uFillV), 0.0);
  // darker where it stands among others
  light *= mix(0.72, 1.0, smoothstep(0.0, 0.35, vUv.y + (vWindows.x < 0.5 ? 1.0 : 0.0)));
  vec3 col = wall * light;
  if (vWindows.x > 0.5) {
    vec2 c = vUv * vWindows;
    vec2 id = floor(c);
    vec2 w = max(fwidth(c), vec2(1e-4));
    vec2 e = smoothstep(vec2(0.0), w, vec2(0.31, 0.32) - abs(fract(c) - 0.5) + w * 0.5);
    // too small to draw one by one: their mean tone
    float win = mix(e.x * e.y, 0.38, smoothstep(0.38, 0.75, max(w.x, w.y)));
    // the lights go on from the ground up, not quite in order
    float when = (id.y + 0.5) / vWindows.y * 0.7 + hash(id) * 0.3;
    float on = smoothstep(when - 0.03, when + 0.03, vLit * 1.06 - 0.03);
    col = mix(col, mix(glass * light, uGlow, on), win);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function createFacade() {
  return new THREE.ShaderMaterial({
    name: 'stage:facade',
    uniforms: {
      ...envUniforms(),
      uAppear: { value: 1 },
      uKeyV: SHARED.uKeyV,
      uFillV: SHARED.uFillV,
      uPoke: SHARED.uPoke,
      uPokeK: SHARED.uPokeK,
      uPale: { value: [new THREE.Color('#E2E4DF'), new THREE.Color('#FBFBF8')] },
      uDark: { value: [new THREE.Color('#454B47'), new THREE.Color('#3B403D')] },
      uGlow: { value: COLORS.accent.d.value },
    },
    vertexShader: FACADE_VERT,
    fragmentShader: FACADE_FRAG,
  });
}
