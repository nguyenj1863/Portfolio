// npm run test:touch   (needs the site running, and Google Chrome)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, finger, launch, open, spot, words } from './kit.mjs';

let browser;
before(async () => {
  browser = await launch();
});
after(() => browser.close());

const SIZES = { phones: [[320, 568], [375, 667], [375, 812], [390, 844], [393, 852], [430, 932]], 'phones on their side': [[568, 320], [667, 375], [852, 393]], tablets: [[768, 1024], [1024, 768]] };

for (const [what, sizes] of Object.entries(SIZES))
  test(`${what}: a swipe turns the page from the sculpture, and from the words when they are read`, async () => {
    for (const [width, height] of sizes) {
      const name = `${width} x ${height}`;
      const page = await open(browser, '/kal-polymers', { width, height });
      const reach = Math.min(150, height * 0.4);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, `${name}: nothing sticks out`);
      await finger(page, (await spot(page, 'empty')) ?? (await spot(page, 'sculpture')), [[6, -reach]]);
      assert.equal(await at(page), '/guelph', name);
      const w = await words(page);
      assert.ok(w, `${name}: there are words`);
      let n = 0;
      while ((await at(page)) === '/guelph' && n++ < 8) await finger(page, w.on, [[6, -reach]], { settle: 900 });
      assert.notEqual(await at(page), '/guelph', `${name}: from the words`);
      assert.deepEqual(page.errors, [], name);
      await page.context().close();
    }
  });
