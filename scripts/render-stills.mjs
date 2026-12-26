/**
 * Photographs the site for the places the stage can't run.
 *
 * Stills: what an entry shows in place of the stage when WebGL is off or its
 * scene can't be built. Each is the plate at rest at 1440 × 900 on the page's
 * own plain ground, without the labels (such a page lists the technologies as
 * text): public/images/stills/<scene>-<width>.webp.
 *
 * Cards: the picture that comes with a shared link (Open Graph, 1200 × 630).
 * The entry itself, with the controls and the small print left out, its title
 * and first words set larger so they survive in a feed, and the plate beside
 * them: public/images/cards/<scene>.jpg.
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
import { ENTRIES } from '../src/content/stops.ts';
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
/** the middle of the window, from the top bar to the timeline: .still in globals.css puts it back there */
const CLIP = { x: 0.14 * VIEW.width, y: 66, width: 0.72 * VIEW.width, height: VIEW.height - 66 - 74 - 8 };
/** how long a scene gets to settle once it is all there */
const SETTLE = 2600;
/** pages open at once */
const HANDS = 3;

const CARD_CSS = `
  :root { --top-h: 0px !important; --nav-h: 0px !important; }
  .topbar nav, .timeline, .dock, .hints, .meta, .fact, .choices, .note, .cta, .interests, .together, .contact, .col-right, .controls, .tidy { display: none !important; }
  .panel { inset: 62px auto auto 56px !important; width: 372px !important; }
  .panel, .scroll, .scroll > div, .col-left { height: auto !important; max-height: none !important; overflow: visible !important; mask: none !important; margin: 0 !important; padding: 0 !important; }
  .col-left { position: static !important; width: 372px !important; }
  .display, .title { font-size: 50px !important; line-height: 1.02 !important; max-width: none !important; }
  .display { font-size: 43px !important; }
  .lead { font-size: 25px !important; line-height: 1.36 !important; max-width: none !important; margin-top: 20px !important; }
  .award { font-size: 19px !important; line-height: 1.3 !important; margin-bottom: 16px !important; }
  /* whose work it is, at the foot of the card (the homepage says it in block letters) */
  .topbar { inset: auto auto 50px 56px !important; height: auto !important; padding: 0 !important; }
  .brand { font-size: 20px !important; }
  .site[data-at='home'] .topbar { display: none; }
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

/** the plate alone: the room gives way to the colour of the page, and the labels go */
const plain = (ground) => {
  const { room, engine, cells } = window.__stage;
  room.mesh.visible = false;
  for (const c of cells) c.labels?.group.removeFromParent();
  engine.renderer.setClearColor(ground);
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
};

async function still(page, scene, theme) {
  await page.addStyleTag({ content: BARE_CSS });
  await page.evaluate(plain, GROUND[theme]);
  const png = await page.screenshot({ clip: CLIP });
  for (const w of [1200, 700]) await sharp(png).resize(w).webp({ quality: 80, smartSubsample: true }).toFile(path.join(OUT, `${scene}-${w}.webp`));
}

/** the words are set larger here, so the plate stands beside them, not between them */
const aside = () => {
  const s = window.__stage;
  Object.assign(s.own, { x: 0.36, reach: 0.6, centre: 0.3 });
  for (const c of s.cells) s.fence(c);
  if (s.current.labels) s.current.labels.settle(true, s.current.root.matrixWorld);
};

async function card(page, scene) {
  await page.evaluate(aside);
  await page.waitForTimeout(1200);
  await sharp(await page.screenshot()).resize(VIEW.width).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(OUT, `${scene}.jpg`));
}

const queue = ENTRIES.filter((e) => !only.length || only.includes(e.scene));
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
