import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DISH, FRUIT, LIES, SEAL, SHUT, SIZE, STANDS, STORY, SUGAR, TAKE, TALL, WHEN, EATS, feeding, handAt, handed, mouthAt } from '../src/lib/stage/scenes/home.feeding.ts';
import { LINKS, reach, stand, grasp } from '../src/lib/stage/scenes/arm.reach.ts';
import { Spring } from '../src/lib/motion/spring.ts';

/*
 * The seal is fed (scenes/home.feeding.ts): the whole way is walked here in
 * steps of a sixtieth of a second, with simple shapes for everything that
 * could be touched (build_dessert.py and build_arm.py have the real ones).
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);
const smoothstep = THREE.MathUtils.smoothstep;

// --- the seal, in its own frame -----------------------------------------------
const NECK = V(0, 0.12, -0.02);
function egg(p, c, r) {
  const q = [p.x - c[0], p.y - c[1], p.z - c[2]];
  const k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]);
  const k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
}
const join = (a, b, w) => {
  const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (b - a)) / w));
  return b * (1 - h) + a * h - w * h * (1 - h);
};
const turned = (p, turn, fore = 0) => p.clone().sub(NECK).applyAxisAngle(Y, -turn).add(NECK).sub(V(0, 0, fore));
/** how far a point is from the cream (it gives way to the head's turn, more the higher up) */
function cream(at, turn, fore) {
  const m = at.clone().sub(SEAL).divideScalar(SIZE);
  const k = smoothstep(m.y, 0.02, 0.2);
  const q = turned(m, turn * k, fore * k);
  let d = egg(q, [0, 0.226, -0.025], [0.322, 0.252, 0.3]);
  d = join(d, egg(q, [0, 0.1, -0.01], [0.292, 0.112, 0.28]), 0.07);
  d = join(d, egg(q, [-0.1, 0.19, 0.2], [0.116, 0.092, 0.092]), 0.07);
  d = join(d, egg(q, [0.104, 0.194, 0.192], [0.114, 0.094, 0.092]), 0.07);
  d = join(d, egg(q, [-0.312, 0.05, 0.152], [0.1, 0.043, 0.07]), 0.03);
  return d * SIZE;
}
/** and from its helmet: the shell down to its rim, and the round housings at its sides */
const HC = [-0.004, 0.3, -0.045];
const HR = [0.36, 0.282, 0.338];
function rim(a) {
  const t = Math.abs((Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI);
  const step = (x, p, q) => smoothstep(x, p, q);
  let y = 0.394 - 0.006 * Math.cos((Math.PI * Math.min(t, 56)) / 56);
  y += (0.272 - y) * step(t, 50, 82);
  return y + (0.25 - y) * step(t, 112, 160);
}
const DISC = { at: [0.277, 0.409, 0.092], way: V(0.733, 0.415, 0.54).normalize(), r: 0.068, h: 0.034 };
function helmet(at, turn, fore) {
  const q = turned(at.clone().sub(SEAL).divideScalar(SIZE), turn, fore);
  const low = rim(Math.atan2((q.x - HC[0]) / HR[0], (q.z - HC[2]) / HR[2])) - 0.012 - q.y;
  let d = Math.hypot(Math.max(0, egg(q, HC, HR)), Math.max(0, low));
  for (const s of [-1, 1]) {
    const c = V(s * DISC.at[0], DISC.at[1], DISC.at[2]);
    const w = V(s * DISC.way.x, DISC.way.y, DISC.way.z);
    const e = q.clone().sub(c);
    const along = e.dot(w);
    const round = e.addScaledVector(w, -along).length();
    d = Math.min(d, Math.hypot(Math.max(0, Math.abs(along) - DISC.h), Math.max(0, round - DISC.r)));
  }
  return d * SIZE;
}
/** and from the ramekin and its sugar */
function dish(at) {
  const r = Math.hypot(at.x - DISH.x, at.z - DISH.z);
  const [R, H, inner] = [0.66 * SIZE, 0.6 * SIZE, 0.66 * 0.914 * SIZE];
  const box = (a, b) => Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
  // what is full to the sugar, and the wall round it
  return Math.min(box(r - R, at.y - SUGAR), box(Math.max(inner - r, r - R), at.y - H));
}

// --- the strawberry: how thick it is so far from its tip --------------------------
const BR = 0.163;
const thick = (d) => {
  const u = Math.min(1, Math.max(0, d / TALL)) ** (1 / 1.02);
  return FRUIT * BR * (u < 0.8 ? Math.sin(Math.PI * Math.min(1, u * 0.62)) ** 0.62 : Math.sin(Math.PI * 0.8 * 0.62) ** 0.62) * (u < 0.62 ? 1 : 1 - 0.55 * ((u - 0.62) / 0.38) ** 2.4);
};

const plan = feeding();
const q = [0, 0, 0, 0, 0, 0];
const hand = { at: V(), way: V(), side: V() };
const wrist = V();
const elbow = V();
const Q = new THREE.Quaternion();

/** the arm as points with a thickness */
function arm(t) {
  const open = plan.path.at(t, q);
  handAt(q, hand, wrist, elbow);
  const out = [];
  const line = (a, b, r0, r1, name, n = 14) => {
    for (let i = 0; i <= n; i++) out.push({ at: a.clone().lerp(b, i / n), r: r0 + ((r1 - r0) * i) / n, name });
  };
  const x = V(1, 0, 0).applyAxisAngle(Y, q[0]).multiplyScalar(-0.0885);
  const shoulder = V(0, LINKS.s, 0).add(handAt([0, 0, 0, 0, 0, 0], { at: V(), way: V(), side: V() }, V(), V()).at.setY(0));
  line(shoulder.clone().add(x), elbow.clone().add(x), 0.045, 0.04, 'upper link');
  line(elbow, wrist, 0.048, 0.034, 'forearm');
  line(wrist, wrist.clone().addScaledVector(hand.way, 0.055), 0.034, 0.03, 'wrist', 3);
  const palm = wrist.clone().addScaledVector(hand.way, 0.0785);
  line(palm.clone().addScaledVector(hand.side, -0.06), palm.clone().addScaledVector(hand.side, 0.06), 0.022, 0.022, 'palm', 6);
  const [px, py] = [0.041, 0.0785];
  const swing = Math.asin((open - px) / Math.hypot(0.116, 0.2115)) - Math.atan2(0.116, 0.2115);
  for (const s of [-1, 1])
    for (const [cx, cy] of [[0.041, 0.0785], [0.07, 0.081], [0.098, 0.0855], [0.128, 0.102], [0.15, 0.123], [0.166, 0.15], [0.1775, 0.18], [0.1835, 0.236], [0.1755, 0.284], [0.1665, 0.324]]) {
      const [dx, dy] = [cx - px, cy - py];
      const u = px + dx * Math.cos(swing) + dy * Math.sin(swing);
      const v = py - dx * Math.sin(swing) + dy * Math.cos(swing);
      out.push({ at: wrist.clone().addScaledVector(hand.way, v).addScaledVector(hand.side, s * u), r: 0.015, name: 'finger' });
    }
  return out;
}
/** the strawberry too: what is left of it once it has been bitten */
function fruit(t) {
  let at = STANDS.at.clone();
  let turn = STANDS.q.clone();
  if (t >= WHEN.lies) {
    at = plan.rests.at.clone();
    turn = plan.rests.q.clone();
  } else if (t >= WHEN.takes) {
    handed(hand, Q);
    at = plan.inHand.at.clone().applyQuaternion(Q).add(hand.at);
    turn = Q.clone().multiply(plan.inHand.q);
  }
  const axis = V(0, 1, 0).applyQuaternion(turn);
  const out = [];
  for (let i = 0; i <= 24; i++) {
    const d = (i / 24) * TALL;
    if (t > WHEN.bites && d < 0.07) continue;
    // (balls inside its outline)
    const r = Math.min(thick(d), d, TALL - d + 0.05);
    out.push({ at: at.clone().addScaledVector(axis, d), r, d });
  }
  return { at, axis, points: out };
}

/** the whole story, sixty times a second; the head follows its springs as on the page */
function* walk(speed = 60) {
  const turn = new Spring(0, { frequency: 1.5, damping: 0.82 });
  const fore = new Spring(0, { frequency: 1.5, damping: 0.78 });
  let next = 0;
  for (let t = 0; t <= WHEN.ends; t += 1 / speed) {
    while (next < STORY.length && STORY[next].t <= t) {
      if (STORY[next].head) turn.target = STORY[next].head[0];
      if (STORY[next].fore !== undefined) fore.target = STORY[next].fore;
      next++;
    }
    turn.step(1 / speed);
    fore.step(1 / speed);
    yield { t, turn: turn.value, fore: fore.value, arm: arm(t), fruit: fruit(t) };
  }
}

const least = {};
const note = (what, d, t) => {
  if (!least[what] || d < least[what].d) least[what] = { d, t };
};
for (const m of walk()) {
  for (const p of m.arm) {
    note(`${p.name} - cream`, cream(p.at, m.turn, m.fore) - p.r, m.t);
    note(`${p.name} - helmet`, helmet(p.at, m.turn, m.fore) - p.r, m.t);
    if (p.name !== 'upper link') note(`${p.name} - dish`, dish(p.at) - p.r, m.t);
    if (p.name === 'forearm' || p.name === 'upper link') for (const f of m.fruit.points) note(`${p.name} - strawberry`, p.at.distanceTo(f.at) - p.r - f.r, m.t);
    if (p.name === 'finger') for (const f of m.fruit.points) note(`${p.name} - strawberry`, p.at.distanceTo(f.at) - p.r - f.r, m.t);
  }
  for (const f of m.fruit.points) {
    note('strawberry - helmet', helmet(f.at, m.turn, m.fore) - f.r, m.t);
    note('strawberry - dish', dish(f.at) - f.r, m.t);
    if (m.t < WHEN.tries || m.t > WHEN.eats + 0.2) note('strawberry - cream', cream(f.at, m.turn, m.fore) - f.r, m.t);
  }
}
if (process.env.SHOW) for (const [k, { d, t }] of Object.entries(least)) console.log(k.padEnd(28), d.toFixed(3), 'at', t.toFixed(2));

test('the arm is long enough for everything it does, and its hand is where it should be', () => {
  for (const k of plan.path.keys) {
    const g = stand(k.q, { at: V(), way: V(), side: V() });
    const back = [0, 0, 0, 0, 0, 0];
    assert.ok(reach(g, k.q, back) < 1e-6);
    k.q.forEach((x, i) => assert.ok(Math.abs(x - back[i]) < 1e-6, `joint ${i + 1}`));
  }
  // anywhere it can reach, in any direction
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  for (let i = 0; i < 400; i++) {
    const g = grasp(V(rnd() * 0.5, 0.5 + rnd() * 0.25, rnd() * 0.5), V(rnd(), rnd(), rnd()), V(rnd(), rnd(), rnd()));
    const a = [0, 0, 0, 0, 0, 0];
    if (reach(g, [rnd() * 3, 0, 0, rnd() * 3, rnd(), rnd() * 6], a) > 0) continue;
    const h = stand(a, { at: V(), way: V(), side: V() });
    assert.ok(h.at.distanceTo(g.at) < 1e-9 && h.way.distanceTo(g.way) < 1e-9 && h.side.distanceTo(g.side) < 1e-9);
  }
});

test('no joint jerks: each turns at a believable speed, and none jumps', () => {
  const was = [0, 0, 0, 0, 0, 0];
  plan.path.at(0, was);
  let v0 = null;
  for (let t = 1 / 240; t <= WHEN.ends; t += 1 / 240) {
    plan.path.at(t, q);
    const v = q.map((x, i) => (x - was[i]) * 240);
    v.forEach((x, i) => assert.ok(Math.abs(x) < 7, `joint ${i + 1} turns ${((x * 180) / Math.PI).toFixed(0)} degrees a second at ${t.toFixed(2)}`));
    if (v0) v.forEach((x, i) => assert.ok(Math.abs(x - v0[i]) < 0.6, `joint ${i + 1} jumps at ${t.toFixed(2)}`));
    v0 = v;
    q.forEach((x, i) => (was[i] = x));
  }
  plan.path.at(WHEN.ends, q);
  // and it ends as it began
  const [a, b] = [stand(q, { at: V(), way: V(), side: V() }), stand(plan.rest, { at: V(), way: V(), side: V() })];
  assert.ok(a.at.distanceTo(b.at) < 1e-6 && a.side.distanceTo(b.side) < 1e-6);
});

test('nothing touches the seal, its helmet or the dish on the way', () => {
  for (const [what, { d, t }] of Object.entries(least)) {
    // (the pads hold the strawberry; it lies on the sugar, a little sunk in; the tip may brush a cheek)
    const least_ = { 'finger - strawberry': -0.012, 'strawberry - dish': -0.02, 'strawberry - cream': -0.03 }[what] ?? 0.008;
    assert.ok(d > least_, `${what}: ${d.toFixed(3)} m at ${t.toFixed(2)} s`);
  }
});

test('the strawberry is taken where it stands, held all the way and laid down where it stays', () => {
  plan.path.at(WHEN.round, q);
  handAt(q, hand);
  const grip = STANDS.at.clone().add(V(0, TAKE, 0).applyQuaternion(STANDS.q));
  assert.ok(hand.at.distanceTo(grip) < 1e-6);
  assert.equal(plan.path.at((WHEN.takes + WHEN.lies) / 2, q).toFixed(4), SHUT.toFixed(4));
  assert.ok(Math.abs(thick(TAKE) - SHUT) < 0.004, 'the pads lie on its skin');
  const end = fruit(WHEN.lies + 1);
  const before = (plan.path.at(WHEN.lies - 1e-6, q), handAt(q, hand), fruit(WHEN.lies - 1e-6));
  assert.ok(end.at.distanceTo(before.at) < 1e-3, 'it does not jump when it is let go');
  assert.ok(end.points.every((p) => Math.hypot(p.at.x - DISH.x, p.at.z - DISH.z) < 0.6 * SIZE));
  assert.ok(end.at.clone().addScaledVector(end.axis, TAKE).distanceTo(LIES) < 1e-6);
});

test('its tip reaches the mouth itself, after it has missed it by a little', () => {
  const mouth = mouthAt(EATS.turn, EATS.nod, 0, EATS.fore).at;
  const tip = (t) => (plan.path.at(t, q), handAt(q, hand), fruit(t).at);
  const missed = tip(WHEN.tries).distanceTo(mouth);
  assert.ok(missed > 0.05 && missed < 0.12, `misses by ${missed.toFixed(3)}`);
  assert.ok(tip(WHEN.offers).distanceTo(mouth) < 0.04);
  assert.ok(tip(WHEN.bites - 1e-6).distanceTo(mouth) < 0.09);
  // the head has come to rest there by then
  const turn = new Spring(0, { frequency: 1.5, damping: 0.82 });
  for (const m of walk()) if (Math.abs(m.t - WHEN.offers) < 0.01) turn.snap(m.turn);
  assert.ok(Math.abs(turn.value - EATS.turn) < 0.02);
});
