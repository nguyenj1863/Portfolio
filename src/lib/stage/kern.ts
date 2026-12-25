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

/** a hollow deeper than this doesn't look any emptier */
const DEEP = 0.25;
/** how much of the emptiness is taken away, and how much of the room they have may be used for that */
const TAKE = 0.75;
const USE = 0.8;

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
