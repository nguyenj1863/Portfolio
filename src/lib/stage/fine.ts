/**
 * More points for a surface, so that it can bend.
 *
 * The wall of a machine is two triangles, however large it is. A ring that
 * runs through a sculpture (ripple.ts) moves its points, and between them that
 * wall would stay as straight as a board. So for as long as one runs, every
 * side of a triangle that is longer than `most` is halved until none is.
 *
 * Whether a side is halved depends on that side alone, so both triangles that
 * share it do the same, and nothing opens between them. The new points lie on
 * the old surface with everything halfway between their neighbours' (shade,
 * colour, place on a picture), so at rest it looks as it did.
 *
 * Pure and framework-free (tested in tests/fine.test.mjs).
 */

export interface Points {
  /** numbers to a point */
  size: number;
  /** all of them, one point after the other. The first of a surface's are its places */
  of: Float32Array;
}

export interface Fine {
  points: Points[];
  index: Uint32Array;
  /** which two points each new one lies between, in the order they were made (they come after the old ones) */
  parents: Uint32Array;
}

/** room to halve in: 2 to this many times is far smaller than anything here */
const DEEP = 12;
const EDGE = 2 ** 26;

/**
 * `form`: how its own measure becomes metres (the first three columns of its
 * matrix, one after the other). It gives way now and then, so a frame can pass
 * in between. Nothing to halve: null.
 */
export function* refine(points: readonly Points[], index: ArrayLike<number> | null, form: ArrayLike<number>, most: number): Generator<void, Fine | null> {
  const at = points[0].of;
  const count = at.length / 3;
  const corners = index ? index.length : count;
  const limit = most * most;
  let of = points.map((p) => p.of);
  let room = count;
  let n = count;
  const sizes = points.map((p) => p.size);

  const long = (a: number, b: number) => {
    const p = of[0];
    const x = p[a * 3] - p[b * 3];
    const y = p[a * 3 + 1] - p[b * 3 + 1];
    const z = p[a * 3 + 2] - p[b * 3 + 2];
    const X = form[0] * x + form[3] * y + form[6] * z;
    const Y = form[1] * x + form[4] * y + form[7] * z;
    const Z = form[2] * x + form[5] * y + form[8] * z;
    return X * X + Y * Y + Z * Z > limit;
  };
  const middles = new Map<number, number>();
  const parents: number[] = [];
  const middle = (a: number, b: number) => {
    const key = a < b ? a * EDGE + b : b * EDGE + a;
    const there = middles.get(key);
    if (there !== undefined) return there;
    if (n === room) {
      room = Math.ceil(room * 1.6) + 64;
      of = of.map((old, k) => {
        const more = new Float32Array(room * sizes[k]);
        more.set(old);
        return more;
      });
    }
    for (let k = 0; k < of.length; k++) {
      const s = sizes[k];
      const o = of[k];
      for (let j = 0; j < s; j++) o[n * s + j] = (o[a * s + j] + o[b * s + j]) / 2;
    }
    middles.set(key, n);
    parents.push(a, b);
    return n++;
  };

  const out: number[] = [];
  const stack: number[] = [];
  let halved = false;
  let work = 0;
  for (let i = 0; i < corners; i += 3) {
    stack.push(index ? index[i] : i, index ? index[i + 1] : i + 1, index ? index[i + 2] : i + 2, 0);
    while (stack.length) {
      const deep = stack.pop()!;
      const c = stack.pop()!;
      const b = stack.pop()!;
      const a = stack.pop()!;
      if (++work % 3000 === 0) yield;
      const ab = deep < DEEP && long(a, b);
      const bc = deep < DEEP && long(b, c);
      const ca = deep < DEEP && long(c, a);
      if (!ab && !bc && !ca) {
        out.push(a, b, c);
        continue;
      }
      halved = true;
      const d = deep + 1;
      if (ab && bc && ca) {
        const [p, q, r] = [middle(a, b), middle(b, c), middle(c, a)];
        stack.push(a, p, r, d, p, b, q, d, r, q, c, d, p, q, r, d);
      } else if (ab && bc) corner(a, b, c, d);
      else if (bc && ca) corner(b, c, a, d);
      else if (ca && ab) corner(c, a, b, d);
      else if (ab) half(a, b, c, d);
      else if (bc) half(b, c, a, d);
      else half(c, a, b, d);
    }
  }
  /** the side a-b is halved */
  function half(a: number, b: number, c: number, d: number) {
    const m = middle(a, b);
    stack.push(a, m, c, d, m, b, c, d);
  }
  /** both sides at b are */
  function corner(a: number, b: number, c: number, d: number) {
    const m = middle(a, b);
    const k = middle(b, c);
    stack.push(m, b, k, d, a, m, k, d, a, k, c, d);
  }
  if (!halved) return null;
  return { points: of.map((o, k) => ({ size: sizes[k], of: o.subarray(0, n * sizes[k]) })), index: Uint32Array.from(out), parents: Uint32Array.from(parents) };
}
