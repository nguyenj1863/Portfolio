import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { glyphsFrom, type GlyphSet } from './letters';

/**
 * Model loading for the stage. Each file is fetched once and shared: scenes
 * clone what they take, so a model can serve two scenes (the matcha set is the
 * homepage and the contact scene).
 */

const cache = new Map<string, Promise<GLTF>>();
let loader: GLTFLoader | null = null;

export function loadGLB(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    p = loader.loadAsync(url);
    // a failed request may be retried later (a flaky connection should not break the page for good)
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

let glyphs: Promise<GlyphSet> | null = null;

export function loadGlyphs(): Promise<GlyphSet> {
  glyphs ??= loadGLB('/models/stage/letters.glb').then((g) => glyphsFrom(g.scene));
  glyphs.catch(() => (glyphs = null));
  return glyphs;
}
