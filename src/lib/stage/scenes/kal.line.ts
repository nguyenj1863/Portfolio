/**
 * Kal's inspection line, the last of the nine: a camera looks at every piece,
 * and what isn't plastic is blown off the belt.
 *
 * Everything follows from one number, how far the belt has run (m): which
 * pieces lie on it and where, which one is under the camera, what the display
 * beside it says, and when a piece is blown off. So what is under the camera
 * and what the display calls it can't differ, at any speed, and not when the
 * line is stopped and started either.
 *
 * Pure and framework-free (tested in tests/line.test.mjs).
 */

export type Kind = 'plastic' | 'metal';

/** m: from one piece to the next */
export const GAP = 0.084;
/** where on the belt the camera looks, and how early it begins to (m from the belt's beginning) */
export const CAMERA = 0.208;
const SEEN = 0.03;
/** where what isn't plastic is blown off, and how far the belt runs until it is in its bin */
export const PUSH = 0.238;
export const FLIGHT = 0.075;

const ORDER: readonly Kind[] = ['plastic', 'plastic', 'metal', 'plastic', 'plastic', 'plastic', 'metal'];
const round = (n: number, m: number) => ((n % m) + m) % m;

export const kindOf = (n: number): Kind => ORDER[round(n, ORDER.length)];

export interface Piece {
  /** its number: the first one is 0, those before it lay on the belt already */
  n: number;
  kind: Kind;
  /** m from the belt's beginning (beyond its end it falls) */
  at: number;
  /** 0 on the belt, up to 1 in the bin for what isn't plastic */
  off: number;
}

/** the pieces between the belt's beginning and `end`, the last one first; `out` is written over */
export function pieces(run: number, end: number, out: Piece[]): number {
  let k = 0;
  for (let n = Math.floor(run / GAP); k < out.length; n--) {
    const at = run - n * GAP;
    const kind = kindOf(n);
    const off = kind === 'metal' ? Math.max(0, (at - PUSH) / FLIGHT) : 0;
    if (off ? at > PUSH + FLIGHT + 0.03 && at > end : at > end) break;
    const p = out[k++];
    p.n = n;
    p.kind = kind;
    p.at = at;
    p.off = Math.min(1, off);
  }
  return k;
}

export interface Reading {
  /** the piece it is about */
  n: number;
  /** null while the camera is still looking */
  says: Kind | null;
}

/** what the display beside the camera says; null: there is nothing to look at */
export function reading(run: number): Reading | null {
  // the last piece that has come into the picture
  const n = Math.floor((run - CAMERA + SEEN) / GAP);
  const at = run - n * GAP;
  if (at < CAMERA) return { n, says: null };
  return at < CAMERA + GAP - SEEN - 0.006 ? { n, says: kindOf(n) } : null;
}
