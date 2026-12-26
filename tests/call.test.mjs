import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BARS, DEEP, KEYS, REQUESTS, STROKES, T, WIDE, bar, came, lamp, loud, speaks, stroke, tick } from '../src/lib/stage/scenes/guelph.call.ts';

const FRAME = 1 / 60;
const over = (f) => {
  for (let t = 0; t <= T.end; t += FRAME) f(t);
};

test('a request comes up, is heard, is dealt with and gets its mark, in this order', () => {
  assert.ok(T.comes < T.lamp && T.lamp < T.voice && T.voice < T.types && T.types < T.hush && T.hush < T.done && T.done < T.off && T.off < T.end);
  for (const s of STROKES) assert.ok(s.at(-1).at + T.stroke < T.done, 'the last key is up again before the mark comes');
  // and then it is quiet for longer than it was busy
  assert.ok(T.end - T.off > 0.8 * T.off - 0.1, `${(T.end - T.off).toFixed(1)} s of rest after ${T.off.toFixed(1)} s`);
});

test('the light is only on while somebody is listened to', () => {
  assert.equal(lamp(0), 0);
  assert.equal(lamp(T.voice), 1);
  assert.equal(lamp(T.done), 1);
  assert.equal(lamp(T.end), 0);
  REQUESTS.forEach((_, n) => over((t) => speaks(n, t) > 0 && assert.equal(lamp(t), 1, `at ${t.toFixed(2)} s`)));
});

test('before a request and after it nothing moves', () => {
  REQUESTS.forEach((_, n) => {
    for (let i = 0; i < BARS; i++) {
      assert.equal(bar(n, i, 0), 0, 'the line is flat');
      assert.equal(bar(n, i, T.done), bar(n, i, T.end), 'the voice stays as it was');
    }
    for (const s of STROKES[n]) assert.equal(stroke(s.at, 0) + stroke(s.at, T.done), 0);
  });
  assert.equal(came(T.lamp + 0.1), 1);
  assert.equal(tick(T.done), 0);
  assert.equal(tick(T.off), 1);
});

test('nothing jumps', () => {
  const steps = [lamp, came, tick, ...REQUESTS.flatMap((_, n) => [(t) => speaks(n, t), (t) => bar(n, 20, t)])];
  for (const f of steps) {
    let last = f(0);
    over((t) => {
      assert.ok(Math.abs(f(t) - last) < 0.45, `${last} to ${f(t)} at ${t.toFixed(2)} s`);
      last = f(t);
    });
  }
});

test('every voice is one: loud and quiet, and none like another', () => {
  const all = REQUESTS.map((_, n) => Array.from({ length: BARS }, (_, i) => loud(n, i)));
  for (const v of all) {
    assert.ok(Math.max(...v) > 0.7 && Math.max(...v) <= 1, `loudest ${Math.max(...v)}`);
    assert.ok(v.filter((x) => x < 0.12).length > BARS * 0.15, 'there is breath in it');
    assert.ok(v[0] < 0.05 && v.at(-1) < 0.05, 'and it begins and ends quietly');
  }
  for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) assert.ok(all[a].some((x, i) => Math.abs(x - all[b][i]) > 0.3));
});

test('the keyboard is a real one: full rows, no key over another, a key for every letter that is typed', () => {
  for (let r = 0; r < DEEP; r++) {
    const row = KEYS.filter((k) => k.z === r - (DEEP - 1) / 2);
    assert.ok(Math.abs(row.reduce((a, k) => a + k.w, 0) - WIDE) < 1e-9, `row ${r}`);
    for (let i = 1; i < row.length; i++) assert.ok(Math.abs(row[i].x - row[i].w / 2 - (row[i - 1].x + row[i - 1].w / 2)) < 1e-9);
  }
  STROKES.forEach((s, n) => {
    assert.equal(s.length, REQUESTS[n].types.length + 1);
    assert.equal(s.slice(0, -1).map((k) => KEYS[k.key].ch).join(''), REQUESTS[n].types);
    // one hand: a key is on its way up before the next goes down
    for (let i = 1; i < s.length; i++) assert.ok(s[i].at - s[i - 1].at >= T.stroke - 1e-9);
  });
});
