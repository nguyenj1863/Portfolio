import type * as THREE from 'three';
import type { CameraPose } from '../camera';
import type { Dotted } from '../stipple/dotted';

/**
 * What every scene on the stage provides. A scene is built once (its models
 * loaded and dotted), then shown and hidden as the visitor moves between
 * stops; it is only updated while it is visible.
 */

export interface SceneContext {
  /** point spacing for this device (world units) */
  spacing: number;
  reduced: boolean;
  /** the stage's camera (objects that turn to face the viewer read it) */
  camera: THREE.Camera;
  /** whether the screen is portrait (compositions may rearrange) */
  compact: () => boolean;
}

/**
 * How the scene is entered:
 * - intro: the opening sequence hands over to it (homepage only);
 * - first: the first visit this session, so the scene may play its whole story;
 * - again: a later visit, so it arrives ready and only does something small;
 * - still: reduced motion, the finished composition without the action.
 */
export type EnterMode = 'intro' | 'first' | 'again' | 'still';

export interface StageScene {
  readonly group: THREE.Group;
  /** the dotted parts (the intro gathers its particles into them) */
  readonly parts: Dotted[];
  /** total points sampled */
  readonly points: number;
  /** framing for wide screens and for compact (portrait) ones */
  pose(compact: boolean): CameraPose;
  enter(mode: EnterMode): void;
  /** assembly: 1 = whole, 0 = dispersed; `scatter` is how far the dots fly */
  setPresence(appear: number, scatter: number): void;
  update(dt: number, t: number): void;
  /** shadows this scene casts on the plinth (written while it is the main scene) */
  castShadows?(strength: number): void;
  /** the visitor clicked or tapped one of these */
  readonly pickables?: THREE.Object3D[];
  pick?(object: THREE.Object3D): void;
  /** the pointer is over one of the pickables (or over none: null) */
  hover?(object: THREE.Object3D | null): void;
  /** the intro: points of these parts burst out of a single place */
  setBurst?(from: THREE.Vector3 | null): void;
  dispose(): void;
}
