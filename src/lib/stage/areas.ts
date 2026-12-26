/**
 * The room each technology piece has to itself beside a sculpture, and how it
 * moves about in it.
 *
 * None of them stands still: each goes round on a small, slow orbit of its
 * own. So that none ever reaches another one, the sculpture, the title or the
 * words, the space is shared out before (anew for every window): every area
 * grows on all four sides, a little at a time and all of them in turn, until
 * it meets something or is as large as it may be. What it can't have on one
 * side it takes on the other.
 *
 * Pure and framework-free (tested in tests/areas.test.mjs).
 */

/** a piece at the place that was picked for it: its middle, and half its size with the air it needs */
export interface Piece {
  x: number;
  y: number;
  hw: number;
  hh: number;
}

/** where the middle of a piece may be */
export interface Area {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const SIDES = [
  ['x0', -1],
  ['x1', 1],
  ['y1', 1],
  ['y0', -1],
] as const;

/** the piece's own size included */
const box = (p: Piece, a: Area): Area => ({ x0: a.x0 - p.hw, x1: a.x1 + p.hw, y0: a.y0 - p.hh, y1: a.y1 + p.hh });
const apart = (a: Area, b: Area) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;

/**
 * `most`: how far to either side of the middle of its area, and above and
 * below it. `free`: whether nothing is in the way there, for a box with the
 * `i`th piece's size in it. All lengths in the same unit.
 */
export function shareOut(pieces: readonly Piece[], step: number, most: { x: number; y: number }, free: (box: Area, i: number) => boolean): Area[] {
  const areas = pieces.map((p): Area => ({ x0: p.x, x1: p.x, y0: p.y, y1: p.y }));
  const rounds = 2 * Math.ceil(Math.max(most.x, most.y) / step);
  for (let r = 1; r <= rounds; r++)
    pieces.forEach((p, i) => {
      for (const [side, way] of SIDES) {
        const flat = side === 'x0' || side === 'x1';
        const a = areas[i];
        const left = 2 * (flat ? most.x : most.y) - (flat ? a.x1 - a.x0 : a.y1 - a.y0);
        if (left < 1e-9) continue;
        const next = { ...a, [side]: a[side] + way * Math.min(step, left) };
        const all = box(p, next);
        if (areas.every((b, j) => j === i || apart(all, box(pieces[j], b))) && free(all, i)) areas[i] = next;
      }
    });
  return areas;
}

/** where a piece is on its orbit: across and up its area and towards the viewer, and how it is turned by that (all -1..1) */
export interface Drift {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

/** the `i`th piece after `t` seconds: each at its own pace, half of them the other way round, none in step with another */
export function drift(i: number, t: number, out: Drift): Drift {
  const way = i % 2 ? -1 : 1;
  const pace = 0.44 + ((i * 3) % 5) * 0.045;
  const phase = i * 2.39996 + 0.7;
  const a = way * pace * t + phase;
  // the orbit, and a slower to and fro in it, so that no round is quite like the last
  const b = pace * 0.37 * t + phase * 1.7;
  const c = pace * 0.29 * t + phase * 2.3;
  out.x = 0.8 * Math.cos(a) + 0.2 * Math.sin(b);
  out.y = 0.78 * Math.sin(a) + 0.22 * Math.sin(c);
  out.z = Math.sin(a + 0.9);
  // it turns into the way it is going
  out.yaw = -way * Math.sin(a) * 0.8 + 0.2 * Math.sin(c + 1);
  out.pitch = Math.cos(a + 0.6) * 0.7 + 0.3 * Math.sin(b + 2);
  out.roll = way * Math.cos(a - 0.4) * 0.7 + 0.3 * Math.sin(b);
  return out;
}
