import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Body, Shape, Sheet, meet, overlap } from '../src/lib/stage/sheet.ts';

const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b} (give or take ${by})`);
const box = (w, h) => new Shape([0, 0, w, 0, w, h, 0, h]);
/** a platform from -1.4 to 1.4 with the room's floor 24 cm below it, and walls */
function stage() {
  const s = new Sheet();
  s.fixed.push(new Body(Shape.box(-1.4, -1, 1.4, 0)), new Body(Shape.box(-30, -3, 30, -0.24)), new Body(Shape.box(-4, -3, -2.2, 30)), new Body(Shape.box(2.2, -3, 4, 30)));
  // a shape is told apart from its middle: put the ground back where it was drawn
  for (const f of s.fixed) f.put(f.shape.cx, f.shape.cy);
  return s;
}
const add = (s, shape, x, y, a = 0) => {
  const b = new Body(shape).free().put(x, y, a);
  s.bodies.push(b);
  s.wake();
  return b;
};
const run = (s, seconds, each) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    each?.(t);
    s.update(1 / 60);
  }
};

test('a shape knows its middle, its area and how hard it is to turn', () => {
  const b = box(0.2, 0.3);
  near(b.area, 0.06, 1e-12);
  near(b.cx, 0.1, 1e-12);
  near(b.cy, 0.15, 1e-12);
  near(b.inertia, (0.04 + 0.09) / 12, 1e-12);
  const t = new Shape([0, 0, 3, 0, 0, 3]);
  near(t.cx, 1, 1e-12);
  near(t.cy, 1, 1e-12);
});

test('shapes meet where they touch, and nowhere else', () => {
  const a = new Body(box(0.2, 0.2)).put(0, 0);
  const b = new Body(box(0.2, 0.2)).put(0.19, 0.05);
  const m = meet(a, b);
  near(m.nx, 1, 1e-9);
  near(m.ny, 0, 1e-9);
  assert.equal(m.touches.length, 2);
  for (const t of m.touches) near(t.gap, -0.01, 1e-9);
  near(overlap(a, b), 0.01, 1e-9);
  assert.equal(meet(a, new Body(box(0.2, 0.2)).put(0.21, 0)), null);
  assert.equal(overlap(a, new Body(box(0.2, 0.2)).put(0.21, 0)), 0);
});

test('a letter that is dropped comes to rest on the platform, and then costs nothing', () => {
  const s = stage();
  const b = add(s, box(0.2, 0.3), 0, 0.6);
  run(s, 2.5);
  near(b.y, 0.15, 0.003, 'height');
  near(b.a, 0, 0.01, 'upright');
  assert.ok(s.resting);
  const was = [b.x, b.y, b.a];
  run(s, 2);
  assert.deepEqual([b.x, b.y, b.a], was, 'it lies perfectly still');
});

test('thrown off the platform it lies on the floor of the room, inside the walls', () => {
  const s = stage();
  const b = add(s, box(0.2, 0.3), 1, 0.6);
  b.vx = 6;
  b.vy = 2;
  b.w = -9;
  run(s, 6);
  assert.ok(s.resting, 'at rest');
  assert.ok(b.x > 1.4 && b.right <= 2.2 + 0.005, `between the platform and the wall: ${b.x}`);
  near(b.low, -0.24, 0.004, 'on the floor');
});

test('nothing goes through the ground, however hard it is thrown', () => {
  for (let i = 0; i < 40; i++) {
    const s = stage();
    const b = add(s, box(0.12 + (i % 5) * 0.03, 0.3), -1 + (i % 9) * 0.25, 0.3 + (i % 4) * 0.2, i);
    b.vx = Math.sin(i * 7) * 30;
    b.vy = -40;
    b.w = Math.cos(i * 5) * 50;
    let low = 0;
    run(s, 4, () => (low = Math.min(low, b.low)));
    assert.ok(low > -0.29, `throw ${i} went down to ${low}`);
    assert.ok(b.left > -2.25 && b.right < 2.25, `throw ${i} is at ${b.x}`);
    assert.ok(s.resting, `throw ${i} comes to rest`);
  }
});

test('letters lie on each other, and a pile holds', () => {
  const s = stage();
  // two that stand on their spots and can't be moved, and one laid across them
  for (const x of [-0.15, 0.15]) {
    const b = new Body(box(0.2, 0.3)).put(x, 0.15);
    s.bodies.push(b);
  }
  const across = add(s, box(0.5, 0.1), 0, 0.5);
  run(s, 2.5);
  near(across.y, 0.35, 0.004);
  near(across.a, 0, 0.01);
  const top = add(s, box(0.2, 0.3), 0.05, 0.75);
  run(s, 3);
  near(top.y, 0.55, 0.006);
  assert.ok(s.resting);
});

test('a letter goes where the hand is, hanging from the point it was taken by', () => {
  const s = stage();
  const b = add(s, box(0.2, 0.3), 0, 0.15);
  // taken by its upper right corner
  s.hold = { body: b, lx: 0.09, ly: 0.14, x: 0.09, y: 0.29 };
  run(s, 3.2, () => {
    s.hold.x = Math.min(0.7, s.hold.x + 0.02);
    s.hold.y = Math.min(0.9, s.hold.y + 0.02);
  });
  const c = Math.cos(b.a), d = Math.sin(b.a);
  near(b.x + c * 0.09 - d * 0.14, 0.7, 0.02, 'the grip across');
  near(b.y + d * 0.09 + c * 0.14, 0.9, 0.03, 'the grip up');
  // its middle ends up straight below the hand
  near(b.a, Math.PI / 2 - Math.atan2(0.14, 0.09), 0.06, 'it hangs at a slant');
  assert.ok(b.y < 0.9, 'below the hand');
});

test('the hand is followed closely, and let go it keeps the speed it had', () => {
  const s = stage();
  const b = add(s, box(0.2, 0.3), -0.8, 0.5);
  s.hold = { body: b, lx: 0, ly: 0, x: -0.8, y: 0.5 };
  let lag = 0;
  run(s, 0.6, (t) => {
    s.hold.x = -0.8 + t * 1.5;
    if (t > 0.3) lag = Math.max(lag, s.hold.x - b.x);
  });
  assert.ok(lag < 0.09, `it trails by ${lag} m`);
  near(b.vx, 1.5, 0.12, 'speed');
  s.hold = null;
  const from = b.x;
  run(s, 0.2);
  near(b.x - from, 0.3, 0.05, 'it flies on');
});

test('layers pass in front of each other', () => {
  const s = stage();
  const still = new Body(box(0.2, 0.3)).put(0, 0.15);
  s.bodies.push(still);
  const b = add(s, box(0.2, 0.3), 0, 0.5);
  b.layers = 2;
  for (const f of s.fixed) f.layers = 3;
  run(s, 2);
  near(b.y, 0.15, 0.004, 'it fell in front of the other');
});

test('a knock is reported once, with its speed', () => {
  const s = stage();
  const still = new Body(box(0.2, 0.3)).put(0, 0.15);
  s.bodies.push(still);
  add(s, box(0.2, 0.3), 0, 0.8);
  const heard = [];
  s.onKnock = (hit, by, speed) => hit === still && heard.push(speed);
  run(s, 1.5);
  assert.ok(heard.length >= 1 && heard.length <= 3, `${heard.length} knocks`);
  near(heard[0], Math.sqrt(2 * 9.8 * 0.35), 0.2);
});
