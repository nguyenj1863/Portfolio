import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRAIN, GRAIN_SPAN, grainPoints, grainVolume } from '../src/lib/stage/stipple/grain.ts';

const gap = (d) => (d > GRAIN_SPAN / 2 ? GRAIN_SPAN - d : d);

test('dots keep their distance, however many of them there are', () => {
  const p = grainPoints();
  const n = p.length / 3;
  assert.ok(n > 2000 && n < 4000, `${n} dots`);
  /** the smallest distance among the first `m`, with the block repeating */
  const nearest = (m) => {
    let best = Infinity;
    for (let i = 0; i < m; i++)
      for (let j = 0; j < i; j++) best = Math.min(best, Math.hypot(...[0, 1, 2].map((k) => gap(Math.abs(p[i * 3 + k] - p[j * 3 + k])))));
    return best;
  };
  // the few of a light shade are far apart, and they come closer the more there are
  const [few, more, all] = [60, 400, n].map(nearest);
  assert.ok(few >= 2.4, `a light shade: ${few}`);
  assert.ok(more >= 1.55, `a deeper one: ${more}`);
  assert.ok(all >= 0.89, `all of them: ${all}`);
});

test('a shade of 30% is 30% ink', () => {
  const v = grainVolume();
  assert.equal(v.length, GRAIN ** 3);
  for (const shade of [0.05, 0.15, 0.3, 0.5, 0.75, 0.95]) {
    let ink = 0;
    for (const x of v) if (x / 255 <= shade) ink++;
    assert.ok(Math.abs(ink / v.length - shade) < 0.012, `${shade}: ${(ink / v.length).toFixed(3)}`);
  }
});

test('the block repeats without a seam', () => {
  const n = GRAIN;
  const v = grainVolume();
  const at = (x, y, z) => v[(z * n + y) * n + x];
  // neighbours across the edge differ no more than neighbours inside
  let across = 0;
  let inside = 0;
  for (let j = 0; j < n; j++)
    for (let k = 0; k < n; k++) {
      across += Math.abs(at(n - 1, j, k) - at(0, j, k)) + Math.abs(at(j, n - 1, k) - at(j, 0, k)) + Math.abs(at(j, k, n - 1) - at(j, k, 0));
      inside += Math.abs(at(31, j, k) - at(32, j, k)) + Math.abs(at(j, 31, k) - at(j, 32, k)) + Math.abs(at(j, k, 31) - at(j, k, 32));
    }
  assert.ok(Math.abs(across / inside - 1) < 0.12, `${(across / inside).toFixed(3)}`);
});
