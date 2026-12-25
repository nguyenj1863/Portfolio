import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD, QUESTIONS, STRIP, SUBJECTS, tabOf } from '../src/lib/stage/scenes/studypet.page.ts';

test('the pet asks about four subjects, the same number of questions from each', () => {
  assert.deepEqual(SUBJECTS.map((s) => s.name), ['Computer science', 'Programming', 'Statistics', 'Mathematics']);
  for (const i of SUBJECTS.keys()) assert.equal(QUESTIONS.filter((q) => q.subject === i).length, 2, SUBJECTS[i].name);
  // and never two of one subject in a row, also from the last to the first
  QUESTIONS.forEach((q, i) => assert.notEqual(q.subject, QUESTIONS[(i + 1) % QUESTIONS.length].subject, q.ask));
});

test('a question fits its card, and has three different answers', () => {
  for (const q of QUESTIONS) {
    assert.equal(new Set(q.options).size, 3, q.ask);
    assert.ok(q.options[q.right], q.ask);
    assert.ok(q.ask.length <= 38 && q.because.length <= 42, `${q.ask} / ${q.because}`);
    for (const o of q.options) assert.ok(o.length <= 12, o);
    for (const text of [q.ask, q.because, q.title, q.passage, ...q.options]) assert.ok(!/[—–]/.test(text), text);
  }
  // the right one isn't always in the same place
  assert.equal(new Set(QUESTIONS.map((q) => q.right)).size, 3);
});

test('the answers lie on the card, and every tab on its upper edge', () => {
  assert.ok(STRIP.y + 3 * STRIP.h + 2 * STRIP.gap < CARD.h - 14);
  assert.equal(STRIP.x * 2 + STRIP.w, CARD.w);
  for (const i of SUBJECTS.keys()) {
    const t = tabOf(i);
    assert.ok(t.x >= 26 && t.x + t.w + 14 <= CARD.w - 26, SUBJECTS[i].name);
  }
});

test('what the questions say is so', () => {
  const [, , division, , , dice] = QUESTIONS;
  assert.equal(division.options[division.right], String(Math.trunc(7 / 2)));
  let sevens = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b === 7) sevens++;
  assert.equal(dice.options[dice.right], `1 in ${36 / sevens}`);
});
