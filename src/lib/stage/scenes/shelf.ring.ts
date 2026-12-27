/**
 * Off the Clock: three things stand on one ring, like three small displays on
 * a carousel. The one that is chosen stands in front in full size, the other
 * two behind it on either side. Choosing another one turns the ring: it comes
 * round to the front, the one that was there goes to the other side, and the
 * third goes round behind them.
 *
 * All of it is one number, how far the ring is turned (`x`: 0 the first one is
 * in front, 1 the second, and on it goes). Where everything stands follows
 * from that number alone. So whatever is asked for, and whenever, there is no
 * arrangement that hasn't been looked at, nothing can disappear on the way,
 * and the last wish counts.
 *
 * Only numbers (m, rad, s), so that a test can walk all the way round.
 */

/** each has the next one on its right, and the last one the first */
export const KINDS = ['music', 'food', 'making'] as const;
export type Kind = (typeof KINDS)[number];

const N = KINDS.length;

/** where one stands at a side: how far out (m), how far forward, how large (a share of its size in front), and how far it is turned toward the middle (rad) */
export interface Side {
  x: number;
  z: number;
  size: number;
  yaw: number;
}

/**
 * How large each of them stands in front; where its middle is in its own frame
 * (m): that stands on the ring, and it turns about it; and where it stands at
 * either side. They are different kinds of large, and who is in front leaves
 * them different room, so each has its own two places there: clear of the one
 * in front, of the page's words in every window, and of the platform's edge.
 */
export const STANDS: Record<Kind, { size: number; x: number; z: number; left: Side; right: Side }> = {
  music: { size: 0.8, x: 0.16, z: 0, left: { x: 1.29, z: -0.1, size: 0.445, yaw: 0.5 }, right: { x: 1.28, z: -0.27, size: 0.48, yaw: 0.4 } },
  food: { size: 0.82, x: -0.06, z: 0, left: { x: 1.18, z: -0.26, size: 0.51, yaw: 0.36 }, right: { x: 1.36, z: 0.02, size: 0.49, yaw: 0.36 } },
  making: { size: 0.88, x: 0.05, z: 0, left: { x: 1.365, z: 0.04, size: 0.485, yaw: 0.3 }, right: { x: 1.2, z: -0.2, size: 0.56, yaw: 0.42 } },
};
/** a narrow screen has less room: there all of it is this much smaller */
export const NARROW = 0.82;

/**
 * The way round (m): how far forward the front is, and the farthest place
 * behind. One that leaves the front goes off to the side (`leaves`: how fast at
 * first, m for a whole place), falls back as it gets there (`falls`) and gets
 * smaller sooner than that (`shrinks`). From the side it goes round behind on an
 * ellipse, first straight back, a little outside of it (`swings`), and then
 * across. There it hurries at first (`first`): the one from the front is already
 * coming, and must find its place empty.
 */
export const WAY = { front: 0.05, back: -1.25, leaves: 0.4, falls: 0.25, first: 0.7, swings: 0.12, shrinks: 3 };

/** how long it takes from one to the next (s), and how hard it sets off (1/s²) */
export const TURNS = 0.82;
const PUSH = 7;

export interface Place {
  x: number;
  z: number;
  /** which way it looks (rad) */
  yaw: number;
  /** how large it is (1: as it was made) */
  size: number;
  /** 1 in front, 0 at a side and behind: how much of what it does it does */
  near: number;
}
export const nowhere = (): Place => ({ x: 0, z: 0, yaw: 0, size: 1, near: 0 });

const ease = (u: number) => u * u * (3 - 2 * u);
/** from one place to another (u: 0..1), setting off and arriving at so much for the whole of it */
const curve = (u: number, a: number, da: number, b: number, db: number) => a + u * (da + u * (3 * (b - a) - 2 * da - db + u * (2 * (a - b) + da + db)));

/**
 * Where one stands that is so many places from the front (`q`: to the right up
 * to 1.5, to the left down to -1.5, which is the same place behind).
 */
export function place(kind: Kind, q: number, room = 1, out: Place = nowhere()): Place {
  const { size, left, right } = STANDS[kind];
  const [way, side, other] = q < 0 ? [-1, left, right] : [1, right, left];
  const p = Math.abs(q);
  let [x, z, aside, yaw] = [0, 0, 0, 0];
  if (p <= 1) {
    x = curve(p, 0, WAY.leaves, side.x, 0);
    z = curve(p, WAY.front, 0, side.z, -WAY.falls);
    aside = side.size;
    yaw = side.yaw * ease(p);
  } else {
    const w = Math.min(1, (p - 1) * 2);
    const a = (Math.PI / 2) * (w + WAY.first * w * (1 - w));
    x = side.x * Math.cos(a) + WAY.swings * Math.sin(2 * a) ** 2;
    z = side.z + (WAY.back - side.z) * Math.sin(a);
    aside = side.size + ((other.size - side.size) / 2) * ease(w);
    yaw = side.yaw * ease(1 - w);
  }
  out.near = Math.max(0, 1 - p * p) ** WAY.shrinks;
  out.x = room * way * x;
  out.z = room * z;
  out.yaw = -way * yaw;
  out.size = room * size * (out.near + (1 - out.near) * aside);
  return out;
}

const wrap = (d: number) => d - N * Math.round(d / N);

interface Path {
  t: number;
  T: number;
  c: readonly [number, number, number, number, number, number];
}

export class Ring {
  /** how far it is turned, and how fast (1/s, 1/s²) */
  x: number;
  v = 0;
  a = 0;
  /** where it rests, or will */
  private to: number;
  private path: Path | null = null;

  constructor(front: Kind = 'music') {
    this.x = this.to = KINDS.indexOf(front);
  }

  /** the one that is asked for */
  get front(): Kind {
    return KINDS[((this.to % N) + N) % N];
  }

  /** it is there */
  get still() {
    return !this.path;
  }

  /** how many places this one is from the front: to the right up to 1.5, to the left down to -1.5 */
  from(kind: Kind) {
    return wrap(KINDS.indexOf(kind) - this.x);
  }

  /** bring this one to the front: the shorter way round, and where both are as long, on in the way it is turning */
  show(kind: Kind) {
    if (kind === this.front) return;
    const i = KINDS.indexOf(kind);
    const h = wrap(i - this.x - Math.max(-0.4, Math.min(0.4, this.v * 0.16))) + Math.max(-0.4, Math.min(0.4, this.v * 0.16));
    this.to = Math.round(this.x + h);
    const T = TURNS * (0.62 + 0.38 * Math.min(1.5, Math.abs(h)));
    const v = this.v;
    const a = Math.abs(v) < 0.05 ? Math.sign(h) * PUSH * Math.min(1, Math.abs(h)) : Math.max(-20, Math.min(20, this.a));
    const T2 = T * T;
    this.path = {
      t: 0,
      T,
      c: [
        this.x,
        v,
        a / 2,
        (20 * h - 12 * v * T - 3 * a * T2) / (2 * T2 * T),
        (-30 * h + 16 * v * T + 3 * a * T2) / (2 * T2 * T2),
        (12 * h - 6 * v * T - a * T2) / (2 * T2 * T2 * T),
      ],
    };
  }

  /** the same, at once */
  set(kind: Kind) {
    this.x = this.to = KINDS.indexOf(kind);
    this.v = this.a = 0;
    this.path = null;
  }

  step(dt: number) {
    const { path } = this;
    if (!path || dt <= 0) return;
    const t = (path.t += dt);
    if (t >= path.T) {
      // (as large as it likes: it only counts how far round)
      this.x = this.to = ((this.to % N) + N) % N;
      this.v = this.a = 0;
      this.path = null;
      return;
    }
    const [c0, c1, c2, c3, c4, c5] = path.c;
    this.x = c0 + t * (c1 + t * (c2 + t * (c3 + t * (c4 + t * c5))));
    this.v = c1 + t * (2 * c2 + t * (3 * c3 + t * (4 * c4 + t * 5 * c5)));
    this.a = 2 * c2 + t * (6 * c3 + t * (12 * c4 + t * 20 * c5));
  }
}
