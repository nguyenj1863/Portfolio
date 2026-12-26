import { clamp01, inOut, lerp } from './motion.ts';

/**
 * How the homepage's sculpture came to be, in four stages, and the frame that
 * carries one into the next. Only numbers; website.ts draws it.
 *
 * The frame stands across the sculpture. What is to the left of it is seen in
 * one stage and what is to the right in another, so it is a comparison as long
 * as it stands in between, and a whole picture when it has reached an end.
 */

export const STAGES = ['drawing', 'wireframe', 'shading', 'finished'] as const;
export type Stage = (typeof STAGES)[number];

/** the one after it; after the last it begins again */
export const after = (s: Stage): Stage => STAGES[(STAGES.indexOf(s) + 1) % STAGES.length];

/** how long the frame takes from one end to the other (s): while it shows them all, and when somebody has asked for one */
export const PASS = 1;
export const ASKED = 0.34;
/** this close to an end it is there */
const THERE = 0.985;

/** the first visit: how long each stage is looked at before the frame goes on (s) */
export const LOOKED: Record<Exclude<Stage, 'finished'>, number> = { drawing: 1.6, wireframe: 1.6, shading: 1.7 };

export class Passage {
  left: Stage;
  right: Stage;
  /** where the frame stands: 1 at the right end (all is `left`), -1 at the left one (all is `right`) */
  x: number;
  private way: { from: number; to: number; t: number; dur: number; pass: number; then?: Stage } | null = null;

  constructor(whole: Stage = 'drawing', x: 1 | -1 = -1) {
    this.left = this.right = whole;
    this.x = x;
  }

  /** the stage that most of it is seen in */
  get whole(): Stage {
    return this.x > 0 ? this.left : this.right;
  }

  /** all of it is seen in one stage */
  get done() {
    return Math.abs(this.x) >= 1;
  }

  /** the frame is on its way by itself */
  get moving() {
    return !!this.way;
  }

  /** the stage it will be in when the frame has arrived */
  get aim(): Stage {
    const w = this.way;
    return w ? (w.then ?? (w.to > 0 ? this.left : this.right)) : this.whole;
  }

  /** how fast the frame goes now, against its fastest (0..1) */
  get pace() {
    const w = this.way;
    if (!w) return 0;
    const u = clamp01(w.t / w.dur);
    return (1 - Math.abs(2 * u - 1)) * Math.min(1, Math.abs(w.to - w.from));
  }

  /** all of it in this stage, without the way there */
  set(s: Stage, x = this.x > 0 ? 1 : -1) {
    this.way = null;
    this.left = this.right = s;
    this.x = x;
  }

  /** two stages side by side, and where the frame stands between them */
  compare(left: Stage, right: Stage, x: number) {
    this.way = null;
    this.left = left;
    this.right = right;
    this.x = x;
  }

  /** the frame turns all of it into this stage; `pass`: how long all of the way takes it */
  go(to: Stage, pass = PASS) {
    if (this.done) {
      if (to === this.whole) return;
      if (this.x > 0) this.right = to;
      else this.left = to;
      this.run(this.x > 0 ? -1 : 1, pass);
    } else if (to === this.right) this.run(-1, pass);
    else if (to === this.left) this.run(1, pass);
    // it stands between two others: first to the nearer end, and from there on
    else this.run(this.x > 0 ? 1 : -1, pass, to);
  }

  private run(to: 1 | -1, pass: number, then?: Stage) {
    const long = Math.abs(to - this.x) / 2;
    this.way = { from: this.x, to, t: 0, dur: pass * Math.max(0.3, Math.pow(long, 0.6)), pass, then };
  }

  /** somebody takes the frame: from an end it brings the next stage along */
  hold() {
    this.way = null;
    if (Math.abs(this.x) < THERE) return;
    if (this.x > 0) this.right = after(this.left);
    else this.left = after(this.right);
  }

  drag(x: number) {
    this.x = Math.max(-1, Math.min(1, x));
  }

  /** and lets go of it: it stays where it is, or closes the last bit of the way */
  drop() {
    if (!this.done && Math.abs(this.x) > 0.9) this.run(this.x > 0 ? 1 : -1, ASKED);
  }

  step(dt: number) {
    const w = this.way;
    if (!w) return;
    w.t += dt;
    if (w.t < w.dur) {
      this.x = lerp(w.from, w.to, inOut(w.t / w.dur));
      return;
    }
    this.x = w.to;
    this.way = null;
    if (w.then) this.go(w.then, w.pass);
  }
}
