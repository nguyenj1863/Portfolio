/**
 * Off the Clock: a small plane flies round Windmill Island and leaves its smoke
 * where it has been. It doesn't go round in circles. It strings figures
 * together: a lap at one height or another, a dive past the rock, a loop, a
 * roll, and a turn over the meadow after which it goes round the other way.
 *
 * A figure is a few marks in the air. The plane flies along a cubic B-spline
 * through all of them, which has no kinks and no sudden turns whatever comes
 * after what. How it leans follows from how sharp the way bends there, so it
 * lies in its turns and is upside down at the top of a loop, by itself.
 *
 * In numbers only, so that a test can fly along for minutes. The measure is the
 * exhibit's own (shelf.isle.ts): metres, x to the right, y up from the platform,
 * z toward the viewer; angles in degrees where marks are given, times in s.
 */

export interface Vec {
  x: number;
  y: number;
  z: number;
}

/** what it flies round, and how far from that (m): the marks of a lap are measured on this */
const ROUND = { x: 0.04, z: -0.03, wide: 0.97, deep: 0.8 } as const;
/** about how high it is on a lap (m) */
const USUAL = 1.32;
/** how fast it is, usually (m/s) */
export const SPEED = 0.62;
/** in a hurry it is this much faster; in pieces slower, so that one can look at them, but not where they can't be seen; and it gets there like something that has a weight (1/s) */
export const PACE = { hurries: 2.3, apart: 0.38, back: 1.8 } as const;
const YIELDS = 5;
/** at the side there is little room for it: there it keeps to small laps over the meadow. Where, and so much smaller; and between here and there it hops over the mill (m) */
export const ASIDE = { x: -0.66, y: 1.3, z: 0, wide: 0.24, high: 0.2, deep: 0.36, hop: 0.78, leans: 0.35 };
/** and when the island comes apart there has to be more: its trees go up to where the plane was. So it climbs, too, but where it is as high as this already */
export const WIDER = { room: 1.2, up: 0.24, high: 1.86 } as const;
/** its tail, where the smoke comes out: so far behind its middle, and so far above that (build_plane.py) */
export const TAIL = { back: 0.19, up: 0.006 } as const;
/** how sharp a turn has to be for it to lie at 45° (1/m) */
const WEIGHT = 2.7;
/** how soon it leans over (1/s), and how long a roll takes (s) */
const LEANS = 7;
const ROLLS = 0.95;

/** a mark: a place, and whether it hurries there, or begins to roll */
interface Mark extends Vec {
  fast?: boolean;
  roll?: boolean;
}

/** a mark on a lap: where it is on the way round (degrees: 0 right, 90 in front, 180 left, 270 behind), how high, and how far out (1: as usual) */
const lap = (turn: number, y: number, out = 1, more: Omit<Mark, keyof Vec> = {}): Mark => {
  const a = (turn * Math.PI) / 180;
  // (a curve through marks that are 45° apart runs a little inside of them)
  const r = 1.108 * out;
  return { x: ROUND.x + ROUND.wide * r * Math.cos(a), y, z: ROUND.z + ROUND.deep * r * Math.sin(a), ...more };
};
const FAST = { fast: true } as const;

type Dice = () => number;
/** all of them begin on the right of the island, flying toward the viewer, and end there; flown backward they go the other way round */
const FIGURES = {
  /** once round, a little different every time */
  lap: (r: Dice): Mark[] => {
    const [a, b, c, d] = [r(), r(), r(), r()];
    const quick = r() < 0.6 ? FAST : {};
    return [lap(45, 1.2 + 0.1 * a, 1 + 0.1 * b, quick), lap(90, 1.14 + 0.16 * b, 1 + 0.14 * a, quick), lap(135, 1.24 + 0.14 * c, 1.02 + 0.12 * d, quick), lap(180, 1.26 + 0.24 * d, 1 + 0.14 * c), lap(225, 1.32 + 0.2 * a, 1 + 0.08 * b, FAST), lap(270, 1.4 + 0.1 * c, 1, FAST), lap(315, 1.46, 1.04), lap(360, 1.34 + 0.06 * d, 1.02 + 0.05 * a)];
  },
  /** down past the rock in front, and up over the meadow */
  dive: (r: Dice): Mark[] => [lap(32, 1.16, 1.04, FAST), lap(64, 0.72, 1.08, FAST), lap(94, 0.62, 1.16, FAST), lap(124, 1.24, 1.18, FAST), lap(156, 1.64, 1.06), lap(196, 1.62, 1), lap(236, 1.46 + 0.1 * r(), 1, FAST), lap(275, 1.44, 1, FAST), lap(318, 1.46, 1.02), lap(360, 1.34, 1)],
  /** round the hat */
  high: (r: Dice): Mark[] => [lap(40, 1.48, 1.12), lap(85, 1.6 + 0.06 * r(), 1.18), lap(130, 1.66, 1.02), lap(175, 1.6, 0.98, FAST), lap(220, 1.5, 1, FAST), lap(268, 1.5, 1, FAST), lap(315, 1.5, 1.02, FAST), lap(360, 1.36, 1)],
  /** over the meadow, once over itself */
  loop: (): Mark[] => [
    lap(36, 1.22, 1.06, FAST),
    lap(68, 1.2, 1.1, FAST),
    ...[-40, 10, 65, 120, 175, 230, 285, 340, 385].map((d, i) => ({ x: -0.36 - 0.27 * Math.sin((d * Math.PI) / 180) - 0.008 * i, y: 1.47 - 0.27 * Math.cos((d * Math.PI) / 180), z: 0.85 - 0.022 * i, fast: i < 6 })),
    lap(164, 1.28, 1.08),
    lap(200, 1.32, 1),
    lap(240, 1.4, 1, FAST),
    lap(280, 1.43, 1, FAST),
    lap(320, 1.44, 1.02),
    lap(360, 1.32, 1),
  ],
  /** past the mill, and once round its own nose */
  roll: (): Mark[] => [lap(40, 1.24, 1.08, FAST), lap(78, 1.24, 1.1, { fast: true, roll: true }), lap(118, 1.3, 1.1, FAST), lap(160, 1.36, 1.08), lap(205, 1.38, 1), lap(250, 1.42, 1, FAST), lap(300, 1.45, 1, FAST), lap(330, 1.44, 1.02), lap(360, 1.33, 1)],
} as const;
/** across the meadow from the front and round the narrow end: after that it flies the other way round. The second one is for coming back */
const TURNS = {
  1: (): Mark[] => [lap(42, 1.22), lap(80, 1.22, 1.02), { x: -0.4, y: 1.27, z: 0.64 }, { x: -0.58, y: 1.3, z: 0.2, ...FAST }, { x: -0.62, y: 1.34, z: -0.24, ...FAST }, { x: -0.76, y: 1.4, z: -0.62, ...FAST }, { x: -1.16, y: 1.4, z: -0.56, ...FAST }, { x: -1.3, y: 1.36, z: -0.12 }, { x: -1.16, y: 1.3, z: 0.4 }, { x: -0.74, y: 1.24, z: 0.82 }, lap(80, 1.18, 1.06, FAST), lap(38, 1.22, 1.02, FAST), lap(0, 1.3)],
  [-1]: (): Mark[] => [lap(318, 1.45, 1.02), lap(280, 1.44, 1), { x: -0.36, y: 1.42, z: -0.76, ...FAST }, { x: -0.59, y: 1.36, z: -0.26, ...FAST }, { x: -0.62, y: 1.3, z: 0.22, ...FAST }, { x: -0.76, y: 1.26, z: 0.62, ...FAST }, { x: -1.16, y: 1.28, z: 0.56 }, { x: -1.32, y: 1.32, z: 0.1 }, { x: -1.16, y: 1.4, z: -0.42 }, { x: -0.74, y: 1.44, z: -0.8 }, lap(275, 1.46, 1.04, FAST), lap(318, 1.46, 1.02, FAST), lap(360, 1.32)],
} as const;
export type Figure = keyof typeof FIGURES | 'turn';

/** numbers that look like chance, always the same ones for a seed */
function dice(seed: number): Dice {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the smoke: a new puff after every so much of the way (m), and how long each lasts (s); at the side there is less of it */
export const SMOKE = { gap: 0.034, lasts: 4.6, aside: 1.5 } as const;
/** how many there can be at a time */
export const PUFFS = 230;

export interface Puff extends Vec {
  /** which way it was going when it came out (length 1), how old it is (0..1), how large (m), how dense (0..1), and a number of its own (0..1) */
  along: Vec;
  age: number;
  r: number;
  dense: number;
  own: number;
}
export const puff = (): Puff => ({ x: 0, y: 0, z: 0, along: { x: 0, y: 0, z: 1 }, age: 0, r: 0, dense: 0, own: 0 });
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** behind the mill it can't be seen */
const hidden = (p: Vec) => p.z < -0.3 && Math.abs(p.x - 0.28) < 0.46;

export class Pilot {
  /** where it is, which way it flies, and which way is up for whoever sits in it (each of length 1) */
  readonly at: Vec = { x: 0, y: 0, z: 0 };
  readonly ahead: Vec = { x: 0, y: 0, z: 1 };
  readonly up: Vec = { x: 0, y: 1, z: 0 };
  /** how fast it is (1: as usual) */
  pace = 1;
  /** which way round: 1 in front of the island to the left, -1 to the right */
  way: 1 | -1 = 1;
  /** what it does next */
  figure: Figure = 'lap';
  /** how long it still hurries, wherever it is (s) */
  private rush = 0;
  private gain = 0;
  private readonly roll: Dice;
  private readonly marks: Mark[] = [];
  private u = 0;
  private t = 0;
  private bag: Figure[] = [];
  /** how much of a roll there is still to do (rad) */
  private rolls = 0;
  private lean: Vec = { x: 0, y: 1, z: 0 };
  /** 0..1: how far it has made room for an island in pieces, and how fast it does */
  private wide = 0;
  private widens = 0;
  /** how far it has come since the last puff, how many there were, and what each of them was when it came out */
  private left = 0;
  private many = 0;
  private readonly puffs = Array.from({ length: PUFFS }, () => ({ t: -99, p: { x: 0, y: 0, z: 0 }, d: { x: 0, y: 0, z: 1 } }));

  /** it has been flying for a while: it is in front of the island on the left, and its smoke is where it was */
  constructor(seed = 7, near = 1, apart = false) {
    this.roll = dice(seed);
    this.marks.push(lap(270, 1.42), lap(315, 1.44), lap(360, 1.32));
    this.marks.push(...FIGURES.lap(() => 0.35));
    if (apart) this.wide = 1;
    this.see(0, near);
    for (let i = 0; i < 900 && !(i > 100 && this.at.z > 0 && this.at.x < -0.3 * near); i++) this.little(1 / 60, near, apart);
  }

  /** the next figure: each of them comes about as often, none twice running, and none of them at the side */
  private plan(near: number) {
    const { roll } = this;
    let next: Figure = 'lap';
    if (near > 0.5) {
      if (!this.bag.length) this.bag = (['dive', 'turn', 'loop', 'lap', 'turn', 'high', 'roll', 'turn'] as Figure[]).map((f) => ({ f, k: roll() })).sort((a, b) => a.k - b.k).map((x) => x.f);
      let i = this.bag.findIndex((f) => f !== this.figure);
      if (i < 0) i = 0;
      next = this.bag.splice(i, 1)[0];
    }
    this.figure = next;
    if (next === 'turn') {
      this.marks.push(...TURNS[this.way]());
      this.way = this.way > 0 ? -1 : 1;
      return;
    }
    // (at the side it is the same lap again and again: nobody should have to look there)
    const m = FIGURES[next](near > 0.5 ? roll : () => 0);
    // (the other way round: the same marks backward, and the one it is at last)
    if (this.way < 0) m.unshift(...m.splice(0, m.length - 1).reverse());
    this.marks.push(...m);
  }

  /** for a bit it flies faster */
  hurry(long = 2.2) {
    this.rush = long;
  }

  /** `near`: how much the island stands in front (0..1); `apart`: it is in pieces, and so is the plane */
  step(dt: number, near: number, apart: boolean) {
    for (let left = Math.min(dt, 0.25); left > 1e-9; left -= 1 / 60) this.little(Math.min(left, 1 / 60), near, apart);
  }

  private little(dt: number, near: number, apart: boolean) {
    this.t += dt;
    const { marks } = this;
    this.rush = near < 0.5 || apart ? 0 : Math.max(0, this.rush - dt);
    const fast = near > 0.5 && (marks[1].fast || this.rush > 0);
    const want = apart ? (hidden(this.at) ? PACE.back : PACE.apart) : fast ? PACE.hurries : 1;
    this.gain += (YIELDS * YIELDS * (want - this.pace) - 2 * YIELDS * this.gain) * dt;
    this.pace += this.gain * dt;
    const w = 2 * Math.PI;
    this.widens += (w * w * ((apart ? 1 : 0) - this.wide) - 2 * w * this.widens) * dt;
    this.wide += this.widens * dt;

    const go = SPEED * this.pace * dt;
    this.see(go, near);
    if (this.rolls) this.rolls = Math.max(0, this.rolls - (2 * Math.PI * dt) / ROLLS);
    this.bank(dt);

    // the smoke stays where it came out (and where there is less room for all of it, for it, too)
    this.left += go;
    while (this.left >= SMOKE.gap) {
      this.left -= SMOKE.gap;
      const q = this.puffs[this.many++ % PUFFS];
      const { on, k, ahead, up } = this;
      const back = TAIL.back + this.left;
      q.t = this.t - this.left / (SPEED * this.pace);
      q.p.x = on.x + (up.x * TAIL.up - ahead.x * back) / k.x;
      q.p.y = on.y + (up.y * TAIL.up - ahead.y * back) / k.y;
      q.p.z = on.z + (up.z * TAIL.up - ahead.z * back) / k.z;
      Object.assign(q.d, ahead);
    }
  }

  /** the way bends this much here, and to there (1/m) */
  private readonly bends: Vec = { x: 0, y: 0, z: 0 };
  /** the place on its way, before anybody asks how much room there is */
  private readonly on: Vec = { x: 0, y: 0, z: 0 };
  /** how much room there is now: the middle of it all, how much closer together it is, how much higher it goes and how much of that is for making room */
  private readonly mid: Vec = { x: 0, y: 0, z: 0 };
  private readonly k: Vec = { x: 1, y: 1, z: 1 };
  /** 1 in front, 0 at the side: there it leans less, too */
  private near = 1;
  private hop = 0;
  private climb = 0;

  private room(near: number) {
    this.near = near;
    const side = 1 - near;
    const far = (1 + (WIDER.room - 1) * this.wide) * near;
    Object.assign(this.k, { x: ASIDE.wide * side + far, y: ASIDE.high * side + near, z: ASIDE.deep * side + far });
    Object.assign(this.mid, { x: ROUND.x * near + ASIDE.x * side, y: USUAL * near + ASIDE.y * side, z: ROUND.z * near + ASIDE.z * side });
    this.hop = ASIDE.hop * (1 - (2 * near - 1) ** 4);
    this.climb = WIDER.up * this.wide * near;
  }

  /** a place on the way, or in the smoke, where there is that much room */
  private put(p: Vec, out: Vec) {
    const { mid, k } = this;
    out.x = mid.x + (p.x - ROUND.x) * k.x;
    const y = mid.y + (p.y - USUAL) * k.y;
    // (it hops only where the mill is)
    const u = Math.min(1, Math.max(0, (out.x + 0.66) / 0.5));
    out.y = y + this.climb * Math.min(1, Math.max(0, (WIDER.high - y) / 0.5)) + this.hop * u * u * (3 - 2 * u);
    out.z = mid.z + (p.z - ROUND.z) * k.z;
  }

  /** on by so much of the way (m) */
  private see(go: number, near: number) {
    const { marks, at, ahead, bends } = this;
    const speedAt = (u: number) => {
      const [a, b, c, d] = marks;
      const [k0, k1, k2, k3] = [-0.5 * (1 - u) ** 2, 1.5 * u * u - 2 * u, -1.5 * u * u + u + 0.5, 0.5 * u * u];
      return [k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y, k0 * a.z + k1 * b.z + k2 * c.z + k3 * d.z] as const;
    };
    for (let left = go; left > 1e-9; ) {
      const v = Math.hypot(...speedAt(this.u));
      const step = Math.min(left / v, 0.05);
      // (as fast as it is half way through the step)
      const half = Math.hypot(...speedAt(Math.min(1, this.u + step / 2)));
      this.u += (step * v) / half;
      left -= step * v;
      if (this.u >= 1) {
        this.u -= 1;
        marks.shift();
        if (marks[1].roll) this.rolls = 2 * Math.PI;
        if (marks.length < 5) this.plan(near);
      }
    }
    const { u } = this;
    const [a, b, c, d] = marks;
    const [p0, p1, p2, p3] = [(1 - u) ** 3 / 6, (3 * u ** 3 - 6 * u * u + 4) / 6, (-3 * u ** 3 + 3 * u * u + 3 * u + 1) / 6, u ** 3 / 6];
    const [q0, q1, q2, q3] = [1 - u, 3 * u - 2, 1 - 3 * u, u];
    this.room(near);
    const { k, on } = this;
    const [vx, vy, vz] = speedAt(u);
    const v = [vx * k.x, vy * k.y, vz * k.z] as const;
    const n = Math.hypot(...v);
    Object.assign(ahead, { x: v[0] / n, y: v[1] / n, z: v[2] / n });
    const s = { x: (q0 * a.x + q1 * b.x + q2 * c.x + q3 * d.x) * k.x, y: (q0 * a.y + q1 * b.y + q2 * c.y + q3 * d.y) * k.y, z: (q0 * a.z + q1 * b.z + q2 * c.z + q3 * d.z) * k.z };
    const l = s.x * ahead.x + s.y * ahead.y + s.z * ahead.z;
    Object.assign(bends, { x: (s.x - l * ahead.x) / (n * n), y: (s.y - l * ahead.y) / (n * n), z: (s.z - l * ahead.z) / (n * n) });
    on.x = p0 * a.x + p1 * b.x + p2 * c.x + p3 * d.x;
    on.y = p0 * a.y + p1 * b.y + p2 * c.y + p3 * d.y;
    on.z = p0 * a.z + p1 * b.z + p2 * c.z + p3 * d.z;
    this.put(on, at);
  }

  /** which way is up: what its weight and the turn it flies make of it, a little late */
  private bank(dt: number) {
    const { ahead: d, bends, lean, up } = this;
    const hard = Math.min(1.7, Math.max(0.7, this.pace)) * (ASIDE.leans + (1 - ASIDE.leans) * this.near);
    const w = { x: bends.x * hard, y: bends.y * hard + WEIGHT, z: bends.z * hard };
    const square = (v: Vec) => {
      const k = v.x * d.x + v.y * d.y + v.z * d.z;
      v.x -= k * d.x;
      v.y -= k * d.y;
      v.z -= k * d.z;
      const n = Math.hypot(v.x, v.y, v.z) || 1;
      v.x /= n;
      v.y /= n;
      v.z /= n;
      return v;
    };
    square(w);
    square(lean);
    const k = 1 - Math.exp(-LEANS * dt);
    lean.x += (w.x - lean.x) * k;
    lean.y += (w.y - lean.y) * k;
    lean.z += (w.z - lean.z) * k;
    square(lean);
    // a roll comes on top of that
    const r = this.rolls / (2 * Math.PI);
    const a = 2 * Math.PI * r * r * (3 - 2 * r);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const side = { x: d.y * lean.z - d.z * lean.y, y: d.z * lean.x - d.x * lean.z, z: d.x * lean.y - d.y * lean.x };
    up.x = lean.x * c + side.x * s;
    up.y = lean.y * c + side.y * s;
    up.z = lean.z * c + side.z * s;
  }

  /** the i-th puff (0: the newest): it stays about where it came out, spreads, rises a little and is stirred. False: it is gone, and so are the older ones */
  puff(i: number, near: number, out: Puff) {
    const n = this.many - 1 - i;
    if (n < 0 || i >= PUFFS) return false;
    const { t, p, d } = this.puffs[n % PUFFS];
    const old = this.t - t;
    const age = old / (SMOKE.aside + (SMOKE.lasts - SMOKE.aside) * near);
    if (age >= 1) return false;
    const own = hash(n % 8191);
    const turn = 2 * Math.PI * hash((n % 8191) * 1.7 + 5);
    // (stirred: each a little its own way, the more the older it is)
    const stirred = 0.075 * age * age;
    this.put(p, out);
    out.x += stirred * Math.cos(turn) + 0.012 * age * Math.sin(old * 1.7 + own * 6);
    out.y += stirred * 0.6 * Math.sin(turn) + 0.035 * age;
    out.z += stirred * Math.sin(turn + 1);
    Object.assign(out.along, d);
    out.age = age;
    out.r = 0.012 + 0.088 * Math.pow(age, 0.6) * (0.72 + 0.56 * own);
    // it is there at once, and goes slowly
    const last = 1 - age;
    out.dense = Math.min(1, old / 0.05) * Math.min(1, 1.35 * last) * (0.86 + 0.28 * hash((n % 8191) * 3.1));
    out.own = own;
    return true;
  }
}
