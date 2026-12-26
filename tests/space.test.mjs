import assert from 'node:assert/strict';
import test from 'node:test';
import { ROOM, round, roundAt, wallAt } from '../src/lib/stage/space.ts';

const EYE = { distance: 5.35, height: 1.04, wide: 0.466, tall: 0.291, x: 0, y: -0.12, ceil: ROOM.ceil };
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);

test('round the axis: from the right to the left, the same in front and behind', () => {
  near(round(1, 0), 0);
  near(round(0, 1), Math.PI / 2);
  near(round(0, -1), Math.PI / 2);
  near(round(-1, 0), Math.PI);
  near(round(1, 1), round(1, -1));
});

test('the wall that far round is on the wall, and that far round', () => {
  for (let a = 0; a <= Math.PI + 1e-9; a += Math.PI / 24) {
    const [x, z] = wallAt(a);
    near(round(x, z), Math.min(a, Math.PI), 1e-5);
    assert.ok(z <= 1e-9, 'behind the plate');
    assert.ok(Math.abs(Math.abs(x) - ROOM.half) < 1e-5 || Math.abs(z - ROOM.back) < 1e-5, `${x}, ${z}`);
    assert.ok(Math.abs(x) <= ROOM.half + 1e-5 && z >= ROOM.back - 1e-5);
  }
});

test('what a point of the window shows runs from the right to the left', () => {
  for (const y of [-0.9, -0.3, 0.2, 0.7, 0.95]) {
    near(roundAt(EYE, 0, y), Math.PI / 2, 0.001);
    let was = -1;
    // (from where the room is level with the axis; further out it is in front of it, and that counts from there again)
    for (let x = 0.8; x >= -0.8; x -= 0.05) {
      const now = roundAt(EYE, x, y);
      if (Math.abs(x) < 0.6) assert.ok(now >= was - 1e-9, `at ${x.toFixed(2)}, ${y}`);
      near(now, Math.PI - roundAt(EYE, -x, y));
      was = now;
    }
  }
});

test('it finds the wall again that is seen there', () => {
  for (const a of [0.7, 1.2, Math.PI / 2, 2, 2.4]) {
    const [x, z] = wallAt(a);
    const far = EYE.distance - z;
    // (level with the eye it is always a wall)
    near(roundAt(EYE, x / far / EYE.wide, EYE.y), a, 1e-5);
  }
});
