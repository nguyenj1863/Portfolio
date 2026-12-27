// node --test tests/   (Node 22.18+ strips the TypeScript types of the modules under test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WheelGesture, releaseSpeed, swipeStep, touchKind, trace, wheelPixels, wordsScroll } from '../src/lib/stage/gesture.ts';

/** feed a list of [dy, t] events; return the steps that fired */
function run(g, events) {
  const out = [];
  for (const [dy, t] of events) {
    const d = g.push(dy, t);
    if (d) out.push([d, t]);
  }
  return out;
}

/** a trackpad swipe: a short push, then a long inertial tail that decays (16 ms apart) */
function swipe(t0, sign = 1, peak = 70, frames = 70) {
  const ev = [];
  for (let k = 0; k < frames; k++) {
    const push = k < 6 ? (k + 1) / 6 : Math.pow(0.94, k - 6);
    const dy = Math.max(1, Math.round(peak * push)) * sign;
    ev.push([dy, t0 + k * 16]);
  }
  return ev;
}

test('one notch of a mouse wheel is a step at once', () => {
  assert.deepEqual(run(new WheelGesture(), [[100, 0]]), [[1, 0]]);
  assert.deepEqual(run(new WheelGesture(), [[-120, 0]]), [[-1, 0]]);
});

test('a slow roll of a few notches is one step, not one for each', () => {
  for (const gap of [40, 90, 150, 220]) {
    const g = new WheelGesture();
    assert.equal(run(g, [0, 1, 2, 3].map((k) => [100, k * gap])).length, 1, `${gap} ms apart`);
  }
});

test('notches the visitor makes one by one are a step each', () => {
  const g = new WheelGesture();
  assert.equal(run(g, [[100, 0], [100, 500], [100, 1400]]).length, 3);
});

test('part of a notch, or a light touch of a trackpad, only leans the row', () => {
  const g = new WheelGesture();
  assert.deepEqual(run(g, [[30, 0], [30, 16], [25, 32]]), []);
  assert.ok(g.pull(50) > 0.8, 'it leans');
  assert.equal(g.pull(130), 0, 'and lets go');
});

test('a whole trackpad swipe, momentum included, moves exactly one stop', () => {
  const g = new WheelGesture();
  const steps = run(g, swipe(0));
  assert.equal(steps.length, 1);
  assert.equal(steps[0][0], 1);
});

test('small deltas add up to a step, and lean the row further as they do', () => {
  const g = new WheelGesture();
  const pulls = [];
  for (let k = 0; k < 9; k++) {
    assert.equal(g.push(11, k * 16), 0);
    pulls.push(g.pull(k * 16));
  }
  assert.deepEqual(pulls, [...pulls].sort((a, b) => a - b));
  assert.equal(g.push(11, 9 * 16), 1);
  assert.equal(g.pull(9 * 16), 0, 'a step takes over from the pull');
});

test('a pull that stops short is let go and forgotten', () => {
  const g = new WheelGesture();
  assert.deepEqual(run(g, [[20, 0], [20, 16], [20, 32]]), []);
  assert.equal(g.pull(300), 0);
  assert.deepEqual(run(g, [[60, 1500]]), []);
});

test('changing direction half way starts again', () => {
  const g = new WheelGesture();
  assert.deepEqual(run(g, [[80, 0], [-80, 30]]), []);
  assert.ok(g.pull(30) < 0);
});

test('a second swipe after the first has settled moves again', () => {
  const g = new WheelGesture();
  const steps = run(g, [...swipe(0), ...swipe(70 * 16 + 400)]);
  assert.equal(steps.length, 2);
});

test('a fresh swipe during the first one’s momentum is recognised at once', () => {
  const g = new WheelGesture();
  const first = swipe(0, 1, 70, 30);
  // the tail has decayed to a few pixels a frame when the hand pushes again
  const second = swipe(30 * 16, 1, 70, 40);
  const steps = run(g, [...first, ...second]);
  assert.equal(steps.length, 2);
});

test('reversing direction steps back immediately', () => {
  const g = new WheelGesture();
  const steps = run(g, [...swipe(0, 1, 70, 20), ...swipe(20 * 16, -1, 70, 20)]);
  assert.deepEqual(
    steps.map((s) => s[0]),
    [1, -1],
  );
});

test('wheel notches far apart are separate steps; a fast spin is not a burst of them', () => {
  const g = new WheelGesture();
  assert.equal(run(g, [[100, 0], [100, 60], [100, 700], [100, 760], [100, 1400], [100, 1460]]).length, 3);
  const g2 = new WheelGesture();
  // a free-spinning wheel: one notch every 20 ms for half a second
  const spin = Array.from({ length: 25 }, (_, k) => [100, k * 20]);
  assert.equal(run(g2, spin).length, 1);
});

test('hold() swallows what is still arriving until the wheel goes quiet', () => {
  const g = new WheelGesture();
  g.hold(0);
  assert.equal(run(g, swipe(0)).length, 0);
  assert.equal(run(g, [[120, 70 * 16 + 300]]).length, 1);
});

test('the rising start of one swipe never counts as a second swipe', () => {
  const g = new WheelGesture();
  // a slow, long push: small deltas that keep growing for a while
  const ev = Array.from({ length: 30 }, (_, k) => [Math.round(4 + k * 3), k * 16]);
  assert.equal(run(g, ev).length, 1);
});

test('jitter in a momentum tail is not a new swipe', () => {
  const g = new WheelGesture();
  const tail = [6, 4, 7, 3, 8, 4, 9, 3, 6, 2, 5, 2, 4];
  const ev = [...swipe(0, 1, 70, 40), ...tail.map((d, k) => [d, 40 * 16 + k * 16])];
  assert.equal(run(g, ev).length, 1);
});

/** what a page sees that misses frames: the events of a missed frame arrive merged into one */
function merged(events, sizes) {
  const out = [];
  for (let i = 0, k = 0; i < events.length; k++) {
    const group = events.slice(i, (i += sizes[k % sizes.length]));
    out.push([group.reduce((sum, [dy]) => sum + dy, 0), group.at(-1)[1]]);
  }
  return out;
}

test('a page that misses frames still takes one swipe for one step', () => {
  for (const peak of [40, 90, 200, 400])
    for (const sizes of [[1, 1, 1, 3], [1, 2, 1, 1, 5], [4, 1], [1, 1, 1, 1, 1, 7]]) {
      const g = new WheelGesture();
      assert.equal(run(g, merged(swipe(0, 1, peak), sizes)).length, 1, `peak ${peak}, merged ${sizes}`);
    }
});

test('a page that was blocked takes the rest of a swipe for what it is', () => {
  const g = new WheelGesture();
  const all = swipe(0, 1, 160, 80);
  // it heard the first 12 events, then nothing for 25 frames, which arrive as one
  assert.equal(run(g, all.slice(0, 12)).length, 1);
  const lump = all.slice(12, 37);
  assert.equal(g.push(lump.reduce((sum, [dy]) => sum + dy, 0), lump.at(-1)[1], 400), 0);
  assert.equal(run(g, all.slice(37)).length, 0);
});

test('soft swipes in a row are a step each', () => {
  const g = new WheelGesture();
  const soft = (t0) => swipe(t0, 1, 16, 70);
  const ev = [...soft(0).filter((e) => e[1] < 480), ...soft(500).filter((e) => e[1] < 980), ...soft(1000)];
  assert.equal(run(g, ev).length, 3);
});

test('fingers that keep pulling unevenly are still one swipe', () => {
  const g = new WheelGesture();
  const ev = Array.from({ length: 55 }, (_, k) => [Math.round(26 * (1 + 0.3 * Math.sin(k / 3))), k * 16]);
  assert.equal(run(g, ev).length, 1);
});

test('the notches of a wheel have no momentum, however unevenly they come', () => {
  const g = new WheelGesture();
  let t = 0;
  const ev = [20, 140, 30, 25, 90, 18, 150, 20, 20, 60].map((gap) => [100, (t += gap)]);
  assert.equal(run(g, ev).length, 1);
});

test('wheel deltas in lines or pages become pixels', () => {
  assert.equal(wheelPixels({ deltaY: 3, deltaMode: 1 }, 800), 102);
  assert.equal(wheelPixels({ deltaY: 1, deltaMode: 2 }, 800), 800);
  assert.equal(wheelPixels({ deltaY: 42, deltaMode: 0 }, 800), 42);
});

test('a whole notch counts as one whatever the zoom and the display scale make of it', () => {
  for (const [deltaY, wheelDeltaY] of [[53, -120], [66.67, -120], [80, -120], [100, -120], [125, -120]]) assert.ok(wheelPixels({ deltaY, deltaMode: 0, wheelDeltaY }, 800) >= 100, `${deltaY}`);
  assert.equal(wheelPixels({ deltaY: -80, deltaMode: 0, wheelDeltaY: 120 }, 800), -100);
  assert.equal(wheelPixels({ deltaY: 200, deltaMode: 0, wheelDeltaY: -240 }, 800), 200);
  assert.equal(wheelPixels({ deltaY: 12, deltaMode: 0, wheelDeltaY: -120 }, 800), 12, 'too light for a notch');
  // a trackpad's are smaller, and none of them is a notch
  assert.equal(wheelPixels({ deltaY: 13, deltaMode: 0, wheelDeltaY: -39 }, 800), 13);
  assert.equal(wheelPixels({ deltaY: 41, deltaMode: 0, wheelDeltaY: -123 }, 800), 41);
});

test('a touch declares itself after a few pixels', () => {
  assert.equal(touchKind(3, 4), 'undecided');
  assert.equal(touchKind(4, -30), 'vertical');
  assert.equal(touchKind(30, 8), 'horizontal');
});

/** what a finger that passes through these places (px from where it began) is taken for */
const path = (...places) => places.map(([x, y]) => touchKind(x, y)).find((k) => k !== 'undecided') ?? 'undecided';

test("a thumb's arc is a swipe upward, although it sets off sideways", () => {
  assert.equal(path([-9, -2], [-14, -11], [-19, -30], [-24, -90]), 'vertical');
  assert.equal(path([10, -4], [17, -13], [22, -22], [30, -80]), 'vertical');
});

test('sideways has to be meant', () => {
  assert.equal(path([-10, 1], [-15, 2]), 'undecided', 'too little to tell');
  assert.equal(path([-10, 1], [-22, 4]), 'horizontal');
  assert.equal(path([20, 16]), 'undecided', 'neither one nor the other yet');
  assert.equal(path([20, 16], [40, 30]), 'horizontal', 'long enough to be sure');
});

test('the speed of a release is that of the last moment', () => {
  const trail = [];
  for (let t = 0; t <= 200; t += 16) trace(trail, t, 0, t < 100 ? 0 : -(t - 100));
  assert.ok(Math.abs(releaseSpeed(trail, 200).y + 1) < 0.1);
  assert.equal(releaseSpeed(trail, 400).y, 0, 'it had stopped before it lifted');
  assert.deepEqual(releaseSpeed([], 0), { x: 0, y: 0 });
});

test('a finger: far enough or quick enough is a step, anything else springs back', () => {
  assert.equal(swipeStep(-160, 0, 800), 1);
  assert.equal(swipeStep(160, 0, 800), -1);
  assert.equal(swipeStep(-40, -0.8, 800), 1, 'a quick flick');
  assert.equal(swipeStep(-40, -0.05, 800), 0, 'a small slow drag');
  assert.equal(swipeStep(-10, -0.9, 800), 0, 'a twitch');
  assert.equal(swipeStep(-160, 0.6, 800), 0, 'it came back before it lifted');
  assert.equal(swipeStep(-66, 0, 800), 1, 'slow, but as far as a thumb goes comfortably');
});

test('how far a slow swipe goes is a share of the window, within what a thumb can do', () => {
  assert.equal(swipeStep(-30, 0, 320), 0);
  assert.equal(swipeStep(-34, 0, 320), 1, 'a phone on its side');
  assert.equal(swipeStep(-52, 0, 695), 0);
  assert.equal(swipeStep(-58, 0, 695), 1);
  assert.equal(swipeStep(-66, 0, 1366), 1, 'a tablet');
});

test('one that ended up going across was not meant for the page', () => {
  assert.equal(swipeStep(-60, -0.1, 695, 90), 0);
  assert.equal(swipeStep(-90, -0.1, 695, 60), 1);
});

/** a box of words `tall` high, of which 200 show, scrolled to `at`, in another one */
const box = (tall, at = 0, around = null, fits = false) => {
  const el = { dataset: fits ? { fits: '' } : {}, scrollTop: at, clientHeight: 200, scrollHeight: tall };
  el.closest = () => el;
  el.parentElement = around && { closest: () => around };
  return el;
};

test('the words under the hand scroll first, and then the column they stand in', () => {
  assert.equal(wordsScroll(box(900), 1), true);
  assert.equal(wordsScroll(box(900), -1), false, 'at its top already');
  assert.equal(wordsScroll(box(900, 700), 1), false, 'at its end already');
  assert.equal(wordsScroll(box(900, 700, box(500)), 1), true, 'the list is at its end, the column is not');
  assert.equal(wordsScroll(box(900, 700, box(500, 300)), 1), false);
  assert.equal(wordsScroll(box(200, 0, box(500, 120)), -1), true, 'a list that is all there leaves it to the column');
});

test('to a finger, a hair that is left to scroll is nothing', () => {
  assert.equal(wordsScroll(box(900, 694), 1, true), false);
  assert.equal(wordsScroll(box(900, 694), 1), true, 'a wheel goes to the very end');
  assert.equal(wordsScroll(box(900, 5), -1, true), false);
  assert.equal(wordsScroll(box(900, 600), 1, true), true);
});

test('words that fit do not hold the wheel, even when something sticks out of their box', () => {
  assert.equal(wordsScroll(box(1300, 0, null, true), 1), false);
});

test('away from the words nothing is in the way', () => {
  assert.equal(wordsScroll(null, 1), false);
  assert.equal(wordsScroll({ closest: () => null }, 1), false);
  assert.equal(wordsScroll({}, 1), false, 'the window itself');
});
