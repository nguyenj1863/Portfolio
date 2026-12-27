/**
 * Off the Clock: a turtle fishes for marshmallows in a latte, and takes it far
 * too seriously. This is one round of it as a function of time, in numbers only,
 * so that a test can look at every moment: a marshmallow drifts up to the hook
 * and bites, the turtle winds up and heaves with all it has, the rod bends
 * double, the marshmallow stretches and pops out, flies up and dangles before
 * its nose. It looks at it for a while. Then the thing slips off, falls back
 * into the latte, and the turtle turns its head to whoever is watching.
 *
 * All of it happens in one upright plane, with the turtle at its one end and the
 * cup at the other: `f` is how far something is from the turtle toward the cup,
 * `y` how high, and `s` how far it is off that plane, to the turtle's left. The
 * measure is the model's (build_treats.py), angles are in rad, times in s.
 */

export const RIG = {
  /** how high the turtle sits on its cake, and where its shoulders are and the grip of its rod (from the turtle) */
  seat: 0.374,
  shoulders: { f: -0.03, y: 0.505 },
  grip: { f: 0.412, y: 0.398 },
  /** the rod: how long it is, how much it hangs by itself, and how steep it is held */
  long: 0.92,
  hangs: 0.062,
  steep: (37 * Math.PI) / 180,
  /** up to this height the turtle bends when it leans */
  spine: 0.7,
  /** the cup: how far away its middle is, how high the latte stands in it and its rim is, and how wide it is inside */
  cup: 1.1567,
  level: 0.306,
  rim: 0.3538,
  pond: 0.4015,
} as const;

/** a round of it, with a rest at its beginning and its end */
export const ROUND = 10;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const win = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** sets off and arrives without a jolt */
const ease = (x: number) => x * x * x * (x * (6 * x - 15) + 10);
const bump = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2);
const deg = Math.PI / 180;

/** a value over the round: it goes from one of these to the next, and never past any of them */
type Key = readonly [at: number, value: number];
function track(...keys: Key[]) {
  const n = keys.length;
  const d = keys.slice(1).map(([t, v], i) => (v - keys[i][1]) / (t - keys[i][0]));
  // (how fast it is at each of them: nothing where it turns round)
  const m = keys.map((_, i) => (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (u: number) => {
    if (u <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < n; i++) {
      const [t1, v1] = keys[i];
      if (u > t1) continue;
      const [t0, v0] = keys[i - 1];
      const h = t1 - t0;
      const x = (u - t0) / h;
      const [x2, x3] = [x * x, x * x * x];
      return (2 * x3 - 3 * x2 + 1) * v0 + (x3 - 2 * x2 + x) * h * m[i - 1] + (3 * x2 - 2 * x3) * v1 + (x3 - x2) * h * m[i];
    }
    return keys[n - 1][1];
  };
}

/** when what happens: it nibbles, it bites, it comes out of the latte, it slips off the hook */
const NIBBLES = 2.2;
const BITES = 2.55;
const OUT = 4.3;
const SLIPS = 6.86;

/** the turtle: how far it leans back (and toward the cup: less than nothing), how it is squeezed and stretched, and how high its feet go */
const LEANS = track([2.55, 0], [2.7, -0.13], [2.92, -0.06], [3.36, -0.2], [3.86, 0.27], [OUT, 0.31], [4.52, 0.38], [4.98, -0.04], [5.32, 0.07], [5.7, 0], [6.25, -0.1], [6.8, -0.1], [7.02, 0.04], [7.45, 0.02], [8.4, 0.02], [9, -0.03], [9.6, 0]);
const TALL = track([2.55, 1], [2.72, 0.975], [2.9, 0.99], [3.36, 0.9], [3.88, 1.06], [OUT, 1.05], [4.44, 1.085], [4.86, 0.92], [5.2, 1.03], [5.6, 1], [6.86, 1], [7.05, 0.98], [7.4, 1], [8.3, 1], [8.52, 1.03], [9.02, 0.93], [9.65, 1]);
const KICKS = track([3.36, 0], [3.9, 0.4], [OUT, 0.45], [4.52, 0.95], [4.95, -0.08], [5.25, 0.14], [5.6, 0]);
/** the flippers lift the rod, and it is turned up in them */
const LIFTS = track([2.55, 0], [2.7, -3 * deg], [2.92, 0], [3.36, -7 * deg], [3.86, 11 * deg], [OUT, 12 * deg], [4.6, 17 * deg], [5.05, 5 * deg], [5.45, 7 * deg], [6.86, 6 * deg], [7.08, 9 * deg], [7.6, 6 * deg], [8.5, 5 * deg], [9.45, 0]);
const TURNS = track([2.92, 0], [3.36, -3 * deg], [3.86, 4 * deg], [OUT, 4 * deg], [4.7, 12 * deg], [5.15, 23 * deg], [5.6, 25 * deg], [6.86, 25 * deg], [7.12, 28 * deg], [7.6, 24 * deg], [8.5, 21 * deg], [9.45, 0]);
/** how angry it is about all this: 1 as much as after a poke, and it can do better */
const MOODS = track([2.4, 0], [2.75, 0.5], [3.36, 0.95], [4, 1.45], [4.6, 0.7], [5.5, 1.05], [6.86, 1.05], [7.5, 1.6], [8.9, 1.6], [9.75, 0]);
/** where it looks: 0 at whoever is there, 1 at what is going on */
const HEEDS = track([2.5, 0], [2.74, 1], [7.78, 1], [8.22, 0]);
/** and it cranes its neck toward what it has caught */
const CRANES = track([5.2, 0], [6.1, 1], [6.8, 1], [7.1, 0.2], [7.6, 0]);

/** how deep the hook hangs in the latte, and how much of a marshmallow is over it, from its middle */
const DEEP = 0.05;
const ON = 0.046;
/** how high the middle of a marshmallow floats */
export const FLOATS = 0.01;
/** the marshmallow it will catch: where it floats, from the middle of the cup */
export const HOME = { f: -0.026, s: -0.128 };
/** and the others, which only float */
export const OTHERS = [
  { f: 0.092, s: 0.213 },
  { f: 0.227, s: -0.012 },
  { f: -0.155, s: 0.238 },
] as const;
/** how far below the tip it dangles, and how much its weight bends the rod */
const DANGLES = 0.62;
const WEIGHS = 0.05;
/** how it falls (m/s²): it is a small thing in a small world */
const FALLS = 6.4;

export interface Spot {
  f: number;
  y: number;
  s: number;
}

export interface Angler {
  /** the turtle: how far it leans back, how tall it is just then (1), how high its feet are, and how angry it is */
  back: number;
  tall: number;
  kick: number;
  mood: number;
  /** how far the flippers are lifted, and the rod is turned up in them */
  lift: number;
  wrist: number;
  /** how far its tip is pulled down, and how far the line hangs out of straight */
  bend: number;
  slack: number;
  tip: Spot;
  /** the loop of the hook at the end of the line */
  hook: Spot;
  /** the middle of the marshmallow it is about, how that leans (toward f, toward s), and how much longer it is than it was made */
  prey: Spot;
  leans: { f: number; s: number };
  long: number;
  /** where the turtle looks: 0 at whoever is there, 1 at the marshmallow; how high that is, seen from its eyes (rad); and how far it cranes its neck */
  look: number;
  gaze: number;
  crane: number;
}

const spot = (): Spot => ({ f: 0, y: 0, s: 0 });
export const angler = (): Angler => ({ back: 0, tall: 1, kick: 0, mood: 0, lift: 0, wrist: 0, bend: 0, slack: 0, tip: spot(), hook: spot(), prey: spot(), leans: { f: 0, s: 0 }, long: 1, look: 0, gaze: 0, crane: 0 });

/** where a point of the turtle is when it leans back: it bends like the cake it is, and more the higher up (the same as in shelf.turtle.ts) */
export function leant(f: number, y: number, back: number, out: { f: number; y: number; turn: number }) {
  const { spine } = RIG;
  const h = Math.max(0, y);
  const a = back * Math.min(h / spine, 1);
  const low = Math.min(h, spine);
  out.f = f * Math.cos(a) - back * (h < spine ? (h * h) / (2 * spine) : spine / 2 + (h - spine));
  out.y = y + f * Math.sin(a) - (back * back * low * low * low) / (6 * spine * spine);
  out.turn = a;
  return out;
}

const L = { f: 0, y: 0, turn: 0 };
/** where the tip of the rod is */
function tipOf(back: number, tall: number, lift: number, wrist: number, bend: number, out: Spot) {
  const { shoulders, grip, long, hangs, steep, seat } = RIG;
  leant(shoulders.f, shoulders.y, back, L);
  const [f, y] = [grip.f - shoulders.f, grip.y - shoulders.y];
  const up = lift + L.turn;
  const [c, s] = [Math.cos(up), Math.sin(up)];
  const e = steep + up + wrist;
  // (it doesn't get longer by being bent)
  const along = long - (2 * bend * bend) / (3 * long);
  const down = hangs + bend;
  const wide = 1 - (tall - 1) * 0.5;
  out.f = wide * (L.f + f * c - y * s + along * Math.cos(e) + down * Math.sin(e));
  out.y = seat + tall * (L.y + f * s + y * c + along * Math.sin(e) - down * Math.cos(e));
  out.s = 0;
  return out;
}

const REST = tipOf(0, 1, 0, 0, 0, spot());
/** from the tip to the loop */
export const LINE = REST.y - (RIG.level - DEEP);
const PULLED = { f: REST.f, y: RIG.level + FLOATS + ON };

/** it takes all it has: for a moment nothing gives, and it trembles */
const strain = (u: number) => ease(win(u, 3.7, 3.98)) * (1 - ease(win(u, OUT, OUT + 0.08)));
const leanAt = (u: number) => LEANS(u) + 0.011 * strain(u) * Math.sin(u * 83);

/** how much longer the marshmallow gets before it lets go; and how it shakes when it has, and when it has fallen in */
const STRETCHES = 0.9;
/** half of one */
const HALF = 0.039;
function longAt(u: number) {
  if (u < OUT) return 1 + STRETCHES * ease(win(u, 3.6, OUT));
  const t = u - OUT;
  // (it gets longer more easily than flat)
  const shakes = STRETCHES * Math.exp(-4.4 * t) * Math.cos(19 * t);
  const after = 1 + (shakes < 0 ? 0.5 : 1) * shakes;
  if (u < LANDS) return after;
  // (and flat when it falls into the latte)
  const w = u - LANDS;
  return after - 0.46 * ease(win(w, 0, 0.065)) * Math.exp(-4.4 * w) * Math.cos(15 * w);
}

const T = spot();
const poseAt = (u: number, bend: number, out: Spot) => tipOf(leanAt(u), TALL(u), LIFTS(u), TURNS(u), bend, out);

/** how the rod bends: as far as the line makes it, for as long as the marshmallow holds on */
function held(u: number) {
  const nibble = 0.05 * bump((u - NIBBLES) / 0.24) + 0.17 * bump((u - BITES) / 0.42);
  const top = PULLED.y + (longAt(u) - 1) * 2 * HALF;
  let [a, b] = [0, 0.66];
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    poseAt(u, m, T);
    if (Math.hypot(T.f - PULLED.f, T.y - top) > LINE - DEEP) a = m;
    else b = m;
  }
  const pulls = ease(win(u, 3.36, 3.6));
  return nibble + pulls * (a + b) / 2;
}
const BENT = held(OUT - 1e-6);

function bendAt(u: number) {
  if (u < OUT) return held(u);
  // it springs back, far past straight
  const t = u - OUT;
  let b = WEIGHS + (BENT - WEIGHS) * Math.exp(-4.4 * t) * Math.cos(13 * t);
  if (u > SLIPS) {
    const w = u - SLIPS;
    b += -WEIGHS + (WEIGHS * Math.cos(16 * w) - 0.035 * Math.sin(16 * w)) * Math.exp(-3.4 * w);
  }
  return b * (1 - ease(win(u, 8.5, 9.4)));
}

/** something that hangs on a spring: how far it is from where it will be at rest, `t` after it was let go there with this speed */
const spring = (x: number, v: number, k: number, w: number, t: number) => Math.exp(-k * t) * (x * Math.cos(w * t) + ((v + k * x) / w) * Math.sin(w * t));

/** where it would hang still: the tip's own shaking doesn't get as far as that */
function under(u: number, long: number, out: Spot) {
  poseAt(u, WEIGHS * (1 - ease(win(u, 8.5, 9.4))), out);
  out.y -= long;
  return out;
}
const U0 = under(OUT, DANGLES, spot());
const SLOW = { f: PULLED.f - U0.f, y: PULLED.y + STRETCHES * 2 * HALF - U0.y };
/** up and down, and to and fro */
const BOB = { k: 2.1, w: 7.6 };
const SWING = { k: 0.36, w: 4.35 };

function hookAt(u: number, out: Spot) {
  if (u < OUT) {
    // under the marshmallow, and when that is pulled up, at its top
    const up = ease(win(u, 3.36, 3.62));
    poseAt(u, 0, out);
    const low = Math.max(RIG.level - 1.7 * DEEP, Math.min(out.y - LINE, RIG.level - DEEP));
    out.f = REST.f;
    out.y = low + (PULLED.y + (longAt(u) - 1) * 2 * HALF - low) * up;
    out.s = 0;
    return out;
  }
  const t = u - OUT;
  // it is let down again at the end
  const long = DANGLES + (LINE - DANGLES) * ease(win(u, 8.5, 9.4));
  const calm = 1 - ease(win(u, 8.6, 9.3));
  under(u, long, out);
  const [f, y] = [out.f, out.y];
  out.f = f + calm * spring(SLOW.f, 0.4, SWING.k, SWING.w, t);
  out.y = y + calm * spring(SLOW.y, 2.4, BOB.k, BOB.w, t);
  out.s = calm * 0.05 * Math.exp(-SWING.k * t) * Math.sin(0.93 * SWING.w * t) * (1 - Math.exp(-3 * t));
  if (u > SLIPS) {
    // (it jumps when there is nothing on it any more)
    const w = u - SLIPS;
    out.y += calm * 0.085 * Math.exp(-3.2 * w) * Math.sin(13 * w);
  }
  return out;
}

/** where it comes off the hook, how fast it is then and how it leans; and when it falls into the latte */
const OFF = (() => {
  const [a, b] = [hookAt(SLIPS - 1e-4, spot()), hookAt(SLIPS, spot())];
  const v = { f: (b.f - a.f) / 1e-4, y: Math.min(0.2, (b.y - a.y) / 1e-4), s: (b.s - a.s) / 1e-4 };
  const h = b.y - ON - (RIG.level + FLOATS);
  const tip = poseAt(SLIPS, bendAt(SLIPS), T);
  const leans = { f: (tip.f - b.f) / DANGLES, s: -b.s / DANGLES };
  return { ...b, v, leans, long: (v.y + Math.sqrt(v.y * v.y + 2 * FALLS * h)) / FALLS };
})();
const LANDS = SLIPS + OFF.long;

/** rings on the latte: when, where (from the middle of the cup), and how strong they are */
export const RINGS = [
  { at: BITES + 0.12, f: PULLED.f - RIG.cup, s: 0, strong: 0.7 },
  { at: OUT, f: PULLED.f - RIG.cup, s: 0, strong: 1.1 },
  { at: LANDS, f: OFF.f + OFF.v.f * OFF.long - RIG.cup, s: OFF.s + OFF.v.s * OFF.long, strong: 1.7 },
  { at: 9.3, f: REST.f - RIG.cup, s: 0, strong: 0.4 },
] as const;
/** how long one can be seen */
export const RING = 1.7;
/** how old each of them is (0..1; 1: there is none) */
export const ringAge = (i: number, u: number) => Math.min(1, ((((u - RINGS[i].at) % ROUND) + ROUND) % ROUND) / RING);

/** a moment that shows what all this is about: what it has caught hangs before its nose */
export const SHOWN = 6.45;

/** its eyes, for where it has to look */
const EYES = { f: 0.36, y: RIG.seat + 0.77 };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * All of it at a time (0..ROUND). `k` is how much of it there is: 1 it fishes,
 * 0 it sits there with its line in the latte, and between them it is on its way
 * from the one to the other.
 */
export function fish(u: number, k: number, a: Angler): Angler {
  a.back = leanAt(u) * k;
  a.tall = 1 + (TALL(u) - 1) * k;
  a.kick = KICKS(u) * k;
  a.mood = MOODS(u) * k;
  a.lift = LIFTS(u) * k;
  a.wrist = TURNS(u) * k;
  const bend = bendAt(u);
  a.bend = bend * k;
  tipOf(a.back, a.tall, a.lift, a.wrist, a.bend, a.tip);
  // (and where the tip is when there is all of it: that is what the marshmallow hangs on until the end of this)
  const tip = poseAt(u, bend, T);

  const { hook, prey, leans } = a;
  hookAt(u, hook);
  const home = { f: RIG.cup + HOME.f, y: RIG.level + FLOATS, s: HOME.s };
  a.long = longAt(u);
  leans.f = leans.s = 0;
  if (u < OUT) {
    const near = ease(win(u, 1.1, 2.15));
    prey.f = mix(home.f, hook.f, near);
    prey.s = mix(home.s, hook.s, near);
    // it goes under when it is pulled at, and stands up out of the latte before it lets go
    prey.y = home.y - 0.02 * bump((u - NIBBLES) / 0.28) - 0.05 * bump((u - BITES) / 0.46) + HALF * (a.long - 1);
    leans.f = (tip.f - hook.f) * (a.long - 1);
  } else if (u < SLIPS) {
    prey.f = hook.f;
    prey.s = hook.s;
    prey.y = hook.y - ON - HALF * (a.long - 1);
    // (it hangs on the line, whichever way that goes)
    leans.f = Math.max(-0.7, Math.min(0.7, (tip.f - hook.f) / DANGLES)) * ease(win(u, OUT, OUT + 0.3));
    leans.s = -hook.s / DANGLES;
  } else {
    const falls = Math.min(u - SLIPS, OFF.long);
    const from = { f: OFF.f + OFF.v.f * falls, s: OFF.s + OFF.v.s * falls };
    const back = ease(win(u, 7.95, 9.6));
    prey.f = mix(from.f, home.f, back);
    prey.s = mix(from.s, home.s, back);
    const w = u - LANDS;
    prey.y = w < 0 ? OFF.y - ON + OFF.v.y * falls - (FALLS / 2) * falls * falls : home.y - 0.062 * Math.exp(-3.8 * w) * Math.sin(10.5 * w);
    // (it turns over once on its way down, and rocks when it has fallen in)
    const still = 1 - ease(falls / OFF.long);
    leans.f = OFF.leans.f * still;
    leans.s = w < 0 ? OFF.leans.s * still + Math.PI * (1 - still) : 0.42 * Math.exp(-2.4 * w) * Math.sin(8.5 * w);
  }
  // (not to be seen: which end of it is up is all the same)
  a.look = HEEDS(u) * k;
  a.crane = CRANES(u) * k;
  a.gaze = Math.max(-0.26, Math.min(0.42, Math.atan2(prey.y - EYES.y, Math.max(0.3, prey.f - EYES.f)) * 0.62));

  // on its way back to only sitting there, all of it goes to where it is then
  hook.f = mix(REST.f, hook.f, k);
  hook.y = mix(RIG.level - DEEP, hook.y, k);
  hook.s *= k;
  prey.f = mix(home.f, prey.f, k);
  prey.y = mix(home.y, prey.y, k);
  prey.s = mix(home.s, prey.s, k);
  leans.f *= k;
  leans.s *= k;
  a.long = mix(1, a.long, k);
  // the line is loose where there is more of it than the way is long
  const way = Math.hypot(a.tip.f - hook.f, a.tip.y - hook.y);
  const free = ease(win(u, OUT, OUT + 0.1)) * (1 - ease(win(u, 8.5, 9))) * k;
  a.slack = 0.02 * (1 - ease(win(u, NIBBLES - 0.1, NIBBLES + 0.1)) * (1 - ease(win(u, 9.2, 9.7))) * k) + free * Math.min(0.16, Math.sqrt((3 / 8) * way * Math.max(0, DANGLES - way)));
  return a;
}
