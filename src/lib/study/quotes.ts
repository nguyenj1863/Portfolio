/**
 * Is a quote really in the text? Case, punctuation and spacing don't matter.
 * A long quote may differ in a word or two: most of its runs of four words
 * still have to be there.
 */
const words = (t: string) => t.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const RUN = 4;
const ENOUGH = 0.7;

/** where the quote is in the source (character range), or null when it isn't there word for word */
export function find(quote: string, source: string): [from: number, to: number] | null {
  const q = words(quote);
  if (q.length < RUN) return null;
  const at = [...source.matchAll(/[\p{L}\p{N}]+/gu)];
  for (let i = 0; i + q.length <= at.length; i++) {
    if (!q.every((w, k) => at[i + k][0].toLowerCase() === w)) continue;
    const last = at[i + q.length - 1];
    return [at[i].index, last.index + last[0].length];
  }
  return null;
}

export function quoted(quote: string, source: string): boolean {
  if (find(quote, source)) return true;
  const q = words(quote);
  const s = words(source);
  if (q.length < RUN + 2) return false;
  const runs = (w: string[]) => w.slice(RUN - 1).map((_, i) => w.slice(i, i + RUN).join(' '));
  const known = new Set(runs(s));
  const all = runs(q);
  return all.filter((r) => known.has(r)).length >= all.length * ENOUGH;
}
