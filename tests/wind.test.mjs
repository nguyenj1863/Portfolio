import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINE, RISE, SLIDE, SPIN, TIP, Wind } from '../src/lib/stage/scenes/roblox.wind.ts';

const run = (w, secs, each) => {
  for (let i = 0; i < secs * 60; i++) {
    w.step(1 / 60);
    each?.(i / 60);
  }
};

test('without a push the island is at rest, with its blades turning slowly', () => {
  const w = new Wind();
  run(w, 4);
  assert.ok(w.still);
  assert.equal(w.spin, SPIN.calm);
  assert.equal(w.hero.mood, 'stands');
});

test('for a visitor who wants less motion the blades stand still, until somebody sets them going', () => {
  const w = new Wind();
  w.hush(true);
  run(w, 3, () => w.hush(true));
  assert.equal(w.angle, 0);
  w.blow();
  let most = 0;
  run(w, 24, () => {
    w.hush(true);
    most = Math.max(most, w.spin);
  });
  assert.ok(most > SPIN.full * 0.85, `spin ${most}`);
  assert.ok(w.spin < 0.001, `and they stand again: ${w.spin}`);
  w.hush(false);
  run(w, 12);
  assert.ok(Math.abs(w.spin - SPIN.calm) < 0.01, `with motion again they turn as before: ${w.spin}`);
});

test('a push: the blades speed up, everything answers, and all of it comes back', () => {
  const w = new Wind();
  w.blow();
  const most = { spin: 0, lift: 0, tip: 0, line: 0, hang: 0, at: 0 };
  const moods = [];
  run(w, 16, () => {
    most.spin = Math.max(most.spin, w.spin);
    most.lift = Math.max(most.lift, w.lift);
    most.tip = Math.max(most.tip, w.tip);
    most.line = Math.max(most.line, Math.abs(w.line.s));
    most.hang = Math.max(most.hang, Math.abs(w.hang));
    most.at = Math.max(most.at, w.hero.at);
    if (moods.at(-1) !== w.hero.mood) moods.push(w.hero.mood);
    assert.ok(w.hero.at >= 0 && w.hero.at <= SLIDE + 1e-9);
  });
  assert.ok(most.spin > SPIN.full * 0.85, `spin ${most.spin}`);
  assert.ok(most.lift > RISE * 0.7 && most.lift < RISE * 1.5, `lift ${most.lift}`);
  assert.ok(most.tip > TIP * 0.7 && most.tip < TIP * 1.6, `tip ${most.tip}`);
  assert.ok(most.line > 0.08 && most.line < 0.7, `the anchor swings ${most.line}`);
  assert.ok(most.hang < 0.7, `the anchor against its line ${most.hang}`);
  assert.ok(most.at > SLIDE * 0.9, `the player slides ${most.at}`);
  assert.deepEqual(moods, ['stands', 'braces', 'teeters', 'falls', 'lies', 'rises', 'walks', 'stands']);
  assert.ok(w.still, JSON.stringify(w));
});

test('the comedy is brief', () => {
  const w = new Wind();
  w.blow();
  let home = 0;
  let up = 0;
  run(w, 14, (t) => {
    if (!home && t > 1 && w.hero.mood === 'stands') home = t;
    if (!up && w.hero.mood === 'walks') up = t;
  });
  assert.ok(up > 2 && up < 5, `on their feet again after ${up} s`);
  assert.ok(home < 7.5, `back in their place after ${home} s`);
});

test('the anchor swings like a pendulum of its length', () => {
  const w = new Wind();
  w.line.s = 0.2;
  const zeros = [];
  let last = w.line.s;
  run(w, 6, (t) => {
    if (last > 0 && w.line.s <= 0) zeros.push(t);
    last = w.line.s;
  });
  const period = (zeros.at(-1) - zeros[0]) / (zeros.length - 1);
  assert.ok(Math.abs(period - 2 * Math.PI * Math.sqrt(LINE.l / 9.81)) < 0.05, `${period} s`);
});

test('pushed again and again it stays in one piece', () => {
  const w = new Wind();
  for (let k = 0; k < 9; k++) {
    w.blow();
    run(w, 0.4 + k * 0.23, () => {
      for (const v of [w.lift, w.tip, w.line.s, w.line.t, w.hang, w.hero.at, w.hero.lean]) assert.ok(Number.isFinite(v) && Math.abs(v) < 1.2);
    });
  }
  run(w, 20);
  assert.ok(w.still);
});
