import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECK, GOAL, Jumper, LAND, MOVER, WIN } from '../src/lib/stage/scenes/roblox.jump.ts';

/** send it off at this moment of the block's way, and see what comes of it */
function attempt(phase) {
  const j = new Jumper();
  j.phase = phase;
  j.go();
  const seen = ['ready'];
  let under = null;
  for (let t = 0; t < 4; t += 1 / 60) {
    const before = j.state;
    j.step(1 / 60);
    if (j.state !== seen.at(-1)) seen.push(j.state);
    if (before === 'jump' && j.state !== 'jump') under = Math.abs(LAND - j.block);
    assert.ok(j.y >= 0 && j.y < 1.4 && Math.abs(j.x) < 1.3, `it stays on the stage (${j.x}, ${j.y})`);
  }
  return { j, seen, under };
}

test('it lands when the block is below it, and only then', () => {
  let landed = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const { j, seen, under } = attempt(i / N);
    if (seen.includes('ride')) {
      landed++;
      assert.ok(under < MOVER.half + 0.06, `there was a block (${under})`);
      assert.deepEqual(seen, ['ready', 'run', 'jump', 'ride', 'hop', 'won']);
      assert.deepEqual([j.x, j.y], [WIN, GOAL.top]);
    } else {
      assert.ok(under > MOVER.half, `there was none (${under})`);
      assert.deepEqual(seen, ['ready', 'run', 'jump', 'fall', 'apart', 'back', 'ready']);
      assert.deepEqual([j.x, j.y], [CHECK.x, CHECK.top]);
    }
  }
  // neither hopeless nor a matter of course
  assert.ok(landed / N > 0.4 && landed / N < 0.7, `${landed} of ${N}`);
});

test('the first jump fails, and one can be staged that lands', () => {
  for (const wait of [0, 0.6, 1.3]) {
    for (const lands of [false, true]) {
      const j = new Jumper();
      j.reset(lands, wait);
      for (let t = 0; t < wait; t += 1 / 120) j.step(1 / 120);
      j.go();
      let state = '';
      for (let t = 0; t < 0.8; t += 1 / 60) {
        j.step(1 / 60);
        if (j.state === 'fall' || j.state === 'ride') state ||= j.state;
      }
      assert.equal(state, lands ? 'ride' : 'fall', `after ${wait} s`);
    }
  }
});

test('however often it is sent off, it always ends up standing somewhere', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const j = new Jumper();
  for (let i = 0; i < 600; i++) {
    if (rnd() < 0.5) j.go();
    j.step(rnd() * 0.3);
  }
  for (let t = 0; t < 5; t += 1 / 60) j.step(1 / 60);
  assert.ok(j.state === 'ready' || j.state === 'won', j.state);
  assert.equal(j.y, j.state === 'won' ? GOAL.top : CHECK.top);
});
