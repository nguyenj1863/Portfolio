import type { SceneKey } from '@/content/stops';

/**
 * The model files (public/models/stage) and the fetching of them. Apart from
 * the stage, because the page asks for its first scene's files while the
 * stage's own code is still on its way (components/site/Experience.tsx).
 */

/** what each scene is made of */
export const MODELS: Record<SceneKey, string[]> = {
  home: ['dessert', 'arm'],
  karbon: ['karbon'],
  kal: ['kal'],
  guelph: ['guelph'],
  codeninjas: ['codeninjas'],
  roblox: ['roblox', 'windmill'],
  studypet: ['studypet'],
  aasha: ['aasha'],
  chromaticity: ['chromaticity'],
  greenshift: ['greenshift'],
  process: ['dessert', 'website'],
  shelf: ['music'],
  contact: ['contact', 'glass', 'dessert'],
};

/** what a scene fetches itself, once it stands on the plate */
export const LATER: Partial<Record<SceneKey, string[]>> = {
  roblox: ['plastic'],
};

/** the alphabet of the titles */
export const LETTERS = 'letters';
/** the restaurant the site opens with (opening.ts) */
export const RESTAURANT = 'restaurant';
/** how long the page waits for it before it shows itself without (ms after the page's first bytes; a development server builds what it is asked for first) */
export const PATIENCE = process.env.NODE_ENV === 'production' ? 2400 : 20000;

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
export function askFor(scene: SceneKey, opening = false) {
  for (const name of [...(opening ? [RESTAURANT] : []), ...MODELS[scene], LETTERS]) modelFile(name, 'low').catch(() => {});
}
