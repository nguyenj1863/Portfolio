import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { Spring } from '../../motion/spring';
import { backOut, clamp01, inOut, lerp, smooth, win } from './motion';
import { APART, BACK, CHECK, GOAL, Jumper, MOVER, WIN, type State } from './roblox.jump';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Roblox: a small obstacle course in the air. Send the figure off and it jumps
 * for the block that slides to and fro. Too early or too late and it comes
 * apart below, and is put together again at the checkpoint; in time, and it
 * reaches the flag. (The jump itself: roblox.jump.ts.)
 */

/** how much larger the figure is than the numbers below (build_roblox.py) */
const S = 1.22;
/** its joints, from between its feet (m), and each piece's own middle and half size */
const PIECES = [
  { name: 'leg_l', at: [0.04, 0.15, 0], mid: [0, -0.075, 0], half: [0.036, 0.075, 0.041], late: 0 },
  { name: 'leg_r', at: [-0.04, 0.15, 0], mid: [0, -0.075, 0], half: [0.036, 0.075, 0.041], late: 0.04 },
  { name: 'torso', at: [0, 0.15, 0], mid: [0, 0.0825, 0], half: [0.079, 0.083, 0.047], late: 0.1 },
  { name: 'arm_l', at: [0.106, 0.3, 0], mid: [0, -0.062, 0], half: [0.025, 0.08, 0.033], late: 0.17 },
  { name: 'arm_r', at: [-0.106, 0.3, 0], mid: [0, -0.062, 0], half: [0.025, 0.08, 0.033], late: 0.21 },
  { name: 'head', at: [0, 0.315, 0], mid: [0, 0.075, 0], half: [0.084, 0.078, 0.08], late: 0.28 },
] as const;
const LEG = 0.15 * S;
/** its middle, which it tumbles about */
const MIDDLE = new THREE.Vector3(0, 0.23 * S, 0);
/** it looks along the course, a little toward the viewer */
const HEADING = 0.7;
/** the flag, down and up */
const FLAG = [0.13, 0.62] as const;

interface Piece {
  mesh: THREE.Mesh;
  at: THREE.Vector3;
  mid: THREE.Vector3;
  half: THREE.Vector3;
  late: number;
  /** its middle and how it is turned; how fast both change once it is loose; where it set off to be put together */
  p: THREE.Vector3;
  q: THREE.Quaternion;
  v: THREE.Vector3;
  w: THREE.Vector3;
  p0: THREE.Vector3;
  q0: THREE.Quaternion;
}

/** how the figure holds itself (rad; forward is positive) */
interface Pose {
  x: number;
  y: number;
  heading: number;
  tumble: number;
  lean: number;
  legs: [number, number];
  arms: [number, number];
  look: number;
  nod: number;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const V = new THREE.Vector3();
const QF = new THREE.Quaternion();
const Q = new THREE.Quaternion();
const M4 = new THREE.Matrix4();

export async function createRoblox(ctx: SceneContext): Promise<StageScene> {
  const s = new Roblox(ctx, 0);
  await s.build();
  return s;
}

class Roblox extends Sculpture {
  private readonly jumper = new Jumper();
  private pieces!: Piece[];
  private seen: State = 'ready';
  private hovered = false;
  private near = 0;
  private flag = 0;
  private glow = 0;
  private readonly dips = {
    check: new Spring(0, { frequency: 2.6, damping: 0.34 }),
    mover: new Spring(0, { frequency: 2.6, damping: 0.34 }),
    goal: new Spring(0, { frequency: 2.6, damping: 0.34 }),
  };
  private readonly hold: Pose = { x: 0, y: 0, heading: 0, tumble: 0, lean: 0, legs: [0, 0], arms: [0, 0], look: 0, nod: 0 };

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.56, el: 14 } : { top: 1.62, el: 13 };
  }

  async build() {
    const kit = await Kit.load(this.ctx, 'roblox');
    this.use(kit);
    this.pieces = PIECES.map((o) => ({
      mesh: kit.get(o.name),
      at: new THREE.Vector3(...o.at).multiplyScalar(S),
      mid: new THREE.Vector3(...o.mid).multiplyScalar(S),
      half: new THREE.Vector3(...o.half).multiplyScalar(S),
      late: o.late,
      p: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      w: new THREE.Vector3(),
      p0: new THREE.Vector3(),
      q0: new THREE.Quaternion(),
    }));
    (kit.uniforms('glow').uTintColor.value as THREE.Color).set('#65D994');
    const names = ['step', 'check', 'mover', 'goal'].flatMap((n) => [n, `${n}_core`]);
    this.part([...PIECES.map((o) => o.name), 'hair', ...names, 'plate', 'glow', 'flag'], {
      cursor: 'pointer',
      click: () => this.go(),
      hover: (on) => (this.hovered = on),
    });
    this.actions.push({ id: 'jump', label: 'Send the figure off to jump', run: () => this.go() });
    this.jumper.reset(true);
    this.pose();
  }

  private go() {
    if (!this.reduced) return this.jumper.go();
    // without the way there: at the flag, or back at the start
    const j = this.jumper;
    const won = j.state !== 'won';
    j.reset(true);
    if (won) Object.assign(j, { state: 'won', x: WIN, y: GOAL.top, t: 9 });
    this.seen = j.state;
    this.flag = won ? 1 : 0;
    this.ctx.say(won ? 'The figure reached the flag.' : 'The figure is back at the checkpoint.');
    this.pose();
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.seen = 'ready';
    this.flag = this.glow = 0;
    for (const s of Object.values(this.dips)) s.snap(0);
    this.jumper.reset(false, 0.8);
    if (mode === 'still') this.jumper.phase = 0.25;
    // the first time it is already on its way, and misses
    if (mode === 'first') this.tasks.after('go', 0.8, () => this.jumper.go());
    this.pose();
  }

  protected tick(dt: number, _m: Motion) {
    const j = this.jumper;
    if (!this.reduced) j.step(dt);
    if (j.state !== this.seen) this.changed(j.state);
    this.near = toward(this.near, this.hovered && j.state === 'ready' ? 1 : 0, 12, dt);
    this.glow = Math.max(0, this.glow - dt * 1.5);
    this.flag = clamp01(this.flag + (j.state === 'won' ? dt / 0.42 : j.state === 'back' ? -dt / 0.3 : 0));
    for (const s of Object.values(this.dips)) s.step(dt);
    if (j.state === 'apart') this.scatter(dt);
    this.pose();
  }

  private changed(now: State) {
    const j = this.jumper;
    const { check, mover, goal } = this.dips;
    if (now === 'jump') check.velocity -= 5;
    if (now === 'ride') mover.velocity -= 11;
    if (now === 'hop') mover.velocity -= 5;
    if (now === 'won') {
      goal.velocity -= 9;
      this.ctx.say('The figure landed on the moving block and reached the flag.');
    }
    if (now === 'apart') {
      this.settle(this.hold);
      for (const [i, p] of this.pieces.entries()) {
        const r = (k: number) => Math.sin(i * 12.9 + k * 78.2 + j.phase * 400) * 0.5;
        p.v.set(j.vx * 0.5 + (p.p.x - j.x) * 2.4 + r(1) * 0.7, 0.75 + (p.p.y - j.y) * 1.9 + r(2) * 0.3, r(3) * 1.1 - 0.12);
        p.w.set(r(4) * 16, r(5) * 12, r(6) * 16);
      }
    }
    if (now === 'back') {
      for (const p of this.pieces) {
        p.p0.copy(p.p);
        p.q0.copy(p.q);
      }
      this.glow = 1.5;
    }
    if (now === 'ready' && this.seen === 'back') {
      check.velocity -= 4;
      this.ctx.say('The figure is at the checkpoint again.');
    }
    this.seen = now;
  }

  /** six loose pieces on the platform */
  private scatter(dt: number) {
    if (!dt) return;
    for (const p of this.pieces) {
      p.v.y -= 7 * dt;
      p.p.addScaledVector(p.v, dt);
      const w = p.w.length();
      if (w > 0.01) p.q.premultiply(Q.setFromAxisAngle(V.copy(p.w).divideScalar(w), w * dt)).normalize();
      // how far it reaches down, turned as it is
      const e = M4.makeRotationFromQuaternion(p.q).elements;
      const reach = Math.abs(e[1]) * p.half.x + Math.abs(e[5]) * p.half.y + Math.abs(e[9]) * p.half.z;
      if (p.p.y < reach) {
        p.p.y = reach;
        if (p.v.y < 0) {
          p.v.y *= -0.34;
          p.v.x *= 0.62;
          p.v.z *= 0.62;
          p.w.multiplyScalar(0.42);
        }
      }
      // not into the letters, nor under the checkpoint
      if (p.p.z > 0.3) p.v.z = -Math.abs(p.v.z);
      if (p.p.x < -0.27) p.v.x = Math.max(p.v.x, 0.25);
    }
  }

  /** the pieces where they belong when the figure holds itself like this */
  private settle(o: Pose) {
    QF.setFromAxisAngle(Z, -o.tumble).multiply(Q.setFromAxisAngle(Y, o.heading)).multiply(Q.setFromAxisAngle(X, o.lean));
    // legs that stand apart carry it a little lower
    const low = LEG * (1 - Math.cos((Math.abs(o.legs[0]) + Math.abs(o.legs[1])) / 2)) * (o.tumble ? 0 : 1);
    for (const p of this.pieces) {
      const name = p.mesh.name;
      const leg = name.startsWith('leg');
      const left = name.endsWith('_l') ? 0 : 1;
      p.q.copy(QF);
      if (leg) p.q.multiply(Q.setFromAxisAngle(X, -o.legs[left]));
      else if (name.startsWith('arm')) p.q.multiply(Q.setFromAxisAngle(X, -o.arms[left])).multiply(Q.setFromAxisAngle(Z, (left ? -1 : 1) * 0.07));
      else if (name === 'head') p.q.multiply(Q.setFromAxisAngle(Y, o.look)).multiply(Q.setFromAxisAngle(X, o.nod));
      p.p.copy(p.at).sub(MIDDLE).applyQuaternion(QF).add(MIDDLE);
      p.p.x += o.x;
      p.p.y += o.y - low;
      p.p.add(V.copy(p.mid).applyQuaternion(p.q));
    }
  }

  private pose() {
    const { kit, hold: o } = this;
    const j = this.jumper;
    const dip = (n: keyof typeof this.dips) => this.dips[n].value * 0.045;
    kit.get('check').position.y = CHECK.top + dip('check');
    const mover = kit.get('mover');
    mover.position.set(j.block, MOVER.top + dip('mover'), 0);
    // it leans into its way a little
    mover.rotation.z = Math.sin(j.phase * Math.PI * 2) * 0.035;
    kit.get('goal').position.y = GOAL.top + dip('goal');
    const up = backOut(this.flag, 1.1);
    kit.get('flag').position.y = lerp(FLAG[0], FLAG[1], up);
    kit.tint('flag', smooth(win(this.flag, 0.1, 0.7)));
    kit.tint('glow', Math.min(1, this.glow));

    o.x = j.x;
    o.y = j.y;
    o.heading = HEADING;
    o.tumble = o.lean = o.nod = 0;
    o.look = 0;
    const s = j.state;
    if (s === 'ready' || s === 'back') {
      // breathing, eyes on the block; crouched and ready with a pointer on it
      const wait = Math.sin(this.t * 2.2);
      o.y += dip('check');
      o.legs = [0.06 + this.near * 0.5, -0.06 - this.near * 0.5];
      o.arms = [0.08 + wait * 0.05 - this.near * 0.75, 0.08 - wait * 0.05 - this.near * 0.75];
      o.lean = this.near * 0.2;
      o.look = 0.35 * Math.cos(j.phase * Math.PI * 2) * 0.4 - this.near * 0.2;
      o.nod = wait * 0.02;
    } else if (s === 'run') {
      const a = Math.sin((j.t / 0.2) * Math.PI * 2);
      o.legs = [a * 0.95, -a * 0.95];
      o.arms = [-a * 1.1, a * 1.1];
      o.lean = 0.24;
    } else if (s === 'jump' || s === 'hop') {
      const u = clamp01(j.t / 0.5);
      const reach = smooth(win(u, 0, 0.22));
      const land = smooth(win(u, 0.7, 1));
      o.legs = [reach * (0.95 - land * 0.55), -reach * (0.8 - land * 0.95)];
      o.arms = [reach * (2.5 - land * 1.1) + Math.sin(j.t * 30) * 0.12, reach * (2.1 - land * 0.9) - Math.sin(j.t * 30) * 0.12];
      o.lean = 0.16 - land * 0.2;
    } else if (s === 'fall') {
      o.tumble = Math.min(2.4, j.t * 7.5) * (j.vx < 0 ? -1 : 1);
      o.legs = [0.7 + Math.sin(j.t * 34) * 0.7, -0.5 - Math.sin(j.t * 34) * 0.7];
      o.arms = [2.5 + Math.sin(j.t * 40) * 0.6, 2.5 - Math.sin(j.t * 40) * 0.6];
    } else if (s === 'ride') {
      const c = 1 - smooth(win(j.t, 0.03, 0.26));
      o.y += dip('mover');
      o.legs = [0.12 + c * 0.55, -0.12 - c * 0.55];
      o.arms = [0.3 + c * 0.9, 0.3 + c * 0.9];
      o.lean = c * 0.24;
    } else if (s === 'won') {
      // three small hops with both arms up, then it looks at whoever sent it
      const hop = j.t < 1.05 ? Math.abs(Math.sin((j.t / 0.35) * Math.PI)) * 0.075 * (1 - j.t / 1.4) : 0;
      const tired = smooth(win(j.t, 1.2, 1.7));
      o.y += dip('goal') + hop;
      o.heading = lerp(HEADING, 0.12, smooth(win(j.t, 0.05, 0.4)));
      o.legs = [0.05 + hop * 3, -0.05 - hop * 3];
      const cheer = smooth(win(j.t, 0, 0.16)) * (1 - tired);
      const breath = Math.sin(this.t * 2.2) * 0.05;
      o.arms = [0.08 + cheer * 2.85 + breath, 0.08 + cheer * 2.85 - breath];
      o.nod = -0.12 * cheer;
    }
    if (s !== 'apart') this.settle(o);
    for (const p of this.pieces) {
      let { p: at, q } = p;
      if (s === 'back') {
        const u = inOut(win(j.t, p.late, p.late + BACK - 0.28));
        // over the edge of the block, not through it
        at = AT.lerpVectors(p.p0, p.p, u);
        at.y += 0.34 * Math.sin(Math.PI * u) * (1 - 0.4 * u);
        q = TURN.slerpQuaternions(p.q0, p.q, smooth(u));
      }
      p.mesh.quaternion.copy(q);
      p.mesh.position.copy(at).sub(V.copy(p.mid).applyQuaternion(q));
    }
  }

  shadows(pen: ShadowPen) {
    const j = this.jumper;
    pen(-1.14, 0.08, 0.19, 0.21, 0, 0.8, 1);
    pen(CHECK.x, 0, 0.29, 0.27, 0, 0.66, 1);
    pen(j.block, 0, 0.22, 0.23, 0, 0.48, 1);
    pen(GOAL.x, -0.04, 0.31, 0.29, 0, 0.52, 1);
    // whoever is over the gap has a shadow below, darker the nearer it is
    if (j.state === 'fall' || j.state === 'jump' || j.state === 'hop') pen(j.x, 0, 0.1, 0.08, 0, 0.9 - j.y * 0.8);
    if (j.state === 'apart') {
      const gone = win(j.t, APART - 0.1, APART);
      for (const p of this.pieces) pen(p.p.x, p.p.z, 0.075, 0.06, 0, (0.75 - p.p.y) * (1 - gone));
    }
  }
}

const AT = new THREE.Vector3();
const TURN = new THREE.Quaternion();
