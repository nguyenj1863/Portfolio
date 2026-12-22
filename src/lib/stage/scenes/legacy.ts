import * as THREE from 'three';
import { PLINTH_SHADOWS } from '../type';
import type { Dotted } from '../stipple/dotted';
import type * as Stage from './types';

/** Temporary: lets a scene of the previous stage stand on the new one until it is rebuilt. */

export type EnterMode = Stage.EnterMode;

export interface CameraPose {
  target: [number, number, number];
  az: number;
  el: number;
  fov: number;
  fit: [number, number];
  frac: [number, number];
  shift: [number, number];
  roll?: number;
  panelEdge?: number;
}

export interface SceneContext {
  spacing: number;
  reduced: boolean;
  camera: THREE.Camera;
  compact: () => boolean;
}

export interface StageScene {
  readonly group: THREE.Group;
  readonly parts: Dotted[];
  readonly points: number;
  pose(compact: boolean): CameraPose;
  enter(mode: EnterMode): void;
  setPresence(appear: number, scatter: number): void;
  update(dt: number, t: number): void;
  castShadows?(strength: number): void;
  readonly pickables?: THREE.Object3D[];
  pick?(object: THREE.Object3D): void;
  hover?(object: THREE.Object3D | null): void;
  setBurst?(from: THREE.Vector3 | null): void;
  dispose(): void;
}

export function legacy(create: (ctx: SceneContext) => Promise<StageScene>) {
  return async (ctx: Stage.SceneContext): Promise<Stage.StageScene> => {
    const old = await create({ spacing: ctx.spacing, reduced: ctx.reduced(), camera: ctx.camera, compact: ctx.compact });
    const art = new THREE.Group();
    art.add(old.group);
    old.enter('still');
    return {
      art,
      dots: old.parts,
      parts: (old.pickables ?? []).map((m) => ({ meshes: [m], click: () => old.pick?.(m), hover: (on: boolean) => old.hover?.(on ? m : null) })),
      origin: new THREE.Vector3(0, 0.9, 0),
      assemble: (k) => old.setPresence(k, 0.5),
      enter: (mode) => old.enter(mode),
      update: (dt, t) => old.update(dt, t),
      shadows: (pen) => {
        old.castShadows?.(1);
        for (const v of PLINTH_SHADOWS.value) if (v.w > 0) pen(v.x, v.y, v.z, v.z, 0, v.w);
      },
      dispose: () => old.dispose(),
    };
  };
}
