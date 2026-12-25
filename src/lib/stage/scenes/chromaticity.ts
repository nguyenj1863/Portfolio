import * as THREE from 'three';
import { Kit, LOOKS, Sculpture, toward } from './kit';
import { addOutlineNormals, createHullMaterial, createSolidMaterial } from '../stipple/materials';
import { createPicture, createPrint, printFonts, rigid, type Fonts, type Print } from '../stipple/picture';
import { mulberry32 } from '../stipple/sample';
import { Spring } from '../../motion/spring';
import { clamp01, lerp, smooth } from './motion';
import { CRYSTAL, World, type Family } from './chromaticity.world';
import { AIRTIME, Runner } from './chromaticity.runner';
import { Shown } from './chromaticity.card';
import { LCD, PLAN, SIGN, drawLcd, drawPlan, drawSign, type Tally } from './chromaticity.prints';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { Carry, EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Chromaticity: a shooting gallery with an obstacle course running past it.
 *
 * The game is about a world that has lost its colours. Here it hangs in the
 * gallery as a small landscape of grey dots. The controller follows the
 * visitor's mouse and fires where they click; a shot gives the pixels it hits
 * their colour back, and each of the three crystals brings back a whole
 * family of them. When the world is complete there is a small party, and then
 * the colours drain out again.
 *
 * In front of it runs what the webcam sees of a player: seventeen joints and
 * the lines between them. Space makes it jump. It falls to pieces over a
 * hurdle it misses, and can be picked up and thrown.
 *
 * If nobody plays, it plays by itself.
 */

/** where things stand (the numbers of build_chromaticity.py) */
const BOOTH = new THREE.Vector3(-0.04, 0, -0.46);
const SCREEN = { w: 1.62, h: 0.9346, y: 0.9, z: -0.184 };
const WINDOW = { x: 0.74, y0: 0.5, y1: 1.3 };
const CHAIN = { half: 0.5, r: 0.165, y: 0.9, z: 0.026 };
const BELT = { half: 0.74, r: 0.055, y: 0.195 };
const COURSE = new THREE.Vector3(-0.04, 0.25, 0.02);
const PAD = new THREE.Vector3(0.8, 0.2, 0.56);
/** the controller is a little larger than life; where its lens is, seen from its foot */
const BIG = 1.2;
const LENS = new THREE.Vector3(0, 0.28 * BIG, -0.285 * BIG);
/** the plane the targets hang in (the gallery's frame) */
const PLANE = 0.062;

/** metres a second */
const SPEED = 0.52;
const CHAIN_SPEED = 0.15;
const LINKS = 62;
const CLEATS = 36;
const SHOTS = 5;
const BITS = 150;
const RUN_X = -0.4;
const HURDLES = [
  { s: 0.05, w: 0.045, h: 0.07 },
  { s: 0.9, w: 0.05, h: 0.1 },
  { s: 1.64, w: 0.1, h: 0.055 },
  { s: 2.5, w: 0.045, h: 0.085 },
];
/** what hangs on the chain, in order: a crystal's family, or -1 for a plain target */
const HANG: (Family | -1)[] = [-1, 0, -1, -1, 1, -1, 2, -1];
const CONFETTI = ['#FF5D5D', '#FF9F45', '#FFDD45', '#4FD477', '#46B4FF', '#9B6BFF', '#F5F4EF'];

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const O = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const HIT: Carry = { at: new THREE.Vector3(0, 0.92, -0.15), w: 0.1, h: 0.1, fresh: true };
const E = new THREE.Euler();
const S1 = new THREE.Vector3(1, 1, 1);
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
const TAU = Math.PI * 2;

/** a point on a loop round two rollers: over the top toward -x, under and back; `a` is how far it has turned */
function loop(half: number, r: number, s: number, out: { x: number; y: number; a: number }) {
  const arc = Math.PI * r;
  const all = 4 * half + 2 * arc;
  let d = ((s % all) + all) % all;
  if (d < 2 * half) [out.x, out.y, out.a] = [half - d, r, 0];
  else if ((d -= 2 * half) < arc) [out.x, out.y, out.a] = [-half - Math.sin(d / r) * r, Math.cos(d / r) * r, d / r];
  else if ((d -= arc) < 2 * half) [out.x, out.y, out.a] = [-half + d, -r, Math.PI];
  else [out.x, out.y, out.a] = [half + Math.sin((d - 2 * half) / r) * r, -Math.cos((d - 2 * half) / r) * r, Math.PI + (d - 2 * half) / r];
  return out;
}
const round = (half: number, r: number) => 4 * half + TAU * r;
const AT = { x: 0, y: 0, a: 0 };

interface Target {
  family: Family | -1;
  /** where it is, in the gallery's frame */
  at: THREE.Vector3;
  turn: Spring;
  size: Spring;
  gone: boolean;
  mesh?: THREE.Object3D;
}

interface Shot {
  on: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  target: number;
}

export async function createChromaticity(ctx: SceneContext): Promise<StageScene> {
  const s = new Chromaticity(ctx);
  await s.build();
  return s;
}

class Chromaticity extends Sculpture {
  readonly origin = new THREE.Vector3(-0.04, 1.1, -0.3);
  readonly posts: Post[] = [
    ...[-0.7, -0.26, 0.18, 0.62].map((x) => ({ x, z: -0.46, r: 0.23, y0: 0, y1: 1.5 })),
    ...[-0.64, -0.22, 0.2, 0.58].map((x) => ({ x, z: 0.02, r: 0.16, y0: 0, y1: 0.28 })),
    { x: -0.93, z: 0.42, r: 0.19, y0: 0, y1: 0.48 },
    { x: 0.8, z: 0.52, r: 0.2, y0: 0, y1: 0.66 },
  ];
  private fonts!: Fonts;
  private readonly world = new World();
  private runner!: Runner;
  private shown!: Shown;
  private lcd!: Print;
  private readonly tally: Tally = { found: [false, false, false], hits: 0 };
  /** plain things in one colour that don't gather out of dots */
  private readonly plain: THREE.Object3D[] = [];

  // the course
  private path = 0;
  private run = 0;
  private safe = 1;
  /** how long it is still the visitor who jumps, and who shoots (s) */
  private legs = 0;
  private hands = 0;
  /** shots by the visitor since they arrived */
  private fired = 0;
  private cleats!: THREE.InstancedMesh;
  private hurdles!: THREE.InstancedMesh[];
  private hitRunner!: THREE.Mesh;

  // the gallery
  private along = 0;
  private links!: THREE.InstancedMesh;
  private discs!: THREE.InstancedMesh[];
  private readonly targets: Target[] = [];
  /** the wheels of the chain, of its drive behind, and of the belt */
  private wheels!: THREE.Object3D[][];
  private bulbs!: THREE.InstancedMesh;
  private lit!: THREE.InstancedMesh;
  private readonly lamps: THREE.Vector3[] = [];
  private party = 0;

  // the controller
  private readonly goal = new THREE.Vector3(0, 0.9, PLANE);
  private readonly aim = new THREE.Vector3(0, 0.9, PLANE);
  private readonly yaw = new Spring(0, { frequency: 3.6, damping: 0.72 });
  private readonly pitch = new Spring(0, { frequency: 3.6, damping: 0.72 });
  private readonly recoil = new Spring(0, { frequency: 5.5, damping: 0.34 });
  private readonly thumb = new Spring(0, { frequency: 8, damping: 0.5 });
  private readonly twist = [new Spring(0, { frequency: 1.6, damping: 0.62 }), new Spring(0, { frequency: 1.6, damping: 0.62 })];
  private flash = 0;
  private hot = 0;
  private wait = 0.6;
  private chosen = -1;
  private turn = 0;
  private ring!: THREE.Mesh;
  private balls!: THREE.InstancedMesh;
  private readonly shots: Shot[] = Array.from({ length: SHOTS }, () => ({ on: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 1, target: -1 }));

  // pieces, and the cup
  private bits!: THREE.InstancedMesh;
  private readonly bit = Array.from({ length: BITS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, w: 0, size: 0, life: 0 }));
  private spare = 0;
  private readonly rnd = mulberry32(23);
  private readonly hop = new Spring(0, { frequency: 2.6, damping: 0.2 });

  constructor(ctx: SceneContext) {
    super(ctx, 260);
  }

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.38, el: 12 } : { top: 1.68 };
  }

  async build() {
    const plain = Object.fromEntries('trim link cleat cam_led still_solid button lens sprocket belt_skin'.split(' ').map((n) => [n, { hull: 0 }]));
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'chromaticity', { ...plain, booth_solid: { hull: 0 }, rear: { hull: 0 }, pad_glass: { as: 'glass', order: 6 }, '@mid': { albedo: 0.42 } }), printFonts()]);
    this.use(kit);
    this.fonts = fonts;

    const once = (s: { w: number; h: number }, scale: number, draw: (g: CanvasRenderingContext2D, w: number, h: number, f: Fonts) => void) => {
      const p = createPrint(s.w, s.h, scale);
      p.draw((g, w, h) => draw(g, w, h, fonts));
      return p.texture;
    };
    kit.get('backdrop').material = kit.own(this.world.material);
    kit.get('sign').material = kit.own(createPicture(once(SIGN, 1.4, (g, w, h, f) => drawSign(g, w, h, ['3RD PLACE', 'DANDYHACKS 2025'], f))));
    kit.get('sign_back').material = kit.own(createPicture(once(SIGN, 1.4, (g, w, h, f) => drawSign(g, w, h, ['BRING THE', 'COLOURS BACK'], f))));
    kit.get('sheet_plan').material = kit.own(createPicture(once(PLAN, 1.4, drawPlan), { lit: 0.25 }));
    this.lcd = createPrint(LCD.w, LCD.h, 2);
    kit.get('lcd').material = kit.own(rigid(createPicture(this.lcd.texture, { gloss: 0.4 })));
    this.count();
    // third place is bronze
    const cup = kit.get('cup');
    const bronze: [string, string] = ['#D0935C', '#BD7F48'];
    cup.material = kit.own(createSolidMaterial({ face: bronze, side: bronze, spec: 0.4, depth: 0.55, baked: true, poked: true }));

    kit.get('pad').scale.setScalar(BIG);
    this.wheels = [this.twin('sprocket', CHAIN.half), this.twin('pulley', CHAIN.half), this.twin('roller', BELT.half)];
    this.chain();
    this.course();
    await kit.dress(this.runner.mesh, { ...LOOKS.white, hull: 0 } as never, this.ctx);
    this.lamp();

    const green = new THREE.MeshBasicMaterial({ color: '#26D980' });
    this.balls = this.crowd(new THREE.SphereGeometry(0.021, 16, 12), green, SHOTS, this.art);
    this.bits = this.crowd(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), BITS, this.art);
    this.bits.setColorAt(0, new THREE.Color('#ffffff'));
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.0036, 8, 44), green);
    this.ring.visible = false;
    kit.get('booth').add(this.ring);
    this.plain.push(this.ring);
    for (const n of ['lens', 'button', 'cam_led']) kit.uniforms(n).uTintColor?.value.set('#C9FFE2');

    this.shown = new Shown(this.ctx, fonts);
    this.art.add(this.shown.group);
    this.sight(0, true);
    this.handles();
    this.offer();
  }

  /** many of one thing */
  private crowd(g: THREE.BufferGeometry, m: THREE.Material, n: number, to: THREE.Object3D) {
    const mesh = new THREE.InstancedMesh(g, m, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, NONE);
    to.add(mesh);
    this.plain.push(mesh);
    return mesh;
  }

  /** a second one of a part, on the other side */
  private twin(name: string, x: number) {
    const a = this.kit.get(name);
    const b = a.clone();
    b.position.x = x;
    a.parent!.add(b);
    return [a, b];
  }

  /** a part of the model, many times, with its outline */
  private repeat(name: string, n: number, to: THREE.Object3D) {
    const src = this.kit.get(name);
    src.visible = false;
    const list = [new THREE.InstancedMesh(src.geometry, src.material, n)];
    const h = src.userData.hull as THREE.Mesh | undefined;
    if (h) {
      list.push(new THREE.InstancedMesh(h.geometry, h.material, n));
      list[1].instanceMatrix = list[0].instanceMatrix;
      list[1].name = `${name}s:hull`;
    }
    list[0].instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const m of list) {
      m.frustumCulled = false;
      to.add(m);
    }
    return list;
  }

  // -------------------------------------------------------------------------
  // the gallery
  // -------------------------------------------------------------------------

  private chain() {
    const { kit } = this;
    const booth = kit.get('booth');
    [this.links] = this.repeat('link', LINKS, booth);
    this.discs = this.repeat('disc', HANG.filter((f) => f < 0).length, booth);
    const gem = kit.get('gem');
    gem.visible = false;
    addOutlineNormals(gem.geometry);
    HANG.forEach((family) => {
      const t: Target = { family, at: new THREE.Vector3(), turn: new Spring(0, { frequency: 0.85, damping: 0.3 }), size: new Spring(1, { frequency: 2.6, damping: 0.42 }), gone: false };
      if (family >= 0) {
        const c = CRYSTAL[family as Family];
        t.mesh = new THREE.Mesh(gem.geometry, kit.own(createSolidMaterial({ face: [c, c], side: [c, c], spec: 0.5, depth: 0.75, poked: true })));
        t.mesh.add(new THREE.Mesh(gem.geometry, createHullMaterial(1)));
        booth.add(t.mesh);
      }
      this.targets.push(t);
    });
    this.hang();
  }

  /** everything on the chain, where the chain is now */
  private hang() {
    const all = round(CHAIN.half, CHAIN.r);
    for (let i = 0; i < LINKS; i++) {
      loop(CHAIN.half, CHAIN.r, -this.along + (i * all) / LINKS, AT);
      this.links.setMatrixAt(i, M.compose(V.set(AT.x, CHAIN.y + AT.y, CHAIN.z), Q.setFromAxisAngle(Z, AT.a), S1));
    }
    this.links.instanceMatrix.needsUpdate = true;
    let n = 0;
    this.targets.forEach((t, i) => {
      loop(CHAIN.half, CHAIN.r, -this.along + (i * all) / this.targets.length, AT);
      t.at.set(AT.x, CHAIN.y + AT.y, PLANE);
      const s = Math.max(0.001, t.size.value);
      if (t.mesh) {
        t.mesh.position.copy(t.at);
        t.mesh.rotation.set(0.12, this.t * 0.9 + i + t.turn.value, 0);
        t.mesh.scale.setScalar(s);
        t.mesh.visible = !t.gone;
      } else this.discs[0].setMatrixAt(n++, M.compose(t.at, Q.setFromAxisAngle(X, t.turn.value), U.setScalar(s)));
    });
    this.discs[0].instanceMatrix.needsUpdate = true;
    const [chain, drive] = this.wheels;
    for (const w of [...chain, ...drive]) w.rotation.z = -this.along / CHAIN.r;
    this.kit.get('driver').rotation.z = ((-this.along / CHAIN.r) * 0.085) / 0.045;
  }

  /** the lamps round the window: they count how much of the world has come back */
  private lamp() {
    const booth = this.kit.get('booth');
    for (let i = 0; i < 6; i++) this.lamps.push(new THREE.Vector3(-0.8, 0.56 + i * 0.133, 0.222));
    for (let i = 0; i < 13; i++) this.lamps.push(new THREE.Vector3(-0.762 + i * 0.127, 1.361, 0.222));
    for (let i = 0; i < 6; i++) this.lamps.push(new THREE.Vector3(0.8, 0.56 + (5 - i) * 0.133, 0.222));
    [this.bulbs] = this.repeat('bulb', this.lamps.length, booth);
    this.lamps.forEach((p, i) => this.bulbs.setMatrixAt(i, M.makeTranslation(p)));
    this.lit = this.crowd(new THREE.SphereGeometry(0.0158, 14, 10), new THREE.MeshBasicMaterial({ color: '#26D980' }), this.lamps.length, booth);
    this.light();
  }

  private light() {
    const n = this.lamps.length;
    const on = Math.round(this.world.cover * n);
    this.lamps.forEach((p, i) => {
      const lit = this.party > 0 ? (i + Math.floor(this.t * 11)) % 4 < 2 : i < on;
      this.lit.setMatrixAt(i, lit ? M.makeTranslation(p.x, p.y, p.z + 0.0105) : NONE);
    });
    this.lit.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // the course
  // -------------------------------------------------------------------------

  private course() {
    const { kit } = this;
    const belt = kit.get('belt');
    [this.cleats] = this.repeat('cleat', CLEATS, belt);
    const g = new THREE.BoxGeometry(1, 1, 1);
    addOutlineNormals(g);
    const tone = ['#E2E4DF', '#FBFBF8'] as [string, string];
    const mat = kit.own(createSolidMaterial({ face: tone, side: tone, spec: 0.05, depth: 0.6 }));
    this.hurdles = [new THREE.InstancedMesh(g, mat, HURDLES.length), new THREE.InstancedMesh(g, createHullMaterial(1), HURDLES.length)];
    this.hurdles[1].instanceMatrix = this.hurdles[0].instanceMatrix;
    this.hurdles[1].name = 'hurdles:hull';
    for (const h of this.hurdles) {
      h.frustumCulled = false;
      belt.add(h);
    }
    this.runner = new Runner(RUN_X, (x, z) => (Math.abs(x) < 0.79 && Math.abs(z) < 0.13 ? 0 : Math.hypot(x + COURSE.x, z + COURSE.z) < 1.8 ? -COURSE.y : -3));
    this.runner.mesh.position.copy(COURSE);
    kit.root.add(this.runner.mesh);
    this.hitRunner = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.5, 0.26), UNSEEN);
    this.hitRunner.position.set(COURSE.x + RUN_X, COURSE.y + 0.22, COURSE.z);
    kit.root.add(this.hitRunner);
    this.roll();
  }

  private roll() {
    const all = round(BELT.half, BELT.r);
    for (let i = 0; i < CLEATS; i++) {
      loop(BELT.half, BELT.r, this.path + (i * all) / CLEATS, AT);
      this.cleats.setMatrixAt(i, M.compose(V.set(AT.x, BELT.y + AT.y, 0), Q.setFromAxisAngle(Z, AT.a), S1));
    }
    this.cleats.instanceMatrix.needsUpdate = true;
    HURDLES.forEach((h, i) => {
      loop(BELT.half, BELT.r, this.path + h.s, AT);
      const out = h.h / 2;
      this.hurdles[0].setMatrixAt(i, M.compose(V.set(AT.x - Math.sin(AT.a) * out, BELT.y + AT.y + Math.cos(AT.a) * out, 0), Q.setFromAxisAngle(Z, AT.a), U.set(h.w, h.h, 0.23)));
    });
    this.hurdles[0].instanceMatrix.needsUpdate = true;
    for (const w of this.wheels[2]) w.rotation.z = this.path / BELT.r;
  }

  private race(dt: number) {
    const { runner } = this;
    const on = this.here && !this.reduced && runner.tracked;
    this.run = toward(this.run, on ? 1 : 0, runner.tracked ? 3.5 : 2.4, dt);
    this.path += SPEED * this.run * dt;
    this.legs = Math.max(0, this.legs - dt);
    this.safe = runner.tracked ? Math.max(0, this.safe - dt) : 1;
    if (this.run > 0.01) {
      const v = SPEED * this.run;
      for (const h of HURDLES) {
        loop(BELT.half, BELT.r, this.path + h.s, AT);
        if (AT.a !== 0) continue;
        const d = AT.x - RUN_X;
        if (!this.legs && d > 0.03 && d < v * AIRTIME * 0.5 + 0.035) this.leap(false);
        if (!this.safe && Math.abs(d) < h.w / 2 + 0.018 && runner.feet < h.h - 0.018) {
          runner.fall(-0.5, 1.5);
          this.ctx.kick(0.1);
          this.safe = 1;
          // whoever let that happen gets some help with the next ones
          this.legs = Math.min(this.legs, 2);
        }
      }
      this.roll();
    }
    runner.update(dt, this.here && !this.reduced ? Math.max(this.run, this.party > 0 ? 0.4 : 0) : 0);
    // the webcam keeps it in the picture
    const cam = this.kit.get('at_cam');
    U.copy(cam.position).add(BOOTH);
    V.copy(runner.at[11]).lerp(runner.at[17], 0.5).add(COURSE).sub(U).normalize();
    Q.setFromUnitVectors(Z, V);
    cam.quaternion.slerp(Q, dt ? 1 - Math.exp(-9 * dt) : 1);
    this.kit.tint('cam_led', runner.high > 0.02 ? 1 : 0);
    V.copy(runner.at[11]).lerp(runner.at[17], 0.45);
    this.hitRunner.position.copy(COURSE).add(V);
  }

  private leap(byHand: boolean) {
    if (byHand) this.legs = 9;
    return this.runner.jump();
  }

  // -------------------------------------------------------------------------
  // the controller
  // -------------------------------------------------------------------------

  /** where a ray (world) meets the plane of the targets, in the gallery's frame; null from behind */
  private meets(origin: THREE.Vector3, through: THREE.Vector3, out: THREE.Vector3) {
    const booth = this.kit.get('booth');
    booth.worldToLocal(O.copy(origin));
    booth.worldToLocal(out.copy(through)).sub(O);
    if (O.z < 0.25 || out.z > -1e-4) return null;
    return out.multiplyScalar((PLANE - O.z) / out.z).add(O);
  }

  private pointed(out: THREE.Vector3) {
    const p = this.ctx.pointer();
    if (!p) return false;
    const c = this.ctx.camera;
    V.set(p.x, p.y, 0.5).unproject(c);
    if (!this.meets(c.position, V, out)) return false;
    return Math.abs(out.x) < WINDOW.x + 0.06 && out.y > WINDOW.y0 - 0.05 && out.y < WINDOW.y1 + 0.05;
  }

  /** where a target will be in a moment */
  private ahead(i: number, dt: number, out: THREE.Vector3) {
    loop(CHAIN.half, CHAIN.r, -(this.along + CHAIN_SPEED * dt) + (i * round(CHAIN.half, CHAIN.r)) / this.targets.length, AT);
    return out.set(AT.x, CHAIN.y + AT.y, PLANE);
  }

  /** turn the controller to what it aims at */
  private sight(dt: number, now = false) {
    const pad = this.kit.get('pad');
    V.copy(this.goal).add(BOOTH).sub(PAD);
    V.y -= LENS.y;
    this.yaw.target = Math.atan2(-V.x, -V.z);
    this.pitch.target = Math.atan2(V.y, Math.hypot(V.x, V.z));
    if (now) {
      this.yaw.snap(this.yaw.target);
      this.pitch.snap(this.pitch.target);
    }
    for (const s of [this.yaw, this.pitch, this.recoil, this.thumb, ...this.twist]) s.step(dt);
    const r = this.recoil.value;
    pad.rotation.set(this.pitch.value + r * 0.12 + this.twist[1].value, this.yaw.value + this.twist[0].value, 0, 'YXZ');
    pad.position.copy(PAD);
    V.set(0, 0, 1).applyQuaternion(pad.quaternion);
    pad.position.addScaledVector(V, r * 0.045);
    this.kit.get('button').position.z = 0.19 + Math.min(0, this.thumb.value) * 0.012;
    this.flash = Math.max(0, this.flash - dt * 5);
    this.kit.tint('lens', this.flash);
    // the ring shows where it really points, a moment behind the hand
    this.aim.lerp(this.goal, dt ? 1 - Math.exp(-18 * dt) : 1);
    this.ring.position.set(this.aim.x, this.aim.y, PLANE + 0.05);
    this.ring.scale.setScalar(1 + Math.max(0, r) * 0.5);
  }

  /** fire at a point of the gallery */
  private fire(at: THREE.Vector3, byHand: boolean) {
    if (this.hot > 0) return;
    this.hot = 0.1;
    if (byHand) {
      this.hands = 9;
      this.fired++;
    }
    this.goal.copy(at);
    // what is near enough to where they pointed is what they meant
    const dur = 0.24;
    let target = -1;
    let near = 0.115;
    this.targets.forEach((t, i) => {
      if (t.gone) return;
      const d = this.ahead(i, dur * 0.5, V).distanceTo(at);
      if (d < near) [near, target] = [d, i];
    });
    if (this.reduced) return this.land(at, target);
    this.sight(0);
    const s = this.shots.find((x) => !x.on) ?? this.shots[0];
    const pad = this.kit.get('pad');
    pad.updateWorldMatrix(true, false);
    this.art.worldToLocal(pad.localToWorld(s.from.copy(LENS)));
    s.to.copy(at).add(BOOTH);
    s.t = 0;
    s.dur = dur;
    s.target = target;
    s.on = true;
    this.recoil.kick(9);
    this.thumb.kick(-34);
    this.flash = 1;
    for (let i = 0; i < 7; i++) {
      V.copy(s.to).sub(s.from).normalize().multiplyScalar(0.7 + this.rnd());
      this.fx.spawn({ x: s.from.x, y: s.from.y, z: s.from.z, vx: V.x + (this.rnd() - 0.5) * 0.7, vy: V.y + (this.rnd() - 0.5) * 0.7, vz: V.z, life: 0.25, size: 1.3, accent: true, drag: 5 });
    }
  }

  private fly(dt: number) {
    this.hot = Math.max(0, this.hot - dt);
    this.shots.forEach((s, i) => {
      if (!s.on) {
        this.balls.setMatrixAt(i, NONE);
        return;
      }
      s.t += dt;
      const u = clamp01(s.t / s.dur);
      if (s.target >= 0) s.to.copy(this.targets[s.target].at).add(BOOTH);
      V.lerpVectors(s.from, s.to, u);
      V.y += Math.sin(u * Math.PI) * 0.035;
      // drawn out along its way
      Q.setFromUnitVectors(Z, U.subVectors(s.to, s.from).normalize());
      this.balls.setMatrixAt(i, M.compose(V, Q, U.set(0.85, 0.85, 1.9)));
      if (dt > 0) this.fx.spawn({ x: V.x, y: V.y, z: V.z, vx: 0, vy: 0, vz: 0, life: 0.22, size: 1.7, accent: true });
      if (u < 1) return;
      s.on = false;
      this.land(U.copy(s.to).sub(BOOTH), s.target);
    });
    this.balls.instanceMatrix.needsUpdate = true;
  }

  /** it hits: a target, the world behind them, or the frame */
  private land(at: THREE.Vector3, target: number) {
    const t = this.targets[target];
    // where it goes on to on the wall behind
    V.copy(PAD).setY(PAD.y + LENS.y).sub(BOOTH);
    const k = (SCREEN.z - at.z) / (at.z - V.z);
    const x = at.x + (at.x - V.x) * k;
    const y = at.y + (at.y - V.y) * k;
    const u = clamp01(x / SCREEN.w + 0.5);
    const v = clamp01((y - SCREEN.y) / SCREEN.h + 0.5);
    const now = this.reduced;
    if (t && !t.gone) {
      this.tally.hits++;
      if (t.family >= 0) {
        t.gone = true;
        this.tally.found[t.family] = true;
        this.burst(at, CRYSTAL[t.family as Family], 34, 1.3);
        this.world.splash(u, v, 10, now);
        this.world.restore(t.family as Family, u, v, now);
        this.ctx.kick(0.16);
      } else {
        if (!this.reduced) {
          t.turn.target += TAU * 4;
          t.turn.kick(9);
          t.size.kick(3.4);
        }
        this.world.splash(u, v, 17, now);
        this.spark(at, 12);
      }
      this.count();
      if (this.hands) this.ctx.say(t.family >= 0 ? `A crystal. ${['The reds', 'The blues', 'The greens'][t.family]} are back.` : `Hit. ${this.tally.hits} so far.`);
    } else {
      const inside = Math.abs(at.x) < WINDOW.x && at.y > WINDOW.y0 && at.y < WINDOW.y1;
      if (inside) this.world.splash(u, v, 8, now);
      else this.ctx.poke(V.set(at.x, at.y, 0.22).add(BOOTH), 0.5);
      this.spark(V.set(inside ? x : at.x, inside ? y : at.y, inside ? SCREEN.z + 0.02 : 0.24), 8);
    }
    if (this.world.cover > 0.94 && !this.party) this.win();
    if (this.reduced) this.light();
  }

  private spark(at: THREE.Vector3, n: number) {
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * TAU;
      const v = 0.3 + this.rnd() * 0.7;
      this.fx.spawn({ x: at.x + BOOTH.x, y: at.y, z: at.z + BOOTH.z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 0.2 + this.rnd() * 0.5, life: 0.4, size: 1.6, accent: true, g: 2, drag: 1.5 });
    }
  }

  private count() {
    this.lcd.draw((g, w, h) => drawLcd(g, w, h, this.tally, this.fonts));
  }

  // -------------------------------------------------------------------------
  // the party, and after
  // -------------------------------------------------------------------------

  private win() {
    this.party = this.reduced ? 0 : 7;
    this.tally.found = [true, true, true];
    for (const f of [0, 1, 2] as const) this.world.restore(f, 0.5, 0.5, this.reduced);
    this.count();
    if (this.hands || this.legs) this.ctx.say('All the colours are back.');
    if (this.reduced) return;
    this.runner.celebrate(5);
    this.hop.kick(8);
    this.tasks.after('hop', 0.7, () => this.hop.kick(7));
    this.targets.forEach((t, i) => t.family < 0 && this.tasks.after(`s${i}`, i * 0.09, () => (t.turn.target += TAU * 4)));
    for (const w of [0.15, 0.8, 1.5])
      this.tasks.after(`c${w}`, w, () => {
        for (let i = 0; i < 40; i++) this.piece(V.set(lerp(-0.66, 0.66, this.rnd()), 1.56, -0.2), CONFETTI[Math.floor(this.rnd() * CONFETTI.length)], U.set((this.rnd() - 0.5) * 1.6, 1 + this.rnd() * 1.5, 0.3 + this.rnd() * 1.1), 0.017, 3.4);
      });
    this.tasks.after('over', 7, () => this.again());
  }

  /** the colours go, and the crystals grow again */
  private again() {
    this.party = 0;
    this.world.drain();
    this.targets.forEach((t, i) => {
      if (t.family < 0 || !t.gone) return;
      this.tasks.after(`g${i}`, 0.7 + i * 0.12, () => {
        t.gone = false;
        t.size.snap(0.01);
        t.size.target = 1;
      });
    });
    this.tally.found = [false, false, false];
    this.count();
    this.wait = 2;
  }

  private burst(at: THREE.Vector3, color: string, n: number, k: number) {
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * TAU;
      const c = this.rnd() * 2 - 1;
      const r = Math.sqrt(1 - c * c);
      const v = k * (0.35 + this.rnd());
      this.piece(V.copy(at).add(BOOTH).addScaledVector(U.set(Math.cos(a) * r, c, Math.sin(a) * r), 0.03), color, U.multiplyScalar(v).add(O.set(0, 0.5, 0.35)), 0.013 + this.rnd() * 0.012, 1.5);
    }
  }

  private piece(at: THREE.Vector3, color: string, v: THREE.Vector3, size: number, life: number) {
    if (this.reduced) return;
    const i = this.spare++ % BITS;
    const b = this.bit[i];
    b.p.copy(at);
    b.v.copy(v);
    b.a = this.rnd() * TAU;
    b.w = (this.rnd() - 0.5) * 16;
    b.size = size;
    b.life = life * (0.7 + this.rnd() * 0.5);
    this.bits.setColorAt(i, new THREE.Color(color));
    this.bits.instanceColor!.needsUpdate = true;
  }

  private scatter(dt: number) {
    let any = false;
    this.bit.forEach((b, i) => {
      if (b.life <= 0 && !b.size) return;
      any = true;
      b.life -= dt;
      if (b.life <= 0) {
        b.size = 0;
        this.bits.setMatrixAt(i, NONE);
        return;
      }
      b.v.y -= 5.2 * dt;
      b.v.multiplyScalar(Math.exp(-0.9 * dt));
      b.p.addScaledVector(b.v, dt);
      b.a += b.w * dt;
      const low = b.size / 2;
      if (b.p.y < low && Math.hypot(b.p.x, b.p.z) < 1.8) {
        b.p.y = low;
        b.v.y *= -0.35;
        b.v.x *= 0.6;
        b.v.z *= 0.6;
        b.w *= 0.4;
      }
      Q.setFromEuler(E.set(b.a, b.a * 0.7, 0));
      this.bits.setMatrixAt(i, M.compose(b.p, Q, U.setScalar(b.size * Math.min(1, b.life * 4))));
    });
    if (any) this.bits.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // the visitor
  // -------------------------------------------------------------------------

  private handles() {
    const { ctx } = this;
    let shot = false;
    const play = (at: THREE.Vector3) => {
      const p = V.set(0, 0, 0);
      if (!this.meets(ctx.camera.position, this.art.localToWorld(O.copy(at)).clone(), p)) return;
      this.fire(p.clone(), true);
    };
    this.part('hit_gallery', {
      // it only needs saying once
      hint: () => (this.fired < 2 ? 'Click to fire, Space to jump' : ''),
      cursor: 'crosshair',
      // with a mouse it goes off at once; a finger may only be turning the sculpture
      press: (at) => {
        shot = !!ctx.pointer();
        if (shot) play(at);
      },
      click: (at) => {
        if (!shot) play(at);
      },
    });
    this.part('hit_belt', { hint: () => (this.legs ? '' : 'Jump'), click: () => this.jumped() });
    this.parts.push({
      meshes: [this.hitRunner],
      hint: 'Jump, or pick it up',
      liftable: true,
      click: () => this.jumped(),
      grab: (hand) => {
        if (this.reduced) return null;
        const local = (v: THREE.Vector3) => O.copy(v).sub(COURSE);
        this.runner.grab(local(hand.at));
        return {
          move: (h) => this.runner.drag(local(h.at)),
          release: (h) => this.runner.release(h.v),
        };
      },
    });
    this.part('hit_pad', {
      hint: 'Turn it over',
      cursor: 'grab',
      tint: ['pad_shell'],
      click: () => this.fire(this.goal.clone(), true),
      grab: (hand) => {
        const last = hand.at.clone();
        this.tasks.stop('untwist');
        return {
          move: (h) => {
            this.twist[0].target += (h.at.x - last.x) * 7;
            this.twist[1].target = THREE.MathUtils.clamp(this.twist[1].target - (h.at.y - last.y) * 4, -0.9, 0.9);
            last.copy(h.at);
          },
          release: () =>
            this.tasks.after('untwist', 1.8, () => {
              this.twist[0].target = Math.round(this.twist[0].target / TAU) * TAU;
              this.twist[1].target = 0;
              this.tasks.after('unwind', 2, () => (this.twist[0].snap(this.twist[0].value - this.twist[0].target), (this.twist[0].target = 0)));
            }),
        };
      },
    });
    this.part('hit_trophy', { hint: () => (this.shown.open ? '' : 'See the real game'), click: () => this.show() });
    this.parts.push({ meshes: [this.shown.hit], hint: () => (this.shown.side ? 'Put it away' : 'See it played'), click: () => this.show() });
  }

  private jumped() {
    if (this.leap(true) || this.runner.tracked) return true;
    return false;
  }

  /** the pictures in the cup: the title screen, the game being played, and back */
  private show(close = false) {
    if (!this.shown.open && !close) {
      this.hop.kick(7);
      this.shown.show();
      this.ctx.say('The game’s title screen.');
    } else if (close || this.shown.side) this.shown.hide();
    else {
      this.shown.flip();
      this.ctx.say('The game being played in front of a webcam.');
    }
    this.offer();
  }

  key(k: string) {
    if (k === ' ') {
      this.jumped();
      return true;
    }
    if (k === 'Escape' && this.shown.open) {
      this.show(true);
      return true;
    }
    return false;
  }

  private offer() {
    const list = this.actions;
    list.length = 0;
    const s = this.shown;
    list.push(
      { id: 'fire', label: 'Fire at the next target', run: () => this.next() },
      { id: 'jump', label: 'Jump', run: () => void this.jumped() },
      { id: 'media', label: !s.open ? 'Show the real game' : s.side ? 'Put the picture away' : 'Show it being played', run: () => this.show() },
    );
    this.ctx.changed();
  }

  /** a shot at whatever is most worth hitting */
  private next() {
    const i = this.pick();
    if (i < 0) return;
    this.hands = 9;
    this.fire(this.ahead(i, 0.12, new THREE.Vector3()), true);
  }

  private pick() {
    const at = (i: number) => this.targets[i].at;
    const gem = this.targets.findIndex((t) => t.family >= 0 && !t.gone);
    if (this.turn++ % 2 && gem >= 0) return gem;
    // a plain target on the upper lane, the calmest one
    let best = -1;
    this.targets.forEach((t, i) => {
      if (t.family >= 0 || !t.turn.settled || at(i).y < 0.8) return;
      if (best < 0 || Math.abs(at(i).x - Math.sin(this.turn * 2.3) * 0.35) < Math.abs(at(best).x - Math.sin(this.turn * 2.3) * 0.35)) best = i;
    });
    return best >= 0 ? best : gem;
  }

  tech(id: string | null) {
    if (!id) return;
    if (id === 'tensorflow') this.jumped();
    else if (id === 'nextjs' && !this.shown.open) this.show();
    else if (id === 'espressif') {
      // it turns round so its nose can be seen
      this.twist[0].target = TAU;
      this.tasks.after('unwind', 2.2, () => (this.twist[0].snap(this.twist[0].value - TAU), (this.twist[0].target = 0)));
    } else for (let i = 0; i < 3; i++) this.tasks.after(`t${i}`, i * 0.28, () => this.next());
  }

  // -------------------------------------------------------------------------
  // time
  // -------------------------------------------------------------------------

  assemble(k: number) {
    super.assemble(k);
    for (const o of this.plain) if (o !== this.ring) o.visible = k > 0.96;
  }

  protected begin(mode: EnterMode) {
    this.fired = 0;
    if (mode !== 'still') return;
    // without motion: most of the world has its colour, and one crystal is left
    if (this.world.cover) return;
    for (const i of [1, 6]) {
      const t = this.targets[i];
      t.gone = true;
      this.tally.found[t.family] = true;
      this.world.restore(t.family as Family, 0.5, 0.5, true);
    }
    this.count();
    this.light();
  }

  protected tick(dt: number, m: Motion) {
    const live = this.here && dt > 0 && !this.reduced;
    this.hands = Math.max(0, this.hands - dt);
    this.party = Math.max(0, this.party - dt);
    if (live) this.along += CHAIN_SPEED * dt;
    for (const t of this.targets) {
      t.turn.step(dt);
      t.size.step(dt);
    }
    this.hang();
    this.race(dt);

    // who aims
    const mine = this.here && this.pointed(U);
    if (mine) this.goal.copy(U);
    this.ring.visible = this.here && (mine || this.chosen >= 0);
    if (live && !this.hands && !mine && !this.party && !this.shown.open) {
      this.wait -= dt;
      if (this.chosen < 0 && this.wait < 0.55) this.chosen = this.pick();
      if (this.chosen >= 0) {
        this.goal.copy(this.ahead(this.chosen, 0.12, U));
        if (this.wait <= 0) {
          this.fire(this.goal.clone(), false);
          this.chosen = -1;
          this.wait = 1.7;
        }
      }
    } else this.chosen = -1;
    this.sight(dt);
    this.fly(dt);
    this.scatter(dt);
    this.world.update(this.here || this.reduced ? dt : 0);
    if (this.t - this.blink > 0.06) {
      this.blink = this.t;
      this.light();
    }

    this.hop.step(dt);
    const cup = this.kit.get('cup');
    cup.position.y = 0.236 + Math.max(0, this.hop.value) * 0.16;
    cup.rotation.z = this.shown.open ? toward(cup.rotation.z, -0.3, 8, dt) : toward(cup.rotation.z, 0, 8, dt);
    this.shown.update(dt, m.yaw);
  }
  private blink = 0;

  /** a shot from the previous stop comes in on the middle of the picture */
  handover(to: 'next' | 'prev') {
    return to === 'prev' ? HIT : null;
  }

  receive() {
    if (this.reduced) return;
    this.world.splash(0.5, 0.52, 21, false);
    this.spark(V.set(0, SCREEN.y + 0.02, SCREEN.z + 0.05).sub(BOOTH), 16);
  }

  shadows(pen: ShadowPen) {
    pen(BOOTH.x, BOOTH.z, 0.88, 0.24, 0, 0.6, 1);
    pen(-0.04, 0.02, 0.8, 0.15, 0, 0.36, 1);
    pen(PAD.x, PAD.z, 0.15, 0.15, 0, 0.5, 0);
    pen(-0.93, 0.42, 0.17, 0.16, -0.24, 0.5, 1);
    const y = Math.max(0, this.runner.high);
    pen(COURSE.x + RUN_X, 0.02, 0.09, 0.06, 0, 0.3 * smooth(1 - clamp01(y * 3)), 0);
  }

  dispose() {
    super.dispose();
    this.world.dispose();
    this.runner.dispose();
    this.shown.dispose();
    this.lcd.texture.dispose();
    for (const o of this.plain) if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
  }
}
