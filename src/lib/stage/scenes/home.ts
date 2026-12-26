import * as THREE from 'three';
import { Kit, Sculpture, type Look } from './kit';
import { Arm } from './arm';
import { Seal } from './seal';
import { createSugar } from './dessert.sugar';
import { ARM, DISH, FRUIT, SIZE, STANDS, STORY, SUGAR, TAKE, WHEN, feeding, handAt, handed, unfold, type Cue } from './home.feeding';
import { WHEN as OPENING } from '../opening.times';
import { Cable } from '../stipple/cable';
import { toward } from './kit';
import { clamp01, easeOut, smooth, win } from './motion';
import type { Joints } from './arm.reach';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * The homepage: a crème brûlée, on it a small seal of whipped cream, and on
 * its head far too much engineering. The helmet steers a robot arm, and the
 * arm feeds the seal a strawberry.
 *
 * It does so once, by itself, when a visitor comes to this page for the first
 * time (home.feeding.ts has the way of it and the times). After that the seal
 * sits there and is content, until somebody touches the strawberry or the arm.
 *
 * In the opening all of it is under a silver dome first: the seal asleep, the
 * arm folded up beside it. It wakes when the dome has gone.
 */

/** nobody who has just arrived should miss the beginning (s) */
const SOON = 0.7;
/** how long the arm takes to unfold (s) */
const UNFOLDS = 1.25;

/** what is left of a strawberry where somebody has bitten into it */
const FLESH = /* glsl */ `
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float r = length(at.xz) / 0.098;
  float a = atan(at.z, at.x);
  // pale in the middle, with fine pale threads out to the red under the skin
  float thread = 0.5 + 0.5 * sin(a * 23.0 + 2.0 * sin(a * 5.0));
  vec3 pale = vec3(0.93, 0.62, 0.47);
  vec3 pink = vec3(0.80, 0.2, 0.13);
  vec3 col = mix(pale, pink, smoothstep(0.25, 0.92, r + 0.16 * (thread - 0.5) * smoothstep(0.15, 0.5, r)));
  col = mix(col, vec3(0.96, 0.78, 0.64), (1.0 - smoothstep(0.1, 0.2, r)) * 0.7);
  hi = col;
  lo = col * vec3(0.42, 0.24, 0.2);
}
`;

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();

export async function createHome(ctx: SceneContext): Promise<StageScene> {
  const s = new Home(ctx);
  await s.build();
  return s;
}

class Home extends Sculpture {
  readonly tall = 1.4;
  private seal!: Seal;
  private arm!: Arm;
  private tools!: Kit;
  private cable!: Cable;
  private sugar!: THREE.ShaderMaterial;
  private berry!: THREE.Object3D;
  private bites!: { value: number };
  private readonly dish = new THREE.Group();
  private readonly plan = feeding();
  /** seconds into the feeding; nothing: it isn't going on */
  private clock = Infinity;
  private next = 0;
  /** it has happened (or had begun when the visitor left), so it won't again by itself */
  private done = false;
  /** the strawberry has been bitten into */
  private bitten = false;
  private near = false;
  /** how far the arm is out of its sleep */
  private up = 1;
  /** how brightly the lamps are lit, and where that is going */
  private glow = 0;
  private lit = 0;
  private readonly q: Joints = [0, 0, 0, 0, 0, 0];
  private readonly hand = { at: new THREE.Vector3(), way: new THREE.Vector3(), side: new THREE.Vector3() };

  async build() {
    const fruit: Partial<Look> = {};
    const [kit, tools] = await Promise.all([
      Kit.load(this.ctx, 'dessert', { bitten: fruit }, (k) => {
        this.sugar = createSugar(new THREE.Vector2(0, 0), SIZE);
        k.get('caramel').material = k.own(this.sugar);
        this.seal = new Seal(k, SIZE);
        k.dress(k.get('flesh'), { as: 'ink', light: ['#F0A58A', '#F0A58A'], dark: ['#7A2A1C', '#7A2A1C'], from: 0.5, to: -0.3, soft: 0.8, pale: 0.8, edge: 0, ao: 0.5, gloss: 0.12, paint: FLESH });
        this.seeds(k);
      }),
      Kit.load(this.ctx, 'arm', {}, (k) => (this.arm = new Arm(k))),
    ]);
    this.use(kit);
    this.tools = tools;
    this.art.add(this.dish, tools.root);
    this.dish.position.copy(DISH);
    this.dish.scale.setScalar(SIZE);
    kit.scaled(SIZE);
    for (const n of ['ramekin', 'caramel', 'seal', 'stand', 'dish']) this.dish.add(kit.get(n));
    this.berry = kit.get('berry');
    this.art.add(this.berry);
    this.berry.scale.setScalar(FRUIT);
    tools.root.position.copy(ARM);
    this.cable = new Cable({ thick: 0.0115, length: 1.7, light: ['#7C827E', '#5C625E'], dark: ['#161917', '#151816'], floor: 0.0125 });
    kit.own(this.cable.material);
    this.art.add(this.cable.mesh);
    this.ctx.prepare(this.cable.mesh);

    const again = { cursor: 'pointer', hover: (on: boolean) => (this.near = on), click: () => this.again() };
    this.parts.push({ ...again, meshes: Arm.MESHES.map((n) => tools.get(n)) });
    this.part(['berry', 'bitten', 'flesh', 'leaves'], again);
    this.part(['seal', 'helm'], { click: () => this.seal.blink() });
    this.actions.push({ id: 'feed', label: 'Feed the seal the strawberry', run: () => this.again() });
    this.whole(true);
    this.settle();
  }

  /** the seeds that were on what it has eaten go with it */
  private seeds(k: Kit) {
    const m = k.get('seeds');
    const at = m.userData.bites as number[];
    const balls = Array.from({ length: at.length / 4 }, (_, i) => new THREE.Vector4(...(at.slice(i * 4, i * 4 + 4) as [number, number, number, number])));
    this.bites = { value: 0 };
    k.dress(m, {
      as: 'ink',
      light: ['#E2BE6B', '#E2BE6B'],
      dark: ['#7A5520', '#7A5520'],
      edge: 0,
      deform: /* glsl */ `
uniform vec4 uBalls[${balls.length}];
uniform float uBitten;
void deform(inout vec3 p, inout vec3 n) {
  for (int i = 0; i < ${balls.length}; i++) if (uBitten > 0.5 && length(p - uBalls[i].xyz) < uBalls[i].w + 0.004) p = vec3(0.0, 0.2, 0.0);
}
`,
      uniforms: { uBalls: { value: balls }, uBitten: this.bites },
    });
  }

  // --- the strawberry ---------------------------------------------------------

  private whole(yes: boolean) {
    const { kit } = this;
    this.bitten = !yes;
    (kit.get('berry').material as THREE.Material).visible = yes;
    for (const n of ['bitten', 'flesh']) kit.get(n).visible = !yes;
    this.bites.value = yes ? 0 : 1;
  }

  /** it is there (1), or gone to dots (0) */
  private fruit(k: number) {
    for (const n of ['berry', 'bitten', 'flesh', 'seeds', 'leaves']) this.kit.uniforms(n).uAppear.value = k;
    this.berry.visible = k > 0;
  }

  /** where it is at this moment of the feeding */
  private carry(t: number) {
    const { berry, hand, plan } = this;
    if (t < WHEN.takes) {
      berry.position.copy(STANDS.at);
      berry.quaternion.copy(STANDS.q);
    } else if (t < WHEN.lies) {
      handed(hand, Q);
      berry.position.copy(plan.inHand.at).applyQuaternion(Q).add(hand.at);
      berry.quaternion.copy(Q).multiply(plan.inHand.q);
    } else {
      berry.position.copy(plan.rests.at);
      berry.quaternion.copy(plan.rests.q);
    }
  }

  // --- the feeding ------------------------------------------------------------

  private cue(c: Cue) {
    const { seal } = this;
    if (c.feel) seal.feel(c.feel);
    if (c.eyes) [seal.gaze.x, seal.gaze.y] = c.eyes;
    if (c.head) [seal.turn.target, seal.nod.target] = c.head;
    if (c.lit !== undefined) this.lit = c.lit ? 1 : 0;
    if (c.push) seal.tall.velocity += c.push;
    if (c.bite) this.whole(false);
  }

  private play(from: number) {
    this.done = true;
    this.tasks.clear();
    this.clock = from;
    this.next = STORY.findIndex(({ t }) => t >= from);
  }

  /** a visitor would like to see it (again) */
  private again() {
    if (this.clock < Infinity || this.tasks.has('fresh')) return;
    if (this.reduced) {
      this.finish();
      this.seal.feel('proud', true);
      this.tasks.after('happy', 1.8, () => this.seal.feel('happy', true));
      this.ctx.say('The seal has had a bite of the strawberry and is delighted.');
      return;
    }
    this.ctx.say('The seal concentrates. The robot arm picks up the strawberry, misses its mouth by a little, tries again and feeds it a bite. The seal is delighted.');
    if (!this.bitten) return this.play(WHEN.sees - 0.05);
    // a new strawberry first
    this.done = true;
    this.tasks.clear();
    this.cue({ t: 0, feel: 'curious', eyes: [-1, -0.3], head: [-0.36, 0.05] });
    this.tasks.run('fresh', 0.95, (u) => {
      if (u > 0.45 && this.bitten) {
        this.whole(true);
        this.carry(0);
      }
      this.fruit(u < 0.4 ? 1 - smooth(u / 0.4) : easeOut(win(u, 0.5, 1)));
    }, () => (this.fruit(1), this.play(WHEN.asks - 0.05)));
  }

  /** as it is when it has eaten */
  private finish() {
    this.tasks.clear();
    this.clock = Infinity;
    this.done = true;
    this.fruit(1);
    this.whole(false);
    this.carry(Infinity);
    this.lit = this.glow = 0;
    this.up = 1;
    this.seal.rest('happy');
    this.seal.nextBlink = 2;
    this.settle();
  }

  // --- coming and going ---------------------------------------------------------

  doze() {
    this.tasks.clear();
    this.up = 0;
    this.seal.rest('asleep');
    this.seal.nod.snap(0.1);
    this.seal.nod.target = 0.1;
    this.seal.step(0, this.t);
    this.settle();
  }

  protected begin(mode: EnterMode) {
    if (mode === 'still') return this.finish();
    if (mode === 'intro') {
      // the dome is on its way up
      const from = OPENING.lifts;
      this.tasks.run('unfold', UNFOLDS, (u) => (this.up = u), undefined, OPENING.unfolds - from);
      this.tasks.after('wake', OPENING.wakes - from, () => {
        this.seal.feel('happy');
        this.seal.nod.target = 0;
        this.seal.tall.velocity += 0.24;
        this.seal.nextBlink = 0.55;
      });
      this.tasks.after('soon', OPENING.done + 0.1 - from, () => this.play(0));
      return;
    }
    if (this.up < 1) {
      // (the opening was cut short)
      this.up = 1;
      this.seal.rest('happy');
    }
    if (!this.done) this.tasks.after('soon', SOON, () => this.play(0));
  }

  leave() {
    super.leave();
    this.near = false;
    // half way through: the rest of it has happened when they come back
    if (this.clock < Infinity || this.tasks.has('fresh') || this.tasks.has('soon')) this.finish();
  }

  protected tick(dt: number, _m: Motion) {
    const { seal } = this;
    if (this.clock < Infinity) {
      this.clock += dt;
      while (this.next < STORY.length && STORY[this.next].t <= this.clock) this.cue(STORY[this.next++]);
      if (this.next === STORY.length) {
        this.clock = Infinity;
        seal.nextBlink = 2.4;
      }
    }
    seal.lid(dt, this.t, this.here && !this.reduced);
    seal.step(dt, this.t);
    this.glow = toward(this.glow, this.lit, this.lit > this.glow ? 12 : 4, dt);
    this.settle();
  }

  /** arm, strawberry, lamps, cable and shadows, as they are now */
  private settle() {
    const { arm, seal, cable, plan, hand, q } = this;
    const t = Math.min(this.clock, plan.path.end);
    const open = this.clock < Infinity ? plan.path.at(t, q) : (unfold(this.up, plan.rest, q), plan.idle);
    // (somebody is about to touch it: its fingers know)
    arm.set(q, open);
    handAt(q, hand);
    if (!this.tasks.has('fresh')) this.carry(this.clock < Infinity ? t : this.bitten ? Infinity : 0);
    if (seal.lamp) seal.lamp.uniforms.uOn.value = this.glow;
    arm.lamp.uniforms.uOn.value = this.glow;
    // from the helmet it goes up a little and over behind the strawberry, and falls to the foot of the arm
    this.art.updateMatrixWorld();
    this.art.worldToLocal(seal.plug.getWorldPosition(cable.a));
    V.set(...(seal.plug.userData.out as [number, number, number])).transformDirection(seal.plug.parent!.matrixWorld);
    this.art.worldToLocal(seal.plug.getWorldPosition(cable.b).addScaledVector(V, 0.3));
    cable.b.x -= 0.4;
    cable.b.y += 0.12;
    this.art.worldToLocal(arm.socket.getWorldPosition(cable.d));
    cable.c.copy(cable.d).add(V.set(...(arm.socket.userData.out as [number, number, number])).multiplyScalar(0.62));
    this.shade();
  }

  /** under the strawberry the sugar is darker, the nearer the darker */
  private shade() {
    const { berry } = this;
    V.set(0, TAKE * 0.62, 0).applyQuaternion(berry.quaternion).add(berry.position);
    const up = Math.max(0, V.y - SUGAR - 0.1);
    const flat = 1 - Math.abs(W.set(0, 1, 0).applyQuaternion(berry.quaternion).y);
    const over = this.sugar.uniforms.uOver.value as THREE.Vector4;
    over.set((V.x - DISH.x) / SIZE, (V.z - DISH.z) / SIZE, (0.11 + 0.07 * flat + up * 0.35) / SIZE, 0.85 * clamp01(1 - up / 0.45) * (berry.visible ? 1 : 0));
  }

  assemble(k: number) {
    super.assemble(k);
    this.tools.assemble(k);
  }

  shadows(pen: ShadowPen) {
    pen(DISH.x, DISH.z, 0.56 * SIZE, 0.56 * SIZE, 0, 0.95);
    pen(ARM.x, ARM.z, 0.135, 0.135, 0, 0.95);
  }

  dispose() {
    this.cable.dispose();
    this.tools.dispose();
    super.dispose();
  }
}

