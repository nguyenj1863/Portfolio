import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Travel, journeyTime } from '../src/lib/stage/travel.ts';

/** run until it rests; returns the positions seen */
function settle(tr, dt = 1 / 60, max = 6) {
  const xs = [];
  for (let t = 0; t < max; t += dt) {
    tr.update(dt);
    xs.push(tr.x);
    if (tr.still) break;
  }
  return xs;
}

test('one stop takes 550 to 750 ms, a distant one 850 to 1,150', () => {
  assert.ok(journeyTime(1) >= 0.55 && journeyTime(1) <= 0.75);
  for (let d = 2; d <= 9; d++) assert.ok(journeyTime(d) >= 0.85 && journeyTime(d) <= 1.15, `${d} stops: ${journeyTime(d)}`);
});

test('a journey ends exactly on its stop, at rest, without passing it', () => {
  const tr = new Travel(9);
  for (const to of [1, 2, 9, 4, 0]) {
    const from = tr.x;
    tr.to(to);
    const xs = settle(tr);
    assert.equal(tr.x, to);
    assert.equal(tr.v, 0);
    assert.ok(Math.max(...xs) <= Math.max(from, to) + 1e-9 && Math.min(...xs) >= Math.min(from, to) - 1e-9, `${from} to ${to}`);
  }
});

test('it answers in the first frames', () => {
  const tr = new Travel(9);
  tr.to(1);
  for (let k = 0; k < 6; k++) tr.update(1 / 60);
  assert.ok(tr.x > 0.03, `after 100 ms it is at ${tr.x}`);
});

test('a distant journey passes every stop between, slow at both ends and quick in the middle', () => {
  const tr = new Travel(9);
  tr.to(6);
  const dt = 1 / 240;
  const at = new Map();
  const speeds = [];
  let t = 0;
  while (!tr.still) {
    tr.update(dt);
    t += dt;
    speeds.push(tr.v);
    for (let i = 1; i < 6; i++) if (tr.x >= i && !at.has(i)) at.set(i, t);
  }
  assert.equal(at.size, 5);
  const peak = Math.max(...speeds);
  assert.ok(speeds.indexOf(peak) > speeds.length * 0.3 && speeds.indexOf(peak) < speeds.length * 0.7);
  // each of them is on stage long enough to be seen
  assert.ok(at.get(4) - at.get(3) > 0.07, `${at.get(4) - at.get(3)}`);
});

test('a new destination takes over smoothly: position, speed and acceleration carry on', () => {
  for (const turn of [0, 2, 5]) {
    const tr = new Travel(9);
    tr.to(1);
    const dt = 1 / 1000;
    for (let k = 0; k < 300; k++) tr.update(dt);
    const { x, v } = tr;
    tr.to(turn);
    tr.update(dt);
    assert.ok(Math.abs(tr.x - x) < 0.01, 'no jump');
    assert.ok(Math.abs(tr.v - v) < 0.06, `no jolt: ${v} to ${tr.v}`);
    settle(tr);
    assert.equal(tr.x, turn);
  }
});

test('a pull leans the row a little, resists, and is back in 180 to 300 ms', () => {
  const tr = new Travel(9, 3);
  let far = 0;
  for (let k = 0; k < 40; k++) {
    tr.lean(1);
    tr.update(1 / 60);
    far = Math.max(far, tr.x - 3);
  }
  assert.ok(far > 0.1 && far < 0.2, `leaned ${far}`);
  tr.lean(0);
  // a pixel or two of the window is 0.0015 of a stop: back means less than a twentieth of the way it had leaned, for good
  let back = 0;
  for (let t = 1; t <= 600; t++) {
    tr.update(1 / 1000);
    if (Math.abs(tr.x - 3) > far * 0.05) back = t;
  }
  assert.ok(back >= 180 && back <= 300, `it took ${back} ms`);
  settle(tr);
  assert.equal(tr.x, 3);
  assert.equal(tr.at, 3);
});

test('at either end there is little to pull', () => {
  for (const [at, k] of [[0, -1], [9, 1]]) {
    const tr = new Travel(9, at);
    for (let n = 0; n < 60; n++) {
      tr.lean(k);
      tr.update(1 / 60);
    }
    assert.ok(Math.abs(tr.x - at) < 0.06);
    tr.to(at + k);
    settle(tr);
    assert.equal(tr.x, at);
  }
});

test('a pull that becomes a step carries on from where the hand had it', () => {
  const tr = new Travel(9, 2);
  for (let k = 0; k < 12; k++) {
    tr.lean(0.9);
    tr.update(1 / 60);
  }
  const x = tr.x;
  tr.to(3);
  tr.update(1 / 240);
  assert.ok(Math.abs(tr.x - x) < 0.02);
  settle(tr);
  assert.equal(tr.x, 3);
});

test('the same pull and journey at 30 and at 120 frames a second', () => {
  const run = (fps) => {
    const tr = new Travel(9);
    tr.to(4);
    for (let k = 0; k < fps * 0.6; k++) tr.update(1 / fps);
    return tr.x;
  };
  assert.ok(Math.abs(run(30) - run(120)) < 1e-6);
});
