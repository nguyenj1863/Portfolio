import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GUIDE, holds, ringAt } from '../src/lib/stage/guide.times.ts';

const at = (t) => ringAt(t, {});
const SITE = new URL('../src/components/site/', import.meta.url);

test('one thing after another, and no longer than somebody would watch it', () => {
  const times = [GUIDE.leaves, GUIDE.there, GUIDE.takes, GUIDE.up, GUIDE.lowers, GUIDE.leavesIt, GUIDE.open, GUIDE.fades, GUIDE.over];
  for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], `${i}`);
  assert.ok(GUIDE.over < 3.6);
});

test('the ring never jumps, is not there before or after, and closes to press', () => {
  let was = at(0);
  for (let t = 0; t <= GUIDE.over + 0.1; t += 1 / 60) {
    const r = at(t);
    // (heights of a letter in one frame)
    assert.ok(Math.hypot(r.x - was.x, r.y - was.y) < 0.06, `moves at ${t.toFixed(2)}`);
    assert.ok(Math.abs(r.shut - was.shut) < 0.2 && Math.abs(r.seen - was.seen) < 0.12, `changes at ${t.toFixed(2)}`);
    // it has the letter only while it is closed and can be seen
    if (holds(t)) assert.ok(r.shut > 0.99 && r.seen === 1, `holds at ${t.toFixed(2)}`);
    was = { ...r };
  }
  assert.equal(at(0).seen, 0);
  assert.equal(at(GUIDE.over).seen, 0);
  assert.equal(at(GUIDE.over).shut, 0);
});

test('it lifts the letter well clear of the others, not far to the side, and lets go of it near its place', () => {
  const held = [];
  for (let t = GUIDE.takes; t < GUIDE.leavesIt; t += 1 / 60) held.push({ ...at(t) });
  assert.ok(Math.max(...held.map((r) => r.y)) > 0.7 && Math.max(...held.map((r) => r.y)) < 1);
  assert.ok(Math.max(...held.map((r) => Math.abs(r.x))) < 0.3);
  const end = held.at(-1);
  assert.ok(Math.hypot(end.x, end.y) < 0.25);
});

test('nothing on the page tells a visitor what to do with their hands', () => {
  // (what is written in it, without the comments)
  const page = readdirSync(SITE).filter((f) => f.endsWith('.tsx')).map((f) => readFileSync(new URL(f, SITE), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')).join('\n');
  assert.doesNotMatch(page, /drag to|try dragging|drag the|click and drag|drag my/i);
  assert.match(page, /Scroll down/);
});
