/**
 * Packs the stage's models for the site, after Blender has exported them
 * (assets-src/blender/stage/build_*.py write public/models/stage/<name>.glb).
 *
 *   npm run models               # every new export: <name>.glb becomes <name>.glb.gz
 *   npm run models -- letters    # the lettering again, after a stop's word or its setting (titles.ts) has changed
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
 * The lettering comes in three cuts, and each has a file of the whole alphabet
 * beside the Blender scripts. Visitors get the letters that the stops' words
 * are made of, without the colours and texture coordinates that no letter's
 * material reads, with the outline each of them is spaced by
 * (src/lib/stage/kern.ts) and the hull it collides with (sheet.ts).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ENTRIES } from '../src/content/stops.ts';
import { titleOf } from '../src/lib/stage/titles.ts';

const DIR = path.resolve('public/models/stage');
const CUTS = ['narrow', 'mid', 'wide'];
const alphabet = (cut) => path.resolve(`assets-src/blender/stage/letters-${cut}.glb.gz`);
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

/**
 * How far a glyph stays behind its own left and right edge, in bands from the
 * foot up to the cap height (what is round or bevelled goes a little beyond
 * those, and counts with the first and the last). A band without ink (above and below a dash) counts
 * as a little way back, or a dash would slide all the way over an L's foot.
 */
function outline(node, bands = 16, nothing = 0.12) {
  const { advance } = node.getExtras();
  const lo = Array(bands).fill(Infinity), hi = Array(bands).fill(-Infinity);
  for (const p of node.getMesh().listPrimitives()) {
    const at = p.getAttribute('POSITION').getArray(), idx = p.getIndices().getArray();
    for (let t = 0; t < idx.length; t += 3) {
      const tri = [0, 1, 2].map((k) => [at[idx[t + k] * 3], at[idx[t + k] * 3 + 1]]);
      const ys = tri.map((q) => q[1]);
      const from = Math.max(0, Math.floor(Math.min(...ys) * bands)), to = Math.min(bands - 1, Math.floor(Math.max(...ys) * bands));
      for (let b = from; b <= to; b++) {
        const y0 = b ? b / bands : -9, y1 = b < bands - 1 ? (b + 1) / bands : 9;
        const see = (x) => ((lo[b] = Math.min(lo[b], x)), (hi[b] = Math.max(hi[b], x)));
        tri.forEach(([x, y], k) => {
          const [u, v] = tri[(k + 1) % 3];
          if (y >= y0 && y <= y1) see(x);
          for (const e of [y0, y1]) if ((y < e && v > e) || (y > e && v < e)) see(x + ((u - x) * (e - y)) / (v - y));
        });
      }
    }
  }
  const round = (v) => Math.round(Math.max(0, v) * 1000) / 1000;
  return { left: lo.map((x) => (x === Infinity ? nothing : round(x))), right: hi.map((x) => (x === -Infinity ? nothing : round(advance - x))) };
}

/** the convex outline of a glyph seen from the front, counter-clockwise, in no more than `most` corners */
function hull(node, most = 8) {
  const pts = [];
  for (const p of node.getMesh().listPrimitives()) {
    const at = p.getAttribute('POSITION').getArray();
    for (let i = 0; i < at.length; i += 3) pts.push([at[i], at[i + 1]]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 1e-9) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const h = [...half(pts), ...half([...pts].reverse())];
  // the corner whose going changes the shape least goes first
  while (h.length > most) {
    let least = Infinity, at = 0;
    h.forEach((p, i) => {
      const a = turn(h[(i + h.length - 1) % h.length], p, h[(i + 1) % h.length]);
      if (a < least) [least, at] = [a, i];
    });
    h.splice(at, 1);
  }
  return h.flat().map((v) => Math.round(v * 1000) / 1000);
}

/** the letters the stops' words need, out of the whole alphabet */
async function letters(cut) {
  const doc = await io.readBinary(new Uint8Array(gunzipSync(fs.readFileSync(alphabet(cut)))));
  const used = new Set(ENTRIES.filter((e) => titleOf(e.word).cut === cut).flatMap((e) => [...e.word.toUpperCase()]).filter((c) => c !== ' '));
  const have = new Set();
  for (const n of doc.getRoot().listNodes()) {
    const c = n.getExtras().char;
    if (used.has(c)) {
      have.add(c);
      n.setExtras({ ...n.getExtras(), ...outline(n), hull: hull(n) });
      continue;
    }
    for (const p of n.getMesh().listPrimitives()) p.dispose();
    n.getMesh().dispose();
    n.dispose();
  }
  for (const c of used) if (!have.has(c)) throw new Error(`the alphabet has no "${c}" (add it to CHARS in build_letters.py)`);
  sweep(doc);
  const out = path.join(DIR, `letters-${cut}.glb.gz`);
  await write(doc, out);
  console.log(`letters-${cut}: ${[...used].sort().join('')}, ${kb(out)}`);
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
  const cut = CUTS.find((c) => name === `letters-${c}`);
  if (cut) for (const p of primitives(doc)) for (const k of ['COLOR_0', 'TEXCOORD_0']) p.setAttribute(k, null);
  await pack(doc);
  const to = cut ? alphabet(cut) : path.join(DIR, `${name}.glb.gz`);
  await write(doc, to);
  fs.rmSync(from);
  console.log(`${name}: ${before} -> ${kb(to)}`);
}
for (const cut of CUTS) if (fresh.includes(`letters-${cut}`) || wanted.includes('letters')) await letters(cut);
if (!fresh.length && !wanted.includes('letters')) console.log('nothing new to pack');
