/**
 * Photographs the site for the places the stage can't run.
 *
 * Stills: what an entry shows in place of the stage when WebGL is off or its
 * scene can't be built, and the picture of it in a preview. Each is the scene
 * at rest at 1440 × 900 on the page's own plain ground, cropped to the space
 * beside the words: public/images/stills/<scene>-<width>.webp.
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
 * download) and sharp (installed with Next).
 */
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { STOPS } from '../src/content/stops.ts';
import { GROUND } from '../src/content/site.ts';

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
/** the space beside the words, from the top bar to the timeline: .still in globals.css puts it back there */
const CLIP = { x: 0.28 * VIEW.width, y: 60, width: 0.72 * VIEW.width, height: VIEW.height - 60 - 68 };
/** how long a scene gets to settle once it is all there */
const SETTLE = 2600;
/** pages open at once */
const HANDS = 4;

const CARD_CSS = `
  :root { --top-h: 0px !important; --nav-h: 0px !important; }
  .quick, .timeline, .dock, .picker, .meta, .points, .links, .choices, .aside, .cta, .music, .contact, .tech-list, .controls { display: none !important; }
  .panel { left: 56px !important; top: 62px !important; width: 372px !important; }
  .display, .title { font-size: 55px !important; line-height: 1 !important; }
  .lead { font-size: 25px !important; line-height: 1.36 !important; max-width: none !important; margin-top: 20px !important; }
  .award { font-size: 19px !important; margin-bottom: 16px !important; }
  /* whose work it is, at the foot of the card (the homepage says it in block letters) */
  .topbar { inset: auto auto 50px 56px !important; height: auto !important; padding: 0 !important; }
  .brand { font-size: 20px !important; }
  .site[data-stop='home'] .topbar { display: none; }
  nextjs-portal { display: none !important; }
`;
/** everything in front of the canvas */
const BARE_CSS = '.site > :not(.stage-canvas), .receipt, nextjs-portal { opacity: 0 !important; }';

/** the scene in front is built, in place and not fading */
const settled = () => {
  const s = window.__stage;
  if (s?.current.state === 'failed') throw new Error('its scene could not be built');
  return s && s.current.state === 'ready' && s.current.here && s.current.made >= 1;
};

/** the sculpture alone: the room gives way to the colour of the page */
const plain = (ground) => {
  const { room, engine } = window.__stage;
  room.mesh.visible = false;
  engine.renderer.setClearColor(ground);
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
};

async function still(page, scene, theme) {
  await page.addStyleTag({ content: BARE_CSS });
  await page.evaluate(plain, GROUND[theme]);
  const png = await page.screenshot({ clip: CLIP });
  for (const w of [1200, 700]) await sharp(png).resize(w).webp({ quality: 80, smartSubsample: true }).toFile(path.join(OUT, `${scene}-${w}.webp`));
}

/** the words are set larger here, so the picture gets the right 62% to itself */
const aside = () => {
  const s = window.__stage;
  s.frame = { ...s.frame, x: 0.375, reach: 0.59 };
  for (const c of s.cells) s.fence(c);
};

async function card(page, scene) {
  await page.evaluate(aside);
  await page.waitForTimeout(1200);
  await sharp(await page.screenshot()).resize(VIEW.width).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(OUT, `${scene}.jpg`));
}

const queue = STOPS.flatMap((s) => s.entries.map((e) => ({ ...e, theme: s.theme }))).filter((e) => !only.length || only.includes(e.scene));
let failed = 0;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });

async function render({ scene, theme, path: route }) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, reducedMotion: 'reduce' });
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
    await page.goto(`${BASE}${route}?nointro&quality=high`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(settled, null, { timeout: 90000 });
    await page.waitForTimeout(SETTLE);
    await (CARDS ? card : still)(page, scene, theme);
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
