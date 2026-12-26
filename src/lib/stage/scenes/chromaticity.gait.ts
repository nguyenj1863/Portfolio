/**
 * How somebody runs, as tables of one stride (two steps). 0 is the moment a
 * foot comes down; the other foot is half a stride later. A foot that is on
 * the ground stays where it is while the ground goes by.
 */

/** through the values of a cycle, smoothly, and back to the first one; `p`: 0..1 is once round */
export function around(keys: readonly number[], p: number) {
  const n = keys.length;
  const x = (p - Math.floor(p)) * n;
  const i = Math.floor(x);
  const u = x - i;
  const a = keys[(i + n - 1) % n];
  const b = keys[i % n];
  const c = keys[(i + 1) % n];
  const d = keys[(i + 2) % n];
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

// ---------------------------------------------------------------------------
// the runner in the game: over the ground (in the game's units)
// ---------------------------------------------------------------------------

/** hip to knee, knee to ankle; how high the ankle is when the foot is flat; how high the hips are when it stands */
export const LEG = { thigh: 0.38, shin: 0.36, ankle: 0.12, hip: 0.86 } as const;

/** every tenth of a stride: the ankle in front of the hips, over the ground, and how far the toes point down (rad) */
const AHEAD = [0.31, 0, -0.32, -0.53, -0.62, -0.52, -0.2, 0.12, 0.34, 0.41];
const ABOVE = [0.12, 0.12, 0.13, 0.27, 0.42, 0.52, 0.5, 0.4, 0.28, 0.18];
const TOES = [-0.12, 0, 0.1, 0.78, 1.2, 1.3, 1.02, 0.55, 0.12, -0.16];
/** every tenth of a step: how high the hips are. Lowest when a leg carries them, highest when neither does */
const HIPS = [0.785, 0.757, 0.764, 0.806, 0.826];

export interface LegPose {
  /** the thigh forward, the knee bent, the foot against the shin, the toes down (rad) */
  thigh: number;
  knee: number;
  toes: number;
}

export const hipsAt = (p: number) => around(HIPS, p * 2);
export const ankleAt = (p: number) => ({ ahead: around(AHEAD, p), above: Math.max(LEG.ankle, around(ABOVE, p)) });

/** a leg whose ankle is this far in front of its hip and below it */
export function legTo(ahead: number, below: number, toes: number): LegPose {
  const { thigh, shin } = LEG;
  const far = Math.min(Math.hypot(ahead, below), (thigh + shin) * 0.995);
  const knee = Math.PI - Math.acos((thigh * thigh + shin * shin - far * far) / (2 * thigh * shin));
  const lift = Math.acos((thigh * thigh + far * far - shin * shin) / (2 * thigh * far));
  return { thigh: Math.atan2(ahead, below) + lift, knee, toes };
}

/** a leg at this place of its stride */
export function runs(p: number): LegPose {
  const a = ankleAt(p);
  return legTo(a.ahead, hipsAt(p) - a.above, around(TOES, p));
}

/** in the air: the leg in front, and the one behind; `u`: how far through the leap */
export const leaps = (front: boolean, u: number): LegPose =>
  front ? { thigh: 1.12 - 0.5 * u * u, knee: 1.15 - 0.72 * u, toes: 0.5 - 0.45 * u } : { thigh: -0.62 + 0.42 * u * u, knee: 0.55 + 0.75 * u, toes: 1.1 };

export const between = (a: LegPose, b: LegPose, k: number): LegPose => ({
  thigh: a.thigh + (b.thigh - a.thigh) * k,
  knee: a.knee + (b.knee - a.knee) * k,
  toes: a.toes + (b.toes - a.toes) * k,
});

/** an arm swings against the leg on its side: 1 in front, -1 behind */
export const swing = (p: number) => Math.cos((p - 0.34) * Math.PI * 2);

// ---------------------------------------------------------------------------
// whoever plays: on the spot, with their knees up (m)
// ---------------------------------------------------------------------------

/** every tenth of a stride: the ankle in front of the hips, and over the ground */
export const SPOT = {
  ahead: [0.012, 0.007, 0, -0.006, -0.022, -0.045, -0.047, -0.02, 0.013, 0.021],
  above: [0, 0, 0, 0.004, 0.026, 0.069, 0.1, 0.1, 0.069, 0.027],
  /** every tenth of a step: the hips give when a foot comes down, and are lightest in between */
  hips: [-0.013, -0.021, -0.018, -0.008, -0.005],
} as const;
