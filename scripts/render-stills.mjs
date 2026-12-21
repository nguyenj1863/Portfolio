/**
 * Photographs the site for the places the stage can't run.
 *
 * Stills: what an entry shows in place of the stage when WebGL is off, or when
 * its scene can't be built (a model that won't load). Each is the entry's
 * reduced-motion composition at 1440 × 900, cropped to the room beside the
 * words and down to the window's foot: public/images/stills/<scene>-<width>.webp.
 *
 * Cards: the picture that comes with a shared link (Open Graph, 1200 × 630).
 * The entry itself, with the controls and the small print left out and the
 * words set larger, so they survive in a feed: public/images/cards/<scene>.jpg.
 *
 *   npm run dev                      # in another terminal (or npm run build && npm start)
 *   npm run stills [-- --only karbon,kal] [-- --base http://localhost:3000]
 *   npm run cards  [-- the same options]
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
const CARDS = args.includes('--cards');
const BASE = opt('base', 'http://localhost:3000');
const only = opt('only', '').split(',').filter(Boolean);
const OUT = path.resolve(CARDS ? 'public/images/cards' : 'public/images/stills');
const VIEW = CARDS ? { width: 1200, height: 630 } : { width: 1440, height: 900 };
/** how long a scene gets to settle into its composition */
const SETTLE = 5000;
/** pages open at once */
const HANDS = 4;

const CARD_CSS = `
  :root { --top-h: 0px !important; --nav-h: 0px !important; }
  .quick, .timeline, .pause, .explore, .subnav, .when, .points, .note, .music, .contact, .tech, .links, .restart { display: none !important; }
  .stage-main { left: 64px !important; width: 370px !important; }
  .panel { justify-content: flex-start !important; padding-top: 66px; }
  .panel-scroll { overflow: visible !important; margin: 0 !important; padding: 0 !important; }
  .kicker { font-size: 17px !important; margin-bottom: 14px !important; }
  .title { font-size: 56px !important; line-height: 0.98 !important; }
  .role { font-size: 21px !important; }
  .summary, .home-sub { font-size: 25px !important; line-height: 1.36 !important; margin-top: 22px !important; }
  .home-lead { font-size: 68px !important; line-height: 0.98 !important; }
  /* whose work it is, at the foot of the card (the homepage says it in block letters) */
  .topbar { inset: auto auto 50px 64px !important; height: auto !important; padding: 0 !important; font-size: 17px !important; }
  .site[data-stop='home'] .topbar { display: none; }
  nextjs-portal { display: none !important; }
`;
const BARE_CSS = '.topbar, .stage-main, .timeline, .pause, nextjs-portal { visibility: hidden !important; }';

/** the art's room: right of the words, from under the top bar to the window's foot (the plinth's
 *  rim runs behind the timeline). The homepage's column is short and its art reaches further
 *  left: the same 23% its still is placed at in globals.css. */
const artBox = (scene) => {
  const x = Math.round(scene === 'matcha' ? innerWidth * 0.23 : document.querySelector('.stage-main').getBoundingClientRect().right);
  const y = Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')));
  return { x, y, width: innerWidth - x, height: innerHeight - y };
};

/** a card has no bars to clear, so the camera comes closer */
const closer = (scene) => {
  const { engine, poseFor } = window.__stage;
  if (scene !== 'matcha') return engine.cam.dolly.snap(0.92);
  engine.cam.composedAspect = 0;
  engine.cam.jump({ ...poseFor.call(window.__stage, 'matcha'), frac: [0.7, 0.94], shift: [0.3, 0.075] });
};

async function still(page, scene) {
  await page.waitForTimeout(SETTLE);
  await page.addStyleTag({ content: BARE_CSS });
  await page.waitForTimeout(400);
  const png = await page.screenshot({ clip: await page.evaluate(artBox, scene) });
  for (const w of [1200, 700]) await sharp(png).resize(w).webp({ quality: 80 }).toFile(path.join(OUT, `${scene}-${w}.webp`));
}

async function card(page, scene) {
  // with reduced motion the picture fades in, and the camera is placed as it does
  await page.waitForFunction(() => !window.__stage.fade);
  await page.evaluate(closer, scene);
  await page.waitForTimeout(SETTLE);
  await sharp(await page.screenshot()).resize(VIEW.width).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(OUT, `${scene}.jpg`));
}

const queue = ENTRIES.filter((e) => !only.length || only.includes(e.scene));
let failed = 0;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });

async function render({ scene, path: route }) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: CARDS ? 2 : 1.25, reducedMotion: 'reduce' });
  await ctx.route(/upload\.wikimedia\.org|\/api\/lastfm|lastfm\.freetls|dzcdn\.net/, (r) => r.abort());
  if (CARDS) {
    // in place before the stage measures the room its bars leave
    await ctx.addInitScript((css) => {
      addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: css })));
    }, CARD_CSS);
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${BASE}${route}?nointro${CARDS ? '&quality=high' : ''}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__stage?.scene, null, { timeout: 90000 });
    await (CARDS ? card : still)(page, scene);
  } catch (e) {
    errors.push(e.message.split('\n')[0]);
  }
  await ctx.close();
  console.log(scene.padEnd(13), route.padEnd(22), errors[0] ?? 'ok');
  if (errors.length) failed++;
}

await Promise.all(Array.from({ length: HANDS }, async () => { for (let e; (e = queue.shift()); ) await render(e); }));
await browser.close();
process.exitCode = failed ? 1 : 0;
