import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, instancedPart, withMap, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { DOWN, curve, env, placeHand, v3 } from './common';

/**
 * Track B4, GreenShift: a miniature Toronto stands on the record, and John
 * reads it with four levers.
 *
 * The CN Tower is the spindle. The city fills the north half of the record on
 * a grid of blocks; Lake Ontario is the bare vinyl in front, with the Islands
 * offshore. The Rogers Centre sits at the foot of the tower and City Hall's
 * two curved towers stand on Queen Street, where a streetcar runs. Each loop
 * the blocks shuffle into a grid and the buildings come up. Then John works
 * the control desk behind it. Its four levers are the project's four
 * indicators, and each knob is shaped like what it shows:
 *
 *   GREEN SPACE  trees sprout up the ravines and the accent turns green
 *                (the stadium roof slides open on a green field);
 *   RENT         blocks rise into columns by rent pressure, windows light;
 *   PERMITS      cranes go up all over town, and (every other loop) one
 *                comes up out of the desk under his resting hand. He pushes
 *                it down, it springs back, and he gives up;
 *   DATA         the record speeds up and its turn sweeps the city: blocks
 *                without data are hatched out and drop.
 *
 * One block is left standing tall, with a crane and no trees near it: he
 * presses the orange button and a flag goes up on it. He sweeps the levers
 * back and the city packs itself away.
 *
 * Kept true to the project: four indicators (green space, rent pressure
 * against income, building-permit density, data completeness) over a grid
 * of Toronto, with a flag where redevelopment looks both inequitable and
 * carbon-intensive. The geography is real but not to scale, and every value
 * is illustrative (the page says so).
 */

const LABEL: LabelSpec = { title: 'GREENSHIFT', side: 'TRACK 03 · B4', color: '#ff681c', ink: '#0b0b0b' };
const ARM_AWAY = -0.45;
const PITCH = 0.3;
const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- the city
// The city has its own frame: origin on the record at the spindle, x east,
// z south (towards you). It does not turn with the record: the vinyl in front
// of it is the lake.
const SHORE = 0.034;
const R_CITY = 0.3;
const PLATE_H = 0.004;
const CELL = 0.034;
const TILE = CELL - 0.0062;
const TILE_H = 0.003;
/** Yonge Street: the grid line just east of the tower */
const YONGE = 0.018;
const ROW0 = SHORE - 0.004;
const LIFT_MAX = 0.04;
/** Queen Street: the streetcar's line, past City Hall */
const QUEEN = ROW0 - 2 * CELL;
const DOME = { x: YONGE - 1.5 * CELL, z: ROW0 - 0.5 * CELL, r: 0.0142 };
const CITY_HALL = { i: 0, j: 2 };
const FLAGGED = { i: -4, j: 3 };
const PARKS: [number, number][] = [
  // the Don Valley, meandering north from the harbour
  [3, 0],
  [3, 1],
  [4, 2],
  [4, 3],
  [3, 4],
  [3, 5],
  [4, 6],
  // High Park and the Humber
  [-6, 0],
  [-6, 1],
  [-8, 1],
  [-8, 2],
  [-7, 3],
  [-7, 4],
  // the Rouge, far east
  [7, 0],
  [7, 1],
  // neighbourhood parks
  [-3, 5],
  [1, 6],
  [-2, 6],
];
const isPark = (i: number, j: number) => PARKS.some(([a, b]) => a === i && b === j);

const GREEN = new THREE.Color('#36b26c');
const ORANGE = new THREE.Color('#ff681c');
const KNOB_GREY = new THREE.Color('#d9d8d4');

// ---------------------------------------------------------------- the control desk
const DESK = v3(0.185, 0.403, -0.297);
const DESK_W = 0.27;
const DESK_H = 0.028;
const DESK_D = 0.064;
const DESK_TOP = 0.403 + DESK_H;
const LEVER_X = [0.13, 0.17, 0.21, 0.25];
const PIVOT_Z = -0.297;
const LEVER_L = 0.072;
/** lever angle about x: leaning away from him when off, towards him when on */
const TH_OFF = 0.42;
const TH_ON = -0.4;
/** where his left hand rests, and where the stubborn crane comes up */
const HOLE = v3(0.082, DESK_TOP, -0.3);
const BTN = v3(0.29, DESK_TOP, -0.292);
const BTN_TOP = v3(BTN.x, DESK_TOP + 0.011, BTN.z);
/** a city crane, tip of the mast */
const CRANE_H = 0.05;
const DESK_CRANE_S = 1.9;
const REST_L = v3(HOLE.x, DESK_TOP + 0.001, HOLE.z);
const REST_L2 = v3(0.022, 0.405, -0.322);
const REST_R = v3(-0.235, 0.404, -0.335);

// higher and closer than the other sides: the story is on the map
export const GREEN_WIDE: CameraPose = {
  target: [-0.05, 0.6, -0.1],
  az: 6,
  el: 32,
  fov: 28,
  fit: [1.46, 1.26],
  frac: [0.55, 0.82],
  // right far enough that the note under the words clears the city at laptop widths
  shift: [0.34, 0.02],
  panelEdge: -0.196,
};
export const GREEN_COMPACT: CameraPose = {
  target: [0.03, 0.58, -0.1],
  az: 5,
  el: 32,
  fov: 28,
  fit: [1.62, 1.16],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

/** a small seeded generator, so the city is the same on every visit */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _m4 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
/** write one instance: position, scale, turn about y */
function put(mesh: THREE.InstancedMesh, idx: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) {
  _p.set(x, y, z);
  _q.setFromAxisAngle(Y_AXIS, ry);
  _s.set(Math.max(1e-5, sx), Math.max(1e-5, sy), Math.max(1e-5, sz));
  _m4.compose(_p, _q, _s);
  mesh.setMatrixAt(idx, _m4);
}

/** no data: a dark block with bold light hatching, as the real map greys out N/A */
function drawHatch(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#26262a';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c9c8c4';
  g.lineWidth = 8;
  for (let k = -h; k < w + h; k += 22) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + h, h);
    g.stroke();
  }
}

/** a tower crane: mast, jib, counter-jib, cab and hook, base at 0 (`t` thickens the members) */
function craneGeometry(t = 1) {
  const m = 0.0032 * t;
  const parts = [
    new THREE.BoxGeometry(m, CRANE_H, m).translate(0, CRANE_H / 2, 0),
    new THREE.BoxGeometry(0.042, 0.0026 * t, m).translate(0.011, CRANE_H + 0.0013 * t, 0),
    new THREE.BoxGeometry(0.007, 0.0045 * t, 0.0042 * t).translate(-0.0085, CRANE_H + 0.0005 * t, 0),
    new THREE.BoxGeometry(0.0048 * t, 0.0046 * t, 0.0046 * t).translate(0.0028 * t, CRANE_H - 0.003 * t, 0),
    new THREE.BoxGeometry(0.0007 * t, 0.016, 0.0007 * t).translate(0.028, CRANE_H - 0.008, 0),
    new THREE.BoxGeometry(0.0034 * t, 0.0022 * t, 0.0034 * t).translate(0.028, CRANE_H - 0.0165, 0),
  ];
  return mergeGeometries(parts)!;
}
/** city cranes are drawn bigger than the buildings would have them */
const CITY_CRANE_S = 1.35;

/** one geometry out of several parts, so a static cluster costs one draw, one outline and one shadow */
function fuse(geos: THREE.BufferGeometry[]) {
  const flat = geos.some((g) => !g.index) ? geos.map((g) => (g.index ? g.toNonIndexed() : g)) : geos;
  return mergeGeometries(flat)!;
}

/** a park tree: a cone of leaves on a short trunk */
function treeGeometry() {
  return mergeGeometries([
    new THREE.ConeGeometry(0.0048, 0.0125, 7).translate(0, 0.0095, 0),
    new THREE.CylinderGeometry(0.0009, 0.0011, 0.004, 5).translate(0, 0.002, 0),
  ])!;
}

type Phase = 'build' | 'green' | 'rent' | 'permits' | 'gag' | 'data' | 'flag' | 'hold' | 'reset';

interface Cell {
  i: number;
  j: number;
  x: number;
  z: number;
  r: number;
  /** compass angle seen from the tower, east 0, north +pi/2 (the scan sweeps it) */
  ang: number;
  park: boolean;
  hall: boolean;
  zone: number;
  rent: number;
  lift: number;
  data: boolean;
  /** shuffle-in: when, and from where */
  delay: number;
  ox: number;
  oz: number;
  orot: number;
  /** rise order under RENT */
  rank: number;
  /** instance index in its tile mesh */
  idx: number;
  // live
  k: number;
  kb: number;
  liftNow: number;
  flash: number;
  na: number;
  scanned: boolean;
  lit: boolean;
  top: number;
  px: number;
  pz: number;
  rot: number;
}

interface Bld {
  cell: number;
  dx: number;
  dz: number;
  w: number;
  d: number;
  h: number;
  mesh: 0 | 1;
  idx: number;
}
interface Win {
  b: number;
  y: number;
}
interface Tree {
  cell: number;
  dx: number;
  dz: number;
  s: number;
  delay: number;
}
interface Crane {
  cell: number;
  dx: number;
  dz: number;
  rot: number;
}

class Town extends Set {
  private s!: Studio;
  /** the city's origin in the world: on the record, at the spindle */
  readonly origin = new THREE.Vector3();
  private city = new THREE.Group();

  private cells: Cell[] = [];
  private blds: Bld[] = [];
  private wins: Win[] = [];
  private trees: Tree[] = [];
  private islandTrees: { x: number; z: number; s: number }[] = [];
  private cranes: Crane[] = [];
  private flagCell = 0;

  private tiles!: THREE.InstancedMesh;
  private parkTiles!: THREE.InstancedMesh;
  private bMesh: THREE.InstancedMesh[] = [];
  private winMesh!: THREE.InstancedMesh;
  private treeMesh!: THREE.InstancedMesh;
  private craneMesh!: THREE.InstancedMesh;
  private flashMesh!: THREE.InstancedMesh;
  private hatchMesh!: THREE.InstancedMesh;
  private parkMat!: StudioMaterial;
  private fieldMat!: StudioMaterial;

  private island!: THREE.Group;
  private dome!: THREE.Group;
  private domeLid!: THREE.Object3D;
  private hall!: THREE.Group;
  private car!: THREE.Group;
  private flag!: THREE.Group;
  private pennant!: THREE.Object3D;
  private ring!: THREE.Group;
  private tipMat!: StudioMaterial;

  private levers: THREE.Group[] = [];
  private knobMats: StudioMaterial[][] = [[], [], [], []];
  private shafts!: THREE.InstancedMesh;
  private btnCap!: THREE.Object3D;
  private btnMat!: StudioMaterial;
  private deskCrane!: THREE.Group;

  phase: Phase = 'build';
  private t = 0;
  cycle = 0;
  private buildT = 0;
  private resetT = -1;
  private greenT = -1;
  private rentT = -1;
  private permitT = -1;
  private dataT = -1;
  private flagT = -1;
  private scanA0 = 0;
  private lastFace = '';
  private stilled = false;

  /** lever positions (0 off, 1 on), what a hand is doing to them, and their spring */
  readonly lv = [0, 0, 0, 0];
  private lvTarget = [0, 0, 0, 0];
  private lvVel = [0, 0, 0, 0];
  private driven = [false, false, false, false];
  private heat = [0, 0, 0, 0];
  /** seconds a knob stays lit after his hand lets go */
  private hot = [0, 0, 0, 0];
  /** the flag button, pressed in (0..1) */
  btn = 0;
  private btnLive = 0;
  /** the stubborn crane: height out of the desk (0..1, set by his clip) */
  gag = 0;
  /** where his left hand goes back to */
  restL = REST_L;
  /** reduced motion: his finger on the flag button */
  stillPose = false;

  readonly cityLook = new THREE.Vector3();
  readonly towerLook = new THREE.Vector3();
  readonly downtownLook = new THREE.Vector3();
  readonly valleyLook = new THREE.Vector3();
  readonly craneLook = new THREE.Vector3();
  readonly scanLook = new THREE.Vector3();
  readonly flagLook = new THREE.Vector3();
  readonly holeLook = v3(HOLE.x, DESK_TOP + 0.05, HOLE.z);
  readonly btnLook = v3(BTN.x, DESK_TOP + 0.01, BTN.z);
  readonly knobLook = [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)];

  protected build(s: Studio) {
    this.s = s;
    const d = s.deck!;
    d.recordFixed(0, 0, this.origin);
    this.origin.y -= 0.002;
    const o = this.origin;
    this.cityLook.set(o.x, o.y + 0.04, o.z - 0.1);
    this.towerLook.set(o.x, o.y + 0.16, o.z);
    this.downtownLook.set(o.x + 0.03, o.y + 0.05, o.z - 0.05);
    this.valleyLook.set(o.x + 0.14, o.y + 0.02, o.z - 0.1);
    this.craneLook.set(o.x - 0.03, o.y + 0.07, o.z - 0.1);
    this.scanLook.set(o.x, o.y + 0.03, o.z - 0.16);
    for (let i = 0; i < 4; i++) this.knobAt(i, 0.5, this.knobLook[i]);

    this.makeCity();
    this.buildGround();
    this.buildTower();
    this.buildBlocks();
    this.buildLandmarks();
    this.buildFlag();
    this.buildDesk();
  }

  // ------------------------------------------------------------ data

  private makeCity() {
    const R = rng(1863);
    const cells: Cell[] = [];
    for (let j = 0; j <= 8; j++)
      for (let i = -9; i <= 8; i++) {
        const x = YONGE + (i + 0.5) * CELL;
        const z = ROW0 - (j + 0.5) * CELL;
        const h = TILE / 2 + 0.003;
        if (Math.hypot(Math.abs(x) + h, Math.abs(z) + h) > R_CITY - 0.004) continue;
        // clear of the tower and the stadium
        const nx = Math.max(Math.abs(x) - TILE / 2, 0);
        const nz = Math.max(Math.abs(z) - TILE / 2, 0);
        if (Math.hypot(nx, nz) < 0.018) continue;
        if (i === -2 && j === 0) continue;
        const r = Math.hypot(x, z);
        const park = isPark(i, j);
        const hall = i === CITY_HALL.i && j === CITY_HALL.j;
        const zone = r < 0.085 ? 0 : r < 0.17 ? 1 : 2;
        // illustrative numbers: dearer near downtown, east of it and up Yonge
        let rent = clamp01(1.0 - r * 2.9 + 0.32 * R() + (i >= 1 && i <= 4 && j <= 2 ? 0.22 : 0) + (i === -1 || i === 0 ? 0.18 : 0));
        let data = !(zone === 2 && R() < 0.26);
        if (i === FLAGGED.i && j === FLAGGED.j) {
          rent = 0.97;
          data = true;
        }
        if (park || hall) {
          rent = 0;
          data = true;
        }
        let ang = Math.atan2(-z, x);
        if (ang < -0.5) ang += TAU;
        cells.push({
          i,
          j,
          x,
          z,
          r,
          ang,
          park,
          hall,
          zone,
          rent,
          lift: LIFT_MAX * clamp01((rent - 0.4) / 0.6),
          data,
          delay: 0.12 + r * 2.6 + 0.12 * R(),
          ox: (R() - 0.5) * 0.05 + x * 0.12,
          oz: (R() - 0.5) * 0.05 + z * 0.12,
          orot: (R() - 0.5) * 1.6,
          rank: 0,
          idx: 0,
          k: 0,
          kb: 0,
          liftNow: 0,
          flash: 0,
          na: 0,
          scanned: false,
          lit: false,
          top: 0,
          px: x,
          pz: z,
          rot: 0,
        });
      }
    this.cells = cells;
    this.flagCell = cells.findIndex((c) => c.i === FLAGGED.i && c.j === FLAGGED.j);
    // rise order: highest columns first
    cells
      .map((c, n) => n)
      .sort((a, b) => cells[b].lift - cells[a].lift)
      .forEach((n, rank) => (cells[n].rank = rank));

    // buildings
    const add = (cell: number, dx: number, dz: number, w: number, d: number, h: number, mesh: 0 | 1) => this.blds.push({ cell, dx, dz, w, d, h, mesh, idx: 0 });
    const Q = 0.0068;
    cells.forEach((c, n) => {
      if (c.park || c.hall) return;
      if (c.zone === 0) {
        if (R() < 0.4) add(n, 0, 0, 0.024, 0.024, 0.006, 1);
        if (R() < 0.5) add(n, 0, 0, 0.011 + 0.004 * R(), 0.011 + 0.004 * R(), 0.04 + 0.034 * R(), 0);
        else {
          add(n, -0.0062, -0.0055, 0.01 + 0.003 * R(), 0.01 + 0.003 * R(), 0.035 + 0.03 * R(), 0);
          add(n, 0.0065, 0.0065, 0.009 + 0.003 * R(), 0.009 + 0.003 * R(), 0.02 + 0.024 * R(), R() < 0.5 ? 0 : 1);
        }
      } else if (c.zone === 1) {
        if ((c.i === -1 || c.i === 0) && c.j >= 3) {
          // up Yonge: Eglinton, then North York
          add(n, -0.004, -0.003, 0.011, 0.011, 0.028 + 0.018 * R(), 0);
          add(n, 0.0072, 0.0072, 0.008, 0.008, 0.012 + 0.008 * R(), 1);
        } else {
          const quads = [
            [-Q, -Q],
            [Q, -Q],
            [-Q, Q],
            [Q, Q],
          ].sort(() => R() - 0.5);
          const nb = 1 + Math.floor(R() * 3);
          for (let b = 0; b < nb; b++) {
            const big = nb === 1;
            add(n, big ? 0 : quads[b][0], big ? 0 : quads[b][1], big ? 0.014 : 0.008 + 0.004 * R(), big ? 0.014 : 0.008 + 0.004 * R(), 0.012 + 0.016 * R(), R() < 0.65 ? 0 : 1);
          }
        }
      } else if (R() < 0.12) {
        // a slab of apartments
        const along = R() < 0.5;
        add(n, 0, 0, along ? 0.009 : 0.02, along ? 0.02 : 0.009, 0.02 + 0.012 * R(), 0);
      } else {
        const skip = Math.floor(R() * 5);
        [
          [-Q, -Q],
          [Q, -Q],
          [-Q, Q],
          [Q, Q],
        ].forEach(([dx, dz], q) => {
          if (q === skip) return;
          const w = 0.0062 + 0.0016 * R();
          add(n, dx, dz, w, w, 0.005 + 0.0035 * R(), R() < 0.55 ? 0 : 1);
        });
      }
    });
    // lit floors on anything tall enough
    this.blds.forEach((b, n) => {
      if (b.h < 0.018) return;
      for (let y = 0.006; y < b.h - 0.004; y += 0.0074) this.wins.push({ b: n, y });
    });

    // trees: up the valleys from the lake
    cells.forEach((c, n) => {
      if (!c.park) return;
      for (let k = 0; k < 5; k++) this.trees.push({ cell: n, dx: (R() - 0.5) * 0.019, dz: (R() - 0.5) * 0.019, s: 0.8 + 0.45 * R(), delay: 0.05 + c.j * 0.06 + 0.12 * R() });
    });
    for (const sIsl of [0.12, 0.26, 0.4, 0.53, 0.66, 0.8, 0.9]) {
      const p = this.islandPoint(sIsl);
      this.islandTrees.push({ x: p.x, z: p.y, s: 0.75 + 0.3 * R() });
    }

    // cranes: where the money is going, plus the block he will flag
    const pick = cells
      .map((c, n) => ({ n, v: c.rent + 0.25 * R() }))
      .filter(({ n }) => !cells[n].park && !cells[n].hall && cells[n].zone <= 1 && cells[n].data && n !== this.flagCell)
      .sort((a, b) => b.v - a.v)
      .slice(0, 8)
      .map(({ n }) => n);
    pick.splice(3, 0, this.flagCell);
    for (const n of pick) this.cranes.push({ cell: n, dx: (R() < 0.5 ? -1 : 1) * 0.0078, dz: (R() < 0.5 ? -1 : 1) * 0.0078, rot: R() * TAU });
  }

  /** the Islands' spine, s 0..1 west to east (x, z) */
  private islandPoint(sv: number) {
    return new THREE.Vector2(-0.075 + 0.145 * sv, 0.078 + 0.02 * Math.sin(Math.PI * sv));
  }

  // ------------------------------------------------------------ geometry

  private buildGround() {
    const o = this.origin;
    // the plate the city stands on: a disc cut along the shore
    const sh = new THREE.Shape();
    const xs = Math.sqrt(R_CITY * R_CITY - SHORE * SHORE);
    const a0 = Math.atan2(-SHORE, xs);
    sh.moveTo(xs, -SHORE);
    sh.absarc(0, 0, R_CITY, a0, Math.PI - a0, false);
    sh.lineTo(xs, -SHORE);
    const plate = part(new THREE.ExtrudeGeometry(sh, { depth: PLATE_H, bevelEnabled: false, curveSegments: 48 }).rotateX(-Math.PI / 2), 'Plinth', { outline: 1 });
    plate.position.copy(o);
    this.piece(plate, o.clone(), 'pop');
    // the label is under the harbour: cover it with more lake
    const lake = part(new THREE.CylinderGeometry(0.102, 0.102, 0.002, 48), 'Vinyl', { outline: 0, cast: false });
    lake.position.set(o.x, o.y + 0.001, o.z);
    this.piece(lake, o.clone(), 'pop');

    this.city.position.copy(o);
    this.dynamic.add(this.city);

    // the Islands
    const isl = new THREE.Shape();
    const N = 18;
    for (let k = 0; k <= N; k++) {
      const sv = k / N;
      const p = this.islandPoint(sv);
      const w = 0.004 + 0.0065 * Math.sin(Math.PI * sv);
      if (k === 0) isl.moveTo(p.x, -(p.y - w / 2));
      else isl.lineTo(p.x, -(p.y - w / 2));
    }
    for (let k = N; k >= 0; k--) {
      const sv = k / N;
      const p = this.islandPoint(sv);
      const w = 0.004 + 0.0065 * Math.sin(Math.PI * sv);
      isl.lineTo(p.x, -(p.y + w / 2));
    }
    this.island = new THREE.Group();
    this.island.add(part(new THREE.ExtrudeGeometry(isl, { depth: PLATE_H - 0.001, bevelEnabled: false }).rotateX(-Math.PI / 2), 'Plastic', { outline: 1 }));
    this.city.add(this.island);
  }

  /** the CN Tower, standing in for the spindle */
  private buildTower() {
    const o = this.origin;
    const g = new THREE.Group();
    const prof = [
      [0.0001, 0],
      [0.0145, 0],
      [0.0128, 0.004],
      [0.0088, 0.03],
      [0.0058, 0.085],
      [0.005, 0.104],
      [0.0108, 0.106],
      [0.0128, 0.111],
      [0.0128, 0.117],
      [0.0092, 0.122],
      [0.0042, 0.124],
      [0.0036, 0.136],
      [0.0036, 0.146],
      [0.0056, 0.147],
      [0.0056, 0.152],
      [0.003, 0.1545],
      [0.0019, 0.155],
      [0.0013, 0.19],
      [0.0005, 0.205],
      [0.0001, 0.205],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const shaft: THREE.BufferGeometry[] = [new THREE.LatheGeometry(prof, 28)];
    // three fins at the foot
    for (let k = 0; k < 3; k++) {
      const fin = new THREE.Shape();
      fin.moveTo(0.008, 0);
      fin.lineTo(0.0175, 0);
      fin.lineTo(0.0062, 0.056);
      fin.lineTo(0.008, 0);
      shaft.push(
        new THREE.ExtrudeGeometry(fin, { depth: 0.0032, bevelEnabled: false })
          .translate(0, 0, -0.0016)
          .rotateY(Math.PI / 2 + (k * TAU) / 3),
      );
    }
    g.add(part(fuse(shaft), 'Plastic', { outline: 1.1 }));
    // lit windows round the pod and the SkyPod, a light on the mast
    const bands = fuse([
      new THREE.CylinderGeometry(0.0131, 0.0131, 0.0026, 28, 1, true).translate(0, 0.1135, 0),
      new THREE.CylinderGeometry(0.0058, 0.0058, 0.0018, 20, 1, true).translate(0, 0.1495, 0),
    ]);
    g.add(part(bands, 'Light', { outline: 0, cast: false }));
    const tip = part(new THREE.SphereGeometry(0.0017, 10, 8), 'Light', { outline: 0, cast: false });
    tip.position.y = 0.2055;
    this.tipMat = tip.material as StudioMaterial;
    g.add(tip);
    g.position.copy(o);
    this.piece(g, o.clone(), 'up', 0.1);
  }

  private buildBlocks() {
    const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const nCells = this.cells.length;
    const nPark = this.cells.filter((c) => c.park).length;
    this.tiles = instancedPart(box(), 'Plastic', nCells, { outline: 1 });
    this.parkTiles = instancedPart(box(), 'Plastic', nPark, { outline: 1, look: { color: '#4f9c6a', shade: '#2c5c3e' } });
    this.parkMat = this.parkTiles.material as StudioMaterial;
    this.parkMat.uniforms.uSat.value = 0;
    let a = 0;
    let b = 0;
    for (const c of this.cells) c.idx = c.park ? b++ : a++;
    this.tiles.count = a;
    this.parkTiles.count = b;

    const counts = [0, 0];
    for (const bl of this.blds) bl.idx = counts[bl.mesh]++;
    this.bMesh = [
      instancedPart(box(), 'Plastic', Math.max(1, counts[0]), { outline: 1, look: { color: '#8f8f94', shade: '#3a3a3f' } }),
      instancedPart(box(), 'Plastic', Math.max(1, counts[1]), { outline: 1, look: { color: '#6c6c71', shade: '#2a2a2e' } }),
    ];
    this.bMesh[0].count = counts[0];
    this.bMesh[1].count = counts[1];
    this.winMesh = instancedPart(new THREE.BoxGeometry(1, 1, 1), 'Light', Math.max(1, this.wins.length), { outline: 0, cast: false });
    this.winMesh.count = this.wins.length;
    this.treeMesh = instancedPart(treeGeometry(), 'Plastic', this.trees.length + this.islandTrees.length, {
      outline: 1,
      look: { color: '#36b26c', shade: '#1c6640', halftone: 0.6 },
    });
    this.treeMesh.count = this.trees.length + this.islandTrees.length;
    this.craneMesh = instancedPart(craneGeometry(1.5), 'Plastic', this.cranes.length, { outline: 1 });
    this.craneMesh.count = this.cranes.length;
    // the scan is what he is acting on while it runs: orange, sweeping
    this.flashMesh = instancedPart(new THREE.BoxGeometry(1, 1, 1), 'Accent', nCells, { outline: 0, cast: false, look: { emissive: 0.55 } });
    this.flashMesh.count = nCells;
    const hatchCells = this.cells.filter((c) => !c.data).length;
    this.hatchMesh = instancedPart(new THREE.BoxGeometry(1, 1, 1), 'Paper', Math.max(1, hatchCells), { outline: 1, cast: false, look: { halftone: 0 } });
    withMap(this.hatchMesh.material as StudioMaterial, canvasTexture(64, 64, drawHatch));
    this.hatchMesh.count = hatchCells;
    for (const m of [this.tiles, this.parkTiles, ...this.bMesh, this.winMesh, this.treeMesh, this.craneMesh, this.flashMesh, this.hatchMesh]) this.city.add(m);
  }

  private buildLandmarks() {
    // the Rogers Centre: a ring, a field, and a roof whose west half slides over the east
    this.dome = new THREE.Group();
    // the wall and the fixed east half of the roof
    const wall = fuse([
      new THREE.CylinderGeometry(DOME.r, DOME.r + 0.0006, 0.0072, 28, 1, true).translate(0, 0.0036, 0),
      new THREE.SphereGeometry(DOME.r, 20, 8, 0, Math.PI, 0, Math.PI / 2).scale(1, 0.45, 1).translate(0, 0.0072, 0),
    ]);
    this.dome.add(part(wall, 'Plastic', { outline: 1 }));
    const field = part(new THREE.CircleGeometry(DOME.r - 0.0004, 24).rotateX(-Math.PI / 2).translate(0, 0.0012, 0), 'Plastic', { outline: 0, cast: false });
    this.fieldMat = field.material as StudioMaterial;
    this.fieldMat.uniforms.uColor.value.set('#4f9c6a');
    this.fieldMat.uniforms.uSat.value = 0;
    this.dome.add(field);
    const roofB = part(new THREE.SphereGeometry(DOME.r + 0.0005, 20, 8, Math.PI, Math.PI, 0, Math.PI / 2).scale(1, 0.47, 1).translate(0, 0.0072, 0), 'Plastic', { outline: 1 });
    this.domeLid = roofB;
    this.dome.add(roofB);
    this.dome.position.set(DOME.x, PLATE_H, DOME.z);
    this.city.add(this.dome);

    // City Hall: two curved towers round the council chamber, on Queen Street
    this.hall = new THREE.Group();
    const arc = (cx: number, a0: number, a1: number, h: number) => {
      const sh = new THREE.Shape();
      sh.absarc(cx, 0, 0.0128, a0, a1, false);
      sh.absarc(cx, 0, 0.0092, a1, a0, true);
      return new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, 0.004, 0);
    };
    const hall = fuse([
      new THREE.BoxGeometry(0.026, 0.004, 0.021).translate(0, 0.002, 0.001),
      arc(-0.0025, -0.85, 0.85, 0.036),
      arc(0.0025, Math.PI - 0.85, Math.PI + 0.85, 0.029),
      new THREE.SphereGeometry(0.0058, 16, 6).scale(1, 0.36, 1).translate(0, 0.0072, 0.0015),
    ]);
    this.hall.add(part(hall, 'Plastic', { outline: 1 }));
    this.city.add(this.hall);

    // a streetcar on Queen
    this.car = new THREE.Group();
    this.car.add(part(new RoundedBoxGeometry(0.02, 0.0062, 0.0052, 2, 0.0014).translate(0, 0.0031, 0), 'Plastic', { outline: 1 }));
    // the window band and the trolley pole
    const trim = fuse([
      new THREE.BoxGeometry(0.0204, 0.0016, 0.0054).translate(0, 0.0042, 0),
      new THREE.CylinderGeometry(0.00028, 0.00028, 0.009, 4).translate(0, 0.0045, 0).rotateZ(0.9).translate(-0.004, 0.0062, 0),
    ]);
    this.car.add(part(trim, 'Dark', { outline: 0, cast: false }));
    this.city.add(this.car);
  }

  private buildFlag() {
    this.flag = new THREE.Group();
    this.flag.add(part(new THREE.CylinderGeometry(0.0015, 0.0015, 0.074, 6).translate(0, 0.037, 0), 'Metal', { outline: 1 }));
    const tri = new THREE.Shape();
    tri.moveTo(0, 0);
    tri.lineTo(0.03, -0.0095);
    tri.lineTo(0, -0.019);
    tri.lineTo(0, 0);
    const pen = part(new THREE.ExtrudeGeometry(tri, { depth: 0.0016, bevelEnabled: false }).translate(0.0015, 0.0735, -0.0008), 'Accent', { outline: 1 });
    this.pennant = pen;
    this.flag.add(pen);
    this.city.add(this.flag);
    // an orange frame round the block
    this.ring = new THREE.Group();
    const L = TILE + 0.005;
    const bars: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) {
      const bar = new THREE.BoxGeometry(L, 0.0022, 0.0022);
      const sgn = k < 2 ? 1 : -1;
      if (k % 2 === 0) bar.translate(0, 0.0011, (sgn * L) / 2);
      else bar.rotateY(Math.PI / 2).translate((sgn * L) / 2, 0.0011, 0);
      bars.push(bar);
    }
    this.ring.add(part(fuse(bars), 'Accent', { outline: 0, cast: false }));
    this.city.add(this.ring);
  }

  private buildDesk() {
    const g = new THREE.Group();
    g.position.copy(DESK);
    const base = part(new RoundedBoxGeometry(DESK_W, DESK_H, DESK_D, 3, 0.005).translate(0, DESK_H / 2, 0), 'Plinth', { outline: 1.2 });
    g.add(base);
    g.add(part(new THREE.BoxGeometry(DESK_W - 0.014, 0.0012, DESK_D - 0.014).translate(0, DESK_H + 0.0003, 0), 'Plate', { outline: 0, cast: false }));
    // four levers, each knob a little model of what it switches on; the shafts
    // are one instanced mesh, posed from the lever groups in late()
    const knobs = [this.treeKnob(), this.houseKnob(), this.craneKnob(), this.barsKnob()];
    // the hatch the stubborn crane lives under, and the four lever slots
    const flat: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.03, 0.0016, 0.03).translate(HOLE.x - DESK.x, DESK_H + 0.0008, HOLE.z - DESK.z)];
    const collars: THREE.BufferGeometry[] = [];
    this.shafts = instancedPart(new THREE.CylinderGeometry(0.0026, 0.0026, LEVER_L, 10).translate(0, LEVER_L / 2, 0), 'Chrome', 4, { outline: 1 });
    this.shafts.count = 4;
    g.add(this.shafts);
    for (let i = 0; i < 4; i++) {
      const lx = LEVER_X[i] - DESK.x;
      const lz = PIVOT_Z - DESK.z;
      flat.push(new THREE.BoxGeometry(0.0085, 0.0018, 0.046).translate(lx, DESK_H + 0.0009, lz));
      collars.push(new THREE.CylinderGeometry(0.0058, 0.0068, 0.006, 14).translate(lx, DESK_H + 0.003, lz));
      const pv = new THREE.Group();
      pv.position.set(lx, DESK_H, lz);
      const knob = knobs[i];
      knob.position.y = LEVER_L;
      this.knobMats[i].push(knob.material as StudioMaterial);
      pv.add(knob);
      pv.rotation.x = TH_OFF;
      pv.updateMatrix();
      this.shafts.setMatrixAt(i, pv.matrix);
      this.levers.push(pv);
      g.add(pv);
    }
    g.add(part(fuse(flat), 'Dark', { outline: 0, cast: false }));
    g.add(part(fuse(collars), 'Dark', { outline: 1 }));
    // the flag button
    g.add(part(new THREE.CylinderGeometry(0.0112, 0.0122, 0.005, 20).translate(BTN.x - DESK.x, DESK_H + 0.0025, BTN.z - DESK.z), 'Dark', { outline: 1 }));
    const cap = part(new THREE.SphereGeometry(0.0094, 18, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.62, 1), 'Accent', { outline: 1 });
    cap.position.set(BTN.x - DESK.x, DESK_H + 0.005, BTN.z - DESK.z);
    this.btnCap = cap;
    this.btnMat = cap.material as StudioMaterial;
    g.add(cap);
    // the stubborn crane, folded away inside
    this.deskCrane = new THREE.Group();
    this.deskCrane.add(part(craneGeometry(1.7), 'Plastic', { outline: 1.2 }));
    this.deskCrane.scale.setScalar(DESK_CRANE_S);
    // jib out towards you and the city, so it shows past his hand
    this.deskCrane.rotation.y = 3.78;
    this.deskCrane.position.set(HOLE.x - DESK.x, DESK_H - CRANE_H * DESK_CRANE_S, HOLE.z - DESK.z);
    g.add(this.deskCrane);
    this.piece(g, DESK.clone(), 'up', 0.05);
  }

  private treeKnob() {
    const geo = fuse([
      new THREE.CylinderGeometry(0.0022, 0.0026, 0.006, 8).translate(0, 0.003, 0),
      new THREE.ConeGeometry(0.0095, 0.019, 9).translate(0, 0.0145, 0),
    ]);
    return part(geo, 'Plastic', { outline: 1 });
  }

  private houseKnob() {
    const roof = new THREE.Shape();
    roof.moveTo(-0.0092, 0);
    roof.lineTo(0.0092, 0);
    roof.lineTo(0, 0.0085);
    roof.lineTo(-0.0092, 0);
    const geo = fuse([
      new THREE.BoxGeometry(0.015, 0.011, 0.013).translate(0, 0.0055, 0),
      new THREE.ExtrudeGeometry(roof, { depth: 0.0145, bevelEnabled: false }).translate(0, 0.011, -0.00725),
    ]);
    return part(geo, 'Plastic', { outline: 1 });
  }

  private craneKnob() {
    const geo = fuse([
      craneGeometry().scale(0.42, 0.42, 0.42).translate(-0.004, 0, 0),
      new THREE.BoxGeometry(0.008, 0.004, 0.008).translate(0, 0.002, 0),
    ]);
    return part(geo, 'Plastic', { outline: 1 });
  }

  private barsKnob() {
    const geo = fuse([0.008, 0.0135, 0.019].map((h, k) => new THREE.BoxGeometry(0.0052, h, 0.0072).translate((k - 1) * 0.0062, h / 2, 0)));
    return part(geo, 'Plastic', { outline: 1 });
  }

  // ------------------------------------------------------------ story

  protected reset(s: Studio) {
    this.s = s;
    this.cycle = 0;
    this.lastFace = '';
    this.stillPose = false;
    this.restL = REST_L;
    this.gag = 0;
    this.btn = 0;
    for (let i = 0; i < 4; i++) {
      this.lv[i] = 0;
      this.lvTarget[i] = 0;
      this.lvVel[i] = 0;
      this.heat[i] = 0;
      this.hot[i] = 0;
      this.driven[i] = false;
    }
    this.go('build');
  }

  face(name: string) {
    if (name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor!.express(name);
  }

  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
    const a = this.s.actor!;
    switch (p) {
      case 'build':
        this.buildT = 0;
        this.resetT = -1;
        this.greenT = this.rentT = this.permitT = this.dataT = this.flagT = -1;
        this.btnLive = 0;
        this.restL = REST_L;
        this.gag = 0;
        for (const c of this.cells) {
          c.scanned = false;
          c.na = 0;
          c.flash = 0;
          c.lit = false;
        }
        break;
      case 'green':
        a.play(LEVER_CLIPS[0], { restart: true });
        break;
      case 'rent':
        a.play(LEVER_CLIPS[1], { restart: true });
        break;
      case 'permits':
        a.play(LEVER_CLIPS[2], { restart: true });
        break;
      case 'gag':
        a.play(GAG_CLIP, { restart: true });
        break;
      case 'data':
        a.play(LEVER_CLIPS[3], { restart: true });
        break;
      case 'flag':
        a.play(FLAG_CLIP, { restart: true });
        break;
      case 'reset':
        // after the sweep his hand goes back to the hatch, which the crane has given up
        this.restL = REST_L;
        a.play(RESET_CLIP, { restart: true });
        break;
      default:
        break;
    }
  }

  /** world position of lever i's knob at lever value v */
  knobAt(i: number, v: number, out: THREE.Vector3) {
    const th = TH_OFF + (TH_ON - TH_OFF) * v;
    const L = LEVER_L + 0.009;
    return out.set(LEVER_X[i], DESK_TOP + L * Math.cos(th), PIVOT_Z + L * Math.sin(th));
  }

  /** his hand moves the lever (clips call this every frame while they hold it) */
  drive(i: number, v: number) {
    this.lv[i] = v;
    this.lvTarget[i] = v;
    this.lvVel[i] = 0;
    this.driven[i] = true;
  }

  /** let go: it stays where it was put, its knob lit a moment longer */
  release(i: number) {
    this.driven[i] = false;
    this.hot[i] = 0.7;
  }

  /** knocked back to off, with a bounce */
  flip(i: number) {
    this.driven[i] = false;
    this.lvTarget[i] = 0;
    this.lvVel[i] = -4;
    if (i === 3 && this.resetT < 0) this.resetT = 0;
  }

  /** the lever clicked over: its layer comes on */
  layer(i: number) {
    const s = this.s;
    s.engine.cam.kick(0.12);
    if (i === 0) {
      this.greenT = 0;
      s.letters?.bounce(0.4, false, 0.2);
    } else if (i === 1) this.rentT = 0;
    else if (i === 2) this.permitT = 0;
    else {
      this.dataT = 0;
      this.scanA0 = s.deck!.angle;
    }
  }

  /** the orange button */
  press() {
    const s = this.s;
    this.flagT = 0;
    s.engine.cam.kick(0.25);
    s.letters?.bounce(0.9, true, 0.25);
  }

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    this.t += dt;
    // leaving: the city folds into the spindle
    this.city.scale.setScalar(Math.max(0.0001, this.isLeaving ? this.fade : 1));
    if (s.reduced) {
      this.still(s);
      return;
    }
    if (this.stilled) {
      this.stilled = false;
      this.reset(s);
    }

    let pitch = PITCH;
    switch (this.phase) {
      case 'build':
        if (this.live) this.buildT += dt;
        if (this.buildT > 2.5) this.go('green');
        break;
      case 'green':
        if (this.t > 1.45) this.go('rent');
        break;
      case 'rent':
        if (this.t > 1.5) this.go('permits');
        break;
      case 'permits':
        // the stubborn crane turns up every other time round, so it stays a surprise
        if (this.cycle % 2 === 0 ? this.t > 1.75 : this.t > 1.5) this.go(this.cycle % 2 === 0 ? 'gag' : 'data');
        break;
      case 'gag':
        if (this.t > 3.0) this.go('data');
        break;
      case 'data':
        if (this.t > 2.4) this.go('flag');
        break;
      case 'flag':
        if (this.t > 2.0) this.go('hold');
        break;
      case 'hold':
        if (this.t > 1.2) this.go('reset');
        break;
      case 'reset':
        // the sweep starts the packing away; if no lever was on, start it anyway
        if (this.resetT < 0 && this.t > 1.0) this.resetT = 0;
        if (this.resetT > 1.35) {
          this.cycle++;
          this.go('build');
        }
        break;
    }
    // the scan rides the record round: it turns faster while it reads
    if (this.dataT >= 0 && this.dataT < 1.9) pitch = 0.3 + 0.5 * smooth(this.dataT / 0.25);
    if (this.resetT >= 0) pitch = PITCH + 0.25 * Math.sin(Math.PI * clamp01(this.resetT / 1.3));
    d.motor = true;
    d.hold = 0;
    d.scratch = 0;
    d.pitch = pitch;

    for (const k of ['greenT', 'rentT', 'permitT', 'dataT', 'flagT', 'resetT'] as const) if (this[k] >= 0) this[k] += dt;
    // the stubborn crane stays up until everything packs away, then sinks with it
    if (this.resetT >= 0) this.gag = Math.min(this.gag, 1 - smooth(clamp01(this.resetT / 0.5)));
    this.scan(d.angle);
    this.updateCity(s, dt);
    this.direct(s);
  }

  /** the record's turn sweeps the city from west to east, through north */
  private scan(angle: number) {
    if (this.dataT < 0) return;
    const phi = Math.PI + 0.35 - (angle - this.scanA0);
    for (const c of this.cells) {
      if (c.scanned || c.ang < phi) continue;
      c.scanned = true;
      c.flash = 1;
    }
  }

  private updateCity(s: Studio, dt: number) {
    const time = s.engine.time;
    const building = this.phase === 'build';
    const rs = this.resetT;
    // layer amounts
    const gOn = this.greenT >= 0 ? smooth(this.greenT / 0.7) : 0;
    const out = rs >= 0 ? smooth(rs / 0.4) : 0;
    this.parkMat.uniforms.uSat.value = gOn * (1 - out);
    const open = this.greenT >= 0 ? smooth((this.greenT - 0.35) / 0.8) * (1 - out) : 0;
    this.fieldMat.uniforms.uSat.value = open;
    this.domeLid.rotation.y = -2.75 * open;

    let ti = 0;
    for (let n = 0; n < this.cells.length; n++) {
      const c = this.cells[n];
      // shuffle in, settle, pack away (from the edge inwards)
      if (building) {
        c.k = clamp01((this.buildT - c.delay) / 0.5);
        c.kb = popIn(this.buildT - c.delay - 0.3, 0.45);
      } else if (rs >= 0) {
        const rd = 0.1 + (R_CITY - c.r) * 1.4;
        c.kb = 1 - smooth((rs - rd) / 0.25);
        c.k = 1 - smooth((rs - rd - 0.2) / 0.35);
      } else {
        c.k = 1;
        c.kb = 1;
      }
      const k = c.k;
      // shuffled in from all over (the roads sort themselves out); packed away in place
      const u = building ? (1 - k) * (1 - k) : 0;
      c.px = c.x + c.ox * u;
      c.pz = c.z + c.oz * u;
      c.rot = c.orot * u;
      const yb = PLATE_H + 0.026 * u;
      // rent lifts it; no data drops it again
      if (c.scanned && !c.data) c.na = Math.min(1, c.na + dt / 0.28);
      const rise = this.rentT >= 0 ? popIn(this.rentT - c.rank * 0.02, 0.55) : 0;
      c.liftNow = c.lift * rise * (1 - smooth(c.na)) * (1 - out);
      if (this.rentT >= 0 && this.rentT > c.rank * 0.02 + 0.22 && c.lift > 0.004) c.lit = true;
      if (rs >= 0 || c.na > 0.5) c.lit = false;
      const hgt = (TILE_H + c.liftNow) * Math.max(0.0001, smooth(k * 1.4));
      c.top = yb + hgt;
      const sc = 0.55 + 0.45 * k;
      put(c.park ? this.parkTiles : this.tiles, c.idx, c.px, yb, c.pz, TILE * sc, hgt, TILE * sc, c.rot);
      c.flash = Math.max(0, c.flash - dt * 2.6);
      put(this.flashMesh, n, c.px, c.top, c.pz, (TILE + 0.001) * sc * c.flash, 0.0022 * c.flash, (TILE + 0.001) * sc * c.flash, c.rot);
      if (!c.data) {
        const h = Math.max(0.0001, smooth(c.na) * k);
        put(this.hatchMesh, ti++, c.px, c.top, c.pz, (TILE + 0.0008) * sc * h, 0.0018 * h, (TILE + 0.0008) * sc * h, c.rot);
      }
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    this.parkTiles.instanceMatrix.needsUpdate = true;
    this.flashMesh.instanceMatrix.needsUpdate = true;
    this.hatchMesh.instanceMatrix.needsUpdate = true;

    // buildings ride their blocks
    for (const b of this.blds) {
      const c = this.cells[b.cell];
      const cs = Math.cos(c.rot);
      const sn = Math.sin(c.rot);
      const x = c.px + b.dx * cs + b.dz * sn;
      const z = c.pz - b.dx * sn + b.dz * cs;
      // no data: what stands there sinks into the hatching
      const kb = Math.max(0.0001, c.kb * (1 - 0.75 * smooth(c.na)));
      put(this.bMesh[b.mesh], b.idx, x, c.top, z, b.w * (0.7 + 0.3 * Math.min(1, kb)), b.h * kb, b.d * (0.7 + 0.3 * Math.min(1, kb)), c.rot);
    }
    this.bMesh[0].instanceMatrix.needsUpdate = true;
    this.bMesh[1].instanceMatrix.needsUpdate = true;
    this.wins.forEach((wn, n) => {
      const b = this.blds[wn.b];
      const c = this.cells[b.cell];
      const on = c.lit ? 1 : 0;
      const cs = Math.cos(c.rot);
      const sn = Math.sin(c.rot);
      put(this.winMesh, n, c.px + b.dx * cs + b.dz * sn, c.top + wn.y * c.kb, c.pz - b.dx * sn + b.dz * cs, (b.w + 0.0008) * on, 0.003 * on, (b.d + 0.0008) * on, c.rot);
    });
    this.winMesh.instanceMatrix.needsUpdate = true;

    // trees: up the valleys
    let n = 0;
    for (const tr of this.trees) {
      const c = this.cells[tr.cell];
      const gk = this.greenT >= 0 ? popIn(this.greenT - tr.delay, 0.5) : 0;
      const k = Math.max(0.0001, gk * tr.s * Math.min(1, c.kb) * (1 - out));
      const cs = Math.cos(c.rot);
      const sn = Math.sin(c.rot);
      put(this.treeMesh, n++, c.px + tr.dx * cs + tr.dz * sn, c.top, c.pz - tr.dx * sn + tr.dz * cs, k, k, k);
    }
    const islK = building ? popIn(this.buildT - 0.45, 0.5) : rs >= 0 ? 1 - smooth((rs - 0.3) / 0.3) : 1;
    this.island.scale.set(Math.max(0.0001, islK), Math.max(0.0001, islK), Math.max(0.0001, islK));
    this.islandTrees.forEach((tr, m) => {
      const gk = this.greenT >= 0 ? popIn(this.greenT - 0.05 - m * 0.04, 0.5) : 0;
      const k = Math.max(0.0001, gk * tr.s * islK * (1 - out));
      put(this.treeMesh, n++, tr.x, PLATE_H - 0.001, tr.z, k, k, k);
    });
    this.treeMesh.instanceMatrix.needsUpdate = true;

    // cranes, one after another
    this.cranes.forEach((cr, m) => {
      const c = this.cells[cr.cell];
      const ck = this.permitT >= 0 ? popIn(this.permitT - m * 0.1, 0.45) * (1 - smooth(rs >= 0 ? rs / 0.3 : 0)) : 0;
      const k = Math.max(0.0001, ck * Math.min(1, c.kb));
      const cs = Math.cos(c.rot);
      const sn = Math.sin(c.rot);
      const S = CITY_CRANE_S;
      put(this.craneMesh, m, c.px + cr.dx * cs + cr.dz * sn, c.top, c.pz - cr.dx * sn + cr.dz * cs, S * (0.9 + 0.1 * k), S * k, S * (0.9 + 0.1 * k), cr.rot + 0.45 * Math.sin(time * 0.5 + m * 1.7));
    });
    this.craneMesh.instanceMatrix.needsUpdate = true;

    // landmarks come up with their blocks
    const domeK = building ? popIn(this.buildT - 0.25, 0.5) : rs >= 0 ? 1 - smooth((rs - 0.45) / 0.3) : 1;
    this.dome.scale.set(Math.max(0.0001, 0.6 + 0.4 * domeK), Math.max(0.0001, domeK), Math.max(0.0001, 0.6 + 0.4 * domeK));
    const hc = this.cells.find((c) => c.hall)!;
    this.hall.position.set(hc.px, hc.top, hc.pz);
    this.hall.rotation.y = hc.rot;
    this.hall.scale.set(Math.max(0.0001, 0.7 + 0.3 * Math.min(1, hc.kb)), Math.max(0.0001, hc.kb), Math.max(0.0001, 0.7 + 0.3 * Math.min(1, hc.kb)));
    // the streetcar runs once Queen Street is there
    const carK = building ? smooth((this.buildT - 1.3) / 0.3) : rs >= 0 ? 1 - smooth((rs - 0.15) / 0.25) : 1;
    this.car.position.set(0.232 * Math.sin(time * 0.16), PLATE_H, QUEEN);
    this.car.scale.setScalar(Math.max(0.0001, carK));
    this.tipMat.uniforms.uEmissive.value = 0.4 + 0.6 * (Math.sin(time * 4.2) > 0.6 ? 1 : 0);

    // the flag, on the block he chose
    const fc = this.cells[this.flagCell];
    const fk = this.flagT >= 0 ? popIn(this.flagT, 0.5) * (1 - smooth(rs >= 0 ? rs / 0.25 : 0)) : 0;
    this.flag.position.set(fc.px, fc.top, fc.pz);
    this.flag.scale.set(Math.max(0.0001, 0.6 + 0.4 * fk), Math.max(0.0001, fk), Math.max(0.0001, 0.6 + 0.4 * fk));
    this.pennant.rotation.y = 0.25 * Math.sin(time * 5.5);
    const rk = this.flagT >= 0 ? smooth(this.flagT / 0.2) * (1 - smooth(rs >= 0 ? rs / 0.25 : 0)) : 0;
    this.ring.position.set(fc.px, fc.top, fc.pz);
    this.ring.rotation.y = fc.rot;
    this.ring.scale.setScalar(Math.max(0.0001, rk * (1 + 0.05 * Math.sin(time * 6))));
    this.flagLook.set(this.origin.x + fc.px, this.origin.y + fc.top + 0.05, this.origin.z + fc.pz);
    // the button lights once there is something to flag
    if (this.dataT > 1.6 || this.flagT >= 0) this.btnLive = Math.min(1, this.btnLive + dt * 3);
    if (rs >= 0) this.btnLive = Math.max(0, this.btnLive - dt * 3);
  }

  /** after John has moved: levers, knobs, the button and the stubborn crane */
  late(_s: Studio) {
    if (this.gone) return;
    const dt = 1 / 60;
    for (let i = 0; i < 4; i++) {
      if (!this.driven[i]) {
        // a stiff spring with a little bounce
        const acc = (this.lvTarget[i] - this.lv[i]) * 420 - this.lvVel[i] * 16;
        this.lvVel[i] += acc * dt;
        this.lv[i] += this.lvVel[i] * dt;
      }
      const pv = this.levers[i];
      pv.rotation.x = TH_OFF + (TH_ON - TH_OFF) * this.lv[i];
      pv.updateMatrix();
      this.shafts.setMatrixAt(i, pv.matrix);
      // the knob in hand is the accent (green for the trees), then fades to a hint while it is on
      const on = this.lv[i] > 0.5;
      this.hot[i] = Math.max(0, this.hot[i] - dt);
      const want = this.driven[i] || this.hot[i] > 0 ? 1 : on ? 0.3 : 0;
      this.heat[i] += Math.sign(want - this.heat[i]) * Math.min(Math.abs(want - this.heat[i]), dt * (want > this.heat[i] ? 5 : 1.2));
      const col = i === 0 ? GREEN : ORANGE;
      for (const m of this.knobMats[i]) m.uniforms.uColor.value.copy(KNOB_GREY).lerp(col, this.heat[i]);
    }
    this.shafts.instanceMatrix.needsUpdate = true;
    this.btnCap.position.y = DESK_H + 0.005 - 0.004 * this.btn;
    this.btnMat.uniforms.uSat.value = 0.15 + 0.85 * this.btnLive;
    this.deskCrane.position.y = DESK_H - CRANE_H * DESK_CRANE_S * (1 - this.gag);
    this.deskCrane.visible = this.gag > 0.001;
  }

  /** reduced motion: the whole reading at once, his finger on the button */
  private still(s: Studio) {
    const d = s.deck!;
    d.motor = false;
    d.speed = 0;
    d.scratch = 0;
    d.hold = 0;
    this.stillPose = true;
    if (!this.stilled) {
      this.stilled = true;
      this.phase = 'hold';
      this.buildT = 9;
      this.resetT = -1;
      this.greenT = this.rentT = this.permitT = 9;
      this.dataT = 9;
      this.flagT = 9;
      this.btnLive = 1;
      this.gag = 0;
      for (const c of this.cells) {
        c.scanned = true;
        c.na = c.data ? 0 : 1;
        c.flash = 0;
      }
      for (let i = 0; i < 4; i++) {
        this.lv[i] = 1;
        this.lvTarget[i] = 1;
        this.lvVel[i] = 0;
        this.heat[i] = 0.3;
        this.driven[i] = false;
      }
    }
    this.updateCity(s, 0);
    const a = s.actor!;
    a.lookAt(this.flagLook, 2, 0.5, 0.9);
    this.face('content');
  }

  private direct(s: Studio) {
    const a = s.actor!;
    if (a.current) return;
    switch (this.phase) {
      case 'build':
        a.lookAt(this.buildT < 1.2 ? this.cityLook : this.towerLook, 3, 0.4, 0.8);
        this.face('content');
        break;
      case 'hold':
        a.lookAt(this.flagLook, 3, 0.4, 0.8);
        this.face('content');
        break;
      default:
        a.lookAt(this.cityLook, 2, 0.4, 0.7);
        break;
    }
  }
}

export const town = new Town();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _h = new THREE.Vector3();
const _k = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

const FLAT_L = v3(-0.45, -0.1, 0.85);
const FLAT_R = v3(0.45, -0.1, 0.85);
const KNOB_FINGER = v3(0, -0.35, 1);
const PRESS_FINGER = v3(0.05, -0.72, 0.69);
const PRESS_PALM = v3(0, -0.69, -0.72);

/** leaning over the desk: right hand on the deck, left hand by the levers */
function gsStance(p: Pose, a: Actor) {
  p.eyeLead = 0.85;
  p.add('spine', 6, 0, 0);
  p.add('chest', 4, 0, 0);
  p.add('neck', -3, 0, 0);
  p.add('head', 2, 0, 0);
  p.addPair('shoulder', 0, 0, -2);
  placeHand(p, a, 'R', REST_R, FLAT_R, DOWN, pole(a, -0.8, 0.5, -0.8));
  p.grip('R', 0.2, 0.3, 0.12);
  if (town.stillPose) {
    // reduced motion: a finger on the button
    _h.copy(BTN_TOP).add(_k.set(-0.004, 0.047, -0.042));
    placeHand(p, a, 'L', _h, PRESS_FINGER, PRESS_PALM, pole(a, 0.85, 0.5, -0.7), 1, 0.015);
    p.grip('L', 0.05, 0.92, 0.75);
    p.root.x += 0.03;
    return;
  }
  placeHand(p, a, 'L', town.restL, FLAT_L, DOWN, pole(a, 0.8, 0.5, -0.8));
  p.grip('L', 0.2, 0.3, 0.12);
}

// grab, a small push the other way, pull it over, hold
const PULL = curve([
  [0.42, 0],
  [0.5, -0.07, 'out'],
  [0.7, 1.04, 'out'],
  [0.8, 1, 'inOut'],
]);

const LAYER_LOOK = (i: number) => [town.valleyLook, town.downtownLook, town.craneLook, town.scanLook][i];
const LAYER_FACE = ['delighted', 'focus', 'content', 'focus'];

function leverClip(i: number): Clip {
  return {
    name: `gs.lever${i}`,
    duration: 1.4,
    fadeIn: 0.15,
    fadeOut: 0.4,
    secondary: 0.4,
    events(t, prev, a) {
      const at = (x: number) => prev < x && t >= x;
      if (prev <= 0.0001) {
        a.lookAt(town.knobLook[i], 7, 0.6, 1);
        town.face('focus');
      }
      if (at(0.66)) {
        town.layer(i);
        a.lookAt(LAYER_LOOK(i), 6, 0.9, 0.9);
        town.face(LAYER_FACE[i]);
      }
      if (at(0.86)) town.release(i);
    },
    pose(t, p, w, a) {
      const reach = env(t, 0.04, 0.4, 0.92, 1.3);
      if (reach <= 0) return;
      const pull = t < 0.42 ? 0 : t > 0.8 ? 1 : PULL(t);
      if (t >= 0.42 && t <= 0.86) town.drive(i, pull);
      town.knobAt(i, t < 0.42 ? town.lv[i] : pull, _k);
      _k.y += 0.004 + (t > 0.86 ? 0.04 * smooth((t - 0.86) / 0.3) : 0);
      placeHand(p, a, 'L', _k, KNOB_FINGER, DOWN, pole(a, 0.85, 0.5, -0.7), reach * w, 0.012);
      p.grip('L', 0.9, 0.95, 0.72, reach * w);
      // a lean towards the far levers, and into the pull
      const yk = env(t, 0.5, 0.62, 0.74, 0.95);
      p.add('spine', (3 * reach - 2 * yk) * w, -4 * reach * w, 2 * reach * w);
      p.add('chest', 2 * reach * w, -3 * reach * w, 0);
      p.root.x += 0.006 * i * reach * w;
      p.setFace('browDown', 0.3 * yk, w);
      p.setFace('grin', 0.35 * env(t, 0.66, 0.74, 0.95, 1.2), w);
    },
  };
}
const LEVER_CLIPS = [0, 1, 2, 3].map(leverClip);

/** the stubborn crane: up under his hand, pushed down, back up again */
const GAG_UP = (t: number) => {
  if (t < 1.55) return popIn(t, 0.5);
  if (t < 2.12) return 1 - 0.85 * smooth((t - 1.55) / 0.3);
  return 0.15 + 0.85 * popIn(t - 2.12, 0.4);
};
const GAG_CLIP: Clip = {
  name: 'gs.gag',
  duration: 3.0,
  fadeIn: 0.05,
  fadeOut: 0.5,
  secondary: 0.5,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) s.engine.cam.kick(0.2);
    if (at(0.12)) {
      a.lookAt(town.holeLook, 8, 0.75, 1);
      town.face('surprised');
      a.blink(true);
    }
    if (at(0.95)) {
      a.lookAt(s.visitor, 7, 0.5, 1);
      town.face('deadpan');
    }
    if (at(1.45)) {
      a.lookAt(town.holeLook, 7, 0.75, 1);
      town.face('determined');
    }
    if (at(2.14)) {
      town.face('surprised');
      s.engine.cam.kick(0.15);
    }
    if (at(2.4)) {
      town.restL = REST_L2;
      a.lookAt(s.visitor, 7, 0.6, 1);
      town.face('deadpan');
    }
  },
  pose(t, p, w, a) {
    const g = GAG_UP(t);
    town.gag = g;
    // his palm rides it up, lifts off, pushes it down, then jumps when it springs
    const top = DESK_TOP + CRANE_H * DESK_CRANE_S * g + 0.004;
    const off = 0.03 * env(t, 0.92, 1.1, 1.38, 1.5) + 0.035 * env(t, 2.12, 2.2, 2.4, 2.6);
    _h.set(HOLE.x, Math.max(top, DESK_TOP + 0.001) + off, HOLE.z);
    const hold = env(t, 0, 0.01, 2.3, 2.7);
    placeHand(p, a, 'L', _h, FLAT_L, DOWN, pole(a, 0.8, 0.5, -0.8), hold * w, 0.026);
    p.grip('L', 0.25, 0.32, 0.15, hold * w);
    // startled back, then leaning on it, then a shrug
    const st = env(t, 0.05, 0.2, 0.45, 0.75);
    p.add('chest', -4 * st * w, 0, 0);
    p.add('head', -5 * st * w, 0, 0);
    p.addPair('shoulder', 0, 0, 5 * st * w);
    p.setFace('wide', 0.5 * st, w);
    p.setFace('browUp', 0.6 * st, w);
    const push = env(t, 1.5, 1.7, 2.05, 2.15);
    p.add('spine', 5 * push * w, 0, 0);
    p.add('chest', 3 * push * w, 0, 0);
    p.setFace('angry', 0.35 * push, w);
    p.setFace('grin', 0.4 * push, w);
    const jump = env(t, 2.12, 2.18, 2.3, 2.5);
    p.add('chest', -3 * jump * w, 0, 0);
    p.setFace('wide', 0.6 * jump, w);
    const shrug = env(t, 2.45, 2.6, 2.8, 3.0);
    p.addPair('shoulder', 0, 0, 8 * shrug * w);
    p.add('head', 0, 0, 5 * shrug * w);
    p.setFace('flat', 0.5 * shrug, w);
  },
};

/** the button: a finger on it, the flag goes up, a nod */
const FLAG_CLIP: Clip = {
  name: 'gs.flag',
  duration: 2.0,
  fadeIn: 0.15,
  fadeOut: 0.45,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(town.flagLook, 7, 0.3, 1);
      town.face('focus');
    }
    if (at(0.3)) a.lookAt(town.btnLook, 7, 0.25, 1);
    if (at(0.47)) town.press();
    if (at(0.6)) {
      a.lookAt(town.flagLook, 7, 0.8, 1);
      town.face('content');
    }
    if (at(1.4)) {
      a.lookAt(s.visitor, 6, 0.6, 1);
      town.face('smug');
    }
  },
  pose(t, p, w, a) {
    const reach = env(t, 0.06, 0.36, 0.85, 1.2);
    const dip = env(t, 0.38, 0.45, 0.5, 0.6);
    town.btn = dip;
    if (reach > 0) {
      _h.copy(BTN_TOP).add(_k.set(-0.004, 0.047 - 0.007 * dip, -0.042));
      placeHand(p, a, 'L', _h, PRESS_FINGER, PRESS_PALM, pole(a, 0.85, 0.5, -0.7), reach * w, 0.015);
      p.grip('L', 0.05, 0.92, 0.75, reach * w);
      p.root.x += 0.03 * reach * w;
      p.add('spine', 3 * reach * w, -3 * reach * w, 0);
    }
    const nod = env(t, 0.7, 0.8, 0.9, 1.05);
    p.add('head', 7 * nod * w, 0, 0);
  },
};

/** one sweep of the hand knocks all four levers back */
const RESET_CLIP: Clip = {
  name: 'gs.reset',
  duration: 1.5,
  fadeIn: 0.15,
  fadeOut: 0.4,
  secondary: 0.4,
  events(t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(town.knobLook[2], 6, 0.5, 1);
      town.face('content');
    }
    if (prev < 0.9 && t >= 0.9) a.lookAt(town.cityLook, 6, 0.6, 0.9);
  },
  pose(t, p, w, a) {
    const sweep = env(t, 0.05, 0.3, 0.9, 1.3);
    if (sweep <= 0) return;
    const u = smooth((t - 0.3) / 0.5);
    const x = LEVER_X[3] + 0.025 + (LEVER_X[0] - 0.035 - LEVER_X[3] - 0.025) * u;
    for (let i = 3; i >= 0; i--) if (t > 0.3 && x < LEVER_X[i] + 0.006 && town.lv[i] > 0.5) town.flip(i);
    _h.set(x, DESK_TOP + 0.06, -0.338 + 0.012 * env(t, 0.3, 0.4, 0.75, 0.85));
    placeHand(p, a, 'L', _h, _f.set(-0.3, 0.92, -0.25), _n.set(0, 0.26, 0.97), pole(a, 0.85, 0.45, -0.75), sweep * w, 0.02);
    p.grip('L', 0.15, 0.2, 0.1, sweep * w);
    p.root.x += 0.02 * sweep * w * (1 - u);
    p.add('spine', 3 * sweep * w, -3 * sweep * w * (1 - u), 0);
  },
};

export const GS_CLIPS: Record<string, Clip> = {
  lever0: LEVER_CLIPS[0],
  lever1: LEVER_CLIPS[1],
  lever2: LEVER_CLIPS[2],
  lever3: LEVER_CLIPS[3],
  gag: GAG_CLIP,
  flag: FLAG_CLIP,
  reset: RESET_CLIP,
};

export function gsEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = PITCH;
  d.hold = 0;
  d.scratch = 0;
  d.armYaw.target = ARM_AWAY;
  d.armLift.target = 0.09;
  if (instant) {
    d.armYaw.snap(ARM_AWAY);
    d.armLift.snap(0.09);
  }
  d.labelColor.target = 0;
  d.stylusColor.target = 0;
  d.paintLabel(LABEL);
  s.letters!.show('GREENSHIFT', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => gsStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function gsExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.scratch = 0;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
  s.actor!.express('content');
}
