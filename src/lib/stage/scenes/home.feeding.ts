import * as THREE from 'three';
import { LINKS, Path, grasp, reach, stand, type Grasp, type Joints, type Key } from './arm.reach.ts';

/**
 * How the seal feeds itself: where everything stands, the way the arm takes
 * the strawberry to its mouth and back, and when what happens. Only numbers;
 * home.ts draws it, and a test walks along with it and looks whether anything
 * touches what it shouldn't.
 *
 * All in the sculpture's own frame (m), times in seconds.
 */

/** the ramekin, and how large it stands against its model; the seal on it and the arm beside it */
export const DISH = new THREE.Vector3(0.14, 0, -0.04);
export const SIZE = 1.12;
export const SEAL = new THREE.Vector3(0.05, 0.545, -0.12).multiplyScalar(SIZE).add(DISH);
export const ARM = new THREE.Vector3(-0.93, 0, -0.25);
/** how high the sugar lies */
export const SUGAR = 0.545 * SIZE;

/** the strawberry against its model, from its tip to under its leaves, and where the pads take it (from the tip) */
export const FRUIT = 0.88 * SIZE;
export const TALL = 0.37 * FRUIT;
export const TAKE = 0.246 * FRUIT;
/** half the way between the pads: open, and round it */
export const OPEN = 0.196;
export const SHUT = 0.157;
/** and when the arm has nothing to do */
const IDLE = 0.118;

/** where the strawberry stands before, on its tip, leaning a little */
export const STANDS = {
  at: new THREE.Vector3(-0.4, SUGAR + 0.012, -0.22),
  q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, 0.2)),
};

const UP = new THREE.Vector3(0, 1, 0);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the middle of the seal's mouth in its own frame, and which way it faces there (build_dessert.py) */
const MOUTH = v(0.003, 0.172, 0.2936);
const FACES = v(0.025, -0.048, 0.999).normalize();
/** its neck, and between which heights the cream turns with the face (seal.ts) */
const NECK = v(0, 0.12, -0.02);
const GIVES = THREE.MathUtils.smoothstep(MOUTH.y, 0.02, 0.2);

/** where its mouth is when its head is turned like this, and leans forward this far (its own metres) */
export function mouthAt(turn: number, nod: number, lean: number, fore = 0) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(nod * GIVES, turn * GIVES, lean * GIVES, 'YXZ'));
  return {
    at: MOUTH.clone().sub(NECK).add(v(0, 0, fore * GIVES)).applyQuaternion(q).add(NECK).multiplyScalar(SIZE).add(SEAL),
    out: FACES.clone().applyQuaternion(q),
  };
}

/** how it holds its head while it eats: turned to what is coming, and leaning toward it */
export const EATS = { turn: -0.58, nod: 0.03, fore: 0.036 };

/** what happens when (s) */
export const WHEN = {
  sees: 0.55,
  asks: 0.95,
  works: 1.4,
  /** the arm goes, is round the fruit, has it, is up with it */
  goes: 1.85,
  round: 2.7,
  takes: 2.91,
  lifts: 3.21,
  /** it holds it to the cheek; the seal thinks about that; it tries again, with great care */
  misses: 4.08,
  sighs: 4.2,
  tries: 5.06,
  offers: 5.64,
  bites: 5.94,
  eats: 6.08,
  /** the rest goes back */
  lies: 7.22,
  frees: 7.42,
  /** and the arm to where it was */
  clear: 7.72,
  ends: 8.52,
} as const;

/** what the seal does meanwhile */
export interface Cue {
  t: number;
  feel?: 'happy' | 'curious' | 'willed' | 'focused' | 'strained' | 'unmoved' | 'hungry' | 'chews' | 'savours' | 'proud';
  /** where its eyes go (-1..1; 'fruit': wherever the strawberry goes), and its head: to the side, down (rad) */
  eyes?: [number, number] | 'fruit';
  head?: [number, number];
  /** how far it leans forward (its own metres) */
  fore?: number;
  /** its helmet is at work */
  lit?: boolean;
  /** a little push from within (it swallows, it is pleased) */
  push?: number;
  bite?: boolean;
}
export const STORY: Cue[] = [
  { t: WHEN.sees, feel: 'curious', eyes: 'fruit', head: [-0.42, 0.03] },
  { t: WHEN.asks, eyes: [-1, 0.6], head: [-0.6, -0.08] },
  { t: WHEN.works, feel: 'willed', eyes: 'fruit', head: [-0.44, 0.06], fore: 0.008, lit: true },
  { t: WHEN.round - 0.25, feel: 'focused', head: [-0.46, 0.08], fore: 0.02 },
  { t: WHEN.lifts, head: [EATS.turn, EATS.nod] },
  // that was its cheek. It looks at whoever is watching, for just long enough
  { t: WHEN.sighs, feel: 'unmoved', eyes: [1.7, 0.2], fore: 0.006 },
  { t: WHEN.tries - 0.2, feel: 'strained', eyes: 'fruit', fore: EATS.fore },
  { t: WHEN.offers, feel: 'hungry' },
  { t: WHEN.bites + 0.02, feel: 'chews', eyes: [0, 0], push: -0.24, bite: true, fore: 0.012 },
  { t: WHEN.eats + 0.2, push: 0.2 },
  { t: WHEN.eats + 0.42, push: -0.18, head: [-0.36, 0.02], fore: 0 },
  { t: WHEN.eats + 0.7, feel: 'savours', push: 0.14 },
  { t: WHEN.lies - 0.22, feel: 'happy', eyes: [-0.7, -0.5], head: [-0.32, 0.07] },
  { t: WHEN.frees, lit: false, eyes: [0, 0], head: [0, 0] },
  { t: WHEN.clear, feel: 'proud', push: 0.28 },
  { t: WHEN.ends + 0.3, feel: 'happy' },
];

/** which way the hand points: down on the fruit; to the mouth, from the side; and as it lays it down */
const DOWN = UP.clone().applyQuaternion(STANDS.q).negate();
const TO_MOUTH = v(0.95, 0.05, -0.3).normalize();
const LAYS = v(0.7, -0.407, 0.587).normalize();
/** its fingers are in front of the fruit and behind it: over it is the helmet, under it the sugar */
const PINCH = v(0, 0, 1);

/** the middle between the pads when the fruit's tip is there and the hand points that way */
const hold = (tip: THREE.Vector3, way: THREE.Vector3) => tip.clone().addScaledVector(way, -TAKE);

/** where the strawberry lies afterwards: on its side, what is missing toward the visitor */
export const LIES = v(-0.385, SUGAR + 0.152, 0.14);

export interface Feeding {
  path: Path;
  /** the fruit as the hand holds it */
  inHand: { at: THREE.Vector3; q: THREE.Quaternion };
  /** and where it is in the end */
  rests: { at: THREE.Vector3; q: THREE.Quaternion };
  rest: Joints;
  idle: number;
}

const M = new THREE.Matrix4();
/** which way a hand is turned: its fingers apart along x, pointing along y */
export const handed = (g: Grasp, q = new THREE.Quaternion()) => q.setFromRotationMatrix(M.makeBasis(g.side, g.way, v(0, 0, 0).crossVectors(g.side, g.way)));

/** the whole way of the arm */
export function feeding(): Feeding {
  const { at: mouth, out } = mouthAt(EATS.turn, EATS.nod, 0, EATS.fore);
  const left = v(0, 0, 0).crossVectors(out, UP).normalize();
  const tip = (side: number, up: number, off: number) => mouth.clone().addScaledVector(left, side).addScaledVector(UP, up).addScaledVector(out, off);

  const take = grasp(hold(STANDS.at, DOWN), DOWN, PINCH);
  const pinch = v(0, 0.12, 1);
  const offer = (side: number, up: number, off: number, into = 0) => grasp(hold(tip(side, up, off).addScaledVector(TO_MOUTH, into), TO_MOUTH), TO_MOUTH, pinch);
  const flat = v(0, 0, 0).crossVectors(LAYS, UP).normalize();
  const lay = grasp(LIES, LAYS, flat);
  const away = (d: number) => ({ ...lay, at: lay.at.clone().addScaledVector(LAYS, -d) });

  const rest = grasp(v(-0.66, 0.94, 0.0), v(0.16, -0.98, 0.1), v(0.8, 0, 0.6));
  const W = WHEN;
  const plan: [number, Grasp, number, boolean?][] = [
    [0, rest, IDLE, true],
    [W.goes, rest, IDLE, true],
    // it comes from the side, its fingers in front of the fruit and behind it
    [W.goes + 0.5, grasp(v(-0.68, 1.0, -0.17), v(0.32, -0.95, 0), PINCH), OPEN],
    [W.round, take, OPEN, true],
    [W.takes, take, SHUT, true],
    [W.lifts, { ...take, at: take.at.clone().add(v(-0.05, 0.12, 0.06)) }, SHUT],
    [(W.lifts + W.misses) / 2 - 0.03, grasp(v(-0.53, 0.97, 0.13), v(0.6, -0.78, -0.12), v(0.1, 0, 1)), SHUT],
    [W.misses, offer(-0.075, -0.025, 0.03), SHUT, true],
    [W.tries, offer(-0.075, -0.025, 0.03), SHUT, true],
    [W.offers, offer(0, 0, 0.026), SHUT, true],
    [W.bites, offer(0, 0, 0.0, 0.062), SHUT, true],
    [W.eats, offer(0, 0, 0.0, 0.062), SHUT, true],
    [W.eats + 0.26, offer(-0.05, 0.02, 0.08), SHUT],
    [W.lies - 0.5, grasp(v(-0.43, 0.93, 0.2), v(0.85, -0.32, 0.22), v(-0.25, 0, 1)), SHUT],
    [W.lies - 0.17, { ...lay, at: lay.at.clone().add(v(-0.012, 0.05, 0)) }, SHUT],
    [W.lies, lay, SHUT, true],
    [W.frees, lay, OPEN - 0.012, true],
    [W.clear, away(0.2), OPEN - 0.012],
    [W.ends, rest, IDLE, true],
  ];
  const keys: Key[] = [];
  // (nearly straight down is no place to begin counting turns from: the first pose decides)
  let last: Joints = [1.2, 0, 1.5, 0, 1, 0];
  let restQ: Joints = last;
  for (const [t, g, open, still] of plan) {
    const q: Joints = [0, 0, 0, 0, 0, 0];
    reach({ ...g, at: g.at.clone().sub(ARM) }, last, q);
    if (!keys.length) restQ = q;
    keys.push({ t, q, open, still });
    last = q;
  }
  // it comes back to the very same turns
  const end = keys[keys.length - 1];
  end.q = end.q.map((x, i) => restQ[i] + Math.round((x - restQ[i]) / (2 * Math.PI)) * 2 * Math.PI) as Joints;

  const hand = handed(take).invert();
  const inHand = { at: STANDS.at.clone().sub(take.at).applyQuaternion(hand), q: hand.clone().multiply(STANDS.q) };
  const last2 = handed(lay);
  return {
    path: new Path(keys),
    inHand,
    rests: { at: inHand.at.clone().applyQuaternion(last2).add(lay.at), q: last2.clone().multiply(inHand.q) },
    rest: restQ,
    idle: IDLE,
  };
}

/** how the arm is folded up while it sleeps under the dome of the opening (rad): all of it within that, and beside the ramekin */
export const FOLDED: Joints = [0.58, 0.48, 0.96, -0.53, 1.9, 1.74];

/** from there to where it rests: 0 folded, 1 awake; the wrist follows the elbow, and that the shoulder */
export function unfold(u: number, rest: Joints, out: Joints) {
  for (let i = 0; i < 6; i++) {
    const from = [0.1, 0, 0.06, 0.2, 0.2, 0.2][i];
    out[i] = FOLDED[i] + (rest[i] - FOLDED[i]) * THREE.MathUtils.smootherstep(u, from, from + 0.8);
  }
  return out;
}

/** where the hand is with these angles, in the sculpture's frame */
export function handAt(q: Joints, g: Grasp, wrist?: THREE.Vector3, elbow?: THREE.Vector3) {
  stand(q, g, wrist, elbow);
  g.at.add(ARM);
  wrist?.add(ARM);
  elbow?.add(ARM);
  return g;
}

export { LINKS };
