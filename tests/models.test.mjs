import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { LATER, LETTERS, MODELS, modelUrl } from '../src/lib/stage/models.ts';
import config from '../next.config.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCENES = path.join(ROOT, 'src/lib/stage/scenes');
const code = (f) => fs.readFileSync(path.join(SCENES, `${f}.ts`), 'utf8');

/** the JSON part of a packed model */
function read(name) {
  const file = path.join(ROOT, 'public', modelUrl(name));
  const glb = gunzipSync(fs.readFileSync(file));
  return { size: fs.statSync(file).size, json: JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) };
}

/** a scene and what it borrows from its neighbours, and they from theirs */
function loads(file) {
  const parts = new Set([file]);
  for (const f of parts) for (const [, next] of code(f).matchAll(/from '\.\/([\w.]+?)(?:\.ts)?'/g)) if (fs.existsSync(path.join(SCENES, `${next}.ts`))) parts.add(next);
  const text = [...parts].map(code).join('\n');
  return [...new Set([...text.matchAll(/(?:Kit\.load\((?:this\.)?ctx,\s*|loadGLB\()'(\w+)'/g)].map((m) => m[1]))].sort();
}

test('the list of models says what each scene really loads', () => {
  const index = code('index');
  for (const [scene, models] of Object.entries(MODELS)) {
    const file = index.match(new RegExp(`${scene}: \\(ctx\\) => import\\('\\./(\\w+)'\\)`))?.[1];
    assert.ok(file, `${scene} has a scene of its own`);
    assert.deepEqual(loads(file), [...models, ...(LATER[scene] ?? [])].sort(), scene);
  }
});

test('the opening is there soon: it is made of nothing that the homepage does not need anyway', () => {
  const own = [...code('../opening').matchAll(/Kit\.load\((?:this\.)?ctx,\s*'(\w+)'/g)].map((m) => m[1]);
  assert.ok(own.length);
  for (const name of own) assert.ok(MODELS.home.includes(name), name);
  const first = [LETTERS, ...MODELS.home].reduce((sum, n) => sum + read(n).size, 0);
  assert.ok(first < 780 * 1024, `the first visit fetches ${Math.round(first / 1024)} KB of models`);
});

test('every model is packed, and small', () => {
  const dir = path.join(ROOT, 'public/models/stage');
  const names = new Set([LETTERS, ...Object.values(MODELS).flat(), ...Object.values(LATER).flat()]);
  assert.deepEqual(fs.readdirSync(dir).sort(), [...names].map((n) => `${n}.glb.gz`).sort(), 'npm run models packs what Blender exports');
  let sum = 0;
  for (const n of names) {
    const { size, json } = read(n);
    sum += size;
    assert.ok(json.extensionsRequired?.includes('EXT_meshopt_compression'), n);
    // data that no mesh uses is still downloaded
    const used = new Set(json.meshes.flatMap((m) => m.primitives.flatMap((p) => [p.indices, ...Object.values(p.attributes)])));
    assert.equal(used.size, json.accessors.length, `${n} carries data that nothing uses`);
  }
  // (a visitor who goes to every section fetches them one after the other, ahead of time)
  assert.ok(sum < 2.9 * 1024 * 1024, `all models together: ${Math.round(sum / 1024)} KB`);
});

test('the server says that the models are gzipped', async () => {
  // browsers don't believe it of a file that is served as an archive
  const rule = (await config.headers()).find((r) => r.source === modelUrl(':name'));
  const said = Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
  assert.deepEqual(said, { 'Content-Encoding': 'gzip', 'Content-Type': 'model/gltf-binary' });
});

test('every look a model asks for exists', () => {
  // a part with an unknown look would just stay invisible
  const kit = code('kit');
  const shared = new Set([...kit.slice(kit.indexOf('const LOOKS'), kit.indexOf('const UNSEEN')).matchAll(/^  (\w+): \{ as: '/gm)].map((m) => m[1]));
  assert.ok(shared.size > 10);
  for (const [scene, models] of Object.entries(MODELS)) {
    const file = code('index').match(new RegExp(`${scene}: \\(ctx\\) => import\\('\\./(\\w+)'\\)`))[1];
    // (a scene of several files names the looks where it loads the model)
    const files = [file, ...[...code(file).matchAll(/from '\.\/([\w.]+?)(?:\.ts)?'/g)].map((m) => m[1])].filter((f) => f !== 'kit');
    const own = new Set([...files.map(code).join('').matchAll(/'@(\w+)': /g)].map((m) => m[1]));
    for (const name of models)
      for (const node of read(name).json.nodes) {
        const look = node.extras?.look;
        assert.ok(!look || shared.has(look) || own.has(look), `${name}: ${node.name} wants to look like "${look}"`);
      }
  }
});
