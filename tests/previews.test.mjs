import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ENTRIES } from '../src/content/stops.ts';
import { EMAIL, WAYS } from '../src/content/mail.ts';
import { PHOTO, PREVIEWS, previewOf } from '../src/content/previews.ts';
import { SOCIALS } from '../src/content/site.ts';

const file = (src) => path.join('public', src);

test('every link that leaves the site shows what is there first', () => {
  const used = new Set(SOCIALS.map((s) => s.key));
  for (const e of ENTRIES) {
    for (const l of e.links ?? []) {
      assert.ok(l.preview, `${e.id}: ${l.label} has no preview`);
      assert.ok(previewOf(l.preview), `${e.id}: ${l.preview} is unknown`);
      used.add(l.preview);
    }
  }
  assert.deepEqual([...used].sort(), Object.keys(PREVIEWS).sort(), 'and none is left over');
});

test('every preview has something to show, and its picture exists', () => {
  for (const [key, p] of Object.entries(PREVIEWS)) {
    assert.ok(p.repo || p.shot || p.card, key);
    const src = p.shot?.src ?? p.picture;
    if (!src) continue;
    assert.ok(fs.existsSync(file(src)), `${key}: ${src} is missing`);
    assert.ok(fs.statSync(file(src)).size < 90_000, `${key}: ${src} is heavy`);
  }
});

test('a repository card belongs to the repository its link opens', () => {
  for (const e of ENTRIES) {
    for (const l of e.links ?? []) {
      const repo = previewOf(l.preview ?? '')?.repo;
      assert.equal(!!repo, l.href.startsWith('https://github.com/'), l.href);
      if (!repo) continue;
      assert.equal(l.href, `https://github.com/${repo.owner}/${repo.name}`);
      const shares = repo.langs.map(([, n]) => n);
      assert.deepEqual(shares, [...shares].sort((a, b) => b - a));
      assert.ok(shares.reduce((a, b) => a + b) <= 100);
    }
  }
});

test('an unknown name shows nothing', () => {
  assert.equal(previewOf('nothing'), null);
  assert.equal(previewOf(''), null);
});

test('the back of the postcard only ever opens an empty message to the address', () => {
  assert.equal(`mailto:${EMAIL}`, SOCIALS.find((s) => s.key === 'email').href);
  assert.deepEqual(WAYS.map((w) => w.label), ['Gmail', 'Outlook', 'Default mail app']);
  for (const w of WAYS) {
    const url = new URL(w.href);
    if (w.id === 'app') {
      assert.equal(w.href, `mailto:${EMAIL}`, 'and nothing after it');
      continue;
    }
    assert.equal(url.protocol, 'https:');
    assert.equal(url.searchParams.get('to'), EMAIL, w.label);
    for (const more of ['su', 'subject', 'body', 'cc', 'bcc']) assert.equal(url.searchParams.get(more), null, `${w.label} fills in ${more}`);
  }
  assert.equal(new URL(WAYS[0].href).hostname, 'mail.google.com');
  assert.equal(new URL(WAYS[1].href).hostname, 'outlook.office.com');
});

test('every link to the address on the site can turn up the postcard', () => {
  const dir = 'src/components/site';
  const from = fs.readdirSync(dir).filter((f) => /SOCIALS\.map|SPOTS\.map/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.deepEqual(from.sort(), ['Panel.tsx', 'Receipt.tsx', 'Timeline.tsx', 'TopBar.tsx']);
  for (const f of from) assert.match(fs.readFileSync(path.join(dir, f), 'utf8'), /'email' \? \{ 'aria-haspopup': 'dialog'/, `${f} says what a press does`);
});

test('the place for the photograph is empty or holds a small square one', async () => {
  if (!fs.existsSync(file(PHOTO))) return;
  const { default: sharp } = await import('sharp');
  const { width, height } = await sharp(file(PHOTO)).metadata();
  assert.equal(width, height);
  assert.ok(fs.statSync(file(PHOTO)).size < 40_000);
});
