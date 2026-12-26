/**
 * Optical spacing for the letters on the platform. A letter takes the room of
 * its widest part, and open shapes then leave a hole beside them: an L next to
 * a Y, an A next to a T. So each glyph comes with its outline, measured when
 * the models are packed (scripts/optimize-models.mjs): how far it stays behind
 * its own left and right edge, in bands from the foot up, in cap heights.
 */
export interface Outline {
  readonly left: readonly number[];
  readonly right: readonly number[];
}

/** the outline of a letter that is cut this much narrower */
export const narrowed = (o: Outline | undefined, cut: number): Outline | undefined =>
  o && cut !== 1 ? { left: o.left.map((x) => x * cut), right: o.right.map((x) => x * cut) } : o;

/** a hollow deeper than this doesn't look any emptier */
const DEEP = 0.25;
/** how much of the emptiness is taken away, and how much of the room they have may be used for that */
const TAKE = 0.75;
const USE = 0.8;

/** how far a place is outside a convex outline (x0, y0, x1, y1, … anticlockwise); 0 within it */
export function outside(hull: readonly number[], x: number, y: number) {
  const n = hull.length;
  let within = true;
  let near = Infinity;
  for (let i = 0; i < n; i += 2) {
    const [x0, y0] = [hull[i], hull[i + 1]];
    const [ex, ey] = [hull[(i + 2) % n] - x0, hull[(i + 3) % n] - y0];
    const [dx, dy] = [x - x0, y - y0];
    if (ex * dy - ey * dx < 0) within = false;
    const k = Math.max(0, Math.min(1, (dx * ex + dy * ey) / (ex * ex + ey * ey || 1)));
    near = Math.min(near, Math.hypot(dx - ex * k, dy - ey * k));
  }
  return within ? 0 : near;
}

/** how much closer two letters stand than their widths alone would have them (cap heights) */
export function tuck(a?: Outline, b?: Outline) {
  const n = a?.right.length;
  if (!n || b?.left.length !== n) return 0;
  let empty = 0;
  let room = Infinity;
  for (let i = 0; i < n; i++) {
    empty += Math.min(DEEP, a.right[i] + b.left[i]) / n;
    // a band up and down as well: corners pass each other at a slant
    for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) room = Math.min(room, a.right[i] + b.left[j]);
  }
  return Math.max(0, Math.min(TAKE * empty, USE * room));
}

/**
 * How far a letter can tilt toward its neighbour before the two would touch
 * (rad). `other` is how far the neighbour stays behind its own edge, `mine`
 * how far this one does, band by band from the foot up; `gap` lies between the
 * edges, `w` is this one's width and `pivot` where its foot turns, measured
 * from its middle away from the neighbour (all in cap heights).
 */
export function clearance(other: readonly number[], mine: readonly number[], gap: number, w: number, pivot: number) {
  const n = mine.length;
  const arm = w / 2 + pivot;
  let a = 0;
  for (; a < 0.2; a += 0.005) {
    const c = Math.cos(a + 0.005);
    const s = Math.sin(a + 0.005);
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) / n;
      const x = arm - mine[i];
      // where this band of the edge is now, seen from the pivot
      const at = x * c + y * s;
      const up = -x * s + y * c;
      const j = Math.max(0, Math.min(n - 1, Math.floor(up * n)));
      if (at > arm + gap + other[j] - 0.012) return a;
    }
  }
  return a;
}
