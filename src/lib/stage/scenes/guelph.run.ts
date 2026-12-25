/**
 * One ring of Guelph's bell, as functions of the time since (s): how many
 * tickets the printer has pushed out, how many have gone over the desk, when
 * the stamp comes down, and how its crank stands.
 *
 * The tickets are one long strip. What lies between the printer and the desk
 * hangs in the air, so its length is what was printed less what was taken: it
 * can't tear, and nothing is ever stamped that hasn't been printed.
 *
 * Pure and framework-free (tested in tests/tickets.test.mjs).
 */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const win = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);

/** tickets to a ring: two, and then all at once eight more */
export const TICKETS = 10;
/** when the first two are printed, and the flood (s) */
export const PRINT = { one: [0.24, 0.54], two: [0.86, 1.12], flood: [1.62, 2.78] } as const;
/** it feels it coming */
export const DREAD = [1.2, 1.62] as const;
/** when the stamp comes down (s), once for every ticket */
export const HITS = [1.0, 1.5, 2.06, 2.44, 2.68, 2.88, 3.07, 3.26, 3.45, 3.86] as const;
/** the stamp stands open again, and everything has settled */
export const OPEN = 4.4;
export const END = 4.7;

/** tickets out of the printer: it pushes them in short pulls, and lets the flood go */
export function printed(t: number) {
  const pulls = (a: number, b: number) => {
    const n = 5;
    const u = win(t, a, b) * n;
    const i = Math.min(n - 1, Math.floor(u));
    return (i + smooth(clamp01((u - i) * 1.4))) / n;
  };
  const [a, b] = PRINT.flood;
  const u = win(t, a, b);
  return pulls(...PRINT.one) + pulls(...PRINT.two) + (TICKETS - 2) * (u < 1 ? 0.35 * u * u + 0.65 * u : 1);
}

/** how many times the stamp has come down */
export function hits(t: number) {
  let n = 0;
  while (n < HITS.length && t >= HITS[n]) n++;
  return n;
}

/** the turn of the stamp that is going on: which one, and how far (0 it has just come down, 0.5 it stands open, 1 it comes down) */
function turn(t: number): { n: number; u: number } {
  const n = hits(t);
  if (n === 0) return { n, u: 0.5 + 0.5 * win(t, HITS[0] - 0.3, HITS[0]) };
  if (n === HITS.length) return { n, u: 0.5 * smooth(win(t, HITS[n - 1] + 0.06, OPEN)) };
  // before a long pause it waits with its arm up
  const long = HITS[n] - HITS[n - 1];
  const s = t - HITS[n - 1];
  const half = Math.min(long / 2, 0.24);
  return { n, u: s < half ? (0.5 * s) / half : s > long - half ? 1 - (0.5 * (long - s)) / half : 0.5 };
}

/** tickets that have gone over the desk: the next one comes while the stamp is up */
export function taken(t: number) {
  const { n, u } = turn(t);
  if (n >= TICKETS) return n;
  if (n === 0) return smooth(win(t, HITS[0] - 0.46, HITS[0] - 0.16));
  if (u !== 0.5) {
    // during the flood it is pulled as the arm goes up and comes down
    const long = HITS[n] - HITS[n - 1];
    if (long < 0.48) return n + smooth(win(u, 0.2, 0.78));
  }
  return n + smooth(win(t, HITS[n] - 0.36, HITS[n] - 0.1));
}

/** the crank of the stamp (rad): 0 the stamp is down, half a turn open; it is quick when it comes down */
export function crank(t: number) {
  const { n, u } = turn(t);
  return 2 * Math.PI * (n + u) + 0.55 * Math.sin(2 * Math.PI * u);
}

// ---------------------------------------------------------------------------
// the crank and the arm it moves: a real linkage, seen along its axes
// ---------------------------------------------------------------------------
/** m: the arm's hinge, its short lever; the wheel (build_guelph.py has the same numbers) */
export const LINK = { hinge: { x: 0.235, y: 0.012 }, lever: 0.055, wheel: { x: 0.405, y: 0.108 }, open: (100 * Math.PI) / 180 };
const end = (a: number) => ({ x: LINK.hinge.x + LINK.lever * Math.cos(a), y: LINK.hinge.y - LINK.lever * Math.sin(a) });
const away = (p: { x: number; y: number }) => Math.hypot(p.x - LINK.wheel.x, p.y - LINK.wheel.y);
/** the crank's radius and the rod's length, so that the arm goes from closed to open and back in one turn */
export const CRANK = (away(end(LINK.open)) - away(end(0))) / 2;
export const ROD = (away(end(LINK.open)) + away(end(0))) / 2;
const FROM = Math.atan2(LINK.wheel.y - end(0).y, LINK.wheel.x - end(0).x);

/** for a crank at this angle: where its pin is, and how far the arm is open (rad) */
export function linkage(angle: number) {
  const { hinge, lever, wheel } = LINK;
  const pin = { x: wheel.x + CRANK * Math.cos(FROM + angle), y: wheel.y + CRANK * Math.sin(FROM + angle) };
  // the lever's end is a rod's length from the pin, and a lever's length from the hinge
  const dx = pin.x - hinge.x;
  const dy = pin.y - hinge.y;
  const d = Math.hypot(dx, dy);
  const c = Math.max(-1, Math.min(1, (d * d + lever * lever - ROD * ROD) / (2 * d * lever)));
  const arm = -(Math.atan2(dy, dx) - Math.acos(c));
  return { pin, end: end(arm), arm };
}
