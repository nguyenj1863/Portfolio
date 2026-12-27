import { chromium } from 'playwright-core';

/**
 * Real touch input in the installed Google Chrome, on a site that is already
 * running (BASE, by default the production server's own address).
 *
 * This is Chrome's idea of a finger. Safari on an iPhone has its own: it went
 * by the touch-action of a box with `display: contents`, which Chrome ignores.
 * What passes here still has to be tried on a phone.
 */
export const BASE = process.env.BASE ?? 'http://localhost:3000';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const launch = () => chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });

/** a window at one entry, as soon as its sculpture stands there */
export async function open(browser, path, { width = 393, height = 695, touch = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await go(page, path);
  page.cdp = await context.newCDPSession(page);
  return page;
}

export async function go(page, path) {
  await page.goto(`${BASE}${path}?nointro`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__stage?.current.state === 'ready' && window.__stage.current.here && window.__stage.current.made >= 1, null, { timeout: 25000 });
  await sleep(500);
}

export const at = (page) => page.evaluate(() => location.pathname);

/** (each event says when it is meant to have happened: Chrome is slower to take them than a finger is) */
const touch = (page, type, timestamp, ...points) => page.cdp.send('Input.dispatchTouchEvent', { type, timestamp: timestamp / 1000, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

/**
 * A finger: down at `from`, still for `hold` ms, through every place of `path`
 * (px from there) in `ms`, still again for `rest` ms, and up.
 */
export async function finger(page, from, path, { ms = 200, hold = 0, rest = 0, end = 'touchEnd', settle = 1100, before = null } = {}) {
  const began = Date.now();
  await touch(page, 'touchStart', began, from);
  if (hold) await sleep(hold);
  const t0 = performance.now();
  const n = Math.max(2, Math.round(ms / 16 / path.length));
  let a = [0, 0];
  let i = 0;
  for (const b of path) {
    for (let k = 1; k <= n; k++) {
      const when = began + hold + (++i * ms) / (n * path.length);
      await touch(page, 'touchMove', when, [from[0] + a[0] + ((b[0] - a[0]) * k) / n, from[1] + a[1] + ((b[1] - a[1]) * k) / n]);
      const due = t0 + (i * ms) / (n * path.length);
      if (due > performance.now()) await sleep(due - performance.now());
    }
    a = b;
  }
  if (rest) await sleep(rest);
  const seen = await before?.();
  await touch(page, end, began + hold + ms + rest + 8);
  await sleep(settle);
  return seen;
}

/** a place on the canvas that belongs to a letter, a technology, the sculpture or to nothing, with room for a swipe around it */
export const spot = (page, what) =>
  page.evaluate((what) => {
    const s = window.__stage;
    const found = [];
    const every = Math.max(8, Math.sqrt((innerWidth * innerHeight) / 1200));
    for (let y = 60; y < innerHeight - 20; y += every)
      for (let x = 24; x < innerWidth - 24; x += every) {
        if (document.elementFromPoint(x, y) !== s.canvas) continue;
        const t = s.find({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2, px: x, py: y, dx: 0, dy: 0, vx: 0, vy: 0, touch: true });
        const kind = !t?.key ? 'empty' : t.letter ? 'letter' : t.press ? 'technology' : t.liftable ? 'part' : 'sculpture';
        if (kind === what) found.push([x, y]);
      }
    // (its middle, not its edge)
    const mean = [0, 1].map((i) => found.reduce((n, p) => n + p[i], 0) / found.length);
    const near = (p) => Math.hypot(p[0] - mean[0], p[1] - mean[1]);
    return found.sort((a, b) => near(a) - near(b))[0] ?? null;
  }, what);

/** the middle of a paragraph beside the sculpture, and the box it scrolls in */
export const words = (page) =>
  page.evaluate(() => {
    const p = [...document.querySelectorAll('.panel p')].find((p) => {
      const b = p.getBoundingClientRect();
      const y = b.y + Math.min(b.height / 2, 30);
      return b.width && b.y > 0 && y < innerHeight - 30 && p.contains(document.elementFromPoint(b.x + 60, y));
    });
    if (!p) return null;
    const b = p.getBoundingClientRect();
    let box = p.closest('.scroll');
    while (box && getComputedStyle(box).display === 'contents') box = box.parentElement.closest('.scroll');
    return { on: [b.x + 60, b.y + Math.min(b.height / 2, 30)], top: box?.scrollTop ?? 0, left: box ? box.scrollHeight - box.clientHeight - box.scrollTop : 0 };
  });
