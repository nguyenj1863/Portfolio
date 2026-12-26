import test from 'node:test';
import assert from 'node:assert/strict';
import { BURNED, FOLLOWS, GAP, GROUND, JUMPS, LAP, Runner, SHOTS, SLABS, SPEED, STAND, STARTS, STRIDE, burns, groundAt, lapped, passed, toGap, until } from '../src/lib/stage/scenes/chromaticity.run.ts';
import { LEG, ankleAt, around, hipsAt, leaps, runs } from '../src/lib/stage/scenes/chromaticity.gait.ts';
import { sight } from '../src/lib/stage/scenes/motion.ts';

const wide = GAP.from - GAP.to;
const overGap = (r) => toGap(r.way) > LAP - wide;
/** the demonstration as the scene plays it: whoever plays jumps at JUMPS, and the runner a moment later */
const play = (fps, seconds, each, ask = () => false) => {
  const r = new Runner();
  let follow = -1;
  for (let t = 0; t < seconds; t += 1 / fps) {
    const { way } = r;
    r.step(1 / fps);
    if (follow > 0 && (follow -= 1 / fps) <= 0) r.jump();
    if (passed(JUMPS, way, r.way) || ask(t, r)) follow = FOLLOWS;
    each(r, t, way);
  }
  return r;
};

test('a lap is a demonstration of eight to twelve seconds, and ends as it began', () => {
  assert.ok(LAP / SPEED >= 8 && LAP / SPEED <= 12);
  assert.ok(Number.isInteger(Math.round((LAP / STRIDE) * 1e6) / 1e6), 'whole strides, or the legs would jump');
  const laps = [];
  let seen = [];
  play(120, 32, (r, t, way) => {
    if (r.way < way) {
      laps.push(seen);
      seen = [];
    }
    seen.push([r.way, r.y, r.rise, r.phase, r.over]);
  });
  // the first one begins in the middle; the ones after it are the same to a hair
  const [, a, b] = laps;
  assert.equal(a.length, b.length);
  a.forEach((x, i) => x.forEach((v, k) => assert.ok(Math.abs(v - b[i][k]) < 0.02 || Math.abs(Math.abs(v - b[i][k]) - 1) < 0.02, `${i}: ${x} / ${b[i]}`)));
});

test('nobody ever runs or falls into the gap, whenever a visitor makes them jump', () => {
  for (const fps of [30, 60, 144])
    for (let every = 0; every < 7; every++) {
      let next = 0.4;
      let least = 9;
      play(
        fps,
        24,
        (r, t) => {
          assert.ok(Number.isFinite(r.y + r.way + r.rise));
          assert.ok(r.y > GROUND - 0.05, `under the ground at ${t.toFixed(2)} s: ${r.y}`);
          if (!overGap(r)) return;
          assert.equal(r.state, 'leap', `over the gap without a leap at ${t.toFixed(2)} s (${fps} fps, ${every})`);
          least = Math.min(least, r.y);
        },
        (t) => every > 0 && t > next && ((next = t + 0.31 * every), true),
      );
      assert.ok(least > 0.6, `too low over the gap: ${least} (${fps} fps, ${every})`);
    }
});

test('one jump at a time, and it begins with the next step', () => {
  const r = new Runner();
  for (let i = 0; i < 40; i++) {
    r.ready(18 + i * 0.13);
    assert.ok(r.jump());
    assert.equal(r.jump(), false);
    let t = 0;
    while (r.state === 'crouch') (r.step(1 / 240), (t += 1 / 240));
    assert.ok(t > 0.02 && t < 0.4, `${t}`);
    // the knee of one leg or the other is in front
    assert.ok(Math.min(Math.abs(r.phase - 0.931), Math.abs(r.phase - 0.431)) < 0.02, `${r.phase}`);
    let top = 0;
    const from = r.y;
    while (r.state === 'leap') (r.step(1 / 240), (top = Math.max(top, r.y - from)));
    // (a little less over the ground it leaves when it ends on a lower slab)
    assert.ok(top > 0.8 && top < 1.4, `${top}`);
    assert.ok(Math.abs(r.y - groundAt(STAND.z - r.way)) < 0.12);
  }
});

test('a foot on the ground stays where it is, and nobody floats', () => {
  // from the moment it comes down until it leaves, the ground goes by exactly as fast as the foot goes back
  for (let p = 0.01; p < 0.2; p += 0.01) {
    const back = (ankleAt(p).ahead - ankleAt(p + 0.01).ahead) / (0.01 * STRIDE);
    assert.ok(Math.abs(back - 1) < 0.22, `it slides at ${p.toFixed(2)}: ${back.toFixed(2)}`);
  }
  for (let p = 0; p < 1; p += 0.01) {
    const low = Math.min(ankleAt(p).above, ankleAt(p + 0.5).above);
    assert.ok(low >= LEG.ankle, `a foot in the ground at ${p.toFixed(2)}`);
    assert.ok(low < LEG.ankle + 0.2);
    // the knees bend to the back only, and no leg is torn
    for (const pose of [runs(p), leaps(true, p), leaps(false, p)]) {
      assert.ok(pose.knee > 0.02 && pose.knee < 2.4, `${p} ${pose.knee}`);
      assert.ok(pose.thigh > -0.9 && pose.thigh < 1.4, `${p} ${pose.thigh}`);
    }
    // controlled: a few hundredths of a metre up and down
    assert.ok(hipsAt(p) > 0.74 && hipsAt(p) < 0.84);
  }
  const once = [...Array(200)].map((_, i) => runs(i / 200));
  once.forEach((a, i) => {
    const b = once[(i + 1) % 200];
    for (const k of ['thigh', 'knee', 'toes']) assert.ok(Math.abs(a[k] - b[k]) < 0.12, `${k} jumps at ${i / 200}`);
  });
  assert.ok(Math.abs(around([1, 2, 3], 0) - around([1, 2, 3], 1)) < 1e-9);
});

test('crystals and the jump take turns', () => {
  const marks = [...SHOTS, JUMPS].sort((a, b) => a - b);
  marks.forEach((m, i) => {
    const gap = lapped(marks[(i + 1) % marks.length] - m) / SPEED;
    assert.ok(gap > 1.8, `only ${gap.toFixed(2)} s between two things that happen`);
  });
  // the first one comes soon, but not at once
  const first = until(SHOTS, STARTS) / SPEED;
  assert.ok(first > 1.2 && first < 2.2, `${first}`);
  const seen = [];
  play(60, 19.2, (r, t, way) => SHOTS.forEach((s) => passed(s, way, r.way) && seen.push(s)));
  assert.deepEqual(seen, [13, 35, 13, 35], 'each once in a lap, at any rate');
  assert.equal(until([10], 9, 5), LAP + 1, 'not the one that is too near');
});

test('the readout rises as slowly as it does in the game', () => {
  const lap = burns(LAP / SPEED);
  assert.ok(lap > 0.8 && lap < 1.8, `${lap} kcal in a lap`);
  // 70 kg, at the game's full speed: MET 7.5
  assert.ok(Math.abs(burns(60, 1) - 9.19) < 0.01);
  assert.equal(BURNED.from, 12.4);
});

test('the slabs are the ones of the level, in order, without a hole one could fall into', () => {
  for (let i = 1; i < SLABS.length; i++) {
    const [, d0, , z0] = SLABS[i - 1];
    const [, d1, , z1] = SLABS[i];
    assert.ok(z1 < z0);
    assert.ok(z0 - d0 / 2 - (z1 + d1 / 2) < 0.9);
  }
  assert.ok(SLABS.at(-1)[3] - SLABS.at(-1)[1] / 2 > GAP.from - LAP);
  assert.equal(groundAt(GAP.from - 0.5), -3);
  assert.equal(groundAt(GAP.from - 0.5 - LAP * 3), -3);
});

test('what lies behind the window is found where one sees it in the window', () => {
  const eye = { x: 0.8, y: 0.4, z: 2 };
  const seen = sight(eye, { x: -0.4, y: -0.2, z: -0.5 }, 0);
  assert.ok(Math.abs(seen.x - -0.16) < 1e-9 && Math.abs(seen.y - -0.08) < 1e-9 && seen.z === 0, JSON.stringify(seen));
  // and the other way: through that place one sees it again
  const back = sight(eye, { ...seen }, -0.5);
  assert.ok(Math.abs(back.x - -0.4) < 1e-9 && Math.abs(back.y - -0.2) < 1e-9);
});
