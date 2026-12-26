import { smooth, win } from './motion.ts';

/**
 * What happens at the University of Guelph: something that doesn't work drifts
 * from its place beside the computer into the hole in the screen, a signal runs
 * round to the back, and it comes out there put right, gets its mark and stays
 * until the next one is in. Then nothing moves for a while.
 *
 * All of it is a function of the time since the thing left its place, so any
 * moment of it can be shown directly.
 */

/** what people call about, in the order it is seen to */
export const THINGS = ['lock', 'window', 'cable', 'token', 'wifi', 'sheet'] as const;
export type Thing = (typeof THINGS)[number];

/** what is said about each of them, when a visitor asked for it */
export const SAID: Record<Thing, string> = {
  lock: 'A locked padlock goes in and comes out open.',
  window: 'An error message goes in and comes out as a green check.',
  cable: 'A knotted network cable goes in and comes out neatly wound.',
  token: 'A sign-in token without a code goes in and comes out with one.',
  wifi: 'A broken Wi-Fi symbol goes in and comes out whole.',
  sheet: 'A jumbled spreadsheet goes in and comes out in order.',
};

/** when (s) */
export const T = {
  /** it passes through the glass, and has disappeared */
  mouth: 2.5,
  gone: 3.1,
  /** the last one makes room */
  leaves: 3.2,
  left: 4.8,
  /** the signal runs once round the ring, over the screen to its edge and round to the back */
  signal: 2.95,
  ring: 3.5,
  told: 4.25,
  /** those that wait move up, and a new one is there */
  up: 3.5,
  joined: 6.9,
  /** it comes out at the back, and is where it stays */
  out: 3.95,
  there: 6.35,
  marked: 6.8,
  /** nothing moves by itself any more */
  calm: 7,
  end: 13,
} as const;

export interface Pose {
  /** waiting in line, on its way in or out, put right and resting, or not there at all */
  on: 'wait' | 'in' | 'out' | 'done' | 'away';
  /** how far along its way (0..1); waiting: which place in the line, 0 is the next one's; done: how far it has moved off */
  u: number;
  /** how much of it is there (0..1) */
  shown: number;
  /** it works again */
  good: boolean;
}

const AWAY = (good: boolean): Pose => ({ on: 'away', u: 0, shown: 0, good });
/** pulled in: slowly at first, then ever faster */
const falls = (x: number) => 0.18 * x + 0.82 * Math.pow(x, 2.3);
/** and out: it has some speed, and comes to rest */
const rests = (x: number) => 1 - Math.pow(1 - x, 2.2);

/** where a thing is; `rank` 0 is the one that is seen to now, 1 to 3 come after it, 5 is the one before it */
export function pose(rank: number, t: number): Pose {
  const step = (from: number, to: number) => smooth(win(t, from, to));
  switch (rank) {
    case 0:
      if (t < T.gone) return { on: 'in', u: falls(win(t, 0, T.gone)), shown: 1, good: false };
      if (t < T.out) return AWAY(true);
      if (t < T.there) return { on: 'out', u: rests(win(t, T.out, T.there)), shown: 1, good: true };
      return { on: 'done', u: 0, shown: 1, good: true };
    case 1:
      return { on: 'wait', u: 1 - step(T.up, T.up + 2.3), shown: 1, good: false };
    case 2:
      return { on: 'wait', u: 2 - step(T.up + 0.35, T.up + 2.65), shown: 1, good: false };
    case 3: {
      const k = step(T.joined - 1.7, T.joined);
      return k > 0 ? { on: 'wait', u: 2 + 0.3 * (1 - k), shown: k, good: false } : AWAY(false);
    }
    case THINGS.length - 1: {
      const k = step(T.leaves, T.left);
      return k < 1 ? { on: 'done', u: k, shown: 1 - k, good: true } : AWAY(true);
    }
    default:
      return AWAY(false);
  }
}

/** the mark that the thing at the back works again: how much of it is there */
export const mark = (t: number) => (t < T.left ? 1 - smooth(win(t, T.leaves, T.left)) : win(t, T.there, T.marked));

/** the signal: how far round the ring it has come (0..1), and how far along the line from there to the back; null: there is none */
export const round = (t: number) => (t > T.signal && t < T.told ? win(t, T.signal, T.ring) : null);
export const along = (t: number) => (t > T.ring && t < T.told + 0.5 ? win(t, T.ring, T.told) * 1.12 : null);

/** how strongly the hole draws in what is on the screen (0..1): most as something passes */
export const pull = (t: number) => smooth(win(t, 1.5, T.mouth)) * (1 - smooth(win(t, T.mouth + 0.15, T.signal + 0.9)));

/** the moment that is shown to whoever wants nothing to move */
export const STILL = T.calm + 1;
