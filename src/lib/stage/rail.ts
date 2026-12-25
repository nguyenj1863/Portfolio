/**
 * The line the letters stand on, seen from above: an arc along the front of
 * the platform that is flatter than its rim, so the last letters still face
 * the viewer. Past the title it straightens and runs on to either side, for
 * letters that somebody has taken away. Everything on it is found by its
 * distance along the line from the middle, which is what the sheet the loose
 * letters move in (sheet.ts) is measured in.
 *
 * Pure and framework-free (tested in tests/letters.test.mjs).
 */
export interface RailSize {
  /** how far in front of the platform's middle it passes, and the radius of the arc */
  front: number;
  bend: number;
  /** the title's share of it (m) */
  width: number;
}

/** how far it goes to each side (m), and the table's step */
const REACH = 5;
const FINE = 0.02;
/** past the title the line turns back until it faces the viewer this nearly (rad), over this length (m) */
const FAR_YAW = 0.16;
const EASE = 1.1;

export interface Spot {
  x: number;
  z: number;
  /** which way a letter faces there (rad, 0: the viewer) */
  yaw: number;
}

export class Rail {
  private readonly xs: number[] = [0];
  private readonly zs: number[] = [0];
  private readonly yaws: number[] = [0];
  /** where it leaves a platform of this radius (m along the line) */
  readonly rim: number;
  readonly size: RailSize;

  constructor(size: RailSize, radius: number) {
    this.size = size;
    const end = size.width / 2 + 0.04;
    const most = end / size.bend;
    const n = Math.round(REACH / FINE);
    let x = 0;
    let z = size.front;
    let rim = REACH;
    this.zs[0] = z;
    for (let i = 1; i <= n; i++) {
      const s = i * FINE;
      const turn = (u: number) => {
        if (u <= end) return u / size.bend;
        const k = Math.min(1, (u - end) / EASE);
        return most + (Math.min(most, FAR_YAW) - most) * (k * k * (3 - 2 * k));
      };
      const mid = turn(s - FINE / 2);
      x += Math.cos(mid) * FINE;
      z -= Math.sin(mid) * FINE;
      this.xs.push(x);
      this.zs.push(z);
      this.yaws.push(turn(s));
      if (rim === REACH && Math.hypot(x, z) > radius) rim = s;
    }
    this.rim = rim;
  }

  at(s: number, out: Spot = { x: 0, z: 0, yaw: 0 }): Spot {
    const u = Math.min(this.xs.length - 1.001, Math.abs(s) / FINE);
    const i = Math.floor(u);
    const k = u - i;
    const side = s < 0 ? -1 : 1;
    out.x = side * (this.xs[i] + (this.xs[i + 1] - this.xs[i]) * k);
    out.z = this.zs[i] + (this.zs[i + 1] - this.zs[i]) * k;
    out.yaw = side * (this.yaws[i] + (this.yaws[i + 1] - this.yaws[i]) * k);
    return out;
  }

  /** the place on the line for which `f` is 0; f rises along the line (a bisection) */
  find(f: (s: number) => number, lo = -REACH, hi = REACH) {
    if (f(lo) > 0) return lo;
    if (f(hi) < 0) return hi;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
}
