import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { FOOT, LEAN, RACK, S, SLOTS, STAND, STEP, THICK, Way, inFront, inRack, rackAt } from '../src/lib/stage/scenes/music.flight.ts';
import { SIDE, SIZES } from '../src/lib/stage/scenes/shelf.places.ts';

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
/** how far a point is outside a box (negative: inside) */
const outside = (B, p) => Math.max(...B.a.map((a, i) => Math.abs(D.subVectors(p, B.p).dot(a)) - B.h[i]));

const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const half = [S / 2, S / 2, THICK / 2];
const sleeve = (k, open = 1) => (inRack(k, 0, P, Q, open), box(P, Q, half));

/** the upper corners of the rack's ribs: a tooth on either side of every slot (build_shelf.py, notch) */
function teeth(open = 1) {
  const at = rackAt(open);
  const w = (THICK + 0.007) / 2;
  const out = [];
  for (let k = 0; k < SLOTS; k++)
    for (const s of [-1, 1])
      for (const x of [-RACK.rib, RACK.rib]) {
        const z = FOOT.z + k * STEP.z + s * Math.cos(-LEAN) * w - Math.sin(-LEAN) * RACK.deep;
        const y = FOOT.y + k * STEP.y + s * Math.sin(-LEAN) * w + Math.cos(-LEAN) * RACK.deep;
        out.push(new THREE.Vector3(x, y, z).applyAxisAngle(Y, at.yaw).add(new THREE.Vector3(at.x, 0, at.z)));
      }
  return out;
}

test('the records stand in the rack without touching each other or its ribs, spread out and put away', () => {
  for (const open of [0, 0.4, 1]) {
    const all = teeth(open);
    inFront(0, P, Q);
    const front = box(P, Q, half);
    for (let k = 0; k < SLOTS; k++) {
      const s = sleeve(k, open);
      if (k) assert.ok(gap(s, sleeve(k - 1, open)) > 0.02);
      assert.ok(gap(s, front) > 0.1, `slot ${k} stands in the one in front`);
      for (const c of all) assert.ok(outside(s, c) > 0.002, `slot ${k} is ${outside(s, c)} from a tooth`);
    }
  }
});

test('a record on its way touches nothing: no other record, not the rack, not the platform, and not what waits at the sides', () => {
  const all = teeth();
  // what stands at the right, in the records' own frame
  const { big, mid } = SIZES.music;
  const small = box(new THREE.Vector3(SIDE.x, SIDE.top + 0.22, SIDE.z).divideScalar(big).add(new THREE.Vector3(mid[0], 0, mid[1])), new THREE.Quaternion(), [SIDE.r, 0.22, SIDE.r].map((v) => v / big));
  for (let k = 0; k < SLOTS; k++)
    for (const up of [0, 0.23]) {
      const way = new Way(k, up);
      for (let i = 0; i <= 300; i++) {
        way.at(i / 300, P, Q);
        const it = box(P, Q, half);
        for (let j = 0; j < SLOTS; j++) if (j !== k) assert.ok(gap(it, sleeve(j)) > 0.006, `slot ${k}: ${gap(it, sleeve(j))} from ${j} at ${i / 300}`);
        for (const c of all) assert.ok(outside(it, c) > 0.0015, `slot ${k}: ${outside(it, c)} from a tooth at ${i / 300}`);
        assert.ok(gap(it, small) > 0.005, `slot ${k}: ${gap(it, small)} from what waits at the side at ${i / 300}`);
        const low = P.y - (S / 2) * (Math.abs(it.a[0].y) + Math.abs(it.a[1].y));
        assert.ok(low > 0.04, `slot ${k}: ${low} above the platform`);
      }
    }
});

test('its way begins and ends exactly where it stands', () => {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let k = 0; k < SLOTS; k++) {
    const way = new Way(k);
    way.at(0, P, Q);
    inRack(k, 0, p, q);
    assert.ok(P.distanceTo(p) < 1e-6 && Q.angleTo(q) < 1e-6);
    way.at(1, P, Q);
    inFront(0, p, q);
    assert.ok(P.distanceTo(p) < 1e-6 && Q.angleTo(q) < 1e-6);
  }
});

test('the model has the slots where the records think they are', () => {
  const py = fs.readFileSync(path.resolve(import.meta.dirname, '../assets-src/blender/stage/build_shelf.py'), 'utf8');
  const d = (r) => Math.round((Math.abs(r) * 180) / Math.PI);
  assert.ok(py.includes(`THICK, SLOTS = ${THICK}, ${SLOTS}`));
  assert.ok(py.includes(`FY, FZ, DY, DZ, LEAN = ${FOOT.y}, ${FOOT.z}, ${STEP.y}, ${STEP.z}, math.radians(${d(LEAN)})`));
  assert.ok(py.includes(`RIB = ${RACK.rib}`) && py.includes(`notch(z, y, LEAN, ${RACK.deep})`));
  assert.ok(py.includes(`LY, LLEAN = ${STAND.foot}, math.radians(${d(STAND.lean)})`));
  assert.ok(py.includes(`SIDE, TOP = (${SIDE.x}, ${SIDE.z}), ${SIDE.top}`));
});
