import { clamp01, smooth, win } from './motion.ts';

/**
 * Off the Clock: where the three things stand, and how two of them change
 * places. One is in the middle, as large as it gets; the other two wait on a
 * small stand at either side. Whichever is asked for comes round the front and
 * grows on its way; the one that was there goes round the back to the stand
 * that has become free, and is small before it gets there.
 *
 * Only numbers (m, s), so that a test can walk along and see that nothing
 * touches anything. The stands themselves: build_shelf.py.
 */

export const KINDS = ['music', 'food', 'making'] as const;
export type Kind = (typeof KINDS)[number];

/** the stands at the sides: their middle (x to either side), how high, and how wide on top */
export const SIDE = { x: 1.2, z: -0.5, top: 0.52, r: 0.17, turn: 0.2 };

interface Size {
  /** how large it stands in the middle, and at a side, against its own frame */
  big: number;
  small: number;
  /** what stands over the middle of the place (its own x, z), in the middle and at a side */
  mid: [x: number, z: number];
  aside: [x: number, z: number];
  /** how far it reaches in its own frame, in the middle and at a side: left, right, up, back, front */
  room: [number, number, number, number, number];
  tucked: [number, number, number, number, number];
}

export const SIZES: Record<Kind, Size> = {
  // (at a side its rack stands behind the record that is out: music.flight.ts)
  music: { big: 0.9, small: 0.285, mid: [-0.016, 0], aside: [0.32, 0.24], room: [-1.01, 0.98, 1.5, -0.6, 0.6], tucked: [-0.34, 0.98, 1.5, -0.6, 0.6] },
  food: { big: 0.95, small: 0.215, mid: [0.17, 0], aside: [0.17, 0], room: [-0.68, 1.01, 1.2, -0.62, 0.62], tucked: [-0.68, 1.01, 1.2, -0.62, 0.62] },
  making: { big: 0.88, small: 0.235, mid: [-0.03, 0.02], aside: [-0.03, 0.02], room: [-0.78, 0.72, 1.78, -0.55, 0.6], tucked: [-0.78, 0.72, 1.78, -0.55, 0.6] },
};

/** one goes and the other comes (s), and how much quicker when the visitor is already asking for the next */
export const SWAP = { goes: [0, 0.76], comes: [0.2, 1.06], end: 1.06, hurry: 1.7 } as const;

export interface Spot {
  x: number;
  y: number;
  z: number;
  turn: number;
  size: number;
  /** 0 at the side .. 1 in the middle, for what unfolds on its way */
  open: number;
}

/** between a side (u = 0; -1 left, 1 right) and the middle (1), round the front (way 1) or the back (-1) */
export function spot(kind: Kind, u: number, side: -1 | 1, way: -1 | 1, out: Spot = { x: 0, y: 0, z: 0, turn: 0, size: 1, open: 0 }): Spot {
  const s = SIZES[kind];
  const e = smooth(clamp01(u));
  const k = smooth(win(u, 0.3, 1));
  const over = e > 0 && e < 1 ? Math.sin(Math.PI * e) : 0;
  out.size = s.small * (1 - k) + s.big * k;
  out.turn = -side * SIDE.turn * (1 - e);
  out.open = k;
  const c = Math.cos(out.turn);
  const n = Math.sin(out.turn);
  const mx = (s.aside[0] + (s.mid[0] - s.aside[0]) * k) * out.size;
  const mz = (s.aside[1] + (s.mid[1] - s.aside[1]) * k) * out.size;
  out.x = side * SIDE.x * (1 - e) - (mx * c + mz * n);
  out.z = SIDE.z * (1 - e) + way * 0.56 * over - (mz * c - mx * n);
  out.y = SIDE.top * (1 - e) + 0.24 * over;
  return out;
}

/** which one is where, and the changing of places */
export class Display {
  front: Kind;
  /** who waits at the left and at the right */
  readonly sides: [Kind, Kind];
  /** who is on the way to the middle, since when (s), and from which side */
  private going: { who: Kind; t: number; from: 0 | 1 } | null = null;
  private want: Kind;

  constructor(front: Kind = 'music') {
    this.front = this.want = front;
    this.sides = KINDS.filter((k) => k !== front) as [Kind, Kind];
  }

  /** nobody is on the way */
  get still() {
    return !this.going;
  }

  /** bring this one to the middle; while two are changing places, it comes next */
  show(kind: Kind) {
    this.want = kind;
    if (!this.going) this.next();
  }

  /** the same, at once */
  set(kind: Kind) {
    this.finish();
    this.want = kind;
    if (kind === this.front) return;
    this.sides[this.sides.indexOf(kind) as 0 | 1] = this.front;
    this.front = kind;
  }

  private next() {
    if (this.want === this.front) return;
    this.going = { who: this.want, t: 0, from: this.sides.indexOf(this.want) as 0 | 1 };
  }

  private finish() {
    if (!this.going) return;
    const { who, from } = this.going;
    this.sides[from] = this.front;
    this.front = who;
    this.going = null;
  }

  /** true when somebody has just arrived in the middle */
  step(dt: number) {
    const { going } = this;
    if (!going) return false;
    going.t += dt * (this.want === going.who ? 1 : SWAP.hurry);
    if (going.t < SWAP.end) return false;
    this.finish();
    this.next();
    return true;
  }

  /** where this one is now */
  at(kind: Kind, out?: Spot): Spot {
    const { going } = this;
    if (going?.who === kind) return spot(kind, win(going.t, ...SWAP.comes), going.from ? 1 : -1, 1, out);
    if (kind === this.front) return spot(kind, going ? 1 - win(going.t, ...SWAP.goes) : 1, going?.from ? 1 : -1, -1, out);
    return spot(kind, 0, this.sides.indexOf(kind) ? 1 : -1, 1, out);
  }
}
