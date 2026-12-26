import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Display, KINDS, SIDE, SIZES, SWAP, spot } from '../src/lib/stage/scenes/shelf.places.ts';

/** what one of the three takes up, as a box: its middle, its axes, half its sizes */
const Y = new THREE.Vector3(0, 1, 0);
function box(kind, s) {
  const { room, tucked } = SIZES[kind];
  const r = room.map((v, i) => tucked[i] + (v - tucked[i]) * s.open);
  const q = new THREE.Quaternion().setFromAxisAngle(Y, s.turn);
  const p = new THREE.Vector3((r[0] + r[1]) / 2, r[2] / 2, (r[3] + r[4]) / 2).multiplyScalar(s.size).applyQuaternion(q);
  return { p: p.add(new THREE.Vector3(s.x, s.y, s.z)), a: [0, 1, 2].map((i) => new THREE.Vector3().setComponent(i, 1).applyQuaternion(q)), h: [(r[1] - r[0]) / 2, r[2] / 2, (r[4] - r[3]) / 2].map((v) => v * s.size) };
}
const D = new THREE.Vector3();
const L = new THREE.Vector3();
function gap(A, B) {
  let best = -Infinity;
  D.subVectors(B.p, A.p);
  const along = (l) => {
    const n = l.length();
    if (n < 1e-6) return;
    l.divideScalar(n);
    const reach = (x) => x.a.reduce((s, a, i) => s + Math.abs(a.dot(l)) * x.h[i], 0);
    best = Math.max(best, Math.abs(D.dot(l)) - reach(A) - reach(B));
  };
  for (const a of [...A.a, ...B.a]) along(L.copy(a));
  for (const a of A.a) for (const b of B.a) along(L.crossVectors(a, b));
  return best;
}

test('one stands in the middle and two at the sides, each on its stand', () => {
  for (const front of KINDS) {
    const d = new Display(front);
    assert.equal(d.front, front);
    assert.deepEqual([d.front, ...d.sides].sort(), [...KINDS].sort());
    for (const k of KINDS) {
      const s = d.at(k);
      const b = box(k, s);
      if (k === front) {
        assert.equal(s.y, 0);
        assert.equal(s.size, SIZES[k].big);
        assert.ok(Math.abs(b.p.x) + b.h[0] < 0.93, `${k} is ${Math.abs(b.p.x) + b.h[0]} wide to one side`);
      } else {
        assert.equal(s.y, SIDE.top);
        assert.ok(Math.abs(Math.abs(b.p.x) - SIDE.x) < 0.02 && b.h[0] < SIDE.r * 1.12, `${k} hangs over its stand: ${b.p.x}, ${b.h[0]}`);
      }
    }
  }
});

test('what waits at the sides stays clear of the title and of what is in the middle', () => {
  for (const front of KINDS) {
    const d = new Display(front);
    const big = box(front, d.at(front));
    for (const k of d.sides) {
      const small = box(k, d.at(k));
      // (it turns with the table, and is higher than the letters are)
      assert.ok(Math.hypot(small.p.x, small.p.z) + small.h[0] < 1.56 && small.p.y - small.h[1] > 0.45, `${k} reaches the letters`);
      assert.ok(gap(big, small) > 0, `${front} stands in ${k}`);
    }
  }
});

test('two change places without touching each other or the one that stays', () => {
  for (const front of KINDS)
    for (const to of KINDS) {
      if (to === front) continue;
      const d = new Display(front);
      const rest = KINDS.find((k) => k !== front && k !== to);
      d.show(to);
      for (let t = 0; t < SWAP.end; t += 1 / 120) {
        d.step(1 / 120);
        const [a, b, c] = [front, to, rest].map((k) => box(k, d.at(k)));
        assert.ok(gap(a, b) > 0, `${front} and ${to} meet at ${t.toFixed(2)}: ${gap(a, b)}`);
        assert.ok(gap(a, c) > -1e-9 && gap(b, c) > -1e-9, `${rest} is in the way at ${t.toFixed(2)}`);
      }
      assert.ok(d.still);
      assert.equal(d.front, to);
    }
});

test('nothing jumps, whatever is asked for and whenever', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const d = new Display();
  let last = KINDS.map((k) => ({ ...d.at(k) }));
  for (let i = 0; i < 6000; i++) {
    if (rnd() < 0.02) d.show(KINDS[Math.floor(rnd() * 3)]);
    d.step(1 / 60);
    const now = KINDS.map((k) => ({ ...d.at(k) }));
    now.forEach((s, j) => {
      const was = last[j];
      assert.ok(Math.hypot(s.x - was.x, s.y - was.y, s.z - was.z) < 0.135, `${KINDS[j]} jumps`);
      assert.ok(Math.abs(s.size - was.size) < 0.07 && Math.abs(s.turn - was.turn) < 0.06);
    });
    last = now;
  }
});

test('the last one asked for is the one that ends up in front', () => {
  const d = new Display();
  d.show('food');
  for (let i = 0; i < 10; i++) d.step(1 / 60);
  d.show('making');
  d.show('music');
  d.show('making');
  for (let i = 0; i < 300; i++) d.step(1 / 60);
  assert.equal(d.front, 'making');
  d.show('making');
  assert.ok(d.still);
  d.show('music');
  d.step(0.3);
  d.set('food');
  assert.ok(d.still);
  assert.equal(d.front, 'food');
  assert.deepEqual([d.front, ...d.sides].sort(), [...KINDS].sort());
  assert.deepEqual(spot('food', 1, 1, 1).size, SIZES.food.big);
});

// ---------------------------------------------------------------------------
// the spoon
// ---------------------------------------------------------------------------
const { PLATE, REACH, SPOON, TAP, onSugar, spoonAt, sugarAt } = await import('../src/lib/stage/scenes/shelf.spoon.ts');

/** the spoon as a row of points along it: the end of its handle, its neck, the rim of its bowl and the back of it (build_shelf.py) */
const LONG = 1.16;
const NECK = 0.7 * LONG;
const shape = [];
for (let i = 0; i <= 24; i++) shape.push(new THREE.Vector3(0, (i / 24) * NECK - NECK, 0.03));
for (let i = 1; i < 16; i++) {
  const b = i / 16;
  const e = 2 * b - 1;
  const y = b * (LONG - NECK);
  const w = 0.142 * Math.sqrt(1 - e * e);
  shape.push(new THREE.Vector3(w, y, 0), new THREE.Vector3(-w, y, 0), new THREE.Vector3(0, y, -0.075 * (1 - e * e) ** 0.8 - 0.004));
}
/** how far over the dish a point is: over the rim outside of the caramel, over the caramel inside; far away beside it */
const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PLATE.tip).invert();
function over(p) {
  const v = p.clone().sub(PLATE.at).applyQuaternion(tilt);
  const r = Math.hypot(v.x, v.z);
  if (r > PLATE.r) return 9;
  return v.y - (r > 0.6 ? PLATE.rim : PLATE.sugar);
}

test('the spoon goes round the dish, knocks where it was asked to, and stands where it stood', () => {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const still = new THREE.Quaternion();
  const last = new THREE.Vector3();
  for (const [x, z] of [[0, 0], [REACH, 0], [-REACH, 0], [0, REACH], [0, -REACH], [0.2, 0.3], [-0.28, -0.28]]) {
    let low = 9;
    let when = 0;
    last.copy(SPOON);
    for (let t = 0; t <= TAP.home + 0.01; t += 1 / 240) {
      spoonAt(t, x, z, SPOON, still, p, q);
      assert.ok(p.distanceTo(last) < 0.04, `it jumps at ${t.toFixed(2)}`);
      last.copy(p);
      for (const s of shape) {
        const h = over(s.clone().applyQuaternion(q).add(p));
        assert.ok(h > -0.006, `at (${x}, ${z}) it is ${h.toFixed(3)} in the dish after ${t.toFixed(2)} s`);
        if (h < low) [low, when] = [h, t];
      }
    }
    assert.ok(low < 0.008 && Math.abs(when - TAP.hits) < 0.02, `(${x}, ${z}): nearest ${low.toFixed(3)} after ${when.toFixed(2)} s`);
    assert.ok(p.distanceTo(SPOON) < 1e-6);
  }
});

test('a point on the caramel is found again, and one on the rim is brought inside', () => {
  const p = onSugar(0.1, -0.2);
  const at = sugarAt(p);
  assert.ok(Math.abs(at.x - 0.1) < 1e-6 && Math.abs(at.y + 0.2) < 1e-6);
  assert.ok(sugarAt(onSugar(0.6, 0.1)).length() <= REACH + 1e-9);
});
