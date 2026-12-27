// npm run test:touch   (needs the site running, and Google Chrome)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, finger, go, launch, open, sleep, spot } from './kit.mjs';

let browser;
let page;
before(async () => {
  browser = await launch();
  page = await open(browser, '/karbon-digital');
});
after(async () => {
  assert.deepEqual(page.errors, []);
  await browser.close();
});

const UP = [[0, -150]];
/** ask the stage what it has in its hand */
const holding = () => page.evaluate(() => window.__stage.pointer.holding);

for (const what of ['empty', 'sculpture', 'letter', 'technology'])
  test(`a swipe that begins on ${what} turns one page, and after a moment too where there is nothing to pick up`, async () => {
    for (const hold of /letter|technology/.test(what) ? [0] : [0, 170]) {
      // (a technology may float in under the finger before it lands: then this wasn't the thing that was meant)
      for (let tries = 0, other = true; other; tries++) {
        assert.ok(tries < 6, `the finger lands on ${what}`);
        await go(page, '/karbon-digital');
        const from = await spot(page, what);
        assert.ok(from, `there is ${what}`);
        let lifts = false;
        await finger(page, from, UP, { hold, ms: 30, before: async () => (lifts = await page.evaluate(() => !!window.__stage.pointer.press?.target?.liftable)) });
        other = hold > 0 && lifts;
        if (!other) assert.equal(await at(page), '/kal-polymers', `after ${hold} ms`);
      }
    }
  });

test('short and slow, or quick and very short, is enough; a small movement is not', async () => {
  await go(page, '/karbon-digital');
  const from = await spot(page, 'empty');
  await finger(page, from, [[2, -30]], { ms: 400, rest: 120 });
  assert.equal(await at(page), '/karbon-digital', 'a small movement springs back');
  assert.equal(await page.evaluate(() => Number.isInteger(+window.__stage.drive.row.x.toFixed(3))), true, 'all the way');
  await finger(page, from, [[2, -62]], { ms: 400, rest: 120 });
  assert.equal(await at(page), '/kal-polymers');
  await finger(page, from, [[0, 38]], { ms: 30 });
  assert.equal(await at(page), '/karbon-digital', 'a flick back');
});

test("a thumb's arc, and a slanted swipe, turn the page", async () => {
  await go(page, '/karbon-digital');
  const from = await spot(page, 'empty');
  await finger(page, from, [[-11, -3], [-18, -16], [-34, -150]], { ms: 180 });
  assert.equal(await at(page), '/kal-polymers');
  await finger(page, from, [[60, 110]], { ms: 64 });
  assert.equal(await at(page), '/karbon-digital');
});

test('a finger that comes back, or is taken away, turns nothing', async () => {
  await go(page, '/karbon-digital');
  const from = await spot(page, 'empty');
  await finger(page, from, [[0, -110], [0, -20]], { ms: 400 });
  assert.equal(await at(page), '/karbon-digital');
  await finger(page, from, UP, { end: 'touchCancel' });
  assert.equal(await at(page), '/karbon-digital');
  await finger(page, from, UP);
  assert.equal(await at(page), '/kal-polymers', 'and the next one works');
});

test('swipes in quick succession turn a page each', async () => {
  await go(page, '/karbon-digital');
  const from = await spot(page, 'empty');
  for (let i = 0; i < 3; i++) await finger(page, from, UP, { ms: 110, settle: 160 });
  await sleep(1200);
  assert.equal(await at(page), '/code-ninjas');
});

test('what can be picked up comes along sideways, or after a long press, and the page stays', async () => {
  for (const what of ['letter', 'technology']) {
    await go(page, '/karbon-digital');
    const from = await spot(page, what);
    assert.equal(await finger(page, from, [[70, -6]], { before: holding, settle: 700 }), true, `${what} sideways`);
    await go(page, '/karbon-digital');
    assert.equal(await finger(page, from, [[4, -90]], { hold: 330, before: holding }), true, `${what} after resting on it`);
    assert.equal(await at(page), '/karbon-digital');
    assert.equal(await holding(), false);
  }
});

test('a calm finger takes a letter or a technology along at once, up and down too, and the page keeps still', async () => {
  for (const what of ['letter', 'technology'])
    for (const dy of [-70, 90]) {
      await go(page, '/karbon-digital');
      await page.evaluate(() => {
        const { row } = window.__stage.drive;
        const { drag } = row;
        window.pulls = 0;
        row.drag = (d) => (d && window.pulls++, drag.call(row, d));
      });
      assert.equal(await finger(page, await spot(page, what), [[8, dy]], { ms: 600, before: holding, settle: 500 }), true, `${what} ${dy}`);
      assert.equal(await at(page), '/karbon-digital');
      assert.equal(await page.evaluate(() => window.pulls), 0);
    }
});

test('one that sets off quickly but then stays takes it along too', async () => {
  for (const [path, rest] of [[[[0, -60], [-30, -40]], 60], [[[4, -66]], 260], [[[20, -140]], 90]]) {
    await go(page, '/karbon-digital');
    await page.evaluate(() => {
      const { row } = window.__stage.drive;
      const { drag } = row;
      window.pulls = 0;
      row.drag = (d) => (d && window.pulls++, drag.call(row, d));
    });
    assert.equal(await finger(page, await spot(page, 'letter'), path, { ms: path.length > 1 ? 160 : 64, rest, before: holding }), true);
    assert.equal(await at(page), '/karbon-digital');
    assert.equal(await page.evaluate(() => window.pulls), 0, 'the page never moved');
  }
});

test('a tap plays with a technology, also a slow one; a swipe over it does not', async () => {
  await go(page, '/karbon-digital');
  await page.evaluate(() => {
    const { labels } = window.__stage.current;
    const { flip } = labels;
    window.flips = 0;
    labels.flip = (...a) => (window.flips++, flip.apply(labels, a));
  });
  const from = await spot(page, 'technology');
  const flips = () => page.evaluate(() => window.flips);
  await finger(page, from, [[1, 1]], { ms: 60 });
  assert.equal(await flips(), 1);
  await sleep(1500);
  await finger(page, await spot(page, 'technology'), [[1, 1]], { hold: 520, ms: 40 });
  assert.equal(await flips(), 2);
  await finger(page, from, UP, { ms: 30 });
  assert.equal(await flips(), 2);
});

test('a second finger is for the browser: the page does not turn', async () => {
  await go(page, '/karbon-digital');
  const touch = (type, ...p) => page.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [180, 250]);
  await touch('touchStart', [180, 250], [220, 300]);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', [180 - i * 5, 250 - i * 9], [220 + i * 5, 300 + i * 9]);
    await sleep(16);
  }
  await touch('touchEnd');
  await sleep(900);
  assert.equal(await at(page), '/karbon-digital');
  assert.ok((await page.evaluate(() => visualViewport.scale)) > 1.2, 'it has zoomed in');
  assert.equal(await page.evaluate(() => 'zoomed' in document.documentElement.dataset), true);
  await finger(page, [200, 300], UP);
  assert.equal(await at(page), '/karbon-digital', 'zoomed in, a finger moves the view');
  assert.ok((await page.evaluate(() => visualViewport.offsetTop)) > 0);
});
