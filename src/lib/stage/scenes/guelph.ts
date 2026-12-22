import * as THREE from 'three';
import { LuPower, LuRefreshCw } from 'react-icons/lu';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS } from '../type';
import { backOut, clamp01, easeOut, inOut, lerp, smooth } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { createLabelMaterial, drawLabel, paintLabel, type Label, type LabelMaterial, type LabelSpec } from '../label';
import { DotTrail } from '../annotate';
import type { CameraPose } from './legacy';
import type { EnterMode, SceneContext, StageScene } from './legacy';

/**
 * University of Guelph: the IT-support claw machine.
 *
 * A glass cabinet heaped with everyday technical problems (padlocks, Wi-Fi
 * signals, password stars, authentication codes, mice, network cable, error
 * windows, stray keys) and an emerald claw that fishes them out one at a
 * time and drops them down the chute. Each comes out of the prize door as a
 * green check mark and hops into the counter; new problems keep dropping in
 * from the top.
 *
 * Now and then the claw grabs two at once, a padlock slips out of its grip
 * and it tries again, a cable winds itself round the claw, or an oversized
 * password star sticks in the chute and has to be pushed through.
 */

const T = { start: 0.3, end: 5.4 } as const;

const MS = 1.12; // the machine's scale on the plinth
// set back from the lettering on the plinth's edge, so it hides none of the cabinet's front
const AT = new THREE.Vector3(0.02, 0, -0.36);
const ITEM_S = 1.25;
const BIG = 1.6;
const HUB_Y = 1.18; // the hub's top at rest (machine units)
const SPOOL_Y = 1.266; // where the cable leaves the carriage
const HUB_H = 0.075;
const PRONG_R = 0.036;
const CLOSED = 0.05;
const OPEN = -0.75;
const MIN_HUB = 0.86; // the lowest the hub's top goes (the fingers stop at the floor)
const G = 4.2;
const COUNT_FROM = 49;

type Kind = 'lock' | 'wifi' | 'star' | 'code' | 'mouse' | 'cable' | 'error' | 'key';
const UPRIGHT: Kind[] = ['lock', 'wifi', 'star', 'code', 'error'];
/** the heap: kind, x, z (machine units; the bed runs x -0.42..0.42, z -0.29..0.33), oversized */
const PILE: [Kind, number, number, boolean?][] = [
  ['mouse', -0.1, 0.21],
  ['key', 0.05, 0.22],
  ['cable', 0.2, 0.2],
  ['key', 0.34, 0.21],
  ['code', -0.31, 0.04],
  ['error', -0.13, 0.07],
  ['wifi', 0.04, 0.06],
  ['lock', 0.2, 0.07],
  ['mouse', 0.34, 0.05],
  ['lock', -0.28, -0.09],
  ['star', -0.1, -0.08],
  ['error', 0.08, -0.08],
  ['key', 0.25, -0.1],
  ['wifi', -0.25, -0.21],
  ['code', -0.05, -0.21],
  ['star', 0.17, -0.2, true],
  ['star', 0.35, -0.19],
];

type Variant = 'normal' | 'slip' | 'multi' | 'tangle' | 'squeeze';
/** the first visit's run of the machine */
const SCRIPT: [Kind | 'big', Variant][] = [
  ['error', 'normal'],
  ['lock', 'slip'],
  ['wifi', 'multi'],
  ['cable', 'tangle'],
  ['big', 'squeeze'],
];

const KEYS: Placement[] = [
  { legend: 'Ctrl', at: [-0.94, 1.56, -0.46], compact: [-0.8, 1.78, -0.5], tilt: 0.06 },
  { legend: 'Alt', at: [-1.1, 1.0, -0.12], compact: [-0.86, 1.1, -0.1], tilt: -0.05 },
  { legend: 'Power', glyph: LuPower, at: [-0.98, 0.46, -0.5], compact: [-0.84, 0.5, -0.4], tilt: -0.04 },
  { legend: 'Del', at: [0.98, 1.64, -0.5], compact: [0.8, 1.8, -0.5], tilt: -0.06 },
  { legend: 'F5', glyph: LuRefreshCw, at: [1.1, 0.96, -0.1], compact: [0.86, 1.02, -0.1], tilt: 0.05 },
];

// a little above the cabinet, looking down over the lettering into the glass
const POSE_WIDE: CameraPose = { target: [0.02, 0.86, 0.25], az: 0, el: 14, fov: 26, fit: [3.0, 2.62], frac: [0.6, 0.86], shift: [0.26, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.02, 0.86, 0.25], az: 0, el: 15, fov: 32, fit: [2.9, 2.75], frac: [0.98, 0.42], shift: [0, 0.4] };

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface Problem {
  node: THREE.Object3D;
  kind: Kind;
  big: boolean;
  home: THREE.Vector3;
  rot: THREE.Euler;
  /** half height and half width, scaled */
  half: number;
  hw: number;
  state: 'pile' | 'held' | 'slip' | 'fall' | 'stuck' | 'gone' | 'drop';
  t: number;
  vy: number;
  /** held: offset from the hub's top, and the claw's spin when it was taken */
  off: THREE.Vector3;
  spin0: number;
  jiggle: number;
}

interface Pose {
  x: number;
  z: number;
  drop: number;
  open: number;
  spin: number;
}

interface Step {
  d: number;
  to?: Partial<Pose>;
  ease?: (k: number) => number;
  start?: () => void;
  run?: (k: number, dt: number) => void;
  end?: () => void;
}

interface Check {
  node: THREE.Object3D;
  t: number;
  on: boolean;
  from: THREE.Vector3;
}

const hash = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** the heap under the problems: higher at the back, nothing over the chute */
function heap(x: number, z: number) {
  const back = smooth(clamp01((0.22 - z) / 0.44));
  const sides = smooth(clamp01((0.42 - Math.abs(x)) / 0.07));
  const chute = smooth(clamp01((-0.17 - x) / 0.07)) * smooth(clamp01((z - 0.08) / 0.06));
  return Math.max(0, (0.07 * back + 0.008 * Math.sin(x * 37 + 1.3) * Math.sin(z * 29)) * sides * (1 - chute));
}

export async function createGuelph(ctx: SceneContext): Promise<StageScene> {
  const s = new GuelphScene(ctx);
  await s.build();
  return s;
}

class GuelphScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private machine = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private bedTop = 0.605;
  private chute = new THREE.Vector3();
  private door = new THREE.Vector3();
  private window = new THREE.Vector3();

  // the claw
  private claw = new THREE.Group();
  private pivots: THREE.Group[] = [];
  private cable!: DotTrail;
  private glints!: DotTrail;
  private cur: Pose = { x: 0, z: 0, drop: 0, open: 0, spin: 0 };
  private from: Pose = { x: 0, z: 0, drop: 0, open: 0, spin: 0 };
  private steps: Step[] = [];
  private stepT = 0;
  private rest = 0;
  private cycle = 0;
  private held: Problem[] = [];
  private wanted: Problem | null = null;
  private shake = 0;
  private vel = new THREE.Vector2();
  private sway = new THREE.Vector2();
  private swayV = new THREE.Vector2();
  private prev = new THREE.Vector2();

  // the cabinet
  private problems: Problem[] = [];
  private hovered: Problem | null = null;
  private checks: Check[] = [];
  private bulbs: THREE.Mesh[] = [];
  private chase = 0;
  private flash = 0;
  private press = [0, 0];
  private stickRot = new THREE.Euler();
  private buttonAt: THREE.Vector3[] = [];
  private counter!: { label: Label; mat: LabelMaterial; n: number; shown: number; spec: (n: number) => LabelSpec };
  private marquee!: LabelMaterial;
  private emerald!: THREE.ShaderMaterial;
  private keysDown: { key: string; t: number }[] = [];

  private tech!: TechObjects;
  seq: number = T.end;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private entered = false;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing / MS;
    const gltf = await loadGLB('/models/stage/guelph.glb');
    const m = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = m.get(n);
      if (!x) throw new Error(`guelph.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:guelph';
    this.machine.position.copy(AT);
    this.machine.scale.setScalar(MS);
    this.group.add(this.machine);

    const cab = get('cabinet');
    const cu = cab.userData as Record<string, number[] | number>;
    this.bedTop = (cu.bed as number) + 0.005;
    // these are in the cabinet's frame
    this.chute.fromArray(cu.chute as number[]).add(cab.position);
    this.door.fromArray(cu.door as number[]).add(cab.position);
    this.window.fromArray(cu.window as number[]).add(cab.position);
    const frame = get('frame');
    const glass = get('glass');
    const chute = get('chute');
    const bridge = get('bridge');
    const carriage = get('carriage');
    const stick = get('stick');
    const b1 = get('button');
    const b2 = get('button2');
    this.stickRot.copy(stick.rotation);
    this.buttonAt = [b1.position.clone(), b2.position.clone()];
    this.machine.add(cab, frame, glass, chute, bridge, carriage, stick, b1, b2);

    // the heap the problems lie on
    const mound = this.buildMound();
    this.machine.add(mound);

    // the problems: dotted once per kind and cloned (the oversized star dotted on its own)
    const kinds: Kind[] = ['lock', 'wifi', 'star', 'code', 'mouse', 'cable', 'error', 'key'];
    const templates = new Map<Kind, THREE.Mesh>();
    for (const k of kinds) templates.set(k, get(`p_${k}`));
    const bigStar = templates.get('star')!.clone();
    bigStar.name = 'p_star_big';

    const jobs: Promise<Dotted>[] = [
      dotMesh(cab, { spacing: S, albedo: 0.92, rim: 0.3, hull: 0.9 }),
      dotMesh(frame, { spacing: S, albedo: 0.92, rim: 0.3, hull: 0.9 }),
      dotMesh(glass, { spacing: S * 1.1, glass: true, haze: 0.006, twoSided: true, rim: 0, max: 50000 }),
      dotMesh(chute, { spacing: S, albedo: 0.9, rim: 0.3, hull: 0.7, twoSided: true }),
      dotMesh(bridge, { spacing: S * 0.85, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(carriage, { spacing: S * 0.85, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(stick, { spacing: S * 0.8, albedo: 0.9, rim: 0.3, hull: 0.7 }),
      dotMesh(b1, { spacing: S * 0.8, albedo: 0.9, rim: 0.3, hull: 0.7 }),
      dotMesh(b2, { spacing: S * 0.8, albedo: 0.9, rim: 0.3, hull: 0.7 }),
      dotMesh(mound, { spacing: S, albedo: 0.95, rim: 0.2, seed: 'mound' }),
      ...kinds.map((k) => dotMesh(templates.get(k)!, { spacing: (S * 0.8) / ITEM_S, albedo: 0.94, rim: 0.35, hull: 0.6, seed: k })),
      dotMesh(bigStar, { spacing: (S * 0.8) / (ITEM_S * BIG), albedo: 0.94, rim: 0.35, hull: 0.6, seed: 'bigstar' }),
    ];
    const [done, tech] = await Promise.all([Promise.all(jobs), TechObjects.create('keycap', KEYS, this.ctx.camera)]);
    for (const d of done) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.tech = tech;
    this.group.add(tech.group);

    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], spec: 0.3 });
    this.buildClaw(get('hub'), get('prong'));
    this.buildPile(templates, bigStar);
    this.buildChecks();
    this.buildBulbs(frame);
    await this.buildLabels(cab, frame);

    this.pickables = [cab, frame, stick, b1, b2, ...this.problems.map((p) => p.node), ...tech.pickables];
    this.reset('first');
  }

  // -------------------------------------------------------------------------

  private buildMound() {
    const geo = new THREE.PlaneGeometry(0.84, 0.62, 42, 31);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + 0.02;
      pos.setY(i, heap(x, z));
      pos.setZ(i, z);
      // a broken surface: more small things underneath
      const tone = 0.72 + 0.28 * Math.abs(Math.sin(x * 61 + Math.sin(z * 47) * 2) * Math.sin(z * 53 + x * 9));
      col[i * 3] = 1;
      col[i * 3 + 1] = tone;
      col[i * 3 + 2] = 1;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    mesh.name = 'mound';
    mesh.position.y = this.bedTop + 0.001;
    return mesh;
  }

  private buildClaw(hub: THREE.Mesh, prong: THREE.Mesh) {
    hub.position.set(0, 0, 0);
    hub.material = this.emerald;
    this.claw.add(hub);
    prong.position.set(0, 0, 0);
    prong.material = this.emerald;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(a) * PRONG_R, -HUB_H + 0.004, -Math.sin(a) * PRONG_R);
      pivot.rotation.order = 'YXZ';
      pivot.rotation.y = a + Math.PI;
      pivot.add(k === 0 ? prong : prong.clone());
      hub.add(pivot);
      this.pivots.push(pivot);
    }
    this.machine.add(this.claw);
    this.cable = new DotTrail(90, 2.1, 'ink');
    this.machine.add(this.cable.points);
    // a few strokes of reflection on the front glass
    this.glints = new DotTrail(160, 1.7, 'ink');
    const z = 0.348;
    const line = (ax: number, ay: number, bx: number, by: number) => [new THREE.Vector3(ax, ay, z), new THREE.Vector3(bx, by, z)];
    this.glints.set([line(-0.37, 1.33, -0.15, 1.07), line(-0.31, 1.35, -0.22, 1.24), line(0.25, 0.88, 0.38, 0.73)], 0.011);
    this.glints.draw = 1;
    this.machine.add(this.glints.points);
  }

  private buildPile(templates: Map<Kind, THREE.Mesh>, bigStar: THREE.Mesh) {
    PILE.forEach(([kind, x, z, big], i) => {
      const t = big ? bigStar : templates.get(kind)!;
      const node = t.clone(true);
      node.name = `problem:${kind}${big ? ':big' : ''}`;
      const s = ITEM_S * (big ? BIG : 1);
      node.scale.setScalar(s);
      t.geometry.computeBoundingBox();
      const b = t.geometry.boundingBox!;
      const half = ((b.max.y - b.min.y) / 2) * s;
      const hw = (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2) * s;
      const upright = UPRIGHT.includes(kind);
      const rot = upright
        ? new THREE.Euler(-0.14 + (hash(i, 1) - 0.5) * 0.16, (hash(i, 2) - 0.5) * 0.7, (hash(i, 3) - 0.5) * 0.3)
        : new THREE.Euler(0, hash(i, 2) * Math.PI * 2, 0);
      const home = new THREE.Vector3(x, this.bedTop + heap(x, z) + half * (upright ? 0.96 : 1), z);
      this.machine.add(node);
      this.problems.push({ node, kind, big: !!big, home, rot, half, hw, state: 'pile', t: 0, vy: 0, off: new THREE.Vector3(), spin0: 0, jiggle: 0 });
    });
  }

  private buildChecks() {
    const s = new THREE.Shape();
    s.moveTo(-0.052, 0.004);
    s.lineTo(-0.018, -0.034);
    s.lineTo(0.056, 0.046);
    s.lineTo(0.04, 0.062);
    s.lineTo(-0.018, -0.002);
    s.lineTo(-0.036, 0.02);
    s.lineTo(-0.052, 0.004);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
    geo.translate(0, 0, -0.011);
    for (let i = 0; i < 4; i++) {
      const node = new THREE.Mesh(geo, this.emerald);
      node.name = 'check';
      node.visible = false;
      this.machine.add(node);
      this.checks.push({ node, t: 0, on: false, from: new THREE.Vector3() });
    }
  }

  private buildBulbs(frame: THREE.Mesh) {
    const at = (frame.userData.bulbs as number[][]) ?? [];
    const geo = new THREE.SphereGeometry(0.011, 12, 8);
    for (const p of at) {
      const b = new THREE.Mesh(geo, this.emerald);
      b.position.set(p[0], p[1], p[2]);
      b.visible = false;
      this.machine.add(b);
      this.bulbs.push(b);
    }
  }

  private async buildLabels(cab: THREE.Mesh, frame: THREE.Mesh) {
    const spec = (n: number): LabelSpec => ({ text: String(n).padStart(3, '0'), sub: 'RESOLVED TODAY', subScale: 0.5, font: 'mono', weight: 500, px: 64 });
    const [label, mq] = await Promise.all([drawLabel(spec(COUNT_FROM)), drawLabel({ text: 'HELP DESK', weight: 700, px: 72 })]);
    const mat = createLabelMaterial(label.texture, false);
    const h = 0.066;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h * label.aspect, h), mat);
    plane.position.copy(this.window).sub(cab.position);
    plane.position.z += 0.003;
    plane.renderOrder = 4;
    cab.add(plane);
    this.counter = { label, mat, n: COUNT_FROM, shown: COUNT_FROM, spec };

    this.marquee = createLabelMaterial(mq.texture, false);
    const mh = 0.1;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(mh * mq.aspect, mh), this.marquee);
    const at = (frame.userData.marquee as number[]) ?? [0, 1.54, 0.386];
    sign.position.set(at[0], at[1], at[2] + 0.003).sub(frame.position);
    sign.renderOrder = 4;
    frame.add(sign);
  }

  // -------------------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  private reset(mode: EnterMode) {
    for (const p of this.problems) {
      p.state = 'pile';
      p.t = 0;
      p.vy = 0;
      p.node.visible = true;
      p.node.scale.setScalar(ITEM_S * (p.big ? BIG : 1));
    }
    for (const c of this.checks) {
      c.on = false;
      c.node.visible = false;
    }
    this.held = [];
    this.steps = [];
    this.stepT = 0;
    this.rest = 0;
    this.cycle = 0;
    this.wanted = null;
    this.shake = 0;
    this.chase = 0;
    this.flash = 0;
    this.sway.set(0, 0);
    this.swayV.set(0, 0);
    this.counter.n = COUNT_FROM;
    // parked over the chute
    Object.assign(this.cur, { x: this.chute.x, z: this.chute.z, drop: 0, open: 0, spin: 0 });
    if (mode === 'still') {
      // the finished picture: the claw open over an error window, about to take it
      const p = this.problems.find((x) => x.kind === 'error')!;
      Object.assign(this.cur, { x: p.home.x, z: p.home.z, drop: this.dropFor([p]) * 0.6, open: 0.8, spin: 0 });
      this.counter.n = COUNT_FROM + 1;
    }
    this.prev.set(this.cur.x, this.cur.z);
    this.vel.set(0, 0);
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.seq = mode === 'first' ? 0 : T.end;
    this.playing = mode === 'first';
    if (mode !== 'again' || !this.entered) this.reset(mode);
    this.entered = true;
    this.applyClaw(0);
    this.updateProblems(0);
  }

  private problemOf(o: THREE.Object3D) {
    return this.problems.find((p) => p.node === o) ?? null;
  }

  hover(o: THREE.Object3D | null) {
    this.tech.hover(o && this.tech.owns(o) ? o : null);
    const p = o ? this.problemOf(o) : null;
    this.hovered = p && p.state === 'pile' ? p : null;
  }

  pick(o: THREE.Object3D) {
    if (this.tech.owns(o)) {
      const key = this.tech.poke(o);
      if (key?.legend) this.keyPressed(key.legend);
      return;
    }
    const p = this.problemOf(o);
    if (p) {
      // the claw goes for the one you chose next
      if (p.state === 'pile') {
        this.wanted = p;
        p.jiggle = 1;
        if (!this.steps.length) this.rest = 0;
      }
      return;
    }
    if (o.name === 'button') this.press[0] = 1;
    if (o.name === 'button2') this.press[1] = 1;
    this.chase = Math.max(this.chase, 1.2);
    this.shake = Math.max(this.shake, 0.6);
  }

  /** Ctrl, Alt and Del pressed together restart the machine: lights, and every problem hops */
  private keyPressed(key: string) {
    this.keysDown = this.keysDown.filter((k) => this.clock - k.t < 2.5 && k.key !== key);
    this.keysDown.push({ key, t: this.clock });
    const all = ['Ctrl', 'Alt', 'Del'].every((k) => this.keysDown.some((d) => d.key === k));
    if (all) {
      this.keysDown = [];
      this.flash = 1.4;
      for (const p of this.problems) if (p.state === 'pile') p.jiggle = 1.4;
    }
  }

  update(dt: number) {
    if (this.playing) {
      this.seq = Math.min(T.end, this.seq + dt);
      if (this.seq >= T.end) this.playing = false;
    }
    this.clock += dt;
    if (!this.reduced && this.seq >= T.start) this.runClaw(dt);
    this.applyClaw(dt);
    this.updateProblems(dt);
    this.updateChecks(dt);
    this.updateCabinet(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------
  // planning

  private inPile(kind?: Kind | 'big') {
    return this.problems.filter((p) => p.state === 'pile' && (kind === undefined || (kind === 'big' ? p.big : p.kind === kind && !p.big)));
  }

  /** how far the hub drops to take these (its fingers stop at the floor) */
  private dropFor(ps: Problem[]) {
    const top = Math.max(...ps.map((p) => p.home.y + p.half));
    return HUB_Y - Math.max(MIN_HUB, top + HUB_H + 0.012);
  }

  /** how far open the fingers stay round something this wide */
  private gripFor(hw: number) {
    const phi = Math.max(OPEN, Math.min(CLOSED, (PRONG_R - 0.9 * hw - 0.034) / 0.18));
    return (CLOSED - phi) / (CLOSED - OPEN);
  }

  private travel(ax: number, az: number, bx: number, bz: number) {
    return 0.35 + Math.hypot(bx - ax, bz - az) * 1.35;
  }

  private plan() {
    let variant: Variant = 'normal';
    let target: Problem | null = null;
    if (this.wanted && this.wanted.state === 'pile') {
      target = this.wanted;
    } else if (this.cycle < SCRIPT.length) {
      const [want, v] = SCRIPT[this.cycle];
      const c = this.inPile(want);
      target = c[0] ?? null;
      variant = v;
    }
    this.wanted = null;
    if (!target) {
      const c = this.inPile();
      if (!c.length) {
        this.rest = 0.5;
        return;
      }
      target = c[Math.floor(Math.random() * c.length)];
      variant = 'normal';
    }
    if (this.cycle >= SCRIPT.length || variant === 'normal') {
      // the problem decides what happens to it
      if (target.big) variant = 'squeeze';
      else if (target.kind === 'cable') variant = 'tangle';
      else if (target.kind === 'lock' && Math.random() < 0.6) variant = 'slip';
      else if (variant === 'normal' && this.cycle >= SCRIPT.length && Math.random() < 0.25) variant = 'multi';
    }
    this.cycle++;
    const take = [target];
    if (variant === 'multi') {
      const next = this.inPile()
        .filter((p) => p !== target && !p.big)
        .sort((a, b) => a.home.distanceTo(target!.home) - b.home.distanceTo(target!.home))[0];
      if (next && next.home.distanceTo(target.home) < 0.24) take.push(next);
    }
    this.steps = this.cycleSteps(take, variant);
    this.stepT = 0;
  }

  private cycleSteps(take: Problem[], variant: Variant): Step[] {
    const P = take[0];
    const tx = take.reduce((a, p) => a + p.home.x, 0) / take.length;
    const tz = take.reduce((a, p) => a + p.home.z, 0) / take.length;
    const drop = this.dropFor(take);
    const hw = take.length > 1 ? Math.max(...take.map((p) => p.hw)) + take[0].home.distanceTo(take[1].home) / 2 : P.hw;
    const grip = this.gripFor(hw);
    const cx = this.chute.x;
    const cz = this.chute.z;
    const steps: Step[] = [
      { d: this.travel(this.cur.x, this.cur.z, tx, tz), to: { x: tx, z: tz } },
      { d: 0.2, to: { open: 1 }, ease: easeOut },
      { d: 0.48, to: { drop }, start: () => (this.press[0] = 1) },
      { d: 0.2, to: { open: grip }, end: () => this.grab(take) },
      { d: 0.16 },
    ];
    if (variant === 'slip') {
      steps.push(
        // halfway up, it slips out
        { d: 0.5, to: { drop: drop * 0.45 }, run: (k) => (P.jiggle = Math.max(P.jiggle, k)), end: () => this.slip(P) },
        { d: 0.55, run: (k) => (this.shake = Math.sin(k * Math.PI) * 0.8) },
        { d: 0.2, to: { open: 1 }, ease: easeOut },
        // the second attempt, and a firmer grip
        { d: 0.45, to: { drop } },
        { d: 0.2, to: { open: Math.max(0, grip - 0.12) }, end: () => this.grab([P]) },
        { d: 0.16 },
      );
    }
    if (variant === 'tangle') {
      // the cable winds round the claw as it rises, jerks, and unwinds
      steps.push(
        { d: 0.95, to: { drop: 0, spin: Math.PI * 4 } },
        { d: 0.45, run: (k) => (this.shake = Math.sin(k * Math.PI) * 1) },
        { d: 0.8, to: { spin: 0 } },
      );
    } else steps.push({ d: 0.55, to: { drop: 0 } });
    steps.push(
      { d: this.travel(tx, tz, cx, cz), to: { x: cx, z: cz } },
      { d: 0.14, to: { open: 1 }, ease: easeOut, end: () => this.release() },
      { d: 0.3, to: { open: 0 } },
    );
    if (variant === 'squeeze') {
      // it sticks in the chute: the claw comes down and pushes it through
      const top = this.chute.y + P.half * 1.55;
      const push = HUB_Y - (top + HUB_H + 0.15);
      steps.push(
        { d: 0.55 },
        { d: 0.45, to: { drop: push } },
        { d: 0.18, to: { drop: push + 0.04 }, end: () => this.pushThrough(P) },
        { d: 0.45, to: { drop: 0 } },
      );
    }
    this.rest = 0.45 + Math.random() * 0.35;
    return steps;
  }

  // -------------------------------------------------------------------------
  // the claw

  private runClaw(dt: number) {
    if (!this.steps.length) {
      this.rest -= dt;
      if (this.rest <= 0) this.plan();
      return;
    }
    const st = this.steps[0];
    if (this.stepT === 0) {
      this.from = { ...this.cur };
      st.start?.();
    }
    this.stepT += dt;
    const k = Math.min(1, this.stepT / st.d);
    const e = (st.ease ?? inOut)(k);
    if (st.to) for (const key of Object.keys(st.to) as (keyof Pose)[]) this.cur[key] = lerp(this.from[key], st.to[key]!, e);
    st.run?.(k, dt);
    if (k >= 1) {
      st.end?.();
      this.steps.shift();
      this.stepT = 0;
    }
  }

  private hubTop() {
    return HUB_Y - this.cur.drop;
  }

  private grab(ps: Problem[]) {
    const top = this.hubTop();
    for (const p of ps) {
      if (p.state !== 'pile') continue;
      p.state = 'held';
      p.t = 0;
      p.off.set(p.home.x - this.cur.x, p.home.y - top, p.home.z - this.cur.z);
      p.spin0 = this.cur.spin;
      this.held.push(p);
    }
  }

  private release() {
    this.held.forEach((p, i) => {
      p.state = 'fall';
      p.t = -i * 0.12;
      p.vy = 0;
    });
    this.held = [];
  }

  private slip(p: Problem) {
    this.held = this.held.filter((x) => x !== p);
    p.state = 'slip';
    p.t = 0;
    p.vy = 0.3;
  }

  private pushThrough(p: Problem) {
    if (p.state === 'stuck') {
      p.state = 'fall';
      p.t = 0;
      p.vy = -1.4;
      // squeezed narrow, so it doesn't catch on the rim again
      p.node.scale.x = ITEM_S * BIG * 0.7;
    }
  }

  /** where the claw is: carriage, hub, fingers, cable; the stick follows it */
  private applyClaw(dt: number) {
    const c = this.cur;
    this.node.bridge.position.x = c.x;
    this.node.carriage.position.x = c.x;
    this.node.carriage.position.z = c.z;
    // a little pendulum under the carriage
    if (dt > 0) {
      const vx = (c.x - this.prev.x) / dt;
      const vz = (c.z - this.prev.y) / dt;
      const ax = (vx - this.vel.x) / dt;
      const az = (vz - this.vel.y) / dt;
      this.vel.set(vx, vz);
      this.swayV.x += (-ax * 0.012 - this.sway.x * 55) * dt;
      this.swayV.y += (-az * 0.012 - this.sway.y * 55) * dt;
      this.swayV.multiplyScalar(Math.exp(-dt * 3.2));
      this.sway.addScaledVector(this.swayV, dt);
      this.sway.clampScalar(-0.05, 0.05);
    }
    this.prev.set(c.x, c.z);
    this.shake = Math.max(0, this.shake - dt * 0.9);
    const shake = Math.sin(this.clock * 26) * 0.012 * this.shake;
    const len = SPOOL_Y - this.hubTop();
    const sx = this.sway.x * (0.4 + len) + shake;
    const sz = this.sway.y * (0.4 + len);
    this.claw.position.set(c.x + sx, this.hubTop(), c.z + sz);
    this.claw.rotation.set(sz * 1.6, c.spin, -sx * 1.6);
    const phi = lerp(CLOSED, OPEN, c.open);
    for (const p of this.pivots) p.rotation.z = phi;
    // the cable: straight, or twisted into coils while the claw is wound round
    const twist = Math.min(1, Math.abs(c.spin) / (Math.PI * 2));
    const path: THREE.Vector3[] = [];
    const n = twist > 0.01 ? 28 : 2;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const r = 0.011 * twist * Math.sin(u * Math.PI);
      const a = u * Math.PI * 2 * (1 + 3 * twist) + c.spin;
      path.push(new THREE.Vector3(c.x + sx * u + Math.cos(a) * r, lerp(SPOOL_Y, this.hubTop() + 0.004, u), c.z + sz * u + Math.sin(a) * r));
    }
    this.cable.set([path], 0.008);
    this.cable.draw = 1;
    this.cable.fade = clamp01((this.appear - 0.7) / 0.3);
    // the joystick leans the way the claw travels
    const st = this.node.stick;
    st.rotation.copy(this.stickRot);
    st.rotation.x += Math.max(-0.35, Math.min(0.35, this.vel.y * 0.9));
    st.rotation.z += Math.max(-0.35, Math.min(0.35, -this.vel.x * 0.9));
  }

  // -------------------------------------------------------------------------
  // the problems

  private updateProblems(dt: number) {
    const ch = this.chute;
    for (const p of this.problems) {
      p.t += dt;
      p.jiggle = Math.max(0, p.jiggle - dt * 1.6);
      const n = p.node;
      const scale = ITEM_S * (p.big ? BIG : 1);
      switch (p.state) {
        case 'pile': {
          const hop = Math.sin(Math.min(1, p.jiggle) * Math.PI) * 0.03;
          const wob = (p === this.hovered ? 0.06 : 0) + p.jiggle * 0.12;
          n.position.copy(p.home);
          n.position.y += hop;
          n.rotation.copy(p.rot);
          n.rotation.z += Math.sin(this.clock * 17 + p.home.x * 9) * wob;
          n.scale.setScalar(scale);
          break;
        }
        case 'held': {
          const dSpin = this.cur.spin - p.spin0;
          V1.copy(p.off).applyAxisAngle(UP, dSpin);
          n.position.copy(this.claw.position).add(V1);
          n.rotation.copy(p.rot);
          n.rotation.y += dSpin;
          // a little swing in the claw's grip
          n.rotation.x += this.claw.rotation.x + p.jiggle * Math.sin(this.clock * 21) * 0.12;
          n.rotation.z += this.claw.rotation.z;
          break;
        }
        case 'slip': {
          // out of the claw and back onto the heap, with a bounce
          p.vy -= G * dt;
          n.position.y += p.vy * dt;
          const k = 1 - Math.exp(-dt * 7);
          n.position.x += (p.home.x - n.position.x) * k;
          n.position.z += (p.home.z - n.position.z) * k;
          n.rotation.z += dt * 3;
          if (n.position.y <= p.home.y) {
            n.position.y = p.home.y;
            if (p.vy < -0.6) p.vy = -p.vy * 0.28;
            else {
              p.state = 'pile';
              p.jiggle = 0.6;
            }
          }
          break;
        }
        case 'fall': {
          if (p.t < 0) {
            // waiting its turn in the claw's opening fingers
            break;
          }
          p.vy -= G * dt;
          n.position.y += p.vy * dt;
          const k = 1 - Math.exp(-dt * 8);
          n.position.x += (ch.x - n.position.x) * k;
          n.position.z += (ch.z - n.position.z) * k;
          n.rotation.x += dt * 2;
          // too wide for the chute: it sticks on the rim
          if (p.big && p.vy < -0.2 && n.position.y - p.half * 0.45 <= ch.y && n.scale.x > scale * 0.8) {
            p.state = 'stuck';
            p.t = 0;
            p.vy = 0;
            n.position.y = ch.y + p.half * 0.45;
            break;
          }
          if (n.position.y + p.half < ch.y - 0.03) {
            p.state = 'gone';
            p.t = 0;
            n.visible = false;
            this.spawnCheck();
          }
          break;
        }
        case 'stuck': {
          // it wobbles and squeezes; the claw comes to push (or it gets through on its own)
          const k = clamp01(p.t / 0.9);
          const w = Math.sin(p.t * 24) * 0.04 * (1 - k * 0.5);
          n.scale.set(scale * (1 - 0.16 * k + w), scale * (1 + 0.1 * k - w), scale);
          if (p.t > 3) this.pushThrough(p);
          break;
        }
        case 'gone': {
          // a new problem drops in where it was
          if (p.t > 1.5) {
            p.state = 'drop';
            p.t = 0;
            p.vy = 0;
            n.visible = true;
            n.position.set(p.home.x, 1.3, p.home.z);
            n.scale.setScalar(0.01);
            n.rotation.copy(p.rot);
          }
          break;
        }
        case 'drop': {
          p.vy -= G * dt;
          n.position.y += p.vy * dt;
          n.rotation.y += dt * 2;
          n.scale.setScalar(scale * Math.max(0.01, backOut(Math.min(1, p.t / 0.25), 2)));
          if (n.position.y <= p.home.y) {
            n.position.y = p.home.y;
            if (p.vy < -0.7) p.vy = -p.vy * 0.3;
            else {
              p.state = 'pile';
              p.jiggle = 0.5;
            }
          }
          break;
        }
      }
      if (p.state === 'fall' && p.big) {
        // squeezed through: it narrows as it goes
        n.scale.x = Math.min(n.scale.x, scale);
      }
    }
  }

  // -------------------------------------------------------------------------
  // check marks, the counter and the lights

  private spawnCheck() {
    const c = this.checks.find((x) => !x.on);
    if (!c) {
      this.count();
      return;
    }
    c.on = true;
    c.t = -0.22;
  }

  private count() {
    this.counter.n += 1;
    if (this.counter.n === 50) this.flash = 1.4;
    else this.chase = Math.max(this.chase, 1.1);
  }

  private updateChecks(dt: number) {
    const door = this.door;
    const win = this.window;
    for (const c of this.checks) {
      if (!c.on) continue;
      c.t += dt;
      const n = c.node;
      n.visible = c.t >= 0 && this.appear > 0.6;
      if (c.t < 0) continue;
      if (c.t < 0.32) {
        // out through the prize door
        const k = c.t / 0.32;
        n.position.set(door.x, door.y + 0.05 * easeOut(k), door.z + 0.13 * easeOut(k));
        n.scale.setScalar(Math.max(0.01, backOut(k, 2)));
        n.rotation.set(0, (1 - easeOut(k)) * Math.PI * 2, 0);
        c.from.copy(n.position);
      } else if (c.t < 0.5) {
        n.position.y = c.from.y + Math.sin(((c.t - 0.32) / 0.18) * Math.PI) * 0.015;
      } else if (c.t < 0.98) {
        // and into the counter
        const k = smooth((c.t - 0.5) / 0.48);
        const a = c.from;
        V1.set(win.x, win.y, win.z + 0.01);
        V2.set((a.x + V1.x) / 2, Math.max(a.y, V1.y) + 0.2, (a.z + V1.z) / 2 + 0.08);
        const u = 1 - k;
        n.position.set(
          u * u * a.x + 2 * u * k * V2.x + k * k * V1.x,
          u * u * a.y + 2 * u * k * V2.y + k * k * V1.y,
          u * u * a.z + 2 * u * k * V2.z + k * k * V1.z,
        );
        n.scale.setScalar(1 - 0.75 * k);
        n.rotation.set(0, 0, Math.sin(k * Math.PI) * 0.4);
      } else {
        c.on = false;
        n.visible = false;
        this.count();
      }
    }
  }

  private updateCabinet(dt: number) {
    this.chase = Math.max(0, this.chase - dt);
    this.flash = Math.max(0, this.flash - dt);
    const lit = this.appear > 0.8;
    const step = Math.floor(this.clock * 16);
    this.bulbs.forEach((b, i) => {
      const j = i % 16;
      const on = this.flash > 0 ? Math.floor(this.flash * 7) % 2 === 0 : this.chase > 0 && (j + step) % 4 === 0;
      b.visible = lit && on;
    });
    // the buttons go in and come back
    for (let i = 0; i < 2; i++) {
      this.press[i] = Math.max(0, this.press[i] - dt * 4);
      const b = this.node[i === 0 ? 'button' : 'button2'];
      const k = Math.sin(this.press[i] * Math.PI) * 0.01;
      b.position.copy(this.buttonAt[i]);
      b.position.y -= k * Math.cos(this.stickRot.x);
      b.position.z -= k * Math.sin(this.stickRot.x);
    }
    if (this.counter.n !== this.counter.shown) {
      this.counter.shown = this.counter.n;
      paintLabel(this.counter.spec(this.counter.n % 1000), null, this.counter.label);
    }
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    for (const d of this.parts) {
      d.material.uniforms.uAppear.value = appear;
      d.material.uniforms.uScatter.value = scatter;
      if (d.paper) d.paper.visible = appear > 0.9;
      // through the material: the problems are clones and share it
      if (d.hull) (d.hull.material as THREE.Material).visible = appear > 0.95;
    }
    this.tech.setPresence(appear);
    this.claw.visible = appear > 0.75;
    const on = clamp01((appear - 0.6) / 0.4);
    this.counter.mat.uniforms.uOpacity.value = on;
    this.marquee.uniforms.uOpacity.value = on;
    this.glints.fade = on * 0.5;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    sh[0].set(AT.x, AT.z + 0.04, 0.62 * MS, 0.55 * strength);
    sh[1].set(AT.x, AT.z + 0.5, 0.3, 0.2 * strength);
    sh[2].set(0, 0, 0.01, 0);
    sh[3].set(0, 0, 0.01, 0);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.counter.label.texture.dispose();
    this.marquee.uniforms.uMap.value.dispose();
    this.cable.dispose();
    this.glints.dispose();
    this.tech.dispose();
  }
}
