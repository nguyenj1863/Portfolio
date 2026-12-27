import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CRATE } from '../src/lib/stage/scenes/music.flight.ts';
import { KINDS, NARROW, Ring, STANDS, place } from '../src/lib/stage/scenes/shelf.ring.ts';

const src = (f) => fs.readFileSync(path.resolve(import.meta.dirname, '../src/lib/stage', f), 'utf8');

test('whoever is chosen stands in front, and the other two on either side of it, in the order John asked for', () => {
  const beside = { music: ['making', 'food'], food: ['music', 'making'], making: ['food', 'music'] };
  assert.equal(new Ring().front, 'music');
  for (const front of KINDS) {
    const ring = new Ring(front);
    assert.ok(ring.still);
    const [f, l, r] = [front, ...beside[front]].map((k) => ({ k, ...place(k, ring.from(k)) }));
    assert.deepEqual([f.x, f.yaw, f.near, f.size].map((v) => v + 0), [0, 0, 1, STANDS[front].size]);
    for (const [s, way] of [[l, -1], [r, 1]]) {
      assert.ok(s.x * way > 1.1, `${s.k} stands beside ${front}`);
      assert.ok(s.z < f.z, `${s.k} is further away than ${front}`);
      assert.ok(s.yaw * way < 0, `${s.k} looks toward the middle`);
      assert.equal(s.near, 0);
      const much = s.size / STANDS[s.k].size;
      assert.ok(much > 0.43 && much < 0.6, `${s.k} is ${much} of what it is in front`);
    }
  }
});

test('the ring closes, and a narrow screen has the same arrangement, only smaller', () => {
  for (const k of KINDS) {
    const [a, b] = [place(k, 1.5), place(k, -1.5)];
    for (const n of ['x', 'z', 'yaw', 'size', 'near']) assert.ok(Math.abs(a[n] - b[n]) < 1e-9, `${k}: ${n}`);
    assert.ok(Math.abs(a.x) < 1e-9 && a.z < -1.1, 'it passes behind');
    for (let q = -1.5; q <= 1.5; q += 0.05) {
      const [w, n] = [place(k, q), place(k, q, NARROW)];
      for (const [i, much] of [['x', NARROW], ['z', NARROW], ['size', NARROW], ['yaw', 1], ['near', 1]]) assert.ok(Math.abs(n[i] - w[i] * much) < 1e-9);
    }
  }
});

/** the three as a few plain blocks (their ground plan in their own frame, from where to where they reach), measured on the models */
const round = (x, z, r, n = 24) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);
const crate = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
  const [u, v, c, s] = [(a * CRATE.w) / 2, (b * CRATE.d) / 2, Math.cos(CRATE.yaw), Math.sin(CRATE.yaw)];
  return [CRATE.x + u * c + v * s, CRATE.z - u * s + v * c];
});
const BLOCKS = {
  music: [
    { plan: crate, y: [0, 1.5] },
    { plan: [[0.12, 0.3], [1.11, 0.42], [1.11, 0.54], [0.87, 0.57], [0.36, 0.51], [0.12, 0.42]], y: [0, 1.02] },
    // (the record looks out of its sleeve, and is round)
    { plan: [[1.1, 0.4], [1.25, 0.42], [1.25, 0.525], [1.1, 0.54]], y: [0.17, 0.82] },
    { plan: [[1.24, 0.42], [1.38, 0.45], [1.38, 0.5], [1.24, 0.525]], y: [0.26, 0.74] },
  ],
  food: [
    { plan: round(-0.431, -0.371, 0.645), y: [0, 0.1] },
    { plan: round(-0.431, -0.368, 0.555), y: [0.1, 0.36] },
    { plan: round(-0.436, -0.373, 0.61), y: [0.36, 1.35] },
    { plan: round(0.39, 0.326, 0.51), y: [0, 0.05] },
    // (with its handle)
    { plan: round(0.524, 0.425, 0.575), y: [0.05, 0.45] },
  ],
  making: [
    { plan: round(0.31, -0.163, 0.24), y: [0, 0.02] },
    { plan: [[-0.19, 0.02], [-0.03, -0.3], [0.14, -0.37], [0.47, -0.36], [0.64, -0.2], [0.71, 0.02], [0.58, 0.14], [0.36, 0.25], [0.09, 0.24]], y: [0.3, 0.75] },
    { plan: [[-0.77, 0.47], [-0.04, -0.31], [0.19, -0.47], [0.54, -0.47], [0.71, -0.36], [0.71, 0.05], [0.54, 0.27], [-0.52, 0.6], [-0.71, 0.61]], y: [0.75, 1.05] },
    { plan: [[-0.09, -0.02], [0.03, -0.37], [0.14, -0.43], [0.5, -0.38], [0.67, -0.06], [0.67, 0.04], [0.51, 0.31], [0.1, 0.13]], y: [1.05, 1.75] },
  ],
};
/** as it stands on the platform, so many places from the front */
function stand(kind, q) {
  const at = place(kind, q);
  const { x, z } = STANDS[kind];
  const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)];
  return BLOCKS[kind].map(({ plan, y }) => ({
    y: y.map((v) => v * at.size),
    plan: plan.map(([a, b]) => {
      const [u, v] = [(a - x) * at.size, (b - z) * at.size];
      return [at.x + u * c + v * s, at.z - u * s + v * c];
    }),
  }));
}
/** the gap between two of them (less than nothing: they are in each other) */
function gap(A, B) {
  if (A.y[0] >= B.y[1] || B.y[0] >= A.y[1]) return Infinity;
  let best = -Infinity;
  for (const [P, Q] of [[A.plan, B.plan], [B.plan, A.plan]]) {
    const mid = P.reduce((m, p) => [m[0] + p[0] / P.length, m[1] + p[1] / P.length], [0, 0]);
    P.forEach((p, i) => {
      const e = P[(i + 1) % P.length];
      const n = [e[1] - p[1], p[0] - e[0]];
      const l = Math.hypot(...n) * Math.sign(n[0] * (p[0] - mid[0]) + n[1] * (p[1] - mid[1]));
      best = Math.max(best, Math.min(...Q.map((v) => (n[0] * (v[0] - p[0]) + n[1] * (v[1] - p[1])) / l)));
    });
  }
  return best;
}
/** all the way round, in small steps: where each of them stands */
const N = 360;
function* round3() {
  for (let i = 0; i < N; i++) {
    const x = (i * 3) / N;
    const ring = new Ring();
    ring.x = x;
    yield { x, all: Object.fromEntries(KINDS.map((k) => [k, stand(k, ring.from(k))])), rest: i % (N / 3) === 0 };
  }
}

test('they never touch each other, wherever the ring is', () => {
  for (const { x, all, rest } of round3())
    for (const [a, b] of [['music', 'food'], ['food', 'making'], ['making', 'music']])
      for (const A of all[a]) for (const B of all[b]) assert.ok(gap(A, B) > (rest ? 0.03 : 0), `${a} and ${b} at ${x}: ${gap(A, B)}`);
});

test('they stay on the platform, and behind the title', () => {
  const [, radius, ring] = src('platform.ts').match(/PLATE = \{ radius: ([\d.]+)[^}]*ring: ([\d.]+)/).map(Number);
  const deep = +src('letters.ts').match(/const DEPTH = ([\d.]+)/)[1];
  for (const { x, all, rest } of round3())
    for (const k of KINDS)
      for (const { plan, y } of all[k]) {
        // (a floating island may reach over the edge)
        if (y[0] > 0.05) continue;
        for (const p of plan) {
          const far = Math.hypot(...p);
          assert.ok(far < radius + (rest ? 0 : 0.09), `${k} reaches ${far} at ${x}`);
          if (p[1] > Math.abs(p[0])) assert.ok(far < ring - deep / 2 - 0.1, `${k} is in the title at ${x}: ${far}`);
        }
      }
});

test('a turn takes less than a second, sets off and arrives softly, and nothing swings past its place', () => {
  for (const from of KINDS)
    for (const to of KINDS) {
      if (from === to) continue;
      const ring = new Ring(from);
      const third = KINDS.find((k) => k !== from && k !== to);
      ring.show(to);
      assert.equal(ring.front, to);
      let [t, x, fastest] = [0, ring.x, 0];
      const way = Math.sign(ring.from(to));
      const was = Object.fromEntries(KINDS.map((k) => [k, place(k, ring.from(k))]));
      let behind = 0;
      for (; !ring.still && t < 2; t += 1 / 240) {
        ring.step(1 / 240);
        const d = (((ring.x - x) * way + 4.5) % 3) - 1.5;
        assert.ok(d > -1e-9, 'it only ever goes on');
        fastest = Math.max(fastest, d * 240);
        if (t < 0.02 || t > 0.8) assert.ok(d * 240 < 0.35, `it is at ${d * 240} at ${t}`);
        x = ring.x;
        const [a, b, c] = [from, to, third].map((k) => [k, place(k, ring.from(k))]);
        // the one gets smaller and falls back, the other grows and comes forward
        assert.ok(a[1].near <= was[from].near + 1e-9 && b[1].near >= was[to].near - 1e-9);
        assert.ok(a[1].z < 0.1 && b[1].z < 0.1, 'none of them comes nearer than the front');
        behind = Math.min(behind, c[1].z);
        for (const [k, p] of [a, b, c]) was[k] = p;
      }
      assert.ok(t > 0.65 && t < 0.9, `${from} to ${to} takes ${t}`);
      assert.ok(fastest < 3, `it rushes: ${fastest}`);
      assert.ok(behind < -1.1, `${third} goes round behind: ${behind}`);
      assert.deepEqual(KINDS.map((k) => +ring.from(k).toFixed(9)), KINDS.map((k) => +new Ring(to).from(k).toFixed(9)));
    }
});

test('nothing jumps, whatever is asked for and whenever, and the last wish counts', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ring = new Ring();
  const look = () => KINDS.map((k) => place(k, ring.from(k)));
  let last = look();
  let wish = ring.front;
  for (let i = 0; i < 20000; i++) {
    if (rnd() < 0.03) ring.show((wish = KINDS[Math.floor(rnd() * 3)]));
    ring.step(1 / 60);
    const now = look();
    now.forEach((p, j) => {
      const far = Math.hypot(p.x - last[j].x, p.z - last[j].z);
      assert.ok(far < 0.36, `${KINDS[j]} jumps ${far}`);
      assert.ok(Math.abs(p.size - last[j].size) < 0.05 && Math.abs(p.yaw - last[j].yaw) < 0.12, `${KINDS[j]} changes at once`);
    });
    last = now;
    if (i % 400 === 399) {
      for (let j = 0; j < 90; j++) ring.step(1 / 60);
      assert.ok(ring.still, 'it comes to rest');
      assert.equal(ring.front, wish);
      assert.equal(ring.from(wish), 0);
      last = look();
    }
  }
});

test('without motion it is there at once', () => {
  const ring = new Ring();
  ring.show('food');
  ring.step(0.1);
  ring.set('making');
  assert.ok(ring.still);
  assert.equal(ring.front, 'making');
  assert.deepEqual(KINDS.map((k) => place(k, ring.from(k)).near), [0, 0, 1]);
});
