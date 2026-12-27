// npm run test:touch   (needs the site running, and Google Chrome)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST } from '../../src/lib/analytics/rules.ts';
import { BASE, finger, launch, sleep, spot } from './kit.mjs';

/**
 * The site believes it is the real one: its address is answered from BASE, and
 * Clarity is a few lines of our own that write down what they are told. Nothing
 * that happens here reaches the real one.
 */
let browser;
before(async () => {
  browser = await launch();
});
after(() => browser.close());

const LIVE = `https://${HOST}`;

async function visit(path, { touch = false, blocked = false, host = LIVE, robot = false, context, width = touch ? 393 : 1440, height = touch ? 695 : 900 } = {}) {
  const c = context ?? (await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, permissions: ['clipboard-write'] }));
  if (!context) {
    if (!robot) await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    await c.route(`${LIVE}/**`, async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace(LIVE, BASE) }) }));
    // (whatever leads off the site stays unanswered)
    await c.route((u) => u.origin !== LIVE && u.origin !== new URL(BASE).origin, (r) => r.abort());
    c.asked = 0;
    await c.route('https://www.clarity.ms/**', (r) => {
      c.asked++;
      return blocked ? r.abort('blockedbyclient') : r.fulfill({ contentType: 'text/javascript', body: 'window.told = [...(window.clarity.q ?? [])].map((a) => [...a]); window.clarity = (...a) => void window.told.push(a);' });
    });
  }
  const page = await c.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`${host}${path}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__stage?.current.state === 'ready' && window.__stage.current.here, null, { timeout: 25000 });
  page.cdp = await c.newCDPSession(page);
  page.told = () => page.evaluate(() => window.told ?? null);
  page.events = async () => ((await page.told()) ?? []).filter((a) => a[0] === 'event').map((a) => a[1]);
  return page;
}

test('a visit: what was looked at, a case study, and the ways to write', async () => {
  const page = await visit('/aasha?nointro&utm_source=LinkedIn&x=1');
  await sleep(4500);
  assert.equal(page.context().asked, 1);
  assert.deepEqual(await page.events(), ['view_aasha']);
  assert.deepEqual((await page.told()).filter((a) => a[0] === 'set'), [['set', 'campaign_source', 'linkedin']]);
  // from here to Contact in one go, past five others
  await page.click('.topbar a[href="/"]');
  await sleep(4500);
  await page.keyboard.press('End');
  await sleep(4500);
  assert.deepEqual(await page.events(), ['view_aasha', 'view_home', 'view_contact']);
  // pointing at a link is nothing, the postcard is one thing and copying another
  await page.hover('.panel[data-current] a[data-preview="linkedin"]');
  await sleep(600);
  assert.equal((await page.events()).length, 3);
  await page.click('.panel[data-current] .contact-email');
  await sleep(900);
  await page.click('.mail-back button.mail-way');
  await sleep(300);
  assert.deepEqual((await page.events()).slice(3), ['email_postcard_opened', 'email_copied']);
  await page.keyboard.press('Escape');
  await sleep(300);
  const [tab] = await Promise.all([page.context().waitForEvent('page'), page.click('.panel[data-current] a[data-preview="github"]')]);
  await tab.close();
  assert.equal((await page.events()).at(-1), 'github_clicked');
  await page.click('.topbar [aria-controls="ix-projects"]');
  await page.click('#ix-projects a.ix-study[href="/aasha/case-study"]');
  await sleep(1500);
  assert.equal((await page.events()).at(-1), 'case_study_aasha');
  assert.equal(page.context().asked, 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('what the stage does by itself is nothing, and what a hand does is', async () => {
  const page = await visit('/?nointro');
  await sleep(9000);
  assert.deepEqual(await page.events(), ['view_home']);
  const drag = async (what, dx, dy) => {
    const [x, y] = await spot(page, what);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await sleep(60);
    assert.equal(await page.evaluate(() => !!window.__stage.carrying), what === 'letter', `the hand has hold of: ${what}`);
    await page.mouse.up();
    // (a letter swings back, and would not be where it was looked for)
    await sleep(2000);
  };
  await drag('letter', 8, 0);
  assert.equal((await page.events()).length, 1, 'a letter that was only nudged');
  await drag('letter', 90, -60);
  assert.deepEqual((await page.events()).slice(1), ['letter_dragged']);
  await drag('empty', 120, 0);
  assert.deepEqual((await page.events()).slice(2), ['model_interacted']);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('on a phone a swipe turns the page as before, and three that lead nowhere are told once', async () => {
  const page = await visit('/karbon-digital?nointro', { touch: true });
  await sleep(4500);
  const from = await spot(page, 'empty');
  await finger(page, from, [[0, -150]]);
  assert.equal(new URL(page.url()).pathname, '/kal-polymers');
  assert.ok(!(await page.events()).some((e) => e.startsWith('mobile_')));
  for (let i = 0; i < 6; i++) await finger(page, from, [[0, -34]], { ms: 500, rest: 120, settle: 300 });
  assert.equal(new URL(page.url()).pathname, '/kal-polymers');
  assert.equal((await page.events()).filter((e) => e === 'mobile_navigation_friction').length, 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('John’s switch holds from visit to visit, and leaves the address clean', async () => {
  const page = await visit('/aasha?nointro&analytics=off&x=1');
  await sleep(4000);
  assert.equal(new URL(page.url()).search, '?nointro&x=1');
  const next = await visit('/aasha?nointro', { context: page.context() });
  await sleep(4000);
  assert.equal(page.context().asked, 0);
  const on = await visit('/aasha?nointro&analytics=on', { context: page.context() });
  await sleep(4000);
  assert.equal(page.context().asked, 1);
  assert.deepEqual([...page.errors, ...next.errors, ...on.errors], []);
  await page.context().close();
});

test('this computer and a program are never measured, and a blocker stops nothing but Clarity', async () => {
  for (const o of [{ host: BASE }, { robot: true }]) {
    const page = await visit('/aasha?nointro', o);
    await sleep(4000);
    assert.equal(page.context().asked, 0);
    assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
    await page.context().close();
  }
  const page = await visit('/aasha?nointro', { blocked: true });
  await sleep(4000);
  assert.equal(page.context().asked, 1);
  await page.keyboard.press('ArrowDown');
  await sleep(1500);
  assert.equal(new URL(page.url()).pathname, '/chromaticity');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
