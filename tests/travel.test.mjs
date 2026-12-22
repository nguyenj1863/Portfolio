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

test('one stop takes two thirds to four fifths of a second, the whole site about a second and a half at most', () => {
  assert.ok(journeyTime(1) >= 0.65 && journeyTime(1) <= 0.85);
  assert.ok(journeyTime(5) >= 1 && journeyTime(5) <= 1.4);
  assert.ok(journeyTime(9) >= 1 && journeyTime(9) <= 1.4);
});

test('a journey ends exactly on its stop, at rest, without passing it', () => {
  const tr = new Travel(9);
  tr.to(1);
  const xs = settle(tr);
  assert.equal(tr.x, 1);
  assert.equal(tr.v, 0);
  assert.ok(Math.max(...xs) <= 1 + 1e-9);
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
  assert.ok(at.get(4) - at.get(3) > 0.07);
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

test('a pull leans the row a little, resists, and springs back within half a second', () => {
  const tr = new Travel(9, 3);
  let far = 0;
  for (let k = 0; k < 40; k++) {
    tr.lean(1);
    tr.update(1 / 60);
    far = Math.max(far, tr.x - 3);
  }
  assert.ok(far > 0.1 && far < 0.2, `leaned ${far}`);
  tr.lean(0);
  for (let k = 0; k < 27; k++) tr.update(1 / 60);
  assert.ok(Math.abs(tr.x - 3) < 0.02, `after 450 ms it is ${tr.x - 3} away`);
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
