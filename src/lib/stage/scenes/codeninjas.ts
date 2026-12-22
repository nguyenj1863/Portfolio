import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS, createLetterMaterial } from '../type';
import { backIn, backOut, clamp01, easeOut, lerp, smooth } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { createLabelMaterial, drawLabel, fontFamilies, paintLabel, type Label, type LabelMaterial, type LabelSpec } from '../label';
import type { CameraPose } from './legacy';
import type { EnterMode, SceneContext, StageScene } from './legacy';

/**
 * Code Ninjas: the infinite-loop inventor.
 *
 * A small inventor in a lab coat and oversized goggles carefully stacks two
 * code blocks, then digs a green while (true) block out of the crate and
 * wraps it round them. The body of the loop starts copying itself: the
 * inventor is pleased, then puzzled, as the program grows and copies spill
 * out of it, until the heap buries them. A hand comes out of the heap and
 * pulls the green block; everything stops; the inventor rises cautiously out
 * of the heap, it clears, and they celebrate, tossing the green block and
 * catching it (and keep it, eyeing the program now and then and deciding
 * against it).
 *
 * The inventor is rigid parts on a small rig: a turn, a lean, a crouch, the
 * head, and two-bone arms that reach for targets (blocks, the crate, their own
 * hips). The performance is a list of key poses; faces are eyes, brows and a
 * few mouths.
 */

const T = {
  pickA: 0.7,
  placeA: 1.25,
  pickB: 1.62,
  placeB: 2.15,
  pickC: 2.55,
  wrap: 3.2,
  copies: [3.55, 3.82, 4.06, 4.28, 4.5],
  spill: 4.78,
  buried: 6.85,
  hand: 7.2,
  grip: 7.7,
  yank: 7.8,
  stop: 7.92,
  peek: 8.5,
  clear: 9.55,
  toss: 10.3,
  catch: 10.85,
  end: 12.0,
} as const;

/** the workshop's scale on the plinth, and where it stands */
const WS = 1.3;
const WX = -0.12;

// the program (workshop units)
const SX = 0.4;
const SZ = 0.02;
const BW = 0.26; // block width, height, depth
const BH = 0.07;
const BD = 0.1;
const SW = 0.05; // the while block's spine width and bottom bar height
const BB = 0.05;
const WT = SW + BW + 0.02;
const CX = SX - BW / 2 - SW / 2; // the spine's centre when wrapped
const INNER_MAX = 7;
/** an empty while block closes up, as C-blocks do round nothing */
const C_EMPTY = 0.6;
const SPILLS = 40;

// the heap of copies, over the inventor
const PILE_R = 0.33;
const PILE_H = 0.64;
const CELL = 0.06;

/** props moved from where the model has them (workshop units) */
const DESK_SHIFT = -0.14;
const DESK_PARTS = ['desk', 'monitor', 'keyboard', 'breadboard', 'led', 'resistor', 'chip'];

const TECH: Placement[] = [
  { id: 'python', at: [-0.82, 1.42, -0.55], compact: [-0.66, 1.62, -0.5], tilt: 0.05 },
  { id: 'javascript', at: [-1.28, 0.98, 0.02], compact: [-0.86, 1.18, 0.0], tilt: -0.05 },
  { id: 'java', at: [0.86, 1.46, -0.6], compact: [0.62, 1.66, -0.5], tilt: -0.04 },
  { id: 'c', at: [1.34, 1.0, -0.05], compact: [0.9, 1.2, 0.0], tilt: 0.05 },
];

const POSE_WIDE: CameraPose = { target: [0.05, 0.56, 0], az: 0, el: 13, fov: 26, fit: [3.05, 1.7], frac: [0.6, 0.86], shift: [0.26, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.02, 0.64, 0], az: 0, el: 14, fov: 32, fit: [2.95, 2.05], frac: [0.98, 0.42], shift: [0, 0.4] };

type Mouth = 'smile' | 'o' | 'grin' | 'wavy';
type V3 = [number, number, number];
type Tgt = V3 | string;

interface Pose {
  x: number;
  hop: number;
  yaw: number;
  lean: number;
  crouch: number;
  hy: number;
  hp: number;
  hr: number;
  L: Tgt;
  R: Tgt;
  out: number;
  ey: number;
  ep: number;
  bl: number;
  br: number;
  sq: number;
  mouth: Mouth;
}

// hand targets in the hips' frame (x: the inventor's left on screen, y up, z forward)
const REST_L: V3 = [-0.13, 0.01, 0.03];
const REST_R: V3 = [0.13, 0.01, 0.03];
const HOLD_L: V3 = [-0.1, 0.05, 0.14];
const HOLD_R: V3 = [0.1, 0.05, 0.14];
const UP_L: V3 = [-0.21, 0.4, 0.04];
const UP_R: V3 = [0.21, 0.4, 0.04];
const HIPS_L: V3 = [-0.125, 0.075, -0.01];
const HIPS_R: V3 = [0.125, 0.075, -0.01];
const SCRATCH_R: V3 = [0.17, 0.43, 0.0];
const COVER_L: V3 = [-0.08, 0.5, 0.06];
const COVER_R: V3 = [0.08, 0.5, 0.06];

const BASE: Pose = {
  x: 0,
  hop: 0,
  yaw: 0.95,
  lean: 0,
  crouch: 0,
  hy: 0,
  hp: 0.05,
  hr: 0,
  L: REST_L,
  R: REST_R,
  out: 0.2,
  ey: 0,
  ep: -0.1,
  bl: 0,
  br: 0,
  sq: 0,
  mouth: 'smile',
};

/** the performance: each key is the pose reached at that time (unlisted values carry over) */
const KEYS: [number, Partial<Pose>][] = [
  [0.0, {}],
  // two blocks from the crate onto the baseplate, carefully
  [0.35, { yaw: -1.0, lean: 0.2, L: 'crate', R: 'crate', hp: 0.3, ep: -0.35, out: 0.6 }],
  [0.7, { lean: 0.38, crouch: 0.03 }],
  [1.0, { yaw: 0.1, lean: 0.0, crouch: 0, L: HOLD_L, R: HOLD_R, hp: 0.15, ep: -0.2 }],
  [1.15, { yaw: 0.95, lean: 0.15, L: 'slotA', R: 'slotA', hp: 0.25, out: 0.5 }],
  [1.28, { lean: 0.22 }],
  [1.45, { yaw: 0.2, lean: 0.05, L: REST_L, R: REST_R, hp: 0.05 }],
  [1.62, { yaw: -1.0, lean: 0.38, crouch: 0.03, L: 'crate', R: 'crate', hp: 0.3 }],
  [1.9, { yaw: 0.1, lean: 0, crouch: 0, L: HOLD_L, R: HOLD_R, hp: 0.15 }],
  [2.05, { yaw: 0.95, lean: 0.15, L: 'slotB', R: 'slotB', hp: 0.22 }],
  [2.17, { lean: 0.2 }],
  [2.32, { yaw: -0.2, lean: 0.05, L: REST_L, R: REST_R, hp: 0.05 }],
  // the green block, dug out of the crate and admired
  [2.55, { yaw: -1.05, lean: 0.42, crouch: 0.05, L: 'crate', R: 'crate', hp: 0.3, mouth: 'o', bl: 0.4, br: 0.4 }],
  [2.88, { yaw: 0.15, lean: -0.1, crouch: 0, L: HOLD_L, R: HOLD_R, out: 0.4, hp: 0.3, ep: -0.35, mouth: 'grin', sq: 0.5, bl: 0.3, br: 0.3 }],
  [3.02, { yaw: 0.3 }],
  [3.14, { yaw: 0.95, lean: 0.2, L: 'wrap', R: 'wrap', hp: 0.18, ep: -0.1, sq: 0.2 }],
  [3.24, { lean: 0.3 }],
  // done: hands on hips, pleased
  [3.5, { x: -0.04, yaw: 0.55, lean: -0.08, L: HIPS_L, R: HIPS_R, out: 1, hp: -0.15, hy: 0.15, mouth: 'smile', sq: 0.55, ep: 0.1, bl: 0, br: 0 }],
  [4.28, { hp: -0.1, sq: 0.45 }],
  // ... then not so sure
  [4.52, { sq: 0, mouth: 'o', bl: 0.5, br: 0.5, hp: -0.2, hy: 0.35, ep: 0.3, ey: 0.2 }],
  [4.8, { L: REST_L, R: SCRATCH_R, out: 0.7, hr: 0.22, bl: 0.9, br: -0.3, mouth: 'wavy', hp: -0.28, ep: 0.45 }],
  [5.5, { hr: -0.15, hy: 0.1 }],
  [5.78, { crouch: 0.14, lean: 0.25, L: COVER_L, R: COVER_R, out: 0.9, hr: 0, hp: 0.15, mouth: 'o', bl: 1, br: 1, sq: 0.6 }],
  [6.85, { crouch: 0.18 }],
  // under the heap (hidden) only the right hand comes out: the body stands taller and shifts so it reaches
  [7.15, { crouch: 0, lean: 0, x: 0.02, yaw: 0.95, hop: 0.16, L: REST_L, R: 'pokeIn', out: 0.3, sq: 0, mouth: 'o' }],
  [7.45, { R: 'poke' }],
  [7.7, { R: 'grip' }],
  [7.76, { R: 'gripIn' }],
  [7.95, { R: 'yank', x: -0.12 }],
  [8.35, { R: 'sink', x: -0.04, hop: 0 }],
  // then rises through it, cautiously, and looks about
  [8.5, { x: 0, crouch: 0.27, yaw: 0.4, L: HOLD_L, R: HOLD_R, out: 0.3, hp: 0, hy: 0, bl: 0.8, br: 0.8, ey: 0, ep: 0, mouth: 'o' }],
  [9.0, { crouch: 0.02 }],
  [9.18, { hy: 0.5, ey: 0.6 }],
  [9.42, { hy: -0.45, ey: -0.6 }],
  [9.6, { hy: 0, ey: 0, bl: 0.3, br: 0.3, mouth: 'smile', crouch: 0 }],
  // and celebrates: a toss, a catch, a jump
  [10.15, { crouch: 0.07, lean: 0.12, hp: 0.12 }],
  [10.3, { crouch: 0, lean: -0.1, L: UP_L, R: UP_R, mouth: 'grin', sq: 0.6, hp: -0.45, ep: 0.5, bl: 0.6, br: 0.6, out: 0.5 }],
  [10.72, { hp: -0.3, ep: 0.25 }],
  [10.85, { L: HOLD_L, R: HOLD_R, crouch: 0.05, lean: 0.05, hp: 0.05, ep: -0.1, out: 0.3 }],
  [11.0, { crouch: 0, lean: 0 }],
  [11.5, {}],
  [12.0, { yaw: 0.35, L: HOLD_L, R: HOLD_R, out: 0.3, hp: 0, hy: 0, mouth: 'smile', sq: 0.3, bl: 0.2, br: 0.2 }],
];

const POSES: [number, Pose][] = (() => {
  let p = { ...BASE };
  return KEYS.map(([t, k]) => {
    p = { ...p, ...k };
    return [t, p] as [number, Pose];
  });
})();

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3_ = new THREE.Vector3();
const V4 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const XA = new THREE.Vector3(1, 0, 0);
const ZA = new THREE.Vector3(0, 0, 1);

type Kind = 'print' | 'inc';

interface Block {
  node: THREE.Group;
  kind: Kind;
  /** when it popped into the stack (-1: not yet), and when it is cleared away */
  born: number;
  gone: number;
}

interface Spill {
  node: THREE.Group;
  on: boolean;
  t: number;
  dur: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  arc: number;
  yaw1: number;
  tumble: THREE.Vector3;
  landed: boolean;
  pop: number;
  nudge: THREE.Vector3;
  nudgeT: number;
}

interface Rig {
  root: THREE.Group;
  hips: THREE.Group;
  neck: THREE.Group;
  hairG: THREE.Group;
  sh: THREE.Group[];
  el: THREE.Group[];
  legs: THREE.Group[];
  S: THREE.Vector3[];
  upper: number;
  fore: number;
  hip: number;
  meshes: THREE.Mesh[];
  foreR: THREE.Mesh;
  eyes: THREE.Mesh[];
  brows: THREE.Mesh[];
  browY: number[];
  mouths: Record<Mouth, THREE.Mesh>;
  body: THREE.Mesh;
}

type CState = 'crate' | 'carry' | 'wrap' | 'wrapped' | 'pulled' | 'held';

const hash = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function blockShape(w: number, h: number, notch = true) {
  const r = Math.min(0.012, h / 4);
  const x0 = -w / 2;
  const y0 = -h / 2;
  const nx = x0 + 0.035;
  const nw = 0.055;
  const nd = 0.013;
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  if (notch) {
    // a tab underneath and a notch on top, as toy code blocks have
    s.lineTo(nx, y0);
    s.lineTo(nx + 0.01, y0 - nd);
    s.lineTo(nx + nw - 0.01, y0 - nd);
    s.lineTo(nx + nw, y0);
  }
  s.lineTo(x0 + w - r, y0);
  s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, y0 + h - r);
  s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  if (notch) {
    s.lineTo(nx + nw, y0 + h);
    s.lineTo(nx + nw - 0.01, y0 + h - nd);
    s.lineTo(nx + 0.01, y0 + h - nd);
    s.lineTo(nx, y0 + h);
  }
  s.lineTo(x0 + r, y0 + h);
  s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

function extrude(shape: THREE.Shape, depth: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** the while block's height around n blocks */
const cHeight = (n: number) => BB + n * BH + BH;

export async function createCodeNinjas(ctx: SceneContext): Promise<StageScene> {
  const s = new CodeNinjasScene(ctx);
  await s.build();
  return s;
}

class CodeNinjasScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  /** the workshop, scaled onto the plinth; everything below is in its units */
  private world = new THREE.Group();
  /** the solid blocks (shown once the dots have gathered) */
  private solids = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private rig!: Rig;
  private y0 = 0.033;
  private cratePick = new THREE.Vector3();

  // the program
  private blockGeo!: THREE.ExtrudeGeometry;
  private blockMat!: THREE.ShaderMaterial;
  private emerald!: THREE.ShaderMaterial;
  private labelGeo = {} as Record<Kind, THREE.PlaneGeometry>;
  private labelMat = {} as Record<Kind, LabelMaterial>;
  /** the while block's own labels (its top and bottom bars) */
  private loopTex: THREE.Texture[] = [];
  private stack: Block[] = [];
  private copies: Block[] = [];
  private spills: Spill[] = [];
  private spillN = 0;
  private nextSpill = 0;
  private c!: { group: THREE.Group; top: THREE.Group; spine: THREE.Mesh; bottom: THREE.Group; n: number };
  private cState: CState = 'crate';
  private cFrom = new THREE.Vector3();
  private cFromQ = new THREE.Quaternion();
  private cT = 0;
  private grip = new THREE.Vector3();
  private carryBlock: Block | null = null;
  private placing: { b: Block; from: THREE.Vector3; yaw: number; slot: number; t: number } | null = null;
  private topLift = 0;
  private looping = false;
  private rate = 0;
  private settle = 0;

  // the heap
  private heights: Float32Array = new Float32Array(0);
  private cols = 0;
  private rows = 0;
  private pileX0 = -0.42;
  private pileZ0 = -0.36;
  private nudged = false;

  // around it
  private loop!: THREE.Mesh;
  private loopSpin = 0;
  private loopK = 0;
  private led!: THREE.Mesh;
  private ledK = 0;
  private screen!: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; mat: LabelMaterial; lines: string[]; dirty: boolean; t: number; cursor: boolean };
  private printed = 0;
  private printedShown = -1;
  private xbox!: { label: Label; mat: LabelMaterial; spec: (n: number) => LabelSpec; shown: number };

  private tech!: TechObjects;
  seq: number = T.end;
  private prev = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private blinkT = 2;
  private idleT = 4;
  private idleLift = 0;
  private hopT = -1;
  private hairV = 0;
  private hairA = 0;
  private lastHop = 0;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    // sampled finer in proportion: the workshop is scaled up on the plinth
    const S = this.ctx.spacing / WS;
    const gltf = await loadGLB('/models/stage/codeninjas.glb');
    const m = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = m.get(n);
      if (!x) throw new Error(`codeninjas.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:codeninjas';
    this.world.scale.setScalar(WS);
    this.world.position.x = WX;
    this.group.add(this.world);
    this.world.add(this.solids);

    this.rig = this.buildRig(get);
    this.world.add(this.rig.root);

    // the workshop
    const base = get('baseplate');
    this.y0 = (base.userData.top as number) ?? 0.033;
    const crate = get('crate');
    this.cratePick.set(crate.position.x, 0.12, crate.position.z);
    const props = ['baseplate', 'crate', ...DESK_PARTS, 'battery', 'brace_open', 'brace_close'];
    for (const n of props) this.world.add(get(n));
    base.position.x = SX;
    for (const n of DESK_PARTS) this.node[n].position.x += DESK_SHIFT;
    this.node.battery.position.x += DESK_SHIFT * 0.6;
    // the braces stand at the back corners, the workshop between them
    this.node.brace_open.position.set(-0.74, 0, -0.46);
    this.node.brace_close.position.set(1.0, 0, -0.34);
    for (const n of ['brace_open', 'brace_close']) this.node[n].scale.setScalar(0.86);
    this.loop = get('loop');
    this.loop.visible = false;
    this.world.add(this.loop);
    const varbox = get('varbox');
    varbox.position.set(-0.56, 0, -0.18);
    varbox.rotation.y = 0.4;
    this.world.add(varbox);

    const r = this.rig;
    const part = (mesh: THREE.Mesh, spec: Partial<Parameters<typeof dotMesh>[1]>) =>
      dotMesh(mesh, { spacing: S * 0.8, albedo: 0.94, rim: 0.3, hull: 0.7, ...spec });
    const prop = (mesh: THREE.Mesh, f: number, hull = 0.8) => dotMesh(mesh, { spacing: S * f, albedo: 0.9, rim: 0.3, hull });
    const jobs: Promise<Dotted>[] = [
      part(r.body, { albedo: 0.98, hull: 0.8, spacing: S * 0.85 }),
      part(this.node.head, { albedo: 0.93, hull: 0.8 }),
      part(this.node.hair, { albedo: 0.9, twoSided: true, hull: 0.6 }),
      part(this.node.goggles, { albedo: 0.9, hull: 0.7, twoSided: true }),
      dotMesh(this.node.lens, { spacing: S * 0.75, glass: true, haze: 0.03, twoSided: true, rim: 0 }),
      ...r.eyes.map((e) => part(e, { albedo: 0.98, hull: 0.5, spacing: S * 0.6 })),
      ...r.brows.map((b) => part(b, { albedo: 0.9, hull: 0.5, spacing: S * 0.6 })),
      ...Object.values(r.mouths).map((mm) => part(mm, { albedo: 0.9, hull: 0.5, spacing: S * 0.6 })),
      ...['arm_L', 'arm_R', 'fore_L', 'fore_R', 'leg_L', 'leg_R'].map((n) => part(this.node[n], { albedo: 0.96 })),
      prop(base, 1),
      prop(crate, 0.9, 0.7),
      prop(this.node.desk, 1),
      prop(this.node.monitor, 0.9),
      prop(this.node.keyboard, 0.75, 0.6),
      ...['breadboard', 'led', 'resistor', 'chip', 'battery'].map((n) => prop(this.node[n], 0.65, 0.5)),
      prop(this.node.brace_open, 1.1),
      prop(this.node.brace_close, 1.1),
      prop(this.loop, 0.85, 0.7),
      prop(varbox, 0.9, 0.7),
    ];
    const [done, tech] = await Promise.all([Promise.all(jobs), TechObjects.create('block', TECH, this.ctx.camera)]);
    for (const d of done) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.tech = tech;
    this.group.add(tech.group);

    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], spec: 0.3 });
    await this.buildProgram();
    await this.buildScreen();
    await this.buildVarLabel(varbox);
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 16, 10), this.emerald);
    this.led.position.copy(this.node.led.position).add(V1.set(0, 0.008, 0));
    this.led.visible = false;
    this.solids.add(this.led);
    this.buildPile();

    this.pickables = [...r.meshes, this.node.monitor, ...tech.pickables];
    this.reset();
  }

  /** the inventor's parts on a rig of groups: pivots are groups, so a part can be hidden on its own */
  private buildRig(get: (n: string) => THREE.Mesh): Rig {
    const root = new THREE.Group();
    root.name = 'inventor';
    const body = get('body');
    const bu = body.userData as Record<string, number[] | number>;
    const restHip = body.position.clone();
    const hips = new THREE.Group();
    hips.position.copy(restHip);
    root.add(hips);
    const attach = (mesh: THREE.Object3D, parent: THREE.Object3D, rest: THREE.Vector3) => {
      mesh.position.sub(rest);
      parent.add(mesh);
    };
    attach(body, hips, restHip);
    const head = get('head');
    const restNeck = head.position.clone();
    const neck = new THREE.Group();
    neck.position.copy(restNeck).sub(restHip);
    neck.rotation.order = 'YXZ';
    hips.add(neck);
    const meshes: THREE.Mesh[] = [body];
    for (const n of ['head', 'goggles', 'lens', 'eye_L', 'eye_R', 'brow_L', 'brow_R', 'mouth_smile', 'mouth_o', 'mouth_grin', 'mouth_wavy']) {
      const x = get(n);
      attach(x, neck, restNeck);
      meshes.push(x);
    }
    // the hair sways about the head's centre
    const hairG = new THREE.Group();
    hairG.position.set(0, 0.16, 0);
    neck.add(hairG);
    const hair = get('hair');
    hair.position.sub(restNeck).sub(hairG.position);
    hairG.add(hair);
    meshes.push(hair);
    const sh: THREE.Group[] = [];
    const el: THREE.Group[] = [];
    const legs: THREE.Group[] = [];
    const S: THREE.Vector3[] = [];
    for (const s of ['L', 'R']) {
      const arm = get(`arm_${s}`);
      const restSh = arm.position.clone();
      const g = new THREE.Group();
      g.position.copy(restSh).sub(restHip);
      hips.add(g);
      attach(arm, g, restSh);
      const fore = get(`fore_${s}`);
      const restEl = fore.position.clone();
      const e = new THREE.Group();
      e.position.copy(restEl).sub(restSh);
      g.add(e);
      attach(fore, e, restEl);
      const leg = get(`leg_${s}`);
      const restLeg = leg.position.clone();
      const lg = new THREE.Group();
      lg.position.copy(restLeg).sub(restHip);
      hips.add(lg);
      attach(leg, lg, restLeg);
      sh.push(g);
      el.push(e);
      legs.push(lg);
      S.push(g.position.clone());
      meshes.push(arm, fore, leg);
    }
    const brows = [this.node.brow_L, this.node.brow_R];
    return {
      root,
      hips,
      neck,
      hairG,
      sh,
      el,
      legs,
      S,
      upper: (bu.elbow as number) ?? 0.1,
      fore: (bu.hand as number) ?? 0.108,
      hip: restHip.y,
      meshes,
      foreR: this.node.fore_R,
      eyes: [this.node.eye_L, this.node.eye_R],
      brows,
      browY: brows.map((b) => b.position.y),
      mouths: { smile: this.node.mouth_smile, o: this.node.mouth_o, grin: this.node.mouth_grin, wavy: this.node.mouth_wavy },
      body,
    };
  }

  private async buildProgram() {
    this.blockGeo = extrude(blockShape(BW, BH), BD);
    this.blockMat = createLetterMaterial();
    const lh = 0.04;
    const [lp, li, lw, lb] = await Promise.all([
      drawLabel({ text: 'print(x)', font: 'mono', weight: 600, px: 64 }),
      drawLabel({ text: 'x += 1', font: 'mono', weight: 600, px: 64 }),
      drawLabel({ text: 'while (true) {', font: 'mono', weight: 600, px: 64 }),
      drawLabel({ text: '}', font: 'mono', weight: 600, px: 64 }),
    ]);
    this.loopTex.push(lw.texture, lb.texture);
    for (const [k, l] of [
      ['print', lp],
      ['inc', li],
    ] as [Kind, Label][]) {
      this.labelGeo[k] = new THREE.PlaneGeometry(lh * l.aspect, lh);
      this.labelMat[k] = createLabelMaterial(l.texture, true);
    }
    const make = (kind: Kind): Block => {
      const node = new THREE.Group();
      const body = new THREE.Mesh(this.blockGeo, this.blockMat);
      body.name = 'block';
      const label = new THREE.Mesh(this.labelGeo[kind], this.labelMat[kind]);
      label.position.z = BD / 2 + 0.0075;
      label.renderOrder = 4;
      node.add(body, label);
      node.visible = false;
      this.solids.add(node);
      return { node, kind, born: -1, gone: -1 };
    };
    // the two the inventor stacks, the copies that grow inside the loop, and the ones that spill out of it
    this.stack = [make('print'), make('inc')];
    for (let i = 2; i < INNER_MAX; i++) this.copies.push(make(i % 2 === 0 ? 'print' : 'inc'));
    for (let i = 0; i < SPILLS; i++) {
      const b = make(i % 2 === 0 ? 'print' : 'inc');
      this.spills.push({
        node: b.node,
        on: false,
        t: 0,
        dur: 0.6,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        arc: 0.2,
        yaw1: 0,
        tumble: new THREE.Vector3(),
        landed: false,
        pop: -1,
        nudge: new THREE.Vector3(),
        nudgeT: -1,
      });
    }

    // the while block: a top bar, a spine and a bottom bar; its origin is the spine's foot
    const group = new THREE.Group();
    group.name = 'while';
    const topBar = new THREE.Group();
    const tb = new THREE.Mesh(extrude(blockShape(WT, BH), BD), this.emerald);
    const tl = new THREE.Mesh(new THREE.PlaneGeometry(lh * lw.aspect, lh), createLabelMaterial(lw.texture, true));
    tl.position.set(-WT / 2 + SW + 0.012 + (lh * lw.aspect) / 2, 0, BD / 2 + 0.0075);
    tl.renderOrder = 4;
    topBar.add(tb, tl);
    topBar.position.x = WT / 2 - SW / 2;
    const bottom = new THREE.Group();
    const bb = new THREE.Mesh(extrude(blockShape(WT, BB, false), BD), this.emerald);
    const bl = new THREE.Mesh(new THREE.PlaneGeometry(lh * lb.aspect, lh), createLabelMaterial(lb.texture, true));
    bl.position.set(-WT / 2 + SW + 0.02, 0, BD / 2 + 0.0075);
    bl.renderOrder = 4;
    bottom.add(bb, bl);
    bottom.position.set(WT / 2 - SW / 2, BB / 2, 0);
    // a unit spine stretched between the bars (its rounded ends hide inside them)
    const spine = new THREE.Mesh(extrude(blockShape(SW, 1, false), BD * 0.98), this.emerald);
    group.add(topBar, bottom, spine);
    this.solids.add(group);
    this.c = { group, top: topBar, spine, bottom, n: C_EMPTY };
    this.shapeC(C_EMPTY);
  }

  /** the while block round n blocks */
  private shapeC(n: number) {
    const c = this.c;
    c.n = n;
    const a = BB / 2;
    const b = cHeight(n) - BH / 2;
    c.spine.scale.y = b - a;
    c.spine.position.y = (a + b) / 2;
    c.top.position.y = b;
  }

  private async buildScreen() {
    const mon = this.node.monitor;
    const size = (mon.userData.screen_size as number[]) ?? [0.168, 0.124];
    const at = (mon.userData.screen as number[]) ?? [0, 0.135, 0.0235];
    const canvas = document.createElement('canvas');
    canvas.width = 336;
    canvas.height = Math.round((336 * size[1]) / size[0]);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 4;
    const mat = createLabelMaterial(texture, false);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size[0] * 0.94, size[1] * 0.94), mat);
    plane.position.set(at[0], at[1], at[2] + 0.002);
    plane.renderOrder = 4;
    mon.add(plane);
    try {
      await document.fonts.load(`600 42px ${fontFamilies().mono}`);
    } catch {
      // a fallback font still draws
    }
    this.screen = { canvas, texture, mat, lines: [], dirty: true, t: 0, cursor: false };
  }

  private paintScreen() {
    const { canvas, texture, lines, cursor } = this.screen;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#fff';
    g.font = `600 42px ${fontFamilies().mono}`;
    g.textBaseline = 'alphabetic';
    // a few lines, large enough to read at the monitor's size
    const shown = lines.slice(-4);
    shown.forEach((l, i) => g.fillText(l, 22, 56 + i * 56));
    if (cursor) g.fillRect(22 + g.measureText(shown[shown.length - 1] ?? '').width + 6, 56 + (shown.length - 1) * 56 - 34, 22, 40);
    texture.needsUpdate = true;
  }

  private say(...lines: string[]) {
    const l = this.screen.lines;
    if (l.length && (l[l.length - 1] === '> ' || l[l.length - 1] === '')) l.pop();
    l.push(...lines);
    if (l.length > 12) l.splice(0, l.length - 12);
    this.screen.dirty = true;
  }

  private async buildVarLabel(box: THREE.Mesh) {
    const spec = (n: number): LabelSpec => ({ text: `x = ${String(n).padStart(4, ' ')}`, font: 'mono', weight: 600, px: 64 });
    const label = await drawLabel(spec(0));
    const mat = createLabelMaterial(label.texture, false);
    const h = 0.03;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h * label.aspect, h), mat);
    plane.position.set(0, 0.045, 0.062);
    plane.renderOrder = 4;
    box.add(plane);
    this.xbox = { label, mat, spec, shown: 0 };
  }

  private buildPile() {
    this.cols = Math.round(0.54 / CELL);
    this.rows = Math.round(0.72 / CELL);
    this.heights = new Float32Array(this.cols * this.rows);
  }

  private resetPile() {
    this.heights.fill(0);
    // the crate stands in the heap's way
    for (let i = 0; i < this.cols; i++)
      for (let j = 0; j < this.rows; j++) {
        const x = this.pileX0 + (i + 0.5) * CELL;
        const z = this.pileZ0 + (j + 0.5) * CELL;
        if (Math.abs(x - this.cratePick.x) < 0.11 && Math.abs(z - this.cratePick.z) < 0.09) this.heights[i * this.rows + j] = 0.115;
      }
  }

  /** where the next copy lands: the spot furthest below the dome over the inventor */
  private landing(i: number, out: THREE.Vector3) {
    let best = 0;
    let bestD = -1e9;
    for (let a = 0; a < this.cols; a++)
      for (let b = 0; b < this.rows; b++) {
        const x = this.pileX0 + (a + 0.5) * CELL;
        const z = this.pileZ0 + (b + 0.5) * CELL;
        if (x > 0.1) continue;
        const r2 = (x * x + z * z) / (PILE_R * PILE_R);
        if (r2 > 1) continue;
        const d = PILE_H * (1 - r2) - this.heights[a * this.rows + b] + hash(i, a * 31 + b) * 0.05;
        if (d > bestD) {
          bestD = d;
          best = a * this.rows + b;
        }
      }
    const a = Math.floor(best / this.rows);
    const b = best % this.rows;
    const x = this.pileX0 + (a + 0.5) * CELL + (hash(i, 7) - 0.5) * 0.03;
    const z = this.pileZ0 + (b + 0.5) * CELL + (hash(i, 8) - 0.5) * 0.03;
    const h = this.heights[best];
    out.set(x, h + BH / 2, z);
    // it raises the heap where it lies
    for (let p = 0; p < this.cols; p++)
      for (let q = 0; q < this.rows; q++) {
        const cx = this.pileX0 + (p + 0.5) * CELL;
        const cz = this.pileZ0 + (q + 0.5) * CELL;
        if ((cx - x) ** 2 + (cz - z) ** 2 < 0.085 * 0.085) this.heights[p * this.rows + q] = Math.max(this.heights[p * this.rows + q], h + BH * 0.85);
      }
    return out;
  }

  // -------------------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  /** before the story: blocks in the crate, the green one too */
  private reset() {
    for (const b of [...this.stack, ...this.copies]) {
      b.node.visible = false;
      b.born = -1;
      b.gone = -1;
      b.node.scale.setScalar(1);
    }
    this.stack.length = 2;
    for (const sp of this.spills) {
      sp.on = false;
      sp.landed = false;
      sp.pop = -1;
      sp.nudgeT = -1;
      sp.node.visible = false;
      sp.node.scale.setScalar(1);
    }
    this.spillN = 0;
    this.nextSpill = T.spill;
    this.nudged = false;
    this.cState = 'crate';
    this.c.group.visible = false;
    this.c.group.scale.setScalar(1);
    this.carryBlock = null;
    this.placing = null;
    this.looping = false;
    this.rate = 0;
    this.loopK = 0;
    this.topLift = 0;
    this.settle = 0;
    this.printed = 0;
    this.shapeC(C_EMPTY);
    this.screen.lines = ['> '];
    this.screen.dirty = true;
    this.resetPile();
    for (const m of this.rig.meshes) m.visible = true;
  }

  /** the end of the story, as it stands afterwards */
  private finish() {
    this.reset();
    this.stack.forEach((b, i) => {
      b.node.visible = true;
      this.placeInStack(b, i);
    });
    this.cState = 'held';
    this.c.group.visible = true;
    this.settle = 1;
    // what the run printed: the copies, then each spill (see program)
    const after = (k: number) => T.copies.length + 3 * k + k * (k + 1);
    this.printed = after(SPILLS);
    this.screen.lines = [String(after(SPILLS - 2)), String(after(SPILLS - 1)), String(this.printed), '^C', '> '];
    this.screen.dirty = true;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode === 'first';
    if (mode === 'first') {
      this.reset();
      this.seq = 0;
    } else {
      this.finish();
      this.seq = T.end;
    }
    this.prev = this.seq;
    // on a later visit, a glance at the program soon after arriving
    this.idleT = mode === 'again' ? 1.2 : 4;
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
    if (o === this.node.monitor) {
      this.say('> hello', '> ');
      return;
    }
    // the inventor: a little hop with the green block, once the story is over
    if (this.seq >= T.end && this.hopT < 0 && !this.reduced) this.hopT = 0;
  }

  update(dt: number) {
    if (this.playing) {
      this.seq = Math.min(T.end, this.seq + dt);
      if (this.seq >= T.end) this.playing = false;
    }
    this.clock += dt;
    this.apply(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------

  private apply(dt: number) {
    const s = this.seq;
    this.group.updateMatrixWorld(true);
    this.events(this.prev, s);
    this.prev = s;
    this.perform(s, dt);
    this.program(s, dt);
    this.surroundings(dt);
  }

  private events(a: number, b: number) {
    if (a >= b) return;
    const x = (t: number) => a < t && b >= t;
    if (x(T.pickA)) this.take(this.stack[0]);
    if (x(T.placeA)) this.place(0);
    if (x(T.pickB)) this.take(this.stack[1]);
    if (x(T.placeB)) this.place(1);
    if (x(T.pickC)) {
      this.cState = 'carry';
      this.cT = 0;
      this.c.group.visible = true;
    }
    if (x(T.wrap - 0.12)) {
      this.cState = 'wrap';
      this.cT = 0;
      this.cFrom.copy(this.c.group.position);
      this.cFromQ.copy(this.c.group.quaternion);
    }
    if (x(T.wrap)) {
      this.looping = true;
      this.say('> run', '');
    }
    T.copies.forEach((t, i) => {
      if (x(t)) {
        const c = this.copies[i];
        c.born = t;
        this.stack.push(c);
        this.count(1);
      }
    });
    if (x(T.grip)) {
      // the hand from the heap takes hold of the spine
      this.cState = 'pulled';
      this.hand(1, V1);
      this.grip.copy(V1).sub(this.c.group.position);
    }
    if (x(T.stop)) {
      this.looping = false;
      this.say('^C');
    }
    if (x(T.peek)) {
      this.cState = 'held';
      this.shapeC(C_EMPTY);
    }
    if (x(T.peek + 0.2) && !this.nudged) {
      // the head comes up through the heap: the copies on top of it slide off
      this.nudged = true;
      for (const sp of this.spills) {
        if (!sp.landed) continue;
        const r = Math.hypot(sp.to.x, sp.to.z);
        if (r < 0.2 && sp.to.y > 0.3) {
          const k = 1 / Math.max(r, 0.03);
          sp.nudge.set(sp.to.x * k * 0.16, -0.08, sp.to.z * k * 0.16);
          sp.nudgeT = 0;
        }
      }
    }
    if (x(T.clear)) {
      // the heap clears from the inventor outwards; the copies in the program go, top first
      for (const sp of this.spills) if (sp.on) sp.pop = T.clear + 0.04 + Math.hypot(sp.node.position.x, sp.node.position.z) * 1.1 + hash(sp.yaw1 * 100, 3) * 0.12;
      for (let i = this.stack.length - 1, k = 0; i >= 2; i--, k++) this.stack[i].gone = T.clear + 0.1 + 0.07 * k;
      this.say('> ');
    }
  }

  private take(b: Block) {
    b.node.visible = true;
    b.node.scale.setScalar(0.6);
    this.carryBlock = b;
  }

  private place(slot: number) {
    const b = this.carryBlock;
    if (!b) return;
    this.carryBlock = null;
    this.placing = { b, from: b.node.position.clone(), yaw: b.node.rotation.y, slot, t: 0 };
  }

  private slotY(i: number, lift: number) {
    return this.y0 + lift + (i + 0.5) * BH;
  }

  private placeInStack(b: Block, i: number) {
    b.node.position.set(SX, this.slotY(i, 0), SZ);
    b.node.rotation.set(0, 0, 0);
  }

  /** a point the hands reach for (workshop units) */
  private anchor(name: string, side: number, out: THREE.Vector3) {
    const yaw = this.rig.root.rotation.y;
    switch (name) {
      case 'crate':
        out.copy(this.cratePick);
        break;
      case 'slotA':
        out.set(SX, this.slotY(0, 0) + 0.05, SZ);
        break;
      case 'slotB':
        out.set(SX, this.slotY(1, 0) + 0.05, SZ);
        break;
      case 'wrap':
        out.set(CX - 0.05, this.y0 + 0.15, SZ + 0.03);
        break;
      case 'pokeIn':
        return out.set(0.04, 0.42, 0.1);
      case 'poke':
        return out.set(0.07 + Math.sin(this.clock * 9) * 0.03, 0.75, 0.09);
      case 'grip':
        return out.set(CX - 0.035, this.y0 + cHeight(INNER_MAX) * 0.74, SZ + 0.04);
      case 'gripIn':
        return out.set(CX - 0.012, this.y0 + cHeight(INNER_MAX) * 0.74, SZ + 0.04);
      case 'yank':
        return out.set(-0.17, 0.57, 0.07);
      case 'sink':
        return out.set(-0.12, 0.36, 0.06);
      default:
        out.set(0, 0.4, 0);
    }
    // the two hands either side of the point
    return out.addScaledVector(V3_.set(Math.cos(yaw), 0, -Math.sin(yaw)), side * 0.07);
  }

  private toHips(t: Tgt, side: number, out: THREE.Vector3) {
    if (typeof t !== 'string') return out.set(t[0], t[1], t[2]);
    this.anchor(t, side, out);
    this.world.localToWorld(out);
    return this.rig.hips.worldToLocal(out);
  }

  /** one hand, in workshop units (0: left, 1: right) */
  private hand(i: number, out: THREE.Vector3) {
    this.rig.el[i].localToWorld(out.set(0, -this.rig.fore, 0));
    return this.world.worldToLocal(out);
  }

  private handsMid(out: THREE.Vector3) {
    this.hand(0, out);
    this.hand(1, V4);
    return out.add(V4).multiplyScalar(0.5);
  }

  /** the inventor's pose at s, plus the little things: breathing, blinking, hair, idling */
  private perform(s: number, dt: number) {
    const r = this.rig;
    let i = 0;
    while (i < POSES.length - 1 && POSES[i + 1][0] <= s) i++;
    const [ta, A] = POSES[i];
    const [tb, B] = POSES[Math.min(i + 1, POSES.length - 1)];
    const k = tb > ta ? smooth(clamp01((s - ta) / (tb - ta))) : 1;
    const n = (f: keyof Pose) => lerp(A[f] as number, B[f] as number, k);
    const p = {
      x: n('x'),
      hop: n('hop'),
      yaw: n('yaw'),
      lean: n('lean'),
      crouch: n('crouch'),
      hy: n('hy'),
      hp: n('hp'),
      hr: n('hr'),
      out: n('out'),
      ey: n('ey'),
      ep: n('ep'),
      bl: n('bl'),
      br: n('br'),
      sq: n('sq'),
    };
    let mouth: Mouth = k < 0.5 ? A.mouth : B.mouth;

    // little performances on top of the keys
    if (s > T.wrap + 0.35 && s < 4.45) p.hp += Math.sin((s - T.wrap) * 7) * 0.06; // nodding, pleased
    let hop = p.hop;
    const jump = (a: number, d: number, h: number) => {
      const v = (s - a) / d;
      return v > 0 && v < 1 ? Math.sin(v * Math.PI) * h : 0;
    };
    hop += jump(T.toss + 0.02, 0.4, 0.11) + jump(T.catch + 0.2, 0.36, 0.12);
    this.idleLift = 0;
    if (s >= T.end) {
      // afterwards: now and then eyeing the program, lifting the block toward it, and deciding against it
      if (!this.reduced) this.idleT -= dt;
      if (this.idleT < 0 && this.idleT > -2.4) {
        const u = -this.idleT;
        const look = smooth(clamp01(u / 0.3)) * (1 - smooth(clamp01((u - 1.6) / 0.35)));
        p.yaw += 0.45 * look;
        p.hy += 0.3 * look;
        p.ey += 0.45 * look;
        p.bl += 0.4 * look;
        this.idleLift = smooth(clamp01((u - 0.4) / 0.35)) * (1 - smooth(clamp01((u - 1.25) / 0.35)));
        if (u > 1.35 && u < 2.1) p.hy += Math.sin((u - 1.35) * 24) * 0.24 * (1 - (u - 1.35) / 0.75);
        mouth = u > 1.3 ? 'smile' : 'o';
      }
      if (this.idleT < -2.4) this.idleT = 6 + Math.random() * 4;
      if (this.hopT >= 0) {
        this.hopT += dt;
        hop += this.hopT < 0.4 ? Math.sin((this.hopT / 0.4) * Math.PI) * 0.1 : 0;
        if (this.hopT > 0.5) this.hopT = -1;
      }
    }

    // body
    r.root.position.set(p.x, hop, 0);
    r.root.rotation.y = p.yaw;
    const breathe = this.reduced ? 0 : Math.sin(this.clock * 2.1) * 0.004;
    r.hips.position.y = r.hip - p.crouch + breathe;
    r.hips.rotation.x = p.lean;
    const squash = Math.max(0.45, (r.hip - p.crouch) / r.hip);
    for (const lg of r.legs) lg.scale.y = squash;
    r.neck.rotation.set(p.hp, p.hy, p.hr);
    r.root.updateMatrixWorld(true);

    // arms: reach for the targets, blending between keys in the hips' frame
    for (let j = 0; j < 2; j++) {
      const side = j === 0 ? -1 : 1;
      const a = this.toHips(j === 0 ? A.L : A.R, side, V1);
      const b = this.toHips(j === 0 ? B.L : B.R, side, V2);
      a.lerp(b, k);
      if (this.idleLift > 0) a.add(V3_.set(0, 0.1 * this.idleLift, 0.07 * this.idleLift));
      if (s > 4.8 && s < 5.6 && j === 1) a.y += Math.sin(s * 30) * 0.012; // scratching
      this.reach(j, a, p.out);
    }

    // face
    const blink = this.blink(dt);
    r.eyes.forEach((e, j) => {
      e.rotation.set(-p.ep * 0.45, p.ey * 0.45, 0);
      e.scale.y = Math.max(0.08, (1 - 0.55 * p.sq) * blink);
      const raise = j === 0 ? p.bl : p.br;
      r.brows[j].position.y = r.browY[j] + raise * 0.012;
      r.brows[j].rotation.z = (j === 0 ? -1 : 1) * raise * 0.25;
    });
    r.mouths.o.scale.setScalar(0.8 + 0.35 * Math.max(p.bl, p.br, 0));

    // hair: a spring that lags the jumps
    const v = dt > 0 ? (hop - this.lastHop) / dt : 0;
    this.lastHop = hop;
    this.hairV += (-v * 0.8 - this.hairA * 60) * dt;
    this.hairV *= Math.exp(-dt * 5);
    this.hairA = Math.max(-0.3, Math.min(0.3, this.hairA + this.hairV * dt));
    r.hairG.rotation.x = this.hairA;

    // under the heap only the one hand shows
    const all = s < T.buried || s >= T.peek;
    const handOut = s >= T.hand - 0.1 && s < T.peek;
    for (const mesh of r.meshes) mesh.visible = all || (handOut && mesh === r.foreR);
    for (const [kname, mesh] of Object.entries(r.mouths) as [Mouth, THREE.Mesh][]) mesh.visible = all && kname === mouth;
    r.root.updateMatrixWorld(true);
  }

  private blink(dt: number) {
    if (this.reduced) return 1;
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      if (this.blinkT < -0.13) this.blinkT = 2.4 + Math.random() * 2.6;
      return 0.1;
    }
    return 1;
  }

  /** two-bone arm: the upper arm and forearm point so the hand lands on the target (hips frame) */
  private reach(i: number, target: THREE.Vector3, out: number) {
    const r = this.rig;
    const S = r.S[i];
    const side = i === 0 ? -1 : 1;
    const L1 = r.upper;
    const L2 = r.fore;
    const d = V3_.subVectors(target, S);
    let D = d.length();
    const dir = D > 1e-5 ? d.divideScalar(D) : d.set(0, -1, 0);
    D = Math.min(L1 + L2 - 0.002, Math.max(Math.abs(L1 - L2) + 0.01, D));
    const a = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
    // elbows back and down, or out to the side (hands on hips)
    const pole = V4.set(side * (0.3 + 0.9 * out), -0.5 + 0.4 * out, -1 + 0.6 * out).normalize();
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-6) pole.set(side, 0, 0);
    pole.normalize();
    const u = new THREE.Vector3().copy(dir).multiplyScalar(Math.cos(a)).addScaledVector(pole, Math.sin(a));
    const elbow = new THREE.Vector3().copy(S).addScaledVector(u, L1);
    const f = new THREE.Vector3().copy(S).addScaledVector(dir, D).sub(elbow).normalize();
    r.sh[i].quaternion.setFromUnitVectors(DOWN, u);
    f.applyQuaternion(Q1.copy(r.sh[i].quaternion).invert());
    r.el[i].quaternion.setFromUnitVectors(DOWN, f);
  }

  // -------------------------------------------------------------------------
  // the program: stacking, the loop, the copies

  /** the while block's centre (its own units) */
  private cCentre(out: THREE.Vector3) {
    return out.set(WT / 2 - SW / 2, cHeight(this.c.n) / 2, 0);
  }

  /** set the while block so its centre is at p, turned by yaw and flipped forward by flip */
  private placeC(p: THREE.Vector3, yaw: number, flip: number) {
    const g = this.c.group;
    Q1.setFromAxisAngle(UP, yaw);
    Q2.setFromAxisAngle(XA, flip);
    g.quaternion.copy(Q1).multiply(Q2);
    g.position.copy(p).sub(this.cCentre(V3_).multiplyScalar(g.scale.x).applyQuaternion(g.quaternion));
  }

  /** where the while block is held: in front of the hands, facing the way the inventor faces */
  private heldAt(out: THREE.Vector3) {
    const yaw = this.rig.root.rotation.y;
    this.handsMid(out);
    return out.add(V3_.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(BD / 2 + 0.012));
  }

  private program(s: number, dt: number) {
    const yaw = this.rig.root.rotation.y;
    // a block in the hands, across the chest
    if (this.carryBlock) {
      const b = this.carryBlock;
      this.handsMid(b.node.position);
      b.node.position.y -= 0.01;
      b.node.rotation.set(0, yaw, 0);
      b.node.scale.setScalar(Math.min(1, b.node.scale.x + dt * 4));
    }
    // and set down in its slot, with a little squash
    if (this.placing) {
      const pl = this.placing;
      pl.t += dt;
      const k = clamp01(pl.t / 0.18);
      const e = easeOut(k);
      V1.set(SX, this.slotY(pl.slot, 0), SZ);
      pl.b.node.position.lerpVectors(pl.from, V1, e);
      pl.b.node.rotation.set(0, lerp(pl.yaw, 0, e), 0);
      pl.b.node.scale.set(1, 1 - Math.sin(k * Math.PI) * 0.12, 1);
      if (k >= 1) {
        pl.b.node.scale.setScalar(1);
        this.placing = null;
      }
    }

    // the while block
    const c = this.c;
    const g = c.group;
    this.topLift *= Math.exp(-dt * 9);
    let n = 2;
    for (const b of this.stack.slice(2)) if (s >= b.born && (b.gone < 0 || s < b.gone)) n++;
    switch (this.cState) {
      case 'crate':
        g.visible = false;
        break;
      case 'carry': {
        // out of the crate and into the hands
        this.cT += dt;
        this.shapeC(C_EMPTY);
        g.scale.setScalar(lerp(0.55, 1, easeOut(clamp01(this.cT / 0.25))));
        this.placeC(this.heldAt(V1), yaw, 0);
        break;
      }
      case 'wrap': {
        // pushed onto the stack from the left: the bottom bar slides under, lifting the two blocks
        this.cT += dt;
        const k = smooth(clamp01(this.cT / 0.12));
        g.scale.setScalar(1);
        this.shapeC(lerp(C_EMPTY, 2, k));
        g.position.lerpVectors(this.cFrom, V1.set(CX, this.y0, SZ), k);
        g.quaternion.slerpQuaternions(this.cFromQ, Q1.identity(), k);
        if (k >= 1) this.cState = 'wrapped';
        break;
      }
      case 'wrapped':
        g.position.set(CX, this.y0, SZ);
        g.quaternion.identity();
        this.shapeC(n);
        c.top.position.y += this.topLift;
        break;
      case 'pulled': {
        // the hand from the heap has it: out of the stack, collapsing, and tipped over into the heap
        const out = clamp01((s - T.yank - 0.06) / 0.22);
        this.shapeC(lerp(INNER_MAX, C_EMPTY, smooth(out)));
        const tip = 0.55 * smooth(clamp01((s - T.yank - 0.12) / 0.35));
        this.hand(1, V1);
        Q1.setFromAxisAngle(ZA, tip);
        g.quaternion.copy(Q1);
        g.position.copy(V1).sub(V2.copy(this.grip).applyQuaternion(Q1));
        break;
      }
      case 'held': {
        this.shapeC(C_EMPTY);
        g.scale.setScalar(1);
        if (s >= T.toss && s < T.catch) {
          // tossed up, a flip, and caught
          const u = (s - T.toss) / (T.catch - T.toss);
          this.heldAt(V1);
          V1.y += 4 * 0.42 * u * (1 - u);
          this.placeC(V1, yaw, -Math.PI * 2 * smooth(u));
        } else this.placeC(this.heldAt(V1), yaw, 0);
        break;
      }
    }
    if (this.cState !== 'crate') g.visible = true;

    // the stack: lifted onto the bottom bar while wrapped; settles when the block is pulled out
    const lift = this.cState === 'wrap' ? smooth(clamp01(this.cT / 0.12)) : this.cState === 'wrapped' ? 1 : 0;
    const pulled = this.cState === 'pulled' || this.cState === 'held';
    this.settle = pulled ? Math.min(1, this.settle + dt * 7) : 0;
    const raise = BB * (pulled ? 1 - this.settle : lift);
    this.stack.forEach((b, i) => {
      if (b === this.carryBlock || this.placing?.b === b) return;
      if (i < 2) {
        if (s < (i === 0 ? T.placeA : T.placeB)) return;
      } else if (b.born < 0 || s < b.born) {
        b.node.visible = false;
        return;
      }
      const born = i < 2 ? 1 : clamp01((s - b.born) / 0.18);
      const gone = b.gone >= 0 ? clamp01((s - b.gone) / 0.2) : 0;
      b.node.visible = gone < 1;
      b.node.position.set(SX, this.slotY(i, raise), SZ);
      b.node.rotation.set(0, 0, 0);
      b.node.scale.setScalar(Math.max(0.001, backOut(born, 2.4) * (1 - backIn(gone))));
    });

    // copies spill out of the top of the full loop and fly onto the heap
    if (this.looping && s >= T.spill) {
      while (s >= this.nextSpill && this.spillN < SPILLS) {
        this.launch(this.spills[this.spillN], this.spillN, this.nextSpill);
        this.spillN++;
        this.nextSpill += Math.max(0.045, 0.28 * Math.pow(0.82, this.spillN));
        this.count(3 + this.spillN * 2);
      }
    }
    this.rate = this.looping ? (s < T.spill ? 0.3 : Math.min(1, 0.3 + (s - T.spill) * 0.35)) : 0;
    for (const sp of this.spills) this.fly(sp, s, dt);
  }

  private launch(sp: Spill, i: number, t: number) {
    sp.on = true;
    sp.landed = false;
    sp.t = t;
    sp.pop = -1;
    sp.nudgeT = -1;
    sp.from.set(SX - 0.04, this.y0 + cHeight(INNER_MAX) - BH * 0.5, SZ + 0.02);
    this.landing(i, sp.to);
    const dist = Math.hypot(sp.to.x - sp.from.x, sp.to.z - sp.from.z);
    sp.dur = 0.45 + dist * 0.5;
    sp.arc = 0.12 + dist * 0.3;
    sp.yaw1 = (hash(i, 4) - 0.5) * Math.PI * 1.6;
    sp.tumble.set((hash(i, 5) - 0.5) * 8, (hash(i, 6) - 0.5) * 3, (hash(i, 9) - 0.5) * 8);
    sp.node.visible = true;
    sp.node.scale.setScalar(1);
  }

  private fly(sp: Spill, s: number, dt: number) {
    if (!sp.on) return;
    const n = sp.node;
    const u = clamp01((s - sp.t) / sp.dur);
    if (!sp.landed) {
      n.position.lerpVectors(sp.from, sp.to, u);
      n.position.y += Math.sin(u * Math.PI) * sp.arc;
      const w = u * (1 - u) * 4;
      n.rotation.set(sp.tumble.x * w * 0.3, sp.yaw1 * u + sp.tumble.y * w * 0.3, sp.tumble.z * w * 0.3);
      if (u >= 1) sp.landed = true;
    } else {
      n.position.copy(sp.to);
      n.rotation.set(0, sp.yaw1, 0);
      if (sp.nudgeT >= 0) {
        sp.nudgeT += dt;
        const k = smooth(clamp01(sp.nudgeT / 0.3));
        n.position.addScaledVector(sp.nudge, k);
        n.rotation.z = k * 0.5 * Math.sign(sp.nudge.x || 1);
        if (sp.nudgeT >= 0.3) {
          sp.to.add(sp.nudge);
          sp.nudge.set(0, 0, 0);
          sp.nudgeT = -1;
        }
      }
    }
    // cleared away: a pop
    if (sp.pop >= 0 && s >= sp.pop) {
      const k = clamp01((s - sp.pop) / 0.2);
      n.scale.setScalar(Math.max(0.001, (1 + 0.15 * Math.sin(Math.min(1, k * 2.5) * Math.PI)) * (1 - backIn(k))));
      if (k >= 1) {
        sp.on = false;
        n.visible = false;
      }
    }
  }

  private count(by: number) {
    this.printed += by;
    this.ledK = 1;
    this.topLift = 0.012;
  }

  // -------------------------------------------------------------------------

  private surroundings(dt: number) {
    // the loop arrow over the program spins while it runs
    const want = this.looping ? 1 : 0;
    this.loopK += (want - this.loopK) * (1 - Math.exp(-dt * (this.looping ? 8 : 3)));
    this.loopSpin += dt * (2 + 14 * this.rate) * this.loopK;
    const l = this.loop;
    l.visible = this.loopK > 0.02 && this.appear > 0.6;
    l.position.set(SX + 0.02, this.y0 + cHeight(this.cState === 'wrapped' ? this.c.n : INNER_MAX) + 0.13 + this.topLift, SZ);
    l.rotation.set(0, 0, -this.loopSpin);
    l.scale.setScalar(Math.max(0.001, backOut(clamp01(this.loopK), 2)));

    // the LED on the breadboard blinks with each copy
    this.ledK = Math.max(0, this.ledK - dt * 4);
    this.led.visible = this.looping && this.ledK > 0.25;

    // the screen prints x; the variable box shows it
    if (this.looping && this.printed !== this.printedShown) {
      this.printedShown = this.printed;
      const lines = this.screen.lines;
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
      lines.push(String(this.printed));
      if (lines.length > 12) lines.splice(0, lines.length - 12);
      this.screen.dirty = true;
    }
    this.screen.t += dt;
    const cursor = !this.looping && (this.reduced || Math.floor(this.clock * 2) % 2 === 0);
    if (cursor !== this.screen.cursor) {
      this.screen.cursor = cursor;
      this.screen.dirty = true;
    }
    if (this.screen.dirty && (this.screen.t > 0.05 || dt === 0)) {
      this.screen.t = 0;
      this.screen.dirty = false;
      this.paintScreen();
    }
    const shownX = Math.min(9999, this.printed);
    if (shownX !== this.xbox.shown) {
      this.xbox.shown = shownX;
      paintLabel(this.xbox.spec(shownX), null, this.xbox.label);
    }
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    for (const d of this.parts) {
      d.material.uniforms.uAppear.value = appear;
      d.material.uniforms.uScatter.value = scatter;
      if (d.paper) d.paper.visible = appear > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = appear > 0.95;
    }
    this.tech.setPresence(appear);
    this.solids.visible = appear > 0.75;
    const on = clamp01((appear - 0.6) / 0.4);
    for (const m of Object.values(this.labelMat)) m.uniforms.uOpacity.value = on;
    this.screen.mat.uniforms.uOpacity.value = on;
    this.xbox.mat.uniforms.uOpacity.value = on;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const at = (x: number) => WX + x * WS;
    const r = this.rig.root.position;
    sh[0].set(at(r.x), r.z * WS, 0.2 * WS, 0.5 * strength);
    sh[1].set(at(SX), SZ * WS, 0.2 * WS, 0.4 * strength);
    sh[2].set(at(0.86 + DESK_SHIFT), -0.36 * WS, 0.3 * WS, 0.4 * strength);
    const pile = this.spills.some((x) => x.on) ? 1 : 0;
    sh[3].set(at(0), 0, 0.36 * WS, 0.35 * strength * pile);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.screen.texture.dispose();
    this.xbox.label.texture.dispose();
    for (const m of Object.values(this.labelMat)) m.uniforms.uMap.value.dispose();
    for (const t of this.loopTex) t.dispose();
    this.tech.dispose();
  }
}
