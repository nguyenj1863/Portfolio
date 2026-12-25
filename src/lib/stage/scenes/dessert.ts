import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createSugar } from './dessert.sugar';
import { AWAKE, DOZE, Seal } from './seal';
import { Tumbler, type CubeAt } from './tumbler';
import { backOut, clamp01, easeIn, easeOut, inOut, lerp, smooth, win } from './motion';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * The homepage: a crème brûlée with a small seal of whipped cream asleep on it.
 *
 * In the opening the ramekin settles, a spoonful of cream lands on it and
 * sinks into the shape of the seal, a strawberry follows, and the seal opens
 * its eyes. After that it dozes, and blinks now and then. A tap on the sugar
 * cracks it, which wakes the seal: it looks to the spoon, and goes back to
 * sleep while the sugar flows shut.
 */

/** where the spoon hits the sugar, from the middle of the ramekin */
const TAP = new THREE.Vector2(0.2, 0.3);
/** where the ramekin stands, and how large it is against its model */
const DISH = new THREE.Vector3(-0.07, 0, -0.04);
const SIZE = 1.12;
/** the glass behind it */
const GLASS = new THREE.Vector3(0.74, 0, -0.55);
const GS = 0.98;
const ICE: CubeAt[] = [
  [0.1, 0.06, 0.03, 0],
  [-0.1, 0.07, 0.045, 0],
  [0.0, -0.12, 0.04, 0],
];

const V = new THREE.Vector3();

export async function createDessert(ctx: SceneContext): Promise<StageScene> {
  const s = new Dessert(ctx, 0);
  await s.build();
  return s;
}

class Dessert extends Sculpture {
  private glass!: Tumbler;
  private sugar!: THREE.ShaderMaterial;
  private seal!: Seal;
  /** what is on the ramekin comes with it */
  private readonly dish = new THREE.Group();
  /** the spoon: how far its bowl is lifted (rad) */
  private lift = 0;
  private near = 0;
  /** seconds into the opening, or past it */
  private opening = Infinity;
  private berryAt = new THREE.Vector3();

  view(compact: boolean) {
    return compact ? { top: 1.3, el: 17 } : { top: 1.42, el: 14.5 };
  }

  async build() {
    const [kit, glass] = await Promise.all([
      Kit.load(this.ctx, 'dessert', {}, (k) => {
        this.sugar = createSugar(TAP, SIZE);
        k.get('caramel').material = this.sugar;
        k.own(this.sugar);
        this.dollop(k.get('seal').geometry);
        this.seal = new Seal(k, true);
      }),
      Tumbler.load(this.ctx, ICE, 1),
    ]);
    this.use(kit);
    this.art.add(this.dish, glass.group);
    this.dish.position.copy(DISH);
    this.dish.scale.setScalar(SIZE);
    kit.scaled(SIZE);
    this.glass = glass;
    glass.group.position.copy(GLASS);
    glass.group.scale.setScalar(GS);
    glass.level = 0.74;
    glass.kit.get('straw').visible = false;
    glass.settle();
    for (const n of ['ramekin', 'caramel', 'seal', 'berry', 'spoon', 'stand', 'dish']) this.dish.add(kit.get(n));
    this.berryAt.copy(kit.get('berry').position);
    this.part(['stand'], { cursor: 'pointer', click: () => this.tap(), hover: (on) => (this.near = on ? 1 : 0) });
    this.actions.push({ id: 'tap', label: 'Tap the caramel', run: () => this.tap() });
    this.pose();
    this.seal.step(0, 0, 0);
    this.finish();
  }

  /** the shape the cream has before it is a seal: a spoonful with a point on it */
  private dollop(g: THREE.BufferGeometry) {
    const at = g.getAttribute('position');
    const from = new Float32Array(at.count * 3);
    const c = new THREE.Vector3(0, 0.19, 0);
    for (let i = 0; i < at.count; i++) {
      V.fromBufferAttribute(at, i).sub(c).normalize();
      const up = V.y;
      const a = Math.atan2(V.x, V.z);
      // broad below, drawn out to a tip above, with a slow twist
      const r = 0.245 + 0.2 * Math.max(0, up) ** 7 + 0.05 * (1 - Math.abs(up)) + 0.013 * Math.cos(a * 5 + up * 5) * (1 - Math.max(0, up) ** 3);
      V.multiplyScalar(r).add(c);
      V.y = Math.max(V.y, -0.012);
      V.toArray(from, i * 3);
    }
    const tmp = new THREE.BufferGeometry();
    tmp.setAttribute('position', new THREE.BufferAttribute(from, 3));
    tmp.setIndex(g.index);
    tmp.computeVertexNormals();
    g.setAttribute('aFrom', tmp.getAttribute('position'));
    g.setAttribute('aFromN', tmp.getAttribute('normal'));
  }

  // -------------------------------------------------------------------------
  // the tap
  // -------------------------------------------------------------------------

  private tap() {
    if (this.opening < 2.4) return;
    const u = this.sugar.uniforms;
    if (this.reduced) {
      u.uCrack.value = 1;
      u.uHeal.value = 1;
      this.seal.want = AWAKE;
      this.tasks.after('doze', 1.6, () => ((this.seal.want = DOZE), (u.uCrack.value = 0)));
      this.ctx.say('The spoon taps the caramel and it cracks. The cream seal wakes up and looks at it.');
      return;
    }
    const { seal } = this;
    const again = u.uCrack.value > 0.5 && u.uHeal.value > 0.6;
    this.tasks.stop('heal');
    this.tasks.stop('doze');
    // up, down, and once more, lighter
    this.tasks.run(
      'tap',
      0.72,
      (_, t) => {
        this.lift = t < 0.2 ? 0.2 * easeOut(t / 0.2) : t < 0.29 ? 0.2 * (1 - easeIn((t - 0.2) / 0.09)) : t < 0.42 ? 0.07 * Math.sin((Math.PI * (t - 0.29)) / 0.13) : t < 0.56 ? 0.035 * Math.sin((Math.PI * (t - 0.42)) / 0.14) : 0;
      },
      () => (this.lift = 0),
    );
    this.tasks.after('hit', 0.29, () => {
      if (!again) {
        u.uHeal.value = 1;
        this.tasks.run('crack', 0.34, (k) => (u.uCrack.value = easeOut(k)));
      }
      seal.tall.velocity -= 0.5;
      seal.lean.velocity += 0.35;
      this.glass.leanX.velocity += 0.05;
    });
    // it takes a moment to notice
    this.tasks.after('wake', 0.5, () => {
      seal.want = AWAKE;
      seal.tall.velocity += 0.42;
    });
    this.tasks.after('look', 0.72, () => {
      seal.turn.target = 0.44;
      seal.nod.target = 0.15;
    });
    this.tasks.after('blink', 1.62, () => seal.blink());
    this.tasks.after('doze', 2.35, () => {
      seal.turn.target = 0;
      seal.nod.target = 0;
      seal.want = DOZE;
      seal.nextBlink = 3.5;
      this.tasks.run('heal', 1.9, (k) => (u.uHeal.value = 1 - smooth(k)), () => ((u.uCrack.value = 0), (u.uHeal.value = 1)), 1.1);
    });
    this.ctx.say('The spoon taps the caramel and it cracks. The cream seal wakes up, looks at the spoon and dozes off again.');
  }

  // -------------------------------------------------------------------------
  // the opening, and after it
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.lift = 0;
    this.seal.rest();
    this.seal.nextBlink = 1.6;
    this.sugar.uniforms.uCrack.value = 0;
    if (mode === 'intro') {
      this.opening = 0;
      this.play(0);
    } else this.finish();
  }

  /** everything in its place */
  private finish() {
    this.opening = Infinity;
    this.play(9);
  }

  /** the opening as a function of time, so that any moment of it can be shown */
  private play(t: number) {
    const { kit } = this;
    const show = (names: string[], k: number) => {
      for (const n of names) {
        const m = kit.get(n);
        const u = (m.material as THREE.ShaderMaterial).uniforms;
        if (u?.uAppear) u.uAppear.value = k;
        m.visible = k > 0;
      }
    };
    // the ramekin comes down the last bit and settles
    const down = win(t, 0.35, 0.8);
    this.dish.position.y = 0.3 * (1 - easeOut(down));
    this.dish.rotation.z = 0.02 * Math.sin(Math.PI * down) * (1 - down);
    show(['ramekin', 'caramel', 'spoon'], win(t, 0.34, 0.46));
    // the cream drops, spreads and is a seal
    const drop = win(t, 0.65, 0.82);
    const sink = win(t, 0.8, 1.15);
    const { seal } = this;
    seal.body.position.y = 0.545 + 0.34 * (1 - easeIn(drop));
    show(['seal'], win(t, 0.64, 0.7));
    seal.material.uniforms.uShape.value = smooth(sink);
    const squash = -0.2 * Math.sin(Math.PI * clamp01(sink * 1.25)) * (1 - sink * 0.6) + 0.045 * Math.sin(Math.PI * win(t, 1.02, 1.3));
    if (t < 1.4) seal.tall.snap(squash);
    // its face comes up out of the cream
    const face = win(t, 1.0, 1.2);
    for (const o of seal.face) {
      o.visible = face > 0;
      o.scale.setScalar(Math.max(0.001, easeOut(face)));
    }
    // the strawberry
    const fall = win(t, 1.0, 1.3);
    const berry = kit.get('berry');
    const bounce = t < 1.3 ? 0.42 * (1 - easeIn(fall)) : 0.018 * Math.abs(Math.sin(Math.PI * win(t, 1.3, 1.45))) * (1 - win(t, 1.3, 1.45));
    berry.position.copy(this.berryAt);
    berry.position.y += bounce;
    berry.rotation.set(-0.1 - 0.3 * (1 - inOut(fall)), 0.4 - 0.9 * (1 - fall), 0.2);
    show(['berry', 'seeds', 'leaves'], win(t, 0.98, 1.04));
    // eyes: closed, open, one blink, and half closed again
    if (t < 2.4) {
      seal.open = t < 1.95 ? lerp(0, AWAKE, smooth(win(t, 1.32, 1.5))) : lerp(AWAKE, DOZE, smooth(win(t, 1.95, 2.4)));
      seal.shut = Math.sin(Math.PI * smooth(win(t, 1.58, 1.78)));
      seal.want = t < 1.95 ? AWAKE : DOZE;
    }
  }

  protected tick(dt: number, m: Motion) {
    if (this.opening < 2.5) {
      this.opening += dt;
      this.play(this.opening);
      if (this.opening >= 2.5) this.finish();
    } else this.seal.lid(dt, this.t, this.here && !this.reduced);
    this.seal.step(dt, this.t, this.reduced ? 0 : 1);
    // the spoon rises a little when somebody is about to tap
    const hold = this.near && !this.tasks.has('tap') && this.opening > 2.4 ? 0.05 : 0;
    this.kit.get('spoon').userData.up = toward(this.kit.get('spoon').userData.up ?? 0, hold, 12, dt);
    this.pose();
    this.glass.step(dt, this.t, this.now, m, this.reduced ? 0 : 1);
  }

  private pose() {
    const spoon = this.kit.get('spoon');
    spoon.rotation.set(0, 0.36, REST - this.lift - (spoon.userData.up ?? 0));
  }

  shadows(pen: ShadowPen) {
    const high = this.dish.position.y;
    const k = clamp01(1 - high / 0.24) * (this.kit.get('ramekin').visible ? 1 : 0);
    if (k > 0) pen(DISH.x, DISH.z, 0.56 * SIZE + high * 0.4, 0.56 * SIZE + high * 0.4, 0, 0.95 * k);
    pen(GLASS.x, GLASS.z, 0.27, 0.27, 0, 0.8);
  }

  dispose() {
    this.glass.dispose();
    super.dispose();
  }
}

/** how the spoon lies: its bowl on the sugar, its neck on the rim */
const REST = 0.085;
