import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASKED, PASS, Passage, STAGES, after } from '../src/lib/stage/scenes/website.stages.ts';

/** lets it run until it stands still (at most ten seconds); every step of the way goes to `see` */
function run(p, see = () => {}) {
  let t = 0;
  while (p.moving && t < 10) {
    p.step(1 / 60);
    t += 1 / 60;
    see(p, t);
  }
  return t;
}

test('four stages, from the drawing to the final sculpture, and round again', () => {
  assert.deepEqual([...STAGES], ['drawing', 'wireframe', 'shading', 'finished']);
  assert.equal(after('drawing'), 'wireframe');
  assert.equal(after('finished'), 'drawing');
});

test('the frame passes once for each stage, there and back, and all of it is the next one afterwards', () => {
  const p = new Passage('drawing', -1);
  let end = -1;
  for (const s of STAGES.slice(1)) {
    p.go(s);
    assert.ok(p.moving);
    assert.equal(p.aim, s);
    const was = p.x;
    let last = p.x;
    const t = run(p, (q) => {
      // it only ever goes one way, and never past an end
      assert.ok((q.x - last) * -end >= -1e-9);
      assert.ok(Math.abs(q.x) <= 1);
      last = q.x;
    });
    assert.ok(Math.abs(t - PASS) < 0.05, `${s}: ${t}`);
    assert.equal(p.x, -was);
    assert.ok(p.done);
    assert.equal(p.whole, s);
    end = p.x;
  }
  // it is where the finished sculpture hides nothing of itself
  assert.equal(p.x, 1);
});

test('what was already turned into the next stage never changes behind the frame', () => {
  // every way to interrupt a passage: from each stage to each, at any moment, to any other
  for (const from of STAGES)
    for (const to of STAGES)
      for (const then of STAGES)
        for (const k of [0.1, 0.35, 0.5, 0.65, 0.9]) {
          if (from === to) continue;
          const p = new Passage(from, 1);
          p.go(to);
          while (p.moving && p.x > 1 - 2 * k) p.step(1 / 60);
          let [left, right, x] = [p.left, p.right, p.x];
          p.go(then);
          const watch = (q) => {
            // a side only takes on another stage while the frame has it all behind it
            if (q.left !== left) assert.ok(Math.min(x, q.x) <= -0.9, `${from} ${to} ${then} at ${k}: left at ${x}`);
            if (q.right !== right) assert.ok(Math.max(x, q.x) >= 0.9, `${from} ${to} ${then} at ${k}: right at ${x}`);
            // and the frame never jumps
            assert.ok(Math.abs(q.x - x) < 0.12, `${from} ${to} ${then} at ${k}: ${x} to ${q.x}`);
            [left, right, x] = [q.left, q.right, q.x];
          };
          watch(p);
          run(p, watch);
          assert.equal(p.whole, then, `${from} ${to} ${then} at ${k}`);
          assert.ok(p.done);
        }
});

test('taken by hand it brings the next stage along, and stays where it is put', () => {
  const p = new Passage('wireframe', 1);
  p.hold();
  assert.deepEqual([p.left, p.right], ['wireframe', 'shading']);
  p.drag(0.1);
  p.drop();
  assert.equal(p.moving, false);
  assert.equal(p.x, 0.1);
  assert.equal(p.whole, 'wireframe');
  // taken again half way, both sides are still the same two
  p.hold();
  p.drag(-0.4);
  assert.deepEqual([p.left, p.right, p.whole], ['wireframe', 'shading', 'shading']);
  // near an end it closes the rest of the way
  p.drag(-0.95);
  p.drop();
  run(p);
  assert.equal(p.x, -1);
  assert.equal(p.whole, 'shading');
  // and never leaves its rails
  p.hold();
  p.drag(-7);
  assert.equal(p.x, -1);
  p.drag(7);
  assert.equal(p.x, 1);
  assert.equal(p.whole, 'finished');
});

test('a stage that is asked for while it is already there is no way to go', () => {
  const p = new Passage('finished', 1);
  p.go('finished');
  assert.equal(p.moving, false);
  p.set('shading');
  assert.deepEqual([p.left, p.right, p.x, p.whole], ['shading', 'shading', 1, 'shading']);
});

test('a stage somebody asks for is there at once, from wherever the frame is', () => {
  for (const from of STAGES)
    for (const to of STAGES) {
      if (from === to) continue;
      const p = new Passage(from, 1);
      p.go(to, ASKED);
      let t = 0;
      while (p.moving) p.step(1 / 120), (t += 1 / 120);
      assert.equal(p.whole, to);
      assert.ok(p.done && t > 0.25 && t < 0.4, `${from} to ${to}: ${t.toFixed(2)} s`);
    }
  // half way through a pass, and for a third one
  const p = new Passage('drawing', -1);
  p.go('wireframe');
  for (let i = 0; i < 30; i++) p.step(1 / 60);
  p.go('finished', ASKED);
  let t = 0;
  while (p.moving) p.step(1 / 120), (t += 1 / 120);
  assert.equal(p.whole, 'finished');
  assert.ok(t < 0.75, `${t.toFixed(2)} s`);
});
