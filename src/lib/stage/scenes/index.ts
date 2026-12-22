import type { SceneKey } from '@/content/stops';
import type { SceneContext, StageScene } from './types';
import { legacy } from './legacy';

/**
 * Every scene, loaded on demand: each is its own chunk, so the homepage does
 * not wait for the models of the stops after it.
 */
export const SCENE_LOADERS: Record<SceneKey, (ctx: SceneContext) => Promise<StageScene>> = {
  matcha: (ctx) => import('./matcha').then((m) => legacy(m.createMatcha)(ctx)),
  karbon: (ctx) => import('./karbon').then((m) => legacy(m.createKarbon)(ctx)),
  kal: (ctx) => import('./kal').then((m) => legacy(m.createKal)(ctx)),
  guelph: (ctx) => import('./guelph').then((m) => legacy(m.createGuelph)(ctx)),
  codeninjas: (ctx) => import('./codeninjas').then((m) => legacy(m.createCodeNinjas)(ctx)),
  roblox: (ctx) => import('./roblox').then((m) => legacy(m.createRoblox)(ctx)),
  studypet: (ctx) => import('./studypet').then((m) => legacy(m.createStudyPet)(ctx)),
  aasha: (ctx) => import('./aasha').then((m) => legacy(m.createAasha)(ctx)),
  chromaticity: (ctx) => import('./chromaticity').then((m) => legacy(m.createChromaticity)(ctx)),
  greenshift: (ctx) => import('./greenshift').then((m) => legacy(m.createGreenShift)(ctx)),
  website: (ctx) => import('./website').then((m) => legacy(m.createWebsite)(ctx)),
  music: (ctx) => import('./beyond').then((m) => legacy(m.createBeyond)(ctx)),
  contact: (ctx) => import('./contact').then((m) => legacy(m.createContact)(ctx)),
};
