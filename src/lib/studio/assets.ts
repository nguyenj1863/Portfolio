import type * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Model loading. Each URL is fetched once; scenes ask for what they need when
 * they are about to appear (the director prefetches the next chapter), so
 * the homepage never waits on a model it doesn't show. The models are
 * meshopt-compressed by scripts/optimize-models.mjs (`npm run models`).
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

export function prefetch(url: string) {
  void loadModel(url).catch(() => undefined);
}

export function findNode<T extends THREE.Object3D = THREE.Object3D>(root: THREE.Object3D, name: string): T {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`[studio] node "${name}" missing`);
  return o as T;
}
