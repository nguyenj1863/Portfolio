/**
 * How the ninja comes about. It stands closed and bowed at first, its pleats
 * shut and everything that can be folded folded away; then it steps into its
 * stance, and one piece after another opens along its crease. Each piece turns
 * about one axis from an angle to none, so the end is always exactly the
 * figure as it was made. Pure numbers; codeninjas.ts gives them to the paper.
 */
import { backOut, easeOut, inOut, smooth, win } from './motion.ts';

const DEG = Math.PI / 180;

export interface Fold {
  piece: string;
  /** how far it is folded over at first (rad), about the axis of its crease */
  by: number;
  /** when it opens (s) */
  from: number;
  to: number;
  /** the axis in the ninja's frame, where the model doesn't bring one */
  axis?: readonly [number, number, number];
}

/** its two legs swing about the hip, its feet stay flat, and its trunk rises */
export const LEG = { r: -44 * DEG, l: 25 * DEG };
export const BOW = 62 * DEG;
export const STEP = { from: 0.05, to: 1.1 };
export const RISE = { from: 0.18, to: 1.2 };
/** the trousers: how far shut their pleats are, and when they open */
export const SHUT = 0.5;
export const OPEN = { from: 0.3, to: 1.3 };

export const FOLDS: Fold[] = [
  // one side of the jacket goes over the other
  { piece: 'under', by: 72 * DEG, from: 0.34, to: 0.9 },
  { piece: 'over', by: -84 * DEG, from: 0.52, to: 1.14 },
  // the shoulders were lying against the arms, the arms along the trunk
  { piece: 'wing_r', by: 42 * DEG, from: 0.6, to: 1.16 },
  { piece: 'wing_l', by: -42 * DEG, from: 0.68, to: 1.24 },
  { piece: 'sleeve_r', by: 58 * DEG, from: 0.42, to: 1.26, axis: [-0.72, 0.25, 0.64] },
  { piece: 'sleeve_l', by: 78 * DEG, from: 0.52, to: 1.38, axis: [0.86, 0.1, -0.5] },
  // the skirts hung close to the legs, and spread
  { piece: 'skirt_front', by: 44 * DEG, from: 0.36, to: 1.2 },
  { piece: 'skirt_right', by: 34 * DEG, from: 0.44, to: 1.32 },
  { piece: 'skirt_back', by: 40 * DEG, from: 0.4, to: 1.26 },
  { piece: 'skirt_left', by: -34 * DEG, from: 0.5, to: 1.36 },
  // the head comes up last
  { piece: 'hood', by: 24 * DEG, from: 0.5, to: 1.36, axis: [0.79, 0, 0.62] },
];

/** the two ends of the headband, from the knot out: folded up like a fan, then let go */
export const TAILS = { a: 5, b: 4 } as const;
const LET = 1.02;
const EACH = 0.075;
export const DONE = 1.95;

/** 1 folded, 0 open. It arrives quickly and settles: paper has no weight to swing with */
export const shut = (t: number, from: number, to: number) => 1 - inOut(win(t, from, to)) * 0.55 - easeOut(win(t, from, to)) * 0.45;

export const angle = (f: Fold, t: number) => f.by * shut(t, f.from, f.to);

/** how far the legs are from where they will stand (1: together) */
export const stepped = (t: number) => shut(t, STEP.from, STEP.to);
export const bowed = (t: number) => BOW * shut(t, RISE.from, RISE.to);
/** how wide the pleats are open (SHUT..1); the paper gives a little beyond its place and comes back */
export const pleats = (t: number) => SHUT + (1 - SHUT) * backOut(smooth(win(t, OPEN.from, OPEN.to)), 1.3);

/** how far section `i` of a tail is folded back onto the one before it (rad) */
export function tail(i: number, t: number) {
  const from = LET + i * EACH;
  return (i % 2 ? -1 : 1) * 164 * DEG * shut(t, from, from + 0.52);
}

/** how high the hips are above where they end up, so that the lower foot is on the ground */
export function hips(ankles: readonly (readonly [number, number, number])[], legs: readonly number[]) {
  let low = Infinity;
  let rest = Infinity;
  ankles.forEach(([, y, z], i) => {
    low = Math.min(low, y * Math.cos(legs[i]) - z * Math.sin(legs[i]));
    rest = Math.min(rest, y);
  });
  return rest - low;
}

// ---------------------------------------------------------------------------
// afterwards: a breath of air, now and then
// ---------------------------------------------------------------------------
export const GUST = { lasts: 2.6, every: 8.5 };

/** 0..1: how much air there is `t` seconds after a gust began */
export const gust = (t: number) => (t <= 0 || t >= GUST.lasts ? 0 : Math.sin(Math.PI * Math.pow(t / GUST.lasts, 0.7)) ** 2);

/** the wave that runs out along a tail: sideways and up (rad), for section `i` */
export function wave(i: number, t: number, k: number, other: boolean): [number, number] {
  const w = t * 5.2 - i * 0.95 + (other ? 1.7 : 0);
  return [Math.sin(w) * (0.05 + 0.045 * i) * k, Math.sin(w * 0.83 + 0.9) * (0.035 + 0.03 * i) * k];
}
