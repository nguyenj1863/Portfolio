import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { STOPS, ENTRIES, STUDY, locate, studyOf } from '../src/content/stops.ts';
import { STUDIES } from '../src/content/studies.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

/** every text file the site is built from or serves */
function* files(dir) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) yield* files(p);
    else if (/\.(tsx?|mjs|js|css|json|md|txt|html|svg)$/.test(d.name)) yield p;
  }
}
const sources = [...files(path.join(ROOT, 'src')), ...files(path.join(ROOT, 'public'))].map((f) => [f, fs.readFileSync(f, 'utf8')]);
const copy = JSON.stringify(STOPS);

test('removed projects appear nowhere on the site', () => {
  for (const [f, text] of sources) {
    assert.ok(!/fin\s?sight/i.test(text), `FinSight in ${f}`);
    assert.ok(!/treasure\s?runner/i.test(text), `Treasure Runner in ${f}`);
  }
});

test('the notices the licences ask for are served with the site, and are not a part of the page', () => {
  const notices = fs.readFileSync(path.join(ROOT, 'public', 'licenses.txt'), 'utf8');
  for (const name of ['OpenStreetMap contributors', 'Mapbox', 'Archivo', 'IBM Plex Mono', 'SIL OPEN FONT LICENSE', 'three.js', 'Simple Icons', 'Nagano']) assert.ok(notices.includes(name), name);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/app/layout.tsx'), 'utf8'), /rel: 'license', url: '\/licenses\.txt'/);
  for (const [f, text] of sources) if (/\.(tsx?|css)$/.test(f)) assert.ok(!/\bcredits\b/i.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')), `credits in ${f}`);
});

test('every entry has its still and its share card, and no others lie about', () => {
  const scenes = ENTRIES.map((e) => e.scene);
  const dir = (name) => fs.readdirSync(path.join(ROOT, 'public/images', name)).sort();
  assert.deepEqual(dir('stills'), scenes.flatMap((s) => [`${s}-1200.webp`, `${s}-700.webp`]).sort(), 'npm run stills makes them');
  assert.deepEqual(dir('cards'), scenes.map((s) => `${s}.jpg`).sort(), 'npm run cards makes them');
});

test('no phone number is published', () => {
  const phone = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
  for (const [f, text] of sources) assert.ok(!phone.test(text), `a phone-like number in ${f}`);
});

test('no résumé is offered for download', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'resume.pdf')));
  for (const [f, text] of sources) assert.ok(!/r[ée]sum[ée][^"'\n]{0,40}\.pdf/i.test(text), `a résumé link in ${f}`);
});

test('the projected saving is always called a projection from a proposal', () => {
  const kal = ENTRIES.find((e) => e.id === 'kal');
  const said = kal.points.filter((p) => p.includes('$150,000'));
  assert.equal(said.length, 1);
  assert.match(said[0], /prototype/i);
  assert.match(said[0], /projected/i);
  assert.match(said[0], /proposal/i);
  for (const e of ENTRIES) if (e.id !== 'kal') assert.ok(!JSON.stringify(e).includes('150,000'), e.id);
});

test('Chromaticity placed third, and nothing claims second place', () => {
  const c = ENTRIES.find((e) => e.id === 'chromaticity');
  assert.match(c.award, /^3rd Place/);
  assert.ok(!/2nd|second place/i.test(copy));
});

test('Aasha is called a prototype, and nothing says it was deployed or proven', () => {
  const a = JSON.stringify(ENTRIES.find((e) => e.id === 'aasha'));
  assert.match(a, /prototype/);
  assert.ok(!/deployed|clinical trial|proven|saves? lives/i.test(a));
});

test('ten stops in the intended order, alternating dark and light', () => {
  assert.deepEqual(
    STOPS.map((s) => s.label),
    ['Home', 'Karbon', 'Kal-Polymers', 'Earlier Work', 'Study Pet', 'Aasha', 'Chromaticity', 'GreenShift', 'Music', 'Contact'],
  );
  STOPS.forEach((s, i) => assert.equal(s.theme, i % 2 ? 'light' : 'dark', s.id));
});

test('every entry has a unique URL that leads back to it', () => {
  const paths = ENTRIES.map((e) => e.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const e of ENTRIES) {
    assert.equal(locate(e.path)?.entry.id, e.id);
    assert.equal(locate(e.path + '/')?.entry.id, e.id);
    assert.equal(locate(e.path)?.study, false);
    // what opens over an entry has its own address, and only the entries that have one do
    assert.equal(locate(studyOf(e))?.study ?? null, e.study ? true : null, e.id);
    assert.equal(locate(e.path + STUDY)?.study ?? null, e.study && !e.study.at ? true : null, e.id);
  }
  assert.equal(locate('/earlier')?.entry.id, 'guelph');
  assert.equal(locate('/more')?.entry.id, 'greenshift');
  assert.equal(locate('/finsight'), null);
});

test('leads and points stay short', () => {
  for (const e of ENTRIES) {
    for (const text of [e.lead ?? '', ...(e.points ?? [])]) {
      const words = text.split(/\s+/).length;
      assert.ok(words <= 32, `${e.id}: ${words} words: ${text}`);
    }
    assert.ok((e.points ?? []).length <= 3, e.id);
  }
});

test('a sculpture has six technologies round it at most, each a name with an icon and nothing else', () => {
  const table = fs.readFileSync(path.join(ROOT, 'src/content/tech.tsx'), 'utf8');
  for (const e of ENTRIES) {
    const tech = e.tech ?? [];
    assert.ok(tech.length <= 6, `${e.id}: ${tech.length}`);
    assert.equal(new Set(tech).size, tech.length, e.id);
    for (const id of tech) assert.match(table, new RegExp(`\\n  ${id}: \\{ label: `), `${e.id}: ${id}`);
  }
});

test('the ways to look at an artwork that a page offers are the ones its scene knows, in the same order', () => {
  for (const s of STOPS)
    for (const e of s.entries) {
      if (!e.choices) continue;
      const code = fs.readFileSync(path.join(ROOT, `src/lib/stage/scenes/${e.scene}.ts`), 'utf8');
      const layers = code.match(/const LAYERS = \[([^\]]+)\]/)?.[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
      assert.deepEqual(layers, e.choices.map((c) => c.id), e.id);
    }
});

test('the dates John corrected are the ones that are shown', () => {
  const pet = ENTRIES.find((e) => e.id === 'study-pet');
  assert.match(pet.period, /^September 2026/);
  assert.match(pet.study.by[1], /^September 2026/);
  assert.ok(!/November/.test(JSON.stringify([STUDIES['study-pet'], pet])), 'development began in September 2026');
});

test('the homepage says since when, and not that all of it was a job', () => {
  const home = ENTRIES.find((e) => e.id === 'home');
  assert.match(home.lead, /since 2017/);
  assert.ok(!/years of (professional )?experience/i.test(copy));
});

test('no em dashes, and none of the phrases John ruled out', () => {
  const banned = [
    /matcha enthusiast/i,
    /another matcha/i,
    /fuell?ed by matcha/i,
    /building the future/i,
    /ideas into reality/i,
    /creativity meets/i,
    /immersive/i,
    /passionate/i,
    /the city in the artwork is an illustration/i,
    /not to scale/i,
    /isn.t answering right now/i,
    /leverag/i,
    /cutting.edge/i,
    /seamless/i,
    /nine years/i,
  ];
  for (const [f, text] of sources) {
    if (!f.startsWith(path.join(ROOT, 'src'))) continue;
    assert.ok(!text.includes('\u2014'), `an em dash in ${f}`);
    for (const b of banned) assert.ok(!b.test(text), `${b} in ${f}`);
  }
});
