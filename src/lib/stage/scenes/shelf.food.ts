import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import type { Kit } from './kit';
import { Cracks } from './dessert.cracks.ts';
import { crackTexture, createSugar } from './dessert.sugar';
import { clamp01, easeOut, smooth } from './motion';
import { SPOON, TAP, spoonAt, sugarAt } from './shelf.spoon.ts';
import type { Exhibit } from './shelf';
import type { EnterMode, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, food: a crème brûlée, held out to the viewer like a plate in
 * a museum, and the spoon that goes with it. Its caramel breaks where the
 * visitor taps it, every tap a little more, and after a while it has set again.
 */

/** where new cracks begin on the scale of the material (dessert.sugar.ts): what is older is there at once */
const FROM = 0.1;
/** how long they run (s), and how long the caramel stays broken after the last tap */
const RUN = 0.34;
const STAYS = 16;
const SETS = 1.6;

const V = new THREE.Vector3();
const AT = new THREE.Vector2();
const TILT = new THREE.Quaternion();
const E = new THREE.Euler();

export class Dessert implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  private readonly sugar: THREE.ShaderMaterial;
  private readonly cracks = new Cracks();
  private readonly spoon: THREE.Object3D;
  private readonly plate: THREE.Object3D;
  private readonly rests: THREE.Quaternion;
  /** the knock that is under way: where, since when, and where the spoon came from */
  private tap: { x: number; z: number; t: number; p: THREE.Vector3; q: THREE.Quaternion; hit: boolean } | null = null;
  private taps = 0;
  /** seconds since the last crack, and how far it has set again */
  private since = 0;
  private near = false;
  private readonly lift = new Spring(0, { frequency: 3, damping: 0.7 });
  /** the dish gives a little when it is hit */
  private readonly gives = new Spring(0, { frequency: 5.5, damping: 0.22 });

  constructor(
    private readonly ctx: SceneContext,
    kit: Kit,
  ) {
    for (const n of ['easel', 'plate', 'mount', 'spoon']) this.group.add(kit.get(n));
    this.sugar = createSugar(crackTexture(this.cracks), 1);
    kit.get('sugar').material = kit.own(this.sugar);
    // (all of it is seen here, not only what a seal leaves free: burnt a little less)
    for (const [name, c] of Object.entries({ uGold: '#E0AC52', uAmber: '#C98636', uBrown: '#94501F', uBurnt: '#5E2D10' })) (this.sugar.uniforms[name].value as THREE.Color).set(c);
    this.spoon = kit.get('spoon');
    this.plate = kit.get('plate');
    this.rests = this.plate.quaternion.clone();
    const hover = (on: boolean) => (this.near = on);
    this.parts.push(
      { meshes: [kit.get('sugar')], cursor: 'pointer', hover, click: (at) => this.knock(sugarAt(at, AT)) },
      { meshes: [kit.get('dish'), kit.get('spoon'), kit.get('easel')], cursor: 'pointer', hover, click: () => this.knock() },
    );
  }

  /** the spoon knocks there, or anywhere */
  knock(at?: THREE.Vector2) {
    if (this.tap && !this.tap.hit) return;
    // (without a place of the visitor's own: a new one every time, never far from the middle)
    const a = 2.4 + this.taps * 2.4;
    const x = at?.x ?? 0.24 * Math.cos(a) * (this.taps ? 1 : 0.4);
    const z = at?.y ?? 0.2 * Math.sin(a) * (this.taps ? 1 : 0.4);
    this.taps++;
    this.cracks.shatter(x, z, 7 + this.taps * 131, FROM);
    this.ctx.say(this.taps > 1 ? 'The spoon knocks again, and the caramel breaks a little more.' : 'The spoon knocks on the caramel, and it breaks.');
    if (this.ctx.reduced()) {
      this.crack();
      this.sugar.uniforms.uCrack.value = 1;
      return;
    }
    this.tap = { x, z, t: 0, p: this.spoon.position.clone(), q: this.spoon.quaternion.clone(), hit: false };
  }

  /** what was worked out while the spoon was on its way shows */
  private crack() {
    const u = this.sugar.uniforms;
    this.cracks.work();
    (u.uCracks.value as THREE.Texture).needsUpdate = true;
    u.uCrack.value = FROM / 2;
    u.uHeal.value = 1;
    this.since = 0;
    this.gives.kick(-0.5);
  }

  /** whole, and the spoon where it belongs */
  private whole() {
    this.tap = null;
    this.taps = 0;
    this.cracks.clear();
    (this.sugar.uniforms.uCracks.value as THREE.Texture).needsUpdate = true;
    this.sugar.uniforms.uCrack.value = 0;
    this.sugar.uniforms.uHeal.value = 1;
    this.gives.snap(0);
    this.lift.snap(0);
    this.pose();
  }

  begin(mode: EnterMode) {
    if (mode !== 'again') this.whole();
  }

  leave() {
    this.near = false;
    this.whole();
  }

  /** what a visitor can set off without a pointer */
  readonly action = { id: 'crack', label: 'Crack the caramel', run: () => this.knock() };

  step(dt: number, _t: number, _open: number, live: boolean) {
    const u = this.sugar.uniforms;
    if (this.tap) {
      const { tap } = this;
      // (its cracks are worked out while the spoon is on its way, a few rows at a time)
      if (!tap.hit) this.cracks.work(14);
      tap.t += dt;
      if (!tap.hit && tap.t >= TAP.hits) {
        tap.hit = true;
        this.crack();
      }
      if (tap.t >= TAP.home) this.tap = null;
    }
    if (this.taps && (!this.tap || this.tap.hit)) {
      this.since += dt;
      u.uCrack.value = Math.max(u.uCrack.value, FROM / 2 + (1 - FROM / 2) * easeOut(clamp01(this.since / RUN)));
      if (this.since > STAYS) {
        const k = clamp01((this.since - STAYS) / SETS);
        u.uHeal.value = 1 - smooth(k);
        if (k >= 1) this.whole();
      }
    }
    this.lift.target = live && this.near && !this.tap ? 1 : 0;
    this.lift.step(dt);
    this.gives.step(dt);
    this.pose();
  }

  private pose() {
    const { spoon, plate, tap } = this;
    if (tap) spoonAt(tap.t, tap.x, tap.z, tap.p, tap.q, spoon.position, spoon.quaternion);
    else {
      spoon.position.copy(SPOON);
      spoon.quaternion.identity();
      // it is ready when the pointer is near
      spoon.position.y += 0.03 * this.lift.value;
      spoon.quaternion.setFromEuler(E.set(0, 0, 0.09 * this.lift.value));
    }
    plate.quaternion.copy(this.rests).multiply(TILT.setFromEuler(E.set(this.gives.value * 0.05, 0, 0)));
    // the bowl of the spoon darkens the caramel under it
    const over = this.sugar.uniforms.uOver.value as THREE.Vector4;
    if (!tap) return void over.setW(0);
    V.set(0, 0.2, 0).applyQuaternion(spoon.quaternion).add(spoon.position);
    sugarAt(V, AT);
    const off = V.sub(plate.position).applyQuaternion(TILT.copy(this.rests).invert()).y - 0.142;
    over.set(AT.x, AT.y, 0.17 + off * 0.5, 0.8 * clamp01(1 - off / 0.5));
  }

  shadows(pen: ShadowPen) {
    pen(0, -0.1, 0.27, 0.27, 0, 0.8);
    pen(0, 0.05, 0.6, 0.3, 0, 0.32);
    pen(SPOON.x, SPOON.z - 0.03, 0.09, 0.09, 0, 0.7);
  }

  dispose() {
    (this.sugar.uniforms.uCracks.value as THREE.Texture).dispose();
  }
}
