import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { slugOf } from '../src/content/album-slug.ts';
import { SLOTS } from '../src/lib/stage/scenes/music.flight.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const list = read('src/content/albums.json');
const art = read('src/content/albums.art.json');
const HOW = 'run `npm run albums`';

test('every album has a name of its own, a cover on disk and the colours of its sleeve', () => {
  const seen = new Set();
  for (const a of list) {
    const slug = slugOf(a);
    assert.ok(slug && !seen.has(slug), `${a.title}: two albums would share the file name "${slug}"`);
    seen.add(slug);
    assert.ok(fs.existsSync(path.join(ROOT, 'assets-src/albums', `${slug}.webp`)), `${a.title} has no cover yet: ${HOW}`);
    assert.ok(art[slug]?.edge && art[slug].back && art[slug].ink, `${a.title} has no colours yet: ${HOW}`);
  }
});

test('every album says who made it and when, and can be opened somewhere', () => {
  for (const a of list) {
    assert.ok(a.title && a.artist && a.year > 1900, `${a.title}: artist or year missing`);
    assert.ok(/^[0-9A-Za-z]{22}$/.test(a.spotify ?? '') || a.cover, `${a.title}: neither a Spotify id nor a cover`);
  }
});

test('no cover is left over from an album that was taken off the list', () => {
  const slugs = new Set(list.map(slugOf));
  for (const f of fs.readdirSync(path.join(ROOT, 'assets-src/albums'))) assert.ok(slugs.has(f.replace(/\.webp$/, '')), `${f} belongs to no album`);
});

test('as many albums are featured as the crate has places, and the one that is out first is one of them', () => {
  const featured = list.filter((a) => a.featured);
  assert.equal(featured.length, SLOTS);
  assert.ok(featured.some((a) => a.title === 'After Hours'));
});
