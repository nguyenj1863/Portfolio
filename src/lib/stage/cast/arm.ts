import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import type { Kit } from '../scenes/kit';

/**
 * The robot arm (build_home.py): turret, shoulder, elbow, wrist, and a gripper
 * that turns about its own axis.
 *
 * A scene says where the gripper's pads should be and how it hangs there; the
 * angles follow from that. Each joint then goes to its angle like something
 * that weighs a little: it lags when it starts and settles when it stops.
 */

/** where the gripper is: round the arm (rad, 0 toward the viewer), how far out, how high (m); how far it leans outward from hanging straight down, how far it is turned (rad), and how far its pads are apart (m) */
export interface Pose {
  round: number;
  out: number;
  high: number;
  tilt: number;
  roll: number;
  grip: number;
}

const FIELDS = ['round', 'out', 'high', 'tilt', 'roll', 'grip'] as const;

/** speed and acceleration both begin and end at nothing */
export const gentle = (x: number) => x * x * x * (10 - 15 * x + 6 * x * x);

export interface Move {
  /** seconds */
  dur: number;
  to?: Partial<Pose>;
  /** it goes over there in a bow this high (m) */
  over?: number;
  /** when it begins, and when it is done */
  first?: () => void;
  then?: () => void;
}

export class Arm {
  readonly root: THREE.Object3D;
  /** what the gripper carries hangs from this */
  readonly hand: THREE.Object3D;
  readonly pose: Pose = { round: 0, out: 0.5, high: 0.8, tilt: 0, roll: 0, grip: 0.1 };
  private readonly from: Pose = { ...this.pose };
  private readonly to: Pose = { ...this.pose };
  private readonly s: number;
  private readonly a: number;
  private readonly b: number;
  private readonly t: number;
  private readonly j: Record<'j1' | 'j2' | 'j3' | 'j5' | 'j6', THREE.Object3D>;
  private readonly turn = {
    j1: new Spring(0, { frequency: 3.4, damping: 0.72 }),
    j2: new Spring(0, { frequency: 4.4, damping: 0.8 }),
    j3: new Spring(0, { frequency: 4.4, damping: 0.76 }),
    j5: new Spring(0, { frequency: 5.2, damping: 0.72 }),
    j6: new Spring(0, { frequency: 5.2, damping: 0.8 }),
  };
  private readonly fingers: [THREE.Object3D, THREE.Object3D];
  private readonly gap = new Spring(0.1, { frequency: 7, damping: 0.9 });
  private script: Move[] = [];
  private clock = 0;

  constructor(kit: Kit) {
    this.root = kit.get('arm');
    const [s, a, b, t] = this.root.userData.links as number[];
    this.s = (this.root.userData.foot as number) + s;
    this.a = a;
    this.b = b;
    this.t = t;
    this.j = { j1: kit.get('j1'), j2: kit.get('j2'), j3: kit.get('j3'), j5: kit.get('j5'), j6: kit.get('j6') };
    this.hand = this.j.j6;
    this.fingers = [kit.get('finger_l'), kit.get('finger_r')];
  }

  /** the pose with the pads round a point (in the frame the arm stands in), or so far above it */
  over(p: THREE.Vector3, up = 0): Pick<Pose, 'round' | 'out' | 'high'> {
    const { position, rotation, scale } = this.root;
    const x = (p.x - position.x) / scale.x;
    const z = (p.z - position.z) / scale.x;
    const c = Math.cos(rotation.y);
    const s = Math.sin(rotation.y);
    return { round: Math.atan2(c * x - s * z, s * x + c * z), out: Math.hypot(x, z), high: (p.y + up - position.y) / scale.x };
  }

  get busy() {
    return this.script.length > 0;
  }

  /** do these one after another; whatever it was doing is dropped */
  play(moves: Move[]) {
    this.script = moves;
    this.clock = 0;
    if (moves.length) this.start();
  }

  private start() {
    const m = this.script[0];
    Object.assign(this.from, this.pose);
    Object.assign(this.to, this.pose, m.to);
    m.first?.();
  }

  /** stand like this, at once */
  stand(p: Partial<Pose>) {
    this.script = [];
    Object.assign(this.pose, p);
    this.solve();
    for (const k of Object.values(this.turn)) k.snap(k.target);
    this.gap.snap(this.pose.grip);
    this.show();
  }

  step(dt: number) {
    let rest = dt;
    while (this.script.length && rest > 0) {
      const m = this.script[0];
      this.clock += rest;
      rest = Math.max(0, this.clock - m.dur);
      const u = m.dur ? Math.min(1, this.clock / m.dur) : 1;
      const e = gentle(u);
      for (const f of FIELDS) this.pose[f] = this.from[f] + (this.to[f] - this.from[f]) * e;
      if (m.over) this.pose.high += m.over * Math.sin(Math.PI * e);
      if (u < 1) break;
      this.clock = 0;
      this.script.shift();
      const { length } = this.script;
      m.then?.();
      // (`then` may have given it something else to do)
      if (this.script.length && this.script.length === length) this.start();
    }
    this.solve();
    for (const k of Object.values(this.turn)) k.step(dt);
    this.gap.step(dt);
    this.show();
  }

  /** the angles that bring the pads there */
  private solve() {
    const { pose, turn, a, b, t } = this;
    turn.j1.target = pose.round;
    const r = pose.out - Math.sin(pose.tilt) * t;
    const h = pose.high + Math.cos(pose.tilt) * t - this.s;
    // what is out of reach it reaches for as far as it can
    const far = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, Math.hypot(r, h)));
    const bend = Math.acos(Math.max(-1, Math.min(1, (far * far - a * a - b * b) / (2 * a * b))));
    turn.j3.target = bend;
    turn.j2.target = Math.atan2(r, h) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
    turn.j5.target = Math.PI - pose.tilt - turn.j2.target - bend;
    turn.j6.target = pose.roll;
    this.gap.target = pose.grip;
  }

  private show() {
    const { j, turn } = this;
    j.j1.rotation.y = turn.j1.value;
    j.j2.rotation.x = turn.j2.value;
    j.j3.rotation.x = turn.j3.value;
    j.j5.rotation.x = turn.j5.value;
    j.j6.rotation.y = turn.j6.value;
    const half = Math.max(0, this.gap.value) / 2;
    this.fingers[0].position.x = -half;
    this.fingers[1].position.x = half;
  }
}
