import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMES, GOES, KINDS, STANDS, TURN, Turns } from '../src/lib/stage/scenes/shelf.turns.ts';

const look = (d) => KINDS.map((k) => ({ shown: d.shown(k), turned: d.turned(k) }));

test('one of the three has the plate to itself, and faces whoever looks', () => {
  for (const front of KINDS) {
    const d = new Turns(front);
    assert.ok(d.still);
    for (const k of KINDS) assert.equal(d.shown(k), k === front ? 1 : 0, k);
    assert.equal(Math.abs(d.turned(front)), 0);
    assert.ok(STANDS[front].size > 0.5);
  }
});

test('the one that was there is as good as gone before the next one is there', () => {
  for (const from of KINDS)
    for (const to of KINDS) {
      if (from === to) continue;
      const d = new Turns(from);
      d.show(to);
      let t = 0;
      for (; !d.still && t < 3; t += 1 / 120) {
        d.step(1 / 120);
        const [a, b, rest] = [from, to, KINDS.find((k) => k !== from && k !== to)].map((k) => d.shown(k));
        assert.equal(rest, 0);
        assert.ok(a + b < 1.001 && Math.min(a, b) < 0.25, `${from} and ${to} compete: ${a}, ${b}`);
      }
      assert.ok(t < GOES + COMES, `it takes ${t}`);
      assert.deepEqual(KINDS.map((k) => d.shown(k)), KINDS.map((k) => (k === to ? 1 : 0)));
    }
});

test('nothing jumps, whatever is asked for and whenever, and the last wish counts', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const d = new Turns();
  let last = look(d);
  let wish = d.front;
  for (let i = 0; i < 20000; i++) {
    if (rnd() < 0.03) d.show((wish = KINDS[Math.floor(rnd() * 3)]));
    d.step(1 / 60);
    const now = look(d);
    now.forEach((s, j) => {
      assert.ok(Math.abs(s.shown - last[j].shown) < 0.09, `${KINDS[j]} jumps`);
      // (which way it is turned can only change while it can't be seen)
      if (s.shown > 0.01 && last[j].shown > 0.01) assert.ok(Math.abs(s.turned - last[j].turned) < 0.08, `${KINDS[j]} turns at once`);
      assert.ok(Math.abs(s.turned) <= TURN + 1e-9);
    });
    last = now;
    if (i % 400 === 399) {
      for (let j = 0; j < 90; j++) d.step(1 / 60);
      assert.ok(d.still, 'it comes to rest');
      assert.equal(d.front, wish);
      assert.equal(d.shown(wish), 1);
      last = look(d);
    }
  }
});

test('without motion it is there at once', () => {
  const d = new Turns();
  d.show('food');
  d.step(0.1);
  d.set('making');
  assert.ok(d.still);
  assert.equal(d.front, 'making');
  assert.deepEqual(look(d).map((s) => s.shown), [0, 0, 1]);
});
