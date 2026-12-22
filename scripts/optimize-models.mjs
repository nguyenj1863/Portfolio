/**
 * Compresses the stage's models in place, after Blender has exported them
 * (assets-src/blender/stage/build_*.py write public/models/stage/*.glb).
 *
 *   npm run models               # every model in public/models/stage
 *   npm run models -- matcha     # some of them
 *
 * Exact where the code depends on exact values. Positions and every node
 * transform are left alone: the lettering reuses each glyph's geometry
 * without its node, and moving parts pivot on their nodes, so the usual
 * position quantization (which folds a scale and offset into the node) would
 * break both. The script refuses to write if a node moved. Node extras (a
 * jug's spout, a pivot) survive untouched.
 *
 * What changes: vertices are reordered for locality; positions are rounded to
 * 1/16384 m, which leaves zeroes for the compressor (0.06 mm; coincident
 * vertices stay coincident); normals become 8-bit octahedral (meshopt's
 * filter); the baked colours (occlusion in red, the painted tone in green)
 * become 8-bit; and every buffer is meshopt-compressed.
 * The loader decodes EXT_meshopt_compression (src/lib/stage/assets.ts). A
 * model that is already compressed is skipped, so running this twice changes
 * nothing.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve('public/models/stage');

const wanted = process.argv.slice(2);
const files = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.glb'))
  .filter((f) => !wanted.length || wanted.includes(path.basename(f, '.glb')));

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// node names, transforms, meshes and extras, to prove nothing the code relies on has moved
const layout = (doc) =>
  JSON.stringify(
    doc
      .getRoot()
      .listNodes()
      .map((n) => [n.getName(), n.getTranslation(), n.getRotation(), n.getScale(), n.getMesh()?.getName() ?? null, n.getExtras()]),
  );

const compressed = (doc) => doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression');

for (const file of files) {
  const full = path.join(DIR, file);
  const before = fs.statSync(full).size;
  const doc = await io.read(full);
  if (compressed(doc)) {
    console.log(`${file}: already compressed (${Math.round(before / 1024)} KB), skipped`);
    continue;
  }
  const was = layout(doc);
  if (file !== 'letters.glb')
    for (const m of doc.getRoot().listMeshes())
      for (const p of m.listPrimitives()) {
        const a = p.getAttribute('POSITION').getArray();
        for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * 16384) / 16384;
      }
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    // normals are left as floats here: the encoder's octahedral filter packs them into 8 bits
    quantize({ pattern: /^COLOR_0$/, patternTargets: /^$/, quantizeColor: 8, cleanup: false }),
  );
  if (layout(doc) !== was) throw new Error(`${file}: a node, its transform or its mesh changed; nothing written`);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(full, doc);
  console.log(`${file}: ${Math.round(before / 1024)} KB -> ${Math.round(fs.statSync(full).size / 1024)} KB`);
}
