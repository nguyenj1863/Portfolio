import test from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL } from '../src/content/mail.ts';
import { BARS, LINES, MARGIN, RECEIPT, RULES, SPOTS, openAt, printed } from '../src/content/receipt.ts';
import { SOCIALS } from '../src/content/site.ts';

/** Code 128: the widths of the bars and gaps of every symbol, by its value */
const SYMBOLS =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(
    ' ',
  );
const STOP = '2331112';

test('the barcode is a real one', () => {
  const w = BARS.widths;
  assert.ok(w.endsWith(STOP));
  const body = w.slice(0, -STOP.length);
  assert.equal(body.length % 6, 0);
  const values = body.match(/.{6}/g).map((s) => SYMBOLS.indexOf(s));
  assert.ok(values.every((v) => v >= 0));
  const check = values.pop();
  assert.equal(values[0], 104, 'starts in set B');
  assert.equal(
    values.reduce((sum, v, i) => sum + v * Math.max(1, i), 0) % 103,
    check,
  );
  assert.equal(String.fromCharCode(...values.slice(1).map((v) => v + 32)), BARS.says);
});

test('the links on the paper are the links of the site', () => {
  for (const id of ['email', 'github', 'linkedin']) assert.equal(SPOTS.find((s) => s.id === id).href, SOCIALS.find((s) => s.key === id).href);
  assert.equal(`mailto:${EMAIL}`, SOCIALS.find((s) => s.key === 'email').href);
});

test('everything is on the paper, and nothing runs into something else', () => {
  // JetBrains Mono: every letter is 0.6 em wide
  const room = RECEIPT.w - 2 * MARGIN;
  for (const l of LINES) assert.ok([...l.text].length * l.px * 0.6 <= room, l.text);
  const rows = Map.groupBy(LINES, (l) => l.y);
  for (const [, row] of rows) assert.ok(row.reduce((sum, l) => sum + [...l.text].length * l.px * 0.6, 0) < room, row.map((l) => l.text).join(' '));
  for (const { box, id } of SPOTS) {
    assert.ok(box[0] >= 0 && box[1] >= 0 && box[0] + box[2] <= RECEIPT.w && box[1] + box[3] <= RECEIPT.h, id);
    assert.ok(box[3] >= 28, `${id} can be hit with a finger`);
    assert.ok(RULES.every((y) => y <= box[1] || y >= box[1] + box[3]), `${id} keeps to its own part`);
  }
  for (const [i, a] of SPOTS.entries())
    for (const b of SPOTS.slice(i + 1)) assert.ok(a.box[1] + a.box[3] <= b.box[1] || b.box[1] + b.box[3] <= a.box[1], `${a.id} and ${b.id}`);
});

test('the sum is right', () => {
  const cents = (t) => Math.round(Number(t.replace('$', '')) * 100);
  const sums = LINES.filter((l) => l.at === 'right' && l.text.includes('$'));
  assert.deepEqual(sums.map((l) => l.text), ['$8.50', '-$8.50', '$0.00']);
  const all = sums.map((l) => cents(l.text));
  assert.equal(all.slice(0, -1).reduce((a, b) => a + b, 0), all.at(-1));
  const words = LINES.filter((l) => !l.at && sums.some((s) => s.y === l.y)).map((l) => l.text);
  assert.deepEqual(words, ['Crème brûlée × 1', 'Seal of approval', 'TOTAL']);
});

test('the open receipt fits every window, or can be scrolled in it', () => {
  for (const [w, h] of [[1920, 1080], [1536, 864], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [430, 932], [390, 844], [375, 812], [320, 568], [1024, 420]]) {
    const o = openAt(w, h);
    assert.ok(o.left >= 16 - 1 && o.left + o.w <= w - 15, `${w}x${h} across`);
    // the close button is in the upper right corner: 110 px wide and 60 high at most
    assert.ok(o.top >= 16 && (o.top >= 60 || o.left + o.w <= w - 110), `${w}x${h} top`);
    assert.ok(o.full >= o.top + o.h + 16 && o.full >= h, `${w}x${h} down`);
    if (h >= 720) assert.equal(o.full, h, `${w}x${h} needs no scrolling`);
    assert.ok(o.w >= 288, `${w}x${h} readable`);
  }
});

test('the date is printed like on a till', () => {
  assert.deepEqual(printed(new Date(2026, 0, 5, 9, 7)), { day: '05 JAN 2026', time: '09:07' });
});
