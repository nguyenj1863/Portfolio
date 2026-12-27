// npm run test:touch   (needs the site running, and Google Chrome)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, finger, go, launch, open, sleep, spot } from './kit.mjs';

let browser;
before(async () => {
  browser = await launch();
});
after(() => browser.close());

test('a phone that is turned round stays where it was, and goes on', async () => {
  const page = await open(browser, '/kal-polymers');
  for (const [width, height] of [[852, 393], [393, 695], [393, 740]]) {
    await page.setViewportSize({ width, height });
    await sleep(500);
    assert.equal(await at(page), '/kal-polymers');
    const c = await page.evaluate(() => [window.__stage.canvas.getBoundingClientRect().width, window.__stage.canvas.getBoundingClientRect().height]);
    assert.deepEqual(c.map(Math.round), [width, height]);
  }
  await finger(page, await spot(page, 'empty'), [[0, -140]]);
  assert.notEqual(await at(page), '/kal-polymers');
  await page.context().close();
});

test('a case study scrolls under a finger, and the page behind it stays', async () => {
  const page = await open(browser, '/kal-polymers');
  const link = page.locator('.panel a[href*="/case-study"]:visible').first();
  await link.click();
  await sleep(1500);
  const study = await at(page);
  assert.match(study, /case-study/);
  const top = () => page.evaluate(() => Math.max(...[...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 400 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollTop), 0));
  for (let i = 0; i < 3; i++) await finger(page, [180, 480], [[8, -260]], { settle: 500 });
  assert.ok((await top()) > 400);
  assert.equal(await at(page), study);
  await page.goBack();
  await sleep(900);
  assert.equal(await at(page), '/kal-polymers');
  await page.context().close();
});

test('with a mouse nothing has changed: the wheel, a drag, a click', async () => {
  const page = await open(browser, '/karbon-digital', { width: 1440, height: 900, touch: false });
  const empty = await spot(page, 'empty');
  await page.mouse.move(...empty);
  await page.mouse.wheel(0, 120);
  await sleep(1300);
  assert.equal(await at(page), '/kal-polymers', 'a notch is a step');
  for (let i = 0; i < 14; i++) {
    await page.mouse.wheel(0, -14);
    await sleep(14);
  }
  await sleep(1300);
  assert.equal(await at(page), '/karbon-digital', 'so is a swipe on a trackpad');
  const drag = async (what, dx, dy) => {
    const [x, y] = await spot(page, what);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 12 });
    const held = await page.evaluate(() => window.__stage.pointer.holding);
    await page.mouse.up();
    await sleep(500);
    return held;
  };
  assert.equal(await drag('letter', 6, -120), true, 'a letter comes along at once, upward too');
  assert.equal(await drag('technology', 6, -90), true);
  assert.equal(await at(page), '/karbon-digital');
  await go(page, '/off-the-clock');
  const front = () => page.evaluate(() => window.__stage.current.scene.front);
  const first = await front();
  await page.mouse.move(...(await spot(page, 'empty')));
  await page.mouse.down();
  await page.mouse.move(empty[0] - 200, empty[1], { steps: 6 });
  await page.mouse.up();
  await sleep(1200);
  assert.equal(await front(), first, 'a drag turns the one in front, and brings no other');
  await page.context().close();
});
