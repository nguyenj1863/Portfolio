import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PACE, PUFFS, Pilot, SMOKE, SPEED, TAIL, puff } from '../src/lib/stage/scenes/shelf.flight.ts';

const src = (f) => fs.readFileSync(path.resolve(import.meta.dirname, '..', f), 'utf8');
const less = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const long = (a) => Math.sqrt(dot(a, a));
const STEP = 1 / 60;

/** the plane's outline: its nose, its tail, the tips of its wings, of its tail and of its fin (its left, up, ahead) */
const PLANE = [[0, 0, 0.17], [0, 0.01, -0.2], [0.24, 0.01, 0.05], [-0.24, 0.01, 0.05], [0.12, 0, 0.06], [-0.12, 0, 0.06], [0.09, 0.01, -0.19], [-0.09, 0.01, -0.19], [0, 0.08, -0.19], [0, -0.05, 0.05], [0, 0.04, 0.02]];
const at = (p, much = 1) => {
  const { at: o, ahead: a, up: u } = p;
  const s = { x: u.y * a.z - u.z * a.y, y: u.z * a.x - u.x * a.z, z: u.x * a.y - u.y * a.x };
  return PLANE.map(([l, h, n]) => ({ x: o.x + (s.x * l + u.x * h + a.x * n) * much, y: o.y + (s.y * l + u.y * h + a.y * n) * much, z: o.z + (s.z * l + u.z * h + a.z * n) * much }));
};

/** what it must not touch, as a few balls and discs, measured on the island (shelf.isle.ts has it, a little raised) */
const TREES = [[0.6, 1.12, 0, 0.1], [0.6, 1.23, 0, 0.1], [0.12, 1.16, -0.335, 0.11], [0.12, 1.3, -0.335, 0.11], [0.505, 1.12, -0.31, 0.09], [0.505, 1.2, -0.31, 0.08], [0.08, 0.985, 0.195, 0.05], [-0.12, 1.01, 0.035, 0.06], [-0.4, 0.975, 0.44, 0.05], [0.505, 0.98, 0.18, 0.045]];
const TILTED = (-28 * Math.PI) / 180;
const NORMAL = { x: Math.sin(TILTED), y: 0, z: Math.cos(TILTED) };
const GROUND = [[-0.77, 0.47], [-0.04, -0.31], [0.19, -0.47], [0.54, -0.47], [0.71, -0.36], [0.71, 0.05], [0.54, 0.27], [-0.52, 0.6], [-0.71, 0.61]];
function clear(q) {
  let best = Infinity;
  for (const [x, y, z, r] of TREES) best = Math.min(best, long(less(q, { x, y, z })) - r);
  // the tower, and its hat
  const off = Math.hypot(q.x - 0.325, q.z + 0.07);
  best = Math.min(best, Math.hypot(Math.max(0, off - 0.17), Math.max(0, q.y - 1.5, 0.95 - q.y)), Math.hypot(Math.max(0, off - 0.24), Math.max(0, q.y - 1.65, 1.46 - q.y)));
  // the blades, all the way round
  const d = less(q, { x: 0.215, y: 1.395, z: 0.155 });
  const h = dot(d, NORMAL);
  best = Math.min(best, Math.hypot(h, Math.max(0, Math.sqrt(Math.max(0, dot(d, d) - h * h)) - 0.36)));
  // the ground, and the rock under it (which is smaller)
  let side = -Infinity;
  GROUND.forEach((p, i) => {
    const e = GROUND[(i + 1) % GROUND.length];
    const l = Math.hypot(e[0] - p[0], e[1] - p[1]);
    side = Math.max(side, ((e[1] - p[1]) * (q.x - p[0]) - (e[0] - p[0]) * (q.z - p[1])) / l);
  });
  return Math.min(best, Math.hypot(Math.max(0, side), Math.max(0, q.y - 0.95, 0.35 - q.y)));
}

test('it flies round the island, but never in the same circles: figures change, and so does the way round', () => {
  const p = new Pilot();
  const seen = new Set();
  const lasts = { 1: 0, [-1]: 0 };
  let [turns, was, fast, hurries, quick] = [0, p.way, 0, 0, false];
  const N = 60 * 300;
  // which way round it really goes: the angle it covers, seen from above
  let round = 0;
  for (let i = 0; i < N; i++) {
    const a = Math.atan2(p.at.z, p.at.x);
    p.step(STEP, 1, false);
    let d = Math.atan2(p.at.z, p.at.x) - a;
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    lasts[Math.sign(d) || 1] += Math.abs(d);
    round += Math.abs(d);
    seen.add(p.figure);
    if (p.way !== was) turns++;
    was = p.way;
    const q = p.pace > 1.5;
    if (q) fast++;
    if (q && !quick) hurries++;
    quick = q;
  }
  assert.deepEqual([...seen].sort(), ['dive', 'high', 'lap', 'loop', 'roll', 'turn']);
  assert.ok(round / (2 * Math.PI) > 25, 'it keeps going round');
  assert.ok(turns >= 14 && turns <= 60, `it turns round ${turns} times in five minutes`);
  for (const w of [1, -1]) assert.ok(lasts[w] / round > 0.25, `one way round is ${lasts[w] / round} of it`);
  assert.ok(fast / N > 0.33 && fast / N < 0.6, `it hurries for ${fast / N} of the time`);
  assert.ok(hurries > 45, `it hurries ${hurries} times`);
});

test('it has no kinks: it flies where it looks, as fast as it should, and never jumps', () => {
  const p = new Pilot(3);
  let last = { ...p.at };
  let [pace, up] = [p.pace, { ...p.up }];
  for (let i = 0; i < 60 * 240; i++) {
    p.step(STEP, 1, false);
    const d = less(p.at, last);
    const v = long(d) / STEP;
    assert.ok(v > SPEED * 0.6 && v < SPEED * PACE.hurries * 1.12, `it is ${v} fast at ${i / 60}`);
    assert.ok(dot(d, p.ahead) / long(d) > 0.985, `it flies sideways at ${i / 60}: ${dot(d, p.ahead) / long(d)}`);
    assert.ok(Math.abs(long(p.ahead) - 1) < 1e-6 && Math.abs(long(p.up) - 1) < 1e-6 && Math.abs(dot(p.ahead, p.up)) < 1e-6);
    assert.ok(Math.abs(p.pace - pace) < 0.13, 'its speed changes gradually');
    assert.ok(dot(p.up, up) > Math.cos(0.25), `it flips over at ${i / 60}`);
    last = { ...p.at };
    pace = p.pace;
    up = { ...p.up };
  }
});

test('it leans into its turns', () => {
  const p = new Pilot(5);
  const [a, sum] = [{ ...p.ahead }, []];
  for (let i = 0; i < 60 * 60; i++) {
    p.step(STEP, 1, false);
    const bends = less(p.ahead, a);
    const n = long(bends);
    // (not while it rolls, or stands on its head)
    if (n / STEP > 0.9 && p.up.y > 0.4) sum.push(dot(p.up, bends) / n);
    Object.assign(a, p.ahead);
  }
  assert.ok(sum.length > 400);
  assert.ok(sum.filter((s) => s > 0.1).length / sum.length > 0.93, 'its back is turned to the outside');
});

test('it touches nothing, wherever it flies: not the blades, not the trees, not the ground', () => {
  for (const seed of [7, 8, 9]) {
    const p = new Pilot(seed);
    for (let i = 0; i < 60 * 240; i++) {
      p.step(STEP, 1, false);
      if (i % 3) continue;
      const near = Math.min(...at(p).map(clear));
      assert.ok(near > 0.06, `${p.figure}: ${near} at ${JSON.stringify(p.at)}`);
      // and it stays round the island, over the platform and away from the words
      assert.ok(Math.abs(p.at.x) < 1.35 && Math.abs(p.at.z) < 1.15 && p.at.y > 0.6 && p.at.y < 1.85, JSON.stringify(p.at));
    }
  }
});

test('at the side it keeps to small quiet laps over the meadow, and on the way there it hops over the mill', () => {
  const p = new Pilot(7, 0);
  const box = [Infinity, -Infinity];
  for (let i = 0; i < 60 * 60; i++) {
    p.step(STEP, 0, false);
    if (i % 3) continue;
    const all = at(p);
    for (const q of all) box.splice(0, 2, Math.min(box[0], q.x), Math.max(box[1], q.x));
    assert.ok(Math.min(...all.map(clear)) > 0.05);
    assert.ok(Math.abs(p.pace - 1) < 0.05, 'nobody is hurried there');
  }
  assert.ok(box[0] > -1.2 && box[1] < -0.1, `it takes up ${box}`);
  // from wherever it is, both ways, as the ring turns
  const near = (u) => Math.max(0, 1 - (1 - u * u * u * (10 - 15 * u + 6 * u * u)) ** 2) ** 3;
  for (let i = 0; i < 80; i++) {
    const front = i % 2;
    const q = new Pilot(7 + i, front);
    for (let j = 0; j < (i * 97) % 600; j++) q.step(1 / 30, front, false);
    for (let j = 0; j <= 50; j++) {
      q.step(0.82 / 50, near(front ? 1 - j / 50 : j / 50), false);
      assert.ok(Math.min(...at(q).map(clear)) > 0.004, `${i}: it flies through the mill`);
    }
  }
});

test('its smoke lies where it has been, is as good as endless, and there is never more of it than there is room for', () => {
  const p = new Pilot(7);
  const was = [];
  const q = puff();
  const mark = () => {
    const back = TAIL.back;
    was.push({ x: p.at.x - p.ahead.x * back, y: p.at.y - p.ahead.y * back, z: p.at.z - p.ahead.z * back });
  };
  for (let i = 0; i < 60 * 6; i++) {
    p.step(STEP, 1, false);
    mark();
  }
  for (let i = 0; i < 60 * 90; i++) {
    p.step(STEP, 1, false);
    mark();
    if (i % 60) continue;
    let many = 0;
    let last = null;
    const way = was.slice(-60 * 6);
    while (p.puff(many, 1, q)) {
      const from = Math.min(...way.map((w) => long(less(q, w))));
      assert.ok(from < 0.03 + 0.11 * q.age, `a puff is ${from} from where it has been`);
      assert.ok(q.age >= 0 && q.age < 1 && q.dense >= 0 && q.dense < 1.2 && q.r > 0.01 && q.r < 0.13);
      if (last) {
        assert.ok(q.age > last.age, 'the older, the further back');
        // (the oldest are hardly there)
        if (q.age < 0.9) assert.ok(long(less(q, last)) < q.r + last.r + 0.045, 'there are no holes in it');
      } else assert.ok(long(less(q, way.at(-1))) < 0.08, 'it begins at its tail');
      last = { x: q.x, y: q.y, z: q.z, age: q.age, r: q.r };
      many++;
    }
    assert.ok(many > 70 && many < PUFFS, `${many} puffs`);
    assert.ok(last.age > 0.93, 'none of them is taken away before it has faded');
  }
  // at the side there is less of it
  const s = new Pilot(7, 0);
  let few = 0;
  while (s.puff(few, 0, q)) few++;
  assert.ok(few > 8 && few < 45, `${few} at the side`);
  assert.ok(SMOKE.aside < SMOKE.lasts / 2);
});

test('when the island comes apart it makes room and slows down, and it still never jumps', () => {
  const p = new Pilot(7);
  let last = { ...p.at };
  let apart = false;
  for (let i = 0; i < 60 * 200; i++) {
    if (i % 430 === 200) apart = true;
    if (i % 430 === 420) apart = false;
    p.step(STEP, 1, apart);
    const d = long(less(p.at, last));
    assert.ok(d < 0.055, `it jumps ${d} at ${i / 60}`);
    last = { ...p.at };
    if (i % 430 === 400) {
      const hidden = p.at.z < -0.3 && Math.abs(p.at.x - 0.28) < 0.6;
      assert.ok(p.pace < 0.6 || hidden, `it is still ${p.pace} fast`);
    }
  }
  const far = (whole) => {
    const q = new Pilot(7, 1, !whole);
    let [wide, high] = [0, 0];
    for (let i = 0; i < 60 * 120; i++) {
      q.step(STEP, 1, !whole);
      wide = Math.max(wide, Math.abs(q.at.x));
      high += q.at.y / 7200;
    }
    return [wide, high];
  };
  const [[w0, h0], [w1, h1]] = [far(true), far(false)];
  assert.ok(w1 > w0 * 1.1 && h1 > h0 + 0.12, `it makes room: ${w0} to ${w1}, ${h0} to ${h1}`);
});

test('whoever comes to it sees it at once, and its smoke; without motion that is all they see', () => {
  for (const near of [1, 0]) {
    const p = new Pilot(undefined, near);
    assert.ok(p.at.z > 0 && (near ? p.at.x < 0 : true), 'it is in front of the island');
    const q = puff();
    let many = 0;
    while (p.puff(many, near, q)) many++;
    assert.ok(many > (near ? 60 : 8));
    const again = new Pilot(undefined, near);
    assert.deepEqual(again.at, p.at);
  }
});

test('the clouds are where it never flies, and the code knows how far its tail is from its middle', () => {
  const rows = [...src('src/lib/stage/scenes/shelf.isle.ts').matchAll(/shape: '(\w)', size: ([\d.]+)[^}]*? at: \[([^\]]+)\], aside: \[([^\]]+)\]/g)];
  assert.equal(rows.length, 6);
  // (how far each shape reaches: wide, high, deep)
  const reach = { a: [0.25, 0.13, 0.14], b: [0.18, 0.1, 0.12], c: [0.1, 0.09, 0.13] };
  for (const [near, i] of [[1, 3], [0, 4]]) {
    const clouds = rows.map((m) => ({ at: m[i].split(',').map(Number), r: reach[m[1]].map((v) => v * m[2]) }));
    const p = new Pilot(7, near);
    for (let j = 0; j < 60 * 200; j++) {
      p.step(STEP, near, false);
      if (j % 4) continue;
      for (const q of at(p))
        for (const c of clouds) {
          const d = [q.x, q.y, q.z].map((v, k) => (v - c.at[k]) / (c.r[k] + 0.03));
          assert.ok(Math.hypot(...d) > 1, `it flies through the cloud at ${c.at}`);
        }
    }
  }
  assert.ok(TAIL.back > 0.15 && TAIL.back < 0.24);
});
