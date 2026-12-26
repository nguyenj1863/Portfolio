import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HAPPENED, NOT_YET, STUDIES } from '../src/content/studies.ts';
import { ENTRIES, STUDIED } from '../src/content/stops.ts';
import { WHEN } from '../src/lib/stage/opening.times.ts';
import { LASTS, body, judge } from '../src/lib/study/jump.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const PAGES = fs
  .readdirSync(path.join(ROOT, 'src/components/study'))
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => [f, fs.readFileSync(path.join(ROOT, 'src/components/study', f), 'utf8')]);
const words = (t) => t.split(/\s+/).length;
const sentences = (t) => t.split(/(?<=[.?!])\s/).length;
const all = (s) => [s.problem, s.built, ...[...s.decisions, ...(s.made ?? [])].flatMap((d) => [d.what, d.why]), ...s.detail.flatMap((n) => (typeof n === 'string' ? [n] : [n.what, n.why])), ...s.results.map((r) => r.join(': '))];

// a picture that was a link to its own file took the whole window with it: back in the browser started the site over
test('pictures in a case study are only pictures', () => {
  for (const [f, text] of PAGES) {
    assert.ok(!/<a[\s>]/.test(text), `a link in ${f}: the links of a study are at its end (CaseStudy.tsx)`);
    assert.ok(!/<button[^>]*>\s*(\{\/\*[^}]*\*\/\}\s*)?<img/.test(text), `a picture inside a button in ${f}`);
    for (const [img] of text.matchAll(/<img[\s\S]*?\/>/g)) assert.ok(!/onClick|onKey|tabIndex|role=/.test(img), `a picture that does something in ${f}`);
    assert.ok(!/lightbox|fullscreen|enlarge|zoom/i.test(text), `something that enlarges in ${f}`);
  }
  for (const f of ['study.css', 'globals.css']) assert.ok(!/cursor:\s*zoom/.test(fs.readFileSync(path.join(ROOT, 'src/styles', f), 'utf8')), `a zoom cursor in ${f}`);
});

test('the pictures of a case study are there, at the size the page is told', async () => {
  const { default: sharp } = await import('sharp');
  const text = PAGES.find(([f]) => f === 'Shot.tsx')[1];
  const shots = [...text.matchAll(/src(?:=\{|: )`\$\{DIR\}([\w-]+\.webp)`\}?,?\s*w(?:=\{|: )(\d+)\}?,?\s*h(?:=\{|: )(\d+)/g)];
  assert.equal(shots.length, 4);
  const dir = path.join(ROOT, 'public/images/studies');
  for (const [, file, w, h] of shots) {
    const m = await sharp(path.join(dir, file)).metadata();
    assert.deepEqual([m.width, m.height], [+w, +h], file);
  }
  // and nothing else is served from there
  assert.deepEqual(fs.readdirSync(dir).sort(), shots.map((s) => s[1]).sort());
});

test('every case study says the same things in the same order, and can be skimmed', () => {
  assert.deepEqual(Object.keys(STUDIES), STUDIED.map((e) => e.id));
  for (const e of STUDIED) {
    const s = STUDIES[e.id];
    // what it is, in a sentence or two, then who, when and where, and the strongest result
    assert.ok(sentences(e.study.lead) <= 2, e.id);
    assert.ok(words(e.study.lead) <= 25, e.id);
    assert.equal(e.study.by.length, 3, e.id);
    assert.ok(e.study.best.value.length <= 11 && words(e.study.best.says) <= 14, e.id);
    assert.ok(sentences(s.problem) <= 4 && words(s.problem) <= 45, `${e.id}: the problem, ${words(s.problem)} words`);
    assert.ok(words(s.built) <= 55, `${e.id}: what was built, ${words(s.built)} words`);
    // (this site is the one that is about its own design: it says why it is this way, and then how it is made)
    const site = e.id === 'process';
    assert.equal(!!s.made, site, e.id);
    assert.ok(s.decisions.length >= 2 && s.decisions.length <= (site ? 5 : 3), e.id);
    for (const d of [...s.decisions, ...(s.made ?? [])]) assert.ok(words(d.what) <= 9 && words(d.why) <= 50, `${e.id}: ${d.what}`);
    assert.ok(s.detail.length >= 2 && s.detail.length <= 5, e.id);
    assert.ok(s.results.length >= 2 && s.results.length <= 4, e.id);
    const shown = all({ ...s, detail: [] }).reduce((n, t) => n + words(t), 0);
    assert.ok(shown <= (site ? 520 : 260), `${e.id}: ${shown} words without the technical detail`);
  }
});

test('what the site says about itself is so', () => {
  const s = STUDIES.process;
  const said = all(s).join(' ');
  const entry = STUDIED.find((e) => e.id === 'process');
  // thirteen of them, each with a page and a scene of its own
  assert.equal(ENTRIES.length, 13);
  assert.equal(new Set(ENTRIES.map((e) => e.scene)).size, 13);
  assert.equal(entry.study.best.value, '13');
  assert.match(s.built, /^Thirteen sculptures/);
  assert.match(s.results[0][1], /^Thirteen sculptures/);
  // the opening
  assert.match(said, /opening takes two and a half seconds/);
  assert.equal(WHEN.done, 2.5);
  // the models
  const dir = path.join(ROOT, 'public/models/stage');
  assert.match(said, /under 3 MB/);
  assert.ok(fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) < 3e6);
  // the mesh in the wireframe: the cream was found along the squares of a cube, and every fourth line of those is drawn
  const cuts = +fs.readFileSync(path.join(ROOT, 'assets-src/blender/stage/build_dessert.py'), 'utf8').match(/subdivide_edges\(bm, edges=bm\.edges\[:\], cuts=(\d+)/)[1];
  const drawn = +fs.readFileSync(path.join(ROOT, 'src/lib/stage/scenes/website.ts'), 'utf8').match(/g = atan\(q\) \* ([\d.]+)/)[1];
  assert.match(said, /every fourth line/);
  assert.ok(Math.abs((drawn * Math.PI) / 4 - (cuts + 1) / 2 / 4) < 0.001);
});

test('a result says what kind of result it is, and the kind is the right one', () => {
  const kinds = [...HAPPENED, ...NOT_YET];
  const of = (id, kind) => STUDIES[id].results.filter(([k]) => k === kind).map(([, what]) => what);
  for (const [id, s] of Object.entries(STUDIES)) for (const [kind] of s.results) assert.ok(kinds.includes(kind), `${id}: ${kind}`);
  // the saving is a projection of a proposal, the classifier behind it a prototype, the hours an estimate
  assert.match(of('kal', 'Projected').join(), /\$150,000 .*proposal/);
  assert.match(of('kal', 'Prototype').join(), /78% .*not been deployed/);
  assert.match(of('kal', 'Estimated').join(), /10 hours/);
  for (const [id, s] of Object.entries(STUDIES)) for (const text of all(s)) if (/150,000|78%/.test(text)) assert.ok(id === 'kal' && /^(Projected|Prototype): /.test(text), text);
  assert.match(of('aasha', 'Prototype').join(), /sample data, never with patients/);
  assert.match(of('chromaticity', 'Award').join(), /^3rd place/);
  for (const [id, s] of Object.entries(STUDIES)) assert.ok(!/2nd|second place/i.test(JSON.stringify(s)), id);
});

test('the last rule sees one jump in a jump and none in anything else; the first one is easily fooled', () => {
  const seen = (move) => {
    const { first, final } = judge(move);
    return [first.length, final.length];
  };
  assert.deepEqual(seen('jump'), [2, 1]);
  assert.deepEqual(seen('squat'), [1, 0]);
  assert.deepEqual(seen('toes'), [0, 0]);
  // and once it has been fooled it goes on for ever
  assert.equal(judge('squat').first[0][1], LASTS);
  // the real jump begins before the feet leave the ground and is over once the player stands
  const [[from, to]] = judge('jump').final;
  assert.ok(from > 0.7 && from < 1.1 && to > 1.5 && to < LASTS, `${from} to ${to}`);
});

test('the drawn player moves without leaps', () => {
  for (const move of ['jump', 'squat', 'toes']) {
    for (let t = 0; t < LASTS; t += 0.004) {
      const [a, b] = [body(move, t), body(move, t + 0.004)];
      assert.ok(Math.abs(a.hips - b.hips) < 0.0125, `${move}: hips at ${t}`);
      assert.ok(Math.abs(a.feet - b.feet) < 0.02, `${move}: feet at ${t}`);
      assert.ok(a.feet >= 0 && a.arms >= -1e-9 && a.arms <= 1);
    }
    assert.ok(Math.abs(body(move, LASTS).hips) < 1e-6 && Math.abs(body(move, LASTS).arms) < 1e-6, `${move} ends standing`);
  }
});
