import type { SceneKey } from '@/content/stops';
import * as THREE from 'three';
import type { SceneContext, StageScene } from './types';

/**
 * Every scene, loaded on demand: each is its own chunk, so the homepage does
 * not wait for the models of the stops after it.
 */
export const SCENE_LOADERS: Record<SceneKey, (ctx: SceneContext) => Promise<StageScene>> = {
  dessert: (ctx) => import('./dessert').then((m) => m.createDessert(ctx)),
  karbon: (ctx) => import('./karbon').then((m) => m.createKarbon(ctx)),
  kal: (ctx) => import('./kal').then((m) => m.createKal(ctx)),
  guelph: (ctx) => import('./guelph').then((m) => m.createGuelph(ctx)),
  codeninjas: (ctx) => import('./codeninjas').then((m) => m.createCodeNinjas(ctx)),
  roblox: (ctx) => import('./roblox').then((m) => m.createRoblox(ctx)),
  studypet: (ctx) => import('./studypet').then((m) => m.createStudyPet(ctx)),
  aasha: (ctx) => import('./aasha').then((m) => m.createAasha(ctx)),
  chromaticity: (ctx) => import('./chromaticity').then((m) => m.createChromaticity(ctx)),
  greenshift: (ctx) => import('./greenshift').then((m) => m.createGreenShift(ctx)),
  website: (ctx) => import('./website').then((m) => m.createWebsite(ctx)),
  music: (ctx) => import('./music').then((m) => m.createMusic(ctx)),
  contact: (ctx) => import('./contact').then((m) => m.createContact(ctx)),
};

/** nothing on the platform: for the letters' test page (app/lab) */
export async function emptyScene(): Promise<StageScene> {
  return {
    art: new THREE.Group(),
    dots: [],
    parts: [],
    origin: new THREE.Vector3(0, 0.6, 0),
    assemble() {},
    enter() {},
    update() {},
    shadows() {},
    dispose() {},
  };
}
