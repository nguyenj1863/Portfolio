import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, Line, STEPS } from '../src/lib/stage/scenes/kal.line.ts';

const run = (l, s, each) => {
  for (let t = 0; t < s; t += 1 / 60) {
    l.step(1 / 60);
    each?.(l);
  }
};
const LONG = Object.values(STEPS).reduce((a, b) => a + b, 0);

test('one piece goes through every step, in order, and is counted once', () => {
  const l = new Line();
  const seen = [];
  l.onStep = (a) => seen.push(a.step);
  assert.ok(l.send('battery'));
  run(l, LONG + 0.2);
  assert.deepEqual(seen, Object.keys(STEPS));
  assert.deepEqual(l.count, { plastic: 0, other: 1 });
  assert.equal(l.last.id, 'battery');
  run(l, 2);
  assert.equal(l.piece('battery').place, 'tray', 'it can go again');
});

test('the dashboard never names anything but the piece under the camera', () => {
  // everything a visitor can do, as fast as they like
  const l = new Line();
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let held = null;
  let sorted = 0;
  l.onSorted = (kind) => {
    sorted++;
    assert.equal(l.reading.kind, kind, 'the piece that was sorted is the one that is shown');
  };
  const check = () => {
    const { kind, state } = l.reading;
    const a = l.active;
    if (a) {
      const on = Object.keys(STEPS).indexOf(a.step);
      if (on < 2) assert.deepEqual([kind, state], [null, 'waiting'], 'nothing is under the camera yet, and the last verdict is gone');
      else assert.equal(kind, a.piece.kind);
      assert.equal(state === 'known', on >= 4);
      assert.equal(l.goal, on >= 4 ? (a.piece.kind.plastic ? 'plastic' : 'other') : null);
      assert.equal(a.piece.place, 'line');
    } else assert.equal(l.goal, null);
    assert.equal(l.pieces.filter((p) => p.place === 'line').length, a ? 1 : 0, 'one piece at a time');
    for (const p of l.pieces) assert.equal(p.place === 'next', l.queue.includes(p));
  };
  for (let i = 0; i < 60 * 120; i++) {
    const r = rnd();
    const id = KINDS[Math.floor(rnd() * 4)].id;
    if (r < 0.06) l.send(id);
    else if (r < 0.08 && !held && l.take(id)) held = id;
    else if (r < 0.12 && held) {
      l.drop(held, rnd() < 0.6);
      held = null;
    }
    l.step(rnd() < 0.02 ? 0.4 : 1 / 60);
    check();
  }
  assert.ok(sorted > 30, `${sorted} pieces`);
  assert.equal(l.count.plastic + l.count.other, sorted);
});

test('pieces that are sent together all go, one after another', () => {
  const l = new Line();
  const order = [];
  l.onSorted = (k) => order.push(k.id);
  for (const k of KINDS) l.send(k.id);
  assert.equal(l.send('cap'), false, 'it is already on its way');
  run(l, LONG * 4);
  assert.deepEqual(order, KINDS.map((k) => k.id));
  assert.deepEqual(l.count, { plastic: 2, other: 2 });
});

test('a piece put on the belt by hand is inspected like the others', () => {
  const l = new Line();
  assert.ok(l.take('screw'));
  assert.equal(l.send('screw'), false, 'it is in somebody’s hand');
  l.drop('screw', true);
  assert.equal(l.active.step, 'in');
  assert.ok(l.take('cap'));
  l.drop('cap', false);
  assert.equal(l.piece('cap').place, 'tray');
  run(l, LONG);
  assert.equal(l.last.id, 'screw');
  assert.equal(l.count.other, 1);
});
