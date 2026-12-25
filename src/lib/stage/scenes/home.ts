import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { Seal } from '../cast/seal';
import { Arm, type Move, type Pose } from '../cast/arm';
import { createSugar } from '../cast/sugar';
import { Cable } from '../stipple/cable';
import { createOil } from '../stipple/oil';
import { createLamp } from '../stipple/lamp';
import { clamp01, smooth, win } from './motion';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * The homepage: a small seal of felt with a headset that reads its mind, and
 * the industrial robot the headset steers. Between them they put one
 * strawberry on one crème brûlée.
 *
 * At rest it looks at the visitor and smiles. When somebody touches the arm or
 * the berry it goes to work: the lamp on the headset lights, it frowns with
 * effort, a signal runs down the cable, and the arm takes the berry, turns it
 * over in thought and sets it down to the millimetre. The seal inspects that,
 * and is very pleased. Asked again, it finds something to improve. Left alone,
 * it sometimes does so by itself.
 */

/** where they stand on the plate, and which way (rad) */
const SEAL = { x: -0.56, z: -0.2, yaw: 0.36, size: 1 };
const ARM = { x: 0.92, z: 0.08, yaw: -Math.PI / 2 + 0.06, size: 1.12 };
const TABLE = { x: 0.25, z: 0.2 };
/** on the table (its own frame) */
const DISH = { x: -0.12, z: 0.0 };
const CUP = { x: 0.2, z: 0.05 };
const TOP = 0.26;
/** how deep the berry's tip stands in the cup and in the cream, and where the pads take it above that */
const IN_CUP = 0.036;
const IN_CREAM = TOP + 0.138 + 0.01;
const GRIP = 0.102;
/** pads: apart, and round the fruit */
const OPEN = 0.19;
const SHUT = 0.123;
/** folded, ready, over the cup */
const REST: Pose = { round: 0, out: 0.5, high: 0.74, tilt: 0.42, roll: 0.35, grip: 0.14 };

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/** what the engineers drew on the table: where the dish goes, where the berry waits, and the way between */
const PLAN = /* glsl */ `
uniform vec4 uSpots[3];
float line(float d, float w) { float a = fwidth(d) * 0.8; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  if (at.y > ${(TOP - 0.004).toFixed(4)}) {
    vec2 d = at.xz - vec2(${DISH.x.toFixed(4)}, ${DISH.z.toFixed(4)});
    vec2 c = at.xz - vec2(${CUP.x.toFixed(4)}, ${CUP.z.toFixed(4)});
    float r = length(d), q = length(c);
    float ink = line(r - 0.212, 0.0011);
    float turn = atan(d.y, d.x) / 6.2831853 * 72.0;
    ink = max(ink, line(fract(turn + 0.5) - 0.5, 0.06) * step(0.216, r) * step(r, mod(floor(turn + 0.5), 6.0) < 0.5 ? 0.232 : 0.224));
    // the axes of both, with a gap where something stands
    float ends = step(r, 0.262) + step(q, 0.092);
    ink = max(ink, line(at.z - 0.0, 0.0008) * step(0.2, r) * step(0.054, q) * step(-0.36, at.x) * step(at.x, 0.33) * step(0.35, fract(at.x * 26.0)));
    ink = max(ink, (line(d.x, 0.0008) * step(r, 0.25) + line(c.x, 0.0008) * step(q, 0.085)) * clamp(ends, 0.0, 1.0));
    ink = max(ink, line(q - 0.066, 0.001));
    hi = mix(hi, hi * 0.36, ink * 0.75);
    float dim = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 s = uSpots[i];
      dim = max(dim, s.w * (1.0 - smoothstep(0.35, 1.0, length(at.xz - s.xy) / s.z)));
    }
    hi *= 1.0 - 0.62 * dim;
    lo *= 1.0 - 0.4 * dim;
  }
}
`;

export async function createHome(ctx: SceneContext): Promise<StageScene> {
  const s = new Home(ctx);
  await s.build();
  return s;
}

type Look = 'viewer' | 'berry' | 'dish';

class Home extends Sculpture {
  readonly scale = 1.17;
  private seal!: Seal;
  private arm!: Arm;
  private cable!: Cable;
  private berry!: THREE.Object3D;
  private lamp!: THREE.ShaderMaterial;
  private readonly spots = [new THREE.Vector4(DISH.x, DISH.z, 0.25, 0.75), new THREE.Vector4(CUP.x, CUP.z, 0.075, 0.6), new THREE.Vector4(0, 0, 0.1, 0)];
  private over!: THREE.Vector4;
  /** what the seal has its eyes on */
  private look: Look = 'viewer';
  /** the berry is on the dessert */
  private served = false;
  private working = false;
  /** a mouse is on something that can be touched */
  private near = false;
  /** how brightly the headset's lamp is lit, and where that is going */
  private glow = 0;
  private lit = 0.16;
  /** seconds of peace, and how often it has improved its work without being asked */
  private calm = 0;
  private fuss = 0;
  /** which way the berry was left facing */
  private facing = 0;
  private arrive = Infinity;

  async build() {
    const [kit, seal] = await Promise.all([
      Kit.load(this.ctx, 'home', {}, (k) => {
        const sugar = createSugar(k.get('caramel').userData.inner as number);
        k.get('caramel').material = k.own(sugar);
        this.over = sugar.uniforms.uOver.value as THREE.Vector4;
        this.lamp = createLamp('#22C46B', '#123A26');
        k.get('lamp').material = k.own(this.lamp);
        k.get('top').material = k.own(
          createOil(
            { light: ['#C89560', '#C08C57'], dark: ['#3B2414', '#5A3B22'], second: ['#DDB07C', '#D6A872'], along: 'x', span: [0.8, 0.42], strokes: 0.5, gloss: 0.18, baked: true, paint: PLAN },
            { uSpots: { value: this.spots } },
          ),
        );
      }),
      Seal.load(this.ctx),
    ]);
    this.use(kit);
    this.seal = seal;
    seal.group.position.set(SEAL.x, 0, SEAL.z);
    seal.group.rotation.y = SEAL.yaw;
    seal.group.scale.setScalar(SEAL.size);
    this.art.add(seal.group);
    // the headset is the seal's from now on
    const headset = kit.get('headset');
    seal.wear(headset);
    const arm = kit.get('arm');
    arm.position.set(ARM.x, 0, ARM.z);
    arm.rotation.y = ARM.yaw;
    arm.scale.setScalar(ARM.size);
    kit.get('table').position.set(TABLE.x, 0, TABLE.z);
    kit.get('dish').position.set(DISH.x, TOP, DISH.z);
    kit.get('cup').position.set(CUP.x, TOP, CUP.z);
    this.arm = new Arm(kit);
    this.berry = kit.get('berry');
    this.cable = new Cable({ thick: 0.0125, length: 1.9, light: ['#B9C1BB', '#7F8983'], dark: ['#2B322E', '#2C332F'], floor: 0.014 });
    kit.own(this.cable.material);
    this.art.add(this.cable.mesh);
    this.ctx.prepare(this.cable.mesh);

    const touch = { cursor: 'pointer', hover: (on: boolean) => this.notice(on) };
    this.part(['base', 'turret', 'upper', 'fore', 'fork', 'wrist', 'hand', 'finger_l', 'finger_r', 'berry', 'leaves', 'cup'], { ...touch, click: () => this.serve() });
    this.parts.push({ meshes: [seal.body, seal.left as THREE.Mesh, seal.right as THREE.Mesh], ...touch, click: () => this.greet() });
    this.actions.push({ id: 'serve', label: 'Place the strawberry', run: () => this.serve() }, { id: 'greet', label: 'Say hello to the seal', run: () => this.greet() });
    this.ready();
    this.settle();
  }

  // --- places -----------------------------------------------------------------

  /** where the berry stands (its tip), in the art's frame */
  private spot(served: boolean, out = new THREE.Vector3()) {
    const s = served ? DISH : CUP;
    return out.set(TABLE.x + s.x, served ? IN_CREAM : TOP + IN_CUP, TABLE.z + s.z);
  }

  /** the pads round the berry there, `up` above its place */
  private at(served: boolean, up = 0) {
    this.spot(served, V);
    V.y += GRIP;
    return this.arm.over(V, up);
  }

  /** the berry stands on its own again */
  private put(served: boolean, facing: number) {
    this.art.attach(this.berry);
    this.spot(served, this.berry.position);
    this.berry.quaternion.setFromAxisAngle(UP, facing);
    this.berry.scale.setScalar(1);
    this.served = served;
    this.facing = facing;
  }

  // --- the work ---------------------------------------------------------------

  /** somebody touched the arm or the strawberry */
  private serve() {
    if (this.working || this.arrive < 2.2) return;
    const again = this.served;
    if (this.reduced) {
      this.put(true, this.facing + (again ? 0.6 : 0));
      this.seal.feels('proud', true);
      this.look = 'dish';
      this.lit = 1;
      this.tasks.after('calm', 2.4, () => this.relax());
      this.ctx.say('The robot arm has placed the strawberry on the crème brûlée. The seal is proud.');
      return;
    }
    this.job(again, again ? 1.9 : Math.PI, 1);
    this.ctx.say(
      again
        ? 'The seal frowns with concentration. The robot arm lifts the strawberry, turns it and puts it back a little better. The seal is proud.'
        : 'The seal frowns with concentration. The robot arm picks up the strawberry, turns it carefully and places it on the crème brûlée. The seal inspects it and is proud.',
    );
  }

  /** the arm takes the berry from where it is, turns it, and sets it on the dessert */
  private job(again: boolean, turn: number, care: number) {
    const { arm, seal } = this;
    this.working = true;
    this.calm = 0;
    this.tasks.clear();
    this.lit = 1;
    // one signal down the cable, and another every now and then while it works
    const send = (n: number) =>
      this.tasks.run(
        'signal',
        0.55,
        (u) => this.cable.signal(smooth(u), Math.sin(Math.PI * clamp01(u * 1.02)) ** 0.5),
        () => (this.cable.signal(0, 0), n > 0 && this.tasks.after('again', 0.62, () => send(n - 1))),
        0.12,
      );
    send(again ? 3 : 5);
    this.tasks.after('focus', 0.08, () => {
      seal.feels('focus');
      this.look = 'berry';
    });
    // its two fingers to the left and right of the berry, as the visitor sees it
    const roll = (Math.round(arm.pose.roll / Math.PI - 0.5) + 0.5) * Math.PI + (again ? 0.15 : 0.1);
    const lift = again ? 0.17 : 0.27;
    const moves: Move[] = [
      // it draws back a little before it goes: something heavy is about to move
      { dur: 0.42, to: { high: arm.pose.high + 0.035, tilt: 0.24, grip: OPEN } },
      { dur: 0.78, to: { ...this.at(again, 0.15), tilt: 0, roll, grip: OPEN } },
      { dur: 0.52, to: { ...this.at(again) } },
      { dur: 0.1 },
      { dur: 0.3, to: { grip: SHUT }, then: () => this.take() },
      { dur: 0.62, to: { ...this.at(again, lift) } },
      // over there, and turned on the way: the best side goes to the front
      { dur: again ? 0.85 : 1.25, to: { ...this.at(true, again ? 0.15 : 0.23), roll: roll + turn }, over: again ? 0 : 0.03, first: () => (this.look = 'dish') },
      { dur: 0.16 },
      { dur: 0.72 + 0.1 * care, to: { ...this.at(true, 0.012) } },
      { dur: 0.36, to: { ...this.at(true), roll: roll + turn - 0.07 } },
      { dur: 0.14 },
      { dur: 0.24, to: { grip: OPEN }, first: () => this.leaveIt(), then: () => this.inspect() },
      { dur: 0.62, to: { ...this.at(true, 0.24), grip: OPEN } },
      { dur: 0.95, to: { ...REST, roll: roll + turn + 0.4 }, over: 0.02 },
    ];
    arm.play(moves);
  }

  /** the pads close on it */
  private take() {
    this.arm.hand.attach(this.berry);
  }

  /** and let it go where it belongs */
  private leaveIt() {
    this.berry.getWorldQuaternion(Q);
    this.art.getWorldQuaternion(this.berry.quaternion).invert().multiply(Q);
    W.set(0, 0, 1).applyQuaternion(this.berry.quaternion);
    this.put(true, Math.atan2(W.x, W.z));
  }

  /** the seal looks at what it has done */
  private inspect() {
    const { seal } = this;
    this.lit = 0.4;
    this.tasks.stop('again');
    this.tasks.stop('signal');
    this.cable.signal(0, 0);
    seal.feels('curious');
    seal.lean.target = 0.13;
    this.look = 'dish';
    this.tasks.after('glad', 0.85, () => {
      seal.feels('glad');
      seal.bounce(1);
      seal.arms.r[1].velocity += 6;
      seal.arms.l[1].velocity += 6;
    });
    this.tasks.after('proud', 2.15, () => seal.feels('proud'));
    this.tasks.after('calm', 4.1, () => this.relax());
  }

  /** back to smiling at the visitor */
  private relax() {
    this.working = false;
    this.look = 'viewer';
    this.lit = 0.16;
    this.calm = 0;
    this.seal.feels(this.near ? 'curious' : 'rest', this.reduced);
  }

  /** somebody points at something */
  private notice(on: boolean) {
    this.near = on;
    if (this.working || this.arrive < 2.2) return;
    this.tasks.stop('greet');
    this.seal.feels(on ? 'curious' : 'rest', this.reduced);
    if (!this.arm.busy) this.arm.play([{ dur: 0.35, to: { grip: on ? 0.175 : REST.grip } }]);
  }

  /** the seal itself is touched */
  private greet() {
    if (this.working || this.arrive < 2.2) return;
    const { seal } = this;
    if (this.reduced) {
      seal.feels('glad', true);
      this.tasks.after('greet', 1.6, () => seal.feels('rest', true));
      this.ctx.say('The seal beams at you.');
      return;
    }
    this.calm = 0;
    seal.feels('surprised');
    seal.tall.velocity += 0.7;
    this.tasks.after('greet', 0.55, () => {
      seal.feels('glad');
      seal.bounce(0.9);
      // a wave with the flipper that is free
      this.tasks.run('wave', 1.15, (u) => (seal.arms.l[1].target = SIT.l[1] + Math.sin(Math.PI * smooth(u)) * (1.15 + 0.28 * Math.sin(u * 19))), () => (seal.arms.l[1].target = SIT.l[1]));
      this.tasks.after('greet', 1.5, () => seal.feels(this.near ? 'curious' : 'rest'));
    });
    this.ctx.say('The seal looks up, beams at you and waves a flipper.');
  }

  // --- coming and going ---------------------------------------------------------

  /** everything where it was left for the next visitor */
  private ready() {
    this.tasks.clear();
    this.working = false;
    this.look = 'viewer';
    this.calm = this.fuss = 0;
    this.lit = this.glow = 0.16;
    this.cable.signal(0, 0);
    this.seal.rest();
    this.seal.nextBlink = 1.4;
    for (const side of ['l', 'r'] as const) SIT[side].forEach((v, i) => this.seal.arms[side][i].snap(v));
    this.put(false, 0);
    this.arm.stand(REST);
  }

  protected begin(mode: EnterMode) {
    this.ready();
    this.arrive = Infinity;
    if (mode === 'intro') {
      // the arm unfolds while the seal looks up
      this.arrive = 0;
      this.arm.stand({ round: 0.42, out: 0.27, high: 0.52, tilt: 0.9, roll: -0.6, grip: 0.02 });
      this.arm.play([{ dur: 0.1 }, { dur: 1.35, to: REST, over: 0.05 }]);
      this.seal.nod.snap(0.2);
      this.seal.nextBlink = 0.55;
    }
  }

  leave() {
    super.leave();
    this.near = false;
  }

  protected tick(dt: number, m: Motion) {
    if (this.arrive < 2.2) this.arrive += dt;
    const { seal, arm } = this;
    this.calm += dt;
    // left alone, it finds that the berry could stand a touch better
    if (this.here && this.served && !this.working && !this.near && !this.reduced && this.fuss < 2 && this.calm > (this.fuss ? 38 : 17)) {
      this.fuss++;
      this.nudge();
    }
    this.attend();
    seal.lids(dt, this.t, this.here && !this.reduced);
    seal.step(dt, this.t);
    arm.step(dt);
    this.glow = toward(this.glow, this.lit, this.lit > this.glow ? 14 : 4, dt);
    this.settle();
  }

  /** a correction of less than anybody could see */
  private nudge() {
    const { arm, seal } = this;
    this.working = true;
    this.lit = 0.8;
    seal.feels('focus');
    this.look = 'dish';
    const roll = arm.pose.roll;
    arm.play([
      { dur: 0.95, to: { ...this.at(true, 0.13), tilt: 0, grip: OPEN } },
      { dur: 0.5, to: this.at(true) },
      { dur: 0.35, to: { grip: SHUT }, then: () => this.take() },
      { dur: 0.3 },
      { dur: 0.5, to: { roll: roll + 0.12 } },
      { dur: 0.35 },
      { dur: 0.24, to: { grip: OPEN }, first: () => this.leaveIt(), then: () => (seal.feels('proud'), (this.lit = 0.3)) },
      { dur: 0.55, to: { ...this.at(true, 0.22) } },
      { dur: 0.9, to: { ...REST, roll: roll + 0.12 }, then: () => this.relax() },
    ]);
  }

  /** the seal turns to what it has its eyes on */
  private attend() {
    const { seal } = this;
    const { group } = seal;
    if (this.look === 'viewer') {
      // it keeps looking at the visitor while they turn the plate, as far as a neck allows
      V.copy(this.ctx.camera?.position ?? W.set(0, 1.1, 6));
      group.worldToLocal(V);
      const yaw = Math.atan2(V.x, V.z);
      const far = Math.abs(yaw);
      seal.look(Math.sign(yaw) * Math.min(far, 0.95) * (1 - smooth(win(far, 1.7, 2.3))), this.working ? 0.05 : 0.02);
      return;
    }
    if (this.look === 'berry') this.berry.getWorldPosition(V);
    else V.copy(this.spot(true, V)).setY(IN_CREAM + 0.07).applyMatrix4(this.art.matrixWorld);
    group.worldToLocal(V);
    // (not quite all the way: its face is half of the story)
    seal.lookAt(V, 0.72);
  }

  /** cable, lamp and shadows follow what moves */
  private settle() {
    const { cable, seal, berry } = this;
    this.lamp.uniforms.uOn.value = this.glow;
    // from the cushion over its ear, down behind it, along the floor and up into the arm's foot
    V.set(0.388, 0.655, 0.0);
    seal.place(V, W);
    this.art.worldToLocal(cable.a.copy(W));
    V.set(0.62, 0.56, -0.2);
    seal.place(V, W);
    this.art.worldToLocal(cable.b.copy(W));
    cable.d.set(ARM.x - 0.04, 0.03, ARM.z - 0.2);
    cable.c.set(ARM.x - 0.42, -0.1, ARM.z - 0.44);
    // under the berry it is darker, the nearer the darker
    berry.getWorldPosition(V);
    this.art.worldToLocal(V);
    const x = V.x - TABLE.x;
    const z = V.z - TABLE.z;
    const above = Math.max(0, V.y - IN_CREAM);
    const dish = Math.hypot(x - DISH.x, z - DISH.z);
    this.over.set(x - DISH.x, z - DISH.z, 0.062 + above * 0.3, 0.95 * clamp01(1 - above / 0.42) * (dish < 0.3 ? 1 : 0));
    const table = Math.max(0, V.y - TOP - IN_CUP);
    this.spots[2].set(x, z, 0.075 + table * 0.35, 0.5 * clamp01(1 - table / 0.5) * clamp01((dish - 0.19) / 0.05));
  }

  assemble(k: number) {
    super.assemble(k);
    this.seal.assemble(k);
  }

  shadows(pen: ShadowPen) {
    this.seal.shadows(pen, SEAL.x, SEAL.z, SEAL.yaw, SEAL.size);
    pen(TABLE.x, TABLE.z, 0.46, 0.28, 0, 0.62);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pen(TABLE.x + sx * 0.368, TABLE.z + sz * 0.198, 0.032, 0.032, 0, 0.85);
    pen(ARM.x, ARM.z, 0.2, 0.2, 0, 0.95);
  }

  dispose() {
    this.cable.dispose();
    this.seal.dispose();
    super.dispose();
  }
}

/** how it holds its flippers: [forward, out]; the one next to the table lies on it */
const SIT = { l: [0.1, 0.12], r: [0.75, 0.42] } as const;
