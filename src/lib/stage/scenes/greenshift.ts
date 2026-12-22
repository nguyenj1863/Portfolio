import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS } from '../type';
import { DotTrail } from '../annotate';
import { backOut, clamp01, easeIn, easeOut, inOut, smooth, win } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { circlePath } from './canvas';
import type { CameraPose } from './legacy';
import type { EnterMode, SceneContext, StageScene } from './legacy';

/**
 * GreenShift Toronto: the breathing city.
 *
 * A miniature, not-to-scale Toronto seen from the lake. The streets are
 * drawn on bare land; the buildings rise out of it district by district, the
 * CN Tower last and tallest, and traffic starts along the lake: cars, a
 * streetcar on the waterfront, a ferry to the island. Windows come on in
 * the towers and a dotted grid sweeps the city (the 500 m grid GreenShift
 * scores). Then a small green tree comes up by the water, and more follow:
 * along the shore, down the streets, through High Park and the Don Valley,
 * on the island. A green trail draws itself along the waterfront and bikes
 * come out on it, roofs and parks turn green, and the city breathes. Then
 * the green goes back into the ground, the buildings after it, and the
 * streets wait for the next loop.
 *
 * It is an illustration, not a map: no place is scored and no outcome is
 * claimed. Everything is a function of the loop's time.
 */

// street signs standing in the city: two by the water, two at the back where the plates clear the low-rises
const G = 0.012;
const TECH: Placement[] = [
  { id: 'python', kind: 'sign', at: [-1.02, G, 0.16], planted: true, pole: 0.44, scale: 0.6 },
  { id: 'flask', kind: 'sign', at: [-0.66, G, -0.62], planted: true, pole: 0.74, scale: 0.58 },
  { id: 'react', kind: 'sign', at: [0.8, G, -0.6], planted: true, pole: 0.74, scale: 0.58 },
  { id: 'gemini', kind: 'sign', at: [1.2, G, 0.2], planted: true, pole: 0.44, scale: 0.6 },
];

const POSE_WIDE: CameraPose = { target: [0.02, 0.46, -0.24], az: 0, el: 17, fov: 26, fit: [2.95, 2.5], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.0, 0.5, -0.26], az: 0, el: 20, fov: 32, fit: [3.0, 2.8], frac: [0.98, 0.42], shift: [0, 0.4] };

/** the loop (seconds) */
const T = {
  traffic: 3.4,
  detail: 4.4,
  scan: 6.5,
  scanned: 8.5,
  first: 8.7,
  trees: 9.7,
  trail: 12.2,
  roofs: 13.8,
  parks: 14.5,
  exhale: 20.2,
  sink: 21.5,
  len: 24.0,
  still: 17.6,
};

/** the clusters rise in this order (name, start) */
const RISE: [string, number][] = [
  ['b_west', 0.3],
  ['b_midwest', 0.6],
  ['dome', 0.9],
  ['b_condo', 1.15],
  ['cntower', 1.35],
  ['b_core_s', 1.8],
  ['b_core_n', 2.1],
  ['cityhall', 2.35],
  ['b_north', 2.55],
  ['b_yonge', 2.8],
  ['b_east', 3.0],
];
const RISE_DUR = 0.9;
/** the height the data grid floats at, over everything but the tower */
const GRID_H = 0.98;
const TOWER_DUR = 1.5;
const SINK_STEP = 0.11;
const SINK_DUR = 0.6;

/** the trees come up in this order (the first one alone) */
const GROVES: [string, number][] = [
  ['t_shore', 0],
  ['t_street', 0.55],
  ['t_highpark', 1.1],
  ['t_don', 1.65],
  ['t_island', 2.2],
  ['t_north', 2.75],
];
const GROW = 0.9;

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();

const within = (t: number, a: number, b: number) => t >= a && t < b;
/** a sine that makes a whole number of cycles in the loop */
const cyc = (t: number, n: number, phase = 0) => Math.sin((t / T.len) * n * Math.PI * 2 + phase);

interface Lane {
  pts: THREE.Vector3[];
  len: number[];
  total: number;
}

function lane(pts: THREE.Vector3[]): Lane {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return { pts, len, total: len[len.length - 1] };
}

/** a point along a lane, and the way it is heading */
function along(l: Lane, s: number, out: THREE.Vector3, dir: THREE.Vector3) {
  const d = Math.max(0, Math.min(l.total, s));
  let i = 1;
  while (i < l.len.length - 1 && l.len[i] < d) i++;
  const a = l.pts[i - 1];
  const b = l.pts[i];
  const u = (d - l.len[i - 1]) / Math.max(1e-6, l.len[i] - l.len[i - 1]);
  out.lerpVectors(a, b, u);
  dir.subVectors(b, a).normalize();
  return out;
}

interface Rider {
  mesh: THREE.Object3D;
  lane: Lane;
  speed: number;
  phase: number;
  /** when it is about (loop seconds) */
  from: number;
  to: number;
  lift: number;
  kind: 'car' | 'bike' | 'tram';
  /** when it was clicked (it hops) */
  hop?: number;
}

export async function createGreenShift(ctx: SceneContext): Promise<StageScene> {
  const s = new GreenShiftScene(ctx);
  await s.build();
  return s;
}

class GreenShiftScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private world = new THREE.Group();
  private solids = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private dotted = new Map<THREE.Object3D, Dotted>();
  private own = new Map<Dotted, number>();
  private tech!: TechObjects;
  private mats: THREE.Material[] = [];

  private riders: Rider[] = [];
  private ferry!: THREE.Mesh;
  private ferryLane!: Lane;
  private beacon!: THREE.Mesh;
  private grid!: { lines: DotTrail; cells: DotTrail };
  private trail!: DotTrail;
  private rings: { trail: DotTrail; t: number; p: THREE.Vector3; r: number; dur: number; rise: number }[] = [];
  private land = { top: 0.012, street: 0.0144, track: 0.343, trail: 0.374 };

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private camLocal = new THREE.Vector3();
  private poke: Record<string, number> = {};

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing;
    const gltf = await loadGLB('/models/stage/greenshift.glb');
    const meshes = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = meshes.get(n);
      if (!x) throw new Error(`greenshift.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:greenshift';
    this.group.add(this.world);
    this.world.add(this.solids);

    const CLUSTERS = RISE.map((r) => r[0]);
    const WINDOWS = ['w_core_s', 'w_core_n', 'w_condo', 'w_yonge'];
    const TREES = ['t_first', ...GROVES.map((g) => g[0])];
    for (const n of ['ground', ...CLUSTERS, ...WINDOWS, ...TREES, 'roofs', 'parks', 'car', 'streetcar', 'bike', 'ferry']) get(n);
    const n = this.node;
    for (const k of ['ground', ...CLUSTERS, ...TREES, 'roofs', 'parks', 'streetcar']) this.world.add(n[k]);
    // a tower's windows ride with it
    for (const w of WINDOWS) {
      const b = n[`b_${w.slice(2)}`];
      b.add(n[w]);
      n[w].position.set(0, 0, 0);
    }
    const g = n.ground.userData as Record<string, unknown>;
    this.land = {
      top: (g.land as number) ?? 0.012,
      street: (g.street as number) ?? 0.0144,
      track: (g.track as number) ?? 0.343,
      trail: (g.trail as number) ?? 0.374,
    };

    const dots = (mesh: THREE.Mesh, f: number, opts: Partial<Parameters<typeof dotMesh>[1]> = {}) =>
      dotMesh(mesh, { spacing: S * f, albedo: 0.95, rim: 0.25, hull: 0.7, ...opts });
    // the farther a cluster stands, the wider its dots (so they look as dense on screen); the city has a lot of wall
    const F: Record<string, number> = { b_west: 0.85, b_midwest: 0.95, b_condo: 0.8, b_core_s: 0.85, b_core_n: 0.95, b_north: 1.25, b_yonge: 1.05, b_east: 1.0 };
    const jobs: [THREE.Mesh, Promise<Dotted>][] = [
      [n.ground, dots(n.ground, 1.6, { hull: 0, rim: 0, albedo: 1.0 })],
      [n.cntower, dots(n.cntower, 0.62, { hull: 0.8 })],
      [n.dome, dots(n.dome, 0.75)],
      [n.cityhall, dots(n.cityhall, 0.72)],
      [n.streetcar, dots(n.streetcar, 0.45, { hull: 0.7 })],
      [n.roofs, dots(n.roofs, 0.85, { accent: 1, hull: 0, rim: 0 })],
      [n.parks, dots(n.parks, 1.3, { accent: 1, hull: 0, rim: 0 })],
    ];
    for (const c of CLUSTERS) if (F[c]) jobs.push([n[c], dots(n[c], F[c])]);
    for (const w of WINDOWS) jobs.push([n[w], dots(n[w], w === 'w_core_n' || w === 'w_yonge' ? 0.8 : 0.65, { hull: 0, rim: 0 })]);
    for (const t of TREES) jobs.push([n[t], dots(n[t], t === 't_first' ? 0.5 : 0.66, { accent: 1, hull: 0.6, hullAccent: 1, rim: 0.2 })]);
    const [done, tech] = await Promise.all([Promise.all(jobs.map((j) => j[1])), TechObjects.create('sign', TECH, this.ctx.camera)]);
    done.forEach((d, i) => {
      this.parts.push(d);
      this.points += d.count;
      this.dotted.set(jobs[i][0], d);
    });
    this.tech = tech;
    this.group.add(tech.group);

    this.buildTraffic();
    this.buildMarks();

    this.pickables = [
      ...CLUSTERS.map((c) => n[c]),
      ...TREES.map((t) => n[t]),
      n.streetcar,
      this.ferry,
      ...this.riders.filter((r) => r.kind !== 'tram').map((r) => r.mesh),
      n.ground,
      ...tech.pickables,
    ];
    this.enter('still');
  }

  // --- traffic --------------------------------------------------------------

  private buildTraffic() {
    const n = this.node;
    const g = n.ground.userData as Record<string, unknown>;
    const R = (g.r as number) ?? 1.3;
    const ew = (g.ew as number[][]) ?? [[0.31, 0.034]];
    const ns = (g.ns as number[][]) ?? [];
    const don = (g.don as number[][]) ?? [];
    const dvp = (g.dvp as number) ?? -0.088;
    const top = this.land.street + 0.0004;
    const span = (z: number, m = 0.06) => Math.sqrt(Math.max(0, R * R - z * z)) - m;
    const ew0 = (z: number, dir: 1 | -1) => {
      const x = span(z);
      return lane([new THREE.Vector3(-x * dir, top, z), new THREE.Vector3(x * dir, top, z)]);
    };
    const lakeshore = ew[0][0];
    const yonge = ns.find((s) => Math.abs(s[0] - 0.56) < 0.05)?.[0] ?? 0.56;
    const yongeLane = (dir: 1 | -1) => {
      const x = yonge + dir * 0.007;
      const back = -span(x, 0.08);
      const front = lakeshore - 0.02;
      return lane(dir > 0 ? [new THREE.Vector3(x, top, back), new THREE.Vector3(x, top, front)] : [new THREE.Vector3(x, top, front), new THREE.Vector3(x, top, back)]);
    };
    const dvpLane = (dir: 1 | -1) => {
      const pts = don.map(([x, z]) => new THREE.Vector3(x + dvp + dir * 0.006, top, z)).filter((p) => Math.hypot(p.x, p.z) < R - 0.07);
      return lane(dir > 0 ? pts : pts.reverse());
    };
    const carGeo = n.car.geometry;
    const carMat = createSolidMaterial({ face: ['#9CA19D', '#5C615D'], side: ['#6E736F', '#3F4441'], faceAxis: [0, 1, 0], spec: 0.25 });
    const bikeMat = createSolidMaterial({ face: ['#C9CCC8', '#3A3F3C'], side: ['#9CA19D', '#262A27'], faceAxis: [0, 1, 0], spec: 0.1 });
    const ferryMat = createSolidMaterial({ face: ['#E4E6E1', '#F3F4EF'], side: ['#9CA19D', '#A9AEA9'], faceAxis: [0, 1, 0], spec: 0.3 });
    this.mats.push(carMat, bikeMat, ferryMat);
    const car = (l: Lane, speed: number, phase: number, from: number, to: number) => {
      const m = new THREE.Mesh(carGeo, carMat);
      m.name = 'car';
      this.solids.add(m);
      this.riders.push({ mesh: m, lane: l, speed, phase, from, to, lift: 0, kind: 'car' });
    };
    // the lake shore both ways; two of them turn off when the trail opens
    car(ew0(lakeshore + 0.009, 1), 0.2, 0.1, T.traffic, T.trail + 0.6);
    car(ew0(lakeshore + 0.009, 1), 0.2, 1.3, T.traffic, T.sink - 0.2);
    car(ew0(lakeshore - 0.009, -1), 0.18, 0.6, T.traffic + 0.3, T.trail + 0.9);
    car(ew0(lakeshore - 0.009, -1), 0.18, 1.8, T.traffic + 0.3, T.sink - 0.2);
    car(yongeLane(1), 0.15, 0.3, T.traffic + 0.4, T.sink - 0.3);
    car(yongeLane(-1), 0.15, 1.0, T.traffic + 0.6, T.sink - 0.3);
    if (don.length > 2) {
      car(dvpLane(1), 0.19, 0.2, T.traffic + 0.2, T.sink - 0.3);
      car(dvpLane(-1), 0.19, 0.9, T.traffic + 0.5, T.sink - 0.3);
    }
    // the streetcar along the water
    const tz = this.land.track;
    this.riders.push({ mesh: n.streetcar, lane: ew0(tz, 1), speed: 0.13, phase: 0.55, from: T.traffic, to: T.sink - 0.1, lift: 0, kind: 'tram' });
    // bikes on the trail, once it is there
    const trailZ = this.land.trail;
    for (const [dir, speed, phase] of [
      [1, 0.09, 0.2],
      [-1, 0.085, 0.9],
      [1, 0.095, 1.5],
    ] as const) {
      const m = new THREE.Mesh(n.bike.geometry, bikeMat);
      m.name = 'bike';
      this.solids.add(m);
      this.riders.push({ mesh: m, lane: ew0(trailZ + dir * 0.005, dir), speed, phase, from: T.trail + 0.5 + phase * 0.3, to: T.exhale + 0.4, lift: 0, kind: 'bike' });
    }
    // the ferry crosses to the island and back
    const isl = (g.island as number[][]) ?? [[0.1, 0.63]];
    const mid = isl[Math.floor(isl.length / 2)];
    const shoreZ = ((g.shore as number[]) ?? [0.445])[0];
    this.ferry = new THREE.Mesh(n.ferry.geometry, ferryMat);
    this.ferry.name = 'ferry';
    this.solids.add(this.ferry);
    this.ferryLane = lane([new THREE.Vector3(mid[0] - 0.1, 0.002, shoreZ + 0.04), new THREE.Vector3(mid[0] - 0.02, 0.002, mid[1] - 0.075)]);
    n.car.visible = n.bike.visible = n.ferry.visible = false;
  }

  private buildMarks() {
    // the GreenShift grid: lines every cell, laid column by column so drawing sweeps west to east
    const g = this.node.ground.userData as Record<string, unknown>;
    const R = (g.r as number) ?? 1.3;
    const cell = 0.26;
    // the grid floats over the skyline as a layer of data, then settles into the city
    const h = GRID_H;
    const paths: THREE.Vector3[][] = [];
    const xs: number[] = [];
    for (let x = -R + 0.08; x <= R - 0.08; x += cell) xs.push(x);
    const zBack = (x: number) => -Math.sqrt(Math.max(0, R * R - x * x)) + 0.06;
    const zFront = 0.3;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      paths.push([new THREE.Vector3(x, h, zFront), new THREE.Vector3(x, h, zBack(x))]);
      if (i > 0) {
        const x0 = xs[i - 1];
        for (let z = zFront; z >= -R; z -= cell) {
          if (z < zBack(x0) || z < zBack(x)) break;
          paths.push([new THREE.Vector3(x0, h, z), new THREE.Vector3(x, h, z)]);
        }
      }
    }
    const lines = new DotTrail(2600, 1.9, 'ink');
    lines.set(paths, 0.017);
    lines.fade = 0;
    // three cells, outlined and hatched in the accent once the sweep has passed them
    const cells = new DotTrail(700, 2.3, 'accent');
    const box = (x0: number, z0: number) => {
      const y = h + 0.002;
      const out = [new THREE.Vector3(x0, y, z0), new THREE.Vector3(x0 + cell, y, z0), new THREE.Vector3(x0 + cell, y, z0 - cell), new THREE.Vector3(x0, y, z0 - cell), new THREE.Vector3(x0, y, z0)];
      return out;
    };
    const hatch = (x0: number, z0: number) => {
      const y = h + 0.002;
      const out: THREE.Vector3[][] = [];
      for (let k = 1; k < 5; k++) {
        const u = (k / 5) * cell;
        out.push([new THREE.Vector3(x0 + u, y, z0), new THREE.Vector3(x0, y, z0 - u)]);
        out.push([new THREE.Vector3(x0 + cell, y, z0 - u), new THREE.Vector3(x0 + u, y, z0 - cell)]);
      }
      return out;
    };
    const pick = [
      [xs[1], zFront - cell * 2],
      [xs[4], zFront - cell * 3],
      [xs[7], zFront - cell * 1],
    ].filter(([x]) => x !== undefined) as [number, number][];
    cells.set(
      pick.flatMap(([x, z]) => [box(x, z), ...hatch(x, z)]),
      0.014,
    );
    cells.fade = 0;
    this.solids.add(lines.points, cells.points);
    this.grid = { lines, cells };
    // the waterfront trail
    const tz = this.land.trail;
    const tx = Math.sqrt(R * R - tz * tz) - 0.05;
    const trail = new DotTrail(260, 2.3, 'accent');
    const tpts: THREE.Vector3[] = [];
    for (let k = 0; k <= 40; k++) tpts.push(new THREE.Vector3(-tx + (2 * tx * k) / 40, this.land.top + 0.0026, tz));
    trail.set([tpts], 0.012);
    trail.fade = 0;
    this.solids.add(trail.points);
    this.trail = trail;
    // the light on the tower's mast
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 12, 8), new THREE.MeshBasicMaterial({ color: PALETTE.emerald, toneMapped: false }));
    beacon.position.set(0, 1.3 + 0.004, 0);
    this.node.cntower.add(beacon);
    this.mats.push(beacon.material as THREE.Material);
    this.beacon = beacon;
    // rings: a sprout, a pulse up the tower, a bell
    const circle = circlePath(40);
    for (let i = 0; i < 6; i++) {
      const t = new DotTrail(48, 2.2, 'accent');
      t.set([circle], 0.12);
      t.draw = 1;
      t.fade = 0;
      this.solids.add(t.points);
      this.rings.push({ trail: t, t: -9, p: new THREE.Vector3(), r: 0.1, dur: 0.6, rise: 0 });
    }
  }

  private ring(p: THREE.Vector3, r: number, dur: number, rise = 0) {
    const free = this.rings.reduce((a, b) => (a.t < b.t ? a : b));
    free.t = this.clock;
    free.p.copy(p);
    free.r = r;
    free.dur = dur;
    free.rise = rise;
  }

  // --- the contract ---------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? T.still : 0;
    if (mode === 'still') this.round = 0;
    this.prev = this.seq - 1e-3;
    for (const r of this.rings) r.t = -9;
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.tech.hover(o && this.tech.owns(o) ? o : null);
  }

  pick(o: THREE.Object3D) {
    if (this.tech.owns(o)) {
      this.tech.poke(o);
      return;
    }
    const now = this.clock;
    const n = this.node;
    if (o === n.cntower) {
      this.poke.cntower = now;
      this.ring(V1.set(n.cntower.position.x, 0.05, n.cntower.position.z), 0.09, 1.3, 1.1);
      return;
    }
    if (o === n.streetcar) {
      this.poke.streetcar = now;
      this.ring(V1.copy(n.streetcar.position).setY(0.08), 0.05, 0.6);
      return;
    }
    if (o === this.ferry) {
      this.poke.ferry = now;
      return;
    }
    if (o === n.ground) {
      this.poke.ground = now;
      return;
    }
    const rider = this.riders.find((r) => r.mesh === o);
    if (rider) {
      rider.hop = now;
      return;
    }
    if (o.name) {
      this.poke[o.name] = now;
      if (o.name.startsWith('t_')) this.ring(V1.copy(o.position).setY(this.land.top + 0.004), 0.12, 0.7);
    }
  }

  update(dt: number) {
    if (this.playing) {
      this.seq += dt;
      if (this.seq >= T.len) {
        this.seq -= T.len;
        this.prev -= T.len;
        this.round++;
      }
    }
    this.clock += dt;
    this.apply(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------

  private apply(dt: number) {
    void dt;
    const t = this.reduced ? T.still : this.seq;
    this.group.updateMatrixWorld(true);
    this.camLocal.copy(this.ctx.camera.position);
    this.world.worldToLocal(this.camLocal);
    this.prev = this.seq;
    this.buildings(t);
    this.greenery(t);
    this.traffic(t);
    this.marks(t);
    this.presence();
  }

  private setOwn(mesh: THREE.Object3D, k: number) {
    const d = this.dotted.get(mesh);
    if (d) this.own.set(d, k);
    mesh.visible = k > 0.002;
  }

  private presence() {
    for (const d of this.parts) {
      const k = this.own.get(d) ?? 1;
      const a = this.appear * k;
      d.material.uniforms.uAppear.value = a;
      d.material.uniforms.uScatter.value = k < 0.999 ? 0.22 : this.scatter;
      if (d.paper) d.paper.visible = a > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = a > 0.95;
    }
  }

  private labelK() {
    return clamp01((this.appear - 0.6) / 0.4);
  }

  // --- the city -------------------------------------------------------------

  private buildings(t: number) {
    const n = this.node;
    const still = this.reduced;
    RISE.forEach(([name, t0], i) => {
      const mesh = n[name];
      const dur = name === 'cntower' ? TOWER_DUR : RISE_DUR;
      const up = still ? 1 : win(t, t0, t0 + dur);
      const s0 = T.sink + (RISE.length - 1 - i) * SINK_STEP;
      const down = still ? 0 : win(t, s0, s0 + SINK_DUR);
      let sy = backOut(up, name === 'cntower' ? 1.1 : 1.6) * (1 - easeIn(down));
      // a bounce when clicked
      const tap = this.clock - (this.poke[name] ?? -9);
      if (within(tap, 0, 0.7)) sy *= 1 - 0.08 * Math.sin(tap * 18) * (1 - tap / 0.7);
      mesh.scale.set(1, Math.max(0.002, sy), 1);
      this.setOwn(mesh, clamp01(up * 1.8) * (1 - down));
    });
    // windows come on once the towers are up, and go before they sink
    ['w_core_s', 'w_core_n', 'w_condo', 'w_yonge'].forEach((w, i) => {
      const on = still ? 1 : smooth(win(t, T.detail + i * 0.25, T.detail + i * 0.25 + 0.7)) * (1 - smooth(win(t, T.sink - 0.4, T.sink)));
      this.setOwn(n[w], on);
    });
    // the tower's light blinks once the city is lit
    const lit = still || within(t, T.detail, T.sink);
    const tap = this.clock - (this.poke.cntower ?? -9);
    const blink = this.clock % 1.6 < 0.8 || within(tap, 0, 1.2);
    this.beacon.visible = lit && blink && this.appear > 0.75;
    this.beacon.scale.setScalar(within(tap, 0, 1.2) ? 1.6 : 1);
  }

  private greenery(t: number) {
    const n = this.node;
    const still = this.reduced;
    const exhale = still ? 0 : smooth(win(t, T.exhale, T.exhale + 1.1));
    // the first tree: a sapling by the water
    const first = still ? 1 : win(t, T.first, T.first + 1.1);
    const f = n.t_first;
    const fs = backOut(first, 2.2) * (1 - exhale);
    f.scale.setScalar(Math.max(0.002, fs * (1 + 0.03 * cyc(t, 9))));
    this.setOwn(f, clamp01(first * 2) * (1 - exhale));
    // the rest, grove by grove, breathing a little once grown
    GROVES.forEach(([name, dt], i) => {
      const m = n[name];
      const g0 = T.trees + dt;
      const up = still ? 1 : win(t, g0, g0 + GROW);
      const leave = still ? 0 : smooth(win(t, T.exhale + i * 0.12, T.exhale + i * 0.12 + 0.9));
      const breathe = 1 + 0.035 * cyc(t, 6, i * 1.3) * smooth(win(t, g0 + GROW, g0 + GROW + 1));
      const tap = this.clock - (this.poke[name] ?? -9);
      const shake = within(tap, 0, 0.8) ? 0.1 * Math.sin(tap * 16) * (1 - tap / 0.8) : 0;
      m.scale.set(1, Math.max(0.002, backOut(up, 1.4) * (1 - leave) * (breathe + shake)), 1);
      this.setOwn(m, clamp01(up * 1.6) * (1 - leave));
    });
    // green roofs, then the parks
    const roofs = still ? 1 : smooth(win(t, T.roofs, T.roofs + 1.0)) * (1 - smooth(win(t, T.exhale + 0.2, T.exhale + 0.9)));
    this.setOwn(n.roofs, roofs);
    const parks = still ? 1 : smooth(win(t, T.parks, T.parks + 1.3)) * (1 - smooth(win(t, T.exhale + 0.4, T.exhale + 1.2)));
    this.setOwn(n.parks, parks);
  }

  // --- traffic --------------------------------------------------------------

  private traffic(t: number) {
    const still = this.reduced;
    const ld = this.labelK();
    for (const r of this.riders) {
      const life = still ? 1 : smooth(win(t, r.from, r.from + 0.5)) * (1 - smooth(win(t, r.to - 0.5, r.to)));
      const s = (((r.phase * r.lane.total + r.speed * t) % r.lane.total) + r.lane.total) % r.lane.total;
      along(r.lane, s, r.mesh.position, V2);
      // in and out at the ends of the road
      const edge = Math.min(1, s / 0.06, (r.lane.total - s) / 0.06);
      const k = life * edge;
      r.mesh.rotation.set(0, Math.atan2(-V2.z, V2.x), 0);
      const hop = this.clock - (r.hop ?? -9);
      r.mesh.position.y += within(hop, 0, 0.4) ? Math.sin((hop / 0.4) * Math.PI) * 0.03 : 0;
      if (r.kind === 'tram') {
        r.mesh.scale.setScalar(Math.max(0.002, Math.min(1, k * 1.2)));
        this.setOwn(r.mesh, k);
        const bell = this.clock - (this.poke.streetcar ?? -9);
        if (within(bell, 0, 0.6)) r.mesh.position.y += 0.004 * Math.sin(bell * 40);
      } else {
        r.mesh.scale.setScalar(Math.max(0.002, k));
        r.mesh.visible = k > 0.01 && this.appear > 0.75;
      }
    }
    // the ferry: out to the island, a wait, and back
    const fl = this.ferryLane;
    const period = 8;
    const u = (((t - T.traffic) % period) + period) % period;
    const go = u < 3 ? inOut(u / 3) : u < 4 ? 1 : u < 7 ? 1 - inOut((u - 4) / 3) : 0;
    along(fl, go * fl.total, this.ferry.position, V2);
    const heading = u < 4 ? 1 : -1;
    this.ferry.rotation.set(0, Math.atan2(-V2.z * heading, V2.x * heading), 0);
    const bob = this.clock - (this.poke.ferry ?? -9);
    this.ferry.position.y = 0.002 + 0.002 * Math.sin(this.clock * 2.1) + (within(bob, 0, 0.6) ? 0.012 * Math.sin((bob / 0.6) * Math.PI) : 0);
    const fk = still ? 1 : smooth(win(t, T.traffic, T.traffic + 0.6)) * (1 - smooth(win(t, T.sink - 0.6, T.sink)));
    this.ferry.scale.setScalar(Math.max(0.002, fk));
    this.ferry.visible = fk > 0.01 && this.appear > 0.75 && ld > 0;
  }

  // --- the marks: the grid, the trail, the rings ------------------------------

  private marks(t: number) {
    const still = this.reduced;
    const lk = this.labelK();
    // the grid sweeps west to east, three cells are picked out, and it goes
    const tap = this.clock - (this.poke.ground ?? -9);
    const replay = within(tap, 0, 2.2);
    const st = replay ? T.scan + tap : t;
    const sweep = still ? 0 : smooth(win(st, T.scan, T.scan + 1.2));
    const gone = 1 - smooth(win(st, T.scanned - 0.4, T.scanned));
    const gl = this.grid.lines;
    const settle = -(GRID_H - this.land.top - 0.02) * inOut(win(st, T.scan + 1.6, T.scanned));
    gl.draw = sweep;
    gl.fade = (replay || within(st, T.scan, T.scanned) ? 0.6 * gone : 0) * lk;
    gl.points.position.y = settle;
    const gc = this.grid.cells;
    gc.draw = smooth(win(st, T.scan + 0.9, T.scan + 1.5));
    gc.fade = (replay || within(st, T.scan, T.scanned) ? 0.95 * gone : 0) * lk;
    gc.points.position.y = settle;
    // the trail draws itself along the water, and stays while the city is green
    const tr = this.trail;
    tr.draw = still ? 1 : smooth(win(t, T.trail, T.trail + 1.4));
    tr.fade = (still ? 0.9 : t >= T.trail && t < T.exhale + 1.2 ? 0.9 * (1 - smooth(win(t, T.exhale + 0.5, T.exhale + 1.2))) : 0) * lk;
    // the first tree's ring as it comes up
    if (!still && this.prev >= 0) {
      const f = this.node.t_first;
      const u = t - (T.first + 0.25);
      const ring = this.rings[0];
      if (within(u, 0, 0.9)) {
        ring.t = this.clock - u;
        ring.p.copy(f.position).setY(this.land.top + 0.004);
        ring.r = 0.09;
        ring.dur = 0.9;
        ring.rise = 0;
      }
    }
    for (const r of this.rings) {
      const u = (this.clock - r.t) / r.dur;
      if (u < 0 || u >= 1) {
        r.trail.fade = 0;
        continue;
      }
      const pts = r.trail.points;
      pts.position.copy(r.p);
      pts.position.y += r.rise * easeOut(u);
      pts.scale.setScalar(r.r * (r.rise > 0 ? 0.6 + 0.2 * Math.sin(u * Math.PI) : 0.3 + 0.7 * easeOut(u)));
      pts.quaternion.identity();
      r.trail.fade = (1 - u) * lk;
    }
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    this.scatter = scatter;
    this.presence();
    this.tech.setPresence(appear);
    this.solids.visible = appear > 0.75;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    // the land covers most of the plinth: only the lake in front shows a little shade
    sh[0].set(0, 0.52, 0.6, 0.12 * strength);
    sh[1].set(0, 0, 0, 0);
    sh[2].set(0, 0, 0, 0);
    sh[3].set(0, 0, 0, 0);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    for (const m of this.mats) m.dispose();
    for (const r of this.rings) r.trail.dispose();
    this.grid.lines.dispose();
    this.grid.cells.dispose();
    this.trail.dispose();
    this.tech.dispose();
  }
}
