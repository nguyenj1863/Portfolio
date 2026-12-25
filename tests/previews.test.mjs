import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ENTRIES } from '../src/content/stops.ts';
import { PREVIEWS, previewOf } from '../src/content/previews.ts';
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
