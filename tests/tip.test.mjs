import test from 'node:test';
import assert from 'node:assert/strict';
import { BACK, LEANS, TIPPED, again, tip } from '../src/lib/stage/tip.ts';

const DEG = 180 / Math.PI;

test('a piece that is clicked tips back past its edge, and never goes round', () => {
  let most = 0;
  for (let t = 0; t <= TIPPED; t += 0.004) most = Math.max(most, tip(t));
  assert.ok(most > 0.999 && most <= 1);
  // its upper contacts point at the viewer and a little of its back shows; the reference: 100 to 105 degrees
  assert.ok(BACK * DEG > 98 && BACK * DEG < 108);
  assert.ok(Math.abs(LEANS) * DEG < 30);
});

test('it is there within a third of a second, back within one, and stands as before', () => {
  let at = 0;
  for (let t = 0; t <= TIPPED; t += 0.002) if (tip(t) > tip(at)) at = t;
  assert.ok(at > 0.24 && at < 0.34, `${at}`);
  assert.ok(TIPPED > 0.75 && TIPPED < 0.95);
  assert.equal(tip(TIPPED), 0);
  assert.equal(tip(TIPPED + 5), 0);
  // no jump anywhere, and it comes to rest instead of stopping short
  for (let t = 0; t < TIPPED; t += 1 / 240) assert.ok(Math.abs(tip(t + 1 / 240) - tip(t)) < 0.03);
  assert.ok(tip(TIPPED - 1 / 60) < 0.005);
});

test('clicked again on its way back it goes up again from where it is, never further', () => {
  for (let t = 0.3; t < TIPPED; t += 0.01) assert.ok(Math.abs(tip(again(t)) - tip(t)) < 1e-9);
  // on its way there another click changes nothing
  assert.equal(again(0.1), 0.1);
  // and one that is at rest begins at the beginning
  assert.equal(again(TIPPED), 0);
});
