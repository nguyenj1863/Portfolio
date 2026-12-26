import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Knock, RIGID, SOFT, DONE } from '../src/lib/stage/knock.ts';

const film = (k, s = DONE + 0.05, dt = 1 / 240) => {
  const out = [];
  for (let t = 0; t < s; t += dt) {
    k.update(dt);
    out.push({ t: t + dt, press: k.press, height: k.height, forward: k.forward, aside: k.aside });
  }
  return out;
};
const at = (frames, key, best) => frames.reduce((a, b) => (best(b[key], a[key]) ? b : a));
const more = (a, b) => a > b;

test('down, up, down again and still, in less than half a second', () => {
  const k = new Knock();
  k.hit(0.5, 0.5);
  const f = film(k);
  const pressed = at(f, 'press', more);
  assert.ok(pressed.t >= 0.06 && pressed.t <= 0.08, `pressed after ${pressed.t}`);
  const top = at(f, 'height', more);
  assert.ok(top.t - pressed.t >= 0.1 && top.t - pressed.t <= 0.14, `up within ${top.t - pressed.t}`);
  const lands = f.find((x) => x.t > top.t && x.height === 0);
  assert.ok(lands.t - top.t >= 0.1 && lands.t - top.t <= 0.14, `down within ${lands.t - top.t}`);
  assert.ok(DONE - lands.t >= 0.1 - 0.005 && DONE - lands.t <= 0.15);
  assert.ok(DONE >= 0.35 && DONE <= 0.45);
});

test('it stands exactly as before afterwards', () => {
  const k = new Knock();
  k.hit(-1, 1);
  film(k);
  assert.ok(k.still);
  assert.deepEqual([k.press, k.height, k.forward, k.aside], [0, 0, 0, 0]);
});

test('it goes down on the side it was touched', () => {
  for (const x of [-0.8, 0.8]) {
    const k = new Knock();
    k.hit(x, 0.2);
    k.update(0.07);
    assert.equal(Math.sign(k.aside), Math.sign(x));
  }
});

test('many clicks are never more than one', () => {
  const k = new Knock();
  let press = 0;
  let height = 0;
  let aside = 0;
  let last = null;
  let leap = 0;
  for (let i = 0; i < 1200; i++) {
    // as fast as a hand can go, and a little out of step
    if (i % 23 === 0) k.hit(Math.sin(i), 1);
    k.update(1 / 240);
    press = Math.max(press, k.press);
    height = Math.max(height, k.height);
    aside = Math.max(aside, Math.abs(k.aside));
    if (last !== null) leap = Math.max(leap, Math.abs(k.height - last));
    last = k.height;
  }
  assert.ok(press <= 1.15, `${press}`);
  assert.ok(height <= 1.0001, `${height}`);
  assert.ok(aside <= 1.15, `${aside}`);
  assert.ok(leap < 0.12, `it never jumps (${leap})`);
  film(k);
  assert.ok(k.still && k.height === 0);
});

test('machines keep their shape, soft things give way a little more', () => {
  assert.ok(RIGID.press < 0.01);
  assert.ok(SOFT.press >= 0.02 && SOFT.press <= 0.04);
  assert.ok(RIGID.rock <= 1.5 && SOFT.rock <= 1.5);
});
