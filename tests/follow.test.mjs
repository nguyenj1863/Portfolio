import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Follow, SIDE, LEAN } from '../src/lib/stage/follow.ts';

const DEG = Math.PI / 180;
const run = (f, s, at, { reading = false, held = false, dt = 1 / 60 } = {}) => {
  for (let k = 0; k < s; k += dt) f.update(dt, at, reading, held);
};

test('it turns towards the pointer, a few degrees and no more', () => {
  const f = new Follow();
  run(f, 3, { x: 1, y: 1 });
  assert.ok(Math.abs(f.yaw - SIDE * DEG) < 1e-3, `${f.yaw / DEG}`);
  // up is back, down is forward
  assert.ok(Math.abs(f.pitch + LEAN * DEG) < 1e-3, `${f.pitch / DEG}`);
  run(f, 3, { x: -1, y: -1 });
  assert.ok(Math.abs(f.yaw + SIDE * DEG) < 1e-3);
  assert.ok(Math.abs(f.pitch - LEAN * DEG) < 1e-3);
  assert.ok(SIDE >= 5 && SIDE <= 8 && LEAN >= 2 && LEAN <= 4, 'within what was asked for');
});

test('it follows gently, and goes back when the pointer has left', () => {
  const f = new Follow();
  f.update(1 / 60, { x: 1, y: 0 }, false, false);
  assert.ok(f.yaw / DEG < 0.2, 'no jump in the first frame');
  let most = 0;
  let before = 0;
  for (let i = 0; i < 120; i++) {
    f.update(1 / 60, { x: 1, y: 0 }, false, false);
    most = Math.max(most, (f.yaw - before) * 60);
    before = f.yaw;
  }
  assert.ok(most / DEG < 20, `${most / DEG} degrees a second`);
  run(f, 0.4, null);
  assert.ok(f.yaw / DEG > 2, 'not at once');
  run(f, 3, null);
  assert.ok(Math.abs(f.yaw) < 1e-3 && Math.abs(f.pitch) < 1e-3);
});

test('over words it calms down, and moving about among them changes little', () => {
  const f = new Follow();
  run(f, 3, { x: 0.8, y: 0 });
  const looking = f.yaw;
  run(f, 3, { x: 0.8, y: 0 }, { reading: true });
  assert.ok(f.yaw < looking * 0.45 && f.yaw > looking * 0.3);
  const at = f.yaw;
  run(f, 2, { x: 0.95, y: 0 }, { reading: true });
  assert.ok(Math.abs(f.yaw - at) / DEG < 0.05, 'the whole width of a column makes no difference');
});

test('a hand on something holds it still', () => {
  const f = new Follow();
  run(f, 0.3, { x: 0.5, y: 0.5 });
  const { yaw, pitch } = f;
  run(f, 1, { x: -1, y: -1 }, { held: true });
  assert.equal(f.yaw, yaw);
  assert.equal(f.pitch, pitch);
});

test('what was to be seen when the hand let go is the new middle', () => {
  const f = new Follow();
  run(f, 2, { x: 0.4, y: 0.3 });
  run(f, 0.5, { x: -0.5, y: 0.3 }, { held: true });
  const seen = f.yaw;
  const lean = f.pitch;
  const kept = f.hand({ x: -0.5, y: 0.3 });
  assert.ok(Math.abs(kept - seen) < 1e-12, 'nothing is lost, nothing is added');
  assert.equal(f.yaw, 0);
  assert.ok(Math.abs(f.pitch - lean) < 1e-9);
  // it doesn't drift on while the pointer rests there
  run(f, 3, { x: -0.5, y: 0.3 });
  assert.ok(Math.abs(f.yaw) / DEG < 0.01, `${f.yaw / DEG}`);
  assert.ok(Math.abs(f.pitch - lean) / DEG < 0.05);
  // and goes on from there, never further than usual
  for (let x = -0.5; x <= 1; x += 0.02) f.update(1 / 60, { x, y: 0.3 }, false, false);
  run(f, 2, { x: 1, y: 0.3 });
  assert.ok(f.yaw > 0 && f.yaw / DEG <= SIDE + 1e-6);
  // when the pointer leaves, the angle the hand has chosen is what remains
  run(f, 4, null);
  assert.ok(Math.abs(f.yaw) < 1e-3);
});

test('turning it by hand again and again adds nothing up', () => {
  const f = new Follow();
  let kept = 0;
  let seen = 0;
  for (let i = 0; i < 50; i++) {
    const x = Math.sin(i * 1.7);
    run(f, 0.4, { x, y: 0 });
    const before = kept + f.yaw;
    run(f, 0.1, { x, y: 0 }, { held: true });
    kept += f.hand({ x, y: 0 });
    assert.ok(Math.abs(kept + f.yaw - before) < 1e-9, 'no jump as it lets go');
    seen = Math.max(seen, Math.abs(f.yaw));
  }
  run(f, 5, null);
  assert.ok(Math.abs(f.yaw) < 1e-3);
});

test('the same at 30 and at 144 frames a second', () => {
  const at = (fps) => {
    const f = new Follow();
    run(f, 0.5, { x: 0.6, y: -0.4 }, { dt: 1 / fps });
    return f.yaw / DEG;
  };
  assert.ok(Math.abs(at(30) - at(144)) < 0.25, `${at(30)} ${at(144)}`);
});
