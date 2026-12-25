import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ENTRIES, STOPS } from '../src/content/stops.ts';
import { PREVIEW_KEYS, previewOf } from '../src/content/previews.ts';

const file = (src) => path.join('public', src);

test('every link that leaves the site for a project shows what is there first', () => {
  for (const e of ENTRIES) {
    for (const l of e.links ?? []) {
      assert.ok(l.preview, `${e.id}: ${l.label} has no preview`);
      assert.ok(previewOf(l.preview), `${e.id}: ${l.preview} is unknown`);
    }
  }
});

test('every preview has something to show, and its pictures exist', () => {
  for (const key of PREVIEW_KEYS) {
    const p = previewOf(key);
    assert.ok(p && (p.repo || p.shots?.length), key);
    for (const s of p.shots ?? []) {
      assert.ok(fs.existsSync(file(s.src)), `${key}: ${s.src} is missing`);
      assert.ok(fs.statSync(file(s.src)).size < 90_000, `${key}: ${s.src} is heavy`);
      if (s.clip) assert.ok(fs.statSync(file(s.clip)).size < 250_000, `${key}: ${s.clip} is heavy`);
    }
  }
});

test('a stop with several entries shows all of them, by name', () => {
  for (const s of STOPS) {
    const p = previewOf(`stop:${s.id}`);
    assert.equal(p.shots.length, s.entries.length);
    if (s.entries.length > 1) assert.deepEqual(p.shots.map((x) => x.name), s.entries.map((e) => e.tab));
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
  assert.equal(previewOf('entry:nowhere'), null);
  assert.equal(previewOf(''), null);
});
