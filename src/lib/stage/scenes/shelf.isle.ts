import * as THREE from 'three';
import { backOut, inOut, win } from './motion';
import { Windmill } from './roblox.windmill';
import type { Kit, Look } from './kit';
import type { Exhibit } from './shelf';
import type { EnterMode, Motion, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, making things: Windmill Island out of the Roblox scene, the
 * very same model in its own colours, on a rod like any other model in a
 * collection. It comes apart into what it is built of, and goes together again.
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

export class Isle implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  private readonly mill: Windmill;
  private readonly rod: THREE.Mesh;
  private readonly pieces: { o: THREE.Object3D; from: THREE.Vector3; off: THREE.Vector3; at: number }[] = [];
  /** seconds since it began to come apart, or to go together (the other way round) */
  private t = Infinity;
  private open = false;

  constructor(
    private readonly ctx: SceneContext,
    readonly kit: Kit,
  ) {
    this.mill = new Windmill(kit);
    this.mill.shown.setFromAxisAngle(new THREE.Vector3(1, 0, 0), TIPPED);
    kit.root.position.y = RAISED;
    const mast = new THREE.Mesh(new THREE.LatheGeometry(MAST.line.map(([r, y]) => new THREE.Vector2(r, y)), 64));
    mast.position.set(MAST.x, 0, MAST.z);
    kit.dress(mast, ROD);
    this.rod = mast;
    this.group.add(kit.root, mast);
    for (const [names, x, y, z, at] of OFF)
      for (const n of names) {
        const o = kit.get(n);
        this.pieces.push({ o, from: o.position.clone(), off: new THREE.Vector3(x, y, z), at });
      }
    this.parts.push({ meshes: this.mill.names.map((n) => kit.get(n)), cursor: 'pointer', click: () => this.apart(!this.open) });
    this.mill.step(0, 0, true, 0, 0);
  }

  readonly action = { id: 'apart', label: 'Take the island apart', run: () => this.apart(!this.open) };

  private apart(yes: boolean) {
    if (yes === this.open) return;
    // (from wherever it is)
    const u = this.how;
    this.open = yes;
    this.t = (yes ? u : 1 - u) * GOES;
    this.ctx.say(yes ? 'The island comes apart: its ground, its fences and trees, the tower, the roof and the blades.' : 'The island goes together again.');
    if (this.ctx.reduced()) {
      this.t = GOES;
      this.pose();
    }
  }

  /** how far it is apart */
  private get how() {
    const u = win(this.t, 0, GOES);
    return this.open ? u : 1 - u;
  }

  begin(mode: EnterMode) {
    if (mode !== 'again') this.whole();
  }

  private whole() {
    this.open = false;
    this.t = Infinity;
    this.pose();
  }

  leave() {
    this.whole();
  }

  step(dt: number, t: number, live: boolean, m: Motion) {
    this.t += dt;
    if (this.open && (this.t > GOES + STAYS || !live)) this.apart(false);
    // (the anchor hangs, and stays behind when it is turned)
    this.mill.step(dt, t, this.ctx.reduced(), live ? m.ax : 0, live ? m.az : 0);
    this.pose();
  }

  private pose() {
    const { how } = this;
    for (const { o, from, off, at } of this.pieces) {
      // on the way out the highest goes first, on the way in the ground does
      const u = win(how, at * 0.9, at * 0.9 + 0.5);
      const k = this.open ? backOut(u, 1.1) : inOut(u);
      o.position.copy(from).addScaledVector(off, k);
    }
  }

  shadows(pen: ShadowPen) {
    pen(MAST.x, MAST.z, 0.24, 0.24, 0, 0.75);
    pen(0, 0.02, 0.62, 0.42, 0, 0.42);
  }

  dispose() {
    this.rod.geometry.dispose();
    this.kit.dispose();
  }
}
