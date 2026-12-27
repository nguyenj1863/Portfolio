// npm run test:touch   (needs the site running, and Google Chrome)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, finger, go, launch, open, spot, words } from './kit.mjs';

let browser;
let page;
before(async () => {
  browser = await launch();
  page = await open(browser, '/karbon-digital', { width: 375, height: 600 });
});
after(async () => {
  assert.deepEqual(page.errors, []);
  await browser.close();
});

const UP = [[0, -150]];

test('words scroll wherever they are touched, then the page turns, and they begin at their top again', async () => {
  const w = await words(page);
  assert.ok(w.left > 40, 'they do not fit in this window');
  let n = 0;
  while ((await at(page)) === '/karbon-digital' && n++ < 8) await finger(page, w.on, [[4, -190]], { settle: 900 });
  assert.equal(await at(page), '/kal-polymers');
  assert.ok(n > 1, 'they scrolled first');
  await finger(page, await spot(page, 'empty'), [[0, 150]]);
  assert.equal(await at(page), '/karbon-digital');
  assert.equal((await words(page)).top, 0);
});

test('words that have only just become too long for their box scroll at once', async () => {
  await go(page, '/off-the-clock');
  const box = () => page.evaluate(() => {
    const b = document.querySelector('.panel[data-current] > .scroll');
    return { top: b.scrollTop, left: b.scrollHeight - b.clientHeight, action: getComputedStyle(b).touchAction, flow: getComputedStyle(b).overflowY };
  });
  const choose = (name) => page.locator('.panel[data-current] .choices button', { hasText: name }).click();
  await choose('Baking');
  assert.deepEqual([(await box()).action, (await box()).flow], ['pan-y pinch-zoom', 'auto'], 'also while they fit');
  await choose('Games');
  const { left } = await box();
  assert.ok(left > 20);
  const [x, y] = (await words(page)).on;
  await finger(page, [x, y], [[4, -150]]);
  assert.ok((await box()).top > 20);
  assert.equal(await at(page), '/off-the-clock');
});

test('where the browser leaves the words alone, the finger still moves them', async () => {
  await go(page, '/karbon-digital');
  await page.addStyleTag({ content: '.panel > .scroll { touch-action: none !important }' });
  const { on } = await words(page);
  await finger(page, on, [[2, -120]], { ms: 300 });
  assert.ok((await words(page)).top > 40);
  assert.equal(await at(page), '/karbon-digital');
});

test('on a phone no box that is not there forbids the words to scroll', async () => {
  // (Chrome ignores it, Safari on an iPhone does not)
  const forbids = await page.evaluate(() =>
    [...document.querySelectorAll('.panel .scroll[data-overflows] *')].filter((el) => {
      const s = getComputedStyle(el);
      return s.touchAction !== 'auto' && !s.touchAction.includes('pan-y') && el.getClientRects().length === 0 && s.display === 'contents';
    }).map((el) => `${el.className}: ${getComputedStyle(el).touchAction}`),
  );
  assert.deepEqual(forbids, []);
});

test('Off the Clock: across is another display, along is another page', async () => {
  await go(page, '/off-the-clock');
  const front = () => page.evaluate(() => window.__stage.current.scene.front);
  const from = (await spot(page, 'sculpture')) ?? (await spot(page, 'empty'));
  const first = await front();
  await finger(page, from, [[-110, 14]], { ms: 130, settle: 1500 });
  const second = await front();
  assert.notEqual(second, first);
  await finger(page, await spot(page, 'empty'), [[110, -14]], { ms: 130, settle: 1500 });
  assert.equal(await front(), first, 'and back');
  assert.equal(await at(page), '/off-the-clock');
  await finger(page, from, [[-50, 120]], { ms: 180 });
  assert.notEqual(await at(page), '/off-the-clock', 'a slanted swipe down goes back a page');
});

test('pulled beyond the first or the last page, the model stays where it is', async () => {
  for (const [path, dy] of [['/', 90], ['/contact', -90]]) {
    await go(page, path);
    const seen = await finger(page, await spot(page, 'empty'), [[0, dy]], {
      ms: 500,
      rest: 200,
      before: () => page.evaluate(() => [Math.abs(window.__stage.drive.row.x - window.__stage.drive.row.at) > 0.005, window.__stage.current.table.visible]),
    });
    assert.deepEqual(seen, [true, true], path);
    assert.equal(await at(page), path);
  }
});

test('the first and the last page have nothing beyond them', async () => {
  await go(page, '/');
  await finger(page, await spot(page, 'empty'), [[0, 150]]);
  assert.equal(await at(page), '/');
  await go(page, '/contact');
  await finger(page, await spot(page, 'empty'), UP);
  assert.equal(await at(page), '/contact');
  assert.equal(await page.evaluate(() => +window.__stage.drive.row.x.toFixed(3) === Math.round(window.__stage.drive.row.x)), true, 'it springs back');
  await finger(page, await spot(page, 'empty'), [[0, 150]]);
  assert.notEqual(await at(page), '/contact');
});
