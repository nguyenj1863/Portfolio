import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareOut, drift } from '../src/lib/stage/areas.ts';
import { SWEEPS } from '../src/lib/stage/sweeps.ts';
import { ENTRIES } from '../src/content/stops.ts';

const swept = (p, a) => ({ x0: a.x0 - p.hw, x1: a.x1 + p.hw, y0: a.y0 - p.hh, y1: a.y1 + p.hh });
const clash = (a, b) => a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9;

test('with nothing in the way everybody gets as much as they may have', () => {
  const [a] = shareOut([{ x: 0, y: 0, hw: 50, hh: 16 }], 1, { x: 16, y: 9 }, () => true);
  assert.deepEqual(a, { x0: -16, x1: 16, y0: -9, y1: 9 });
});

test('no area with its piece in it reaches another, whatever they are doing in it', () => {
  // crowded: five pieces in a space that hardly holds them
  const pieces = [
    { x: 0, y: 0, hw: 50, hh: 16 },
    { x: 104, y: 6, hw: 50, hh: 16 },
    { x: 20, y: 40, hw: 44, hh: 16 },
    { x: 125, y: 44, hw: 55, hh: 16 },
    { x: 60, y: -36, hw: 70, hh: 16 },
  ];
  const areas = shareOut(pieces, 1, { x: 18, y: 10 }, () => true);
  for (let i = 0; i < pieces.length; i++) for (let j = 0; j < i; j++) assert.ok(!clash(swept(pieces[i], areas[i]), swept(pieces[j], areas[j])), `${j} and ${i}`);
  // and all of them still have somewhere to go
  for (const a of areas) assert.ok(a.x1 - a.x0 + a.y1 - a.y0 > 4, JSON.stringify(a));
});

test('it grows away from what is in the way', () => {
  // the sculpture begins 6 to the right of the piece's edge
  const wall = 56;
  const [a] = shareOut([{ x: 0, y: 0, hw: 50, hh: 16 }], 1, { x: 16, y: 9 }, (b) => b.x1 <= wall);
  assert.equal(a.x1, 6);
  // and what it can't have there it has on the other side
  assert.equal(a.x0, -26);
});

test('one that stands in the way already is not moved into it any further', () => {
  const [a] = shareOut([{ x: 0, y: 0, hw: 50, hh: 16 }], 1, { x: 16, y: 9 }, () => false);
  assert.deepEqual(a, { x0: 0, x1: 0, y0: 0, y1: 0 });
});

test('the orbits stay inside their areas, never stop, and never go in step', () => {
  const o = {};
  const track = (i) => Array.from({ length: 6000 }, (_, k) => ({ ...drift(i, k / 20, o) }));
  const all = [0, 1, 2, 3, 4, 5].map(track);
  for (const [i, way] of all.entries()) {
    for (const p of way) for (const v of Object.values(p)) assert.ok(Math.abs(v) <= 1 + 1e-9);
    // it uses most of its area, and goes all the way round in it
    for (const k of ['x', 'y']) assert.ok(Math.max(...way.map((p) => p[k])) > 0.8 && Math.min(...way.map((p) => p[k])) < -0.8, `${i} ${k}`);
    // no standing still: over any second it gets somewhere
    for (let k = 20; k < way.length; k += 20) assert.ok(Math.hypot(way[k].x - way[k - 20].x, way[k].y - way[k - 20].y) > 0.1, `${i} at ${k / 20}`);
  }
  // up and down together all the time would be bouncing in step
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < i; j++) {
      const same = all[i].reduce((n, p, k) => n + p.y * all[j][k].y, 0) / Math.sqrt(all[i].reduce((n, p) => n + p.y ** 2, 0) * all[j].reduce((n, p) => n + p.y ** 2, 0));
      assert.ok(Math.abs(same) < 0.7, `${j} and ${i}: ${same.toFixed(2)}`);
    }
});

test('every piece has a place of its own, and nothing that moves later comes by there', () => {
  for (const e of ENTRIES) {
    if (!e.tech?.length) continue;
    assert.equal(e.spots?.length, e.tech.length, `${e.id}: a place for each of its technologies`);
    // (a narrow one, with its contacts and a little air)
    const [hw, hh] = [0.15, 0.09];
    e.spots.forEach(({ at: [x, y] }, i) => {
      for (const [x0, x1, y0, y1] of SWEEPS[e.scene] ?? [])
        assert.ok(x + hw <= x0 || x - hw >= x1 || y + hh <= y0 || y - hh >= y1, `${e.id}: ${e.tech[i]} at ${x}, ${y} is in the way of ${[x0, x1, y0, y1]}`);
      e.spots.slice(0, i).forEach(({ at: [u, v] }, j) => assert.ok(Math.abs(u - x) > 2 * hw || Math.abs(v - y) > 2 * hh, `${e.id}: ${e.tech[i]} and ${e.tech[j]}`));
    });
  }
});
