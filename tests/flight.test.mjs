import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flight } from '../src/lib/stage/flight.ts';

const at = (f) => flight(f, {});
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test('it starts exactly where it lies and ends exactly where it goes', () => {
  const a = at(0);
  const b = at(1);
  for (const k of ['along', 'up', 'open', 'turn', 'out']) near(a[k], 0);
  near(b.along, 1);
  near(b.up, 0, 1e-9);
  near(b.open, 0);
  near(b.turn, 1);
  near(b.into, 0);
});

test('nothing about it jumps', () => {
  let was = at(0);
  for (let f = 0.002; f <= 1; f += 0.002) {
    const is = at(f);
    for (const k of Object.keys(is)) assert.ok(Math.abs(is[k] - was[k]) < 0.03, `${k} jumps at ${f.toFixed(3)}`);
    was = is;
  }
});

test('it faces the viewer while it turns over, and shows both sides for a while', () => {
  near(at(0.5).open, 1);
  near(at(0.5).turn, 0.5);
  assert.ok(at(0.32).open > 0.99 && at(0.32).turn < 0.02);
  assert.ok(at(0.68).open > 0.99 && at(0.68).turn > 0.98);
});

test('it keeps to the middle while the platforms pass', () => {
  // two platforms `span` apart, the things on them off centre by as much as they ever are
  const span = 6.63;
  for (let f = 0; f <= 1; f += 0.05) {
    const { along } = at(f);
    const x = (1 - along) * (-f * span + 0.8) + along * ((1 - f) * span - 0.8);
    assert.ok(Math.abs(x) < 0.95, `it is ${x.toFixed(2)} m off at ${f.toFixed(2)}`);
  }
});

test('beyond the ends it stays put', () => {
  assert.deepEqual(at(-0.2), at(0));
  assert.deepEqual(at(1.3), at(1));
});
