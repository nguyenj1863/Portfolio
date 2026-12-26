import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DONE, FOLDS, GUST, LEG, OPEN, SHUT, STEP, TAILS, angle, bowed, gust, hips, pleats, stepped, tail, wave } from '../src/lib/stage/scenes/codeninjas.fold.ts';
import { LANGUAGES, QUARTER, SHEETS, TYPE } from '../src/lib/stage/scenes/codeninjas.print.ts';

const FRAME = 1 / 60;
const over = (f) => {
  for (let t = 0; t <= DONE + 0.1; t += FRAME) f(t);
};
/** the ankles seen from the hips, as the model brings them (build_codeninjas.py) */
const ANKLES = [[-0.155, -0.605, -0.66], [0.09, -0.605, 0.37]];

test('at the end every piece is exactly where it was made', () => {
  for (const f of FOLDS) assert.ok(angle(f, DONE) === 0 || Object.is(angle(f, DONE), -0) || Math.abs(angle(f, DONE)) < 1e-12, f.piece);
  for (const n of Object.values(TAILS)) for (let i = 0; i < n; i++) assert.ok(Math.abs(tail(i, DONE)) < 1e-12, `section ${i} of a tail`);
  assert.equal(pleats(DONE), 1);
  assert.ok(Math.abs(bowed(DONE)) < 1e-12 && Math.abs(stepped(DONE)) < 1e-12);
  assert.ok(Math.abs(hips(ANKLES, [LEG.r * stepped(DONE), LEG.l * stepped(DONE)])) < 1e-9);
});

test('it is folded in order: the legs first, then the jacket, the headband last', () => {
  const at = (n) => FOLDS.find((f) => f.piece === n);
  assert.ok(STEP.from < at('under').from && at('under').from < at('over').from, 'one side of the jacket goes over the other');
  assert.ok(at('hood').to < DONE);
  assert.ok(FOLDS.every((f) => f.to < DONE && f.from > 0));
  // the band is let go when the head is nearly up
  assert.ok(Math.abs(tail(0, at('hood').from)) > 2.8);
  assert.ok(DONE < 2.2, 'and all of it is short');
});

test('nothing jumps, nor goes back and forth', () => {
  for (const f of [...FOLDS.map((x) => (t) => angle(x, t)), bowed, stepped, (t) => tail(2, t)]) {
    let last = f(0);
    const way = Math.sign(-last);
    over((t) => {
      const v = f(t);
      assert.ok(Math.abs(v - last) < 0.2, `${last} to ${v} at ${t.toFixed(2)} s`);
      assert.ok((v - last) * way >= -1e-9, 'a crease opens one way only');
      last = v;
    });
  }
  // paper that has been shut gives a little beyond its place, and only a little
  let most = 0;
  over((t) => (most = Math.max(most, pleats(t))));
  assert.ok(most > 1 && most < 1.04, `the pleats open to ${most}`);
  assert.ok(Math.abs(pleats(0) - SHUT) < 1e-9);
  assert.ok(OPEN.to < DONE);
});

test('one foot is always on the ground, and none under it', () => {
  over((t) => {
    const legs = [LEG.r * stepped(t), LEG.l * stepped(t)];
    const up = hips(ANKLES, legs);
    const feet = ANKLES.map(([, y, z], i) => y * Math.cos(legs[i]) - z * Math.sin(legs[i]) + up);
    assert.ok(Math.abs(Math.min(...feet) + 0.605) < 1e-9, `${feet} at ${t.toFixed(2)} s`);
  });
});

test('the air comes and goes', () => {
  assert.equal(gust(0), 0);
  assert.equal(gust(GUST.lasts), 0);
  assert.ok(gust(GUST.lasts * 0.4) > 0.8);
  assert.ok(GUST.every > 3 * GUST.lasts, 'most of the time there is none');
  for (let t = 0; t < 20; t += 0.1) for (let i = 0; i < 5; i++) for (const a of wave(i, t, 1, i % 2 === 0)) assert.ok(Math.abs(a) < 0.26);
});

test('the paper has a whole program on it in each of the four languages, and it runs', () => {
  assert.deepEqual([...LANGUAGES].sort(), ['c', 'java', 'javascript', 'python']);
  for (const l of LANGUAGES) {
    assert.ok(SHEETS[l].length * TYPE.line <= QUARTER.h, `${l} fits its sheet`);
    const text = SHEETS[l].join('\n');
    for (const [a, b] of ['()', '{}', '[]']) assert.equal(text.split(a).length, text.split(b).length, `${l}: ${a}${b}`);
    assert.match(text, /hello/i);
  }
  const said = [];
  new Function('console', SHEETS.javascript.join('\n'))({ log: (x) => said.push(x) });
  assert.deepEqual(said, ['Hello, world', 'Hello, world', 'Hello, world']);
});
