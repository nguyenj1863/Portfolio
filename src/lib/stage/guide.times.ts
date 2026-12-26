/**
 * The one demonstration of the site, on its own clock (s): a thin ring comes to
 * a letter of the name, presses it, lifts it, holds it up for a moment, puts it
 * back and is gone. No words. It shows what a visitor could do.
 *
 * Pure numbers (tested in tests/guide.test.mjs); guide.ts takes the letter.
 */
export const GUIDE = {
  /** the ring can be seen, and sets off */
  shows: 0.3,
  leaves: 0.16,
  /** it has reached the letter, and closes */
  there: 0.82,
  /** the letter is in its hand, comes up, and hangs there */
  takes: 1.0,
  up: 1.58,
  /** it goes down with it again, lets go of it and opens */
  lowers: 2.3,
  leavesIt: 2.68,
  open: 2.86,
  /** and goes */
  fades: 2.98,
  over: 3.36,
} as const;

/** the ring: from the point it takes the letter by, across and up (heights of a letter); how much of it is seen; how far it is closed */
export interface Ring {
  x: number;
  y: number;
  seen: number;
  shut: number;
}

/** where it comes from, how high it lifts, where it goes with the letter from there, and where it lets go */
const FROM = [-0.66, 0.6] as const;
const HIGH = [-0.16, 0.78] as const;
const ROUND = [0.06, 0.86] as const;
const DOWN = [0.02, 0.16] as const;

const clamp01 = (k: number) => (k < 0 ? 0 : k > 1 ? 1 : k);
const smooth = (k: number) => k * k * (3 - 2 * k);
/** how far between two times, slow at both ends */
const between = (t: number, a: number, b: number) => smooth(clamp01((t - a) / (b - a)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function ringAt(t: number, out: Ring): Ring {
  const { shows, leaves, there, takes, up, lowers, leavesIt, open, fades, over } = GUIDE;
  if (t < takes) {
    const k = between(t, leaves, there);
    // on a slight curve: from the side first, then down onto it
    out.x = mix(FROM[0], 0, k);
    out.y = mix(FROM[1], 0, k * k * 0.55 + k * 0.45);
  } else if (t < up) {
    const k = between(t, takes, up);
    out.x = mix(0, HIGH[0], k);
    out.y = mix(0, HIGH[1], k);
  } else if (t < lowers) {
    const k = between(t, up, lowers);
    out.x = mix(HIGH[0], ROUND[0], k);
    out.y = mix(HIGH[1], ROUND[1], k);
  } else {
    const k = between(t, lowers, leavesIt);
    out.x = mix(ROUND[0], DOWN[0], k);
    out.y = mix(ROUND[1], DOWN[1], k);
  }
  out.seen = between(t, 0, shows) * (1 - between(t, fades, over));
  out.shut = between(t, there, takes) * (1 - between(t, leavesIt, open));
  return out;
}

/** the letter is in its hand */
export const holds = (t: number) => t >= GUIDE.takes && t < GUIDE.leavesIt;
