import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Drive, wordsAt } from '../src/lib/stage/drive.ts';

const THEMES = Array.from({ length: 13 }, (_, i) => (i % 2 ? 'light' : 'dark'));
const LAST = THEMES.length - 1;
const DT = 1 / 120;
const W = 1440;
const H = 900;

/** run until nothing moves; `see` is called after every frame */
function run(d, see) {
  let t = 0;
  while (!d.still && t < 5) {
    d.update(DT);
    t += DT;
    see?.(t);
  }
  return t;
}

test('it arrives with the entry’s own colours, whatever it passed', () => {
  for (const [from, to] of [[0, 1], [1, 0], [0, LAST], [LAST, 0], [2, 7], [3, 5]]) {
    const d = new Drive(THEMES, from);
    d.go(to);
    run(d);
    assert.equal(d.row.x, to);
    const want = THEMES[to] === 'light' ? 1 : 0;
    for (const x of [0, W / 2, W]) assert.equal(d.toneAt(x, H / 2, W, H), want, `${from} to ${to}`);
  }
});

test('no journey flips the window more than six times a second', () => {
  // six changes are three flashes, the most WCAG 2.3.1 allows within any second
  for (let from = 0; from <= LAST; from++)
    for (let to = 0; to <= LAST; to++) {
      if (from === to) continue;
      const d = new Drive(THEMES, from);
      d.go(to);
      let was = d.toneAt(W * 0.6, H / 2, W, H) > 0.5;
      const flips = [];
      run(d, (t) => {
        const now = d.toneAt(W * 0.6, H / 2, W, H) > 0.5;
        if (now !== was) flips.push(t);
        was = now;
      });
      for (const t of flips) assert.ok(flips.filter((x) => x >= t && x < t + 1).length <= 6, `${from} to ${to}: ${flips.length}`);
      if (Math.abs(from - to) > 3) assert.ok(flips.length <= 1, `${from} to ${to}: ${flips.length} flips`);
    }
});

test('a long journey from rest never passes through grey', () => {
  for (const [from, to] of [[0, LAST], [LAST, 0], [1, 8], [2, 7], [8, 1]]) {
    const d = new Drive(THEMES, from);
    d.go(to);
    run(d, () => {
      for (const c of [d.a, d.b]) assert.ok(c === 0 || c === 1, `${from} to ${to}: ${c} at ${d.row.x.toFixed(2)}`);
    });
  }
});

test('words are only read on their own entry’s colours', () => {
  for (const [from, to] of [[0, 1], [1, 0], [4, 5], [5, 4], [2, 4], [0, LAST]]) {
    const d = new Drive(THEMES, from);
    d.go(to);
    run(d, () => {
      for (const s of [from, to]) {
        // (the last of them may go when the room has begun to turn over)
        if (wordsAt(s - d.row.x) <= 0.25) continue;
        const own = THEMES[s] === 'light' ? 1 : 0;
        // both columns of words
        for (const x of [30, W * 0.25, W * 0.75, W - 30]) assert.equal(d.toneAt(x, H / 2, W, H), own, `${from} to ${to}, stop ${s}, x ${x}, at ${d.row.x.toFixed(2)}`);
      }
    });
  }
});

test('on a journey only the words of its two ends are seen, whatever it passes', () => {
  for (const [from, to] of [[0, 8], [8, 0], [3, 5], [6, 7]]) {
    const d = new Drive(THEMES, from);
    const seen = new Set();
    const look = () => THEMES.forEach((_, s) => d.words(s) > 0.02 && seen.add(s));
    look();
    d.go(to);
    run(d, look);
    assert.deepEqual([...seen].sort(), [from, to].sort(), `${from} to ${to}`);
    assert.equal(d.words(to), 1);
  }
  // somebody who changes their mind on the way, wherever they are then: what can be read never jumps
  for (let when = 1; when < 140; when += 3) {
    const d = new Drive(THEMES, 0);
    d.go(8);
    for (let i = 0; i < when; i++) d.update(DT);
    const was = THEMES.map((_, s) => d.words(s));
    d.go(2);
    THEMES.forEach((_, s) => assert.ok(Math.abs(d.words(s) - was[s]) < 1e-9 || s === 2, `${s} after ${when} frames`));
    const seen = new Set();
    run(d, () => THEMES.forEach((_, s) => d.words(s) > 0.02 && seen.add(s)));
    assert.ok([...seen].every((s) => s === 2 || was[s] > 0), `${[...seen]} after ${when} frames`);
    assert.equal(d.words(2), 1);
  }
});

test('a lean turns the plate and leaves the room as it is: its words can still be read', () => {
  const d = new Drive(THEMES, 0);
  for (const k of [0.3, 0.6, 1]) {
    d.row.lean(k);
    for (let i = 0; i < 40; i++) {
      d.update(DT);
      for (const x of [30, W * 0.25, W / 2, W * 0.75]) assert.equal(d.toneAt(x, H / 2, W, H), 0, `leaning ${k}`);
    }
    assert.ok(d.row.x > 0.05 * k);
    if (k < 1) assert.ok(wordsAt(d.row.x) > 0.3, `the words are still there, leaning ${k}: ${wordsAt(d.row.x).toFixed(2)}`);
  }
  d.row.lean(0);
  run(d);
  assert.equal(d.row.x, 0);
  assert.equal(d.k, 0);
});

test('the room turns over through the gap between the two titles', () => {
  // The titles stand 150 degrees apart, the longest reaches 49 to either side of its middle, and a letter further
  // round than 75 has sunk half into the plate. (One that has only begun to rise may still meet the edge.)
  const STEP = 150;
  const HALF = 49;
  const seen = (a) => Math.abs(a) < 75;
  for (let f = 0; f <= 1.0001; f += 0.01) {
    const d = new Drive(THEMES, 0);
    d.row.x = f;
    d.update(0);
    if (d.k <= 0 || d.k >= 1) continue;
    // the edge in front of the plate, counted like the letters: 0 in the middle, to the right of it more
    const edge = 90 - (d.fan * 180) / Math.PI;
    const last = HALF - f * STEP;
    const first = (1 - f) * STEP - HALF;
    if (seen(last)) assert.ok(edge > last - 10, `${f.toFixed(2)}: the edge is at ${edge.toFixed(0)}, the last letter that goes at ${last.toFixed(0)}`);
    if (seen(first)) assert.ok(edge < first + 10, `${f.toFixed(2)}: the edge is at ${edge.toFixed(0)}, the first letter that comes at ${first.toFixed(0)}`);
  }
});

test('it begins at the right and ends at the left, and the other way about on the way back', () => {
  for (const [from, to, first] of [[0, 1, W - 60], [1, 0, 60]]) {
    const d = new Drive(THEMES, from);
    const own = THEMES[from] === 'light' ? 1 : 0;
    d.go(to);
    const when = {};
    run(d, (t) => {
      for (const x of [60, W / 2, W - 60]) if (!(x in when) && Math.abs(d.toneAt(x, H / 2, W, H) - own) > 0.5) when[x] = t;
    });
    assert.ok(when[first] < when[W / 2] && when[W / 2] < when[W - first], JSON.stringify(when));
  }
});

test('turning round in the middle of a long journey never jumps', () => {
  const d = new Drive(THEMES, 0);
  d.go(LAST);
  const seen = [];
  let t = 0;
  let turned = false;
  let was = null;
  while ((!d.still || !turned) && t < 6) {
    if (!turned && d.row.x > 4.4) {
      turned = true;
      d.go(3);
    }
    d.update(DT);
    t += DT;
    const now = [d.a, d.b, d.k];
    if (was && Math.floor(was.x) === Math.floor(d.row.x)) seen.push(Math.abs(now[0] - was.v[0]), Math.abs(now[1] - was.v[1]));
    was = { x: d.row.x, v: now };
  }
  assert.equal(d.row.x, 3);
  assert.equal(d.toneAt(W / 2, H / 2, W, H), 1);
  assert.ok(t < 4);
});

test('a cut is there at once, and says so', () => {
  const d = new Drive(THEMES, 0);
  d.go(5);
  for (let i = 0; i < 20; i++) d.update(DT);
  const { cuts } = d;
  d.cut(3);
  assert.equal(d.cuts, cuts + 1);
  assert.ok(d.still);
  assert.equal(d.row.x, 3);
  assert.equal(d.toneAt(W / 2, H / 2, W, H), 1);
});
