import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS } from '../type';
import { DotTrail } from '../annotate';
import { backOut, clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { createLabelMaterial, fontFamilies, type LabelMaterial } from '../label';
import { canvasOf, circlePath, penOf, textureOf, type Fam, type Pen } from './canvas';
import type { CameraPose } from './legacy';
import type { EnterMode, SceneContext, StageScene } from './legacy';

/**
 * Chromaticity: a miniature arcade boss battle.
 *
 * A small runner (an original character) on a movement deck, a webcam on a
 * tripod watching them, and a tiled lane running back to a pixel gate where
 * a blocky arcade opponent floats. The runner starts running and the lane
 * lights up with the energy; the webcam follows them, its marks on their
 * joints. The opponent pushes obstacles down the lane, which the runner
 * jumps; targets float up, and the runner points the handheld controller and
 * fires coloured bursts that break them into small geometric pieces. One
 * shot misses (the lantern sways aside) and the runner shakes it off and
 * tries again. Then the opponent comes forward and every hit lights one of
 * the four empty sockets on its crown, cyan, magenta, yellow, green, until it
 * bursts into pieces of all four. The runner slows down, a bronze trophy
 * rises on its pedestal (third place) and the runner cheers.
 *
 * The world is monochrome stipple; only the shots, the pieces and the
 * sockets carry colour. Everything is a function of the loop's time.
 */

const TECH: Placement[] = [
  { id: 'nextjs', kind: 'coin', at: [-1.24, 0.98, -0.28], compact: [-0.92, 1.26, -0.4], scale: 0.62, tilt: 0.05 },
  { id: 'typescript', kind: 'coin', at: [-0.4, 1.46, -0.86], compact: [-0.38, 1.62, -0.8], scale: 0.6, tilt: -0.05 },
  { id: 'tensorflow', kind: 'gem', at: [0.42, 1.42, -1.0], compact: [0.3, 1.66, -0.9], scale: 0.6, tilt: 0.04 },
  { id: 'threejs', kind: 'gem', at: [1.4, 1.2, -0.12], compact: [0.94, 1.36, -0.4], scale: 0.6, tilt: -0.04 },
];

const POSE_WIDE: CameraPose = { target: [0.12, 0.42, -0.14], az: 0, el: 16, fov: 26, fit: [2.95, 2.4], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.1, 0.44, -0.16], az: 0, el: 19, fov: 32, fit: [3.0, 2.75], frac: [0.98, 0.42], shift: [0, 0.4] };

// ---------------------------------------------------------------------------
// the course: along it (s) from the deck's middle, across it (n) toward the viewer
// ---------------------------------------------------------------------------

const AX = 0.3525;
const U = new THREE.Vector3(Math.cos(AX), 0, -Math.sin(AX));
const N = new THREE.Vector3(Math.sin(AX), 0, Math.cos(AX));
const DECK = new THREE.Vector3(-0.66, 0, 0.16);
const course = (s: number, n: number, h: number, out: THREE.Vector3) => out.copy(DECK).addScaledVector(U, s).addScaledVector(N, n).setY(h);

/** where the runner runs on the deck, and which way they face (a little toward the viewer) */
const RUN_S = -0.02;
const RUN_YAW = Math.PI / 2 + AX - 0.42;
/** obstacles come out of the gate and down the lane at this speed */
const GATE_S = 1.58;
const OB_V = 1.0;
const DECK_HALF = 0.31;

type Hue = 'c' | 'm' | 'y' | 'g';
const HUE: Record<Hue, string> = { c: PALETTE.cyan, m: PALETTE.magenta, y: PALETTE.yellow, g: PALETTE.emeraldBright };
const HUES: Hue[] = ['c', 'm', 'y', 'g'];

/** the loop (seconds) */
const T = {
  wake: 0.5,
  go: 1.0,
  boss: 1.8,
  battle: 12.4,
  burst: 20.2,
  stop: 20.7,
  stopped: 21.3,
  trophy: 21.0,
  trophied: 21.7,
  turn: 21.2,
  cheer: 21.8,
  cheered: 23.4,
  away: 23.9,
  reform: 24.2,
  reformed: 25.2,
  len: 26.0,
  still: 18.85,
};

const OBS: { name: 'rock_a' | 'rock_b' | 'hurdle'; t0: number }[] = [
  { name: 'rock_a', t0: 2.3 },
  { name: 'hurdle', t0: 7.0 },
  { name: 'rock_b', t0: 12.6 },
  { name: 'rock_a', t0: 16.2 },
];
const crossing = (t0: number) => t0 + (GATE_S - RUN_S) / OB_V;
const JUMPS = OBS.map((o) => [crossing(o.t0) - 0.27, crossing(o.t0) + 0.29] as const);

type Aim = 'crystal' | 'lantern' | 'boss';
interface Shot {
  t: number;
  hue: Hue;
  at: Aim;
  miss?: boolean;
  socket?: number;
}
const SHOTS: Shot[] = [
  { t: 5.7, hue: 'c', at: 'crystal' },
  { t: 10.0, hue: 'm', at: 'lantern', miss: true },
  { t: 11.7, hue: 'm', at: 'lantern' },
  { t: 15.0, hue: 'y', at: 'boss', socket: 2 },
  { t: 16.0, hue: 'g', at: 'boss', socket: 3 },
  { t: 18.6, hue: 'c', at: 'boss', socket: 0 },
  { t: 19.5, hue: 'm', at: 'boss', socket: 1 },
];
const FLIGHT = 0.4;
/** the runner reacts to the miss: hands to the head, a shake of it */
const OOPS = [10.6, 11.45] as const;
const AIM_PRE = 0.55;
const AIM_POST = 0.35;

const TARGETS: Record<'crystal' | 'lantern', { s: number; n: number; h: number; in: number; hit: number }> = {
  crystal: { s: 0.86, n: -0.05, h: 0.7, in: 4.6, hit: 5.7 + FLIGHT },
  lantern: { s: 1.22, n: 0.03, h: 0.92, in: 8.9, hit: 11.7 + FLIGHT },
};

/** the loop's running, sampled once: how far into its stride the runner is, and the energy they have made */
const STEP = 1 / 120;
const CADENCE = 2.3;
const RUN_RATE = 0.075;
const SHOT_COST = 0.1;
function runK(t: number) {
  return smooth(win(t, T.go, T.go + 0.5)) * (1 - smooth(win(t, T.stop, T.stopped)));
}
const TRACK = (() => {
  const n = Math.ceil(T.len / STEP) + 2;
  const run = new Float32Array(n);
  const energy = new Float32Array(n);
  let r = 0;
  let e = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i * STEP;
    run[i] = r;
    energy[i] = e;
    const kr = runK(t);
    r += kr * STEP;
    e = Math.min(1, e + RUN_RATE * kr * STEP);
    while (k < SHOTS.length && SHOTS[k].t <= t + STEP) {
      e = Math.max(0, e - SHOT_COST);
      k++;
    }
  }
  return { run, energy, total: r };
})();
const sample = (a: Float32Array, t: number) => {
  const f = clamp01(t / T.len) * (T.len / STEP);
  const i = Math.min(a.length - 2, Math.floor(f));
  return a[i] + (a[i + 1] - a[i]) * (f - i);
};

// ---------------------------------------------------------------------------

const V1 = new THREE.Vector3();
/** the helpers' own temporaries (they call one another, so none shares the V's) */
const BQ = new THREE.Quaternion();
const SP = new THREE.Vector3();
const SQ = new THREE.Quaternion();
const MS = new THREE.Vector3();
const MD = new THREE.Vector3();
const FE = new THREE.Vector3();
const FS = new THREE.Vector3();
const FF = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const V4 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const M1 = new THREE.Matrix4();
const E1 = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const XA = new THREE.Vector3(1, 0, 0);
const ZA = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, -1, 0);
const AQ = new THREE.Quaternion();
const BU = new THREE.Vector3();
const BD = new THREE.Vector3();
const BD2 = new THREE.Vector3();
const RU = new THREE.Vector3();
const RE = new THREE.Vector3();
const RF = new THREE.Vector3();

const within = (t: number, a: number, b: number) => t >= a && t < b;
/** a sine that makes a whole number of cycles in the loop (so it meets itself at the seam) */
const cyc = (t: number, n: number, phase = 0) => Math.sin((t / T.len) * n * Math.PI * 2 + phase);
const hash = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** a little bump: 0 outside [a, b], 1 in the middle */
const bump = (t: number, a: number, b: number) => (within(t, a, b) ? Math.sin(((t - a) / (b - a)) * Math.PI) : 0);

type Mouth = 'smile' | 'o' | 'grin';

interface Rig {
  root: THREE.Group;
  hips: THREE.Group;
  neck: THREE.Group;
  tail: THREE.Group;
  sh: THREE.Group[];
  el: THREE.Group[];
  hj: THREE.Group[];
  kn: THREE.Group[];
  S: THREE.Vector3[];
  hipY: number;
  upper: number;
  fore: number;
  shin: number;
  eyes: THREE.Mesh[];
  brows: THREE.Mesh[];
  browY: number[];
  mouths: Record<Mouth, THREE.Mesh>;
  meshes: THREE.Mesh[];
  controller: THREE.Mesh;
  muzzle: THREE.Vector3;
}

interface Burst {
  t: number;
  p: THREE.Vector3;
  hues: Hue[];
  n: number;
  speed: number;
  size: number;
  life: number;
  seed: number;
}

interface Labelled {
  pen: Pen;
  texture: THREE.CanvasTexture;
  mat: LabelMaterial;
  key: string;
}

export async function createChromaticity(ctx: SceneContext): Promise<StageScene> {
  const s = new ChromaticityScene(ctx);
  await s.build();
  return s;
}

class ChromaticityScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private world = new THREE.Group();
  private solids = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private dotted = new Map<THREE.Object3D, Dotted>();
  /** each dotted part's own presence (it comes and goes inside the loop) */
  private own = new Map<Dotted, number>();
  private fam: Fam = { sans: 'sans-serif', mono: 'monospace' };
  private rig!: Rig;
  private tech!: TechObjects;
  private textures: THREE.Texture[] = [];
  private mats: THREE.Material[] = [];

  private boss!: { group: THREE.Group; rest: THREE.Vector3; restQ: THREE.Quaternion; eyes: THREE.Mesh[]; eyeRest: THREE.Vector3[]; fists: THREE.Mesh[]; fistRest: THREE.Vector3[]; gems: THREE.Mesh[]; sockets: THREE.Vector3[] };
  private gate!: THREE.Mesh;
  private shots: { mesh: THREE.Mesh; trail: DotTrail; flash: DotTrail }[] = [];
  private pieces!: THREE.InstancedMesh;
  private bursts: Burst[] = [];
  private extra: Burst[] = [];
  private tiles!: { mesh: THREE.InstancedMesh; at: THREE.Vector3[] };
  private slats: THREE.Mesh[] = [];
  private belt = { half: 0.27, top: 0.067 };
  private track!: { box: DotTrail; cone: DotTrail; joints: THREE.Points; bones: THREE.LineSegments; led: THREE.Mesh };
  private webcam!: { mesh: THREE.Mesh; lens: THREE.Vector3; q: THREE.Quaternion };
  private hud!: { group: THREE.Group; base: Labelled; accent: Labelled; gems: THREE.Mesh[] };
  private trophy!: { mesh: THREE.Mesh; pedestal: THREE.Mesh; label: Labelled; ring: DotTrail };
  private gemFly: { mesh: THREE.Mesh; from: THREE.Vector3; t: number; hue: Hue }[] = [];
  private launch = SHOTS.map(() => new THREE.Vector3());
  private launchOk = SHOTS.map(() => false);

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private camLocal = new THREE.Vector3();
  private poke = { runner: -9, webcam: -9, boss: -9, crystal: -9, lantern: -9, trophy: -9, controller: -9, deck: -9 };

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing;
    const gltf = await loadGLB('/models/stage/chromaticity.glb');
    this.fam = fontFamilies();
    try {
      await Promise.all([document.fonts.load(`800 110px ${this.fam.sans}`), document.fonts.load(`700 60px ${this.fam.mono}`)]);
    } catch {
      // fallback fonts still draw
    }
    const meshes = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = meshes.get(n);
      if (!x) throw new Error(`chromaticity.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:chromaticity';
    this.group.add(this.world);
    this.world.add(this.solids);

    const RUNNER = ['body', 'head', 'hair', 'tail', 'eye_L', 'eye_R', 'brow_L', 'brow_R', 'mouth_smile', 'mouth_o', 'mouth_grin', 'arm_L', 'arm_R', 'fore_L', 'fore_R', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'controller'];
    const PROPS = ['deck', 'lane', 'gate', 'boss', 'boss_eye_L', 'boss_eye_R', 'fist_L', 'fist_R', 'tripod', 'webcam', 'rock_a', 'rock_b', 'hurdle', 'crystal', 'lantern', 'pedestal'];
    for (const n of [...RUNNER, ...PROPS, 'trophy']) get(n);
    for (const n of PROPS) this.world.add(this.node[n]);
    this.world.add(this.node.trophy);
    for (const m of Object.values(this.node)) m.updateMatrix();

    // the runner's parts, dotted where they stand, then put together
    const fine = (mesh: THREE.Mesh, f: number, hull = 0.85, albedo = 0.95) => dotMesh(mesh, { spacing: S * f, albedo, rim: 0.3, hull });
    const jobs: [THREE.Mesh, Promise<Dotted>][] = [];
    for (const n of RUNNER) {
      const small = n.startsWith('eye') || n.startsWith('brow') || n.startsWith('mouth');
      jobs.push([this.node[n], fine(this.node[n], small ? 0.4 : n === 'head' || n === 'controller' ? 0.55 : 0.6, small ? 0.4 : 0.85, small ? 1 : 0.95)]);
    }
    const F: Record<string, number> = { deck: 0.8, lane: 0.85, gate: 0.75, boss: 0.7, boss_eye_L: 0.55, boss_eye_R: 0.55, fist_L: 0.7, fist_R: 0.7, tripod: 0.6, webcam: 0.55, rock_a: 0.6, rock_b: 0.6, hurdle: 0.6, crystal: 0.5, lantern: 0.5, pedestal: 0.7 };
    for (const n of PROPS) jobs.push([this.node[n], fine(this.node[n], F[n] ?? 0.8, 0.8)]);
    const [done, tech] = await Promise.all([Promise.all(jobs.map((j) => j[1])), TechObjects.create('coin', TECH, this.ctx.camera)]);
    done.forEach((d, i) => {
      this.parts.push(d);
      this.points += d.count;
      this.dotted.set(jobs[i][0], d);
    });
    this.tech = tech;
    this.group.add(tech.group);

    this.rig = this.buildRig();
    this.world.add(this.rig.root);
    this.buildCourse();
    this.buildBoss();
    this.buildShots();
    this.buildPieces();
    this.buildTracking();
    this.buildHud();
    this.buildTrophy();
    this.bursts = this.plan();

    const n = this.node;
    this.pickables = [
      ...this.rig.meshes,
      n.controller,
      n.webcam,
      n.tripod,
      n.boss,
      n.boss_eye_L,
      n.boss_eye_R,
      n.fist_L,
      n.fist_R,
      n.crystal,
      n.lantern,
      this.trophy.mesh,
      n.pedestal,
      n.deck,
      ...tech.pickables,
    ];
    this.enter('still');
  }

  // --- the runner --------------------------------------------------------------

  private buildRig(): Rig {
    const n = this.node;
    const root = new THREE.Group();
    root.name = 'runner';
    const body = n.body;
    const bu = body.userData as Record<string, number | number[]>;
    const restHip = body.position.clone();
    const hips = new THREE.Group();
    hips.position.copy(restHip);
    root.add(hips);
    const attach = (mesh: THREE.Object3D, parent: THREE.Object3D, rest: THREE.Vector3) => {
      mesh.position.sub(rest);
      parent.add(mesh);
    };
    attach(body, hips, restHip);
    const restNeck = n.head.position.clone();
    const neck = new THREE.Group();
    neck.position.copy(restNeck).sub(restHip);
    neck.rotation.order = 'YXZ';
    hips.add(neck);
    const meshes: THREE.Mesh[] = [body];
    for (const k of ['head', 'hair', 'eye_L', 'eye_R', 'brow_L', 'brow_R', 'mouth_smile', 'mouth_o', 'mouth_grin']) {
      attach(n[k], neck, restNeck);
      meshes.push(n[k]);
    }
    const restTail = n.tail.position.clone();
    const tail = new THREE.Group();
    tail.position.copy(restTail).sub(restNeck);
    neck.add(tail);
    attach(n.tail, tail, restTail);
    meshes.push(n.tail);
    const sh: THREE.Group[] = [];
    const el: THREE.Group[] = [];
    const hj: THREE.Group[] = [];
    const kn: THREE.Group[] = [];
    const S: THREE.Vector3[] = [];
    for (const s of ['L', 'R']) {
      const arm = n[`arm_${s}`];
      const restSh = arm.position.clone();
      const g = new THREE.Group();
      g.position.copy(restSh).sub(restHip);
      hips.add(g);
      attach(arm, g, restSh);
      const fore = n[`fore_${s}`];
      const restEl = fore.position.clone();
      const e = new THREE.Group();
      e.position.copy(restEl).sub(restSh);
      g.add(e);
      attach(fore, e, restEl);
      const thigh = n[`thigh_${s}`];
      const restHj = thigh.position.clone();
      const h = new THREE.Group();
      h.position.copy(restHj).sub(restHip);
      hips.add(h);
      attach(thigh, h, restHj);
      const shin = n[`shin_${s}`];
      const restKn = shin.position.clone();
      const k = new THREE.Group();
      k.position.copy(restKn).sub(restHj);
      h.add(k);
      attach(shin, k, restKn);
      sh.push(g);
      el.push(e);
      hj.push(h);
      kn.push(k);
      S.push(g.position.clone());
      meshes.push(arm, fore, thigh, shin);
    }
    const upper = (bu.upper as number) ?? 0.092;
    const fore = (bu.fore as number) ?? 0.086;
    // the controller sits in the right fist and points on down the forearm
    const ctl = n.controller;
    ctl.position.set(0, -fore, 0.002);
    ctl.quaternion.identity();
    el[1].add(ctl);
    const m = (ctl.userData.muzzle as number[]) ?? [0, -0.116, -0.002];
    const eyes = [n.eye_L, n.eye_R];
    const brows = [n.brow_L, n.brow_R];
    return {
      root,
      hips,
      neck,
      tail,
      sh,
      el,
      hj,
      kn,
      S,
      hipY: restHip.y,
      upper,
      fore,
      shin: (bu.shin as number) ?? 0.148,
      eyes,
      brows,
      browY: brows.map((b) => b.position.y),
      mouths: { smile: n.mouth_smile, o: n.mouth_o, grin: n.mouth_grin },
      meshes,
      controller: ctl,
      muzzle: new THREE.Vector3(m[0], m[1], m[2]),
    };
  }

  /** the arm reaches for a point in the hips' frame (two bones, the elbow down and out) */
  private reach(i: number, target: THREE.Vector3, qs: THREE.Quaternion, qe: THREE.Quaternion) {
    const r = this.rig;
    const S = r.S[i];
    const L1 = r.upper;
    const L2 = r.fore;
    const d = V3.subVectors(target, S);
    let D = d.length();
    const dir = D > 1e-5 ? d.divideScalar(D) : d.set(0, -1, 0);
    D = Math.min(L1 + L2 - 0.002, Math.max(Math.abs(L1 - L2) + 0.01, D));
    const a = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
    const pole = V4.set(i === 0 ? 0.4 : -0.4, -0.8, -0.3).normalize();
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-6) pole.set(0, -1, 0);
    pole.normalize();
    const u = RU.copy(dir).multiplyScalar(Math.cos(a)).addScaledVector(pole, Math.sin(a));
    const elbow = RE.copy(S).addScaledVector(u, L1);
    const f = RF.copy(S).addScaledVector(dir, D).sub(elbow).normalize();
    qs.setFromUnitVectors(DOWN, u);
    f.applyQuaternion(Q1.copy(qs).invert());
    qe.setFromUnitVectors(DOWN, f);
  }

  // --- the course ----------------------------------------------------------------

  private buildCourse() {
    const n = this.node;
    const b = (n.deck.userData.belt as number[]) ?? [0.067, 0.27, 0.1];
    this.belt = { top: b[0], half: b[1] };
    this.rig.root.position.copy(course(RUN_S, 0, this.belt.top, V1));
    // the belt's slats, moving under the runner's feet
    const slatMat = createSolidMaterial({ face: ['#4A504C', '#A9AEA9'], side: ['#3A3F3C', '#8D928E'], faceAxis: [0, 1, 0], spec: 0.05 });
    this.mats.push(slatMat);
    const slatGeo = new THREE.BoxGeometry(0.01, 0.002, 0.17);
    for (let i = 0; i < 8; i++) {
      const sl = new THREE.Mesh(slatGeo, slatMat);
      n.deck.add(sl);
      this.slats.push(sl);
    }
    // the lane's tiles light up with the energy the runner makes
    const L = n.lane.userData as Record<string, number>;
    const s0 = L.s0 ?? 0.37;
    const step = L.step ?? 0.1;
    const count = L.count ?? 12;
    const top = L.top ?? 0.014;
    const geo = new THREE.PlaneGeometry(step - 0.016, (L.width ?? 0.2) - 0.02);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.mats.push(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const at: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const p = course(s0 + i * step, 0, top + 0.0045, new THREE.Vector3());
      at.push(p);
      M1.compose(p, Q1.setFromAxisAngle(UP, AX), V2.set(1, 1, 1));
      mesh.setMatrixAt(i, M1);
      mesh.setColorAt(i, new THREE.Color(0, 0, 0));
    }
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    this.solids.add(mesh);
    this.tiles = { mesh, at };
    this.gate = n.gate;
    // obstacles and targets start put away
    for (const k of ['rock_a', 'rock_b', 'hurdle', 'crystal', 'lantern']) n[k].visible = false;
  }

  private buildBoss() {
    const n = this.node;
    const group = new THREE.Group();
    group.position.copy(n.boss.position);
    group.quaternion.copy(n.boss.quaternion);
    this.world.add(group);
    this.world.updateMatrixWorld(true);
    const parts = [n.boss, n.boss_eye_L, n.boss_eye_R, n.fist_L, n.fist_R];
    for (const p of parts) group.attach(p);
    const sockets = ((n.boss.userData.sockets as number[][]) ?? [
      [-0.12, 0.178, 0.145],
      [-0.04, 0.178, 0.145],
      [0.04, 0.178, 0.145],
      [0.12, 0.178, 0.145],
    ]).map((s) => new THREE.Vector3(s[0], s[1], s[2]).applyMatrix4(n.boss.matrix));
    const gemGeo = new THREE.OctahedronGeometry(0.024, 0);
    const gems = HUES.map((h, i) => {
      const m = new THREE.Mesh(gemGeo, this.hueMat(h));
      m.position.copy(sockets[i]);
      m.visible = false;
      group.add(m);
      return m;
    });
    this.boss = {
      group,
      rest: group.position.clone(),
      restQ: group.quaternion.clone(),
      eyes: [n.boss_eye_L, n.boss_eye_R],
      eyeRest: [n.boss_eye_L.position.clone(), n.boss_eye_R.position.clone()],
      fists: [n.fist_L, n.fist_R],
      fistRest: [n.fist_L.position.clone(), n.fist_R.position.clone()],
      gems,
      sockets,
    };
  }

  private hueMats = new Map<Hue, THREE.ShaderMaterial>();
  private hueMat(h: Hue) {
    let m = this.hueMats.get(h);
    if (!m) {
      const c = new THREE.Color(HUE[h]);
      const dark = c.clone().multiplyScalar(0.62);
      m = createSolidMaterial({ face: [HUE[h], HUE[h]], side: [`#${dark.getHexString()}`, `#${dark.getHexString()}`], faceAxis: [0, 1, 0], spec: 0.5 });
      this.hueMats.set(h, m);
      this.mats.push(m);
    }
    return m;
  }

  private buildShots() {
    const geo = new THREE.OctahedronGeometry(0.026, 0);
    const circle = circlePath(32);
    for (const s of SHOTS) {
      const mesh = new THREE.Mesh(geo, this.hueMat(s.hue));
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.solids.add(mesh);
      const trail = tinted(new DotTrail(120, 2.6, 'accent'), HUE[s.hue]);
      trail.fade = 0;
      this.solids.add(trail.points);
      const flash = tinted(new DotTrail(40, 2.4, 'accent'), HUE[s.hue]);
      flash.set([circle], 0.16);
      flash.draw = 1;
      flash.fade = 0;
      this.solids.add(flash.points);
      this.shots.push({ mesh, trail, flash });
    }
  }

  private buildPieces() {
    const geo = new THREE.TetrahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.mats.push(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, 260);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(260 * 3), 3);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.solids.add(mesh);
    this.pieces = mesh;
  }

  private buildTracking() {
    const box = new DotTrail(140, 2.2, 'accent');
    box.fade = 0;
    box.material.depthTest = false;
    box.points.renderOrder = 7;
    const cone = new DotTrail(160, 1.6, 'accent');
    cone.fade = 0;
    this.solids.add(box.points, cone.points);
    const jg = new THREE.BufferGeometry();
    jg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(13 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const jm = new THREE.PointsMaterial({ color: PALETTE.emeraldBright, size: 5, sizeAttenuation: false, transparent: true, depthTest: false, toneMapped: false });
    const joints = new THREE.Points(jg, jm);
    joints.frustumCulled = false;
    joints.renderOrder = 7;
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const bm = new THREE.LineBasicMaterial({ color: PALETTE.emeraldBright, transparent: true, opacity: 0.5, depthTest: false, toneMapped: false });
    const bones = new THREE.LineSegments(bg, bm);
    bones.frustumCulled = false;
    bones.renderOrder = 6;
    this.solids.add(joints, bones);
    this.mats.push(jm, bm);
    // the webcam's light, on while it tracks
    const wc = this.node.webcam;
    const lens = (wc.userData.lens as number[]) ?? [0, 0.053, 0.0325];
    const ledAt = (wc.userData.led as number[]) ?? [0.038, 0.062, 0.0275];
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.0042, 12), new THREE.MeshBasicMaterial({ color: PALETTE.emeraldBright, toneMapped: false }));
    led.position.set(ledAt[0], ledAt[1], ledAt[2] + this.ctx.spacing * 0.55 * 0.75 + 0.002);
    wc.add(led);
    this.mats.push(led.material as THREE.Material);
    this.webcam = { mesh: wc, lens: new THREE.Vector3(lens[0], lens[1], lens[2]), q: wc.quaternion.clone() };
    this.track = { box, cone, joints, bones, led };
  }

  private labelled(w: number, h: number, onObject: boolean): Labelled {
    const canvas = canvasOf(w, h);
    const texture = textureOf(canvas);
    this.textures.push(texture);
    return { pen: penOf(canvas, this.fam), texture, mat: createLabelMaterial(texture, onObject), key: '' };
  }

  private buildHud() {
    const group = new THREE.Group();
    const W = HUD_W;
    const H = W * (HUD_PX[1] / HUD_PX[0]);
    const base = this.labelled(HUD_PX[0], HUD_PX[1], false);
    const accent = this.labelled(HUD_PX[0], HUD_PX[1], false);
    accent.mat.uniforms.uHover.value = 1;
    const geo = new THREE.PlaneGeometry(W, H);
    const a = new THREE.Mesh(geo, base.mat);
    const b = new THREE.Mesh(geo, accent.mat);
    b.position.z = 0.0006;
    a.renderOrder = 5;
    b.renderOrder = 6;
    group.add(a, b);
    // the two crystals the targets give up, in their colours
    const gemGeo = new THREE.OctahedronGeometry(0.019, 0);
    const gems = (['c', 'm'] as Hue[]).map((h, i) => {
      const g = new THREE.Mesh(gemGeo, this.hueMat(h));
      g.position.set(-W / 2 + W * ((HUD_GEM_X + i * HUD_GEM_DX) / HUD_PX[0]), H / 2 - H * (HUD_GEM_Y / HUD_PX[1]), 0.004);
      g.visible = false;
      group.add(g);
      return g;
    });
    this.solids.add(group);
    this.hud = { group, base, accent, gems };
  }

  private buildTrophy() {
    const n = this.node;
    const mesh = n.trophy;
    mesh.material = createSolidMaterial({ face: ['#E0A866', '#C98A45'], side: ['#8E5A2A', '#7C4B22'], faceAxis: [0, 0, 1], spec: 0.7 });
    this.mats.push(mesh.material as THREE.Material);
    mesh.visible = false;
    n.pedestal.visible = false;
    const pq = (n.pedestal.userData.plaque as number[]) ?? [0.034, 0.107, 0.09, 0.036];
    const label = this.labelled(360, 144, false);
    const { g, font } = label.pen;
    g.clearRect(0, 0, 360, 144);
    label.pen.txt('3RD', 180, 112, font(800, 112), 1, 'center');
    label.texture.needsUpdate = true;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(pq[2] * 0.92, pq[3] * 0.9), label.mat);
    plate.position.set(0, pq[0], pq[1] + 0.0035);
    plate.renderOrder = 5;
    n.pedestal.add(plate);
    const ring = tinted(new DotTrail(60, 2.4, 'accent'), '#E0A866');
    ring.set([circlePath(48)], 0.06);
    ring.draw = 1;
    ring.fade = 0;
    this.solids.add(ring.points);
    this.trophy = { mesh, pedestal: n.pedestal, label, ring };
  }

  // --- the plan: where each shot goes and what breaks ------------------------------

  private targetAt(which: 'crystal' | 'lantern', t: number, out: THREE.Vector3) {
    const g = TARGETS[which];
    course(g.s, g.n, g.h, out);
    out.y += Math.sin(t * 2.1 + (which === 'lantern' ? 1.3 : 0)) * 0.018;
    if (which === 'lantern') {
      // it sways, and once it dodges
      const sway = Math.sin(t * 1.6) * 0.035 + 0.13 * bump(t, 10.12, 10.75);
      out.addScaledVector(N, sway);
    }
    return out;
  }

  /** the opponent's place and turn at a time */
  private bossPose(t: number, pos: THREE.Vector3, q: THREE.Quaternion) {
    const b = this.boss;
    pos.copy(b.rest);
    pos.y += cyc(t, 5) * 0.03;
    // in the battle it comes forward
    const fwd = smooth(win(t, T.battle, T.battle + 0.8)) * (1 - smooth(win(t, T.reform - 0.4, T.reformed)));
    pos.addScaledVector(U, -0.14 * fwd);
    pos.y += 0.05 * fwd;
    q.copy(b.restQ);
    let shake = 0;
    let recoil = 0;
    for (const s of SHOTS) {
      if (s.at !== 'boss') continue;
      const u = t - (s.t + FLIGHT);
      if (u >= 0 && u < 0.6) {
        shake += Math.sin(u * 42) * Math.exp(-u * 6) * 0.1;
        recoil += Math.exp(-u * 7) * 0.035;
      }
    }
    pos.addScaledVector(U, recoil);
    q.multiply(BQ.setFromAxisAngle(ZA, shake + cyc(t, 4) * 0.03));
    return pos;
  }

  private socketAt(i: number, t: number, out: THREE.Vector3) {
    this.bossPose(t, SP, SQ);
    return out.copy(this.boss.sockets[i]).applyQuaternion(SQ).add(SP);
  }

  /** where the controller's nose is when the runner aims at a point (from the shoulder, along the arm) */
  private muzzleToward(target: THREE.Vector3, out: THREE.Vector3) {
    const r = this.rig;
    const sh = MS.copy(r.S[1]).applyAxisAngle(XA, 0.2);
    sh.y += r.hipY;
    sh.applyAxisAngle(UP, RUN_YAW).add(r.root.position);
    const d = MD.subVectors(target, sh).normalize();
    return out.copy(sh).addScaledVector(d, r.upper + r.fore + 0.112);
  }

  /** where a shot leaves from: the controller's nose while the runner aims it, else where it last was */
  private launchOf(i: number, t: number, out: THREE.Vector3) {
    const s = SHOTS[i];
    const L = this.launch[i];
    const aiming = this.reduced ? i === 5 : within(t, s.t - 0.2, s.t + AIM_POST);
    if (aiming) {
      this.rig.controller.localToWorld(L.copy(this.rig.muzzle));
      this.world.worldToLocal(L);
      this.launchOk[i] = true;
    } else if (!this.launchOk[i]) {
      this.muzzleToward(this.shotEnd(s, FE), L);
      this.launchOk[i] = true;
    }
    return out.copy(L);
  }

  private shotEnd(s: Shot, out: THREE.Vector3) {
    const hit = s.t + FLIGHT;
    if (s.at === 'boss') return this.socketAt(s.socket ?? 0, hit, out);
    if (s.miss) {
      // where the lantern was when it was fired at, and on past it
      this.targetAt('lantern', s.t, out);
      return out;
    }
    return this.targetAt(s.at, hit, out);
  }

  private plan(): Burst[] {
    const out: Burst[] = [];
    let seed = 1;
    for (const s of SHOTS) {
      const p = this.shotEnd(s, new THREE.Vector3());
      if (s.miss) {
        const start = this.muzzleToward(p, new THREE.Vector3());
        const far = p.clone().addScaledVector(V1.subVectors(p, start).normalize(), 0.42);
        out.push({ t: s.t + FLIGHT * 1.9, p: far, hues: [s.hue], n: 7, speed: 0.18, size: 0.009, life: 0.5, seed: seed++ });
        continue;
      }
      const big = s.at !== 'boss';
      out.push({ t: s.t + FLIGHT, p, hues: [s.hue], n: big ? 22 : 10, speed: big ? 0.62 : 0.4, size: big ? 0.016 : 0.012, life: big ? 1.1 : 0.7, seed: seed++ });
    }
    // the opponent goes to pieces of all four colours
    const c = this.bossPose(T.burst, new THREE.Vector3(), new THREE.Quaternion());
    out.push({ t: T.burst, p: c, hues: HUES, n: 64, speed: 0.95, size: 0.02, life: 1.5, seed: seed++ });
    return out;
  }

  // --- the contract -----------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? T.still : 0;
    if (mode === 'still') this.round = 0;
    this.prev = this.seq - 1e-3;
    this.extra = [];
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
    const n = this.node;
    const now = this.clock;
    if (o === n.controller) {
      this.poke.controller = now;
      // a test shot into the air: it bursts where it would have gone
      const p = this.rig.controller.localToWorld(V1.copy(this.rig.muzzle));
      this.world.worldToLocal(p);
      const hue = HUES[Math.floor(hash(now, 3) * 4) % 4];
      this.extra.push({ t: now, p: p.clone().add(V2.set(0, 0.08, 0)), hues: [hue], n: 12, speed: 0.4, size: 0.012, life: 0.8, seed: Math.floor(now * 100) });
    } else if (this.rig.meshes.includes(o as THREE.Mesh)) this.poke.runner = now;
    else if (o === n.webcam || o === n.tripod) this.poke.webcam = now;
    else if (o === n.boss || o === n.boss_eye_L || o === n.boss_eye_R || o === n.fist_L || o === n.fist_R) this.poke.boss = now;
    else if (o === n.crystal) this.poke.crystal = now;
    else if (o === n.lantern) this.poke.lantern = now;
    else if (o === this.trophy.mesh || o === n.pedestal) this.poke.trophy = now;
    else if (o === n.deck) this.poke.deck = now;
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
    const t = this.seq;
    this.group.updateMatrixWorld(true);
    this.camLocal.copy(this.ctx.camera.position);
    this.world.worldToLocal(this.camLocal);
    this.prev = t;
    this.runner(t);
    this.world.updateMatrixWorld(true);
    this.course(t);
    this.opponent(t);
    this.targets(t);
    this.flights(t);
    this.breakage(t);
    this.tracking(t, dt);
    this.paintHud(t);
    this.prize(t);
    this.presence();
  }

  /** a part's own presence, times the stage's */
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
      d.material.uniforms.uScatter.value = k < 0.999 ? 0.28 : this.scatter;
      if (d.paper) d.paper.visible = a > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = a > 0.95;
    }
  }

  // --- the runner -------------------------------------------------------------------

  private runner(t: number) {
    const r = this.rig;
    const now = this.clock;
    const still = this.reduced;
    const k = still ? 1 : runK(t);
    const ph = sample(TRACK.run, t) * CADENCE * Math.PI * 2;
    // jumping: a crouch, the air, a landing
    let air = 0;
    let crouch = 0;
    let jy = 0;
    for (const [a, b] of JUMPS) {
      if (within(t, a, b)) {
        air = (t - a) / (b - a);
        jy = 4 * 0.17 * air * (1 - air);
      }
      crouch = Math.max(crouch, bump(t, a - 0.12, a + 0.03), bump(t, b - 0.03, b + 0.12));
    }
    const tap = now - this.poke.runner;
    if (within(tap, 0, 0.5)) {
      const u = tap / 0.5;
      jy = Math.max(jy, 4 * 0.1 * u * (1 - u));
      air = Math.max(air, u);
    }
    const j = air > 0 ? Math.sin(Math.min(1, air) * Math.PI) ** 0.6 : 0;
    // cheering, at the end
    const turn = still ? 0 : smooth(win(t, T.turn, T.turn + 0.5)) * (1 - smooth(win(t, T.away, T.away + 0.5)));
    const cheer = still ? 0 : smooth(win(t, T.cheer, T.cheer + 0.3)) * (1 - smooth(win(t, T.cheered, T.cheered + 0.4)));
    const hop = cheer * Math.abs(Math.sin((t - T.cheer) * Math.PI * 2.2)) * 0.05;
    r.root.position.y = this.belt.top + jy + hop;
    r.root.rotation.y = lerp(RUN_YAW, 0.2, turn);
    // the body: leaning into the run, bobbing with the steps
    const oops = this.oops(t);
    const lean = 0.2 * k * (1 - j * 0.5) - 0.3 * oops;
    r.hips.rotation.x = lean;
    r.hips.position.y = r.hipY + 0.013 * k * (0.5 - 0.5 * Math.cos(2 * ph)) - 0.04 * crouch;
    // the legs
    for (let i = 0; i < 2; i++) {
      const a = ph + (i ? Math.PI : 0);
      let fwd = k * 0.62 * Math.sin(a);
      let bend = k * (0.28 + 1.35 * Math.max(0, Math.cos(a)) ** 1.5);
      fwd = lerp(fwd, i ? 0.55 : 0.95, j) + 0.45 * crouch;
      bend = lerp(bend, 1.6, j) + 0.95 * crouch;
      if (cheer > 0) {
        fwd *= 1 - cheer;
        bend *= 1 - cheer;
      }
      r.hj[i].rotation.set(-fwd - lean, 0, 0);
      r.kn[i].rotation.set(bend, 0, 0);
    }
    r.root.updateMatrixWorld(true);
    // the arms: swinging, the right one pointing the controller when there is something to aim at
    const aim = this.aimAt(t, V1);
    const ak = still ? 1 : aim;
    for (let i = 0; i < 2; i++) {
      const a = ph + (i ? Math.PI : 0);
      const swing = k * -0.75 * Math.sin(a) + 0.15 * k;
      let fwd = lerp(swing, 1.0, j);
      let elbow = lerp(0.15, 1.45, k);
      let out = (i ? -1 : 1) * (0.1 + 0.25 * j);
      if (cheer > 0) {
        fwd = lerp(fwd, 2.75, cheer);
        elbow = lerp(elbow, 0.3, cheer);
        out = lerp(out, (i ? -1 : 1) * 0.45, cheer);
      }
      if (oops > 0) {
        // both hands to the head
        fwd = lerp(fwd, 2.45, oops);
        elbow = lerp(elbow, 2.3, oops);
        out = lerp(out, (i ? -1 : 1) * 0.6, oops);
      }
      r.sh[i].quaternion.setFromEuler(E1.set(-fwd, 0, out));
      r.el[i].quaternion.setFromEuler(E1.set(-elbow, 0, 0));
    }
    if (ak > 0.001) {
      // the aim point, in the hips' frame
      const p = r.hips.worldToLocal(V2.copy(V1).applyMatrix4(this.world.matrixWorld));
      const recoil = this.recoil(t);
      p.sub(r.S[1]).normalize().multiplyScalar(r.upper + r.fore - 0.004 - 0.03 * recoil).add(r.S[1]);
      const qs = AQ;
      this.reach(1, p, qs, Q2);
      r.sh[1].quaternion.slerp(qs, ak);
      r.el[1].quaternion.slerp(Q2, ak);
    }
    // the head looks where they aim, else ahead
    let yaw = 0;
    let pitch = -0.5 * lean;
    if (ak > 0.001) {
      const d = r.hips.worldToLocal(V2.copy(V1).applyMatrix4(this.world.matrixWorld)).sub(r.neck.position);
      yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -0.7, 0.7) * ak;
      pitch = lerp(pitch, -THREE.MathUtils.clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.5), ak);
    }
    const o = oops;
    yaw += o * 0.35 * Math.sin((t - OOPS[0]) * 15);
    pitch -= 0.15 * cheer;
    r.neck.rotation.set(pitch, yaw, 0);
    // the ponytail bounces with the steps
    r.tail.rotation.set(0.15 + 0.3 * k * Math.sin(2 * ph) + 0.5 * j, 0, 0.18 * k * Math.sin(ph));
    // the face
    const hitJoy = SHOTS.some((s) => !s.miss && within(t, s.t + FLIGHT, s.t + FLIGHT + 0.6));
    const mouth: Mouth = o > 0.3 ? 'o' : cheer > 0.2 || hitJoy || j > 0.3 ? 'grin' : 'smile';
    for (const m of Object.keys(r.mouths) as Mouth[]) r.mouths[m].visible = m === mouth;
    const blink = !o && (now % 3.3 < 0.12 || within(tap, 0.05, 0.17)) ? 0.12 : 1;
    const happy = cheer > 0.3 ? 0.4 : 1;
    for (const e of r.eyes) e.scale.set(1, blink * happy * (1 + 0.25 * o), 1);
    r.brows.forEach((b, i) => {
      b.position.y = r.browY[i] + 0.007 * o + 0.004 * cheer;
      b.rotation.z = (i ? -1 : 1) * 0.25 * o;
    });
  }

  /** how far the runner is aiming (0..1), and at what (into out, in the scene's frame) */
  private aimAt(t: number, out: THREE.Vector3) {
    let best = 0;
    for (const s of SHOTS) {
      const a = smooth(win(t, s.t - AIM_PRE, s.t - AIM_PRE + 0.3)) * (1 - smooth(win(t, s.t + AIM_POST, s.t + AIM_POST + 0.3)));
      if (a > best) {
        best = a;
        this.shotEnd(s, out);
      }
    }
    if (this.reduced) this.shotEnd(SHOTS[5], out);
    return best;
  }

  private recoil(t: number) {
    let r = 0;
    for (const s of SHOTS) if (within(t, s.t, s.t + 0.25)) r = Math.max(r, 1 - (t - s.t) / 0.25);
    return r;
  }

  private oops(t: number) {
    return this.reduced ? 0 : smooth(win(t, OOPS[0], OOPS[0] + 0.2)) * (1 - smooth(win(t, OOPS[1] - 0.25, OOPS[1])));
  }

  // --- the course ---------------------------------------------------------------------

  private course(t: number) {
    const n = this.node;
    const still = this.reduced;
    const k = still ? 1 : runK(t);
    const run = sample(TRACK.run, t);
    // the belt runs back under the runner's feet
    const span = this.belt.half * 2;
    const gap = span / this.slats.length;
    const v = (gap * Math.round((TRACK.total * OB_V) / gap)) / TRACK.total;
    this.slats.forEach((sl, i) => {
      let x = (i / this.slats.length) * span - run * v;
      x = ((x % span) + span) % span - this.belt.half;
      sl.position.set(x, this.belt.top + 0.004, 0);
      sl.visible = true;
    });
    // the lane lights up from the deck toward the gate, in waves of the four colours
    const m = this.tiles.mesh;
    const wave = run * 1.2;
    const c = new THREE.Color();
    // clicking the deck sends a surge of all four colours down the lane; so does the opponent's bursting
    let surge = this.clock - this.poke.deck;
    const won = t - (T.burst + 0.05);
    if (!still && won >= 0 && won < 1.1 && !(surge >= 0 && surge < 1.1)) surge = won;
    const count = this.tiles.at.length;
    for (let i = 0; i < count; i++) {
      const x = wave - i * 0.11;
      const f = x - Math.floor(x);
      // a short travelling pulse (output is sRGB, so even small values show: none between pulses)
      const pulse = Math.exp(-Math.pow((f - 0.5) / 0.06, 2));
      const hue = HUES[((Math.floor(x) % 4) + 4) % 4];
      const lit = pulse > 0.02 ? 0.34 * pulse * k * this.labelK() : 0;
      c.set(HUE[hue]).multiplyScalar(lit);
      if (surge >= 0 && surge < 1.1) {
        const d = (surge / 0.75) * (count + 3) - i;
        const b = d > 0 && d < 3 ? 0.42 * (1 - d / 3) * (1 - surge / 1.1) * this.labelK() : 0;
        if (b > lit) c.set(HUE[HUES[i % 4]]).multiplyScalar(b);
      }
      m.setColorAt(i, c);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // the obstacles: out of the gate, down the lane, over the deck and gone
    const used = new Set<string>();
    for (const o of OBS) {
      const mesh = n[o.name];
      const u = t - o.t0;
      const s = GATE_S - OB_V * u;
      const on = !still && u >= 0 && s > -0.62;
      if (!on) {
        if (!used.has(o.name)) this.setOwn(mesh, 0);
        continue;
      }
      used.add(o.name);
      let h = 0.014;
      if (s < DECK_HALF + 0.05 && s > -DECK_HALF) h = lerp(0.014, this.belt.top, smooth(win(s, DECK_HALF + 0.05, DECK_HALF - 0.01)));
      if (s <= -DECK_HALF) h = lerp(this.belt.top, 0, smooth(win(s, -DECK_HALF, -DECK_HALF - 0.1)));
      course(s, 0, h, mesh.position);
      mesh.rotation.set(0, AX, 0);
      const born = smooth(win(u, 0, 0.3));
      const gone = 1 - smooth(win(s, -DECK_HALF - 0.04, -0.6));
      this.setOwn(mesh, born * gone);
    }
    if (still) {
      // composed: the last obstacle just past the runner
      const mesh = n.rock_a;
      course(-0.36, 0, this.belt.top * 0.5, mesh.position);
      mesh.rotation.set(0, AX, 0);
      this.setOwn(mesh, 0.85);
    }
  }

  private opponent(t: number) {
    const b = this.boss;
    const still = this.reduced;
    const now = this.clock;
    this.bossPose(t, b.group.position, b.group.quaternion);
    const tap = now - this.poke.boss;
    if (within(tap, 0, 0.6)) b.group.quaternion.multiply(Q1.setFromAxisAngle(UP, 0.25 * Math.sin(tap * 20) * (1 - tap / 0.6)));
    // awake from when the runner starts, gone to pieces at the end and back together
    const burst = still ? 0 : smooth(win(t, T.burst, T.burst + 0.45));
    const back = still ? 1 : smooth(win(t, T.reform, T.reformed));
    const present = Math.max(1 - burst, t >= T.reform ? back : 0);
    for (const m of [this.node.boss, ...b.eyes, ...b.fists]) this.setOwn(m, present);
    // the eyes: asleep at first, then on the runner, closing when hit
    const awake = still ? 1 : t < T.burst ? smooth(win(t, T.boss, T.boss + 0.4)) : 0;
    let squint = 0;
    for (const s of SHOTS) if (s.at === 'boss') squint = Math.max(squint, bump(t, s.t + FLIGHT, s.t + FLIGHT + 0.35));
    const blink = now % 2.9 < 0.1 ? 0.15 : 1;
    const open = Math.max(0.12, awake * (1 - 0.8 * squint) * blink);
    b.eyes.forEach((e, i) => {
      e.position.copy(b.eyeRest[i]);
      // a little toward the runner (in the opponent's frame its left is toward them)
      e.position.x += -0.008 * awake;
      e.position.y += -0.004 * awake;
      e.scale.set(1, open, 1);
    });
    // the fists: floating, one pushes each obstacle out of the gate
    const near = b.fistRest[0].x < b.fistRest[1].x ? 0 : 1;
    b.fists.forEach((f, i) => {
      f.position.copy(b.fistRest[i]);
      f.position.y += cyc(t, 7, i * 2.1) * 0.02;
      if (i === near && !still) {
        let push = 0;
        for (const o of OBS) push = Math.max(push, bump(t, o.t0 - 0.4, o.t0 + 0.12));
        // down toward the gate (in the opponent's frame, the gate is to its side and in front)
        f.position.y -= 0.22 * push;
        f.position.x -= 0.06 * push;
        f.position.z += 0.07 * push;
      }
      const hit = SHOTS.some((s) => s.at === 'boss' && within(t, s.t + FLIGHT, s.t + FLIGHT + 0.4));
      f.rotation.z = hit ? Math.sin(t * 30) * 0.2 : 0;
    });
    // the sockets light as they are hit
    b.gems.forEach((g, i) => {
      const s = SHOTS.find((x) => x.at === 'boss' && x.socket === i);
      const lit = still ? (i === 2 || i === 3 ? 1 : 0) : s ? backOut(win(t, s.t + FLIGHT, s.t + FLIGHT + 0.3), 2.2) : 0;
      const k = lit * (1 - burst) * (t < T.reform ? 1 : 0);
      g.visible = k > 0.01 && this.appear > 0.75;
      g.scale.setScalar(Math.max(0.001, k));
      g.rotation.y = now * 1.5 + i;
    });
  }

  private targets(t: number) {
    const n = this.node;
    const still = this.reduced;
    const now = this.clock;
    for (const which of ['crystal', 'lantern'] as const) {
      const g = TARGETS[which];
      const mesh = n[which];
      this.targetAt(which, t, mesh.position);
      const born = smooth(win(t, g.in, g.in + 0.45));
      const gone = 1 - smooth(win(t, g.hit, g.hit + 0.18));
      const k = still ? 0 : born * gone;
      this.setOwn(mesh, k);
      const tap = now - this.poke[which];
      const spin = within(tap, 0, 0.8) ? Math.PI * 2 * inOut(tap / 0.8) : 0;
      mesh.rotation.set(0, (which === 'crystal' ? t * 0.8 : Math.sin(t * 1.6) * 0.2) + spin, which === 'lantern' ? Math.sin(t * 1.6) * 0.12 : 0);
      mesh.scale.setScalar(0.6 + 0.4 * born);
    }
  }

  /** the shots: out of the controller's nose, along a shallow arc */
  private flights(t: number) {
    const still = this.reduced;
    SHOTS.forEach((s, i) => {
      const sh = this.shots[i];
      const u = (t - s.t) / FLIGHT;
      const len = s.miss ? 1.9 : 1;
      const showStill = still && i === 5;
      const uu = showStill ? 0.55 : u;
      const on = showStill || (u >= 0 && u < len);
      sh.mesh.visible = on && this.appear > 0.75;
      // the path, laid once per frame it is on
      if (on || (u >= len && u < len + 0.6)) {
        const end = this.shotEnd(s, FE);
        const start = this.launchOf(i, t, FS);
        const far = s.miss ? FF.copy(end).addScaledVector(V1.subVectors(end, start).normalize(), 0.42) : FF.copy(end);
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 16; k++) {
          const a = (k / 16) * len;
          pts.push(arcAt(start, end, far, a, s.miss ? len : 1, new THREE.Vector3()));
        }
        sh.trail.set([pts], 0.014);
        if (on) arcAt(start, end, far, Math.min(uu, len), s.miss ? len : 1, sh.mesh.position);
        sh.mesh.rotation.set(t * 9, t * 7, 0);
        const drawn = clamp01(uu / len);
        sh.trail.draw = drawn;
        sh.trail.fade = (on ? 0.75 : Math.max(0, 0.75 * (1 - (u - len) / 0.6))) * this.labelK();
        // the flash at the nose as it leaves
        const fl = t - s.t;
        if (!still && within(fl, 0, 0.3)) {
          sh.flash.points.position.copy(start);
          sh.flash.points.scale.setScalar(0.03 + 0.08 * easeOut(fl / 0.3));
          sh.flash.points.quaternion.setFromUnitVectors(UP, V1.copy(this.camLocal).sub(start).normalize());
          sh.flash.fade = (1 - fl / 0.3) * this.labelK();
        } else sh.flash.fade = 0;
      } else {
        sh.trail.fade = 0;
        sh.flash.fade = 0;
      }
    });
  }

  /** the pieces things break into */
  private breakage(t: number) {
    const m = this.pieces;
    let count = 0;
    const c = new THREE.Color();
    const draw = (b: Burst, tau: number) => {
      for (let i = 0; i < b.n && count < m.instanceMatrix.count; i++) {
        const h1 = hash(b.seed, i);
        const h2 = hash(b.seed, i + 101);
        const h3 = hash(b.seed, i + 203);
        const th = h1 * Math.PI * 2;
        const ph = Math.acos(1 - h2 * 1.3);
        const sp = b.speed * (0.5 + 0.7 * h3);
        V1.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)).multiplyScalar(sp);
        V2.copy(b.p).addScaledVector(V1, tau);
        V2.y -= 0.9 * tau * tau;
        const life = clamp01(tau / (b.life * (0.7 + 0.3 * h1)));
        const s = b.size * (0.6 + 0.8 * h2) * (1 - life * life);
        if (s <= 0.0005) continue;
        Q1.setFromEuler(E1.set(tau * (3 + 6 * h1), tau * (2 + 5 * h3), h2 * 6));
        M1.compose(V2, Q1, V3.set(s, s, s));
        m.setMatrixAt(count, M1);
        c.set(HUE[b.hues[i % b.hues.length]]);
        m.setColorAt(count, c);
        count++;
      }
    };
    if (!this.reduced) {
      for (const b of this.bursts) {
        const tau = t - b.t;
        if (tau >= 0 && tau < b.life) draw(b, tau);
      }
    } else {
      // composed: the crystal in pieces, still in the air
      draw(this.bursts[0], 0.32);
    }
    this.extra = this.extra.filter((b) => this.clock - b.t < b.life);
    for (const b of this.extra) draw(b, this.clock - b.t);
    m.count = count;
    m.visible = count > 0 && this.appear > 0.75;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  // --- what the webcam sees -----------------------------------------------------------

  private tracking(t: number, dt: number) {
    const r = this.rig;
    const tr = this.track;
    const still = this.reduced;
    const on = still ? 1 : smooth(win(t, T.wake, T.wake + 0.4)) * (1 - smooth(win(t, T.stopped - 0.2, T.stopped + 0.3)));
    const flash = within(this.clock - this.poke.webcam, 0, 0.5) ? 1 - (this.clock - this.poke.webcam) / 0.5 : 0;
    const lk = this.labelK();
    // the webcam turns to keep the runner's chest in view
    const chest = r.root.localToWorld(V1.set(0, 0.4, 0));
    this.world.worldToLocal(chest);
    const wc = this.webcam.mesh;
    const want = Q1.setFromRotationMatrix(M1.lookAt(chest, wc.position, UP));
    if (still || dt <= 0) wc.quaternion.copy(want);
    else wc.quaternion.slerp(want, 1 - Math.exp(-dt * 7));
    tr.led.visible = on > 0.5 || flash > 0;
    // the box round what it finds (the joints, the top of the head, the feet), its corners drawn as brackets, facing the camera
    const J = this.joints();
    const mid = r.root.localToWorld(V2.set(0, 0.36, 0));
    this.world.worldToLocal(mid);
    const toCam = V3.copy(this.camLocal).sub(mid).normalize();
    const right = V4.crossVectors(UP, toCam).normalize();
    const up = BU.crossVectors(toCam, right);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    const take = (p: THREE.Vector3) => {
      const d = BD.subVectors(p, mid);
      const x = d.dot(right);
      const y = d.dot(up);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    };
    for (const p of J) take(p);
    take(this.world.worldToLocal(r.neck.localToWorld(BD2.set(0, 0.2, 0.0))));
    const m = 0.035;
    x0 -= m;
    x1 += m;
    y0 -= m + 0.03;
    y1 += m;
    const arm = Math.min(0.06, 0.3 * (x1 - x0));
    const paths: THREE.Vector3[][] = [];
    const corners: THREE.Vector3[] = [];
    for (const [sx, sy] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const c = mid.clone().addScaledVector(right, sx < 0 ? x0 : x1).addScaledVector(up, sy < 0 ? y0 : y1);
      corners.push(c);
      paths.push([c.clone().addScaledVector(up, -sy * arm), c, c.clone().addScaledVector(right, -sx * arm)]);
    }
    tr.box.set(paths, 0.012);
    tr.box.draw = still ? 1 : smooth(win(t, T.wake, T.wake + 0.5));
    tr.box.fade = Math.min(1, on * 0.9 + flash) * lk;
    // the view from the lens to the box
    const lens = wc.localToWorld(V3.copy(this.webcam.lens));
    this.world.worldToLocal(lens);
    tr.cone.set(
      corners.map((c) => [lens.clone(), c]),
      0.022,
    );
    tr.cone.draw = 1;
    tr.cone.fade = on * 0.32 * lk;
    // the joints it finds, and the bones between them
    const jp = tr.joints.geometry.getAttribute('position') as THREE.BufferAttribute;
    J.forEach((p, i) => jp.setXYZ(i, p.x, p.y, p.z));
    jp.needsUpdate = true;
    const bp = tr.bones.geometry.getAttribute('position') as THREE.BufferAttribute;
    BONES.forEach(([a, b], i) => {
      bp.setXYZ(i * 2, J[a].x, J[a].y, J[a].z);
      bp.setXYZ(i * 2 + 1, J[b].x, J[b].y, J[b].z);
    });
    bp.needsUpdate = true;
    const seen = Math.min(1, on + flash);
    (tr.joints.material as THREE.PointsMaterial).opacity = seen * 0.95 * lk;
    (tr.bones.material as THREE.LineBasicMaterial).opacity = seen * 0.45 * lk;
    tr.joints.visible = tr.bones.visible = seen * lk > 0.01;
  }

  private jointCache = Array.from({ length: 13 }, () => new THREE.Vector3());
  /** head, shoulders, elbows, wrists, hips, knees, ankles (in the scene's frame) */
  private joints() {
    const r = this.rig;
    const J = this.jointCache;
    const put = (i: number, o: THREE.Object3D, x: number, y: number, z: number) => {
      o.localToWorld(J[i].set(x, y, z));
      this.world.worldToLocal(J[i]);
    };
    put(0, r.neck, 0, 0.1, 0.02);
    for (let s = 0; s < 2; s++) {
      put(1 + s, r.sh[s], 0, 0, 0);
      put(3 + s, r.el[s], 0, 0, 0);
      put(5 + s, r.el[s], 0, -r.fore, 0);
      put(7 + s, r.hj[s], 0, 0, 0);
      put(9 + s, r.kn[s], 0, 0, 0);
      put(11 + s, r.kn[s], 0, -(r.shin - 0.034), 0);
    }
    return J;
  }

  // --- the score ---------------------------------------------------------------------

  private paintHud(t: number) {
    const hd = this.hud;
    const still = this.reduced;
    const p = course(RUN_S + 0.12, -0.05, 1.1, hd.group.position);
    p.y += Math.sin(this.clock * 1.4) * 0.008;
    this.faceCamera(p, hd.group.quaternion);
    const on = still ? 1 : smooth(win(t, T.wake, T.wake + 0.4)) * (1 - smooth(win(t, T.away, T.away + 0.4)));
    hd.group.scale.setScalar(Math.max(0.001, on));
    hd.group.visible = on > 0.01;
    const run = sample(TRACK.run, still ? T.still : t);
    const kcal = (5 * run) / TRACK.total;
    const energy = sample(TRACK.energy, still ? T.still : t);
    const got = still ? 2 : (t >= TARGETS.crystal.hit + 0.7 ? 1 : 0) + (t >= TARGETS.lantern.hit + 0.7 ? 1 : 0);
    const key = `${kcal.toFixed(1)}|${energy.toFixed(2)}|${got}`;
    if (key !== hd.base.key) {
      hd.base.key = key;
      paintHud(hd.base.pen, hd.accent.pen, kcal, energy, got);
      hd.base.texture.needsUpdate = true;
      hd.accent.texture.needsUpdate = true;
    }
    hd.gems.forEach((g, i) => {
      g.visible = i < got;
      g.rotation.y = this.clock * 1.8 + i;
    });
    const lk = this.labelK();
    hd.base.mat.uniforms.uOpacity.value = lk;
    hd.accent.mat.uniforms.uOpacity.value = lk;
    // a crystal flies from each broken target up to the score
    for (const which of ['crystal', 'lantern'] as const) {
      const g = TARGETS[which];
      const u = (t - g.hit - 0.05) / 0.65;
      const i = which === 'crystal' ? 0 : 1;
      let f = this.gemFly[i];
      if (!f) {
        f = { mesh: new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), this.hueMat(i ? 'm' : 'c')), from: new THREE.Vector3(), t: g.hit, hue: i ? 'm' : 'c' };
        this.solids.add(f.mesh);
        this.gemFly[i] = f;
      }
      const fly = !still && u >= 0 && u < 1;
      f.mesh.visible = fly && this.appear > 0.75;
      if (!fly) continue;
      this.targetAt(which, g.hit, f.from);
      hd.gems[i].getWorldPosition(V1);
      this.world.worldToLocal(V1);
      const e = inOut(u);
      f.mesh.position.lerpVectors(f.from, V1, e);
      f.mesh.position.y += Math.sin(e * Math.PI) * 0.18;
      f.mesh.rotation.y = this.clock * 6;
      f.mesh.scale.setScalar(1 - 0.3 * e);
    }
  }

  private faceCamera(p: THREE.Vector3, out: THREE.Quaternion) {
    V3.copy(this.camLocal).sub(p);
    V3.y *= 0.35;
    return out.setFromRotationMatrix(M1.lookAt(V3, V2.set(0, 0, 0), UP));
  }

  // --- the prize -----------------------------------------------------------------------

  private prize(t: number) {
    const tp = this.trophy;
    const still = this.reduced;
    const now = this.clock;
    const rise = still ? 1 : backOut(win(t, T.trophy, T.trophied), 1.4) * (1 - smooth(win(t, T.away, T.away + 0.5)));
    const ped = still ? 1 : smooth(win(t, T.trophy - 0.2, T.trophy + 0.3)) * (1 - smooth(win(t, T.away + 0.2, T.away + 0.7)));
    this.setOwn(tp.pedestal, ped);
    const top = (tp.pedestal.userData.top as number) ?? 0.07;
    tp.mesh.visible = rise > 0.01 && this.appear > 0.75;
    tp.mesh.position.set(tp.pedestal.position.x, top + (1 - Math.min(1, rise)) * -0.1, tp.pedestal.position.z);
    tp.mesh.scale.setScalar(Math.max(0.001, rise));
    const tap = now - this.poke.trophy;
    const spin = within(tap, 0, 1) ? Math.PI * 2 * inOut(tap) : 0;
    tp.mesh.rotation.y = (still ? -0.35 : Math.sin(now * 0.8) * 0.35) + spin;
    tp.label.mat.uniforms.uOpacity.value = this.labelK() * ped;
    // a ring of light as it arrives
    const ru = t - T.trophied + 0.2;
    if (!still && within(ru, 0, 0.8)) {
      tp.ring.points.position.set(tp.pedestal.position.x, top + 0.14, tp.pedestal.position.z);
      tp.ring.points.scale.setScalar(0.1 + 0.2 * easeOut(ru / 0.8));
      tp.ring.points.quaternion.setFromUnitVectors(UP, V1.copy(this.camLocal).sub(tp.ring.points.position).normalize());
      tp.ring.fade = (1 - ru / 0.8) * this.labelK();
    } else tp.ring.fade = 0;
  }

  private labelK() {
    return clamp01((this.appear - 0.6) / 0.4);
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    this.scatter = scatter;
    this.presence();
    this.tech.setPresence(appear);
    this.solids.visible = appear > 0.75;
    this.trophy.mesh.visible = this.trophy.mesh.visible && appear > 0.75;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const n = this.node;
    sh[0].set(n.deck.position.x, n.deck.position.z, 0.34, 0.42 * strength);
    sh[1].set(n.gate.position.x, n.gate.position.z, 0.24, 0.3 * strength);
    const b = this.boss.group.position;
    sh[2].set(b.x, b.z, 0.28, 0.22 * strength * (this.own.get(this.dotted.get(n.boss)!) ?? 1));
    sh[3].set(n.pedestal.position.x, n.pedestal.position.z, 0.14, 0.3 * strength * (n.pedestal.visible ? 1 : 0));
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
    for (const t of this.textures) t.dispose();
    this.tech.dispose();
  }
}

// ---------------------------------------------------------------------------

/** head, shoulders, elbows, wrists, hips, knees, ankles: the bones between the joints the webcam finds */
const BONES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 2],
  [1, 3],
  [3, 5],
  [2, 4],
  [4, 6],
  [1, 7],
  [2, 8],
  [7, 8],
  [7, 9],
  [9, 11],
  [8, 10],
  [10, 12],
];

/** a dotted trail in a colour of its own (its colour uniforms are its own, not the shared accent) */
function tinted(t: DotTrail, color: string) {
  const c = new THREE.Color(color);
  t.material.uniforms.uAccentD = { value: c };
  t.material.uniforms.uAccentL = { value: c };
  return t;
}

/** a point along a shot: a shallow arc to the target, and on past it for a miss */
function arcAt(start: THREE.Vector3, end: THREE.Vector3, far: THREE.Vector3, a: number, len: number, out: THREE.Vector3) {
  if (a <= 1) {
    out.lerpVectors(start, end, a);
    out.y += Math.sin(a * Math.PI) * 0.06;
    return out;
  }
  const u = (a - 1) / Math.max(1e-6, len - 1);
  out.lerpVectors(end, far, u);
  out.y -= 0.05 * u * u;
  return out;
}

const HUD_W = 0.66;
const HUD_PX: [number, number] = [1000, 300];
const HUD_GEM_X = 452;
const HUD_GEM_DX = 92;
const HUD_GEM_Y = 190;

/** the score over the runner: calories burnt, the gems the targets gave up, the energy the running has made */
function paintHud(base: Pen, accent: Pen, kcal: number, energy: number, got: number) {
  const [W, H] = HUD_PX;
  const { g, font, txt, box } = base;
  g.clearRect(0, 0, W, H);
  accent.g.clearRect(0, 0, W, H);
  box(8, 8, W - 16, H - 16, 36, 0, 0.55, 6);
  txt('KCAL', 48, 96, font(700, 58, true), 0.7);
  txt(kcal.toFixed(1), 48, 240, font(800, 130, true), 1);
  txt('GEMS', HUD_GEM_X - 40, 96, font(700, 58, true), 0.7);
  for (let i = 0; i < 2; i++) {
    const x = HUD_GEM_X + i * HUD_GEM_DX;
    box(x - 36, HUD_GEM_Y - 36, 72, 72, 14, 0, i < got ? 0.25 : 0.6, 5);
  }
  txt('ENERGY', 660, 96, font(700, 58, true), 0.7);
  box(660, 140, 292, 100, 20, 0, 0.7, 6);
  // the bar fills in emerald
  const wv = Math.max(0, Math.min(1, energy)) * 268;
  if (wv > 2) accent.box(672, 152, wv, 76, 12, 1, 0);
}
