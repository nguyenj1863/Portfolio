import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARM, CAR, ROCKET, TURN, arm, car, rocket, turned, turning } from '../src/lib/stage/scenes/codeninjas.loop.ts';
import { FIELD, LOOPS, tip, write } from '../src/lib/stage/scenes/codeninjas.chalk.ts';

test('one turn of the shaft moves all three, one after the other, and brings them home', () => {
  for (const f of [car, rocket, arm]) {
    assert.ok(Math.abs(f(0)) < 1e-9 && Math.abs(f(1)) < 1e-9, `${f.name} begins and ends at rest`);
    let most = 0;
    for (let u = 0; u <= 1; u += 0.001) {
      assert.ok(f(u) > -1e-9 && f(u) < 1 + 1e-9, `${f.name} at ${u}`);
      assert.ok(Math.abs(f(u + 0.001) - f(u)) < 0.02, `${f.name} doesn't jump at ${u}`);
      most = Math.max(most, f(u));
    }
    assert.ok(most > 0.99, `${f.name} goes all the way`);
  }
  assert.ok(CAR.forth[0] < ROCKET.up[0] && ROCKET.up[0] < ARM.up[0]);
});

test('the robot waves three times', () => {
  let turns = 0;
  for (let u = ARM.wave[0]; u < ARM.wave[1]; u += 0.002) if (arm(u) < arm(u - 0.002) && arm(u) < arm(u + 0.002)) turns++;
  assert.equal(turns, ARM.times);
});

test('the shaft turns once, evenly, with soft ends', () => {
  assert.equal(turned(-1), 0);
  assert.equal(turned(0), 0);
  assert.ok(Math.abs(turned(TURN) - 1) < 1e-9 && Math.abs(turned(TURN + 5) - 1) < 1e-9);
  for (let t = 0; t < TURN; t += 0.01) assert.ok(turned(t + 0.01) >= turned(t));
  assert.ok(turning(0.02) < 0.05 && turning(TURN - 0.02) < 0.05);
});

for (const { name, lines } of LOOPS) {
  test(`the loop in ${name} fits on the board and is written in one go`, () => {
    const w = write(lines);
    assert.ok(w.time > 1 && w.time < 3.2, `${w.time.toFixed(2)} s`);
    let last = 0;
    for (const s of w.strokes) {
      assert.ok(s.t0 >= last - 1e-9 && s.t1 > s.t0);
      last = s.t1;
      for (const [x, y] of s.at) {
        assert.ok(x > FIELD.left - 0.02 && x < FIELD.left + FIELD.w + 0.03, `x ${x}`);
        assert.ok(Math.abs(y) < 0.25, `y ${y}`);
      }
    }
    // the tip is where the writing is, and never jumps
    const a = tip(w, 0, {});
    for (let t = 0; t < w.time; t += 0.002) {
      const [x, y] = [a.x, a.y];
      tip(w, t, a);
      assert.ok(Math.hypot(a.x - x, a.y - y) < 0.03, `at ${t.toFixed(3)} s`);
    }
  });
}
