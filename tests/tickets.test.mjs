import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CRANK, END, HITS, LINK, OPEN, PRINT, ROD, TICKETS, crank, hits, linkage, printed, taken } from '../src/lib/stage/scenes/guelph.run.ts';
import { COUNT, HANGS, ROWS, TICKET, lay } from '../src/lib/stage/scenes/guelph.strip.ts';

const all = (f, step = 1 / 240) => {
  for (let t = 0; t <= END; t += step) f(t);
};

test('one ring of the bell: as many tickets are printed, taken and stamped', () => {
  assert.equal(printed(0), 0);
  assert.equal(taken(0), 0);
  assert.equal(HITS.length, TICKETS);
  for (const f of [printed, taken, hits]) assert.ok(Math.abs(f(END) - TICKETS) < 1e-9);
});

test('the strip never tears: nothing goes over the desk before it is printed', () => {
  let most = 0;
  all((t) => {
    const hangs = printed(t) - taken(t);
    assert.ok(hangs > -1e-9, `at ${t.toFixed(2)} s the desk is ${(-hangs).toFixed(3)} tickets ahead`);
    most = Math.max(most, hangs);
  });
  assert.ok(most > 3.5 && most < 6, `at its worst ${most.toFixed(2)} tickets hang in the air`);
});

test('nothing jumps, and nothing runs backwards', () => {
  let [p, k, c] = [0, 0, crank(0)];
  all((t) => {
    const [p1, k1, c1] = [printed(t), taken(t), crank(t)];
    assert.ok(p1 >= p - 1e-9 && p1 - p < 0.08, `printed at ${t}`);
    assert.ok(k1 >= k - 1e-9 && k1 - k < 0.12, `taken at ${t}: ${k1 - k}`);
    assert.ok(c1 >= c - 1e-9 && c1 - c < 0.42, `crank at ${t}: ${c1 - c}`);
    [p, k, c] = [p1, k1, c1];
  });
});

test('the stamp comes down on a ticket that lies still, and is out of its way while it moves', () => {
  for (const h of HITS) {
    assert.ok(Math.abs(linkage(crank(h)).arm) < 0.01, 'it is down');
    for (const d of [-0.012, 0.012]) assert.ok(Math.abs(taken(h + d) - taken(h)) < 0.02, `the ticket moves under it at ${h}`);
  }
  all((t) => {
    const moves = Math.abs(taken(t + 0.002) - taken(t - 0.002)) > 0.004;
    if (moves) assert.ok(linkage(crank(t)).arm > 0.2, `it holds on to a moving ticket at ${t.toFixed(3)} s`);
  });
  assert.ok(Math.abs(linkage(crank(OPEN)).arm - LINK.open) < 0.02);
  assert.ok(PRINT.flood[1] < HITS[HITS.length - 1]);
});

test('rod and crank keep their length', () => {
  for (let a = 0; a < 7; a += 0.05) {
    const { pin, end, arm } = linkage(a);
    assert.ok(Math.abs(Math.hypot(pin.x - end.x, pin.y - end.y) - ROD) < 1e-9);
    assert.ok(Math.abs(Math.hypot(pin.x - LINK.wheel.x, pin.y - LINK.wheel.y) - CRANK) < 1e-9);
    assert.ok(arm > -0.01 && arm < LINK.open + 0.12, `the arm is at ${arm}`);
  }
});

const row = (at, i) => ({ x: at[i * 3], y: at[i * 3 + 1], m: at[i * 3 + 2] });

test('the strip is as long as it should be, in one piece, and never upside down', () => {
  const at = new Float32Array(COUNT * 3);
  let floor = 0.143;
  all((t) => {
    const k = taken(t);
    const hangs = HANGS + (printed(t) - k) * TICKET.l;
    lay({ hangs, taken: k, pile: floor + Math.floor(k) * 0.009, wave: 0, phase: 0 }, at);
    let air = 0;
    let far = 0;
    for (let i = 1; i < COUNT; i++) {
      const [a, b] = [row(at, i - 1), row(at, i)];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(Number.isFinite(d) && Number.isFinite(b.m), `row ${i} at ${t}`);
      assert.ok(b.m <= a.m + 1e-4, `the print runs one way (row ${i} at ${t.toFixed(3)} s: ${a.m} to ${b.m})`);
      if (i <= ROWS.air) air += d;
      far = Math.max(far, d);
    }
    assert.ok(Math.abs(air - hangs) < 0.012, `${air} m hang in the air, not ${hangs}`);
    assert.ok(far < 0.09, `a piece of ${far} m at ${t.toFixed(3)} s`);
  }, 1 / 120);
});

test('on the desk lies a whole ticket when the stamp comes down', () => {
  const at = new Float32Array(COUNT * 3);
  for (const h of HITS) {
    lay({ hangs: 1, taken: taken(h), pile: 0.143, wave: 0, phase: 0 }, at);
    const mid = row(at, ROWS.air + ROWS.desk / 2);
    assert.ok(Math.abs((mid.m % 1) - 0.5) < 0.02, `${mid.m} lies in the middle at ${h}`);
  }
});
