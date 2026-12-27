import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { FLOATS, HOME, LINE, OTHERS, RIG, RING, RINGS, ROUND, SHOWN, angler, fish, ringAge } from '../src/lib/stage/scenes/shelf.fishing.ts';

const at = (u, k = 1) => fish(((u % ROUND) + ROUND) % ROUND, k, angler());
/** everything that can be seen of it, one after the other */
const all = (a) => ({ back: a.back, tall: a.tall, kick: a.kick, mood: a.mood, lift: a.lift, wrist: a.wrist, bend: a.bend, slack: a.slack, 'tip f': a.tip.f, 'tip y': a.tip.y, 'hook f': a.hook.f, 'hook y': a.hook.y, 'hook s': a.hook.s, 'prey f': a.prey.f, 'prey y': a.prey.y, 'prey s': a.prey.s, 'leans f': a.leans.f, 'leans s': Math.sin(a.leans.s), long: a.long, look: a.look, gaze: a.gaze, crane: a.crane });
/** when it is out of the latte and on the hook */
const caught = (a) => a.prey.y > RIG.rim && Math.hypot(a.prey.f - a.hook.f, a.prey.s - a.hook.s) < 0.01;

test('a round ends where it begins', () => {
  const [a, b] = [all(at(0)), all(fish(ROUND, 1, angler()))];
  for (const n in a) assert.ok(Math.abs(a[n] - b[n]) < 4e-3, `${n}: ${a[n]} and ${b[n]}`);
});

test('nothing jumps, at any time of it', () => {
  // (the most that anything may change in a 240th of a second)
  const most = { mood: 0.05, kick: 0.12, 'prey y': 0.026, 'leans f': 0.03, 'leans s': 0.06, 'hook y': 0.026, 'tip f': 0.03, 'tip y': 0.03, bend: 0.03, long: 0.09, look: 0.04, crane: 0.03, slack: 0.05 };
  let last = all(at(0));
  for (let i = 1; i <= ROUND * 240; i++) {
    const now = all(at(i / 240));
    for (const n in now) assert.ok(Math.abs(now[n] - last[n]) < (most[n] ?? 0.02), `${n} jumps from ${last[n]} to ${now[n]} at ${i / 240}`);
    last = now;
  }
});

test('it can be made to stop at any moment, and goes back to only sitting there', () => {
  // (that moment stands still, and there is less and less of it)
  const rest = all(at(0, 0));
  for (let u = 0; u < ROUND; u += 0.05) {
    let last = all(at(u, 1));
    for (let k = 0.99; k > -0.005; k -= 0.01) {
      const now = all(at(u, Math.max(0, k)));
      for (const n in now) if (n !== 'gaze') assert.ok(Math.abs(now[n] - last[n]) < 0.08, `${n} jumps from ${last[n]} to ${now[n]} at ${u}, ${k}`);
      last = now;
    }
    for (const n in rest) if (n !== 'gaze') assert.ok(Math.abs(last[n] - rest[n]) < 1e-9, `${n} doesn't come to rest from ${u}`);
  }
});

test('it takes the whole of it: it winds up, heaves, bends the rod double and nearly falls over', () => {
  const r = { back: [9, -9], tall: [9, -9], bend: [9, -9], kick: [9, -9], mood: [9, -9], long: [9, -9] };
  for (let i = 0; i < ROUND * 120; i++) {
    const a = at(i / 120);
    for (const n in r) r[n] = [Math.min(r[n][0], a[n]), Math.max(r[n][1], a[n])];
  }
  assert.ok(r.back[0] < -0.15 && r.back[1] > 0.33, `it leans ${r.back}`);
  assert.ok(r.tall[0] < 0.92 && r.tall[1] > 1.07, `it is squeezed and stretched: ${r.tall}`);
  assert.ok(r.bend[1] > 0.35, `the rod bends ${r.bend}`);
  assert.ok(r.kick[1] > 0.8, 'its feet fly up');
  assert.ok(r.mood[1] > 1.4, 'it is furious');
  assert.ok(r.long[1] > 1.8, `the marshmallow gets ${r.long[1]} times as long`);
});

test('the marshmallow comes out of the latte, hangs before its nose for a while, and falls back into it', () => {
  const EYES = { f: 0.36, y: RIG.seat + 0.77 };
  let [out, before, falls] = [0, 0, 0];
  let was = false;
  let top = 0;
  for (let i = 0; i < ROUND * 240; i++) {
    const a = at(i / 240);
    const { prey } = a;
    top = Math.max(top, prey.y);
    if (caught(a)) out += 1 / 240;
    // near its face, where it can look it in the eye
    if (caught(a) && Math.abs(prey.y - EYES.y) < 0.42 && prey.f - EYES.f < 0.95) before += 1 / 240;
    if (was && !caught(a) && prey.y > RIG.rim) falls++;
    was = caught(a);
    // whenever it is lower than the rim it is inside the cup
    if (prey.y < RIG.rim + 0.03) assert.ok(Math.hypot(prey.f - RIG.cup, prey.s) < RIG.pond - 0.04, `it goes through the cup at ${i / 240}`);
    assert.ok(prey.y > RIG.level - 0.1, `it goes under for good at ${i / 240}`);
  }
  assert.ok(out > 1.8, `it is out for ${out}`);
  assert.ok(before > 1.2, `it looks at it for ${before}`);
  assert.ok(top > 0.75, `it flies up to ${top}`);
  assert.equal(falls, 1, 'it slips off the hook once');
  const end = at(ROUND - 0.05).prey;
  assert.ok(Math.hypot(end.f - RIG.cup - HOME.f, end.s - HOME.s) < 0.02 && Math.abs(end.y - RIG.level - FLOATS) < 0.01, 'it floats where it did');
  assert.ok(caught(at(SHOWN)), 'the still picture shows what it is about');
});

test('it looks at whoever is there, and at the marshmallow while something is going on', () => {
  assert.equal(at(0).look, 0);
  assert.equal(at(1.5).look, 0);
  for (const u of [3, 4.5, 6.5]) assert.equal(at(u).look, 1);
  assert.equal(at(8.6).look, 0, 'and then it turns to whoever has seen it');
  assert.ok(at(8.6).mood > 1.4);
});

test('the line reaches from the rod to the hook, and is never longer than it is', () => {
  for (let i = 0; i < ROUND * 120; i++) {
    const a = at(i / 120);
    const way = Math.hypot(a.tip.f - a.hook.f, a.tip.y - a.hook.y);
    assert.ok(way < LINE * 1.06, `it is ${way} long at ${i / 120}`);
    assert.ok(a.slack >= 0 && a.slack < 0.2);
    assert.ok(a.hook.y < a.tip.y + 0.12, `the hook flies over the rod at ${i / 120}`);
  }
});

test('at the side it only sits there and fishes: nothing moves, and the line hangs in the latte', () => {
  const a = all(at(0, 0));
  for (let u = 0; u < ROUND; u += 0.1) {
    const b = all(at(u, 0));
    for (const n in a) if (n !== 'gaze') assert.ok(Math.abs(a[n] - b[n]) < 1e-9, `${n} moves`);
  }
  assert.ok(a['hook y'] < RIG.level && a['tip y'] > RIG.rim + 0.3);
});

test('its rings begin where something touches the latte, and are gone before the next round needs them', () => {
  for (const [i, r] of RINGS.entries()) {
    assert.ok(Math.hypot(r.f, r.s) < RIG.pond, `ring ${i} is in the cup`);
    assert.equal(ringAge(i, r.at), 0);
    assert.ok(ringAge(i, r.at + RING / 2) > 0.45 && ringAge(i, r.at + RING / 2) < 0.55);
    assert.equal(ringAge(i, (r.at + RING + 0.1) % ROUND), 1);
  }
});

test('the numbers are the model’s', () => {
  const file = path.resolve(import.meta.dirname, '../public/models/stage/treats.glb.gz');
  const glb = gunzipSync(fs.readFileSync(file));
  const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const of = (n) => nodes.find((x) => x.name === n).extras;
  assert.ok(Math.abs(of('milk').level - RIG.level) < 1e-6 && Math.abs(of('milk').r - RIG.pond) < 1e-6);
  assert.ok(Math.abs(of('mallow_0').tall / 2 - 0.039) < 1e-6, 'half a marshmallow');
  // the ones that only float keep out of its way, and of each other
  const floats = [HOME, ...OTHERS];
  floats.forEach((a, i) => {
    assert.ok(Math.hypot(a.f, a.s) + of(`mallow_${i}`).wide < RIG.pond, `marshmallow ${i} is in the cup`);
    floats.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.f - b.f, a.s - b.s) > 0.12));
  });
});
