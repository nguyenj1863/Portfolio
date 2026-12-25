import * as THREE from 'three';
import { Kit } from './kit';
import { createDrink, DRINK_ICE, type Drink } from '../stipple/glass';
import { createPicture, createPrint, printFonts } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import type { Motion, SceneContext } from './types';

/**
 * The glass of iced matcha (build_glass.py). It is on the first scene while
 * the matcha is made and on the last one when it is nearly finished, so what
 * it does lives here: the drink leans and ripples, the ice floats, falls,
 * bumps and lies on the bottom, and the whole glass rocks when it is knocked.
 *
 * Everything is in the glass's own frame, the centre of its base at the
 * origin; a scene places and scales `group`.
 */

/** the bottom of the bore, and its radius at a height */
export const FLOOR = 0.092;
export const boreAt = (y: number) => 0.247 + (y - 0.115) * 0.0503;

/** where a cube floats (x, z), how deep, and which layer it lies in when there is nothing to float in */
export type CubeAt = readonly [x: number, z: number, deep: number, layer: number];

export interface Cube {
  mesh: THREE.Mesh;
  half: THREE.Vector3;
  x: number;
  z: number;
  deep: number;
  lie: number;
  y: number;
  vy: number;
  turn: THREE.Vector3;
  spin: THREE.Vector3;
  base: THREE.Euler;
  /** not in the glass yet */
  out: boolean;
}

const M = new THREE.Matrix4();
const E = new THREE.Euler();

export class Tumbler {
  readonly group = new THREE.Group();
  readonly cubes: Cube[] = [];
  /** how high the drink stands */
  level = 0.79;
  readonly leanX = new Spring(0, { frequency: 1.9, damping: 0.13 });
  readonly leanZ = new Spring(0, { frequency: 2.05, damping: 0.13 });
  readonly tipX = new Spring(0, { frequency: 3.1, damping: 0.16 });
  readonly tipZ = new Spring(0, { frequency: 2.8, damping: 0.16 });
  /** a cube has fallen into the drink here */
  onPlop: ((x: number, z: number) => void) | null = null;

  /** `melt`: how large the cubes still are */
  static async load(ctx: SceneContext, cubes: readonly CubeAt[], melt = 1) {
    let drink!: Drink;
    const [kit, fonts] = await Promise.all([Kit.load(ctx, 'glass', {}, (k) => (drink = createDrink(k.get('drink'), k.get('surface')))), printFonts()]);
    const it = new Tumbler(ctx, kit, drink, cubes, melt);
    it.stick(fonts);
    return it;
  }

  private constructor(
    private readonly ctx: SceneContext,
    readonly kit: Kit,
    readonly drink: Drink,
    at: readonly CubeAt[],
    melt: number,
  ) {
    this.group.add(kit.root);
    // the pointer goes through to the glass
    this.drink.body.userData.pass = true;
    for (const m of [this.drink.body, this.drink.surface]) kit.own(m.material as THREE.ShaderMaterial);
    const u = this.drink.u;
    kit.all('ice').forEach((mesh, i) => {
      const spot = at[i];
      if (!spot) {
        mesh.visible = false;
        return;
      }
      const whole = new THREE.Vector3(...(mesh.userData.half as [number, number, number]));
      const half = whole.clone().multiplyScalar(melt);
      const [x, z, deep, layer] = spot;
      mesh.scale.setScalar(melt);
      this.cubes.push({
        mesh,
        half,
        x,
        z,
        deep: deep * melt,
        lie: FLOOR + half.y + 0.004 + layer * 0.165 * melt,
        y: 0,
        vy: 0,
        turn: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        base: new THREE.Euler(0.12 * Math.sin(i * 2.3), i * 1.3 + 0.4, 0.13 * Math.cos(i * 1.7)),
        out: false,
      });
      // the shader looks for the ice in the cube's own frame, where it is whole
      u.uIceHalf.value[i].copy(whole);
    });
    for (let i = this.cubes.length; i < DRINK_ICE; i++) u.uIceHalf.value[i].set(0, 0, 0);
  }

  /** what somebody stuck on the back of it */
  private stick(fonts: Awaited<ReturnType<typeof printFonts>>) {
    const note = createPrint(300, 200, 2);
    note.draw((g, w, h) => {
      g.fillStyle = '#FBFAF4';
      g.beginPath();
      g.roundRect(0, 0, w, h, 26);
      g.fill();
      g.strokeStyle = '#26D980';
      g.lineWidth = 7;
      g.beginPath();
      g.roundRect(14, 14, w - 28, h - 28, 16);
      g.stroke();
      g.fillStyle = '#15191A';
      g.textAlign = 'center';
      g.font = fonts.sans(800, 34);
      g.fillText('PLEASE DO NOT', w / 2, 84);
      g.fillText('TAP THE GLASS', w / 2, 124);
      g.font = fonts.mono(400, 18);
      g.fillText('it encourages the ice', w / 2, 158);
    });
    this.kit.get('sticker').material = this.kit.own(createPicture(note.texture, { lit: 0.6, back: '#E9E8E0', transparent: true }));
  }

  /** where a cube comes to rest */
  rest(c: Cube) {
    return Math.max(c.lie, this.level - c.deep + c.half.y * 0.55);
  }

  /** everything in its place at once */
  settle() {
    for (const c of this.cubes) {
      c.out = false;
      c.y = this.rest(c);
      c.vy = 0;
    }
  }

  /** the ice jumps */
  hop(k: number) {
    for (const [i, c] of this.cubes.entries()) {
      if (c.out) continue;
      c.vy += k * (0.62 + 0.5 * Math.random()) * (i < 3 ? 1 : 0.5);
      c.spin.set((Math.random() - 0.5) * 7 * k, (Math.random() - 0.5) * 9 * k, (Math.random() - 0.5) * 7 * k);
    }
  }

  /** somebody taps it on this side (-1 left, 1 right) */
  knock(side: number, k = 1) {
    this.tipZ.kick(-side * 0.9 * k);
    this.leanX.kick(side * 3.4 * k);
    this.leanZ.kick(1.4 * k);
  }

  /** a ring runs over the drink from here */
  ripple(x: number, z: number, k: number, now: number) {
    this.drink.u.uRipple.value.set(x, z, now, k);
  }

  /** `t`: the scene's own time, `now`: the stage's; `drift` 0 keeps the ice still */
  step(dt: number, t: number, now: number, m: Motion, drift = 1) {
    const u = this.drink.u;
    // it leans away from the way it is pushed, and round the outside when it turns
    this.leanX.target = THREE.MathUtils.clamp(-m.ax * 0.018, -0.34, 0.34);
    this.leanZ.target = THREE.MathUtils.clamp(-m.az * 0.018 + m.yawV * 0.012, -0.34, 0.34);
    for (const s of [this.leanX, this.leanZ, this.tipX, this.tipZ]) s.step(dt);
    u.uLean.value.set(this.leanX.value, this.leanZ.value);
    u.uLevel.value = this.level;
    u.uFlow.value += dt * (0.5 + Math.abs(m.yawV) * 0.25);
    const g = this.group;
    g.rotation.set(this.tipX.value * 0.05, 0, this.tipZ.value * 0.05);
    g.updateMatrix();
    g.updateWorldMatrix(true, false);
    M.copy(g.matrixWorld).invert();
    u.uEye.value.copy(this.ctx.camera.position).applyMatrix4(M);
    this.drink.surface.visible = this.level > 0.11;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (const [i, c] of this.cubes.entries()) {
      const want = this.rest(c);
      const lean = this.leanX.value * c.x + this.leanZ.value * c.z;
      const top = this.level + lean;
      for (let s = 0; s < steps; s++) {
        // under water it is pushed up to where it floats; above, it falls
        const wet = c.y - c.half.y < top;
        const a = wet ? -150 * (c.y - want - lean) - 9 * c.vy : -7.5;
        const was = c.vy;
        c.vy += a * h;
        c.y += c.vy * h;
        if (c.y < c.lie) {
          c.y = c.lie;
          c.vy = Math.abs(was) * 0.36;
        }
        if (wet && was < -0.75 && now - u.uRipple.value.z > 0.12) {
          this.ripple(c.x, c.z, Math.min(1.6, -was * 0.7), now);
          this.tipZ.kick(c.x > 0 ? -0.35 : 0.35);
          this.leanX.kick((c.x > 0 ? 1 : -1) * 1.1);
          this.onPlop?.(c.x, c.z);
        }
        c.y = Math.min(c.y, 1.6);
      }
      c.spin.multiplyScalar(Math.exp(-dt * 3.2));
      c.turn.addScaledVector(c.spin, dt);
      c.turn.multiplyScalar(Math.exp(-dt * 1.1));
      // what floats never quite holds still; what lies on the bottom does
      const loose = drift * Math.min(1, Math.max(0, (want - c.lie) / 0.02));
      const keep = Math.min(1, (boreAt(Math.max(0.12, Math.min(0.94, c.y))) - 0.012 - Math.max(c.half.x, c.half.z) * 1.12) / Math.max(1e-3, Math.hypot(c.x, c.z)));
      c.mesh.position.set(c.x * keep + this.leanX.value * 0.05, c.y + Math.sin(t * 1.2 + i * 1.7) * 0.0035 * loose, c.z * keep + this.leanZ.value * 0.05);
      E.set(
        c.base.x + c.turn.x + this.leanZ.value * 0.8,
        c.base.y + c.turn.y + t * 0.03 * (i % 2 ? 1 : -1) * loose + (this.level - 0.79) * (i - 2),
        c.base.z + c.turn.z - this.leanX.value * 0.8,
      );
      c.mesh.rotation.copy(E);
      c.mesh.visible = !c.out && c.mesh.position.y < 1.55;
      c.mesh.updateMatrix();
      u.uIceAt.value[i].copy(c.mesh.matrix).invert();
      if (c.out) u.uIceHalf.value[i].set(0, 0, 0);
      else u.uIceHalf.value[i].fromArray(c.mesh.userData.half as number[]);
    }
  }

  dispose() {
    this.kit.dispose();
  }
}
