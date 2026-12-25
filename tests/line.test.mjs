import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA, FLIGHT, GAP, PUSH, kindOf, pieces, reading } from '../src/lib/stage/scenes/kal.line.ts';

const END = 0.34;
const belt = () => Array.from({ length: 7 }, () => ({ n: 0, kind: 'plastic', at: 0, off: 0 }));
const on = (run) => {
  const out = belt();
  return out.slice(0, pieces(run, END, out));
};

test('the display never names anything but the piece under the camera', () => {
  // any place the belt can be at, in steps no visitor could stop it between
  for (let i = 0; i < 40000; i++) {
    const run = -0.4 + i * 0.00013;
    const now = reading(run);
    const all = on(run);
    const nearest = all.reduce((a, b) => (Math.abs(b.at - CAMERA) < Math.abs(a.at - CAMERA) ? b : a));
    if (!now) continue;
    const it = all.find((p) => p.n === now.n);
    assert.ok(it, 'it is on the belt');
    if (now.says === null) assert.ok(it.at < CAMERA && it.at > CAMERA - GAP / 2, 'it is looking at what comes');
    else {
      assert.equal(now.says, it.kind);
      assert.ok(it.at >= CAMERA, 'nothing is called anything before it has been seen');
    }
    // (until it is on its way off the belt, no other piece is nearer)
    if (it.at < CAMERA + GAP / 2 && it.at > CAMERA - GAP / 2) assert.equal(nearest.n, now.n);
  }
});

test('only what the display calls metal is blown off, and while it says so', () => {
  assert.ok(PUSH > CAMERA);
  for (let i = 0; i < 40000; i++) {
    const run = i * 0.00013;
    for (const p of on(run)) {
      if (p.kind === 'plastic') assert.equal(p.off, 0);
      if (p.off > 0 && p.off < 0.02) assert.deepEqual(reading(run), { n: p.n, says: 'metal' });
    }
  }
});

test('both kinds come, pieces keep their distance, and none appears or vanishes in the middle', () => {
  const kinds = new Set(Array.from({ length: 20 }, (_, n) => kindOf(n - 5)));
  assert.deepEqual([...kinds].sort(), ['metal', 'plastic']);
  let was = on(0);
  for (let i = 1; i < 20000; i++) {
    const now = on(i * 0.00021);
    for (const p of was) if (!now.some((q) => q.n === p.n)) assert.ok(p.at > Math.min(END, PUSH + FLIGHT) - 0.002, `piece ${p.n} was gone at ${p.at}`);
    for (const p of now) if (!was.some((q) => q.n === p.n)) assert.ok(p.at < 0.002);
    for (let j = 1; j < now.length; j++) assert.ok(Math.abs(now[j].at - now[j - 1].at - GAP) < 1e-9);
    was = now;
  }
});
