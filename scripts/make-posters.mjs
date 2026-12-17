/**
 * Renders a still ("poster") of every point-cloud target with the real stage,
 * so slots can show the object before (or without) the live cloud.
 *
 *   npm run dev                      # in another terminal
 *   npm run posters [-- --only a,b] [-- --base http://localhost:3000]
 *
 * Uses the installed Google Chrome through playwright-core (no browser
 * download). Each target is shown in a 400px box with reduced motion (no
 * sway or idle jitter) and clipped to exactly the region the live cloud is
 * contain-fitted into, so poster and cloud line up when they cross-fade.
 */
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const BASE = opt('base', 'http://localhost:3000');
const only = opt('only', '')?.split(',').filter(Boolean);
const OUT = path.resolve('public/points/posters');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
const page = await ctx.newPage();
await page.goto(`${BASE}/about?quality=high`, { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => window.__stage?.character.ready, null, { timeout: 60000 });
// only the canvas, on a transparent page
await page.addStyleTag({ content: 'html,body{background:transparent!important} body *{visibility:hidden!important} .stage-canvas{visibility:visible!important}' });
const manifest = JSON.parse(fs.readFileSync('public/points/manifest.json', 'utf8'));
const names = Object.keys(manifest.targets).filter((n) => !only?.length || only.includes(n));

for (const name of names) {
  const clip = await page.evaluate(async (name) => {
    const st = window.__stage;
    let el = document.getElementById('poster-box');
    if (!el) {
      el = document.createElement('div');
      el.id = 'poster-box';
      Object.assign(el.style, { position: 'fixed', left: 'calc(50% - 200px)', top: 'calc(42% - 200px)', width: '400px', height: '400px' });
      document.body.appendChild(el);
    }
    window.__posterSlot?.dispose();
    window.__posterSlot = st.registerSlot(el, name);
    st.debugPin(el);
    const t0 = performance.now();
    await new Promise((done) => {
      const check = () => {
        const settled = st.cloud.shape?.name === name && !st.cloud.morphing && st.travel.settled;
        if ((settled && performance.now() - t0 > 900) || performance.now() - t0 > 8000) done();
        else requestAnimationFrame(check);
      };
      check();
    });
    await new Promise((r) => setTimeout(r, 300));
    // the live cloud fills 90% of the limiting dimension of its slot's fit box
    const [hx, hy] = st.fitCache.get(name);
    const s = st.current.scale;
    const r = el.getBoundingClientRect();
    const w = (2 * hx * s) / 0.9;
    const h = (2 * hy * s) / 0.9;
    return { x: r.left + r.width / 2 - w / 2, y: r.top + r.height / 2 - h / 2, width: w, height: h };
  }, name);
  const png = await page.screenshot({ clip, omitBackground: true });
  await sharp(png).webp({ quality: 72, effort: 6 }).toFile(path.join(OUT, `${name}.webp`));
  console.log(`poster ${name}.webp`);
}
await browser.close();
