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
/** after this many triangles a frame may pass */
const STEP = 1000;

/** what is needed on the way. One surface after the other can use the same: making room takes longer than it looks */
export class Bench {
  of: Float32Array[] = [];
  /** the sides that have been halved: for every point the last one it is the later end of (0: none), and from each to the one before */
  last = new Uint32Array(0);
  before = new Uint32Array(0);
  parents = new Uint32Array(0);
  out = new Uint32Array(3e4);
}

/** the same numbers (`n` of them), and room for more */
function longer<T extends Float32Array | Uint32Array>(old: T, n: number, room: number): T {
  const more = new (old.constructor as new (n: number) => T)(room);
  more.set(old.subarray(0, n));
  return more;
}

/**
 * `form`: how its own measure becomes metres (the first three columns of its
 * matrix, one after the other). It gives way now and then, so a frame can pass
 * in between (meanwhile nobody else may use its bench). Nothing to halve: null.
 */
export function* refine(points: readonly Points[], index: ArrayLike<number> | null, form: ArrayLike<number>, most: number, bench = new Bench()): Generator<void, Fine | null> {
  const count = points[0].of.length / 3;
  const corners = index ? index.length : count;
  const limit = most * most;
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = Array.from(form);
  const sizes = points.map((p) => p.size);
  let { last, before, parents, out } = bench;
  const { of } = bench;
  let n = count;
  /** room for so many points */
  let room = 0;
  const widen = (to: number) => {
    room = to;
    sizes.forEach((s, k) => {
      if (!of[k] || of[k].length < room * s) of[k] = longer(of[k] ?? points[k].of, k in of ? n * s : 0, room * s);
    });
    if (last.length < room) bench.last = last = longer(last, n, room);
    if (before.length < room - count) bench.before = before = longer(before, n - count, room - count);
    if (parents.length < (room - count) * 2) bench.parents = parents = longer(parents, (n - count) * 2, (room - count) * 2);
  };
  widen(count + 1000);
  points.forEach((p, k) => of[k].set(p.of));
  last.fill(0, 0, count);
  // what is as fine as it should be, and the triangles still to look at (three corners, how often halved)
  let m = 0;
  const stack = new Int32Array(4 * (3 * DEEP + 8));
  let top = 0;

  const long = (a: number, b: number) => {
    const p = of[0];
    const x = p[a * 3] - p[b * 3];
    const y = p[a * 3 + 1] - p[b * 3 + 1];
    const z = p[a * 3 + 2] - p[b * 3 + 2];
    const X = xx * x + yx * y + zx * z;
    const Y = xy * x + yy * y + zy * z;
    const Z = xz * x + yz * y + zz * z;
    return X * X + Y * Y + Z * Z > limit;
  };
  const middle = (p: number, q: number) => {
    const a = p < q ? p : q;
    const b = p < q ? q : p;
    for (let k = last[b]; k; k = before[k - count]) if (parents[(k - count) * 2] === a) return k;
    if (n === room) widen(room * 2);
    for (let k = 0; k < of.length; k++) {
      const s = sizes[k];
      const o = of[k];
      for (let j = 0; j < s; j++) o[n * s + j] = (o[a * s + j] + o[b * s + j]) / 2;
    }
    parents[(n - count) * 2] = a;
    parents[(n - count) * 2 + 1] = b;
    before[n - count] = last[b];
    last[b] = n;
    last[n] = 0;
    return n++;
  };
  const put = (a: number, b: number, c: number, d: number) => {
    stack[top] = a;
    stack[top + 1] = b;
    stack[top + 2] = c;
    stack[top + 3] = d;
    top += 4;
  };
  /** the side a-b is halved */
  const half = (a: number, b: number, c: number, d: number) => {
    const k = middle(a, b);
    put(a, k, c, d);
    put(k, b, c, d);
  };
  /** both sides at b are */
  const corner = (a: number, b: number, c: number, d: number) => {
    const p = middle(a, b);
    const q = middle(b, c);
    put(p, b, q, d);
    put(a, p, q, d);
    put(a, q, c, d);
  };
  /** the triangle on top: it is fine enough, or there are smaller ones in its place */
  const next = () => {
    top -= 4;
    const a = stack[top];
    const b = stack[top + 1];
    const c = stack[top + 2];
    const deep = stack[top + 3];
    const ab = deep < DEEP && long(a, b);
    const bc = deep < DEEP && long(b, c);
    const ca = deep < DEEP && long(c, a);
    const d = deep + 1;
    if (ab && bc && ca) {
      const p = middle(a, b);
      const q = middle(b, c);
      const r = middle(c, a);
      put(a, p, r, d);
      put(p, b, q, d);
      put(r, q, c, d);
      put(p, q, r, d);
    } else if (ab && bc) corner(a, b, c, d);
    else if (bc && ca) corner(b, c, a, d);
    else if (ca && ab) corner(c, a, b, d);
    else if (ab) half(a, b, c, d);
    else if (bc) half(b, c, a, d);
    else if (ca) half(c, a, b, d);
    else {
      if (m + 3 > out.length) bench.out = out = longer(out, m, out.length * 2);
      out[m++] = a;
      out[m++] = b;
      out[m++] = c;
    }
  };

  let work = 0;
  for (let i = 0; i < corners; i += 3) {
    if (index) put(index[i], index[i + 1], index[i + 2], 0);
    else put(i, i + 1, i + 2, 0);
    while (top) {
      next();
      if (++work % STEP === 0) yield;
    }
  }
  if (n === count) return null;
  return { points: sizes.map((size, k) => ({ size, of: of[k].slice(0, n * size) })), index: out.slice(0, m), parents: parents.slice(0, (n - count) * 2) };
}
