import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COLOURS, GREEN_ON, HAPPENED, NOT_YET, OWN_COLOURS, SITE, STUDIES, VERSIONS } from '../src/content/studies.ts';
import { ENTRIES, STUDIED } from '../src/content/stops.ts';
import { ENV, PALETTE, TECH_ACTIVE } from '../src/lib/stage/palette.ts';
import { LASTS, body, judge } from '../src/lib/study/jump.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const PAGES = fs
  .readdirSync(path.join(ROOT, 'src/components/study'))
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => [f, fs.readFileSync(path.join(ROOT, 'src/components/study', f), 'utf8')]);
const words = (t) => t.split(/\s+/).length;
const sentences = (t) => t.split(/(?<=[.?!])\s/).length;
const all = (s) => [s.problem, s.built, ...s.decisions.flatMap((d) => [d.what, d.why]), ...s.detail.flatMap((n) => (typeof n === 'string' ? [n] : [n.what, n.why])), ...s.results.map((r) => r.join(': '))];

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
  const text = PAGES.filter(([f]) => f === 'Shot.tsx' || f === 'Site.tsx').map(([, t]) => t).join('');
  const shots = [...text.matchAll(/src(?:=\{|: )`\$\{DIR\}([\w-]+\.webp)`\}?,?\s*w(?:=\{|: )(\d+)\}?,?\s*h(?:=\{|: )(\d+)/g)];
  assert.equal(shots.length, 4 + GREEN_ON.length + OWN_COLOURS.length + VERSIONS.length);
  const dir = path.join(ROOT, 'public/images/studies');
  for (const [, file, w, h] of shots) {
    const m = await sharp(path.join(dir, file)).metadata();
    assert.deepEqual([m.width, m.height], [+w, +h], file);
  }
  // and nothing else is served from there
  assert.deepEqual(fs.readdirSync(dir).sort(), shots.map((s) => s[1]).sort());
});

test('every case study of a project says the same things in the same order, and can be skimmed', () => {
  assert.deepEqual([...Object.keys(STUDIES), 'process'], STUDIED.map((e) => e.id));
  for (const e of STUDIED) {
    const s = STUDIES[e.id];
    if (!s) continue;
    // what it is, in a sentence or two, then who, when and where, and the strongest result
    assert.ok(sentences(e.study.lead) <= 2, e.id);
    assert.ok(words(e.study.lead) <= 25, e.id);
    assert.equal(e.study.by.length, 3, e.id);
    assert.ok(e.study.best.value.length <= 11 && words(e.study.best.says) <= 14, e.id);
    assert.ok(sentences(s.problem) <= 4 && words(s.problem) <= 45, `${e.id}: the problem, ${words(s.problem)} words`);
    assert.ok(words(s.built) <= 55, `${e.id}: what was built, ${words(s.built)} words`);
    assert.ok(s.decisions.length >= 2 && s.decisions.length <= 3, e.id);
    for (const d of s.decisions) assert.ok(words(d.what) <= 9 && words(d.why) <= 50, `${e.id}: ${d.what}`);
    assert.ok(s.detail.length >= 2 && s.detail.length <= 5, e.id);
    assert.ok(s.results.length >= 2 && s.results.length <= 4, e.id);
    const shown = all({ ...s, detail: [] }).reduce((n, t) => n + words(t), 0);
    assert.ok(shown <= 260, `${e.id}: ${shown} words without the technical detail`);
  }
});

test('the one about this site goes through its design first, and how it is built comes last', () => {
  assert.deepEqual(
    SITE.map((c) => c.title),
    ['Finding a visual identity', 'Using colour to guide attention', 'Making it personal', 'Designing for curiosity', 'How the design changed', 'How it is made'],
  );
  assert.deepEqual(SITE.map((c) => c.shows).filter(Boolean), ['shade', 'colour', 'versions']);
  let shown = 0;
  for (const c of SITE) {
    for (const p of c.points ?? []) assert.ok(words(p.what) <= 9 && words(p.why) <= 42, `${c.title}: ${p.what}, ${words(p.why)} words`);
    shown += [c.title, ...c.says, ...(c.points ?? []).flatMap((p) => [p.what, p.why])].reduce((n, t) => n + words(t), 0);
    assert.equal(!!c.detail, c === SITE.at(-1), 'only the last one has technical detail');
  }
  for (const v of VERSIONS) {
    assert.ok(words(v.what) <= 6 && words(v.why) <= 30, v.what);
    shown += words(v.what) + words(v.why);
  }
  assert.ok(shown <= 940, `${shown} words`);
});

test('what the site says about itself is so', () => {
  const said = SITE.flatMap((c) => [...c.says, ...(c.points ?? []).map((p) => p.why), ...(c.detail ?? [])]).join(' ');
  const entry = STUDIED.find((e) => e.id === 'process');
  // thirteen of them, each with a page and a scene of its own
  assert.equal(ENTRIES.length, 13);
  assert.equal(new Set(ENTRIES.map((e) => e.scene)).size, 13);
  assert.equal(entry.study.best.value, '13');
  // the four colours are the ones it is made of, and white can be read on the green
  assert.deepEqual(COLOURS.map((c) => c.hex), [PALETTE.nearBlack, PALETTE.offWhite, ENV.dark.letterSide, TECH_ACTIVE]);
  const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  assert.match(said, /white text can be read on it/);
  assert.ok(1.05 / (light(TECH_ACTIVE) + 0.05) > 4.5);
  // no physics engine
  assert.match(said, /no physics engine to download/);
  const { dependencies } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(!Object.keys(dependencies).some((d) => /cannon|rapier|ammo|matter|planck|oimo|physx|box2d/i.test(d)));
  // what a pointer finds: the nearest, and the sculpture as a whole only when there is nothing else
  assert.match(said, /the nearest thing it meets answers: a letter, a technology piece or a part of the sculpture/);
  const stage = fs.readFileSync(path.join(ROOT, 'src/lib/stage/stage.ts'), 'utf8');
  const find = stage.slice(stage.indexOf('private find('), stage.indexOf('private letterTarget('));
  assert.match(find, /l\.distance <= hit\.distance\)\) return this\.letterTarget[^]*return this\.partTarget[^]*return this\.labelTarget[^]*ray\.intersectObjects\(\[this\.plate\.mesh, c\.hull\]/);
  // what has no job of its own sends a ripple through all of it
  assert.match(said, /a ripple runs through the sculpture from the point you touched/);
  assert.match(find, /click: \(\) => this\.touch\(c\)/);
  assert.match(stage, /if \(!part\.click \|\| part\.rings\) this\.touch\(c\)/);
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
