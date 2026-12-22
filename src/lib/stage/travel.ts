/**
 * Where the visitor is along the row of stops.
 *
 * Everything on the stage is a function of one number, `x`: 0 is the first
 * stop, 1 the second, and 1.5 is half way between the second and the third.
 * Three things move it:
 *
 * - a journey: a path from wherever x is now, at whatever speed it has now, to
 *   a stop. It is a quintic, so position, speed and acceleration all carry
 *   over when a new journey replaces one that is under way: a visitor can
 *   turn round or go further at any moment without a jolt;
 * - a pull: the visitor's hand on the wheel or the screen. The row gives a
 *   little and resists. Let go early and it springs back;
 * - nothing: x rests exactly on a stop.
 *
 * Pure and framework-free (tested in tests/travel.test.mjs).
 */

/** seconds a journey over `d` stops takes: one stop is brisk, the length of the site is still a glimpse of each */
export function journeyTime(d: number) {
  const a = Math.abs(d);
  if (a <= 1) return 0.6 + 0.18 * a;
  return 0.78 + 0.62 * (1 - Math.exp(-(a - 1) / 2.4));
}

/** how hard a journey pushes off from rest (stops/s²): it answers in the first frame rather than easing in */
const PUSH = 9;
/** the most a pull can move the row, in stops, and at its two ends, where there is nowhere to go */
const GIVE = 0.17;
const GIVE_END = 0.05;
/** pull springs: following the hand, and going back (Hz, damping ratio) */
const FOLLOW: [number, number] = [5.2, 1];
const RETURN: [number, number] = [1.55, 0.74];

interface Path {
  t: number;
  T: number;
  c: [number, number, number, number, number, number];
}

export class Travel {
  /** position, in stops */
  x: number;
  /** speed (stops/s) and acceleration (stops/s²) */
  v = 0;
  a = 0;
  /** the stop it rests on or is heading for */
  at: number;
  /** where the journey under way began (equal to `at` when there is none) */
  from: number;
  private path: Path | null = null;
  private base: number;
  private pull = 0;
  private pullV = 0;
  private want = 0;
  /** the last stop there is */
  readonly last: number;

  constructor(last: number, at = 0) {
    this.last = last;
    this.at = this.from = this.base = this.x = at;
  }

  /** go to a stop, from here, at the speed it has */
  to(i: number) {
    const to = Math.max(0, Math.min(this.last, Math.round(i)));
    if (to === this.at && !this.pull) return;
    const h = to - this.x;
    this.from = this.x;
    this.at = to;
    const T = journeyTime(h);
    const v0 = this.v;
    // from rest it pushes off; while it is moving it keeps the acceleration it has, within reason
    const push = Math.sign(h) * Math.min(PUSH, Math.abs(h) * PUSH * 1.4);
    const a0 = Math.abs(v0) < 0.3 ? push : Math.max(-40, Math.min(40, this.a));
    const T2 = T * T;
    this.path = {
      t: 0,
      T,
      c: [
        this.x,
        v0,
        a0 / 2,
        (20 * h - 12 * v0 * T - 3 * a0 * T2) / (2 * T2 * T),
        (-30 * h + 16 * v0 * T + 3 * a0 * T2) / (2 * T2 * T2),
        (12 * h - 6 * v0 * T - a0 * T2) / (2 * T2 * T2 * T),
      ],
    };
    this.base = this.x;
    this.pull = this.pullV = this.want = 0;
  }

  /** be at a stop now, without travelling (the first view, reduced motion) */
  jump(i: number) {
    this.at = this.from = this.base = this.x = Math.max(0, Math.min(this.last, i));
    this.v = this.a = this.pull = this.pullV = this.want = 0;
    this.path = null;
  }

  /**
   * The visitor's hand: how far it has pulled toward the next stop (positive)
   * or the previous one, where 1 is as far as a step takes. 0 lets go.
   */
  lean(k: number) {
    const end = (k > 0 && this.at >= this.last) || (k < 0 && this.at <= 0);
    const give = end ? GIVE_END : GIVE;
    this.want = k ? Math.sign(k) * give * (1 - Math.exp((-1.9 * Math.abs(k) * GIVE) / give)) : 0;
  }

  /** a finger moves the row directly: `d` stops from where it rests, with some resistance */
  drag(d: number) {
    const end = (d > 0 && this.at >= this.last) || (d < 0 && this.at <= 0);
    this.want = end ? Math.sign(d) * GIVE_END * 1.6 * (1 - Math.exp(-Math.abs(d) * 5)) : d / (1 + Math.abs(d) * 0.35);
  }

  /** a journey is under way */
  get travelling() {
    return this.path !== null;
  }

  get still() {
    return !this.path && !this.want && Math.abs(this.pull) < 1e-4 && Math.abs(this.pullV) < 1e-3;
  }

  /** 0 at the start of the journey under way, 1 when it has arrived */
  get progress() {
    return this.path ? this.path.t / this.path.T : 1;
  }

  update(dt: number) {
    if (dt <= 0) return;
    let v = 0;
    let a = 0;
    if (this.path) {
      const p = this.path;
      p.t = Math.min(p.T, p.t + dt);
      const t = p.t;
      const [c0, c1, c2, c3, c4, c5] = p.c;
      this.base = c0 + t * (c1 + t * (c2 + t * (c3 + t * (c4 + t * c5))));
      v = c1 + t * (2 * c2 + t * (3 * c3 + t * (4 * c4 + t * 5 * c5)));
      a = 2 * c2 + t * (6 * c3 + t * (12 * c4 + t * 20 * c5));
      if (p.t >= p.T) {
        this.base = this.at;
        this.from = this.at;
        this.path = null;
        v = a = 0;
      }
    }
    // the pull: an exact damped spring, so it feels the same at any frame rate
    if (this.pull || this.pullV || this.want) {
      const [f, z] = this.want ? FOLLOW : RETURN;
      const before = this.pullV;
      const w = 2 * Math.PI * f;
      const y = this.pull - this.want;
      let y1: number;
      let v1: number;
      if (z >= 1) {
        const e = Math.exp(-w * dt);
        const c = this.pullV + w * y;
        y1 = (y + c * dt) * e;
        v1 = (this.pullV - w * c * dt) * e;
      } else {
        const wd = w * Math.sqrt(1 - z * z);
        const e = Math.exp(-z * w * dt);
        const c = Math.cos(wd * dt);
        const s = Math.sin(wd * dt);
        const b = (this.pullV + z * w * y) / wd;
        y1 = e * (y * c + b * s);
        v1 = e * (-z * w * (y * c + b * s) - y * wd * s + b * wd * c);
      }
      this.pull = this.want + y1;
      this.pullV = v1;
      if (!this.want && Math.abs(this.pull) < 1e-4 && Math.abs(this.pullV) < 1e-3) this.pull = this.pullV = 0;
      a += (this.pullV - before) / dt;
    }
    this.x = this.base + this.pull;
    this.v = v + this.pullV;
    this.a = a;
  }
}
