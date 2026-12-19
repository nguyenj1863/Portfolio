/**
 * Compresses the studio's models in place, after Blender has exported them
 * (assets-src/blender/studio/build_*.py write public/models/studio/*.glb),
 * and derives the lighter John the low tier loads (john-lo.glb).
 *
 *   npm run models               # every model in public/models/studio
 *   npm run models -- john deck  # some of them
 *
 * Exact where the code depends on exact values. Positions, UVs, morph targets
 * and every node transform are left alone: the lettering reuses each glyph's
 * geometry without its node, and the deck's moving parts pivot on their nodes,
 * so the usual position quantization (which folds a scale and offset into the
 * node) would break both. The script refuses to write if a node moved.
 *
 * What changes: vertices are reordered for locality; normals become 8-bit
 * octahedral (meshopt's filter); the baked AO colours and skin weights become
 * 8-bit; and every buffer is meshopt-compressed. The loader already decodes
 * EXT_meshopt_compression (src/lib/studio/assets.ts). A model that is already
 * compressed is skipped, so running this twice changes nothing.
 *
 * john-lo.glb is John with some of his triangles thinned by meshoptimizer's
 * simplifier (index buffers only, then unused vertices dropped; skin, morph
 * targets and nodes stay as they are). Only parts that can move a little
 * without showing it are thinned. The face's parts (eyes, brows, mouth) are
 * small and carry the expressions. The hair's strands are tucked into the
 * scalp, and in some poses a forearm rests against the shirt: moving the hair,
 * an arm or the shirt by a millimetre lets a strand or an outline show through
 * the skin. It is rebuilt whenever john.glb is newer.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve('public/models/studio');
const LOW = 'john-lo.glb';
/**
 * The meshes john-lo.glb thins: the share of triangles to keep, and how far
 * (relative to the mesh's size) the simplified surface may stray; meshes not
 * listed are kept whole. The head is densely and smoothly tessellated: half
 * of it goes while its surface moves less than a tenth of a millimetre.
 */
const KEEP = { Head: [0.5, 0.0004], Pants: [0.4, 0.004], Shoes: [0.4, 0.004], Phones: [0.4, 0.004], Strap: [0.5, 0.004] };

const wanted = process.argv.slice(2);
const files = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.glb') && f !== LOW)
  .filter((f) => !wanted.length || wanted.includes(path.basename(f, '.glb')));

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// node names, transforms and meshes, to prove nothing the code relies on has moved
const layout = (doc) =>
  JSON.stringify(
    doc
      .getRoot()
      .listNodes()
      .map((n) => [n.getName(), n.getTranslation(), n.getRotation(), n.getScale(), n.getMesh()?.getName() ?? null, n.getSkin()?.getName() ?? null]),
  );

const compressed = (doc) => doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression');

async function compress(doc, name) {
  const was = layout(doc);
  // a compressed source is decoded on read; it is encoded again from scratch
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    // normals are left as floats here: the encoder's octahedral filter packs them into 8 bits
    quantize({ pattern: /^(COLOR_0|WEIGHTS_0)$/, patternTargets: /^$/, quantizeColor: 8, quantizeWeight: 8, cleanup: false }),
  );
  if (layout(doc) !== was) throw new Error(`${name}: a node, its transform or its mesh changed; nothing written`);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
}

const triangles = (meshes) => meshes.flatMap((m) => m.listPrimitives()).reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0);

for (const file of files) {
  const full = path.join(DIR, file);
  const before = fs.statSync(full).size;
  const doc = await io.read(full);
  if (compressed(doc)) {
    console.log(`${file}: already compressed (${Math.round(before / 1024)} KB), skipped`);
    continue;
  }
  await compress(doc, file);
  await io.write(full, doc);
  console.log(`${file}: ${Math.round(before / 1024)} KB -> ${Math.round(fs.statSync(full).size / 1024)} KB`);
}

const john = path.join(DIR, 'john.glb');
const low = path.join(DIR, LOW);
if ((!wanted.length || wanted.includes('john')) && fs.existsSync(john) && (!fs.existsSync(low) || fs.statSync(low).mtimeMs < fs.statSync(john).mtimeMs)) {
  const doc = await io.read(john);
  const meshes = doc.getRoot().listMeshes();
  const from = triangles(meshes);
  for (const mesh of meshes) {
    const name = mesh.getName().replace(/\.\d+$/, '');
    if (!KEEP[name]) continue;
    const [ratio, error] = KEEP[name];
    const was = triangles([mesh]);
    for (const prim of mesh.listPrimitives()) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error, lockBorder: false });
    console.log(`  ${name}: ${was} -> ${triangles([mesh])} triangles`);
  }
  await compress(doc, LOW);
  await io.write(low, doc);
  console.log(`${LOW}: ${from} -> ${triangles(doc.getRoot().listMeshes())} triangles, ${Math.round(fs.statSync(low).size / 1024)} KB`);
} else if (fs.existsSync(low)) console.log(`${LOW}: up to date`);
