import test from 'node:test';
import assert from 'node:assert/strict';
import { PUSH, RINGS, Ripple, SPEED, WIDE } from '../src/lib/stage/ripple.ts';

const FRAME = 1 / 60;
/** until nothing runs any more, or so many seconds */
const run = (r, seconds, see = () => {}) => {
  let t = 0;
  while (t < seconds && !r.still) {
    r.update(FRAME);
    t += FRAME;
    see(t);
  }
  return t;
};
const going = (r) => r.rings.filter((w) => w.push > 0);

test('a ring starts where the sculpture was touched, runs outward at one speed, and is gone within a second', () => {
  const r = new Ripple();
  assert.ok(r.still);
  r.hit(0.2, 0.5, -0.1, 1.1);
  assert.ok(!r.still);
  let last = 0;
  const t = run(r, 3, (at) => {
    const [ring] = going(r);
    if (!ring) return;
    assert.deepEqual([ring.x, ring.y, ring.z], [0.2, 0.5, -0.1]);
    assert.ok(Math.abs(ring.r - at * SPEED) < 1e-6 && ring.r > last);
    last = ring.r;
  });
  assert.ok(t > 0.5 && t < 1, `${t} s`);
  // it has passed the last corner before it is gone
  assert.ok(last > 1.1);
  assert.ok(r.rings.every((w) => w.push === 0 && w.r === 0));
});

test('it rises, never pushes further than it may, and fades out instead of stopping', () => {
  const r = new Ripple();
  r.hit(0, 0, 0, 1);
  const seen = [0];
  run(r, 3, () => seen.push(Math.max(...r.rings.map((w) => w.push))));
  const top = Math.max(...seen);
  assert.ok(top <= PUSH && top > PUSH * 0.8);
  assert.ok(seen.indexOf(top) * FRAME < 0.2);
  // no leap between two frames, neither at the beginning nor at the end
  for (let i = 1; i < seen.length; i++) assert.ok(Math.abs(seen[i] - seen[i - 1]) < PUSH * 0.3, `${i}: ${seen[i - 1]} to ${seen[i]}`);
  assert.ok(seen.at(-2) < PUSH * 0.12);
});

test('the crest is steep enough to be seen and too flat to fold a surface over itself', () => {
  // the steepest place of push * exp(-(d / wide)^2)
  const slope = (PUSH / WIDE) * Math.SQRT2 * Math.exp(-0.5);
  assert.ok(slope > 0.3 && slope < 1, `${slope}`);
});

test('however often it is clicked, there are never more than a few, and none is stronger', () => {
  const r = new Ripple();
  let most = 0;
  let sum = 0;
  for (let i = 0; i < 400; i++) {
    r.hit(Math.sin(i), 0, 0, 1.4);
    r.update(FRAME);
    most = Math.max(most, going(r).length);
    sum = Math.max(sum, ...r.rings.map((w) => w.push));
  }
  assert.equal(r.rings.length, RINGS);
  assert.ok(most > 1 && most <= RINGS);
  assert.ok(sum <= PUSH);
  run(r, 5);
  assert.ok(r.still);
});

test('two clicks at once are one', () => {
  const r = new Ripple();
  r.hit(0, 0, 0, 1);
  r.hit(0.5, 0, 0, 1);
  r.update(FRAME);
  assert.equal(going(r).length, 1);
  assert.equal(going(r)[0].x, 0);
});

test('it can be sent away at once', () => {
  const r = new Ripple();
  r.hit(0, 0, 0, 1);
  r.update(0.2);
  r.stop();
  assert.ok(r.still && going(r).length === 0);
  // and paused time doesn't move it
  r.update(0);
  assert.ok(r.still);
});
