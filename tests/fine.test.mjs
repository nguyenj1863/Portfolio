import test from 'node:test';
import assert from 'node:assert/strict';
import { Bench, refine } from '../src/lib/stage/fine.ts';

const ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const all = (it) => {
  let step = it.next();
  let rests = 0;
  while (!step.done) {
    rests++;
    step = it.next();
  }
  return { fine: step.value, rests };
};
const place = (f, i) => [...f.points[0].of.subarray(i * 3, i * 3 + 3)];
const minus = (a, b) => a.map((v, k) => v - b[k]);
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const triangles = (f) => Array.from({ length: f.index.length / 3 }, (_, i) => [...f.index.subarray(i * 3, i * 3 + 3)]);
const normal = (f, [a, b, c]) => cross(minus(place(f, b), place(f, a)), minus(place(f, c), place(f, a)));
/** every side with the triangles that have it */
const sides = (f) => {
  const m = new Map();
  for (const t of triangles(f)) for (let i = 0; i < 3; i++) {
    const [a, b] = [t[i], t[(i + 1) % 3]].sort((x, y) => x - y);
    m.set(`${a} ${b}`, (m.get(`${a} ${b}`) ?? 0) + 1);
  }
  return m;
};

/** a box of 2 x 1 x 0.3 with eight corners: closed, so every side has two triangles */
const BOX = new Float32Array([0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 1, 0, 0, 0, 0.3, 2, 0, 0.3, 2, 1, 0.3, 0, 1, 0.3]);
const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 3, 0, 4, 3, 4, 7];

test('a surface gets so many points that no side is longer than it may be, and stays closed', () => {
  const { fine } = all(refine([{ size: 3, of: BOX }], FACES, ONE, 0.1));
  for (const t of triangles(fine)) for (let i = 0; i < 3; i++) assert.ok(Math.hypot(...minus(place(fine, t[i]), place(fine, t[(i + 1) % 3]))) <= 0.1 + 1e-6);
  for (const [, n] of sides(fine)) assert.equal(n, 2);
});

test('at rest it is the same surface: as large as before, and facing the same way', () => {
  const { fine } = all(refine([{ size: 3, of: BOX }], FACES, ONE, 0.07));
  const list = triangles(fine).map((t) => normal(fine, t));
  const area = list.reduce((s, n) => s + Math.hypot(...n) / 2, 0);
  assert.ok(Math.abs(area - 2 * (2 * 1 + 2 * 0.3 + 1 * 0.3)) < 1e-5, `${area}`);
  // six sides of a box: every triangle looks along one axis, outward
  for (const [i, t] of triangles(fine).entries()) {
    const n = list[i].map((v) => v / Math.hypot(...list[i]));
    assert.ok(n.some((v) => Math.abs(Math.abs(v) - 1) < 1e-5));
    const out = minus(t.map((p) => place(fine, p)).reduce((a, b) => a.map((v, k) => v + b[k] / 3), [0, 0, 0]), [1, 0.5, 0.15]);
    assert.ok(n.reduce((s, v, k) => s + v * out[k], 0) > 0);
  }
});

test('what belongs to the points is halfway where the new ones are, and says between which two they lie', () => {
  const of = BOX.slice();
  // anything that grows evenly over the box
  const at = Float32Array.from({ length: 16 }, (_, i) => of[Math.floor(i / 2) * 3] * (i % 2 ? 3 : 1) + of[Math.floor(i / 2) * 3 + 1]);
  const { fine } = all(refine([{ size: 3, of }, { size: 2, of: at }], FACES, ONE, 0.2));
  const count = fine.points[0].of.length / 3;
  assert.equal(fine.points[1].of.length, count * 2);
  for (let i = 0; i < count; i++) {
    const [x, y] = place(fine, i);
    assert.ok(Math.abs(fine.points[1].of[i * 2] - (x + y)) < 1e-5 && Math.abs(fine.points[1].of[i * 2 + 1] - (3 * x + y)) < 1e-5);
  }
  assert.equal(fine.parents.length, (count - 8) * 2);
  for (let i = 8; i < count; i++) {
    const [a, b] = fine.parents.subarray((i - 8) * 2, (i - 8) * 2 + 2);
    assert.ok(a < i && b < i, 'made of points that were there before it');
    assert.ok(Math.hypot(...minus(place(fine, i), place(fine, a).map((v, k) => (v + place(fine, b)[k]) / 2))) < 1e-6);
  }
  // the old ones are untouched
  assert.deepEqual([...fine.points[0].of.subarray(0, 24)], [...of]);
});

test('how large it stands in the room counts, not how large it is made', () => {
  const tiny = [0.01, 0, 0, 0, 0.01, 0, 0, 0, 0.01];
  assert.equal(all(refine([{ size: 3, of: BOX }], FACES, tiny, 0.1)).fine, null);
  const long = [10, 0, 0, 0, 0.01, 0, 0, 0, 0.01];
  const { fine } = all(refine([{ size: 3, of: BOX }], FACES, long, 1));
  for (const t of triangles(fine)) for (let i = 0; i < 3; i++) assert.ok(Math.abs(place(fine, t[i])[0] - place(fine, t[(i + 1) % 3])[0]) * 10 <= 1.01);
});

test('one bench does for one surface after the other, larger or smaller: nothing of the last one is left on it', () => {
  const bench = new Bench();
  const of = Float32Array.from({ length: 16 }, (_, i) => i / 7);
  const box = [[{ size: 3, of: BOX }, { size: 2, of }], FACES, ONE];
  const flat = [[{ size: 3, of: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) }], null, ONE];
  for (const [[points, index, form], most] of [[box, 0.03], [flat, 0.1], [box, 0.2], [flat, 5], [flat, 0.02], [box, 0.05]]) {
    const shared = all(refine(points, index, form, most, bench)).fine;
    const own = all(refine(points, index, form, most)).fine;
    assert.deepEqual(shared, own);
  }
  // and what came out of it is nobody else's
  const first = all(refine(...box, 0.2, bench)).fine;
  const was = [...first.index];
  all(refine(...box, 0.03, bench));
  assert.deepEqual([...first.index], was);
});

test('triangles without a list of corners work too, and long work lets a frame pass', () => {
  const loose = new Float32Array(FACES.flatMap((i) => [...BOX.subarray(i * 3, i * 3 + 3)]));
  const { fine, rests } = all(refine([{ size: 3, of: loose }], null, ONE, 0.03));
  assert.ok(rests > 0);
  const area = triangles(fine).reduce((s, t) => s + Math.hypot(...normal(fine, t)) / 2, 0);
  assert.ok(Math.abs(area - 5.8) < 1e-4, `${area}`);
});
