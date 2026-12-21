/**
 * Renders the still of every scene: what an entry shows in place of the stage
 * when WebGL is off, or when its scene can't be built (a model that won't
 * load). Each still is the entry's reduced-motion composition at 1440 × 900,
 * cropped to the room beside the words and down to the window's foot, and
 * written as WebP at two widths: public/images/stills/<scene>-<width>.webp.
 *
 *   npm run dev                      # in another terminal (or npm run build && npm start)
 *   npm run stills [-- --only karbon,kal] [-- --base http://localhost:3000]
 *
 * Uses the installed Google Chrome through playwright-core (no browser
 * download) and sharp (installed with Next). Album covers and the listening
 * API are blocked while it renders, so no third-party artwork ends up in a
 * committed image: Beyond's sleeve stays blank.
 */
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { ENTRIES } from '../src/content/stops.ts';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const BASE = opt('base', 'http://localhost:3000');
const only = opt('only', '')?.split(',').filter(Boolean);
const OUT = path.resolve('public/images/stills');
const WIDTHS = [1200, 700];
/** how long a scene gets to settle into its composition */
const SETTLE = 6000;

const scenes = new Map();
for (const e of ENTRIES) if (!scenes.has(e.scene)) scenes.set(e.scene, e.path);

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
for (const [scene, route] of scenes) {
  if (only?.length && !only.includes(scene)) continue;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25, reducedMotion: 'reduce' });
  await ctx.route(/upload\.wikimedia\.org|\/api\/lastfm|coverartarchive|lastfm\.freetls|dzcdn\.net/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${BASE}${route}?nointro`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__stage?.scene, null, { timeout: 90000 });
    await page.waitForTimeout(SETTLE);
    await page.addStyleTag({ content: '.topbar, .stage-main, .timeline, nextjs-portal { visibility: hidden !important; }' });
    await page.waitForTimeout(400);
    const box = await page.evaluate((scene) => {
      const px = (v) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v));
      const words = document.querySelector('.stage-main').getBoundingClientRect();
      // the art's room: right of the column of words, from under the top bar to the window's
      // foot (the plinth's rim runs behind the timeline). The homepage's column is short and
      // its art reaches further left: the same 23% its still is placed at in globals.css.
      const x = Math.round(scene === 'matcha' ? innerWidth * 0.23 : words.right);
      const y = Math.round(px('--top-h'));
      return { x, y, width: innerWidth - x, height: innerHeight - y };
    }, scene);
    const png = await page.screenshot({ clip: box });
    for (const w of WIDTHS) await sharp(png).resize(w).webp({ quality: 80 }).toFile(path.join(OUT, `${scene}-${w}.webp`));
    console.log(scene.padEnd(13), route.padEnd(22), errors.length ? `page error: ${errors[0]}` : 'ok');
    if (errors.length) failed++;
  } catch (e) {
    console.log(scene.padEnd(13), route.padEnd(22), `failed: ${e.message.split('\n')[0]}`);
    failed++;
  }
  await ctx.close();
}
await browser.close();
process.exitCode = failed ? 1 : 0;
