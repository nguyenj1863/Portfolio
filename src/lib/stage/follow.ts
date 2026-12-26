import { SpringVec, clamp } from '../motion/spring.ts';

/**
 * The sculpture takes notice of the pointer: wherever that goes in the window,
 * what stands on the plate turns a few degrees towards it and leans a little
 * with it. Only the sculpture: the plate, the title and the words stay where
 * they are. When the pointer leaves the window it goes back to the middle.
 *
 * It is a layer of its own round the angle the visitor has turned the
 * sculpture to (turn.ts), and never changes that. While a hand is on anything
 * it holds still. When a hand has turned the sculpture, what was to be seen as
 * it let go is the new middle.
 *
 * Pure and framework-free (tested in tests/follow.test.mjs).
 */

/** degrees: to either side, and forward or back, at most */
export const SIDE = 6.5;
export const LEAN = 2.6;
/** this far from the middle of the window (NDC) the pointer has its full effect: about where the words begin, so that moving among them changes little */
const FULL = { x: 0.62, y: 0.75 };
/** the height in the window at which it looks straight ahead */
const LEVEL = 0.1;
/** over words, buttons and the navigation this share of it is left, and how soon (1/s) */
const READING = 0.4;
const SOON = 2.6;
/** Hz: how it follows, and how it goes back once the pointer has left */
const QUICK = 0.9;
const SLOW = 0.45;
/** after a turn by hand, how soon the middle of the window is the middle again: per half a window the pointer travels */
const FORGET = 1.1;

const DEG = Math.PI / 180;
/** steepest in the middle and flat from ±1 on */
const ease = (u: number) => Math.sin((Math.PI / 2) * clamp(u, -1, 1));

interface Point {
  /** -1..1 across the window, y up */
  readonly x: number;
  readonly y: number;
}

export class Follow {
  /** degrees, to the side and forward */
  private readonly s = new SpringVec(2, { frequency: QUICK, damping: 0.92 });
  private calm = 0;
  private readonly mid = { x: 0, y: 0 };
  private last: Point | null = null;

  /** rad about the upright axis, and about the one across the window */
  get yaw() {
    return this.s.value(0) * DEG;
  }
  get pitch() {
    return this.s.value(1) * DEG;
  }

  /** `at`: the pointer, null when it isn't there; `reading`: it is over words or controls; `held`: it has hold of something */
  update(dt: number, at: Point | null, reading: boolean, held: boolean) {
    if (dt <= 0) return;
    const { s, mid } = this;
    if (held) {
      for (const i of [0, 1]) s.snap(i, s.value(i));
      this.last = null;
      return;
    }
    this.calm += ((reading ? 1 : 0) - this.calm) * (1 - Math.exp(-dt * SOON));
    if (at) {
      if (this.last) {
        const k = Math.exp(-FORGET * Math.hypot(at.x - this.last.x, at.y - this.last.y));
        mid.x *= k;
        mid.y *= k;
      }
      this.last = { x: at.x, y: at.y };
      const k = 1 - (1 - READING) * this.calm;
      s.setTarget(0, SIDE * k * clamp(ease(at.x / FULL.x) - mid.x, -1, 1));
      s.setTarget(1, -LEAN * k * clamp(ease((at.y - LEVEL) / FULL.y) - mid.y, -1, 1));
    } else {
      this.last = null;
      mid.x = mid.y = 0;
      s.setTarget(0, 0);
      s.setTarget(1, 0);
    }
    s.config.frequency = at ? QUICK : SLOW;
    s.step(dt);
  }

  /** a hand that has turned the sculpture lets go here. Returns what belongs to the angle it has chosen from now on (rad) */
  hand(at: Point) {
    const { yaw } = this;
    this.mid.x = ease(at.x / FULL.x);
    // (the hand can't have changed how it leans: that goes on from where it is)
    this.mid.y = ease((at.y - LEVEL) / FULL.y) + this.s.value(1) / LEAN;
    this.s.snap(0, 0);
    return yaw;
  }

  reset() {
    for (const i of [0, 1]) this.s.snap(i, 0);
    this.calm = this.mid.x = this.mid.y = 0;
    this.last = null;
  }
}
