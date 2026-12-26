import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAID, STILL, T, THINGS, along, mark, pose, pull, round } from '../src/lib/stage/scenes/guelph.mend.ts';

const FRAME = 1 / 60;
const N = THINGS.length;
const over = (f) => {
  for (let t = 0; t < T.end; t += FRAME) f(t);
};
const all = (t) => THINGS.map((_, rank) => pose(rank, t));

test('one thing after the other: in broken, a signal, out put right, marked, and quiet', () => {
  const order = [T.mouth, T.signal, T.gone, T.ring, T.out, T.told, T.there, T.marked, T.calm, T.end];
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(T.leaves > T.gone && T.left < T.there, 'the last one makes room before the next one needs it');
  over((t) => {
    const p = pose(0, t);
    assert.equal(p.good, t >= T.gone, `it changes where nobody sees it (${t.toFixed(2)} s)`);
    if (p.on === 'in') assert.ok(!p.good);
    if (p.on === 'out' || p.on === 'done') assert.ok(p.good);
    if (t > T.left && mark(t) > 0) assert.equal(p.on, 'done', 'the mark comes when it is there');
    if (round(t) !== null) assert.ok(t > T.mouth, 'and the signal when it is through the glass');
  });
});

test('three to five things are to be seen, never all of them', () => {
  over((t) => {
    const seen = all(t).filter((p) => p.shown > 0.05).length;
    assert.ok(seen >= 3 && seen <= 5, `${seen} at ${t.toFixed(2)} s`);
  });
  assert.equal(all(STILL).filter((p) => p.shown > 0).length, 4);
});

test('nothing jumps: not within a round, and not from one to the next', () => {
  for (let rank = 0; rank < N; rank++) {
    let last = pose(rank, 0);
    over((t) => {
      const p = pose(rank, t);
      if (p.on === last.on && p.on !== 'away') {
        assert.ok(Math.abs(p.u - last.u) < 0.035, `${rank} at ${t.toFixed(2)} s`);
        assert.ok(Math.abs(p.shown - last.shown) < 0.03);
      }
      last = p;
    });
    // whoever was next is seen to now
    const [end, start] = [pose(rank, T.end), pose((rank + N - 1) % N, 0)];
    // (what is away becomes what it was where nobody sees it)
    if (end.on === 'away') assert.equal(start.on, 'away');
    else if (rank === 1) assert.deepEqual([end.on, end.u, start.on, start.u], ['wait', 0, 'in', 0]);
    else assert.deepEqual(end, start);
  }
});

test('the ways join: it starts out from the first place in the line, and ends where it rests', () => {
  assert.equal(pose(0, 0).u, 0);
  assert.ok(pose(0, T.gone - 1e-6).u > 0.999);
  assert.ok(pose(0, T.out).u < 1e-6);
  assert.ok(pose(0, T.there - 1e-6).u > 0.999);
});

test('there is quiet: for nearly half of the time nothing moves by itself', () => {
  assert.ok(T.end - T.calm >= 5.5);
  const first = JSON.stringify(all(T.calm));
  for (let t = T.calm; t < T.end; t += FRAME) assert.equal(JSON.stringify(all(t)), first);
  assert.equal(mark(T.calm), 1);
  assert.equal(pull(T.calm), 0);
  assert.equal(round(T.calm) ?? along(T.calm), null);
  assert.ok(STILL > T.calm && STILL < T.end);
});

test('every one of them can be told', () => {
  for (const thing of THINGS) assert.ok(SAID[thing].endsWith('.') && !SAID[thing].includes('—'), thing);
});
