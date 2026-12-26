import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BONES, HEIGHT, LANDS, LEAVES, LIMB, P, POINTS, Player, RECOVERS, SOLE } from '../src/lib/stage/scenes/chromaticity.player.ts';

const FRAME = 1 / 60;
/** a stride takes 0.64 s */
const STRIDE = 0.64;
const at = (p, n) => [...p.at.slice(P[n] * 3, P[n] * 3 + 3)];
const far = (p, a, b) => Math.hypot(...at(p, a).map((x, i) => x - at(p, b)[i]));
const lowest = (p) => Math.min(at(p, 'ankle_l')[1], at(p, 'ankle_r')[1]);
/** running, then a jump, and running on; now and then it aims, and the shot pushes its arm */
const life = (each) => {
  const p = new Player();
  for (let t = 0; t < 7; t += FRAME) {
    if (Math.abs(t - 2) < FRAME / 2) p.jump();
    const want = (t > 0.6 && t < 1.5) || t > 5 ? 1 : 0;
    p.aims += (want - p.aims) * (1 - Math.exp(-9 * FRAME));
    p.kick = Math.max(0, Math.sin((t - 1.1) * 14)) * (t > 1.1 && t < 1.32 ? 0.8 : 0);
    p.step(FRAME, t / STRIDE);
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
    const wide = far(p, 'shoulder_l', 'shoulder_r');
    assert.ok(Math.abs(wide - 0.114) < 0.003, `its shoulders are ${wide} m wide at ${t.toFixed(2)} s`);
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

test('it runs: legs and arms take turns, and arms go against legs', () => {
  const p = new Player();
  const seen = { knee: [], hand: [], hips: [] };
  for (let i = 0; i < 100; i++) {
    p.step(FRAME, i / 100);
    seen.knee.push([at(p, 'knee_l')[1], at(p, 'knee_r')[1]]);
    seen.hand.push([at(p, 'wrist_l')[2] - at(p, 'shoulder_l')[2], at(p, 'wrist_r')[2] - at(p, 'shoulder_r')[2]]);
    seen.hips.push((at(p, 'hip_l')[1] + at(p, 'hip_r')[1]) / 2);
  }
  const top = (list, k) => list.reduce((best, x, i) => (x[k] > list[best][k] ? i : best), 0) / 100;
  const apart = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  assert.ok(Math.abs(apart(top(seen.knee, 0), top(seen.knee, 1)) - 0.5) < 0.03, 'one knee, then the other');
  assert.ok(Math.abs(apart(top(seen.hand, 0), top(seen.hand, 1)) - 0.5) < 0.03, 'one hand, then the other');
  assert.ok(apart(top(seen.knee, 0), top(seen.hand, 1)) < 0.14, 'the right hand goes with the left knee');
  const lift = Math.max(...seen.knee.map((x) => x[0])) - Math.min(...seen.knee.map((x) => x[0]));
  assert.ok(lift > 0.03, `its knees hardly move: ${lift}`);
  const bob = Math.max(...seen.hips) - Math.min(...seen.hips);
  assert.ok(bob > 0.008 && bob < 0.024, `${bob}`);
});

test('its feet are on the ground or a finger above it, except in a jump', () => {
  let light = 0;
  life((p, t) => {
    assert.ok(lowest(p) > SOLE - 1e-3, `a foot in the ground at ${t.toFixed(2)} s`);
    if (!p.up) assert.ok(lowest(p) < SOLE + 0.032, `it floats at ${t.toFixed(2)} s: ${lowest(p)}`);
    if (!p.up && lowest(p) > SOLE + 0.006) light++;
  });
  assert.ok(light > 10 && light < 160, `both feet are off the ground for ${light} frames of 420`);
});

test('to shoot, its right hand points straight ahead, and gives a little', () => {
  const p = new Player();
  p.aims = 1;
  for (let i = 0; i < 20; i++) {
    p.kick = 0;
    p.step(0, i / 20);
    const [s, w] = [at(p, 'shoulder_r'), at(p, 'wrist_r')];
    assert.ok(w[2] - s[2] > 0.145 && Math.abs(w[1] - s[1]) < 0.02, `${w} ${s}`);
    p.kick = 1;
    p.step(0, i / 20);
    const k = at(p, 'wrist_r');
    assert.ok(k[1] > w[1] + 0.02 && k[2] < w[2] - 0.02 && Math.hypot(k[1] - w[1], k[2] - w[2]) < 0.07);
  }
});

test('a jump goes up and comes down, and the camera has seen it while it was up', () => {
  const p = new Player();
  p.step(FRAME, 0.4);
  const hips = at(p, 'hip_l')[1];
  assert.equal(p.seen, 0);
  assert.ok(p.jump());
  assert.equal(p.jump(), false, 'one at a time');
  let [top, low] = [0, 9];
  for (let t = 0; t < RECOVERS + 0.05; t += FRAME) {
    p.step(FRAME, 0.4);
    top = Math.max(top, at(p, 'hip_l')[1] - hips);
    low = Math.min(low, at(p, 'hip_l')[1] - hips);
    if (p.up && p.t > LEAVES + 0.08 && p.t < LANDS) assert.ok(p.seen > 0.99);
  }
  assert.ok(low < -0.04, 'it goes down first');
  assert.ok(top > HEIGHT * 0.9 && top < HEIGHT * 1.35, `${top}`);
  assert.equal(p.doing, 'run');
  assert.equal(p.seen, 0);
});
