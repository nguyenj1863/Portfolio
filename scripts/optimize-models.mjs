/**
 * Packs the stage's models for the site, after Blender has exported them
 * (assets-src/blender/stage/build_*.py write public/models/stage/<name>.glb).
 *
 *   npm run models               # every new export: <name>.glb becomes <name>.glb.gz
 *   npm run models -- letters    # the lettering again, after a stop's word has changed
 *
 * Exact where the code depends on exact values. Every node and its transform
 * is left alone: the lettering reuses each glyph's geometry without its node,
 * and moving parts pivot on their nodes, so the usual position quantization
 * (which folds a scale and offset into the node) would break both. The script
 * refuses to write if a node moved. Node extras (a jug's spout, a pivot)
 * survive untouched.
 *
 * What changes: vertices are reordered for locality; positions are rounded to
 * 1/16384 m, which leaves zeroes for the compressor (0.06 mm; coincident
 * vertices stay coincident); normals become 8-bit octahedral (meshopt's
 * filter); the baked colours (occlusion in red, the painted tone in green)
 * become 8-bit; every buffer is meshopt-compressed; and the file is gzipped,
 * which halves it once more. That last step belongs here and not to the server:
 * hosts compress text on the way, not this type (it is not on Vercel's list).
 * src/lib/stage/assets.ts undoes both.
 *
 * The lettering has a file of the whole alphabet beside the Blender scripts.
 * Visitors get the letters that the stops' words are made of, without the
 * colours and texture coordinates that no letter's material reads.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ENTRIES } from '../src/content/stops.ts';

const DIR = path.resolve('public/models/stage');
const ALPHABET = path.resolve('assets-src/blender/stage/letters.glb.gz');
const GRID = 16384;

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const kb = (file) => `${Math.round(fs.statSync(file).size / 1024)} KB`;
const primitives = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());

// node names, transforms, meshes and extras, to prove nothing the code relies on has moved
const layout = (doc) =>
  JSON.stringify(
    doc
      .getRoot()
      .listNodes()
      .map((n) => [n.getName(), n.getTranslation(), n.getRotation(), n.getScale(), n.getMesh()?.getName() ?? null, n.getExtras()]),
  );

/** data that no mesh uses any more would still be written, and downloaded */
function sweep(doc) {
  for (const a of doc.getRoot().listAccessors()) if (a.listParents().every((p) => p === doc.getRoot())) a.dispose();
}

async function pack(doc) {
  const was = layout(doc);
  for (const p of primitives(doc)) {
    const a = p.getAttribute('POSITION').getArray();
    for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * GRID) / GRID;
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  // normals are left as floats here: the encoder's octahedral filter packs them into 8 bits
  await doc.transform(quantize({ pattern: /^COLOR_0$/, patternTargets: /^$/, quantizeColor: 8, cleanup: false }));
  sweep(doc);
  if (layout(doc) !== was) throw new Error('a node, its transform or its mesh changed; nothing written');
}

async function write(doc, file) {
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  fs.writeFileSync(file, gzipSync(await io.writeBinary(doc), { level: 9, memLevel: 9 }));
}

/** the letters the stops' words need, out of the whole alphabet */
async function letters() {
  const doc = await io.readBinary(new Uint8Array(gunzipSync(fs.readFileSync(ALPHABET))));
  const used = new Set(ENTRIES.flatMap((e) => [...e.word.toUpperCase()]).filter((c) => c !== ' '));
  const have = new Set();
  for (const n of doc.getRoot().listNodes()) {
    const c = n.getExtras().char;
    if (used.has(c)) {
      have.add(c);
      continue;
    }
    for (const p of n.getMesh().listPrimitives()) p.dispose();
    n.getMesh().dispose();
    n.dispose();
  }
  for (const c of used) if (!have.has(c)) throw new Error(`the alphabet has no "${c}" (add it to CHARS in build_letters.py)`);
  sweep(doc);
  const out = path.join(DIR, 'letters.glb.gz');
  await write(doc, out);
  console.log(`letters: ${[...used].sort().join('')}, ${kb(out)}`);
}

const wanted = process.argv.slice(2);
const fresh = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.glb'))
  .map((f) => path.basename(f, '.glb'))
  .filter((n) => !wanted.length || wanted.includes(n));

for (const name of fresh) {
  const from = path.join(DIR, `${name}.glb`), before = kb(from);
  const doc = await io.read(from);
  if (name === 'letters') for (const p of primitives(doc)) for (const k of ['COLOR_0', 'TEXCOORD_0']) p.setAttribute(k, null);
  await pack(doc);
  const to = name === 'letters' ? ALPHABET : path.join(DIR, `${name}.glb.gz`);
  await write(doc, to);
  fs.rmSync(from);
  console.log(`${name}: ${before} -> ${kb(to)}`);
}
if (fresh.includes('letters') || wanted.includes('letters')) await letters();
if (!fresh.length && !wanted.includes('letters')) console.log('nothing new to pack');
