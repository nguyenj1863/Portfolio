import * as THREE from 'three';
import { DISH as HOME, FRUIT, SIZE as HOMESIZE, feeding, handed } from './home.feeding.ts';
import { reach, stand, type Grasp, type Joints } from './arm.reach.ts';
import { FLAT, PH, PW, Strip, type Bend } from './contact.strip.ts';

/**
 * How the last page hands over its receipt: where everything stands, how the
 * paper hangs in the printer and in the arm's hand, and how the hand gets
 * there. Only numbers; contact.ts draws it, and a test looks whether the
 * fingers really have the paper and whether anything touches what it shouldn't.
 *
 * All in the sculpture's own frame (m), times in seconds.
 */

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the printer (its model has the slot), turned a little toward the dessert */
export const PRINTER = { at: v(-0.43, 0, 0.06), yaw: (9 * Math.PI) / 180, w: 0.64, h: 0.44, d: 0.56, slot: [0, 0.4, 0.0575] as const };
/** what is left of the dessert: the homepage's ramekin, a little smaller */
export const DISH = v(0.53, 0, -0.12);
export const SIZE = 0.92;
/** the seal has eaten the middle of it, sits there this much lower (build_contact.py), and has turned to the printer */
const EATEN = 0.1;
export const SEAL = { at: v(-0.01, 0.545 - EATEN, -0.075), yaw: -0.2 };
/** the arm, on the other side of the printer */
export const ARM = v(-1.04, 0, -0.02);

/** the strawberry lies on the sugar beside it, as the arm put it down on the homepage (there: feeding()); what is missing is turned to the visitor */
export function berryAt() {
  const { rests } = feeding();
  const k = SIZE / HOMESIZE;
  const turn = new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), -0.62);
  // about its middle, which stays where it is
  const middle = v(0, 0.5 * FRUIT * 0.37, 0).applyQuaternion(rests.q);
  const at = rests.at.clone().add(middle).sub(HOME).multiplyScalar(k);
  at.add(v(0.03, 0.004, 0.02)).add(DISH).sub(middle.applyQuaternion(turn).multiplyScalar(k));
  return { at, q: turn.multiply(rests.q), size: FRUIT * k };
}

// ---------------------------------------------------------------------------
// the paper
// ---------------------------------------------------------------------------

/** how much of it hangs out of the printer (m) when it has been printed */
export const REST = PH - 0.088;

/** what moves it while it hangs there */
export interface Hang {
  /** how much of it is out (m) */
  out: number;
  /** how far the arm holds it out: 0 not at all, 1 to the visitor, a little more when they reach for it */
  offer: number;
  /** a sway toward (-) and away from the viewer (rad), how its free end curls (a curvature), how far it is turned (rad) */
  lean: number;
  tip: number;
  twist: number;
}

/** by itself it curls back, as it was on the roll; held out it comes toward the visitor and stands up again */
export function hang(h: Hang, b: Bend): Bend {
  const k = h.offer;
  const free = 0.3 + 0.7 * Math.min(1, h.out / PH);
  Object.assign(b, FLAT);
  b.from = Math.max(0, PH - h.out);
  b.lean = Math.PI / 2 - 0.13 - 0.25 * k + h.lean * free;
  b.curl = 0.62 + 0.16 * k + h.lean * 1.6;
  b.tip = h.tip * (1 - 0.8 * Math.min(1, k));
  b.twist = h.twist - 0.1 * k;
  b.cup = 0.9 - 0.45 * Math.min(1, k);
  return b;
}

// ---------------------------------------------------------------------------
// the hand
// ---------------------------------------------------------------------------

/** where on the paper it takes it (from its middle): near its upper left corner, beside the name */
export const PINCH = { x: -PW / 2 + 0.024, up: PH / 2 - 0.05 };
/** how far below its edge the hand points, across the paper (rad) */
const DOWN = 0.5;
/** its pads meet a little beyond the middle of them (arm.reach.ts has the way to that) */
const PADS = 0.05;
/** half the way between the pads (m): round the paper, open beside it, at rest */
export const SHUT = 0.0262;
export const OPEN = 0.066;
export const IDLE = 0.1;
/** and how far it is drawn back while it waits */
export const BACK = 0.085;

const M = new THREE.Matrix4();
const TURN = new THREE.Matrix4().compose(PRINTER.at, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, PRINTER.yaw, 0)), v(1, 1, 1));
const P = v(0, 0, 0);
const X = v(0, 0, 0);
const Y = v(0, 0, 0);

/** a point of the hanging paper in the sculpture's frame (x across, up along it, from its middle) */
export function paperAt(s: Strip, x: number, up: number, out: THREE.Vector3) {
  s.fromSlot(x, up, out);
  out.x += PRINTER.slot[0];
  out.y += PRINTER.slot[1];
  out.z += PRINTER.slot[2];
  return out.applyMatrix4(TURN);
}

/** how the hand holds the paper there; `back`: drawn back this far (m) */
export function holding(s: Strip, back: number, g: Grasp): Grasp {
  const { x, up } = PINCH;
  paperAt(s, x, up, P);
  paperAt(s, x + 0.01, up, X).sub(P).normalize();
  paperAt(s, x, up - 0.01, Y).sub(P).normalize();
  // along the paper, down and to its middle; one finger before it and one behind
  g.way.copy(X).multiplyScalar(Math.cos(DOWN)).addScaledVector(Y, Math.sin(DOWN)).normalize();
  g.side.copy(Y).cross(X).normalize();
  g.at.copy(P).addScaledVector(g.way, -PADS - back);
  return g;
}

/** the arm at rest: its hand hangs beside the printer */
export const RELAXED: Grasp = { at: v(-0.94, 0.8, 0.27), way: v(0.18, -0.97, 0.12).normalize(), side: v(0.55, 0.0, 0.83) };
RELAXED.side.addScaledVector(RELAXED.way, -RELAXED.side.dot(RELAXED.way)).normalize();

const A = new THREE.Quaternion();
const B = new THREE.Quaternion();
/** between two ways to hold the hand; `bow`: how far it keeps to the left of the straight way (m) */
export function between(a: Grasp, b: Grasp, u: number, g: Grasp, bow = 0): Grasp {
  handed(a, A);
  handed(b, B);
  A.slerp(B, u);
  g.at.lerpVectors(a.at, b.at, u);
  g.at.x -= Math.sin(Math.PI * u) * bow;
  M.makeRotationFromQuaternion(A);
  g.side.setFromMatrixColumn(M, 0);
  g.way.setFromMatrixColumn(M, 1);
  return g;
}

/** counting turns begins here */
export const START: Joints = [0.4, -0.2, 1.4, 0, 1.2, 0];

/** the joints for a hand in the sculpture's frame -> how far it falls short (m) */
export function pose(g: Grasp, last: Joints, out: Joints) {
  P.copy(g.at);
  g.at.sub(ARM);
  const short = reach(g, last, out);
  g.at.copy(P);
  return short;
}

/** and where the hand, the wrist and the elbow are with these */
export function armAt(q: Joints, g: Grasp, wrist?: THREE.Vector3, elbow?: THREE.Vector3) {
  stand(q, g, wrist, elbow);
  for (const p of [g.at, wrist, elbow]) p?.add(ARM);
  return g;
}

// ---------------------------------------------------------------------------
// the first time
// ---------------------------------------------------------------------------

/** the receipt is printed while the seal looks on; then its helmet lights up, and the arm holds it out */
export const WHEN = {
  prints: 0.35,
  printed: 1.5,
  thinks: 1.0,
  goes: 1.15,
  there: 2.15,
  shuts: 2.3,
  has: 2.48,
  offers: 2.5,
  done: 3.5,
} as const;
/** how much of it is out when somebody arrives, before the rest is printed */
export const BEGUN = 0.42;
