import type * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Model loading. Each URL is fetched once. The studio loads its three models
 * (John, the deck and the lettering) as it starts; the chapters' props are
 * built in code. The models are meshopt-compressed by
 * scripts/optimize-models.mjs (`npm run models`), which also derives the low
 * tier's lighter John.
 */
let loader: GLTFLoader | null = null;
const cache = new Map<string, Promise<GLTF>>();

function getLoader() {
  if (!loader) {
    loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader;
}

export const MODELS = {
  john: '/models/studio/john.glb',
  /** John with fewer triangles (104k of 147k), for the low tier; npm run models derives it from john.glb */
  johnLow: '/models/studio/john-lo.glb',
  deck: '/models/studio/deck.glb',
  letters: '/models/studio/letters.glb',
} as const;

export function loadModel(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = getLoader().loadAsync(url);
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

export function findNode<T extends THREE.Object3D = THREE.Object3D>(root: THREE.Object3D, name: string): T {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`[studio] node "${name}" missing`);
  return o as T;
}
