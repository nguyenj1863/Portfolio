/**
 * How a letter that stands on its spot answers the pointer: it tilts on the
 * edge of its foot, the way it is pushed, and a little back and about itself,
 * depending on where it is touched. It stays like that for as long as the
 * pointer is on it, and comes upright again without swinging about.
 *
 * Pure and framework-free (tested in tests/letters.test.mjs).
 */

/** seconds a touch counts for, however quickly the pointer was gone again */
const TOUCH = 0.1;
/** px of the way the other direction until it has turned round with the pointer */
const TURN = 14;
/** rad: how far it goes back when it is touched at the top, and about itself when it is touched at the side */
const BACK = 0.085;
const ROUND = 0.05;
/** the way there and the way back: Hz, damping */
const THERE = [6, 0.82] as const;
const HOME = [2.3, 0.86] as const;
/** rad for each m/s² its platform speeds up by, and at most */
const SWAY = 0.0016;
const MOST_SWAY = 0.04;
const STEP = 1 / 240;

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Lean {
  /** to the right, back, about itself (rad), and their speeds */
  a = 0;
  v = 0;
  f = 0;
  fv = 0;
  t = 0;
  tv = 0;
  /** how far it goes for a touch at its top (rad) */
  most = 0.11;
  private dir = 0;
  private toF = 0;
  private toT = 0;
  private high = 0;
  private left = 0;

  /** the pointer is at `u` across it (-1..1) and `h` up it (0..1), and came `way` px from the left */
  touch(u: number, h: number, way: number, first: boolean) {
    u = clamp(u, -1, 1);
    h = clamp(h, 0, 1);
    // a pointer that comes from above pushes it to the side it is on, if only a little
    if (first && this.left <= 0) this.dir = Math.abs(way) > 1.5 ? Math.sign(way) : (u < 0 ? -1 : 1) * Math.max(0.5, Math.abs(u));
    else if (way) this.dir += (Math.sign(way) - this.dir) * (1 - Math.exp(-Math.abs(way) / TURN));
    this.high = 0.62 + 0.38 * h;
    this.toF = (h - 0.32) * BACK;
    this.toT = u * ROUND;
    this.left = TOUCH;
  }

  /**
   * `room`: how far it may go to the left and to the right (null: it doesn't stand on its spot);
   * `sway`: its platform speeds up to the right by this much (m/s²); `on`: the pointer is still on it.
   */
  update(dt: number, room: readonly [number, number] | null, sway: number, on: boolean) {
    this.left = on ? TOUCH : this.left - dt;
    const active = this.left > 0;
    if (!active && !sway && !this.a && !this.v && !this.f && !this.fv && !this.t && !this.tv) return;
    let to = active && room ? this.dir * this.high * this.most : 0;
    to -= clamp(sway * SWAY, -MOST_SWAY, MOST_SWAY);
    if (room) to = clamp(to, -room[0], room[1]);
    const toF = active ? this.toF : 0;
    const toT = active ? this.toT : 0;
    const [hz, z] = active ? THERE : HOME;
    const w = 2 * Math.PI * hz;
    for (let left = dt; left > 0; left -= STEP) {
      const h = Math.min(left, STEP);
      this.v += (w * w * (to - this.a) - 2 * z * w * this.v) * h;
      this.fv += (w * w * (toF - this.f) - 2 * z * w * this.fv) * h;
      this.tv += (w * w * (toT - this.t) - 2 * z * w * this.tv) * h;
      this.a += this.v * h;
      this.f += this.fv * h;
      this.t += this.tv * h;
    }
    // it never leans into its neighbour, not even for a moment
    if (room && (this.a < -room[0] || this.a > room[1])) {
      this.a = clamp(this.a, -room[0], room[1]);
      this.v = 0;
    }
    const slow = Math.abs(this.v) + Math.abs(this.fv) + Math.abs(this.tv) < 4e-3;
    if (!active && !sway && slow && Math.abs(this.a) + Math.abs(this.f) + Math.abs(this.t) < 6e-4) this.still();
  }

  still() {
    this.a = this.v = this.f = this.fv = this.t = this.tv = this.left = 0;
  }
}
