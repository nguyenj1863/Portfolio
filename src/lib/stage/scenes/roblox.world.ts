import type * as THREE from 'three';
import type { Kit } from './kit';

/** the two islands, by their ids in content/stops.ts (`choices`) */
export const WORLDS = ['windmill', 'plastic'] as const;
export type WorldId = (typeof WORLDS)[number];

/** one of the two islands: the scene (roblox.ts) puts it on the stage and takes it off again */
export interface World {
  readonly kit: Kit;
  /** its frame: what stands on it goes along */
  readonly root: THREE.Object3D;
  /** its parts that answer the pointer, all in the same way */
  readonly names: string[];
  /** what comes to its place after the ground is there, and when (0..1); `flat`: it spreads, like water */
  readonly settles: { o: THREE.Object3D; at: number; flat?: boolean }[];
  /** where the portal stands and which way it looks, and where the player likes to stand (in the root's frame) */
  readonly gate: { at: THREE.Vector3; turn: number };
  readonly spot: THREE.Vector3;
  /** it is held out to the viewer a little, so that one looks onto the ground (the scene says how, from where they stand) */
  readonly shown: THREE.Quaternion;
  /** what a visitor sets off */
  act(): void;
  /** everything as it is when nothing happens */
  rest(): void;
  /** `calm`: nothing moves by itself; ax, az: what the turning of the sculpture does to loose things (m/s²) */
  step(dt: number, t: number, calm: boolean, ax: number, az: number): void;
  dispose(): void;
}
