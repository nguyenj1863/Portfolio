import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { glyphsFrom, type GlyphSet } from './letters';
import { lettersOf, modelFile } from './models';
import type { Cut } from './titles.ts';

/**
 * Model loading for the stage. Each file is fetched once and shared: scenes
 * clone what they take, so a model can serve several (the dessert stands on the
 * homepage, at Contact and, half of it, at This Website).
 */

const cache = new Map<string, Promise<GLTF>>();
let loader: GLTFLoader | null = null;

/**
 * The models are gzipped by scripts/optimize-models.mjs, because hosts don't
 * compress this type on the way. The server says so (next.config.mjs), and the
 * browser has unpacked them before they get here. From a host that doesn't
 * pass that on they arrive as they are and are unpacked here; a browser from
 * before 2023 is given the code for it.
 */
async function unpack(file: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(file, 0, 2);
  // (how a gzipped file begins)
  if (a !== 0x1f || b !== 0x8b) return file;
  if ('DecompressionStream' in window) return new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
  return gunzipSync(new Uint8Array(file)).buffer as ArrayBuffer;
}

export function loadGLB(name: string): Promise<GLTF> {
  let p = cache.get(name);
  if (!p) {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    p = modelFile(name)
      .then(unpack)
      .then((b) => loader!.parseAsync(b, ''));
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p;
}

const glyphs = new Map<Cut, Promise<GlyphSet>>();

export function loadGlyphs(cut: Cut): Promise<GlyphSet> {
  let p = glyphs.get(cut);
  if (!p) {
    p = loadGLB(lettersOf(cut)).then((g) => glyphsFrom(g.scene));
    p.catch(() => glyphs.delete(cut));
    glyphs.set(cut, p);
  }
  return p;
}
