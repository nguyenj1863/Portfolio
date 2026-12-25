import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ENTRIES } from '../src/content/stops.ts';
import { LETTERS, modelUrl } from '../src/lib/stage/models.ts';
import { tuck } from '../src/lib/stage/kern.ts';

const glb = gunzipSync(fs.readFileSync(path.join(import.meta.dirname, '../public', modelUrl(LETTERS))));
const glyphs = Object.fromEntries(JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).nodes.map((n) => [n.extras.char, n.extras]));
const pairs = [...new Set(ENTRIES.flatMap((e) => e.word.toUpperCase().split(' ')).flatMap((w) => [...w].slice(1).map((c, i) => w[i] + c)))];

test('every letter comes with its outline', () => {
  for (const [c, g] of Object.entries(glyphs)) {
    assert.equal(g.left.length, g.right.length, c);
    assert.ok(g.left.length >= 12, c);
    // it touches its own edges somewhere, and never leaves them
    for (const side of [g.left, g.right]) {
      assert.equal(Math.min(...side), 0, c);
      assert.ok(Math.max(...side) < g.advance, c);
    }
  }
});

test('open letters move together, straight ones stay where they are', () => {
  for (const p of ['LY', 'AT', 'TA', 'DY']) assert.ok(tuck(glyphs[p[0]], glyphs[p[1]]) > 0.1, p);
  for (const p of ['HN', 'NI', 'IN', 'UE', 'EN']) assert.ok(tuck(glyphs[p[0]], glyphs[p[1]]) < 0.02, p);
});

test('no two letters of a word ever touch', () => {
  for (const p of pairs) {
    const [a, b] = [glyphs[p[0]], glyphs[p[1]]];
    const t = tuck(a, b);
    assert.ok(t >= 0 && t < 0.25, `${p}: ${t}`);
    a.right.forEach((r, i) => assert.ok(r + b.left[i] - t >= 0, `${p} at ${i}`));
  }
});

test('without an outline nothing moves', () => {
  assert.equal(tuck(undefined, glyphs.A), 0);
  assert.equal(tuck(glyphs.A, undefined), 0);
  assert.equal(tuck({ left: [0], right: [0.3] }, glyphs.A), 0);
});
