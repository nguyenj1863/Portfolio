import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WAVE, bandOf, frontAt, secondsTo } from '../src/lib/stage/wave.ts';

/** how much of the band has gone over a point: 0 none of it, 1 all of it */
const over = (along, span, p) => (frontAt(p, span) - along) / bandOf(span);
const places = [0, 0.13, 0.4, 0.5, 0.77, 1];

test('the wave starts outside the window and ends beyond it', () => {
  for (const span of [900, 1600, 3200]) {
    assert.ok(over(0, span, 0) <= 0, 'nothing has turned at the start');
    assert.ok(over(span, span, 1) >= 1, 'the last corner has turned at the end');
  }
});

test('it is half over a point when it says it will be', () => {
  for (const span of [900, 1600, 3200])
    for (const k of places)
      for (const p of [0, 0.25, 0.6]) {
        const s = secondsTo(k * span, span, p, 1);
        if (s > 0) assert.ok(Math.abs(over(k * span, span, p + s / WAVE) - 0.5) < 1e-9, `${k} of ${span}, from ${p}`);
        else assert.ok(over(k * span, span, p) >= 0.5 - 1e-9, 'no wait only where it has passed');
      }
});

test('running back, it leaves the last places first and never reaches the rest', () => {
  const span = 1600;
  const p = 0.55;
  const passed = places.filter((k) => over(k * span, span, p) > 0.5);
  assert.ok(passed.length > 1 && passed.length < places.length);
  for (const k of passed) {
    const s = secondsTo(k * span, span, p, -1);
    assert.ok(Math.abs(over(k * span, span, p - s / WAVE) - 0.5) < 1e-9);
  }
  const waits = passed.map((k) => secondsTo(k * span, span, p, -1));
  assert.deepEqual(waits, [...waits].sort((a, b) => b - a), 'the furthest turns back first');
  for (const k of places.filter((x) => !passed.includes(x))) assert.equal(secondsTo(k * span, span, p, -1), 0);
});
