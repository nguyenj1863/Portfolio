import type { SceneKey } from '@/content/stops';
import { titleOf, type Cut } from './titles.ts';

/**
 * The model files (public/models/stage) and the fetching of them. Apart from
 * the stage, because the page asks for its first scene's files while the
 * stage's own code is still on its way (components/site/Experience.tsx).
 */

/** what each scene is made of */
export const MODELS: Record<SceneKey, string[]> = {
  dessert: ['dessert', 'glass'],
  karbon: ['karbon'],
  kal: ['kal'],
  guelph: ['guelph'],
  codeninjas: ['codeninjas'],
  roblox: ['roblox'],
  studypet: ['studypet'],
  aasha: ['aasha'],
  chromaticity: ['chromaticity'],
  greenshift: ['greenshift'],
  website: ['dessert', 'website'],
  music: ['music'],
  contact: ['contact', 'glass', 'dessert'],
};

/** the letters of a cut (titles.ts) */
export const lettersOf = (cut: Cut) => `letters-${cut}`;

/** compressed by scripts/optimize-models.mjs, unpacked by assets.ts */
export const modelUrl = (name: string) => `/models/stage/${name}.glb.gz`;

const files = new Map<string, Promise<ArrayBuffer>>();

/** a model's file; whoever asks first fetches it */
export function modelFile(name: string, priority?: RequestPriority): Promise<ArrayBuffer> {
  let p = files.get(name);
  if (!p) {
    p = fetch(modelUrl(name), { priority }).then((r) => {
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.arrayBuffer();
    });
    // a failed request may be made again (a flaky connection should not break the page for good)
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return p;
}

/** what a page needs first, no more urgent than the scripts that are still to come */
export function askFor(scene: SceneKey, word: string) {
  for (const name of [lettersOf(titleOf(word).cut), ...MODELS[scene]]) modelFile(name, 'low').catch(() => {});
}
