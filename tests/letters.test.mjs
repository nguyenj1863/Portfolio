import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ENTRIES } from '../src/content/stops.ts';
import { LETTERS, modelUrl } from '../src/lib/stage/models.ts';
import { clearance, narrowed, outside, tuck } from '../src/lib/stage/kern.ts';
import { titleOf } from '../src/lib/stage/titles.ts';
import { Rail } from '../src/lib/stage/rail.ts';
import { Lean } from '../src/lib/stage/lean.ts';
import { Body, Shape, Sheet, surround } from '../src/lib/stage/sheet.ts';

const glb = gunzipSync(fs.readFileSync(path.join(import.meta.dirname, '../public', modelUrl(LETTERS))));
const glyphs = Object.fromEntries(JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).nodes.map((n) => [n.extras.char, n.extras]));
const WORDS = ENTRIES.map((e) => e.word.toUpperCase());
/** the alphabet as a title has it cut */
const cutFor = (word) => {
  const { wide = 1 } = titleOf(word);
  return Object.fromEntries(Object.entries(glyphs).map(([c, g]) => [c, { advance: g.advance * wide, ...narrowed({ left: g.left, right: g.right }, wide) }]));
};
/** the neighbours in a word */
const pairs = WORDS.flatMap((w) => w.split(' ').flatMap((part) => [...part].slice(1).map((c, i) => ({ word: w, a: part[i], b: c, g: cutFor(w) }))));
/** the circle the titles stand on, and how far round it one may reach to either side (letters.ts, platform.ts) */
const RING = 1.55;
const PLATE = 1.8;
const MOST = 0.85;

test('the alphabet has the letters the titles need, and no others', () => {
  const need = [...new Set(WORDS.flatMap((w) => [...w]))].filter((c) => c !== ' ').sort();
  assert.deepEqual(Object.keys(glyphs).sort(), need, 'npm run models -- letters makes it again');
});

test('every letter comes with its outline and the shape it collides with', () => {
  for (const [c, g] of Object.entries(glyphs)) {
    assert.equal(g.left.length, g.right.length, c);
    assert.ok(g.left.length >= 12, c);
    // it touches its own edges somewhere, and never leaves them
    for (const side of [g.left, g.right]) {
      assert.equal(Math.min(...side), 0, c);
      assert.ok(Math.max(...side) < g.advance, c);
    }
    const n = g.hull.length / 2;
    assert.ok(n >= 3 && n <= 8, `${c}: ${n} corners`);
    for (let i = 0; i < n; i++) {
      const [x0, y0, x1, y1, x2, y2] = [0, 1, 2].flatMap((k) => [g.hull[((i + k) % n) * 2], g.hull[((i + k) % n) * 2 + 1]]);
      assert.ok((x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1) > 0, `${c}: convex, and anticlockwise`);
    }
  }
});

test('a letter is taken anywhere within its outline, also where there is a hole in it', () => {
  for (const [c, g] of Object.entries(glyphs)) {
    const mid = g.hull.filter((_, k) => k % 2 === 0).reduce((a, x) => a + x, 0) / (g.hull.length / 2);
    const high = g.hull.filter((_, k) => k % 2 === 1).reduce((a, y) => a + y, 0) / (g.hull.length / 2);
    assert.equal(outside(g.hull, mid, high), 0, `${c}: its middle`);
    assert.ok(outside(g.hull, -0.2, high) > 0.15 && outside(g.hull, g.advance + 0.2, high) > 0.15, `${c}: beside it`);
  }
  const square = [0, 0, 1, 0, 1, 1, 0, 1];
  assert.equal(outside(square, 0.5, 0.01), 0);
  assert.ok(Math.abs(outside(square, 1.3, 0.5) - 0.3) < 1e-9 && Math.abs(outside(square, 1.3, 1.4) - 0.5) < 1e-9);
});

test('open letters move together, straight ones stay where they are', () => {
  const g = glyphs;
  for (const p of ['LY', 'AT', 'TA']) assert.ok(tuck(g[p[0]], g[p[1]]) > 0.05, p);
  for (const p of ['HN', 'NI', 'IN', 'EN']) assert.ok(tuck(g[p[0]], g[p[1]]) < 0.02, p);
  assert.equal(tuck(undefined, g.A), 0);
  assert.equal(tuck(g.A, undefined), 0);
  assert.equal(tuck({ left: [0], right: [0.3] }, g.A), 0);
});

test('no two letters of a word ever touch, and all have about the same air between them', () => {
  for (const { word, a, b, g } of pairs) {
    const t = tuck(g[a], g[b]);
    const { track } = titleOf(word);
    const gaps = g[a].right.map((r, i) => r + g[b].left[i] + track - t);
    assert.ok(Math.min(...gaps) > 0.02, `${word}, ${a}${b}: ${Math.min(...gaps).toFixed(3)}`);
  }
});

test('every title fits the front of the plate with letters of nearly the size it asks for', () => {
  for (const w of WORDS) {
    const set = titleOf(w);
    const g = cutFor(w);
    const chars = [...w];
    let width = 0;
    chars.forEach((c, i) => {
      width += c === ' ' ? set.space : g[c].advance;
      const next = chars[i + 1];
      if (next && c !== ' ' && next !== ' ') width += set.track - tuck(g[c], g[next]);
    });
    const cap = Math.min(set.cap, (2 * MOST * RING) / width);
    assert.ok(cap > set.cap * 0.86, `${w}: ${cap.toFixed(3)} m instead of ${set.cap}`);
    // and none is so short that it looks lost there
    assert.ok(cap * width > 1.3, `${w} is ${(cap * width).toFixed(2)} m wide`);
  }
});

test('a long title may be cut narrower, but its strokes stay as strong as they are high', () => {
  // an I is one upright stroke, a dash one that lies
  for (const w of WORDS) {
    const { wide = 1 } = titleOf(w);
    assert.ok(wide <= 1 && glyphs.I.advance * wide > 0.2, `${w}: an upright stroke is ${(glyphs.I.advance * wide).toFixed(3)} cap heights`);
  }
  // and nobody's name is shortened
  for (const e of ENTRIES) if (['karbon', 'guelph', 'code-ninjas', 'kal'].includes(e.id)) assert.equal(e.word.toLowerCase().replace(/[^a-z]/g, ''), e.name.toLowerCase().replace(/[^a-z]/g, ''));
});

test('a title stands on a true circle, whose middle is the plate’s', () => {
  const width = 2 * MOST * RING;
  const rail = new Rail({ front: RING, bend: RING, width }, PLATE);
  const mid = rail.at(0);
  assert.deepEqual([mid.x, mid.z, mid.yaw], [0, RING, 0]);
  let last = mid;
  for (let s = 0.02; s < width / 2; s += 0.02) {
    const p = rail.at(s);
    const q = rail.at(-s);
    assert.ok(Math.abs(p.x + q.x) < 1e-9 && Math.abs(p.z - q.z) < 1e-9 && Math.abs(p.yaw + q.yaw) < 1e-9, 'the same to both sides');
    // distances along it are real distances, and so is the radius: turned about the plate's middle it stays where it is
    assert.ok(Math.abs(Math.hypot(p.x - last.x, p.z - last.z) - 0.02) < 1e-4, `at ${s}`);
    assert.ok(Math.abs(Math.hypot(p.x, p.z) - RING) < 2e-3, `${Math.hypot(p.x, p.z)} at ${s}`);
    assert.ok(Math.abs(p.yaw - Math.atan2(p.x, p.z)) < 5e-3, `it faces outward at ${s}`);
    last = p;
  }
  // further out the letters leave the plate, and never turn back
  for (let s = width / 2; s < 4.5; s += 0.05) assert.ok(rail.at(s).x >= last.x - 1e-9 && (last = rail.at(s)));
  assert.ok(rail.rim > width / 2, `rim at ${rail.rim}`);
});

const FRAME = 1 / 60;
const ROOM = [0.3, 0.3];
const DEG = Math.PI / 180;

test('a letter that nobody touches does nothing', () => {
  const l = new Lean();
  for (let i = 0; i < 600; i++) l.update(FRAME, ROOM, 0, false);
  assert.deepEqual([l.a, l.f, l.t, l.v], [0, 0, 0, 0]);
});

test('it tilts the way the pointer moves, quickly, by a few degrees, and holds still while the pointer rests', () => {
  for (const way of [8, -8]) {
    const l = new Lean();
    l.touch(-Math.sign(way) * 0.9, 0.5, way, true);
    for (let i = 0; i < 8; i++) l.update(FRAME, ROOM, 0, true);
    assert.ok(l.a * Math.sign(way) > 2.5 * DEG, `after 0.13 s: ${(l.a / DEG).toFixed(1)} degrees`);
    let most = 0;
    for (let i = 0; i < 90; i++) {
      l.update(FRAME, ROOM, 0, true);
      most = Math.max(most, Math.abs(l.a));
    }
    assert.ok(most < 10 * DEG, `${(most / DEG).toFixed(1)} degrees at most`);
    const at = l.a;
    for (let i = 0; i < 30; i++) l.update(FRAME, ROOM, 0, true);
    assert.ok(Math.abs(l.a - at) < 1e-4, 'it holds');
  }
});

test('it comes upright again within half a second or so, without swinging about', () => {
  const l = new Lean();
  l.touch(0, 0.6, 10, true);
  for (let i = 0; i < 40; i++) l.update(FRAME, ROOM, 0, true);
  let under = 0;
  let t = 0;
  while (l.a || l.f || l.t) {
    l.update(FRAME, ROOM, 0, false);
    under = Math.min(under, l.a);
    t += FRAME;
    if (t > 0.6) assert.ok(Math.abs(l.a) < 0.4 * DEG, `${(l.a / DEG).toFixed(2)} degrees at ${t.toFixed(2)} s`);
    assert.ok(t < 2);
  }
  assert.ok(under > -1 * DEG, `it swings past upright by ${(-under / DEG).toFixed(1)} degrees`);
});

test('a pointer that comes from above is felt too', () => {
  const l = new Lean();
  l.touch(0.02, 0.9, 0, true);
  for (let i = 0; i < 20; i++) l.update(FRAME, ROOM, 0, true);
  assert.ok(Math.abs(l.a) > 2 * DEG);
});

test('it never leans into its neighbour', () => {
  const l = new Lean();
  for (let i = 0; i < 200; i++) {
    l.touch(1, 1, 30, i === 0);
    l.update(FRAME, [0.01, 0.02], 0, true);
    assert.ok(l.a <= 0.02 + 1e-12 && l.a >= -0.01 - 1e-12);
  }
});

test('a tilted letter still clears the one beside it', () => {
  // it turns about the corner of its foot next to the neighbour: the band at height y moves over by y times the sine
  for (const { word, a, b, g } of pairs) {
    const gap = titleOf(word).track - tuck(g[a], g[b]);
    const w = g[a].advance;
    const room = clearance(g[b].left, g[a].right, gap, w, -w / 2);
    assert.ok(room > 0.03 && room < 0.2001, `${word}, ${a}${b}: ${room}`);
    const n = g[a].right.length;
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) / n;
      const free = g[a].right[i] + gap + g[b].left[i];
      assert.ok(Math.sin(room) * y <= free + 0.02, `${word}, ${a}${b} at ${y.toFixed(2)}: ${room}`);
    }
  }
});

/** how far the window shows the room beside the platform, to the left and to the right (m): measured in windows from 390 to 2560 px */
const BESIDE = [[-0.173, 0.225], [-0.079, 0.197], [-0.024, 0.213], [0.394, 0.22], [0.024, 0.172], [0.051, 0.051]];
const RIM = 1.78;
const FLOOR = -0.24;

test('a letter that is let go at the edge of the platform comes to rest by itself, leaning on nothing that is not there', () => {
  let floored = 0;
  let n = 0;
  for (const [l, r] of BESIDE)
    for (const [c, g] of Object.entries(glyphs)) {
      const shape = new Shape(g.hull, 0.27);
      const limits = { left: -RIM - l, right: RIM + r, top: 1.8 };
      const { fixed, within, at } = surround(limits, RIM, FLOOR, shape.reach * 2);
      for (const side of [-1, 1]) {
        const k = n++;
        const s = new Sheet();
        s.fixed.push(...fixed);
        s.within = within;
        const b = new Body(shape).free();
        s.bodies.push(b);
        // let go as far out as a hand gets, turned any which way, resting, falling or thrown further
        const half = shape.reach + 0.002;
        const x = side < 0 ? limits.left + half : limits.right - half;
        b.put(x, at(x) + half + (k % 4) * 0.12, k * 0.7);
        b.vx = side * (k % 3) * 1.6;
        b.w = Math.sin(k * 3) * 5;
        s.wake();
        for (let t = 0; t < 7 && !s.resting; t += 1 / 60) s.update(1 / 60);
        const who = `${c}, throw ${k}`;
        assert.ok(s.resting, `${who}: at rest`);
        assert.ok(Math.abs(s.beyond(b)) < 0.012, `${who}: ${s.beyond(b).toFixed(3)} too far out`);
        if (b.low < -0.02) floored++;
        // without the walls it stays exactly as it is
        const bare = new Sheet();
        bare.fixed.push(...fixed.slice(0, 2));
        const twin = new Body(shape).free().put(b.x, b.y, b.a);
        bare.bodies.push(twin);
        bare.wake();
        for (let t = 0; t < 1.5; t += 1 / 60) bare.update(1 / 60);
        assert.ok(Math.hypot(twin.x - b.x, twin.y - b.y) < 0.004 && Math.abs(twin.a - b.a) < 0.02, `${who}: something held it up (it moves ${Math.hypot(twin.x - b.x, twin.y - b.y).toFixed(3)} m and turns ${Math.abs(twin.a - b.a).toFixed(2)})`);
      }
    }
  // where there is room beside the platform it may fall off it, and lies on the floor
  assert.ok(floored > 5, `${floored} of ${n} on the floor`);
});

test('beside the platform there is a floor only where a letter has room on it', () => {
  const size = 0.38;
  const wide = surround({ left: -RIM - 0.6, right: RIM + 0.2, top: 1.8 }, RIM, FLOOR, size);
  assert.equal(wide.at(-RIM - 0.1), FLOOR);
  assert.equal(wide.at(RIM + 0.1), 0);
  assert.equal(wide.at(0), 0);
  assert.ok(wide.within[0] < -RIM && wide.within[1] === RIM);
  // the words may stand over the platform: letters stay clear of them
  const tight = surround({ left: -1.5, right: RIM + 0.2, top: 1.8 }, RIM, FLOOR, size);
  assert.ok(tight.within[0] > -1.5 && tight.within[0] < -1.4);
});
