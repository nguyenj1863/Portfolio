import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rigid, Steps, STEP, createWorld, fall, haul, knock, sane } from '../src/lib/stage/physics.ts';

/** a letter-sized box */
const letter = () => new Rigid(0.12, 0.17, 0.06);
const run = (b, w, seconds, each) => {
  for (let t = 0; t < seconds; t += STEP) {
    each?.(t);
    fall(b, w);
  }
};
const lowest = (b) => {
  let y = Infinity;
  for (let i = 0; i < b.corners.length; i += 3) y = Math.min(y, b.py + b.R[3] * b.corners[i] + b.R[4] * b.corners[i + 1] + b.R[5] * b.corners[i + 2]);
  return y;
};

test('a dropped letter bounces, comes to rest on the platform and stays there', () => {
  const b = letter();
  b.setPose(0.3, 1.2, 0.4, 0.2, 0.1, 0.3, 0.9);
  b.setVelocity(0.4, 0, 0, 1, 2, 3);
  const w = createWorld();
  let up = 0;
  run(b, w, 4, () => (up = Math.max(up, b.vy)));
  assert.ok(up > 0.3, 'it bounced');
  assert.ok(b.quiet > 0.3, `it rests (speed ${b.speed.toFixed(4)}, spin ${b.spin.toFixed(4)})`);
  assert.ok(Math.abs(lowest(b)) < 0.004, `on the surface: ${lowest(b)}`);
});

test('thrown as hard as anyone can, from anywhere, it stays in the room', () => {
  const w = createWorld({ posts: [{ x: 0, z: 0, r: 0.5, y0: 0, y1: 1 }] });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let n = 0; n < 60; n++) {
    const b = letter();
    b.setPose(rnd() * 1.6, 0.4 + Math.abs(rnd()), rnd() * 1.4, rnd(), rnd(), rnd(), 1);
    b.setVelocity(rnd() * 30, rnd() * 30, rnd() * 30, rnd() * 60, rnd() * 60, rnd() * 60);
    run(b, w, 3);
    assert.ok(sane(b));
    assert.ok(b.px > -3.2 && b.px < 3.2 && b.pz > -2.2 && b.pz < 2.8 && b.py > -0.3 && b.py < 3.3, `throw ${n} ended at ${b.px}, ${b.py}, ${b.pz}`);
  }
});

test('off the edge of the platform it falls to the floor', () => {
  const b = letter();
  b.setPose(2.2, 0.5, 0, 0, 0, 0, 1);
  run(b, createWorld(), 3);
  assert.ok(Math.abs(lowest(b) + 0.24) < 0.005);
});

test('a held letter follows the hand even when the hand is quick, and keeps its speed when let go', () => {
  const b = letter();
  b.setPose(0, 0.5, 1, 0, 0, 0, 1);
  const w = createWorld();
  const hand = (t) => [Math.min(1.5, t * 3), 0.9, 1];
  let far = 0;
  run(b, w, 0.5, (t) => {
    const [x, y, z] = hand(t);
    haul(b, 0, 0.1, 0, x, y, z);
    if (t > 0.15) far = Math.max(far, Math.hypot(b.px - x, b.py + 0.1 - y));
  });
  assert.ok(far < 0.3, `never further than ${far.toFixed(3)} from the hand`);
  assert.ok(b.vx > 1.5, `it leaves the hand at ${b.vx.toFixed(2)} m/s`);
});

test('two letters knock each other and share the push', () => {
  const a = letter();
  const b = letter();
  a.setPose(-0.4, 1, 0, 0, 0, 0, 1);
  b.setPose(0, 1, 0, 0, 0, 0, 1);
  a.setVelocity(3, 0, 0);
  const before = a.vx + b.vx;
  const w = createWorld({ gy: 0 });
  let hard = 0;
  for (let k = 0; k < 120; k++) {
    hard = Math.max(hard, knock(a, b));
    fall(a, w);
    fall(b, w);
  }
  assert.ok(hard > 1);
  assert.ok(b.vx > 1.2, 'the second one moves off');
  assert.ok(Math.abs(a.vx + b.vx - before) < 0.05, 'no push appears or is lost');
});

test('a post stands in its way', () => {
  const b = letter();
  b.setPose(-1.4, 0.4, 0, 0, 0, 0, 1);
  b.setVelocity(5, 0.6, 0);
  run(b, createWorld({ posts: [{ x: 0, z: 0, r: 0.4, y0: 0, y1: 1.4 }] }), 0.6);
  assert.ok(b.px < -0.3, `it stopped at ${b.px.toFixed(2)}`);
});

test('steps are fixed, whatever the frames are', () => {
  for (const fps of [30, 60, 144]) {
    const s = new Steps();
    let n = 0;
    for (let k = 0; k < fps; k++) n += s.take(1 / fps);
    assert.ok(Math.abs(n - 240) <= 1, `${n} at ${fps}`);
  }
});
