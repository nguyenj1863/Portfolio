import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Turn } from '../src/lib/stage/turn.ts';

const run = (t, s, dt = 1 / 60) => {
  for (let k = 0; k < s; k += dt) t.update(dt);
};

test('a flick runs on, slows down and stands', () => {
  const t = new Turn();
  t.hold();
  t.move(0.8, 0);
  t.release(5);
  run(t, 0.3);
  const early = t.yaw;
  assert.ok(early > 1.5, `it ran on to ${early}`);
  run(t, 2);
  assert.ok(t.v < 0.3 && t.yaw > early);
  run(t, 5);
  assert.equal(t.v, 0);
});

test('the angle somebody has chosen stays', () => {
  const t = new Turn();
  t.hold();
  for (let k = 0; k < 60; k++) t.move(0.1, 0.2);
  t.release(0, 0);
  const { yaw, tip } = t;
  assert.ok(yaw > 5.9 && tip > 11);
  run(t, 60);
  assert.equal(t.yaw, yaw);
  assert.equal(t.tip, tip);
});

test('it can go round and round, and nothing is lost on the way', () => {
  const t = new Turn();
  t.hold();
  for (let k = 0; k < 1000; k++) t.move(0.05, 0);
  t.release(0);
  run(t, 1);
  assert.ok(Math.abs(t.yaw - 50) < 1e-9);
});

test('taking hold stops it', () => {
  const t = new Turn();
  t.hold();
  t.release(8);
  run(t, 0.4);
  const at = t.yaw;
  t.hold();
  run(t, 1);
  assert.equal(t.yaw, at);
});

test('the plain controls turn it as well, and it stays there too', () => {
  const t = new Turn();
  t.push(5);
  run(t, 8);
  const at = t.yaw;
  assert.ok(at > 2.5 && at < 4, `${at}`);
  run(t, 20);
  assert.equal(t.yaw, at);
  // many pushes don't make it race
  for (let k = 0; k < 20; k++) t.push(5);
  assert.ok(t.v <= 11);
});

test('the view tips within limits, however hard the pull, and is never upside down', () => {
  const t = new Turn();
  t.hold();
  for (let k = 0; k < 400; k++) t.move(0, 5);
  assert.ok(t.tip < 50, `${t.tip}`);
  t.release(0, 500);
  run(t, 1);
  assert.ok(t.tip <= 40.5);
  t.hold();
  for (let k = 0; k < 400; k++) t.move(0, -5);
  t.release(0, -500);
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
