import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { COACH, COACHES, ENGINE, GAP, LOOP, SPEED, Track, Train, behind } from '../src/lib/stage/scenes/greenshift.track.ts';

const track = new Track();
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** how far a point is from the middle of the line */
const LINE = Array.from({ length: 4000 }, (_, i) => track.at((track.length * i) / 4000));
const off = (p) => Math.min(...LINE.map((q) => apart(p, q)));

test('equal distances along the line are equal distances on the ground, all the way round and where it closes', () => {
  const step = 0.01;
  for (let s = -0.5; s < track.length + 0.5; s += step) {
    const d = apart(track.at(s), track.at(s + step));
    assert.ok(Math.abs(d - step) < step * 0.004, `${s}: ${d}`);
  }
  assert.ok(apart(track.at(0), track.at(track.length)) < 1e-9);
  assert.ok(apart(track.at(-1), track.at(track.length * 3 - 1)) < 1e-9);
});

test('three rounds at any frame rate: no jump, the same speed, every carriage on the line and pointing along it', () => {
  const round = track.length / SPEED;
  for (const fps of [24, 60, 144]) {
    const train = new Train(track);
    train.s = 1.234;
    train.place();
    const start = train.s;
    let before = train.poses.map((p) => ({ ...p }));
    let far = 0;
    const n = Math.ceil(round * 3 * fps);
    for (let i = 0; i < n; i++) {
      train.step(1 / fps);
      far += SPEED / fps;
      for (const [j, p] of train.poses.entries()) {
        const moved = apart(p, before[j]);
        // (a carriage's middle cuts the curve a little, so it is a trace slower there)
        assert.ok(moved > (SPEED / fps) * 0.97 && moved < (SPEED / fps) * 1.001, `${fps} fps, ${i}: ${j} moved ${moved}`);
        assert.ok(turn(p.yaw, before[j].yaw) < 0.12, `${fps} fps, ${i}: ${j} turned ${turn(p.yaw, before[j].yaw)}`);
        // forward, never sideways: it goes the way it points (a stiff carriage on two bogies is off by a degree where a curve begins)
        const way = Math.atan2(p.x - before[j].x, p.z - before[j].z);
        const mean = p.yaw - Math.atan2(Math.sin(p.yaw - before[j].yaw), Math.cos(p.yaw - before[j].yaw)) / 2;
        assert.ok(turn(way, mean) < 0.025, `${fps} fps, ${i}: ${j} slides by ${turn(way, mean)}`);
      }
      before = train.poses.map((p) => ({ ...p }));
    }
    const want = (start + far) % track.length;
    assert.ok(Math.min(Math.abs(train.s - want), track.length - Math.abs(train.s - want)) < 1e-6, `${fps}: ${train.s} ${want}`);
  }
});

test('the bogies stand on the rails, and the carriages stay the same way apart', () => {
  const train = new Train(track);
  for (let s = 0; s < track.length; s += 0.05) {
    train.s = s;
    train.place();
    for (const [i, p] of train.poses.entries()) {
      const { length, bogie } = i ? COACH : ENGINE;
      const on = (d) => ({ x: p.x + Math.sin(p.yaw) * d, z: p.z + Math.cos(p.yaw) * d });
      for (const d of [bogie, -bogie]) assert.ok(off(on(d)) < 0.0012, `bogie ${off(on(d))} off at ${s}`);
      // and its ends don't swing out over what stands beside the track
      for (const d of [length / 2, -length / 2]) assert.ok(off(on(d)) < 0.012, `end ${off(on(d))} off at ${s}`);
      if (!i) continue;
      const q = train.poses[i - 1];
      const other = i > 1 ? COACH : ENGINE;
      const a = on(length / 2);
      const b = { x: q.x - (Math.sin(q.yaw) * other.length) / 2, z: q.z - (Math.cos(q.yaw) * other.length) / 2 };
      const gap = apart(a, b);
      assert.ok(gap > GAP * 0.55 && gap < GAP * 1.35, `gap ${gap} at ${s}`);
    }
  }
  assert.equal(behind(COACHES - 1) + COACH.length / 2 < track.length / 3, true, 'it is much shorter than the line');
});

test('what the model puts round the railway leaves room for the train', () => {
  const file = path.resolve(import.meta.dirname, '../public/models/stage/greenshift.glb.gz');
  const glb = gunzipSync(fs.readFileSync(file));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const trees = json.nodes.find((n) => n.name === 'trees').extras.places;
  assert.equal(trees.length % 7, 0);
  assert.ok(trees.length / 7 > 80);
  /** half a carriage, and what it swings out */
  const half = 0.029 + 0.012;
  for (let i = 0; i < trees.length; i += 7) {
    const [x, z, size] = trees.slice(i, i + 3);
    // a crown is about 0.56 as wide as the tree is high
    assert.ok(off({ x, z }) > half + size * 0.28, `a tree at ${x}, ${z} is ${off({ x, z })} from the line`);
  }
  // the blocks end 0.094 inside the line (INNER in build_greenshift.py), and they only move up and down
  assert.ok(0.094 > half + 0.03);
  assert.equal(LOOP.n, 3);
});
