import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { STOPS, ENTRIES, locate } from '../src/content/stops.ts';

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
  const all = JSON.stringify(kal);
  assert.match(all, /\$150,000/);
  assert.match(kal.note, /prototype/i);
  assert.match(kal.note, /projected/i);
  assert.match(kal.note, /proposal/i);
  for (const e of ENTRIES) if (e.id !== 'kal') assert.ok(!JSON.stringify(e).includes('150,000'), e.id);
});

test('Chromaticity placed third, and nothing claims second place', () => {
  const c = ENTRIES.find((e) => e.id === 'chromaticity');
  assert.match(c.award, /^3rd Place/);
  assert.ok(!/2nd|second place/i.test(copy));
});

test('Aasha is described as a prototype with synthetic data, not a medical device', () => {
  const a = ENTRIES.find((e) => e.id === 'aasha');
  assert.match(a.note, /synthetic data/);
  assert.match(a.note, /not a medical device/);
});

test('ten stops in the intended order, alternating dark and light', () => {
  assert.deepEqual(
    STOPS.map((s) => s.label),
    ['Introduction', 'Karbon Digital', 'Kal-Polymers', 'Earlier Experience', 'Desktop Study Pet', 'Aasha', 'Chromaticity', 'Other Creations', 'Beyond Coding', 'Contact'],
  );
  STOPS.forEach((s, i) => assert.equal(s.theme, i % 2 ? 'light' : 'dark', s.id));
});

test('every entry has a unique URL that leads back to it', () => {
  const paths = ENTRIES.map((e) => e.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const e of ENTRIES) assert.equal(locate(e.path)?.entry.id, e.id);
  for (const e of ENTRIES) assert.equal(locate(e.path + '/')?.entry.id, e.id);
  assert.equal(locate('/earlier')?.entry.id, 'guelph');
  assert.equal(locate('/other')?.entry.id, 'greenshift');
  assert.equal(locate('/finsight'), null);
});

test('summaries stay short', () => {
  for (const e of ENTRIES) {
    const words = e.summary.split(/\s+/).length;
    assert.ok(words <= 34, `${e.id}: ${words} words`);
  }
});
