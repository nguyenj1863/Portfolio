/**
 * The physics of loose letters.
 *
 * A letter that is picked up keeps its face to the viewer, so it never moves
 * in more than three ways: along the row, up and down, and round the axis that
 * points out of the page. All of that happens in a sheet, the upright strip
 * the title stands in, with x along the row and y up. In it a letter is a flat
 * convex shape with a mass; it can stand, lie, lean and lie on others.
 *
 * The solver is the usual one for this: shapes are told apart by their
 * separating axes, touch in one or two points, and those push back with
 * impulses that are carried over from step to step (which is what lets a pile
 * come to rest). What nobody touches goes to sleep and costs nothing.
 *
 * Pure and framework-free (tested in tests/sheet.test.mjs).
 */

/** seconds per step, and how many a slow frame may catch up on */
const STEP = 1 / 240;
const MOST = 14;
const ITERATIONS = 10;
const GRAVITY = -9.8;
/** m/s and rad/s nothing goes faster than */
const FASTEST = 7;
const SPINNIEST = 16;
/** shapes may sink into each other this far (m), and how much of the rest is put right per step */
const SLOP = 0.0012;
const RIGHT = 0.18;
const FRICTION = 0.55;
/** what is left of a knock, from this speed on (m/s) */
const BOUNCE = 0.14;
const HARD = 0.55;
/** a shape slower than this (m/s, rad/s) for that long (s) is asleep */
const SLOW = 0.03;
const SLOW_SPIN = 0.05;
const QUIET = 0.5;
/** what lies too far out is carried back this fast (m/s), more slowly over the last of the way (1/s) */
const RETURN = 1.1;
const NEARLY = 7;
/** room that is kept to the walls (m) */
const AIR = 0.03;

/** a convex outline about its own middle (counter-clockwise), and what follows from it for one kilo */
export class Shape {
  readonly n: number;
  readonly x: number[];
  readonly y: number[];
  readonly area: number;
  /** its middle, in the coordinates it was given in */
  readonly cx: number;
  readonly cy: number;
  /** moment of inertia of a unit mass, and how far it reaches from its middle */
  readonly inertia: number;
  readonly reach: number;

  /** points: x, y, x, y ... of a convex outline, counter-clockwise */
  constructor(points: readonly number[], scale = 1) {
    const n = points.length / 2;
    let area = 0;
    let cx = 0;
    let cy = 0;
    const px = (i: number) => points[(i % n) * 2] * scale;
    const py = (i: number) => points[(i % n) * 2 + 1] * scale;
    for (let i = 0; i < n; i++) {
      const cross = px(i) * py(i + 1) - px(i + 1) * py(i);
      area += cross / 2;
      cx += ((px(i) + px(i + 1)) * cross) / 6;
      cy += ((py(i) + py(i + 1)) * cross) / 6;
    }
    this.n = n;
    this.area = area;
    this.cx = cx / area;
    this.cy = cy / area;
    this.x = [];
    this.y = [];
    let I = 0;
    let reach = 0;
    for (let i = 0; i < n; i++) {
      this.x.push(px(i) - this.cx);
      this.y.push(py(i) - this.cy);
      reach = Math.max(reach, Math.hypot(this.x[i], this.y[i]));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, ay, bx, by] = [this.x[i], this.y[i], this.x[j], this.y[j]];
      I += ((ax * by - bx * ay) * (ax * ax + ax * bx + bx * bx + ay * ay + ay * by + by * by)) / 12;
    }
    this.inertia = I / area;
    this.reach = reach;
  }

  static box(x0: number, y0: number, x1: number, y1: number) {
    return new Shape([x0, y0, x1, y0, x1, y1, x0, y1]);
  }
}

export class Body {
  /** its middle, how it is turned (counter-clockwise), and their speeds */
  x = 0;
  y = 0;
  a = 0;
  vx = 0;
  vy = 0;
  w = 0;
  /** 1 / mass and 1 / inertia; both 0 for what nothing can move */
  im = 0;
  ii = 0;
  /** only shapes on a common layer meet (bits) */
  layers = 1;
  quiet = 0;
  /** the corners and the outward normals of its sides, where it is now */
  readonly wx: number[];
  readonly wy: number[];
  readonly nx: number[];
  readonly ny: number[];

  readonly shape: Shape;
  owner: unknown;

  constructor(shape: Shape, owner: unknown = null) {
    this.shape = shape;
    this.owner = owner;
    this.wx = Array(shape.n).fill(0);
    this.wy = Array(shape.n).fill(0);
    this.nx = Array(shape.n).fill(0);
    this.ny = Array(shape.n).fill(0);
  }

  /** it moves: mass goes with area (1 kg for a square of 30 cm) */
  free(on = true) {
    this.im = on ? 0.09 / this.shape.area : 0;
    this.ii = on ? this.im / this.shape.inertia : 0;
    return this;
  }

  put(x: number, y: number, a = 0) {
    this.x = x;
    this.y = y;
    this.a = a;
    this.turned();
    return this;
  }

  still() {
    this.vx = this.vy = this.w = 0;
    this.quiet = 0;
    return this;
  }

  turned() {
    const { shape: s, wx, wy, nx, ny } = this;
    const c = Math.cos(this.a);
    const d = Math.sin(this.a);
    for (let i = 0; i < s.n; i++) {
      wx[i] = this.x + c * s.x[i] - d * s.y[i];
      wy[i] = this.y + d * s.x[i] + c * s.y[i];
    }
    for (let i = 0; i < s.n; i++) {
      const j = i + 1 === s.n ? 0 : i + 1;
      const ex = wx[j] - wx[i];
      const ey = wy[j] - wy[i];
      const l = Math.hypot(ex, ey) || 1;
      nx[i] = ey / l;
      ny[i] = -ex / l;
    }
  }

  get low() {
    return Math.min(...this.wy);
  }
  get left() {
    return Math.min(...this.wx);
  }
  get right() {
    return Math.max(...this.wx);
  }
}

interface Touch {
  key: number;
  x: number;
  y: number;
  /** below 0: this far inside each other */
  gap: number;
  /** pushes so far, along the normal and across it */
  jn: number;
  jt: number;
  mn: number;
  mt: number;
  /** the speed at which they should part */
  part: number;
}

interface Meeting {
  a: Body;
  b: Body;
  nx: number;
  ny: number;
  touches: Touch[];
  /** how fast the ground in it moves along the row (positive: `a` is the ground, and it moves to the right) */
  belt: number;
}

/** the side of `a` that keeps `b` furthest away, and how far */
function apart(a: Body, b: Body) {
  let gap = -Infinity;
  let side = 0;
  for (let i = 0; i < a.shape.n; i++) {
    let near = Infinity;
    for (let k = 0; k < b.shape.n; k++) near = Math.min(near, a.nx[i] * (b.wx[k] - a.wx[i]) + a.ny[i] * (b.wy[k] - a.wy[i]));
    if (near > gap) {
      gap = near;
      side = i;
    }
  }
  return { gap, side };
}

/** how deep two shapes are in each other (0: they are not) */
export function overlap(a: Body, b: Body) {
  if (Math.hypot(a.x - b.x, a.y - b.y) > a.shape.reach + b.shape.reach) return 0;
  return Math.max(0, -Math.max(apart(a, b).gap, apart(b, a).gap));
}

/** where two shapes touch, with the normal from a to b; null when they don't */
export function meet(a: Body, b: Body): Meeting | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const r = a.shape.reach + b.shape.reach;
  if (dx * dx + dy * dy > r * r) return null;
  const one = apart(a, b);
  if (one.gap > 0) return null;
  const two = apart(b, a);
  if (two.gap > 0) return null;
  // the side that lies between them is a's, unless b's is clearly the better one
  const flip = two.gap > one.gap + 0.0008;
  const [ref, inc, side] = flip ? [b, a, two.side] : [a, b, one.side];
  const nx = ref.nx[side];
  const ny = ref.ny[side];
  // the side of the other that faces it
  let face = 0;
  let least = Infinity;
  for (let k = 0; k < inc.shape.n; k++) {
    const d = inc.nx[k] * nx + inc.ny[k] * ny;
    if (d < least) {
      least = d;
      face = k;
    }
  }
  const j = (side + 1) % ref.shape.n;
  const f = (face + 1) % inc.shape.n;
  const tx = -ny;
  const ty = nx;
  const lo = tx * ref.wx[side] + ty * ref.wy[side];
  const hi = tx * ref.wx[j] + ty * ref.wy[j];
  const [t0, t1] = lo < hi ? [lo, hi] : [hi, lo];
  // cut off what reaches past the ends of the side it lies on
  let ax = inc.wx[face];
  let ay = inc.wy[face];
  let bx = inc.wx[f];
  let by = inc.wy[f];
  const cut = (limit: number, sign: number) => {
    const da = sign * (tx * ax + ty * ay - limit);
    const db = sign * (tx * bx + ty * by - limit);
    if (da > 0 && db > 0) return false;
    if (da > 0) {
      const k = da / (da - db);
      ax += (bx - ax) * k;
      ay += (by - ay) * k;
    } else if (db > 0) {
      const k = db / (db - da);
      bx += (ax - bx) * k;
      by += (ay - by) * k;
    }
    return true;
  };
  if (!cut(t0, -1) || !cut(t1, 1)) return null;
  const touches: Touch[] = [];
  const key = ((flip ? 1 : 0) << 16) | (side << 8) | (face << 1);
  const see = (x: number, y: number, k: number) => {
    const gap = nx * (x - ref.wx[side]) + ny * (y - ref.wy[side]);
    if (gap <= 0) touches.push({ key: key | k, x: x - (nx * gap) / 2, y: y - (ny * gap) / 2, gap, jn: 0, jt: 0, mn: 0, mt: 0, part: 0 });
  };
  see(ax, ay, 0);
  see(bx, by, 1);
  if (!touches.length) return null;
  return flip ? { a, b, nx: -nx, ny: -ny, touches, belt: 0 } : { a, b, nx, ny, touches, belt: 0 };
}

/** a point of a shape that is drawn to a point of the sheet */
export interface Hold {
  body: Body;
  /** the point, in the shape's own frame */
  lx: number;
  ly: number;
  /** where it should be */
  x: number;
  y: number;
}

/** as far as letters can be seen: along the row to either side, and up (m) */
export interface Limits {
  left: number;
  right: number;
  top: number;
}

/**
 * What the letters of a title can land on: the platform, and the floor of the
 * room beside it on a side where the window shows enough of that for a letter
 * to lie there. On the other side the platform is all there is: the ground
 * goes on at its height, and what comes down out there is carried back onto it.
 *
 * `rim` is where the platform ends, `floor` how high the floor is, and `size`
 * the room that the largest letter needs, however it lies.
 */
export function surround({ left, right, top }: Limits, rim: number, floor: number, size: number) {
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    const b = new Body(Shape.box(x0, y0, x1, y1));
    return b.put(b.shape.cx, b.shape.cy);
  };
  const l = -rim - left > size;
  const r = right - rim > size;
  const from = l ? -rim : left - 3;
  const to = r ? rim : right + 3;
  const within: [number, number] = [Math.max(left + AIR, l ? -Infinity : -rim), Math.min(right - AIR, r ? Infinity : rim)];
  return {
    fixed: [box(from, -1, to, 0), box(-8, -3, 8, floor), box(left - 3, -4, left, 40), box(right, -4, right + 3, 40), box(left - 3, top, right + 3, top + 3)],
    within,
    /** how high the ground is there */
    at: (x: number) => (x < from || x > to ? floor : 0),
  };
}

export class Sheet {
  /** what nothing moves: the ground, the walls */
  readonly fixed: Body[] = [];
  /**
   * As far as letters may lie, along the row. The walls are further out and
   * can't be seen, so nothing may come to rest leaning on one. Whatever a
   * letter lies on out there moves inward under it, like a belt: that carries
   * it back, and can't hold it up.
   */
  within: [number, number] = [-Infinity, Infinity];
  /** letters: those with a mass move, the others only stand in the way */
  readonly bodies: Body[] = [];
  hold: Hold | null = null;
  /** how firmly a hand has it: Hz, and its damping */
  grip = 9;
  gripDamping = 1;
  /** a knock harder than a touch: what was hit, by what, how fast (m/s), and where along the row */
  onKnock: ((hit: Body, by: Body, speed: number, x: number) => void) | null = null;
  private meetings = new Map<Body, Map<Body, Meeting>>();
  private left = 0;
  private asleep = true;

  /** something has changed: what sleeps has another look */
  wake() {
    this.asleep = false;
    for (const b of this.bodies) b.quiet = 0;
  }

  get resting() {
    return this.asleep && !this.hold;
  }

  update(dt: number) {
    if (this.resting) return;
    this.left = Math.min(this.left + dt, MOST * STEP);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.step();
    }
    this.asleep = !this.hold && this.bodies.every((b) => !b.im || b.quiet > QUIET);
    if (this.asleep) {
      for (const b of this.bodies) b.vx = b.vy = b.w = 0;
      this.meetings.clear();
    }
  }

  /** how far a letter reaches beyond where it may lie: to the right (positive) or to the left */
  beyond(b: Body) {
    return Math.max(0, b.right - this.within[1]) || Math.min(0, b.left - this.within[0]);
  }

  /** how fast what lies under a letter moves along the row */
  private belt(b: Body) {
    const over = this.hold?.body === b ? 0 : this.beyond(b);
    return -Math.sign(over) * Math.min(RETURN, Math.abs(over) * NEARLY);
  }

  private step() {
    const h = STEP;
    const { hold } = this;
    for (const b of this.bodies) {
      if (!b.im) continue;
      b.vy += GRAVITY * h;
      b.vx *= 1 - 0.15 * h;
      b.vy *= 1 - 0.15 * h;
      // what hangs from a hand stops swinging within a second (its middle swings too, so this has to be a lot)
      b.w *= 1 - (hold?.body === b ? 15 : 0.6) * h;
    }
    const met = this.collide();
    const pull = this.takeHold(h);
    for (let k = 0; k < ITERATIONS; k++) {
      pull?.();
      for (const m of met) this.push(m);
    }
    for (const b of this.bodies) {
      if (!b.im) continue;
      const v = Math.hypot(b.vx, b.vy);
      if (v > FASTEST) {
        b.vx *= FASTEST / v;
        b.vy *= FASTEST / v;
      }
      b.w = Math.max(-SPINNIEST, Math.min(SPINNIEST, b.w));
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.a += b.w * h;
      b.turned();
      if (v < SLOW && Math.abs(b.w) < SLOW_SPIN) b.quiet += h;
      else b.quiet = 0;
    }
  }

  private collide() {
    const met: Meeting[] = [];
    const now = new Map<Body, Map<Body, Meeting>>();
    const see = (a: Body, b: Body) => {
      if (!(a.layers & b.layers)) return;
      const m = meet(a, b);
      if (!m) return;
      if (!a.im) m.belt = this.belt(b);
      else if (!b.im) m.belt = -this.belt(a);
      const was = this.meetings.get(a)?.get(b);
      this.ready(m, was);
      met.push(m);
      let of = now.get(a);
      if (!of) now.set(a, (of = new Map()));
      of.set(b, m);
      if (was) return;
      const hard = -Math.min(...m.touches.map((t) => this.speed(m, t).vn));
      if (hard > 0.25 && this.onKnock) {
        const x = m.touches[0].x;
        this.onKnock(b, a, hard, x);
        this.onKnock(a, b, hard, x);
      }
    };
    const { bodies, fixed } = this;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.im) for (const f of fixed) see(f, a);
      for (let k = i + 1; k < bodies.length; k++) if (a.im || bodies[k].im) see(a, bodies[k]);
    }
    this.meetings = now;
    return met;
  }

  /** how fast two shapes come together at a point (negative: closing) and slide along each other */
  private speed(m: Meeting, t: Touch) {
    const { a, b } = m;
    const rx = b.vx - b.w * (t.y - b.y) - a.vx + a.w * (t.y - a.y);
    const ry = b.vy + b.w * (t.x - b.x) - a.vy - a.w * (t.x - a.x);
    return { vn: rx * m.nx + ry * m.ny, vt: -rx * m.ny + ry * m.nx };
  }

  private ready(m: Meeting, was?: Meeting) {
    const { a, b, nx, ny } = m;
    for (const t of m.touches) {
      const ax = t.x - a.x;
      const ay = t.y - a.y;
      const bx = t.x - b.x;
      const by = t.y - b.y;
      const an = ax * ny - ay * nx;
      const bn = bx * ny - by * nx;
      const at = ax * nx + ay * ny;
      const bt = bx * nx + by * ny;
      t.mn = 1 / (a.im + b.im + a.ii * an * an + b.ii * bn * bn);
      t.mt = 1 / (a.im + b.im + a.ii * at * at + b.ii * bt * bt);
      const { vn } = this.speed(m, t);
      t.part = (RIGHT / STEP) * Math.max(0, -t.gap - SLOP);
      if (vn < -HARD) t.part = Math.max(t.part, -vn * BOUNCE);
      const old = was?.touches.find((o) => o.key === t.key);
      if (old) {
        t.jn = old.jn;
        t.jt = old.jt;
        this.shove(m, t, t.jn, t.jt);
      }
    }
  }

  private shove(m: Meeting, t: Touch, jn: number, jt: number) {
    const { a, b, nx, ny } = m;
    const px = nx * jn - ny * jt;
    const py = ny * jn + nx * jt;
    a.vx -= px * a.im;
    a.vy -= py * a.im;
    a.w -= ((t.x - a.x) * py - (t.y - a.y) * px) * a.ii;
    b.vx += px * b.im;
    b.vy += py * b.im;
    b.w += ((t.x - b.x) * py - (t.y - b.y) * px) * b.ii;
  }

  private push(m: Meeting) {
    for (const t of m.touches) {
      const n = Math.max(0, t.jn + t.mn * (t.part - this.speed(m, t).vn));
      this.shove(m, t, n - t.jn, 0);
      t.jn = n;
      const most = FRICTION * t.jn;
      const s = Math.max(-most, Math.min(most, t.jt - t.mt * (this.speed(m, t).vt + m.belt * m.ny)));
      this.shove(m, t, 0, s - t.jt);
      t.jt = s;
    }
  }

  /** the hand's pull for this step: a stiff, well damped spring that acts on the point it holds */
  private takeHold(h: number) {
    const { hold } = this;
    if (!hold) return null;
    const { body: b } = hold;
    const c = Math.cos(b.a);
    const s = Math.sin(b.a);
    const rx = c * hold.lx - s * hold.ly;
    const ry = s * hold.lx + c * hold.ly;
    const mass = 1 / b.im;
    const omega = 2 * Math.PI * this.grip;
    const k = mass * omega * omega;
    const gamma = 1 / (h * (2 * mass * this.gripDamping * omega + h * k));
    const beta = h * k * gamma;
    const k11 = b.im + b.ii * ry * ry + gamma;
    const k22 = b.im + b.ii * rx * rx + gamma;
    const k12 = -b.ii * rx * ry;
    const det = 1 / (k11 * k22 - k12 * k12);
    const ex = (b.x + rx - hold.x) * beta;
    const ey = (b.y + ry - hold.y) * beta;
    let px = 0;
    let py = 0;
    return () => {
      const vx = b.vx - b.w * ry + ex + gamma * px;
      const vy = b.vy + b.w * rx + ey + gamma * py;
      const jx = -det * (k22 * vx - k12 * vy);
      const jy = -det * (k11 * vy - k12 * vx);
      px += jx;
      py += jy;
      b.vx += jx * b.im;
      b.vy += jy * b.im;
      b.w += (rx * jy - ry * jx) * b.ii;
    };
  }
}
