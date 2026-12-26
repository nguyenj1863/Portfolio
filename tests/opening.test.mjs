import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DOME, WHEN, coming, inside, lifted, lights, lines, settles } from '../src/lib/stage/opening.times.ts';
import { ARM, DISH, FOLDED, FRUIT, SIZE, STANDS, SUGAR, TALL, feeding, handAt, unfold } from '../src/lib/stage/scenes/home.feeding.ts';
import { LINKS } from '../src/lib/stage/scenes/arm.reach.ts';

/*
 * The opening (lib/stage/opening.ts): two and a half seconds, one thing after
 * the other, and nothing under the dome touches it while it is lifted off.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);

test('it is over in two and a half seconds, and everything happens in its order', () => {
  const w = WHEN;
  assert.ok(w.done <= 2.5);
  assert.ok(0 < w.comes && w.comes < w.holds && w.holds <= w.lifts && w.lifts < w.gone);
  // the dome is out of the picture before the lights go down, and the seal is awake by then
  assert.ok(w.gone < w.dims && w.wakes < w.gone && w.wakes > w.lifts + 0.3);
  assert.ok(w.dims < w.dark && w.dark <= w.words && w.stands <= w.done);
});

test('the lights go down once, all the way, and the lines of the room come with the dark', () => {
  let was = 1;
  for (let t = 0; t <= WHEN.done + 1e-9; t += 1 / 120) {
    const l = lights(t);
    assert.ok(l <= was + 1e-12 && l >= 0);
    if (t < WHEN.dims) assert.ok(l === 1 && lines(t) === 0, 'a white studio while there is a dome');
    was = l;
  }
  assert.equal(lights(WHEN.dark), 0);
  assert.equal(lines(WHEN.done), 1);
  assert.equal(settles(WHEN.done), 1);
  assert.equal(settles(WHEN.lifts + 0.3), 0);
});

test('the title is inside the plate until it turns, and in front when the visitor has the site', () => {
  // (letters.ts: beyond 1.62 rad a letter has sunk; the longest half of a name is under one)
  assert.ok(coming(WHEN.turns) > 1.62 + 0.98);
  assert.equal(coming(WHEN.done), 0);
});

/** the arm as balls, as in tests/feeding.test.mjs, only coarser */
function arm(q, open) {
  const hand = { at: V(), way: V(), side: V() };
  const [wrist, elbow] = [V(), V()];
  handAt(q, hand, wrist, elbow);
  const out = [];
  const line = (a, b, r0, r1, name, n = 10) => {
    for (let i = 0; i <= n; i++) out.push({ at: a.clone().lerp(b, i / n), r: r0 + ((r1 - r0) * i) / n, name });
  };
  const x = V(1, 0, 0).applyAxisAngle(Y, q[0]).multiplyScalar(-0.0885);
  const shoulder = ARM.clone().add(V(0, LINKS.s, 0));
  line(shoulder.clone().add(x), elbow.clone().add(x), 0.065, 0.054, 'upper link');
  line(elbow, wrist, 0.055, 0.036, 'forearm');
  line(wrist, wrist.clone().addScaledVector(hand.way, 0.0785), 0.035, 0.035, 'wrist', 3);
  const [px, py] = [0.041, 0.0785];
  const swing = Math.asin((open - px) / Math.hypot(0.116, 0.2115)) - Math.atan2(0.116, 0.2115);
  for (const s of [-1, 1])
    for (const [cx, cy] of [[0.098, 0.0855], [0.15, 0.123], [0.1775, 0.18], [0.1835, 0.236], [0.1755, 0.284], [0.1665, 0.324]]) {
      const [dx, dy] = [cx - px, cy - py];
      const u = px + dx * Math.cos(swing) + dy * Math.sin(swing);
      const v = py - dx * Math.sin(swing) + dy * Math.cos(swing);
      out.push({ at: wrist.clone().addScaledVector(hand.way, v).addScaledVector(hand.side, s * u), r: 0.015, name: 'finger' });
    }
  return out;
}

test('the arm fits under the dome, and unfolds without touching it or anything else', () => {
  const plan = feeding();
  const q = [0, 0, 0, 0, 0, 0];
  const berry = STANDS.at.clone().add(V(0, TALL * 0.62, 0).applyQuaternion(STANDS.q));
  const [R, H, inner] = [0.66 * SIZE, 0.6 * SIZE, 0.66 * 0.914 * SIZE];
  const box = (a, b) => Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
  let least = { dome: 9, dish: 9, strawberry: 9, plate: 9 };
  for (let t = 0; t <= WHEN.unfolds + 1.25; t += 1 / 60) {
    unfold(Math.min(1, Math.max(0, (t - WHEN.unfolds) / 1.25)), plan.rest, q);
    // (on a low window the dome doesn't have to go far, so it goes slowest)
    const up = lifted(t, 2);
    for (const p of arm(q, plan.idle)) {
      const r = Math.hypot(p.at.x, p.at.z);
      const y = p.at.y - up + p.r * 0.5;
      if (y > 0 && t < WHEN.gone) least.dome = Math.min(least.dome, inside(y) - r - p.r);
      const d = Math.hypot(p.at.x - DISH.x, p.at.z - DISH.z);
      least.dish = Math.min(least.dish, Math.min(box(d - R, p.at.y - SUGAR), box(Math.max(inner - d, d - R), p.at.y - H)) - p.r);
      least.strawberry = Math.min(least.strawberry, p.at.distanceTo(berry) - p.r - 0.163 * FRUIT);
      least.plate = Math.min(least.plate, p.at.y - p.r);
    }
  }
  for (const [what, d] of Object.entries(least)) assert.ok(d > 0.01, `${what}: ${d.toFixed(3)} m`);
  unfold(0, plan.rest, q);
  assert.deepEqual(q, FOLDED);
  unfold(1, plan.rest, q);
  q.forEach((x, i) => assert.ok(Math.abs(x - plan.rest[i]) < 1e-9));
});

test('the dessert and the seal have room under it as well', () => {
  // the edge of the ramekin, and the top of the helmet (build_dessert.py)
  assert.ok(inside(0.6 * SIZE) - (Math.hypot(DISH.x, DISH.z) + 0.68 * SIZE) > 0.05);
  assert.ok(inside(1.26) > 0.5 && DOME.h > 1.4);
});
