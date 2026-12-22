import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS } from '../type';
import { backOut, clamp01, easeIn, smooth, win } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { createLabelMaterial, drawLabel, paintLabel, type Label, type LabelMaterial, type LabelSpec } from '../label';
import { DotTrail } from '../annotate';
import type { CameraPose } from './legacy';
import type { EnterMode, SceneContext, StageScene } from './legacy';

/**
 * Kal-Polymers: a miniature recycling line that feeds a dashboard.
 *
 * Flakes, caps, preforms and crushed bottles drop from a hopper and ride a
 * conveyor to a crate. A camera on a two-link arm follows each one through
 * the inspection point: a green box draws round it, a cone of light falls
 * on it, and the counter turns over as it passes. Every so often a steel nut
 * comes down the line: the camera refocuses, the box becomes an inspection
 * frame, and the nut is tagged for review. (The inspection model was a
 * prototype: nothing is pushed off the line.)
 *
 * At the end of the line nine small factories, one per production line,
 * stand on a dashboard and rise on growing bars; a line graph draws itself
 * through the air behind them.
 */

export const T = {
  armIn: 0.45,
  armReady: 1.3,
  bars: 1.35,
  graph: 2.0,
  flag: 3.5,
  end: 5.5,
} as const;

const SPEED = 0.17;
const SPAWN = 0.86;
const LIFT = 0.52; // camera wrist above the belt
/** the nine lines' bars (scene units; the towers are built this tall and squashed below it) */
const HEIGHTS = [0.22, 0.34, 0.18, 0.4, 0.3, 0.46, 0.26, 0.38, 0.32];
const TOWER = 0.56;
const GRAPH = [0.18, 0.24, 0.2, 0.3, 0.34, 0.31, 0.42, 0.47, 0.44, 0.55, 0.6, 0.66];

const TECH: Placement[] = [
  { id: 'python', at: [-1.28, 1.42, -0.35], tilt: 0.05 },
  { id: 'flask', at: [-0.62, 1.66, -0.62], tilt: -0.04 },
  { id: 'react', at: [0.38, 1.74, -0.7], tilt: 0.04 },
  { id: 'postgresql', at: [1.5, 1.5, -0.3], tilt: -0.05 },
  { id: 'pytorch', at: [-1.32, 1.12, 0.3], tilt: -0.04 },
  { id: 'pandas', at: [1.62, 0.72, 0.38], tilt: 0.05 },
];

// a little higher than the other stops: the belt's top and the grid of towers read from above
const POSE_WIDE: CameraPose = { target: [0.02, 0.7, 0], az: 0, el: 15, fov: 26, fit: [3.3, 2.0], frac: [0.6, 0.86], shift: [0.26, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.02, 0.7, 0], az: 0, el: 16, fov: 32, fit: [3.4, 2.4], frac: [0.98, 0.42], shift: [0, 0.4] };
/** things on the belt are drawn larger than life */
const ITEM_S = 1.5;

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();

interface Item {
  node: THREE.Object3D;
  kind: string;
  bad: boolean;
  s: number;
  /** time since it left the hopper */
  age: number;
  /** time since it left the belt's end (-1 while on the belt) */
  fall: number;
  yaw: number;
  half: THREE.Vector3;
  counted: boolean;
  alive: boolean;
}

type Detail = { kind: number; t: number };

export async function createKal(ctx: SceneContext): Promise<StageScene> {
  const s = new KalScene(ctx);
  await s.build();
  return s;
}

class KalScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private node: Record<string, THREE.Mesh> = {};
  private start = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private len = 1;
  private top = 0.42;
  private cleat = 0.12;
  private cleatBase = new THREE.Vector3();
  private binAt = new THREE.Vector3();
  private sInsp = 0.9;

  // the arm
  private shoulder = new THREE.Vector3();
  private l1 = 0.5;
  private l2 = 0.44;
  private yawG = new THREE.Group();
  private elbowG = new THREE.Group();
  private wristG = new THREE.Group();
  private aim = new THREE.Vector3();
  private aimReady = false;
  private lensBase = new THREE.Vector3();
  private cone!: DotTrail;

  // the line
  private templates = new Map<string, THREE.Mesh>();
  private items: Item[] = [];
  private nut!: Item;
  private spawnT = 0;
  private nextBad = 12;
  private target: Item | null = null;
  private targetT = 0;
  private box!: DotTrail;
  private boxFade = 0;
  private flag!: { group: THREE.Group; mat: LabelMaterial; body: THREE.Mesh; lead: DotTrail };
  private flagK = 0;

  // the dashboard
  private bars: { mesh: THREE.Mesh; factory: THREE.Object3D; at: THREE.Vector3; h: number; bump: number; hop: number }[] = [];
  private plotTop = 0.152;
  private lamp!: THREE.Mesh;
  private lampK = 0;
  private graph!: DotTrail;
  private axis!: DotTrail;
  private graphAt = new THREE.Vector3();
  private counter!: { label: Label; mat: LabelMaterial; n: number; shown: number; spec: (n: number) => LabelSpec };
  private emerald!: THREE.ShaderMaterial;

  private tech!: TechObjects;
  private sticker?: THREE.Texture;
  seq: number = T.end;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private detail: Detail | null = null;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing;
    const gltf = await loadGLB('/models/stage/kal.glb');
    const m = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = m.get(n);
      if (!x) throw new Error(`kal.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:kal';

    // the conveyor
    const frame = get('frame');
    const u = frame.userData as Record<string, number[] | number>;
    this.start.fromArray(u.belt_start as number[]);
    this.dir.fromArray(u.belt_dir as number[]).normalize();
    this.len = u.belt_len as number;
    this.top = u.belt_top as number;
    this.cleat = u.cleat as number;
    this.binAt.fromArray(u.bin as number[]);
    this.sInsp = this.len * 0.52;
    for (const n of ['frame', 'belt', 'cleats', 'hopper', 'bin']) this.group.add(get(n));
    this.cleatBase.copy(this.node.cleats.position);

    // the arm: pillar, then joints as groups so each link turns about its own joint
    const pillar = get('pillar');
    const pu = pillar.userData as Record<string, number[] | number>;
    this.shoulder.fromArray(pu.shoulder as number[]);
    this.l1 = pu.l1 as number;
    this.l2 = pu.l2 as number;
    this.group.add(pillar);
    const arm1 = get('arm1');
    const arm2 = get('arm2');
    const cam = get('cam');
    const lens = get('lens');
    this.lensBase.copy(lens.position).sub(cam.position);
    arm1.position.set(0, 0, 0);
    arm2.position.set(0, 0, 0);
    cam.position.set(0, 0, 0);
    lens.position.copy(this.lensBase);
    this.yawG.position.copy(this.shoulder);
    this.yawG.add(arm1);
    this.elbowG.position.set(this.l1, 0, 0);
    arm1.add(this.elbowG);
    this.elbowG.add(arm2);
    this.wristG.position.set(this.l2, 0, 0);
    arm2.add(this.wristG);
    this.wristG.add(cam);
    cam.add(lens);
    this.group.add(this.yawG);

    // the dashboard and the counter
    const platform = get('platform');
    const counter = get('counter');
    // the counter stands beside the belt, after the inspection point, facing the viewer
    const side = new THREE.Vector3(-this.dir.z, 0, this.dir.x);
    if (side.z < 0) side.negate();
    this.beltPoint(this.len * 0.8, counter.position).addScaledVector(side, 0.3);
    counter.position.y = 0;
    counter.rotation.y = -0.18;
    this.group.add(platform, counter);
    const factory = get('factory');

    // things on the belt: dotted once, cloned
    const kinds = ['item_cap', 'item_flake', 'item_bottle', 'item_preform', 'item_nut'];
    for (const k of kinds) this.templates.set(k, get(k));

    const jobs: Promise<Dotted>[] = [
      dotMesh(frame, { spacing: S, albedo: 0.9, rim: 0.3, hull: 0.9 }),
      dotMesh(this.node.belt, { spacing: S, albedo: 0.85, rim: 0.2, hull: 0.6 }),
      dotMesh(this.node.cleats, { spacing: S * 0.8, albedo: 0.9, rim: 0.2 }),
      dotMesh(this.node.hopper, { spacing: S, albedo: 0.88, rim: 0.3, hull: 0.8, twoSided: true }),
      dotMesh(this.node.bin, { spacing: S, albedo: 0.88, rim: 0.3, hull: 0.8 }),
      dotMesh(pillar, { spacing: S, albedo: 0.9, rim: 0.3, hull: 0.9 }),
      dotMesh(arm1, { spacing: S * 0.85, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(arm2, { spacing: S * 0.85, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(cam, { spacing: S * 0.8, albedo: 0.86, rim: 0.3, hull: 0.9 }),
      dotMesh(lens, { spacing: S * 0.7, albedo: 0.86, rim: 0.3, hull: 0.8 }),
      dotMesh(platform, { spacing: S, albedo: 0.9, rim: 0.3, hull: 0.9 }),
      dotMesh(counter, { spacing: S * 0.85, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(factory, { spacing: S * 0.8, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      ...kinds.map((k) => dotMesh(this.templates.get(k)!, { spacing: (S * 0.8) / ITEM_S, albedo: k === 'item_nut' ? 0.6 : 0.95, rim: 0.4, hull: 0.6, seed: k })),
    ];
    const [done, tech] = await Promise.all([Promise.all(jobs), TechObjects.create('tag', TECH, this.ctx.camera)]);
    for (const d of done) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.tech = tech;
    this.group.add(tech.group);

    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], spec: 0.3 });
    this.buildLine();
    await this.buildDashboard(platform, factory);
    this.buildAnnotations(cam);
    await Promise.all([this.buildCounter(counter), this.buildFlag(), this.buildSticker(cam)]);

    this.pickables = [cam, lens, counter, platform, ...this.bars.map((b) => b.mesh), ...tech.pickables];
    this.reset(true);
  }

  // -------------------------------------------------------------------------

  private buildLine() {
    const kinds = ['item_cap', 'item_flake', 'item_preform', 'item_flake', 'item_bottle', 'item_cap', 'item_flake', 'item_preform', 'item_cap', 'item_flake', 'item_bottle', 'item_flake', 'item_cap', 'item_preform'];
    const make = (kind: string, bad: boolean): Item => {
      const t = this.templates.get(kind)!;
      const node = t.clone(true);
      node.position.set(0, 0, 0);
      node.scale.setScalar(ITEM_S);
      node.visible = false;
      this.group.add(node);
      t.geometry.computeBoundingBox();
      const b = t.geometry.boundingBox!;
      const half = new THREE.Vector3().subVectors(b.max, b.min).multiplyScalar(0.5 * ITEM_S);
      return { node, kind, bad, s: 0, age: 0, fall: -1, yaw: 0, half, counted: false, alive: false };
    };
    this.items = kinds.map((k) => make(k, false));
    this.nut = make('item_nut', true);
    this.items.push(this.nut);
  }

  private async buildDashboard(platform: THREE.Mesh, factory: THREE.Mesh) {
    const pu = platform.userData as Record<string, number[][] | number>;
    const plots = pu.plots as number[][];
    this.plotTop = pu.top as number;
    const lamps = pu.lamps as number[][];
    // a tower of floors under each factory: dotted like the rest, banded where the windows run
    const side = 0.115;
    const geo = new THREE.BoxGeometry(side, TOWER, side, 3, 40, 3);
    geo.translate(0, TOWER / 2, 0);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const band = Math.abs(((y + 0.5) % 0.056) - 0.028) < 0.009 ? 0.45 : 1;
      col[i * 3] = 1;
      col[i * 3 + 1] = band;
      col[i * 3 + 2] = 1;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tower = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    tower.name = 'tower';
    const td = await dotMesh(tower, { spacing: this.ctx.spacing * 0.9, albedo: 0.9, rim: 0.35, hull: 0.8, seed: 'tower' });
    this.parts.push(td);
    this.points += td.count;
    plots.forEach((p, i) => {
      const mesh = i === 0 ? tower : (tower.clone(true) as THREE.Mesh);
      mesh.name = `bar${i}`;
      const at = new THREE.Vector3(p[0], p[1], p[2]);
      mesh.position.copy(at);
      mesh.scale.y = 0.001;
      const f = i === 0 ? factory : factory.clone(true);
      f.position.copy(at);
      f.scale.setScalar(0.78);
      f.rotation.y = (i % 3) * 0.5 - 0.5;
      this.group.add(mesh, f);
      this.bars.push({ mesh, factory: f, at, h: 0, bump: 0, hop: 0 });
    });
    // the lamp of the line under the camera
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.017, 16, 10), this.emerald);
    const l = lamps[4];
    this.lamp.position.set(l[0], l[1], l[2] + 0.004);
    this.group.add(this.lamp);
    // the graph floats behind the grid
    const c = plots[4];
    this.graphAt.set(c[0], 1.02, c[2] - 0.5);
    this.graph = new DotTrail(260, 2.4, 'ink');
    this.axis = new DotTrail(160, 1.8, 'ink');
    this.group.add(this.graph.points, this.axis.points);
    const gx = this.graphAt.x;
    const gy = this.graphAt.y;
    const gz = this.graphAt.z;
    this.axis.set(
      [
        [new THREE.Vector3(gx - 0.46, gy + 0.62, gz), new THREE.Vector3(gx - 0.46, gy - 0.04, gz), new THREE.Vector3(gx + 0.48, gy - 0.04, gz)],
      ],
      0.016,
    );
  }

  private buildAnnotations(cam: THREE.Mesh) {
    this.box = new DotTrail(360, 2.2);
    this.group.add(this.box.points);
    // a cone of light from the ring light down to the belt, in the camera's frame
    this.cone = new DotTrail(420, 1.7);
    const pts: THREE.Vector3[][] = [];
    const apex = -0.4;
    const bottom = -LIFT + 0.01;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      pts.push([new THREE.Vector3(Math.cos(a) * 0.05, apex, Math.sin(a) * 0.05), new THREE.Vector3(Math.cos(a) * 0.13, bottom, Math.sin(a) * 0.13)]);
    }
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      ring.push(new THREE.Vector3(Math.cos(a) * 0.13, bottom, Math.sin(a) * 0.13));
    }
    pts.push(ring);
    this.cone.set(pts, 0.02);
    this.cone.draw = 1;
    this.cone.fade = 0;
    cam.add(this.cone.points);
  }

  private async buildCounter(counter: THREE.Mesh) {
    const spec = (n: number): LabelSpec => ({ text: String(n).padStart(5, '0'), sub: 'INSPECTED', subScale: 0.5, font: 'mono', weight: 500, px: 64 });
    const label = await drawLabel(spec(1280));
    const mat = createLabelMaterial(label.texture, false);
    const h = 0.06;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h * label.aspect, h), mat);
    const w = (counter.userData.window as number[]) ?? [0, 0.36, 0.049];
    plane.position.set(w[0], w[1], w[2] + 0.004);
    plane.renderOrder = 4;
    counter.add(plane);
    this.counter = { label, mat, n: 1280, shown: 1280, spec };
  }

  private async buildFlag() {
    const label = await drawLabel({ text: 'Contaminant', sub: 'FLAGGED FOR REVIEW', subScale: 0.5, layout: 'stack', px: 56 });
    const mat = createLabelMaterial(label.texture, true);
    const h = 0.15;
    const w = h * label.aspect;
    const body = new THREE.Mesh(
      new THREE.ExtrudeGeometry(
        (() => {
          const s = new THREE.Shape();
          const x = w / 2 + 0.02;
          const y = h / 2 + 0.014;
          s.moveTo(-x + 0.03, -y);
          s.lineTo(x, -y);
          s.lineTo(x, y);
          s.lineTo(-x + 0.03, y);
          s.lineTo(-x, y - 0.03);
          s.lineTo(-x, -y + 0.03);
          s.lineTo(-x + 0.03, -y);
          return s;
        })(),
        { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 },
      ),
      this.emerald,
    );
    body.geometry.translate(0, 0, -0.008);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    plane.position.z = 0.0145;
    plane.renderOrder = 4;
    const group = new THREE.Group();
    group.add(body, plane);
    group.visible = false;
    const lead = new DotTrail(80, 2);
    this.group.add(group, lead.points);
    this.flag = { group, mat, body, lead };
  }

  /** the camera is a prototype, and says so */
  private async buildSticker(cam: THREE.Mesh) {
    const label = await drawLabel({ text: 'PROTOTYPE', font: 'mono', weight: 500, px: 48 });
    this.sticker = label.texture;
    const mat = createLabelMaterial(label.texture, false);
    const h = 0.03;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h * label.aspect, h), mat);
    plane.position.set(0, -0.182, 0.077);
    plane.renderOrder = 4;
    cam.add(plane);
  }

  // -------------------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  /** the line already running: items spread along the belt */
  private reset(first: boolean) {
    for (const it of this.items) {
      it.alive = false;
      it.node.visible = false;
    }
    for (let s = 0.18; s < this.len - 0.05; s += SPEED * SPAWN) {
      const it = this.items.find((x) => !x.alive && !x.bad);
      if (!it) break;
      this.launch(it, s);
      it.age = 2;
    }
    // the first visit meets a contaminant a few seconds in
    if (first) {
      const s = this.sInsp - SPEED * (T.flag - 0.2);
      const near = this.items.filter((x) => x.alive && !x.bad).sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0];
      if (near) {
        near.alive = false;
        near.node.visible = false;
      }
      this.launch(this.nut, s);
      this.nut.age = 2;
    }
    this.nextBad = first ? 14 : 6 + Math.random() * 4;
    this.spawnT = 0;
    this.target = null;
    this.flagK = 0;
  }

  private launch(it: Item, s: number) {
    it.alive = true;
    it.s = s;
    it.age = 0;
    it.fall = -1;
    it.counted = s > this.sInsp;
    it.yaw = Math.random() * Math.PI * 2;
    it.node.visible = true;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.seq = mode === 'first' ? 0 : T.end;
    this.playing = mode === 'first';
    this.detail = null;
    this.aimReady = false;
    this.reset(mode === 'first');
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
    const bar = this.bars.find((b) => b.mesh === o);
    if (bar) {
      bar.hop = 1;
      return;
    }
    if (o.name === 'counter') {
      this.counter.n += 1;
      return;
    }
    if (!this.detail) this.detail = { kind: 0, t: 0 };
  }

  update(dt: number) {
    if (this.playing) {
      this.seq = Math.min(T.end, this.seq + dt);
      if (this.seq >= T.end) this.playing = false;
    }
    this.clock += dt;
    if (this.detail) {
      this.detail.t += dt;
      if (this.detail.t > 1.6) this.detail = null;
    }
    this.apply(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------

  private beltPoint(s: number, out: THREE.Vector3) {
    return out.copy(this.start).addScaledVector(this.dir, s);
  }

  private apply(dt: number) {
    const s = this.seq;
    const run = this.reduced ? 0.35 : 1;
    const step = dt * run;

    // the belt: cleats slide, items ride, drop off the end into the crate
    const off = (this.clock * SPEED * run) % this.cleat;
    this.node.cleats.position.copy(this.cleatBase).addScaledVector(this.dir, off);
    this.spawnT += step;
    if (this.spawnT >= SPAWN) {
      this.spawnT -= SPAWN;
      this.nextBad -= SPAWN;
      const wantBad = this.nextBad <= 0 && !this.nut.alive;
      const it = wantBad ? this.nut : this.items.find((x) => !x.alive && !x.bad);
      if (it) {
        this.launch(it, 0.14);
        if (wantBad) this.nextBad = 11 + Math.random() * 5;
      }
    }
    for (const it of this.items) {
      if (!it.alive) continue;
      it.age += step;
      if (it.fall < 0) {
        it.s += SPEED * step;
        if (it.s >= this.len + 0.02) it.fall = 0;
      } else it.fall += step;
      this.beltPoint(Math.min(it.s, this.len + 0.02), V1);
      let y = this.top + 0.002;
      // falling from the hopper's mouth
      const drop = 1 - easeIn(clamp01(it.age / 0.28));
      y += drop * 0.12;
      if (it.fall >= 0) {
        V1.addScaledVector(this.dir, it.fall * SPEED * 1.4);
        y -= 2.6 * it.fall * it.fall;
        if (y < this.binAt.y + 0.14) {
          it.alive = false;
          it.node.visible = false;
          continue;
        }
      }
      it.node.position.set(V1.x, y, V1.z);
      it.node.rotation.set(it.fall >= 0 ? it.fall * 5 : 0, it.yaw, it.fall >= 0 ? it.fall * 3 : 0);
      if (!it.counted && it.s >= this.sInsp) {
        it.counted = true;
        if (this.appear > 0.5) {
          this.counter.n += 1;
          this.lampK = 1;
          this.bars[4].bump = Math.min(0.12, this.bars[4].bump + 0.04);
        }
      }
    }

    // the camera follows the next thing through the inspection point
    const prev = this.target;
    let tgt: Item | null = null;
    for (const it of this.items) {
      if (!it.alive || it.fall >= 0) continue;
      if (it.s > this.sInsp - 0.34 && it.s < this.sInsp + 0.1) {
        if (!tgt || it.s > tgt.s) tgt = it;
      }
    }
    if (tgt !== prev) {
      this.target = tgt;
      this.targetT = 0;
    } else this.targetT += step;
    const want = tgt ? V2.copy(tgt.node.position) : this.beltPoint(this.sInsp - 0.12, V2);
    want.y = this.top + LIFT;
    // before the arm is ready it waits folded above its column
    const ready = smooth(win(s, T.armIn, T.armReady));
    const park = V3.copy(this.shoulder).add(V1.set(0.22, 0.02, 0.3));
    want.lerpVectors(park, want, ready);
    if (!this.aimReady) {
      this.aim.copy(want);
      this.aimReady = true;
    } else this.aim.lerp(want, 1 - Math.exp(-dt * 7));
    this.solveArm(this.aim);

    // focus: the lens hunts a little on each new target, and a lot for the contaminant
    const bad = !!tgt?.bad;
    const hunt = Math.exp(-this.targetT * 4) * (tgt ? 1 : 0);
    let focus = 0.012 * hunt * Math.sin(this.targetT * 18);
    if (bad) focus += 0.026 * smooth(clamp01(this.targetT / 0.4));
    if (this.detail) focus += 0.03 * Math.sin(Math.PI * win(this.detail.t, 0, 1.2));
    this.node.lens.position.copy(this.lensBase);
    this.node.lens.position.y -= focus;
    this.node.lens.rotation.y = focus * 40;

    // the green box round the target (an inspection frame for the contaminant)
    const inZone = tgt ? smooth(clamp01(this.targetT / 0.25)) : 0;
    this.boxFade += ((tgt ? 1 : 0) - this.boxFade) * (1 - Math.exp(-dt * 8));
    if (tgt) this.boxAround(tgt, bad);
    this.box.draw = inZone;
    this.box.fade = this.boxFade * clamp01((this.appear - 0.6) / 0.4);
    this.cone.fade = this.boxFade * (bad ? 0.85 : 0.45) * clamp01((this.appear - 0.6) / 0.4);

    // the flag rides with the nut once it has been seen
    const n = this.nut;
    if (n.alive && n.s > this.sInsp - 0.2) this.flagK = Math.min(1, this.flagK + dt * 3);
    else if (!n.alive) this.flagK = Math.max(0, this.flagK - dt * 3);
    const fk = this.flagK * clamp01((this.appear - 0.6) / 0.4);
    this.flag.group.visible = fk > 0.01;
    this.flag.lead.fade = fk;
    if (fk > 0.01) {
      const p = n.node.position;
      const g = this.flag.group;
      g.position.set(p.x - 0.12, p.y + 0.3 + 0.02 * Math.sin(this.clock * 2), p.z + 0.12);
      const cam = this.ctx.camera.position;
      g.rotation.set(0, Math.atan2(cam.x - g.position.x, cam.z - g.position.z), 0.04 * Math.sin(this.clock * 1.6));
      g.scale.setScalar(backOut(fk, 2.2));
      this.flag.lead.set([[V1.set(p.x, p.y + 0.04, p.z), V2.set(g.position.x + 0.02, g.position.y - 0.07, g.position.z)]], 0.012);
      this.flag.lead.draw = fk;
    }

    // the dashboard: bars lift their factories, the line's lamp blinks with the counter
    this.lampK = Math.max(0, this.lampK - dt * 2.5);
    this.lamp.scale.setScalar(0.8 + 0.5 * this.lampK);
    this.bars.forEach((b, i) => {
      const k = backOut(win(s, T.bars + i * 0.1, T.bars + i * 0.1 + 0.7), 1.6);
      const live = this.reduced ? 0 : 0.025 * Math.sin(this.clock * 0.7 + i * 1.3);
      b.bump *= Math.exp(-dt * 0.35);
      b.hop = Math.max(0, b.hop - dt * 1.6);
      const hop = Math.sin(b.hop * Math.PI) * 0.06;
      b.h = Math.max(0.001, k * (HEIGHTS[i] + live) + b.bump);
      b.mesh.scale.y = b.h / TOWER;
      b.mesh.visible = b.h > 0.004;
      b.factory.position.set(b.at.x, b.at.y + b.h + hop, b.at.z);
    });

    // the graph draws itself through the air, then keeps moving
    const gd = smooth(win(s, T.graph, T.graph + 1.4));
    const ax = smooth(win(s, T.graph - 0.3, T.graph + 0.3));
    const pts: THREE.Vector3[] = [];
    const gx = this.graphAt.x;
    const gy = this.graphAt.y;
    const gz = this.graphAt.z;
    for (let i = 0; i < GRAPH.length; i++) {
      const v = GRAPH[i] + (this.reduced ? 0 : 0.03 * Math.sin(this.clock * 0.55 + i * 0.9));
      pts.push(new THREE.Vector3(gx - 0.42 + (i * 0.86) / (GRAPH.length - 1), gy + v * 0.85, gz + 0.06 * Math.sin(i * 0.8)));
    }
    const smoothPts = new THREE.CatmullRomCurve3(pts).getPoints(60);
    this.graph.set([smoothPts], 0.011);
    this.graph.draw = gd;
    this.graph.fade = clamp01((this.appear - 0.5) / 0.5);
    this.axis.draw = ax;
    this.axis.fade = clamp01((this.appear - 0.5) / 0.5) * 0.7;

    // the counter
    if (this.counter.n !== this.counter.shown) {
      this.counter.shown = this.counter.n;
      paintLabel(this.counter.spec(this.counter.n % 100000), null, this.counter.label);
    }
  }

  /** two-link arm: yaw toward the target, then the elbow up; the wrist keeps the camera level */
  private solveArm(t: THREE.Vector3) {
    const sh = this.shoulder;
    const dx = t.x - sh.x;
    const dz = t.z - sh.z;
    const dy = t.y - sh.y;
    const r = Math.hypot(dx, dz);
    const l1 = this.l1;
    const l2 = this.l2;
    const D = Math.min(l1 + l2 - 0.002, Math.max(Math.abs(l1 - l2) + 0.002, Math.hypot(r, dy)));
    const a0 = Math.atan2(dy, r);
    const a1 = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))));
    const inner = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2))));
    const sa = a0 + a1;
    const el = -(Math.PI - inner);
    this.yawG.rotation.y = Math.atan2(-dz, dx);
    this.node.arm1.rotation.z = sa;
    this.elbowG.rotation.z = el;
    this.wristG.rotation.z = -(sa + el);
  }

  /** the box (or for the contaminant, an inspection frame of corner brackets) round an item */
  private boxAround(it: Item, bracket: boolean) {
    const p = it.node.position;
    const m = 0.018;
    const hx = Math.max(it.half.x, it.half.z) + m;
    const hz = hx;
    const y0 = p.y - 0.004;
    const y1 = p.y + it.half.y * 2 + m + 0.01;
    const c = Math.cos(it.yaw);
    const sn = Math.sin(it.yaw);
    const corner = (sx: number, sz: number, y: number) => new THREE.Vector3(p.x + (sx * hx * c + sz * hz * sn), y, p.z + (-sx * hx * sn + sz * hz * c));
    const paths: THREE.Vector3[][] = [];
    const sq = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    if (!bracket) {
      for (const y of [y0, y1]) paths.push([...sq.map(([a, b]) => corner(a, b, y)), corner(-1, -1, y)]);
      for (const [a, b] of sq) paths.push([corner(a, b, y0), corner(a, b, y1)]);
    } else {
      // corner brackets, larger and taller than the box: a different kind of mark
      const k = 0.35;
      const grow = 1.35;
      const cb = (sx: number, sz: number, y: number) => corner(sx * grow, sz * grow, y);
      const yy0 = y0;
      const yy1 = y1 + 0.05;
      for (const [a, b] of sq) {
        for (const y of [yy0, yy1]) {
          const o = cb(a, b, y);
          paths.push([cb(a * (1 - k), b, y), o, cb(a, b * (1 - k), y)]);
          const ydir = y === yy0 ? 1 : -1;
          paths.push([o, o.clone().setY(y + ydir * (yy1 - yy0) * k)]);
        }
      }
    }
    this.box.set(paths, 0.0085);
  }

  // -------------------------------------------------------------------------

  private setAppear(d: Dotted, appear: number, scatter: number) {
    d.material.uniforms.uAppear.value = appear;
    d.material.uniforms.uScatter.value = scatter;
    if (d.paper) d.paper.visible = appear > 0.9;
    // through the material: the belt's items are clones and share it
    if (d.hull) (d.hull.material as THREE.Material).visible = appear > 0.95;
  }

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    for (const d of this.parts) this.setAppear(d, appear, scatter);
    this.tech.setPresence(appear);
    this.lamp.visible = appear > 0.75;
    this.counter.mat.uniforms.uOpacity.value = clamp01((appear - 0.6) / 0.4);
    this.flag.mat.uniforms.uOpacity.value = clamp01((appear - 0.6) / 0.4);
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const at = (s: number) => this.beltPoint(s, V1);
    const a = at(this.len * 0.28);
    sh[0].set(a.x, a.z, 0.5, 0.42 * strength);
    const b = at(this.len * 0.74);
    sh[1].set(b.x, b.z, 0.5, 0.42 * strength);
    const p = this.node.platform.position;
    sh[2].set(p.x, p.z, 0.55, 0.6 * strength);
    sh[3].set(this.shoulder.x, this.shoulder.z, 0.14, 0.5 * strength);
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
    this.flag.mat.uniforms.uMap.value.dispose();
    this.sticker?.dispose();
    for (const t of [this.box, this.cone, this.graph, this.axis, this.flag.lead]) t.dispose();
    this.tech.dispose();
  }
}
