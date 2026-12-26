import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REST, STILL, T, along, answer, back, ease, front, glow, light, measure, message, reply } from '../src/lib/stage/scenes/aasha.message.ts';

const FRAME = 1 / 60;
const over = (f) => {
  for (let t = 0; t <= T.quiet + REST; t += FRAME) f(t);
};

test('a message, a light, an answer: one after the other', () => {
  const order = [T.written, T.sent, T.there, T.lit, T.answered, T.home, T.read, T.over, T.quiet];
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(T.home < 8, 'and within a few seconds');
  // the light only goes on when the message is there, and the answer only leaves when it is on
  over((t) => {
    if (light(t) > 0.01) assert.equal(front(t), 1, `lit at ${t.toFixed(2)} s`);
    if (reply(t) !== null) assert.ok(light(t) > 0.99, `an answer from the dark at ${t.toFixed(2)} s`);
    if (answer(t) > 0.01) assert.ok(message(t) < 0.35, `two bubbles over one house at ${t.toFixed(2)} s`);
  });
});

test('the thread goes over the land without a jump and is drawn in again', () => {
  let [f, b] = [0, 0];
  over((t) => {
    assert.ok(front(t) >= f && front(t) - f < 0.02);
    assert.ok(back(t) >= b && back(t) - b < 0.05);
    assert.ok(back(t) <= front(t));
    [f, b] = [front(t), back(t)];
  });
  assert.equal(f, 1);
  assert.equal(b, 1);
});

test('the answer runs all the way home', () => {
  let last = 1;
  over((t) => {
    const r = reply(t);
    if (r === null) return;
    assert.ok(r <= last && last - r < 0.02);
    last = r;
  });
  assert.ok(last < 0.03);
});

test('the woman who wrote lets go once the answer is there, slowly, and bends over her phone again for the next round', () => {
  let [last, most] = [0, 0];
  over((t) => {
    const e = ease(t);
    if (e > 0) assert.ok(t > T.home && answer(t) + light(t) > 0, `she relaxes at ${t.toFixed(2)} s, before anybody has answered`);
    assert.ok(Math.abs(e - last) < 0.03, 'never with a jerk');
    last = e;
    most = Math.max(most, e);
    // her phone is never dark, and bright while she writes
    assert.ok(glow(t) >= 0.35 && glow(t) <= 1);
  });
  assert.equal(most, 1);
  assert.ok(glow((T.written + T.sent) / 2) > 0.99 && glow(T.home + 0.5) > 0.99);
  assert.ok(glow((T.sent + T.home) / 2) < 0.4, 'and dimmed while she waits');
});

test('a round ends as the next one begins', () => {
  const end = T.quiet + REST;
  for (const f of [message, answer, light, ease]) assert.ok(Math.abs(f(end) - f(0)) < 0.002);
  assert.equal(reply(end), null);
  // nothing of the thread is left, and none has begun
  assert.equal(front(end) - back(end), front(0) - back(0));
});

test('whoever wants no movement sees all of it at once', () => {
  assert.ok(message(STILL) === 1 && front(STILL) === 1 && back(STILL) === 0 && light(STILL) > 0.99);
});

test('places on a line', () => {
  const way = [0, 0, 0, 1, 0, 0, 1, 2, 0];
  const lengths = measure(way);
  assert.deepEqual(lengths, [0, 1, 3]);
  assert.deepEqual(along(way, lengths, 0, {}), { x: 0, y: 0, z: 0 });
  assert.deepEqual(along(way, lengths, 1, {}), { x: 1, y: 2, z: 0 });
  assert.deepEqual(along(way, lengths, 0.5, {}), { x: 1, y: 0.5, z: 0 });
});
