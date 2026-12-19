import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial, type StippleMaterial } from '../stipple/materials';
import { Particles } from '../stipple/fx';
import { Spring } from '../../motion/spring';
import { ENV, PALETTE } from '../palette';
import { PLINTH_SHADOWS } from '../type';
import { backOut, clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { TechObjects, rrect, type Placement } from '../techobjects';
import { createLabelMaterial, drawLabel, paintLabel, type Label, type LabelMaterial, type LabelSpec } from '../label';
import { drawInvoice, drawReport, sheet, type PageArt, type Rect } from '../paper';
import { DotTrail, lead } from '../annotate';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Karbon Digital: the AI optometrist.
 *
 * A scanned invoice floats beside a phoropter (the lens-testing instrument).
 * The page starts blurred and shimmering, as software first sees a scan. The
 * phoropter glides in on its arm and tries lenses: each click of a turret
 * makes the page clearer, one lens warps it and a value comes off the page
 * wrong (a due date of 31 February), the instrument adjusts again, and the
 * emerald lens clicks into place. The page sharpens, its table's rules flash,
 * the misread value turns over to the right one, the other values lift off
 * the page with dotted leads back to where they were read, and the gauge's
 * needle swings from 60 % to 85 %.
 *
 * Everything is a function of the sequence time `seq` (see T), so a later
 * visit can start from the finished state and a capture can ask for any
 * moment.
 */

/** sequence times (seconds) */
export const T = {
  phIn: 0.25,
  phArrive: 1.15,
  lens1: 1.3,
  lens2: 1.78,
  misread: 1.95,
  adjust: 2.38,
  green: 3.0,
  chips: 3.4,
  needle: 3.45,
  end: 5.0,
} as const;

// ---------------------------------------------------------------------------
// layout (scene units; the plinth is 1.42 in radius with its top at y = 0)
// ---------------------------------------------------------------------------

const PH_POS = new THREE.Vector3(0.62, 1.16, -0.2);
const PH_S = 1.22;
const PH_YAW = -0.38;
/** the phoropter floats: its sway pivots this far above it */
const HANG = 0.7;
/** lenses on each turret (lens k at 90 + 360k/LENSES degrees; lens 0 sits on the sight window) */
const LENSES = 6;
const STEP = (Math.PI * 2) / LENSES;

const PAGE_POS = new THREE.Vector3(-0.66, 1.04, -0.08);
const PAGE_ROT: [number, number, number] = [-0.05, 0.2, 0.035];
const PAGE_W = 0.84;
const PAGE2_POS = new THREE.Vector3(-0.98, 1.4, -0.66);
const PAGE2_ROT: [number, number, number] = [0.03, 0.36, 0.1];
const PAGE2_W = 0.72;

const GAUGE_POS = new THREE.Vector3(1.46, 0.36, 0.3);
const GAUGE_S = 1.32;
const GAUGE_YAW = -0.42;

/** the values read off the page, where they float, and the one read wrong first */
const CHIPS: { field: string; sub: string; text: string; wrong?: string; at: [number, number, number] }[] = [
  { field: 'invoice', sub: 'INVOICE', text: 'No. 4471', at: [-0.6, 1.74, 0.44] },
  { field: 'due', sub: 'DUE', text: '28 Feb 2026', wrong: '31 Feb 2026', at: [-0.84, 1.42, 0.52] },
  { field: 'total', sub: 'TOTAL', text: '$12,480.00', at: [-0.74, 0.7, 0.5] },
];

const TECH: Placement[] = [
  { id: 'python', at: [-1.1, 1.98, -0.12], tilt: 0.06 },
  { id: 'flask', at: [-1.02, 0.44, 0.3], tilt: -0.05 },
  { id: 'react', at: [0.78, 2.1, -0.66], tilt: 0.04 },
  { id: 'typescript', at: [1.8, 1.7, -0.2], tilt: -0.06 },
  { id: 'textract', at: [-0.3, 2.12, -0.42], tilt: 0.03 },
  { id: 'docker', at: [0.3, 0.6, 0.36], tilt: 0.05 },
];

const POSE_WIDE: CameraPose = { target: [0.24, 1.06, 0], az: 0, el: 6, fov: 26, fit: [3.3, 2.3], frac: [0.6, 0.86], shift: [0.26, 0.03] };
// portrait: the whole set, plinth included, above the text (which starts half way down)
const POSE_COMPACT: CameraPose = { target: [0.24, 0.98, 0], az: 0, el: 8, fov: 32, fit: [3.5, 2.6], frac: [0.98, 0.4], shift: [0, 0.4] };
const GAUGE_POS_C = new THREE.Vector3(1.22, 0.42, 0.24);

// turret steps: [time, lens index]; lens k sits in front of the window when the wheel has turned k steps clockwise
const RIGHT_STEPS: [number, number][] = [
  [0, 0],
  [T.lens1, 1],
  [T.lens2, 2],
  [T.green, 3],
];
const LEFT_STEPS: [number, number][] = [
  [0, 0],
  [T.lens1 + 0.2, 1],
  [T.lens2 + 0.22, 2],
  [T.adjust + 0.3, 6],
];

function wheelTurns(steps: [number, number][], s: number) {
  let k = steps[0][1];
  for (let i = 1; i < steps.length; i++) {
    const [t, idx] = steps[i];
    if (s < t) break;
    const prev = steps[i - 1][1];
    const dur = 0.2 + 0.05 * Math.abs(idx - prev);
    k = lerp(prev, idx, backOut(win(s, t, t + dur), 2.2));
  }
  return k;
}

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const E1 = new THREE.Euler();

interface Chip {
  spec: (typeof CHIPS)[number];
  group: THREE.Group;
  body: THREE.Mesh;
  front: LabelMaterial;
  back: LabelMaterial | null;
  solid: THREE.ShaderMaterial;
  src: Rect;
  at: THREE.Vector3;
  trail: DotTrail;
  /** half its width (the lead ends at its edge) */
  half: number;
  /** when it lifts off the page, and when its lead draws */
  lift: number;
  drawAt: number;
  hover: number;
  want: number;
  spin: number;
}

type Detail = { kind: number; t: number; fired: boolean };

export async function createKarbon(ctx: SceneContext): Promise<StageScene> {
  const s = new KarbonScene(ctx);
  await s.build();
  return s;
}

class KarbonScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private readonly pivot = new THREE.Group();
  private readonly ph = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private page!: THREE.Mesh;
  private page2!: THREE.Mesh;
  private at!: (u: number, v: number, lift?: number, out?: THREE.Vector3) => THREE.Vector3;
  private art!: PageArt;
  private mapped: StippleMaterial[] = [];
  private emerald!: THREE.ShaderMaterial;
  private chips: Chip[] = [];
  private tech!: TechObjects;
  private readout!: { label: Label; mat: LabelMaterial; shown: number; spec: (n: number) => LabelSpec };
  private fx = new Particles(260);
  private swing = new Spring(0, { frequency: 0.8, damping: 0.1 });
  private swingX = new Spring(0, { frequency: 0.7, damping: 0.12 });
  private shake = new Spring(0, { frequency: 4.5, damping: 0.16 });
  private lastPivotX = 0;

  seq: number = T.end;
  private playing = false;
  private reduced: boolean;
  private idle = 0;
  private nextDetail = 9;
  private detail: Detail | null = null;
  private appear = 0;
  private clicks = new Set<string>();

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing;
    const [gltf, invoice, report] = await Promise.all([loadGLB('/models/stage/karbon.glb'), drawInvoice(), drawReport()]);
    const m = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = m.get(n);
      if (!x) throw new Error(`karbon.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:karbon';
    this.art = invoice;

    // the phoropter: hangs from a pivot above it, turned toward the page
    this.pivot.position.set(PH_POS.x, PH_POS.y + HANG, PH_POS.z);
    this.ph.position.set(0, -HANG, 0);
    this.ph.rotation.y = PH_YAW;
    this.ph.scale.setScalar(PH_S);
    this.pivot.add(this.ph);
    this.group.add(this.pivot);
    const housing = get('housing');
    this.ph.add(housing);
    for (const s of ['L', 'R']) {
      const wheel = get(`wheel_${s}`);
      const glass = get(`lenses_${s}`);
      glass.position.set(0, 0, 0);
      wheel.add(glass);
      const arm = get(`arm_${s}`);
      const al = get(`armlens_${s}`);
      al.position.set(0, 0, 0);
      arm.add(al);
      this.ph.add(get(`dial_${s}`), wheel, arm);
    }
    const green = get('lens_green');
    green.position.set(0, 0, 0);
    this.node.wheel_R.add(green);
    this.ph.add(get('knob_top'));

    // the gauge
    const gauge = get('gauge');
    const needle = get('needle');
    gauge.position.copy(GAUGE_POS);
    gauge.rotation.y = GAUGE_YAW;
    gauge.scale.setScalar(GAUGE_S);
    needle.position.set(0, 0, 0);
    gauge.add(needle);
    this.group.add(gauge);

    // the pages
    const h1 = PAGE_W / invoice.aspect;
    const sh1 = sheet(PAGE_W, h1, 0.035, 0.4);
    this.at = sh1.at;
    this.page = new THREE.Mesh(sh1.geo, new THREE.MeshBasicMaterial());
    this.page.name = 'page';
    this.page.position.copy(PAGE_POS);
    this.page.rotation.set(PAGE_ROT[0], PAGE_ROT[1], PAGE_ROT[2], 'YXZ');
    const sh2 = sheet(PAGE2_W, PAGE2_W / report.aspect, 0.02, 0);
    this.page2 = new THREE.Mesh(sh2.geo, new THREE.MeshBasicMaterial());
    this.page2.name = 'page2';
    this.page2.position.copy(PAGE2_POS);
    this.page2.rotation.set(PAGE2_ROT[0], PAGE2_ROT[1], PAGE2_ROT[2], 'YXZ');
    this.group.add(this.page, this.page2);

    const p = S / PH_S;
    const g = S / GAUGE_S;
    const jobs: Promise<Dotted>[] = [
      dotMesh(housing, { spacing: p, albedo: 0.9, rim: 0.3, hull: 1.0, contrast: 1.7 }),
      dotMesh(this.node.dial_L, { spacing: p * 0.85, albedo: 0.86, rim: 0.3, hull: 0.8 }),
      dotMesh(this.node.dial_R, { spacing: p * 0.85, albedo: 0.86, rim: 0.3, hull: 0.8 }),
      dotMesh(this.node.wheel_L, { spacing: p * 0.8, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(this.node.wheel_R, { spacing: p * 0.8, albedo: 0.9, rim: 0.3, hull: 0.8 }),
      dotMesh(this.node.lenses_L, { spacing: p * 0.75, glass: true, haze: 0.05, twoSided: true, rim: 0 }),
      dotMesh(this.node.lenses_R, { spacing: p * 0.75, glass: true, haze: 0.05, twoSided: true, rim: 0 }),
      dotMesh(this.node.arm_L, { spacing: p * 0.8, albedo: 0.9, rim: 0.3, hull: 0.7 }),
      dotMesh(this.node.arm_R, { spacing: p * 0.8, albedo: 0.9, rim: 0.3, hull: 0.7 }),
      dotMesh(this.node.armlens_L, { spacing: p * 0.75, glass: true, haze: 0.05, twoSided: true, rim: 0 }),
      dotMesh(this.node.armlens_R, { spacing: p * 0.75, glass: true, haze: 0.05, twoSided: true, rim: 0 }),
      dotMesh(this.node.knob_top, { spacing: p * 0.8, albedo: 0.88, rim: 0.3, hull: 0.7 }),
      dotMesh(gauge, { spacing: g, albedo: 0.92, rim: 0.3, hull: 1.0 }),
      dotMesh(this.page, { spacing: S * 0.9, map: invoice.texture, albedo: 1.5, rim: 0, ao: 0, twoSided: true, hull: 0.7, contrast: 0.9, seed: 'page1' }),
      dotMesh(this.page2, { spacing: S, map: report.texture, albedo: 1.5, rim: 0, ao: 0, twoSided: true, hull: 0.6, contrast: 0.9, seed: 'page2' }),
    ];
    const [done, tech] = await Promise.all([Promise.all(jobs), TechObjects.create('bookmark', TECH, this.ctx.camera)]);
    for (const d of done) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.mapped = done.filter((d) => d.mesh === this.page || d.mesh === this.page2).map((d) => d.material);
    // the right lens and the needle are solid emerald: the one colour in the scene, on what was found
    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], spec: 0.35 });
    green.material = this.emerald;
    needle.material = this.emerald;
    this.tech = tech;
    this.group.add(tech.group);

    await Promise.all([this.buildChips(), this.buildReadout(gauge)]);
    this.group.add(this.fx.points);

    this.pickables = [
      housing,
      this.node.wheel_L,
      this.node.wheel_R,
      this.node.dial_L,
      this.node.dial_R,
      this.node.knob_top,
      gauge,
      this.page,
      ...this.chips.map((c) => c.body),
      ...tech.pickables,
    ];
    this.apply(0);
  }

  /** the values that lift off the page: paper slips, the words crisp */
  private async buildChips() {
    const paperFace: [string, string] = [ENV.dark.paper, ENV.light.paper];
    const paperSide: [string, string] = [ENV.dark.plinthEdge, ENV.light.plinthEdge];
    await Promise.all(
      CHIPS.map(async (spec, i) => {
        const front = await drawLabel({ text: spec.wrong ?? spec.text, sub: spec.sub, subScale: 0.66, font: 'mono', weight: 500, px: 64 });
        const back = spec.wrong ? await drawLabel({ text: spec.text, sub: spec.sub, subScale: 0.66, font: 'mono', weight: 500, px: 64 }) : null;
        const lh = 0.074;
        const lw = lh * Math.max(front.aspect, back?.aspect ?? 0);
        const w = lw + 0.05;
        const h = lh + 0.034;
        const depth = 0.012;
        const geo = new THREE.ExtrudeGeometry(rrect(w, h, 0.012), { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 });
        geo.translate(0, 0, -depth / 2);
        const solid = createSolidMaterial({ face: paperFace, side: paperSide, spec: 0.03 });
        const body = new THREE.Mesh(geo, solid);
        body.name = `chip:${spec.field}`;
        const group = new THREE.Group();
        group.add(body);
        const fm = createLabelMaterial(front.texture, false);
        const fp = new THREE.Mesh(new THREE.PlaneGeometry(lh * front.aspect, lh), fm);
        fp.position.z = depth / 2 + 0.0055;
        fp.renderOrder = 4;
        group.add(fp);
        let bm: LabelMaterial | null = null;
        if (back) {
          bm = createLabelMaterial(back.texture, false);
          const bp = new THREE.Mesh(new THREE.PlaneGeometry(lh * back.aspect, lh), bm);
          bp.position.z = -depth / 2 - 0.0055;
          bp.rotation.x = Math.PI;
          bp.renderOrder = 4;
          group.add(bp);
        }
        group.visible = false;
        this.group.add(group);
        const trail = new DotTrail(260, 2.2);
        this.group.add(trail.points);
        const misread = !!spec.wrong;
        const lift = misread ? T.misread : T.chips + i * 0.18;
        this.chips.push({
          spec,
          group,
          body,
          front: fm,
          back: bm,
          solid,
          src: this.art.fields[spec.field],
          at: new THREE.Vector3(...spec.at),
          trail,
          half: w / 2 + 0.004,
          lift,
          drawAt: misread ? T.green + 0.45 : lift + 0.1,
          hover: 0,
          want: 0,
          spin: 0,
        });
      }),
    );
    this.chips.sort((a, b) => CHIPS.indexOf(a.spec) - CHIPS.indexOf(b.spec));
  }

  /** the gauge's readout on the front of its base */
  private async buildReadout(gauge: THREE.Mesh) {
    const spec = (n: number): LabelSpec => ({ text: `${n}%`, sub: 'ACCURACY', subScale: 0.6, font: 'mono', weight: 500, px: 64 });
    const label = await drawLabel(spec(60));
    const mat = createLabelMaterial(label.texture, false);
    const h = 0.07;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h * label.aspect, h), mat);
    // the base's front face (model units: z from -0.1 to 0, in front at y -0.05 + bevel)
    plane.position.set(0, -0.052, 0.058);
    plane.renderOrder = 4;
    gauge.add(plane);
    this.readout = { label, mat, shown: 60, spec };
  }

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.seq = mode === 'first' ? 0 : T.end;
    this.playing = mode === 'first';
    this.clicks.clear();
    this.detail = null;
    this.idle = 0;
    this.fx.clear();
    this.swing.snap(0);
    this.swingX.snap(0);
    this.shake.snap(0);
    this.lastPivotX = this.pivotX(this.seq);
    this.nextDetail = mode === 'again' ? 1.2 : 8 + Math.random() * 3;
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.tech.hover(o && this.tech.owns(o) ? o : null);
    for (const c of this.chips) c.want = c.body === o ? 1 : 0;
  }

  pick(o: THREE.Object3D) {
    if (this.tech.owns(o)) {
      this.tech.poke(o);
      return;
    }
    const chip = this.chips.find((c) => c.body === o);
    if (chip) {
      chip.spin += Math.PI * 2;
      return;
    }
    if (this.seq < T.end || this.detail) return;
    const n = o.name;
    const kind = n === 'gauge' ? 3 : n === 'page' ? 2 : n === 'knob_top' || n.startsWith('dial') ? 1 : 0;
    this.detail = { kind, t: 0, fired: false };
  }

  update(dt: number) {
    if (this.playing) {
      this.seq = Math.min(T.end, this.seq + dt);
      if (this.seq >= T.end) this.playing = false;
    }
    if (this.seq >= T.end && !this.reduced) {
      this.idle += dt;
      this.nextDetail -= dt;
      if (!this.detail && this.nextDetail <= 0) {
        this.detail = { kind: Math.floor(Math.random() * 4), t: 0, fired: false };
        this.nextDetail = 9 + Math.random() * 5;
      }
    }
    if (this.detail) {
      this.detail.t += dt;
      if (this.detail.t > 2.4) this.detail = null;
    }
    this.apply(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
    this.fx.update(dt);
  }

  // -------------------------------------------------------------------------
  // the pose of everything at this.seq
  // -------------------------------------------------------------------------

  /** the phoropter glides in from the right along its rail */
  private pivotX(s: number) {
    return PH_POS.x + 1.7 * (1 - inOut(win(s, T.phIn, T.phArrive)));
  }

  private apply(dt: number) {
    const s = this.seq;
    const d = this.detail;
    const n = this.node;

    // the phoropter's travel and swing
    const px = this.pivotX(s);
    const vel = dt > 0 ? (px - this.lastPivotX) / dt : 0;
    this.lastPivotX = px;
    this.swing.target = this.reduced ? 0 : clamp01(Math.abs(vel) / 3) * Math.sign(vel) * -0.16;
    this.swingX.target = 0;
    if (dt > 0) {
      this.swing.step(dt);
      this.swingX.step(dt);
      this.shake.step(dt);
    }
    const idleSway = this.reduced ? 0 : Math.sin(this.idle * 0.55) * 0.006;
    this.pivot.position.set(px, PH_POS.y + HANG + (1 - smooth(win(s, T.phIn, T.phArrive))) * 0.25, PH_POS.z);
    // moving left, the body lags to the right (a positive roll about z), then swings through and settles
    this.pivot.rotation.set(this.swingX.value + idleSway * 0.5, 0, this.swing.value + this.shake.value + idleSway);

    // turrets: the right one finds the emerald lens; a re-check spins it once round
    let kr = wheelTurns(RIGHT_STEPS, s);
    const kl = wheelTurns(LEFT_STEPS, s);
    if (d?.kind === 0) kr += LENSES * inOut(win(d.t, 0.1, 1.5));
    n.wheel_R.rotation.z = -kr * STEP;
    n.wheel_L.rotation.z = -kl * STEP;
    n.dial_R.rotation.x = kr * 0.5;
    n.dial_L.rotation.x = -kl * 0.5;
    // the levelling knob and the cross-cylinder arms during the adjustment
    let knob = inOut(win(s, T.adjust, T.adjust + 0.55)) * Math.PI * 2;
    let armIn = backOut(win(s, T.adjust + 0.02, T.adjust + 0.3)) - inOut(win(s, T.green - 0.32, T.green - 0.08));
    if (d?.kind === 1) {
      knob += inOut(win(d.t, 0, 0.8)) * Math.PI * 2;
      armIn += backOut(win(d.t, 0.3, 0.6)) - inOut(win(d.t, 1.2, 1.5));
    }
    n.knob_top.rotation.y = knob;
    n.arm_R.rotation.z = 1.22 * (1 - armIn);
    n.arm_L.rotation.z = -1.22 * (1 - 0.35 * armIn);

    // clicks: a small shake (and at the emerald lens, a few emerald sparks)
    this.click('l1', s >= T.lens1 + 0.12, 0.02);
    this.click('l2', s >= T.lens2 + 0.12, 0.025);
    this.click('adj', s >= T.adjust + 0.3, 0.03);
    if (this.click('green', s >= T.green + 0.14, 0.05)) this.sparks();

    // the page: blurred and shimmering, clearer with each lens, warped by the second, sharp with the emerald one
    let lod = 5.6;
    lod = lerp(lod, 4.2, smooth(win(s, T.lens1 + 0.05, T.lens1 + 0.25)));
    lod = lerp(lod, 3.1, smooth(win(s, T.lens2 + 0.05, T.lens2 + 0.25)));
    lod = lerp(lod, 3.6, smooth(win(s, T.adjust, T.adjust + 0.2)));
    lod = lerp(lod, 1.35, easeOut(win(s, T.green + 0.1, T.green + 0.3)));
    let warp = 0.22 * (1 - smooth(win(s, T.lens1, T.lens1 + 0.3)));
    warp += 1.1 * smooth(win(s, T.lens2 + 0.05, T.lens2 + 0.2)) * (1 - smooth(win(s, T.adjust + 0.1, T.adjust + 0.4)));
    let flash = smooth(win(s, T.green + 0.1, T.green + 0.2)) * (1 - smooth(win(s, T.green + 0.5, T.green + 1.4)));
    if (d?.kind === 0) {
      const b = Math.sin(Math.PI * win(d.t, 0.1, 1.5));
      lod += 2.6 * b;
      flash = Math.max(flash, smooth(win(d.t, 1.5, 1.6)) * (1 - smooth(win(d.t, 1.8, 2.4))));
    }
    if (d?.kind === 2) flash = Math.max(flash, 0.8 * Math.sin(Math.PI * win(d.t, 0, 1.2)));
    for (const mat of this.mapped) {
      mat.uniforms.uMapLod.value = lod;
      mat.uniforms.uMapWarp.value = this.reduced ? 0 : warp;
      mat.uniforms.uMapAccent.value = flash;
    }
    // the pages drift a little, as paper does in air
    if (!this.reduced) {
      const t = this.idle + s;
      this.page.position.set(PAGE_POS.x, PAGE_POS.y + Math.sin(t * 0.6) * 0.012, PAGE_POS.z);
      this.page.rotation.set(PAGE_ROT[0] + Math.sin(t * 0.45) * 0.015, PAGE_ROT[1] + Math.sin(t * 0.33 + 1) * 0.02, PAGE_ROT[2], 'YXZ');
      this.page2.position.set(PAGE2_POS.x, PAGE2_POS.y + Math.sin(t * 0.5 + 2) * 0.015, PAGE2_POS.z);
    }
    this.page.updateMatrixWorld();

    // the gauge (drawn in on portrait screens): a tremble at 60, then the swing to 85 with a little overshoot
    this.node.gauge.position.copy(this.ctx.compact() ? GAUGE_POS_C : GAUGE_POS);
    let v = 0.6 + (this.reduced ? 0 : 0.004 * Math.sin(s * 31) * Math.sin(s * 7));
    if (s >= T.needle) {
      const u = s - T.needle;
      v = 0.6 + 0.25 * (1 - Math.exp(-4.2 * u) * Math.cos(7 * u));
    }
    if (d?.kind === 3) v += 0.03 * Math.exp(-3 * d.t) * Math.sin(d.t * 26);
    n.needle.rotation.z = (0.5 - v) * Math.PI;
    const shown = Math.min(85, Math.round(v * 100));
    if (shown !== this.readout.shown) {
      this.readout.shown = shown;
      paintLabel(this.readout.spec(shown), null, this.readout.label);
    }

    this.applyChips(dt, s);
  }

  /** a moment that happens once per play: returns true on the frame it fires */
  private click(id: string, now: boolean, kick: number) {
    if (!now || this.clicks.has(id)) return false;
    this.clicks.add(id);
    if (this.playing && !this.reduced) {
      this.shake.kick(kick * 6);
      return true;
    }
    return false;
  }

  private sparks() {
    const g = this.node.lens_green;
    g.updateMatrixWorld();
    // the green lens's centre, in the wheel's frame: lens 3 on its ring (radius 0.105)
    const a = Math.PI / 2 + 3 * STEP;
    V1.set(Math.cos(a) * 0.105, Math.sin(a) * 0.105, 0.02).applyMatrix4(g.matrixWorld);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + Math.random() * 0.2;
      const sp = 0.5 + Math.random() * 0.5;
      this.fx.spawn({ x: V1.x, y: V1.y, z: V1.z + 0.02, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.2 + Math.random() * 0.3, life: 0.55 + Math.random() * 0.3, size: 1.1, accent: true, g: 0.1, drag: 2.5 });
    }
  }

  private applyChips(dt: number, s: number) {
    const cam = this.ctx.camera.position;
    const d = this.detail;
    for (const c of this.chips) {
      const misread = !!c.spec.wrong;
      const up = easeOut(win(s, c.lift, c.lift + 0.55));
      const pop = backOut(win(s, c.lift, c.lift + 0.45), 2.4);
      c.group.visible = up > 0.001 && this.appear > 0.01;
      if (!c.group.visible) {
        c.trail.fade = 0;
        continue;
      }
      // from the value's place on the page to where it floats
      const [u0, v0, u1, v1] = c.src;
      const src = this.page.localToWorld(this.at((u0 + u1) / 2, (v0 + v1) / 2, 0.01, V1));
      const t = this.idle + s;
      V2.copy(c.at);
      if (!this.reduced) V2.y += Math.sin(t * 0.7 + c.lift * 3) * 0.014;
      c.group.position.lerpVectors(src, V2, up);
      c.hover += (c.want - c.hover) * Math.min(1, dt * 9);
      c.spin *= dt > 0 ? Math.exp(-dt * 2.2) : 1;
      // face the viewer; the misread one wobbles, unsure of itself, then turns over to the right value
      const dx = cam.x - c.group.position.x;
      const dz = cam.z - c.group.position.z;
      const yaw = Math.atan2(dx, dz);
      const flip = misread ? inOut(win(s, T.green + 0.12, T.green + 0.5)) : 0;
      const unsure = misread && !this.reduced ? (1 - flip) * smooth(win(s, c.lift + 0.3, c.lift + 0.5)) : 0;
      const wob = unsure * Math.sin(s * 9) * 0.12;
      E1.set(flip * Math.PI + Math.sin(t * 0.8 + c.lift) * 0.04 * (1 - c.hover), yaw + c.spin, wob + (1 - up) * 0.5, 'YXZ');
      c.group.quaternion.setFromEuler(E1);
      c.group.scale.setScalar((0.25 + 0.75 * pop) * (1 + 0.06 * c.hover) * this.appear);
      c.front.uniforms.uHover.value = c.hover;
      if (c.back) c.back.uniforms.uHover.value = c.hover;
      c.solid.uniforms.uTint.value = 0;
      // the lead: a box round the value on the page, then a line to the slip
      let draw = smooth(win(s, c.drawAt, c.drawAt + 0.6));
      if (d?.kind === 2) draw = Math.min(draw, smooth(win(d.t, 0.2 + this.chips.indexOf(c) * 0.15, 0.8 + this.chips.indexOf(c) * 0.15)));
      if (draw > 0.001) {
        const box = [
          this.at(u0, v0, 0.008),
          this.at(u1, v0, 0.008),
          this.at(u1, v1, 0.008),
          this.at(u0, v1, 0.008),
          this.at(u0, v0, 0.008),
        ].map((p) => this.page.localToWorld(p));
        // the lead leaves the box on the side facing the slip and ends at the slip's nearer edge
        const right = this.page.localToWorld(this.at(u1, (v0 + v1) / 2, 0.008));
        const left = this.page.localToWorld(this.at(u0, (v0 + v1) / 2, 0.008));
        const toLeft = c.group.position.x < (left.x + right.x) / 2;
        const from = toLeft ? left : right;
        Q1.copy(c.group.quaternion);
        V3.set(1, 0, 0).applyQuaternion(Q1);
        const half = c.half * c.group.scale.x;
        const end = c.group.position.clone().addScaledVector(V3, toLeft ? half : -half);
        c.trail.set([box, lead(from, end, 0.05)], 0.011);
      }
      c.trail.draw = draw;
      c.trail.fade = this.appear * (draw > 0.001 ? 1 : 0);
    }
  }

  private setAppear(d: Dotted, appear: number, scatter: number) {
    d.material.uniforms.uAppear.value = appear;
    d.material.uniforms.uScatter.value = scatter;
    if (d.paper) d.paper.visible = appear > 0.9;
    if (d.hull) d.hull.visible = appear > 0.95;
  }

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    for (const d of this.parts) this.setAppear(d, appear, scatter);
    this.node.lens_green.visible = appear > 0.7;
    this.node.needle.visible = appear > 0.7;
    this.tech.setPresence(appear);
    this.readout.mat.uniforms.uOpacity.value = clamp01((appear - 0.6) / 0.4);
    for (const c of this.chips) {
      c.front.uniforms.uOpacity.value = clamp01((appear - 0.5) / 0.5);
      if (c.back) c.back.uniforms.uOpacity.value = clamp01((appear - 0.5) / 0.5);
    }
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const cast = (i: number, x: number, y: number, z: number, r: number, k: number) => {
      const h = Math.max(0, y);
      sh[i].set(x + h * 0.12, z - h * 0.05, r * (1 + h * 0.35), (k * strength) / (1 + h * 1.4));
    };
    cast(0, this.pivot.position.x, PH_POS.y, PH_POS.z, 0.62, 1.1);
    cast(1, this.page.position.x, this.page.position.y - 0.4, this.page.position.z, 0.36, 0.55);
    cast(2, GAUGE_POS.x, GAUGE_POS.y - 0.1, GAUGE_POS.z, 0.3, 1.0);
    sh[3].w = 0;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.art.texture.dispose();
    for (const mat of this.mapped) (mat.uniforms.uMap.value as THREE.Texture).dispose();
    this.readout.label.texture.dispose();
    for (const c of this.chips) {
      c.front.uniforms.uMap.value.dispose();
      c.back?.uniforms.uMap.value.dispose();
      c.trail.dispose();
    }
    this.tech.dispose();
    this.fx.dispose();
  }
}
