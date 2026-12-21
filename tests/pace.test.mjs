import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pace, restingPace } from '../src/lib/stage/pace.ts';

/**
 * A made-up machine: `gpu` ms to draw a frame at full sharpness (it scales
 * with the pixels), `cpu` ms of other work, a display rate and maybe a cap.
 * `beat` makes frames land only on the display's beat, as some browsers do.
 * Returns the scale after each second.
 */
function run(pace, seconds, { gpu = 5, cpu = 3, hz = 60, cap = Infinity, beat = false, hitch = 0 } = {}) {
  const log = [];
  for (let s = 0; s < seconds; s++) {
    for (let t = 0; t < 1000; ) {
      let ms = Math.max(gpu * pace.scale ** 2, cpu, 1000 / hz, 1000 / cap);
      if (beat) ms = Math.ceil((ms * hz) / 1000 - 1e-6) * (1000 / hz);
      if (hitch && t === 0) ms = hitch;
      pace.push(ms);
      t += ms;
    }
    log.push(pace.scale);
  }
  return log;
}
/** seconds spent below full sharpness */
const dips = (log) => log.filter((v) => v < 1).length;

test('a machine that keeps up is drawn at full sharpness', () => {
  assert.equal(dips(run(new Pace(), 120)), 0);
  assert.equal(dips(run(new Pace(1000 / 120), 120, { hz: 120, gpu: 12 })), 0, 'missing 120 Hz is not slow');
});

test('a cap on the frame rate never costs sharpness', () => {
  assert.equal(dips(run(new Pace(1000 / 30), 120, { cap: 30 })), 0);
  assert.equal(dips(run(new Pace(1000 / 40), 120, { cap: 40 })), 0);
});

test('a cap that arrives later, or that nobody noticed, costs a moment at most', () => {
  const p = new Pace();
  run(p, 30);
  const log = run(p, 180, { cap: 30 });
  assert.ok(dips(log) <= 3, `${dips(log)} s below full`);
  assert.equal(p.scale, 1);
  assert.ok(dips(run(new Pace(), 180, { cap: 30 })) <= 3);
});

test('a busy main thread is not mistaken for a slow graphics chip', () => {
  const log = run(new Pace(), 180, { cpu: 30 });
  assert.ok(dips(log) <= 3, `${dips(log)} s below full`);
});

test('a slow graphics chip gets fewer pixels, as few as it needs', () => {
  for (const beat of [false, true]) {
    const p = new Pace();
    run(p, 20, { gpu: 26, beat });
    const log = run(p, 100, { gpu: 26, beat });
    assert.ok(dips(log) > 85, `beat ${beat}: full sharpness only in passing, to see whether it fits again: ${log.join(' ')}`);
    assert.ok(Math.min(...log) >= 0.7, 'not coarser than it has to be');
  }
  const slower = new Pace();
  run(slower, 20, { gpu: 60 });
  assert.equal(slower.scale, 0.55);
});

test('a slow spell passes and the sharpness comes back', () => {
  const p = new Pace();
  run(p, 10);
  run(p, 12, { gpu: 40 });
  assert.ok(p.scale < 1);
  run(p, 40);
  assert.equal(p.scale, 1);
});

test('single hitches change nothing', () => {
  assert.equal(dips(run(new Pace(), 60, { hitch: 400 })), 0);
});

test('the resting pace is read from the callbacks before anything is drawn', () => {
  const at = (...d) => d.reduce((t, x) => [...t, t.at(-1) + x], [0]);
  assert.equal(Math.round(restingPace(at(33.4, 33.3, 120, 33.3, 33.3))), 33);
  assert.equal(Math.round(restingPace(at(16.7, 90, 16.6, 16.7, 50, 16.7))), 17);
  assert.equal(restingPace(at(16.7, 16.7)), 0);
});
