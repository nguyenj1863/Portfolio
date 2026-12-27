import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { CRATE, S, SLOTS, STAND, THICK, Way, inCrate, inFront } from '../src/lib/stage/scenes/music.flight.ts';
import { STANDS, WAY } from '../src/lib/stage/scenes/shelf.ring.ts';

/** a box: its middle, its axes, half its sizes */
const box = (p, q, h) => ({ p: p.clone(), a: [0, 1, 2].map((i) => new THREE.Vector3().setComponent(i, 1).applyQuaternion(q)), h });
const D = new THREE.Vector3();
const L = new THREE.Vector3();
/** the gap between two boxes (negative: they are in each other), by the separating axes */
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
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const half = [S / 2, S / 2, THICK / 2];
const sleeve = (k) => (inCrate(k, 0, P, Q), box(P, Q, half));
const crate = () => {
  const q = new THREE.Quaternion().setFromAxisAngle(Y, CRATE.yaw);
  const { w, h, d, t } = CRATE;
  const wall = (x, z, hx, hz) => box(new THREE.Vector3(x, h / 2, z).applyQuaternion(q).add(new THREE.Vector3(CRATE.x, 0, CRATE.z)), q, [hx, h / 2, hz]);
  return [wall(0, d / 2 - t / 2, w / 2, t / 2), wall(0, t / 2 - d / 2, w / 2, t / 2), wall(w / 2 - t / 2, 0, t / 2, d / 2), wall(t / 2 - w / 2, 0, t / 2, d / 2)];
};

test('the records stand in the crate without touching each other or its sides', () => {
  const walls = crate();
  for (let k = 0; k < SLOTS; k++) {
    const s = sleeve(k);
    for (const w of walls) assert.ok(gap(s, w) > 0.02, `sleeve ${k} is ${gap(s, w)} from a side`);
    if (k) assert.ok(gap(s, sleeve(k - 1)) > 0.02);
  }
});

test('a record on its way touches nothing: no other record, not the crate, not the floor', () => {
  const walls = crate();
  for (let k = 0; k < SLOTS; k++)
    for (const up of [0, 0.23]) {
      const way = new Way(k, up);
      for (let i = 0; i <= 300; i++) {
        way.at(i / 300, P, Q);
        const it = box(P, Q, half);
        for (let j = 0; j < SLOTS; j++) if (j !== k) assert.ok(gap(it, sleeve(j)) > 0.008, `slot ${k}: ${gap(it, sleeve(j))} from ${j} at ${i / 300}`);
        for (const w of walls) assert.ok(gap(it, w) > 0.02, `slot ${k}: ${gap(it, w)} from the crate at ${i / 300}`);
        const low = P.y - (S / 2) * (Math.abs(it.a[0].y) + Math.abs(it.a[1].y));
        assert.ok(low > 0.03, `slot ${k}: ${low} above the platform`);
      }
    }
});

test('its way begins and ends exactly where it stands', () => {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let k = 0; k < SLOTS; k++) {
    const way = new Way(k);
    way.at(0, P, Q);
    inCrate(k, 0, p, q);
    assert.ok(P.distanceTo(p) < 1e-6 && Q.angleTo(q) < 1e-6);
    way.at(1, P, Q);
    inFront(0, p, q);
    assert.ok(P.distanceTo(p) < 1e-6 && Q.angleTo(q) < 1e-6);
  }
});

test('crate and records turn on the table with the title round them, and even a record that is pulled out clears it', () => {
  const src = (f) => fs.readFileSync(path.resolve(import.meta.dirname, '../src/lib/stage', f), 'utf8');
  const [, table, ring] = src('platform.ts').match(/PLATE = \{[^}]*table: ([\d.]+)[^}]*ring: ([\d.]+)/).map(Number);
  const deep = +src('letters.ts').match(/const DEPTH = ([\d.]+)/)[1];
  const [, radius, pulled] = src('scenes/music.ts').match(/const DISC = ([\d.]+)[^]*const PULLED = ([\d.]+)/).map(Number);
  const { size, x, z } = STANDS.music;
  const far = (p) => Math.hypot((p.x - x) * size, (p.z - z) * size + WAY.front);
  const corners = (b) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => b.a.reduce((p, a, i) => p.addScaledVector(a, n & (1 << i) ? b.h[i] : -b.h[i]), b.p.clone()));
  for (const w of crate()) for (const c of corners(w)) assert.ok(far(c) < table, `the crate reaches ${far(c)}`);
  inFront(0, P, Q);
  for (const c of corners(box(P, Q, half))) assert.ok(far(c) < table, `the one in front reaches ${far(c)}`);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(Q);
  const reach = far(P.clone().addScaledVector(right, pulled + radius));
  assert.ok(reach < ring - deep / 2 + 0.09, `the record reaches ${reach}`);
});

test('the model stands where the records think it does', () => {
  const py = fs.readFileSync(path.resolve(import.meta.dirname, '../assets-src/blender/stage/build_music.py'), 'utf8');
  const deg = (r) => Math.round((r * 180) / Math.PI);
  assert.ok(py.includes(`k.pivot("crate", at=(${CRATE.x}, 0, ${CRATE.z}), rot=(0, ${deg(CRATE.yaw)}, 0))`));
  assert.ok(py.includes(`k.pivot("rest", at=(${STAND.x}, 0, ${STAND.z}), rot=(0, ${deg(STAND.yaw)}, 0))`));
  assert.ok(py.includes(`W, H, D, T = ${CRATE.w}, ${CRATE.h}, ${CRATE.d}, ${CRATE.t}`));
});
