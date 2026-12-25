/**
 * The railway round the city.
 *
 * One closed line on level ground, measured out in equal steps along its own
 * length. A distance is all a carriage has: each of its two bogies stands on
 * the line at its own distance, the carriage sits between them and points the
 * way they do. So it can't slide sideways in a curve, gain or lose speed
 * there, drift away from its neighbour, or jump where the line closes.
 *
 * Nothing here knows about the city, its categories or the screen. The rails
 * are drawn from the same line (greenshift.ts), and all of it turns with the
 * sculpture.
 *
 * Pure and framework-free (tested in tests/track.test.mjs).
 */

/** a rectangle with round corners: half its width and depth, how square it is, its middle (m; build_greenshift.py) */
export const LOOP = { a: 0.97, b: 0.49, n: 3, x: 0, z: -0.295 } as const;

export interface Spot {
  x: number;
  z: number;
}

export interface Pose extends Spot {
  /** turned about the vertical: 0 points toward the viewer (rad) */
  yaw: number;
}

/** how finely the line is measured out */
const STEPS = 2048;

export class Track {
  /** once round (m) */
  readonly length: number;
  private readonly xs = new Float64Array(STEPS);
  private readonly zs = new Float64Array(STEPS);

  constructor({ a, b, n, x, z }: { a: number; b: number; n: number; x: number; z: number } = LOOP) {
    // the line, finely, by angle: anticlockwise seen from above, so the train passes in front from left to right
    const fine = STEPS * 8;
    const point = (i: number): Spot => {
      const t = Math.PI - (i / fine) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const r = (Math.abs(c / a) ** n + Math.abs(s / b) ** n) ** (-1 / n);
      return { x: x + r * c, z: z + r * s };
    };
    const sums = new Float64Array(fine + 1);
    let p = point(0);
    for (let i = 1; i <= fine; i++) {
      const q = point(i);
      sums[i] = sums[i - 1] + Math.hypot(q.x - p.x, q.z - p.z);
      p = q;
    }
    this.length = sums[fine];
    // and then by its length
    for (let i = 0, j = 0; i < STEPS; i++) {
      const at = (this.length * i) / STEPS;
      while (sums[j + 1] <= at) j++;
      const f = (at - sums[j]) / (sums[j + 1] - sums[j]);
      const u = point(j);
      const v = point(j + 1);
      this.xs[i] = u.x + (v.x - u.x) * f;
      this.zs[i] = u.z + (v.z - u.z) * f;
    }
  }

  /** the place `s` metres along; any distance will do, also a negative one */
  at(s: number, out: Spot = { x: 0, z: 0 }): Spot {
    const round = s / this.length;
    const k = (round - Math.floor(round)) * STEPS;
    const i = Math.floor(k) % STEPS;
    const j = (i + 1) % STEPS;
    const f = k - Math.floor(k);
    out.x = this.xs[i] + (this.xs[j] - this.xs[i]) * f;
    out.z = this.zs[i] + (this.zs[j] - this.zs[i]) * f;
    return out;
  }

  /** a carriage whose middle is `s` along, with its bogies `half` before and behind that */
  carriage(s: number, half: number, out: Pose = { x: 0, z: 0, yaw: 0 }): Pose {
    const front = this.at(s + half, A);
    const rear = this.at(s - half, B);
    out.x = (front.x + rear.x) / 2;
    out.z = (front.z + rear.z) / 2;
    out.yaw = Math.atan2(front.x - rear.x, front.z - rear.z);
    return out;
  }
}

const A: Spot = { x: 0, z: 0 };
const B: Spot = { x: 0, z: 0 };

/** the engine and its coaches: how long each is, and where its bogies are from its middle (m; build_greenshift.py) */
export const ENGINE = { length: 0.19, bogie: 0.058 } as const;
export const COACH = { length: 0.186, bogie: 0.0625 } as const;
export const COACHES = 3;
/** between two of them */
export const GAP = 0.016;
/** how fast it goes, always (m/s) */
export const SPEED = 0.26;

/** how far each coach's middle is behind the engine's */
export const behind = (i: number) => ENGINE.length / 2 + GAP + COACH.length / 2 + i * (COACH.length + GAP);

/** the train: how far the engine has come, and where everything is then */
export class Train {
  /** the engine's middle (m along the line, kept within one round) */
  s = 0;
  readonly poses: Pose[] = Array.from({ length: COACHES + 1 }, () => ({ x: 0, z: 0, yaw: 0 }));
  readonly track: Track;

  constructor(track: Track) {
    this.track = track;
    this.place();
  }

  /** time passes, however much of it at once */
  step(dt: number) {
    const far = this.s + SPEED * dt;
    this.s = far - Math.floor(far / this.track.length) * this.track.length;
    this.place();
  }

  place() {
    this.track.carriage(this.s, ENGINE.bogie, this.poses[0]);
    for (let i = 0; i < COACHES; i++) this.track.carriage(this.s - behind(i), COACH.bogie, this.poses[i + 1]);
  }
}
