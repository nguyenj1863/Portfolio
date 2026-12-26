/**
 * The run. It has no end: the first 48 metres of the game's level come toward
 * the runner, again and again, and the runner stays where one sees them best.
 * One lap is the whole demonstration: a crystal, another one, and the gap.
 *
 * Everything is in the game's own units; ahead is -z. What happens is told by
 * the way that has been run, never by a clock, so it always fits the ground.
 */

import { smooth, win } from './motion.ts';

/** the level begins again after this way; how fast one runs (a lap takes 9.6 s) */
export const LAP = 48;
export const SPEED = 5;
/** the way of one stride (two steps): a foot on the ground stays where it is */
export const STRIDE = 3.2;
/** where the runner is, in front of the game's camera */
export const STAND = { x: -1.15, z: -13.62 } as const;

/** the gap: where the ground ends, and where it goes on */
export const GAP = { from: -14.32, to: -15.68 } as const;
export const GROUND = 0.2;
/** the slabs of the level (levelGenerator.ts): how wide and long, how high their middle, where, and the mark on top */
export const SLABS = [
  [4.8, 4, 0.27, -18.2, 1.12, 1.36],
  [4.8, 3.8, 0.32, -21.6, 1.06, 1.29],
  [4.6, 3.6, 0.62, -25.4, 1.01, 1.22],
  [4.4, 3.6, 0.92, -29, 1.01, 1.22],
  [4.2, 3.6, 1.12, -32.6, 1.01, 1.22],
  [4.6, 4, 0.62, -36.5, 1.12, 1.36],
  [4.8, 3.8, 0.27, -40.2, 1.06, 1.29],
  [4.8, 3.8, 0.27, -43.6, 1.06, 1.29],
  [4.8, 3.8, 0.27, -48, 1.06, 1.29],
  [4.8, 3.8, 0.27, -52.4, 1.06, 1.29],
  [4.2, 3.6, 0.27, -55.6, 1.01, 1.22],
  [4, 3.6, 0.27, -60, 1.01, 1.22],
] as const;
/** from the middle of a slab up to where one treads */
const TOP = 0.15;

/** x, moved by whole laps until it is in [from, from + LAP) */
export const lapped = (x: number, from = 0) => x - LAP * Math.floor((x - from) / LAP);

/** how high the ground is at this place of the level; far down in the gap */
export function groundAt(z: number) {
  const at = lapped(z, GAP.from - LAP);
  if (at > GAP.to) return -3;
  let y = GROUND;
  for (const [, long, mid, where] of SLABS) if (Math.abs(at - where) <= long / 2) y = Math.max(y, mid + TOP);
  return y;
}
/** what carries somebody who runs: the cracks between two slabs are narrower than a step */
const tread = (z: number) => Math.max(groundAt(z - 0.42), groundAt(z + 0.42));

/** how much of a lap is left until the edge of the gap */
export const toGap = (way: number) => lapped(STAND.z - GAP.from - way);

/** one takes off when a knee is in front: at this place, and then every step */
const TAKES = 0.931 * STRIDE;
const STEP = STRIDE / 2;
/** a leap takes a stride; one step more, if that would end in the gap */
const LEAP = STRIDE;
const FAR = LEAP + STEP;
/** and it goes this high over the straight line from where it begins to where it ends */
const HIGH = 1.075;
const WIDE = GAP.from - GAP.to;
/** the last place before the gap from which one can take off */
const LAST = (() => {
  let left = toGap(TAKES);
  while (left >= STEP) left -= STEP;
  return left;
})();

/** whoever plays jumps this much earlier than the one in the game (s): the camera has to see it first */
export const FOLLOWS = 0.13;

// ---------------------------------------------------------------------------
// the demonstration: what happens where on a lap
// ---------------------------------------------------------------------------

/** the trigger is pulled here */
export const SHOTS = [13, 35] as const;
/** whoever plays jumps here: a quarter of a second later the runner takes off over the gap */
export const JUMPS = lapped(-(LAST - toGap(0)) - SPEED * (FOLLOWS + 0.13));
/** it begins here: just over the gap, with a crystal in sight */
export const STARTS = 4.5;

/** has this place been passed on the way from `a` to `b`? */
export const passed = (mark: number, a: number, b: number) => {
  const left = lapped(mark - a);
  return left > 0 && left <= lapped(b - a);
};
/** the way that is left until the next of these places, at least this much */
export const until = (marks: readonly number[], way: number, least = 0) => Math.min(...marks.map((m) => lapped(m - way, least)));

/**
 * The game's own estimate of what somebody burns (SoloGame.tsx): a MET value
 * of 2.5 plus 5 times how fast they move (0..1), and 70 kg as long as it isn't
 * told better. A second of this run is a little more than a tenth of a kcal.
 */
export const burns = (seconds: number, pace = 0.8, kg = 70) => (((2.5 + 5 * pace) * 3.5 * kg) / 200 / 60) * seconds;
/** what the readout says when one comes, and when it begins again (after ten minutes) */
export const BURNED = { from: 12.4, to: 99.9 } as const;

export type RunState = 'run' | 'crouch' | 'leap';

export class Runner {
  state: RunState = 'run';
  /** since the state began (s) */
  t = 0;
  /** the way run on this lap, 0..LAP */
  way: number = STARTS;
  y = 0;
  /** how far the game's camera has gone up with them */
  rise = 0;
  speed: number = SPEED;
  /** the leap: how long it is (way), where it began, and from which height to which */
  private long = LEAP;
  private gone = 0;
  private from = 0;
  private to = 0;
  private first = true;
  /** the way that is left until they take off */
  private takes = 0;

  constructor() {
    this.ready();
  }

  /** in the middle of a run, at this place */
  ready(way: number = STARTS) {
    this.state = 'run';
    this.t = 0;
    this.speed = SPEED;
    this.way = way;
    this.y = tread(this.z);
    this.rise = this.climb;
  }

  /** where they are in the level */
  private get z() {
    return STAND.z - this.way;
  }

  private get climb() {
    return 0.8 * (Math.max(GROUND, tread(this.z)) - GROUND);
  }

  /** the stride, 0..1: at 0 the foot on the side of -x comes down, at 0.5 the other one */
  get phase() {
    const p = this.way / STRIDE;
    return p - Math.floor(p);
  }

  /** how far through the leap they are, 0..1 */
  get over() {
    return this.state === 'leap' ? Math.min(1, this.gone / this.long) : 0;
  }

  /** ask for a jump: they take off with the next step; false while they are at one */
  jump() {
    if (this.state !== 'run') return false;
    this.state = 'crouch';
    this.t = 0;
    this.takes = lapped(TAKES - this.way) % STEP;
    if (this.takes < 0.2) this.takes += STEP;
    return true;
  }

  /** in the air: how much the leg on the side of -x is the one in front, 0..1. In a long leap they change over */
  get front() {
    const k = this.long > LEAP ? smooth(win(this.over, 0.3, 0.7)) : 0;
    return this.first ? 1 - k : k;
  }

  private leap() {
    const left = toGap(this.way);
    this.first = this.phase > 0.5;
    this.state = 'leap';
    this.t = this.gone = 0;
    // it must not end in the gap
    this.long = left < LEAP + 0.3 && left + WIDE > LEAP - 0.3 ? FAR : LEAP;
    this.speed = SPEED * Math.sqrt(this.long / LEAP);
    this.from = this.y;
    this.to = tread(this.z - this.long);
  }

  step(dt: number) {
    // long frames in small steps: the same way at any rate
    let left = dt;
    while (left > 1e-9) {
      const d = Math.min(left, 1 / 120);
      this.move(d);
      left -= d;
    }
  }

  private move(dt: number) {
    this.t += dt;
    const go = this.speed * dt;
    this.way = lapped(this.way + go);
    if (this.state === 'leap') {
      this.gone += go;
      const u = Math.min(1, this.gone / this.long);
      this.y = this.from + (this.to - this.from) * u + 4 * HIGH * u * (1 - u);
      if (u >= 1) {
        this.state = 'run';
        this.t = 0;
        this.speed = SPEED;
      }
    } else {
      this.y += (tread(this.z - 0.3) - this.y) * (1 - Math.exp(-dt * 16));
      if (this.state === 'crouch') this.takes -= go;
      // they jump when they were asked to, and by themselves where the gap leaves no other step
      if ((this.state === 'crouch' && this.takes <= 0) || toGap(this.way) <= LAST) this.leap();
    }
    this.rise += (this.climb - this.rise) * (1 - Math.exp(-dt * 2.4));
  }
}
