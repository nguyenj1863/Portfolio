import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Course, FLAG, GROUND, LINES, START } from '../src/lib/stage/scenes/codeninjas.course.ts';

const run = (c, s, each) => {
  for (let t = 0; t < s; t += 1 / 60) {
    c.step(1 / 60);
    each?.(c);
  }
};

test('the whole program builds a course that can be finished', () => {
  const c = new Course();
  c.restart(0);
  const seen = [];
  run(c, 3, () => c.line >= 0 && seen.at(-1) !== c.line && seen.push(c.line));
  assert.deepEqual(seen, [0, 1, 2, 3], 'every line is used, in order');
  assert.equal(c.state, 'done');
  assert.equal(c.flag, 1);
  assert.ok(c.x < FLAG && c.still);
});

test('without a line the runner fails where that line belongs, and stands at the start again', () => {
  for (let i = 0; i < LINES.length; i++) {
    const c = new Course();
    c.set(i, false);
    let last = -1;
    run(c, 4, () => (last = Math.max(last, c.line)));
    assert.notEqual(c.state, 'done', LINES[i]);
    assert.equal(c.flag, 0, LINES[i]);
    assert.ok(last <= i, `${LINES[i]}: it got to ${last}`);
    if (i > 0 && i < 3) assert.deepEqual([c.x, c.y], [...START]);
    assert.equal(c.up[i], 0);
    // put back, it works again
    c.set(i, true);
    run(c, 4);
    assert.equal(c.state, 'done', LINES[i]);
  }
});

test('changing the program while somebody runs never leaves them in mid-air', () => {
  const c = new Course();
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 400; k++) {
    c.set(Math.floor(rnd() * 4), rnd() < 0.7);
    run(c, rnd() * 1.2);
  }
  for (let i = 0; i < 4; i++) c.set(i, true);
  run(c, 4);
  assert.equal(c.state, 'done');
  assert.ok(c.still && c.y < GROUND.y);
});
