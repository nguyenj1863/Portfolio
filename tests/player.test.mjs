import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BONES, HEIGHT, LANDS, LEAVES, LIMB, P, POINTS, Player, RECOVERS, SOLE } from '../src/lib/stage/scenes/chromaticity.player.ts';

const FRAME = 1 / 60;
const at = (p, n) => [...p.at.slice(P[n] * 3, P[n] * 3 + 3)];
const far = (p, a, b) => Math.hypot(...at(p, a).map((x, i) => x - at(p, b)[i]));
const lowest = (p) => Math.min(at(p, 'ankle_l')[1], at(p, 'ankle_r')[1]);
/** a jump, then running, then standing again */
const life = (each) => {
  const p = new Player();
  p.jump();
  for (let t = 0; t < 6; t += FRAME) {
    p.step(FRAME, t > 0.9 && t < 4, t);
    each(p, t);
  }
};

test('the seventeen points the model finds, and lines between them', () => {
  assert.equal(POINTS.length, 17);
  assert.equal(new Set(POINTS).size, 17);
  for (const [a, b] of BONES) assert.ok(a in P && b in P && a !== b);
});

test('its limbs keep their length, whatever it does', () => {
  const long = { thigh: ['hip', 'knee'], shin: ['knee', 'ankle'], upper: ['shoulder', 'elbow'], fore: ['elbow', 'wrist'] };
  life((p, t) => {
    for (const [limb, [a, b]] of Object.entries(long))
      for (const side of ['l', 'r']) assert.ok(Math.abs(far(p, `${a}_${side}`, `${b}_${side}`) - LIMB[limb]) < 1e-3, `${limb} ${side} at ${t.toFixed(2)} s: ${far(p, `${a}_${side}`, `${b}_${side}`)}`);
  });
});

test('knees bend forward, and nothing jumps but the player', () => {
  let last = null;
  life((p, t) => {
    for (const s of ['l', 'r']) {
      const [h, k, a] = ['hip', 'knee', 'ankle'].map((n) => at(p, `${n}_${s}`));
      const u = (k[1] - a[1]) / Math.max(1e-6, h[1] - a[1]);
      assert.ok(k[2] >= a[2] + (h[2] - a[2]) * u - 1e-3, `a knee bends back at ${t.toFixed(2)} s`);
    }
    if (last) for (let i = 0; i < p.at.length; i++) assert.ok(Math.abs(p.at[i] - last[i]) < 0.04, `${POINTS[Math.floor(i / 3)]} moves ${Math.abs(p.at[i] - last[i])} m in a frame at ${t.toFixed(2)} s`);
    last = [...p.at];
  });
});

test('its feet are on the ground, except in a jump', () => {
  life((p, t) => {
    assert.ok(lowest(p) > SOLE - 1e-3, `a foot in the ground at ${t.toFixed(2)} s`);
    if (!p.up) assert.ok(lowest(p) < SOLE + 0.004, `it floats at ${t.toFixed(2)} s: ${lowest(p)}`);
  });
});

test('a jump goes up and comes down, and the camera has seen it while it was up', () => {
  const p = new Player();
  const hips = at(p, 'hip_l')[1];
  assert.equal(p.seen, 0);
  assert.ok(p.jump());
  assert.equal(p.jump(), false, 'one at a time');
  let [top, low] = [0, 9];
  for (let t = 0; t < RECOVERS + 0.05; t += FRAME) {
    p.step(FRAME, false);
    top = Math.max(top, at(p, 'hip_l')[1] - hips);
    low = Math.min(low, at(p, 'hip_l')[1] - hips);
    if (p.up && p.t > LEAVES + 0.08 && p.t < LANDS) assert.ok(p.seen > 0.99);
  }
  assert.ok(low < -0.04, 'it goes down first');
  assert.ok(top > HEIGHT * 0.9 && top < HEIGHT * 1.25);
  assert.equal(p.doing, 'stand');
  assert.equal(p.seen, 0);
  assert.ok(Math.abs(at(p, 'hip_l')[1] - hips) < 0.004);
});
