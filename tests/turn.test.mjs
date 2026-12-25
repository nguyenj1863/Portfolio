import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Turn, REST } from '../src/lib/stage/turn.ts';

const run = (t, s, dt = 1 / 60) => {
  for (let k = 0; k < s; k += dt) t.update(dt);
};

test('a flick runs on, slows down, rests, and comes back to the front', () => {
  const t = new Turn();
  t.hold();
  t.move(0.8, 0);
  t.release(5);
  run(t, 0.3);
  const early = t.yaw;
  assert.ok(early > 1.5, `it ran on to ${early}`);
  run(t, 2);
  const slow = t.v;
  assert.ok(slow < 0.3);
  run(t, REST + 5);
  assert.equal(t.yaw, 0);
  assert.equal(t.v, 0);
});

test('it can go all the way round, and comes home to the nearest front', () => {
  const t = new Turn();
  t.hold();
  for (let k = 0; k < 60; k++) t.move(0.1, 0);
  t.release(0);
  assert.ok(t.yaw > 5.9);
  run(t, REST + 0.6);
  // 6 rad is nearly a full turn: it goes on to 2π instead of all the way back
  assert.ok(t.v > 0);
  run(t, 5);
  assert.equal(t.yaw, 0);
});

test('a nudge goes a little way and comes straight back; a hand on it wins', () => {
  const t = new Turn();
  t.nudge(0.7);
  let far = 0;
  let s = 0;
  while (!t.resting && s < 10) {
    t.update(1 / 60);
    s += 1 / 60;
    far = Math.max(far, t.yaw);
  }
  assert.ok(far > 0.2 && far < 0.5, `as far as ${far}`);
  assert.ok(s < 5, `back after ${s} s`);
  // what somebody has set in motion is left alone
  t.hold();
  t.move(1, 0);
  t.nudge(0.7);
  assert.equal(t.yaw, 1);
  t.release(0);
  t.nudge(0.7);
  assert.equal(t.v, 0);
});

test('taking hold interrupts the way back', () => {
  const t = new Turn();
  t.hold();
  t.move(1.5, 0);
  t.release(0);
  run(t, REST + 0.4);
  const at = t.yaw;
  assert.ok(at < 1.5 && at > 0.1);
  t.hold();
  run(t, 1);
  assert.equal(t.yaw, at);
});

test('the view tips within limits, however hard the pull', () => {
  const t = new Turn();
  t.hold();
  for (let k = 0; k < 400; k++) t.move(0, 5);
  assert.ok(t.tip < 50, `${t.tip}`);
  t.release(0, 0);
  run(t, 1);
  assert.ok(t.tip <= 40.5);
  t.hold();
  for (let k = 0; k < 400; k++) t.move(0, -5);
  t.release(0, 0);
  run(t, 1);
  assert.ok(t.tip >= -9.5);
});

test('the same spin at 30 and at 144 frames a second', () => {
  const spin = (fps) => {
    const t = new Turn();
    t.hold();
    t.release(6);
    run(t, 1, 1 / fps);
    return t.yaw;
  };
  assert.ok(Math.abs(spin(30) - spin(144)) < 0.06);
});
