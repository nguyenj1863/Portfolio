import * as THREE from 'three';
import { Kit } from './kit';
import { createDrink, DRINK_ICE, type Drink } from '../stipple/glass';
import { Spring } from '../../motion/spring';
import type { Motion, SceneContext } from './types';

/**
 * The glass of iced matcha (build_glass.py), full on the first scene and
 * nearly finished on the last one. The drink leans when the turntable moves,
 * and the ice floats in it.
 *
 * Everything is in the glass's own frame, the centre of its base at the
 * origin; a scene places and scales `group`.
 */

/** the bottom of the bore, and its radius at a height */
const FLOOR = 0.092;
const boreAt = (y: number) => 0.247 + (y - 0.115) * 0.0503;

/** where a cube floats (x, z), how deep, and which layer it lies in when there is little to float in */
export type CubeAt = readonly [x: number, z: number, deep: number, layer: number];

interface Cube {
  mesh: THREE.Mesh;
  half: THREE.Vector3;
  x: number;
  z: number;
  /** how low it can go, and where it comes to rest */
  lie: number;
  rest: number;
  y: number;
  vy: number;
  base: THREE.Euler;
}

const M = new THREE.Matrix4();

export class Tumbler {
  readonly group = new THREE.Group();
  private readonly cubes: Cube[] = [];
  private readonly leanX = new Spring(0, { frequency: 1.9, damping: 0.13 });
  private readonly leanZ = new Spring(0, { frequency: 2.05, damping: 0.13 });
  /** how far the milk has gone round because the platform turned */
  private stirred = 0;

  /** `level`: how high the drink stands; `melt`: how large the cubes still are; `tea`: 1 when milk and matcha are one */
  static async load(ctx: SceneContext, level: number, cubes: readonly CubeAt[], melt = 1, tea = 0) {
    let drink!: Drink;
    const kit = await Kit.load(ctx, 'glass', {}, (k) => (drink = createDrink(k.get('drink'), k.get('surface'))));
    drink.u.uLevel.value = level;
    drink.u.uTea.value = tea;
    return new Tumbler(ctx, kit, drink, cubes, melt);
  }

  private constructor(
    private readonly ctx: SceneContext,
    readonly kit: Kit,
    private readonly drink: Drink,
    at: readonly CubeAt[],
    melt: number,
  ) {
    this.group.add(kit.root);
    for (const m of [drink.body, drink.surface]) kit.own(m.material as THREE.ShaderMaterial);
    const level = drink.u.uLevel.value;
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
      const lie = FLOOR + half.y + 0.004 + layer * 0.165 * melt;
      const rest = Math.max(lie, level - deep * melt + half.y * 0.55);
      this.cubes.push({ mesh, half, x, z, lie, rest, y: rest, vy: 0, base: new THREE.Euler(0.12 * Math.sin(i * 2.3), i * 1.3 + 0.4 + (level - 0.79) * (i - 2), 0.13 * Math.cos(i * 1.7)) });
      // the shader looks for the ice in the cube's own frame, where it is whole
      drink.u.uIceHalf.value[i].copy(whole);
    });
    for (let i = this.cubes.length; i < DRINK_ICE; i++) drink.u.uIceHalf.value[i].set(0, 0, 0);
  }

  /** a small push sideways */
  nudge(k: number) {
    this.leanX.velocity += k;
  }

  /** `t`: the scene's own time, which the milk and the ice go by */
  step(dt: number, t: number, m: Motion) {
    const { u } = this.drink;
    // it leans away from the way it is pushed, and round the outside when it turns
    this.leanX.target = THREE.MathUtils.clamp(-m.ax * 0.018, -0.34, 0.34);
    this.leanZ.target = THREE.MathUtils.clamp(-m.az * 0.018 + m.yawV * 0.012, -0.34, 0.34);
    this.leanX.step(dt);
    this.leanZ.step(dt);
    const [lx, lz] = [this.leanX.value, this.leanZ.value];
    u.uLean.value.set(lx, lz);
    this.stirred += dt * Math.abs(m.yawV) * 0.25;
    u.uFlow.value = t * 0.5 + this.stirred;
    this.group.updateWorldMatrix(true, false);
    u.uEye.value.copy(this.ctx.camera.position).applyMatrix4(M.copy(this.group.matrixWorld).invert());
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    for (const [i, c] of this.cubes.entries()) {
      // the drink holds it up where it floats
      const want = c.rest + lx * c.x + lz * c.z;
      for (let s = 0; s < steps; s++) {
        c.vy += ((want - c.y) * 150 - c.vy * 9) * (dt / steps);
        c.y += c.vy * (dt / steps);
      }
      if (c.y < c.lie) {
        c.y = c.lie;
        c.vy = 0;
      }
      // what floats never quite holds still; what lies on the bottom does
      const loose = Math.min(1, Math.max(0, (c.rest - c.lie) / 0.02));
      const keep = Math.min(1, (boreAt(Math.max(0.12, Math.min(0.94, c.y))) - 0.012 - Math.max(c.half.x, c.half.z) * 1.12) / Math.max(1e-3, Math.hypot(c.x, c.z)));
      c.mesh.position.set(c.x * keep + lx * 0.05, c.y + Math.sin(t * 1.2 + i * 1.7) * 0.0035 * loose, c.z * keep + lz * 0.05);
      c.mesh.rotation.set(c.base.x + lz * 0.8, c.base.y + t * 0.03 * (i % 2 ? 1 : -1) * loose, c.base.z - lx * 0.8);
      c.mesh.updateMatrix();
      u.uIceAt.value[i].copy(c.mesh.matrix).invert();
    }
  }

  dispose() {
    this.kit.dispose();
  }
}
