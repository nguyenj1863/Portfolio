import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ems, setLine, setWords, wrapWords } from '../src/lib/stage/type.ts';

/** a pen whose letters are all half as wide as they are high; it counts the fonts it is asked for */
const pen = () => {
  const fonts = new Set();
  return {
    fonts,
    set font(f) {
      fonts.add(f);
      this.px = Number(f);
    },
    measureText(s) {
      return { width: s.length * this.px * 0.5 };
    },
  };
};

test('widths come from a single size', () => {
  const g = pen();
  const em = ems(g, String);
  assert.equal(em('abcd'), 2);
  setWords('one two three four five six', em, 100, [90, 10], (n) => n <= 2);
  assert.equal(g.fonts.size, 1);
});

test('words wrap at spaces, and a long one stands alone', () => {
  const w = (s) => s.length;
  assert.deepEqual(wrapWords('a quick brown fox', 7, w), ['a quick', 'brown', 'fox']);
  assert.deepEqual(wrapWords('an extraordinarily long word', 8, w), ['an', 'extraordinarily', 'long', 'word']);
  assert.deepEqual(wrapWords('word', 8, w), ['word']);
});

test('other places to break can be allowed', () => {
  assert.deepEqual(wrapWords('Kensington-Chinatown', 12, (s) => s.length, ' /-'), ['Kensington-', 'Chinatown']);
});

test('the largest size that fits, and the smallest when none does', () => {
  const em = ems(pen(), String);
  const { px, lines } = setWords('hello there', em, 100, [60, 10], (n) => n <= 1);
  assert.deepEqual(lines, ['hello there']);
  assert.ok(em('hello there') * px <= 100 && em('hello there') * (px + 2) > 100);
  assert.deepEqual(setWords('incomprehensibilities', em, 20, [60, 11], () => true).px, 11);
});

test('one line', () => {
  const em = ems(pen(), String);
  assert.equal(setLine('abcd', em, 100, 80, 10), 50);
  assert.equal(setLine('abcd', em, 1000, 80, 10), 80);
  assert.equal(setLine('abcdefghijkl', em, 6, 80, 10), 10);
});
