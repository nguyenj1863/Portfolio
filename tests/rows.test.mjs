import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakRows } from '../src/lib/stage/rows.ts';

const row = (w, size, gap) => w.reduce((s, x) => s + x * size, 0) + gap * (w.length - 1);
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test('labels that fit stand in one row, as large as they should be', () => {
  assert.deepEqual(breakRows([50, 60, 40], 400, 10, 1.2, 0.86), { size: 1.2, first: 3 });
});

test('one row is worth being a little smaller for', () => {
  const w = [100, 100, 100];
  // at 1.2 they would need 380
  const { size, first } = breakRows(w, 360, 10, 1.2, 0.86);
  assert.equal(first, 3);
  near(row(w, size, 10), 360);
  assert.ok(size < 1.2 && size >= 1.2 * 0.86);
});

test('but not much smaller: then there are two, cut where the longer one is shortest', () => {
  const w = [100, 70, 60, 60, 90, 100, 70];
  const { size, first } = breakRows(w, 366, 9, 1.3, 0.86);
  assert.equal(first, 4);
  assert.ok(row(w.slice(0, first), size, 9) <= 366 + 1e-9 && row(w.slice(first), size, 9) <= 366 + 1e-9);
  assert.ok(size > 1.15 && size <= 1.3);
});

test('some never break, however small that makes them', () => {
  const w = [62, 62, 62, 62, 62];
  const { size, first } = breakRows(w, 250, 9, 1.3, 0);
  assert.equal(first, 5);
  near(row(w, size, 9), 250);
});

test('nothing fits worse than the width there is', () => {
  for (let wide = 200; wide < 900; wide += 37)
    for (const w of [[80], [90, 40], [70, 80, 90, 100], [40, 120, 60, 80, 50, 90, 100, 30]]) {
      const { size, first } = breakRows(w, wide, 9, 1.3, 0.86);
      assert.ok(size > 0 && size <= 1.3 && first >= 1 && first <= w.length);
      for (const r of [w.slice(0, first), w.slice(first)]) if (r.length) assert.ok(row(r, size, 9) <= wide + 1e-9);
    }
});
