import test from 'node:test';
import assert from 'node:assert/strict';
import { GAP, LAND, OVER, Runner, WAIT, groundAt } from '../src/lib/stage/scenes/chromaticity.run.ts';
import { sight } from '../src/lib/stage/scenes/motion.ts';

test('the runner clears the gap and lands on the first slab', () => {
  for (const fps of [30, 60, 144]) {
    const r = new Runner();
    assert.ok(r.jump());
    let over = 0;
    let top = 0;
    while (r.state !== 'away') {
      r.step(1 / fps);
      if (r.z < GAP.from && r.z > GAP.to) {
        over++;
        assert.ok(r.y > 0.75, `too low over the gap at ${fps} fps: ${r.y}`);
      }
      top = Math.max(top, r.y);
    }
    assert.ok(over > 0);
    assert.ok(top < 2, `${top}`);
    assert.ok(Math.abs(r.z - LAND) < 0.35, `${fps}: ${r.z}`);
    assert.ok(Math.abs(r.y - groundAt(r.z)) < 0.06, `${r.y}`);
  }
});

test('with reduced motion they are shown over the gap, and back', () => {
  const r = new Runner();
  assert.ok(r.jump());
  r.step(OVER);
  assert.equal(r.state, 'leap');
  assert.ok(r.z < GAP.from && r.z > GAP.to, `${r.z}`);
  assert.ok(r.y > 1.2, `${r.y}`);
  r.ready();
  assert.ok(r.jump(), 'and they can jump again');
});

test('they come back to where they wait, in a few seconds, and can jump again', () => {
  const r = new Runner();
  for (let round = 0; round < 3; round++) {
    assert.ok(r.jump());
    assert.equal(r.jump(), false, 'one jump at a time');
    let t = 0;
    while (r.state !== 'wait') {
      r.step(1 / 60);
      t += 1 / 60;
      assert.ok(t < 5, `still ${r.state} after ${t} s`);
      assert.ok(Number.isFinite(r.x + r.y + r.z + r.heading));
      // on the way over the slabs their feet are on them
      if (r.state === 'away' && r.t > 0.4) assert.ok(Math.abs(r.y - groundAt(r.z)) < 0.36);
    }
    assert.equal(r.x, WAIT.x);
    assert.equal(r.z, WAIT.z);
    assert.equal(r.heading, 0);
  }
});

test('one long frame gives the same as many short ones', () => {
  const a = new Runner();
  const b = new Runner();
  a.jump();
  b.jump();
  a.step(0.5);
  for (let i = 0; i < 60; i++) b.step(0.5 / 60);
  assert.ok(Math.abs(a.y - b.y) < 0.02 && Math.abs(a.z - b.z) < 0.05, `${a.y} ${b.y}`);
});

test('what lies behind the window is found where one sees it in the window', () => {
  const eye = { x: 0.8, y: 0.4, z: 2 };
  const seen = sight(eye, { x: -0.4, y: -0.2, z: -0.5 }, 0);
  assert.ok(Math.abs(seen.x - -0.16) < 1e-9 && Math.abs(seen.y - -0.08) < 1e-9 && seen.z === 0, JSON.stringify(seen));
  // and the other way: through that place one sees it again
  const back = sight(eye, { ...seen }, -0.5);
  assert.ok(Math.abs(back.x - -0.4) < 1e-9 && Math.abs(back.y - -0.2) < 1e-9);
});
