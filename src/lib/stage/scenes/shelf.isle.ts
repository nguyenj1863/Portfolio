import * as THREE from 'three';
import { backOut, inOut, lerp, win } from './motion';
import { COTTON, WINDMILL, Windmill } from './roblox.windmill';
import { Kit, type Look } from './kit';
import { loadPlane, type Plane } from './shelf.plane';
import { solid, type Exhibit } from './shelf';
import type { EnterMode, Motion, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, making things: Windmill Island out of the Roblox scene, the
 * very same model in its own colours, on a rod like any other model in a
 * collection. It is up in the sky: there are clouds round it, the same as in
 * the game's scene, and a small black plane circles it (shelf.plane.ts). All of
 * it comes apart into what it is built of, and goes together again.
 */

/** the island stands this much higher than over the platform (m), and is held out to the viewer a little (rad) */
const RAISED = 0.06;
const TIPPED = 0.07;
/** the rod it stands on: where it goes in, and its outline from the edge of its foot to its tip */
const MAST = { x: 0.31, z: -0.163, line: [[0.24, 0], [0.24, 0.007], [0.235, 0.0115], [0.228, 0.013], [0.045, 0.0135], [0.018, 0.02], [0.0125, 0.05], [0.0125, 0.425], [0, 0.425]] };
/** satin silver; on something this slim dots would look like dirt */
const ROD: Look = { as: 'ink', light: ['#D6DAD7', '#E4E7E4'], dark: ['#1D2220', '#3E4440'], metal: 0.5, gloss: 0.5, edge: 0.34, plain: true, soft: 1, from: 0.7, to: -0.35, ao: 0 };
/** the way the mill looks (roblox.windmill.ts) */
const FACE = (-28 * Math.PI) / 180;

/** what comes off: how far, and in which order (0: first); together again the other way round */
const OFF: [names: string[], x: number, y: number, z: number, turn: number][] = [
  [['rotor'], Math.sin(FACE) * 0.34, 0.27, Math.cos(FACE) * 0.34, 0],
  [['axle'], Math.sin(FACE) * 0.12, 0.27, Math.cos(FACE) * 0.12, 0.08],
  [['hat'], 0, 0.32, 0, 0.12],
  [['tree_0'], 0.12, 0.26, 0.02, 0.2],
  [['tree_1'], -0.1, 0.28, -0.08, 0.24],
  [['tree_2'], 0.06, 0.3, -0.12, 0.28],
  [['tree_3', 'tree_4'], -0.08, 0.26, 0.02, 0.32],
  [['tree_5'], -0.08, 0.24, 0.04, 0.36],
  [['tree_6'], 0.1, 0.24, 0.08, 0.36],
  [['red', 'white', 'frames', 'door', 'panes'], 0, 0.15, 0, 0.3],
  [['fences'], -0.02, 0.17, 0.05, 0.42],
  [['bushes'], 0, 0.13, 0, 0.46],
  [['grass', 'path'], 0, 0.065, 0, 0.5],
];
const GOES = 1.15;
const STAYS = 3.2;

type Spot = [x: number, y: number, z: number];
/** the clouds: their shape, how large, how far they are turned (rad), where they are, clear of the plane's way, where at the side, where there is less room, and how far they make way when all of it comes apart */
const CLOUDS: { shape: 'a' | 'b' | 'c'; size: number; turn: number; at: Spot; aside: Spot; off: Spot }[] = [
  { shape: 'a', size: 1, turn: 0.3, at: [-0.6, 0.5, -0.34], aside: [-0.46, 0.46, -0.3], off: [-0.16, -0.03, -0.04] },
  { shape: 'a', size: 0.84, turn: 2.6, at: [0.8, 0.72, -0.56], aside: [0.62, 0.68, -0.42], off: [0.14, -0.02, -0.04] },
  { shape: 'b', size: 0.95, turn: 0.6, at: [-0.3, 0.4, 0.34], aside: [-0.26, 0.38, 0.26], off: [-0.12, -0.05, 0.08] },
  { shape: 'b', size: 0.72, turn: 3.3, at: [0.74, 0.3, -0.34], aside: [0.6, 0.32, -0.3], off: [0.12, -0.04, 0] },
  { shape: 'c', size: 1.2, turn: 1.1, at: [-0.62, 1.4, -1.34], aside: [-0.36, 1.08, -0.8], off: [-0.12, 0.05, -0.2] },
  { shape: 'c', size: 0.95, turn: 5.2, at: [0.84, 1.5, -1.32], aside: [0.66, 1.22, -0.92], off: [0.12, 0.04, -0.2] },
];

export async function loadIsle(ctx: SceneContext) {
  const [mill, plane, sky] = await Promise.all([
    Kit.load(ctx, 'windmill', WINDMILL, Windmill.own),
    loadPlane(ctx),
    // (of what the two islands of the game share, only the clouds)
    Kit.load(ctx, 'roblox', { cloud_a: COTTON, cloud_b: COTTON, cloud_c: COTTON }, (k) => {
      for (const o of [...k.root.children]) if (!o.name.startsWith('cloud')) o.removeFromParent();
    }),
  ]);
  return new Isle(ctx, mill, plane, sky);
}

export class Isle implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  /** the mill, and the ground it stands on */
  readonly body = [solid(new THREE.CylinderGeometry(0.36, 0.3, 0.9, 12), 0.32, 1.28, -0.1), solid(new THREE.BoxGeometry(1.5, 0.75, 0.8), 0, 0.6, 0)];
  private readonly mill: Windmill;
  private readonly rod: THREE.Mesh;
  private readonly pieces: { o: THREE.Object3D; from: THREE.Vector3; off: THREE.Vector3; at: number }[] = [];
  private readonly clouds: THREE.Object3D[];
  /** seconds since it began to come apart, or to go together (the other way round) */
  private t = Infinity;
  private open = false;
  /** it was in front in the last frame */
  private was = false;

  constructor(
    private readonly ctx: SceneContext,
    private readonly kit: Kit,
    private readonly plane: Plane,
    private readonly sky: Kit,
  ) {
    this.mill = new Windmill(kit);
    this.mill.shown.setFromAxisAngle(new THREE.Vector3(1, 0, 0), TIPPED);
    kit.root.position.y = RAISED;
    const mast = new THREE.Mesh(new THREE.LatheGeometry(MAST.line.map(([r, y]) => new THREE.Vector2(r, y)), 64));
    mast.position.set(MAST.x, 0, MAST.z);
    kit.dress(mast, ROD);
    this.rod = mast;
    this.clouds = CLOUDS.map(({ shape, size, turn }) => {
      const o = sky.get(`cloud_${shape}`).clone();
      o.name = 'cloud';
      o.scale.setScalar(size);
      o.rotation.y = turn;
      return o;
    });
    sky.root.clear();
    sky.root.add(...this.clouds);
    this.group.add(kit.root, mast, plane.group, sky.root);
    for (const [names, x, y, z, at] of OFF)
      for (const n of names) {
        const o = kit.get(n);
        this.pieces.push({ o, from: o.position.clone(), off: new THREE.Vector3(x, y, z), at });
      }
    for (const { o, off, at } of plane.pieces) this.pieces.push({ o, from: o.position.clone(), off, at });
    this.parts.push({ meshes: [...this.mill.names.map((n) => kit.get(n)), mast, ...plane.meshes, ...this.clouds], cursor: 'pointer', click: () => this.apart(!this.open) });
    this.mill.step(0, 0, true, 0, 0);
    this.pose(0, 1);
  }

  readonly action = { id: 'apart', label: 'Take the island and the plane apart', run: () => this.apart(!this.open) };

  private apart(yes: boolean) {
    if (yes === this.open) return;
    // (from wherever it is)
    const u = this.how;
    this.open = yes;
    this.t = (yes ? u : 1 - u) * GOES;
    this.ctx.say(yes ? 'The island comes apart: its ground, its fences and trees, the tower, the roof and the blades. So does the plane: its propeller, the housing of its engine, the cockpit, the wings, the tail and the tank.' : 'The island and the plane go together again.');
    if (this.ctx.reduced()) this.t = GOES;
  }

  /** how far it is apart */
  private get how() {
    const u = win(this.t, 0, GOES);
    return this.open ? u : 1 - u;
  }

  /** how far something is off its place, that comes off so soon (0: first): on the way out the highest goes first, on the way in the ground does */
  private off(at: number) {
    const u = win(this.how, at * 0.9, at * 0.9 + 0.5);
    return this.open ? backOut(u, 1.1) : inOut(u);
  }

  assemble(k: number) {
    this.kit.assemble(k);
    this.plane.assemble(k);
    this.sky.assemble(k);
  }

  begin(mode: EnterMode) {
    if (mode !== 'again') this.whole();
  }

  private whole() {
    this.open = false;
    this.t = Infinity;
  }

  leave() {
    this.whole();
    this.was = false;
  }

  aside() {
    this.apart(false);
  }

  step(dt: number, t: number, live: boolean, m: Motion, near: number) {
    const { how } = this;
    this.t += dt;
    if (this.open && (this.t > GOES + STAYS || !live)) this.apart(false);
    // (the anchor hangs, and stays behind when it is turned)
    this.mill.step(dt, t, this.ctx.reduced(), live ? m.ax : 0, live ? m.az : 0);
    // the plane shows what it can when the island comes to the front, and when it is whole again
    if (live && (!this.was || (how > 0 && !this.how))) this.plane.hurry();
    this.was = live;
    this.plane.step(dt, near, this.open || this.how > 0.3);
    this.pose(t, near);
  }

  private pose(t: number, near: number) {
    for (const { o, from, off, at } of this.pieces) o.position.copy(from).addScaledVector(off, this.off(at));
    const k = this.off(0.1);
    this.clouds.forEach((o, i) => {
      const { at, aside, off } = CLOUDS[i];
      // (they hardly move: a little to and fro, and up and down)
      o.position.set(lerp(aside[0], at[0], near) + off[0] * k + 0.026 * Math.sin(t * 0.33 + i * 1.7), lerp(aside[1], at[1], near) + off[1] * k + 0.013 * Math.sin(t * 0.52 + i * 2.9), lerp(aside[2], at[2], near) + off[2] * k);
    });
  }

  shadows(pen: ShadowPen) {
    pen(MAST.x, MAST.z, 0.24, 0.24, 0, 0.75);
    pen(0, 0.02, 0.62, 0.42, 0, 0.42);
  }

  dispose() {
    this.rod.geometry.dispose();
    this.plane.dispose();
    this.sky.dispose();
    this.kit.dispose();
  }
}
