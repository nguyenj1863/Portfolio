/**
 * Labels on a narrow screen stand in a row or two above the artwork. This says
 * how large they can be there and where the row breaks.
 *
 * Pure and framework-free (tested in tests/rows.test.mjs).
 */

const sum = (list: readonly number[]) => list.reduce((s, x) => s + x, 0);

/**
 * `widths` of the labels at size 1, `gap` between two of them, `wide` the room
 * from side to side. They are `want` large if they fit, in one row or in two.
 * One row is better, even if they have to shrink to `least` of that for it.
 * Returns their size and how many stand in the first row.
 */
export function breakRows(widths: readonly number[], wide: number, gap: number, want: number, least: number): { size: number; first: number } {
  const n = widths.length;
  /** the largest size at which these fit side by side */
  const limit = (row: readonly number[]) => (wide - gap * (row.length - 1)) / Math.max(1e-6, sum(row));
  const one = limit(widths);
  if (n < 2 || one >= want * least) return { size: Math.min(want, one), first: n };
  let size = 0;
  let first = n;
  for (let k = 1; k < n; k++) {
    const s = Math.min(limit(widths.slice(0, k)), limit(widths.slice(k)));
    if (s > size) [size, first] = [s, k];
  }
  return { size: Math.min(want, size), first };
}
