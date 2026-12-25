/**
 * npm run albums [-- --again]
 *
 * Gets the covers for src/content/albums.json ready:
 *
 * - assets-src/albums/<slug>.webp: each cover as it is, 640 px;
 * - public/images/albums/crate.webp: the featured ones on one sheet, for the
 *   records that stand in the crate;
 * - public/images/albums/all.webp: all of them on one sheet, for the gallery;
 * - src/content/albums.art.json: a few colours out of each cover, for the
 *   sleeve's edges and back and the room's light.
 *
 * To add an album: put a line in src/content/albums.json (title, artist, year,
 * and the id at the end of its Spotify link) and run this. Eight of them have
 * `"featured": true`: those are the ones in the crate. A cover that is
 * already there is kept; one that isn't comes from Spotify's public embed
 * service, which needs no key. `"cover": "path or address"` uses another
 * picture, and `"tint": "#rrggbb"` another colour for the room. Without an id the
 * site links to a search on Spotify.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { slugOf } from '../src/content/album-slug.ts';

const LIST = 'src/content/albums.json';
const ART = 'src/content/albums.art.json';
const COVERS = 'assets-src/albums';
const OUT = 'public/images/albums';
const SIZE = 640;
/** the two sheets: this many covers in a row, each this large (src/content/albums.ts has the same numbers) */
const CRATE = { file: 'crate.webp', cols: 4, cell: 512, quality: 86 };
const ALL = { file: 'all.webp', cols: 8, cell: 256, quality: 84 };

const again = process.argv.includes('--again');
const albums = JSON.parse(readFileSync(LIST, 'utf8'));
for (const d of [COVERS, OUT]) mkdirSync(d, { recursive: true });

const slugs = albums.map(slugOf);
const twice = slugs.filter((s, i) => slugs.indexOf(s) !== i);
if (twice.length) throw new Error(`Two albums would share a file: ${twice.join(', ')}`);

/** a busy server gets a second and a third try */
const get = async (url, tries = 3) => {
  for (let k = 1; ; k++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) return r;
    if (k === tries || (r.status >= 400 && r.status < 500 && r.status !== 429)) throw new Error(`${r.status} for ${url}`);
    await new Promise((done) => setTimeout(done, 1200 * k));
  }
};

const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');

async function cover(a, file) {
  let data;
  if (a.cover) data = /^https?:/.test(a.cover) ? Buffer.from(await (await get(a.cover)).arrayBuffer()) : readFileSync(a.cover);
  else if (a.spotify) {
    const page = `https://open.spotify.com/album/${a.spotify}`;
    const info = await (await get(`https://open.spotify.com/oembed?url=${encodeURIComponent(page)}`)).json();
    if (!plain(info.title).includes(plain(a.title).slice(0, 8))) console.warn(`  ${a.title}: that link is called "${info.title}" on Spotify`);
    // the same picture at its full size
    data = Buffer.from(await (await get(info.thumbnail_url.replace('ab67616d00001e02', 'ab67616d0000b273'))).arrayBuffer());
  } else throw new Error(`${a.title}: no Spotify id and no "cover"`);
  await sharp(data).resize(SIZE, SIZE, { fit: 'fill' }).webp({ quality: 88, smartSubsample: true }).toFile(file);
}

// ---------------------------------------------------------------------------
// colours
// ---------------------------------------------------------------------------

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const toLab = ([r, g, b]) => {
  [r, g, b] = [r, g, b].map((v) => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const toRgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.round(255 * Math.min(1, Math.max(0, gam(v)))));
};
const hex = (lab) =>
  '#' +
  toRgb(lab)
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
const luminance = (lab) => {
  const [r, g, b] = toRgb(lab).map((v) => lin(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const chroma = ([, a, b]) => Math.hypot(a, b);
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mean = (list) => list.reduce((s, p) => s.map((v, i) => v + p[i] / list.length), [0, 0, 0]);

/** the cover in `k` colours, each with its share (k-means, started far apart so it always ends the same) */
function reduce(px, k) {
  let mid = [mean(px)];
  while (mid.length < k) mid.push(px.reduce((best, p) => (Math.min(...mid.map((m) => far(m, p))) > Math.min(...mid.map((m) => far(m, best))) ? p : best)));
  let groups = [];
  for (let n = 0; n < 24; n++) {
    groups = mid.map(() => []);
    for (const p of px) groups[mid.reduce((b, m, i) => (far(m, p) < far(mid[b], p) ? i : b), 0)].push(p);
    mid = mid.map((m, i) => (groups[i].length ? mean(groups[i]) : m));
  }
  return mid.map((lab, i) => ({ lab, share: groups[i].length / px.length })).filter((c) => c.share > 0.004);
}

/** the colour that stands out: every pixel votes for its hue, the more colourful the louder */
function lively(px) {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, a: 0, b: 0 }));
  for (const [L, a, b] of px) {
    const c = Math.hypot(a, b);
    if (L < 0.18 || L > 0.97 || c < 0.05) continue;
    const g = bins[Math.floor(((Math.atan2(b, a) / (Math.PI * 2) + 1) % 1) * 24)];
    const w = c ** 3;
    g.w += w;
    g.a += a * w;
    g.b += b * w;
  }
  const near = (i) => bins[(i + 24) % 24];
  const loud = (i) => near(i - 1).w * 0.6 + near(i).w + near(i + 1).w * 0.6;
  const top = bins.reduce((best, _, i) => (loud(i) > loud(best) ? i : best), 0);
  if (loud(top) / px.length < 6e-6) return null;
  const { a, b, w } = bins[top];
  const c = Math.hypot(a, b) / w;
  const to = Math.min(0.2, Math.max(0.11, c));
  return [0.62, (a / w) * (to / c), (b / w) * (to / c)];
}

async function colours(file, own) {
  const N = 48;
  const { data } = await sharp(file).resize(N, N, { fit: 'fill', kernel: 'cubic' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => toLab([...data.subarray((y * N + x) * 3, (y * N + x) * 3 + 3)]);
  const all = [];
  const rim = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = at(x, y);
      all.push(c);
      if (x < 3 || y < 3 || x >= N - 3 || y >= N - 3) rim.push(c);
    }
  const found = reduce(all, 6);
  const border = reduce(rim, 3).sort((a, b) => b.share - a.share)[0].lab;
  // the room takes on the cover's liveliest colour, even when there is little of it; a cover without one leaves the room alone
  const tint = own ? toLab([1, 3, 5].map((i) => parseInt(own.slice(i, i + 2), 16))) : lively(all);
  // the printed board goes round the edge: the colour of the rim and some of that one, light enough to be told apart in the dark
  const edge = tint ? border.map((v, i) => v * 0.45 + tint[i] * 0.55) : border;
  const back = border;
  const inks = [...found.map((c) => c.lab), [0.97, 0, 0.005], [0.16, 0, 0]];
  const ink = inks.filter((c) => contrast(c, back) >= 5.5).sort((a, b) => chroma(b) - chroma(a))[0] ?? (luminance(back) > 0.3 ? [0.16, 0, 0] : [0.97, 0, 0.005]);
  const swatches = [...found].sort((a, b) => b.share - a.share).slice(0, 5).map((c) => c.lab);
  swatches.sort((a, b) => a[0] - b[0]);
  return {
    edge: hex([Math.max(0.5, Math.min(0.88, edge[0])), edge[1], edge[2]]),
    tint: tint && hex(tint),
    back: hex(back),
    ink: hex(ink),
    swatches: swatches.map(hex),
  };
}

// ---------------------------------------------------------------------------

let failed = 0;
for (let i = 0; i < albums.length; i += 6)
  await Promise.all(
    albums.slice(i, i + 6).map(async (a, k) => {
      const file = `${COVERS}/${slugs[i + k]}.webp`;
      if (existsSync(file) && !again) return;
      try {
        await cover(a, file);
        console.log(`+ ${a.title}, ${a.artist}`);
      } catch (e) {
        failed++;
        console.error(`! ${a.title}: ${e.message}`);
      }
    }),
  );
if (failed) {
  console.error(`${failed} cover(s) missing; nothing else was changed.`);
  process.exit(1);
}

for (const f of readdirSync(COVERS))
  if (!slugs.includes(f.replace(/\.webp$/, ''))) {
    rmSync(`${COVERS}/${f}`);
    console.log(`- ${f} (no longer in the list)`);
  }

const files = slugs.map((s) => `${COVERS}/${s}.webp`);

async function sheet(list, { file, cols, cell, quality }) {
  const tiles = await Promise.all(list.map(async (f, i) => ({ input: await sharp(f).resize(cell, cell, { kernel: 'lanczos3' }).toBuffer(), left: (i % cols) * cell, top: Math.floor(i / cols) * cell })));
  const s = await sharp({ create: { width: cols * cell, height: Math.ceil(list.length / cols) * cell, channels: 3, background: '#101211' } })
    .composite(tiles)
    .webp({ quality, smartSubsample: true })
    .toFile(`${OUT}/${file}`);
  console.log(`${file}: ${list.length} covers, ${s.width}×${s.height}, ${Math.round(s.size / 1024)} KB`);
}
await sheet(files.filter((_, i) => albums[i].featured), CRATE);
await sheet(files, ALL);

const art = {};
for (let i = 0; i < files.length; i++) art[slugs[i]] = await colours(files[i], albums[i].tint);
writeFileSync(ART, `{\n${Object.entries(art).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
