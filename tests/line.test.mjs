import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARM, CAM, END, HX, KINDS, Line, ORDER, USUAL, verdict } from '../src/lib/stage/scenes/kal.line.ts';

/** a row of numbers that is the same each time */
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function follow(line, sec, random, each) {
  for (let t = 0; t < sec; ) {
    const dt = 0.004 + random() * 0.03;
    line.step(dt);
    t += dt;
    each(dt, t);
  }
}

test('camera, display, arm and count are always about the same piece', () => {
  for (const seed of [3, 71, 405]) {
    const random = dice(seed);
    const log = [];
    const line = new Line({ known: (p) => log.push(['known', p.n]), counted: (p) => log.push(['counted', p.n]) }, random);
    let before = line.now;
    follow(line, 90, random, () => {
      const { now, next, arm } = line;
      assert.ok(now);
      // the camera looks at one that lies still under it
      if (now.stage === 'scan') {
        assert.ok(Math.abs(now.piece.x - CAM) < 0.002, `scanned at ${now.piece.x}`);
        assert.equal(now.piece.seen, false);
      } else assert.equal(now.piece.seen, true);
      // nothing else is near the camera while it is looking
      if (now.stage === 'scan') for (const p of line.pieces) if (p !== now.piece && p.mode === 'ride') assert.ok(Math.abs(p.x - CAM) > 0.15);
      // the arm only ever goes for what isn't plastic, and for the one that is spoken of
      if (arm && arm.t < ARM.landed) {
        assert.equal(arm.piece, now.piece);
        assert.equal(arm.piece.kind.plastic, false);
      }
      // the one before is done with when the next is looked at
      if (now !== before) {
        assert.equal(before.stage, 'sorted', 'the camera went on too early');
        assert.equal(now.piece.n, before.piece.n + 1);
        before = now;
      }
      assert.ok(next.n === now.piece.n + 1);
    });
    // known, counted, known, counted, one after the other
    assert.deepEqual(log.slice(0, 2), [['counted', 0], ['known', 1]]);
    for (let i = 1; i < log.length; i++) {
      assert.notEqual(log[i][0], log[i - 1][0]);
      assert.equal(log[i][1], log[i][0] === 'known' ? log[i - 1][1] + 1 : log[i - 1][1]);
    }
    assert.ok(log.length > 36, `${log.length / 2} pieces in 90 s`);
  }
});

test('plastic goes over the end, the rest is taken off before it', () => {
  const random = dice(9);
  const line = new Line({}, random);
  const seen = new Set();
  follow(line, 60, random, () => {
    for (const p of line.pieces) {
      if (p.mode === 'ride') assert.ok(p.x <= END && p.x >= HX);
      if (p.mode === 'arm') assert.equal(p.kind.plastic, false);
      if (p.mode === 'fly' && p.kind.plastic) assert.ok(p.x > END);
      if (p.mode === 'fly' && !p.kind.plastic) assert.ok(p.x < 0.2, `the arm took it at ${p.x}`);
      if (p.mode === 'rest') seen.add(p.kind.id);
    }
  });
  assert.equal(ORDER.length, new Set(ORDER).size);
  assert.deepEqual([...ORDER].sort(), Object.keys(KINDS).sort());
  assert.equal(verdict(KINDS.duck), 'Plastic');
});

test('whatever a visitor does, each piece is counted once and nothing is confused', () => {
  for (const seed of [5, 88, 1234, 90210]) {
    const random = dice(seed);
    const counted = new Map();
    const line = new Line({ counted: (p) => counted.set(p.n, (counted.get(p.n) ?? 0) + 1), full: () => line.shift() }, random);
    let stuck = 0;
    let last = 0;
    follow(line, 240, random, (dt) => {
      const r = random();
      if (r < 0.004) line.show(line.now.piece);
      else if (r < 0.008) line.show(line.next);
      else if (r < 0.012) line.back();
      else if (r < 0.014) line.hurry = true;
      else if (r < 0.017) line.level = random();
      else if (r < 0.018) line.line = Math.floor(random() * 9);
      if (line.level < 0.3) line.level = USUAL;
      assert.ok(line.pieces.includes(line.next));
      if (line.shown) {
        assert.equal(line.now.piece, line.shown, 'what is held up is what is spoken of');
        assert.equal(line.now.stage, 'known');
      }
      // (the arm may still be putting away the one before, when somebody picks up the next)
      if (line.arm && line.arm.t < ARM.shut) assert.equal(line.arm.piece, line.now.piece);
      for (const p of line.pieces) if (p.mode === 'fly' && p.x >= END) assert.ok(p.kind.plastic, `${p.kind.name} went over the end`);
      stuck = line.now.piece.n === last && !line.shown ? stuck + dt : 0;
      last = line.now.piece.n;
      assert.ok(stuck < 12, `stuck on ${line.now.piece.kind.name}, ${line.now.stage}, ${line.now.piece.mode} at ${line.now.piece.x}`);
    });
    assert.ok(counted.size > 25);
    for (const [n, k] of counted) assert.equal(k, 1, `piece ${n} was counted ${k} times`);
    assert.ok(line.pieces.length <= 4);
  }
});

test('without motion every press shows the next one, already known', () => {
  const line = new Line({}, dice(2));
  for (let i = 1; i < 30; i++) {
    line.skip();
    assert.equal(line.now.piece.n, i);
    assert.equal(line.now.stage, 'known');
    assert.equal(line.now.piece.x, CAM);
    assert.equal(line.pieces.length, 2);
  }
});
