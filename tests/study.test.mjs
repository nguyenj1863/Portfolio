import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRESH, gap, rate } from '../src/lib/study/reviews.ts';
import { find, quoted } from '../src/lib/study/quotes.ts';
import { QUESTIONS, after } from '../src/lib/study/checkin.ts';
import { LASTS, body, judge } from '../src/lib/study/jump.ts';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (dir) =>
  fs
    .readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => [f, fs.readFileSync(path.join(ROOT, dir, f), 'utf8')]);
const PAGES = [...read('src/components/study'), ...read('src/content/studies')];

// a picture that was a link to its own file took the whole window with it: back in the browser started the site over
test('pictures in a case study are only pictures', () => {
  for (const [f, text] of PAGES) {
    assert.ok(!/<a[\s>]/.test(text), `a link in ${f}: the links of a study are at its end (CaseStudy.tsx)`);
    assert.ok(!/<button[^>]*>\s*(\{\/\*[^}]*\*\/\}\s*)?<img/.test(text), `a picture inside a button in ${f}`);
    for (const [img] of text.matchAll(/<img[\s\S]*?\/>/g)) assert.ok(!/onClick|onKey|tabIndex|role=/.test(img), `a picture that does something in ${f}`);
    assert.ok(!/lightbox|fullscreen|enlarge|zoom/i.test(text), `something that enlarges in ${f}`);
  }
  for (const f of ['study.css', 'globals.css']) assert.ok(!/cursor:\s*zoom/.test(fs.readFileSync(path.join(ROOT, 'src/styles', f), 'utf8')), `a zoom cursor in ${f}`);
});

const known = (days, ease) => ({ state: 'known', days, ease });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('a new question returns in ten minutes until it is known, then after a day, or four', () => {
  assert.deepEqual(rate(FRESH, 'again'), { card: { state: 'learning', days: 0, ease: 2.5 }, days: 0 });
  assert.equal(rate(FRESH, 'hard').days, 0);
  assert.equal(rate(FRESH, 'good').days, 1);
  assert.equal(rate(FRESH, 'easy').days, 4);
  assert.equal(rate(rate(FRESH, 'again').card, 'good').days, 1);
});

// the same cases the study pet's own test suite checks its scheduler with
test('gaps grow the way SM-2 says', () => {
  const card = known(10, 2.5);
  assert.equal(rate(card, 'hard').days, 12);
  assert.equal(rate(card, 'good').days, 25);
  assert.equal(rate(card, 'easy').days, 33);
  near(rate(card, 'hard').card.ease, 2.35);
  near(rate(card, 'good').card.ease, 2.5);
  near(rate(card, 'easy').card.ease, 2.65);
  const small = known(1, 1.3);
  assert.ok(rate(small, 'good').days > rate(small, 'hard').days);
  assert.ok(rate(small, 'easy').days > rate(small, 'good').days);
});

test('a miss starts it over and slows it down, within limits', () => {
  const miss = rate(known(30, 2.5), 'again');
  assert.equal(miss.days, 0);
  assert.equal(miss.card.state, 'learning');
  near(miss.card.ease, 2.3);
  assert.equal(rate(miss.card, 'good').days, 1);
  near(rate(known(5, 1.35), 'again').card.ease, 1.3);
  near(rate(known(5, 1.35), 'hard').card.ease, 1.3);
  assert.equal(rate(known(300, 3), 'easy').days, 365);
});

test('gaps in words', () => {
  assert.deepEqual([0, 1, 3, 59, 125, 365].map(gap), ['10 min', '1 day', '3 days', '59 days', '4 months', '1 year']);
});

test('a quote counts when it is in the text, give or take a word', () => {
  const text = 'It takes four conditions at the same time: mutual exclusion, hold and wait, no preemption and circular wait.';
  const at = find('four conditions, at the SAME time', text);
  assert.equal(text.slice(...at), 'four conditions at the same time');
  assert.ok(quoted('It takes four conditions at the same time', text));
  assert.ok(quoted('takes four conditions at the same time: mutual exclusion, hold and wait, no preemption, circular wait', text));
  assert.ok(!quoted('Round robin scheduling prevents deadlocks by giving every thread a turn', text));
  assert.ok(!quoted('at the same', text), 'too short to prove anything');
});

const route = (replies) => {
  const asked = [];
  for (let id = 'feeling'; id; id = after(id, replies)) asked.push(id);
  return asked;
};

test('a check-in is three texts for somebody who feels well, and asks everything if need be', () => {
  assert.deepEqual(route({ feeling: 1, baby: 1 }), ['feeling', 'baby', 'else']);
  assert.deepEqual(route({ feeling: 1, baby: 2 }), ['feeling', 'baby', 'fever', 'bleeding', 'else']);
  assert.deepEqual(route({ feeling: 2, headache: 1, baby: 1 }), ['feeling', 'headache', 'vision', 'swelling', 'pain', 'baby', 'bleeding', 'else']);
  assert.deepEqual(route({ feeling: 3, headache: 3, baby: 3 }), QUESTIONS.map((q) => q.id));
});

test('the last rule sees one jump in a jump and none in anything else; the first one is easily fooled', () => {
  const seen = (move) => {
    const { first, final } = judge(move);
    return [first.length, final.length];
  };
  assert.deepEqual(seen('jump'), [2, 1]);
  assert.deepEqual(seen('squat'), [1, 0]);
  assert.deepEqual(seen('toes'), [0, 0]);
  // and once it has been fooled it goes on for ever
  assert.equal(judge('squat').first[0][1], LASTS);
  // the real jump begins before the feet leave the ground and is over once the player stands
  const [[from, to]] = judge('jump').final;
  assert.ok(from > 0.7 && from < 1.1 && to > 1.5 && to < LASTS, `${from} to ${to}`);
});

test('the drawn player moves without leaps', () => {
  for (const move of ['jump', 'squat', 'toes']) {
    for (let t = 0; t < LASTS; t += 0.004) {
      const [a, b] = [body(move, t), body(move, t + 0.004)];
      assert.ok(Math.abs(a.hips - b.hips) < 0.0125, `${move}: hips at ${t}`);
      assert.ok(Math.abs(a.feet - b.feet) < 0.02, `${move}: feet at ${t}`);
      assert.ok(a.feet >= 0 && a.arms >= -1e-9 && a.arms <= 1);
    }
    assert.ok(Math.abs(body(move, LASTS).hips) < 1e-6 && Math.abs(body(move, LASTS).arms) < 1e-6, `${move} ends standing`);
  }
});
