import { clamp01 } from './motion.ts';

/**
 * What the windmill does to its island.
 *
 * A push sets the blades going. They are heavy: they need a moment to get up
 * to speed and a long one to slow down. The air they throw forward lifts the
 * island a little and tips it back; the anchor hangs on its line like
 * anything that hangs on a line; and the player stands right in the way.
 *
 * Pure and framework-free (tested in tests/wind.test.mjs). Lengths in metres,
 * angles in radians; `s` runs along the narrow end of the island, away from
 * the mill.
 */

/** the blades: turning by themselves, and at their fastest (rad/s) */
export const SPIN = { calm: 0.32, full: 12.5, up: 0.7, down: 1.45 };
/** how long one push lasts (s) */
export const PUSH = 1.7;
/** how high the island goes, and how far it tips */
export const RISE = 0.075;
export const TIP = 0.06;
/** the anchor: how long its line is, how soon it comes to rest, and where the line is tied to (from the point the island tips about) */
export const LINE = { l: 0.36, rubs: 0.9, s: -0.42, y: 0.1 };
/** how far the player can be blown before the island ends */
export const SLIDE = 0.4;

const STEP = 1 / 240;
const G = 9.81;

export type Mood = 'stands' | 'braces' | 'teeters' | 'falls' | 'lies' | 'rises' | 'walks';

/** the player, who only wanted to look at the view */
export class Hero {
  mood: Mood = 'stands';
  /** how far from where they like to stand (m, 0..SLIDE) */
  at = 0;
  /** seconds in this mood */
  t = 0;
  /** how far they lean into the wind (negative: they are about to go over), and how flat they lie (0..1) */
  lean = 0;
  flat = 0;
  /** their legs: how far through a step, and how much they run (0..1); their arms: up against the wind, or whirling */
  stride = 0;
  run = 0;
  guard = 0;
  whirl = 0;
  private v = 0;

  private go(mood: Mood) {
    this.mood = mood;
    this.t = 0;
  }

  step(dt: number, wind: number) {
    this.t += dt;
    const ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
    let [lean, flat, run, guard, whirl] = [0, 0, 0, 0, 0];
    switch (this.mood) {
      case 'stands':
      case 'walks': {
        // (on the way back a breeze doesn't stop them any more)
        if (wind > (this.mood === 'stands' ? 0.07 : 0.34)) {
          this.go('braces');
          break;
        }
        if (this.mood === 'stands') break;
        // back to where the view was good
        this.at = Math.max(0, this.at - 0.24 * dt);
        run = 0.55;
        lean = 0.08 + 0.9 * wind;
        if (this.at === 0) this.go('stands');
        break;
      }
      case 'braces': {
        lean = 0.2 + 0.62 * wind;
        guard = 1;
        run = clamp01((wind - 0.25) * 2.4);
        // running as fast as they can, and going the other way
        const slips = Math.max(0, wind - 0.4) * 1.75;
        this.v = ease(this.v, slips, 6);
        this.at = Math.min(SLIDE, this.at + this.v * dt);
        if (this.at >= SLIDE) this.go('teeters');
        else if (wind < 0.3 && this.t > 0.4) this.go(this.at > 0.02 ? 'falls' : 'stands');
        break;
      }
      case 'teeters':
        lean = -0.34 + 0.2 * Math.sin(this.t * 13);
        whirl = 1;
        this.v = 0;
        // nothing to lean against any more
        if (wind < 0.42 || this.t > 1.5) this.go('falls');
        break;
      case 'falls':
        flat = 1;
        this.v = 0;
        if (this.t > 0.24) this.go('lies');
        break;
      case 'lies':
        flat = 1;
        if (this.t > 0.5 && wind < 0.3) this.go('rises');
        break;
      case 'rises':
        lean = 0.3 * (1 - clamp01(this.t / 0.4));
        if (this.t > 0.42) this.go('walks');
        break;
    }
    this.lean = ease(this.lean, lean, this.mood === 'teeters' ? 26 : 13);
    this.flat = this.mood === 'falls' ? clamp01(this.t / 0.22) ** 2 : ease(this.flat, flat, 11);
    this.run = ease(this.run, run, 12);
    this.guard = ease(this.guard, guard, 12);
    this.whirl = ease(this.whirl, whirl, 16);
    this.stride += dt * (this.mood === 'walks' ? 11 : 27) * (this.run > 0.02 ? 1 : 0);
  }

  rest() {
    Object.assign(this, { mood: 'stands', at: 0, t: 0, lean: 0, flat: 0, stride: 0, run: 0, guard: 0, whirl: 0, v: 0 });
  }
}

export class Wind {
  spin = SPIN.calm;
  angle = 0;
  /** seconds of the push that are left */
  push = 0;
  /** the island: up, and tipped (positive: the narrow end goes up) */
  lift = 0;
  tip = 0;
  /** the anchor's line: how far it is out of plumb, along the island and across it; the anchor against its line */
  line = { s: 0, t: 0 };
  hang = 0;
  readonly hero = new Hero();
  private v = { lift: 0, tip: 0, s: 0, t: 0, hang: 0 };
  private left = 0;
  private gust = 0;
  /** how fast the blades turn by themselves (rad/s) */
  private idle = SPIN.calm;

  /** by themselves the blades don't turn for a visitor who wants less motion; a push still sets them going */
  hush(on: boolean) {
    const idle = on ? 0 : SPIN.calm;
    if (this.spin === this.idle) this.spin = idle;
    this.idle = idle;
  }

  /** how hard it blows, 0..1 */
  get wind() {
    return clamp01((this.spin - SPIN.calm * 1.6) / (SPIN.full - SPIN.calm * 1.6)) ** 1.35;
  }

  /** everything is where it was before anybody touched it */
  get still() {
    const { v } = this;
    return this.push <= 0 && this.wind < 0.001 && this.hero.mood === 'stands' && Math.abs(v.lift) + Math.abs(v.tip) + Math.abs(v.s) + Math.abs(v.t) + Math.abs(v.hang) < 0.03 && Math.abs(this.line.s) + Math.abs(this.line.t) + Math.abs(this.hang) < 0.006;
  }

  blow() {
    if (this.wind < 0.05) this.gust = 0;
    this.push = PUSH;
  }

  rest() {
    Object.assign(this, { spin: this.idle, push: 0, lift: 0, tip: 0, hang: 0, left: 0, gust: 0 });
    this.line = { s: 0, t: 0 };
    this.v = { lift: 0, tip: 0, s: 0, t: 0, hang: 0 };
    this.hero.rest();
  }

  /** `as`, `at`: what the turning of the whole thing does to what hangs from it (m/s², along the island and across it) */
  step(dt: number, as = 0, at = 0) {
    this.left = Math.min(0.1, this.left + dt);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.tick(STEP, as, at);
    }
  }

  private tick(h: number, as: number, at: number) {
    const { v, line } = this;
    this.push = Math.max(0, this.push - h);
    this.spin += this.push > 0 ? ((SPIN.full - this.spin) / SPIN.up) * h : ((this.idle - this.spin) / SPIN.down) * h;
    this.angle += this.spin * h;
    const w = this.wind;

    // it floats: soft, and slow to come to rest
    const f1 = 2 * Math.PI * 0.85;
    const aLift = (RISE * w - this.lift) * f1 * f1 - 2 * 0.42 * f1 * v.lift;
    const f2 = 2 * Math.PI * 0.72;
    const aTip = (TIP * w - this.tip) * f2 * f2 - 2 * 0.3 * f2 * v.tip;
    v.lift += aLift * h;
    this.lift += v.lift * h;
    v.tip += aTip * h;
    this.tip += v.tip * h;

    // where the line is tied to moves with the island; what hangs on it stays behind
    const up = aLift + LINE.s * aTip;
    const along = -LINE.y * aTip + as;
    const g = Math.max(2, G + up);
    // the mill draws air from behind, in gusts
    this.gust += h * 4.9;
    const blows = 1.8 * w * (1 + 0.8 * Math.sin(this.gust));
    const aS = -(g / LINE.l) * Math.sin(line.s) - ((along - blows) / LINE.l) * Math.cos(line.s) - LINE.rubs * v.s;
    const aT = -(g / LINE.l) * Math.sin(line.t) - (at / LINE.l) * Math.cos(line.t) - LINE.rubs * v.t + 0.25 * w * Math.sin(this.angle * 0.5);
    v.s += aS * h;
    line.s += v.s * h;
    v.t += aT * h;
    line.t += v.t * h;
    const f3 = 10.5;
    v.hang += (-f3 * f3 * this.hang - 1.5 * v.hang - 0.75 * aS) * h;
    this.hang += v.hang * h;

    this.hero.step(h, w);
  }
}
