/**
 * Guelph's strip of tickets, in the plane it runs in (x along it, y up): out
 * of the printer, through the air, down the desk, and onto the pile, where it
 * folds at every perforation.
 *
 * What hangs in the air has a given length, so its arch is a curve that is
 * made longer until it has it. Places on the strip are counted in tickets, `m`:
 * ticket n lies between n and n + 1, and the newest one is at the printer.
 *
 * Pure and framework-free (tested in tests/tickets.test.mjs); the numbers are
 * those of build_guelph.py.
 */

/** a ticket: how wide, and how much of the strip it is (m) */
export const TICKET = { w: 0.36, l: 0.34 };
const SLOT = { x: -0.5, y: 0.522 };
const TOP = { x: 0.06, y: 0.7 };
const LOW = { x: 0.34, y: 0.42 };
const S = Math.SQRT1_2;
/** the strip lies this far over the desk */
const OVER = 0.0025;
export const SLOPE = Math.hypot(LOW.x - TOP.x, LOW.y - TOP.y);
/** the pile: from here to here, one ticket long, and how thick each of them is */
export const PILE = { a: 0.268, b: 0.268 + TICKET.l, thick: 0.009 };
/** what hangs between the printer and the desk when nothing is happening (m) */
export const HANGS = 0.665;
/** in how many pieces it is drawn: in the air, on the desk, falling, lying */
export const ROWS = { air: 76, desk: 8, fall: 28, lie: 5 };
export const COUNT = ROWS.air + 1 + ROWS.desk + ROWS.fall + ROWS.lie;

type P = { x: number; y: number };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (x: number, y: number): P => {
  const l = Math.hypot(x, y);
  return { x: x / l, y: y / l };
};
const bezier = (a: P, b: P, c: P, d: P, t: number, out: P) => {
  const s = 1 - t;
  const [k0, k1, k2, k3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  out.x = k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x;
  out.y = k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y;
  return out;
};
const Q = { x: 0, y: 0 };
const long = (a: P, b: P, c: P, d: P) => {
  let [l, x, y] = [0, a.x, a.y];
  for (let i = 1; i <= 24; i++) {
    bezier(a, b, c, d, i / 24, Q);
    l += Math.hypot(Q.x - x, Q.y - y);
    x = Q.x;
    y = Q.y;
  }
  return l;
};

/** the arch in the air for a strip of this length: the more there is, the more steeply it goes up and comes down */
export function arch(length: number): [P, P, P, P] {
  const k = Math.min(1, Math.max(0, (length - HANGS) / 0.9));
  const up = unit(lerp(0.42, 0.06, k), 1);
  const down = unit(lerp(1, 0.16, k), lerp(-0.22, -1, k));
  const a = { ...SLOT };
  const d = { x: TOP.x + OVER * S, y: TOP.y + OVER * S };
  const with_ = (h: number): [P, P, P, P] => [a, { x: a.x + up.x * h, y: a.y + up.y * h }, { x: d.x - down.x * h, y: d.y - down.y * h }, d];
  let [lo, hi] = [0.02, 2.6];
  for (let i = 0; i < 22; i++) {
    const h = (lo + hi) / 2;
    if (long(...with_(h)) < length) lo = h;
    else hi = h;
  }
  return with_((lo + hi) / 2);
}

export interface Pose {
  /** m of strip in the air */
  hangs: number;
  /** tickets that have gone over the desk */
  taken: number;
  /** where the top of the pile is (y) */
  pile: number;
  /** a wave that runs along what is in the air: how far it swings (m), where it is (turns) */
  wave: number;
  phase: number;
}

/**
 * Fills `at` with x, y and m for every row, from the printer to the pile, and
 * returns how many of them are in the air (the others don't sway).
 */
export function lay(p: Pose, at: Float32Array): number {
  let i = 0;
  const put = (x: number, y: number, m: number) => {
    at[i++] = x;
    at[i++] = y;
    at[i++] = m;
  };
  // in the middle of the desk is the middle of a ticket
  const middle = p.taken + 0.5;
  const mTop = middle + SLOPE / 2 / TICKET.l;
  const mLow = middle - SLOPE / 2 / TICKET.l;
  const [a, b, c, d] = arch(p.hangs);
  const q = { x: 0, y: 0 };
  const n = ROWS.air;
  const mSlot = mTop + p.hangs / TICKET.l;
  // (its pieces aren't all as long, so the print is laid by length)
  let [run, x, y] = [0, a.x, a.y];
  const whole = lengths(a, b, c, d);
  for (let j = 0; j <= n; j++) {
    bezier(a, b, c, d, j / n, q);
    run += Math.hypot(q.x - x, q.y - y);
    x = q.x;
    y = q.y;
    const s = j / n;
    const swing = p.wave * Math.sin(Math.PI * s) * Math.sin(2 * Math.PI * (1.6 * s - p.phase));
    // (along the normal: from where it was to where it will be)
    bezier(a, b, c, d, Math.min(1, s + 0.01), Q);
    const t = unit(Q.x - q.x || 1e-4, Q.y - q.y);
    put(x - t.y * swing, y + t.x * swing, mSlot + (mTop - mSlot) * (run / whole));
  }
  for (let j = 1; j <= ROWS.desk; j++) {
    const s = j / ROWS.desk;
    put(lerp(TOP.x, LOW.x, s) + OVER * S, lerp(TOP.y, LOW.y, s) + OVER * S, lerp(mTop, mLow, s));
  }
  // onto the pile: it lies down from one end to the other, and the next one back again
  const m = p.taken - 1;
  const ticket = Math.floor(m + 1e-6);
  const f = Math.max(0, m - ticket);
  const way = Math.abs(ticket % 2) === 1 ? 1 : -1;
  const from = way > 0 ? PILE.a : PILE.b;
  const x1 = from + way * f * TICKET.l;
  const y1 = p.pile + 0.004 + f * PILE.thick;
  const bend = Math.sin(Math.PI * f);
  const to = unit(-way * bend - 0.02, -(1 - bend) - 0.08);
  const e = { x: LOW.x + OVER * S, y: LOW.y + OVER * S };
  const h0 = 0.1 + 0.03 * bend;
  const h1 = 0.05 + 0.12 * bend;
  const b1 = { x: e.x + S * h0, y: e.y - S * h0 };
  const c1 = { x: x1 - to.x * h1, y: Math.max(y1 + 0.006, y1 - to.y * h1) };
  const d1 = { x: x1, y: y1 };
  for (let j = 1; j <= ROWS.fall; j++) {
    const s = j / ROWS.fall;
    bezier(e, b1, c1, d1, s, q);
    put(q.x, q.y, lerp(mLow, m, s));
  }
  for (let j = 1; j <= ROWS.lie; j++) {
    const s = j / ROWS.lie;
    put(lerp(x1, from, s), y1, lerp(m, ticket, s));
  }
  return ROWS.air + 1;
}

function lengths(a: P, b: P, c: P, d: P) {
  let [l, x, y] = [0, a.x, a.y];
  for (let i = 1; i <= ROWS.air; i++) {
    bezier(a, b, c, d, i / ROWS.air, Q);
    l += Math.hypot(Q.x - x, Q.y - y);
    x = Q.x;
    y = Q.y;
  }
  return l;
}
