/**
 * Renders the still of each chapter that stands in for the studio when it can't run (components/studio/Still).
 *
 *   npm run dev                      # in another terminal: the studio is only reachable outside production
 *   npm run stills [-- --only home,karbon] [-- --base http://localhost:3000]
 *
 * Uses the installed Google Chrome through playwright-core (no browser download). Each chapter is opened with
 * reduced motion, so the set holds the pose it keeps for a still, and drawn without the room twice, over black
 * and over white: the difference between the two is the coverage of every pixel, which gives a clean cut-out
 * that sits on either theme. A first pass from further back finds where the set is; the second draws it at a
 * fixed size so outlines and dots weigh the same in every still. Each is trimmed, padded to one shape with the
 * set standing on the bottom edge, and written at two widths.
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
const OUT = path.resolve('public/images/stills');
const WIDTHS = [800, 1400];
const ASPECT = 1.1; // every still is this wide for its height (Still.tsx gives the browser 1400 × 1273)
const SIZE = 1650; // device pixels across the longer side of the set in the second pass

// chapter id → the section that opens it
const CHAPTERS = [
  ['home', ''],
  ['karbon', 'karbon'],
  ['kal', 'kal-polymers'],
  ['guelph', 'guelph'],
  ['codeninjas', 'code-ninjas'],
  ['studypet', 'study-pet'],
  ['aasha', 'aasha'],
  ['chromaticity', 'chromaticity'],
  ['greenshift', 'greenshift'],
  ['website', 'personal-website'],
  ['about', 'about'],
  ['contact', 'contact'],
].filter(([id]) => !only?.length || only.includes(id));

fs.mkdirSync(OUT, { recursive: true });
const gpu = ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: gpu });

for (const [id, anchor] of CHAPTERS) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await page.goto(`${BASE}/?quality=high${anchor ? `#${anchor}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction((cid) => window.__studio?.ready && window.__studio.chapter.id === cid, id, { timeout: 120000 });
  await page.waitForTimeout(3500); // let the set and the camera settle into the chapter

  const shot = await page.evaluate(async (SIZE) => {
    const S = window.__studio;
    const E = S.engine;
    const R = E.renderer;
    const gl = R.getContext();
    E.paused = true;
    E.room.group.visible = false;
    if (S.notes) S.notes.group.visible = false;
    let zoom = 1.6;
    const frame = () => {
      const wide = S.chapter.camera.wide;
      const pose = { ...wide, shift: [0, 0], fit: [wide.fit[0] * zoom, wide.fit[1] * zoom], frac: [0.92, 0.92] };
      delete pose.panelEdge;
      E.cam.jump(pose);
      E.cam.setPointer(0, 0);
      E.cam.update(0);
    };
    const grab = (hex) => {
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      R.setClearColor(hex, 1);
      R.render(E.scene, E.cam.camera);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { px, w, h };
    };
    // where anything is drawn: black and white backgrounds disagree only where the set doesn't cover
    const bounds = (B, W) => {
      let x0 = B.w, y0 = B.h, x1 = -1, y1 = -1;
      for (let y = 0; y < B.h; y++)
        for (let x = 0; x < B.w; x++) {
          const i = (y * B.w + x) * 4;
          if (W.px[i] - B.px[i] + W.px[i + 1] - B.px[i + 1] + W.px[i + 2] - B.px[i + 2] < 760) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      return { x0, y0, x1, y1, edge: x0 <= 2 || y0 <= 2 || x1 >= B.w - 3 || y1 >= B.h - 3 };
    };
    let box;
    for (let tries = 0; ; tries++) {
      frame();
      box = bounds(grab('#000000'), grab('#ffffff'));
      if (!box.edge || tries >= 4) break;
      zoom *= 1.2; // still touching the frame: step back
    }
    const across = Math.max(box.x1 - box.x0 + 1, box.y1 - box.y0 + 1);
    R.setPixelRatio((R.getPixelRatio() * SIZE) / across);
    R.setSize(E.size.w, E.size.h, false);
    frame();
    const B = grab('#000000');
    const W = grab('#ffffff');
    R.setClearColor('#0b0b0b', 1);
    // un-premultiply: coverage from the difference, colour from the black pass
    const c = document.createElement('canvas');
    c.width = B.w;
    c.height = B.h;
    const g = c.getContext('2d');
    const img = g.createImageData(B.w, B.h);
    const o = img.data;
    for (let y = 0; y < B.h; y++)
      for (let x = 0; x < B.w; x++) {
        const i = ((B.h - 1 - y) * B.w + x) * 4; // GL rows run bottom up
        const j = (y * B.w + x) * 4;
        const a = Math.max(0, Math.min(255, 255 - (W.px[i] - B.px[i] + W.px[i + 1] - B.px[i + 1] + W.px[i + 2] - B.px[i + 2]) / 3));
        o[j + 3] = a;
        if (a > 0) {
          const k = 255 / a;
          o[j] = Math.min(255, B.px[i] * k);
          o[j + 1] = Math.min(255, B.px[i + 1] * k);
          o[j + 2] = Math.min(255, B.px[i + 2] * k);
        }
      }
    g.putImageData(img, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    return new Promise((r) => {
      const fr = new FileReader();
      fr.onload = () => r(fr.result);
      fr.readAsDataURL(blob);
    });
  }, SIZE);

  const png = Buffer.from(shot.split(',')[1], 'base64');
  const t = await sharp(png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
  let w = t.info.width;
  let h = t.info.height;
  if (w / h > ASPECT) h = Math.round(w / ASPECT);
  else w = Math.round(h * ASPECT);
  const padded = await sharp(t.data)
    .extend({
      top: h - t.info.height,
      bottom: 0,
      left: Math.floor((w - t.info.width) / 2),
      right: Math.ceil((w - t.info.width) / 2),
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const sizes = [];
  for (const width of WIDTHS) {
    const file = path.join(OUT, `${id}-${width}.webp`);
    const info = await sharp(padded)
      .resize({ width, height: Math.round(width / ASPECT), fit: 'fill' })
      .webp({ quality: 74, alphaQuality: 85, effort: 6 })
      .toFile(file);
    sizes.push(`${width}w ${Math.round(info.size / 1024)} KB`);
  }
  console.log(`still ${id}: ${sizes.join(', ')}`);
  await page.close();
}
await browser.close();
