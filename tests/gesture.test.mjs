// node --test tests/   (Node 22.18+ strips the TypeScript types of the modules under test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WheelGesture, swipeDirection, wheelPixels } from '../src/lib/stage/gesture.ts';

/** feed a list of [dy, t] events; return the steps that fired */
function run(g, events) {
  const out = [];
  for (const [dy, t] of events) {
    const d = g.push(dy, t);
    if (d) out.push([d, t]);
  }
  return out;
}

/** a trackpad swipe: a short push, then a long inertial tail that decays (16 ms apart) */
function swipe(t0, sign = 1, peak = 70, frames = 70) {
  const ev = [];
  for (let k = 0; k < frames; k++) {
    const push = k < 6 ? (k + 1) / 6 : Math.pow(0.94, k - 6);
    const dy = Math.max(1, Math.round(peak * push)) * sign;
    ev.push([dy, t0 + k * 16]);
  }
  return ev;
}

test('one notch of a mouse wheel moves one stop', () => {
  const g = new WheelGesture();
  assert.deepEqual(run(g, [[100, 0]]), [[1, 0]]);
});

test('a whole trackpad swipe, momentum included, moves exactly one stop', () => {
  const g = new WheelGesture();
  const steps = run(g, swipe(0));
  assert.equal(steps.length, 1);
  assert.equal(steps[0][0], 1);
});

test('small deltas add up to a step', () => {
  const g = new WheelGesture();
  const steps = run(g, [[8, 0], [8, 16], [8, 32], [8, 48]]);
  assert.equal(steps.length, 1);
});

test('a second swipe after the first has settled moves again', () => {
  const g = new WheelGesture();
  const steps = run(g, [...swipe(0), ...swipe(70 * 16 + 400)]);
  assert.equal(steps.length, 2);
});

test('a fresh swipe during the first one’s momentum is recognised at once', () => {
  const g = new WheelGesture();
  const first = swipe(0, 1, 70, 30);
  // the tail has decayed to a few pixels a frame when the hand pushes again
  const second = swipe(30 * 16, 1, 70, 40);
  const steps = run(g, [...first, ...second]);
  assert.equal(steps.length, 2);
});

test('reversing direction steps back immediately', () => {
  const g = new WheelGesture();
  const steps = run(g, [...swipe(0, 1, 70, 20), ...swipe(20 * 16, -1, 70, 20)]);
  assert.deepEqual(
    steps.map((s) => s[0]),
    [1, -1],
  );
});

test('wheel notches far apart are separate steps; a fast spin is not a burst of them', () => {
  const g = new WheelGesture();
  assert.equal(run(g, [[100, 0], [100, 600], [100, 1200]]).length, 3);
  const g2 = new WheelGesture();
  // a free-spinning wheel: one notch every 20 ms for half a second
  const spin = Array.from({ length: 25 }, (_, k) => [100, k * 20]);
  assert.equal(run(g2, spin).length, 1);
});

test('hold() swallows what is still arriving until the wheel goes quiet', () => {
  const g = new WheelGesture();
  g.hold(0);
  assert.equal(run(g, swipe(0)).length, 0);
  assert.equal(run(g, [[100, 70 * 16 + 300]]).length, 1);
});

test('the rising start of one swipe never counts as a second swipe', () => {
  const g = new WheelGesture();
  // a slow, long push: small deltas that keep growing for a while
  const ev = Array.from({ length: 30 }, (_, k) => [Math.round(4 + k * 3), k * 16]);
  assert.equal(run(g, ev).length, 1);
});

test('jitter in a momentum tail is not a new swipe', () => {
  const g = new WheelGesture();
  const tail = [6, 4, 7, 3, 8, 4, 9, 3, 6, 2, 5, 2, 4];
  const ev = [...swipe(0, 1, 70, 40), ...tail.map((d, k) => [d, 40 * 16 + k * 16])];
  assert.equal(run(g, ev).length, 1);
});

test('wheel deltas in lines or pages become pixels', () => {
  assert.equal(wheelPixels({ deltaY: 3, deltaMode: 1 }, 800), 48);
  assert.equal(wheelPixels({ deltaY: 1, deltaMode: 2 }, 800), 800);
  assert.equal(wheelPixels({ deltaY: 42, deltaMode: 0 }, 800), 42);
});

test('touch swipes: up is next, down is previous, sideways or slow drags are nothing', () => {
  assert.equal(swipeDirection(0, -120, 200), 1);
  assert.equal(swipeDirection(5, 120, 200), -1);
  assert.equal(swipeDirection(150, -60, 200), 0);
  assert.equal(swipeDirection(0, -20, 200), 0);
  assert.equal(swipeDirection(0, -200, 1500), 0);
});
