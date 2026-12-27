import type * as THREE from 'three';
import type { Grab, PointerState } from '../pointer';

/**
 * What every scene on the stage provides. A scene stands in the middle of the
 * plate: its `art` is on the turntable, which the visitor can turn all the way
 * round, so it needs a back as well. Heights are metres above the plate, x is
 * to the right and z toward the viewer. There is room for it up to 1.5 m high
 * and about 1 m from the middle.
 *
 * A scene is built once and looks finished from its first frame, because
 * visitors travelling to another entry see it go by. It comes to life when
 * they arrive.
 */

/**
 * How a scene is entered:
 * - intro: during the opening (homepage only);
 * - first: the first visit, so it may play its whole story;
 * - again: a later visit, so it is ready and only does something small;
 * - still: reduced motion, the finished composition without the action.
 */
export type EnterMode = 'intro' | 'first' | 'again' | 'still';

/** how the plate is moving */
export interface Motion {
  /** how far the turntable is turned (rad) and how fast (rad/s) */
  yaw: number;
  yawV: number;
  /** the visitor has hold of it, and how far they have tipped the view (degrees) */
  held: boolean;
  tip: number;
  /** what its turning does to loose and hanging things: an acceleration sideways and forward (m/s²), in the turntable's own frame */
  ax: number;
  az: number;
  /** 0..1: how near the visitor is to this entry */
  near: number;
}

/** what the stage does for a scene */
export interface SceneContext {
  /** the visitor asked for less motion */
  reduced: () => boolean;
  /** a portrait screen */
  compact: () => boolean;
  /** have the shaders of something that will be shown soon built in the meantime */
  prepare(o: THREE.Object3D): void;
  /** before a long piece of work: a scene that isn't in front goes on when nothing moves that it would show in */
  quiet(): Promise<void>;
  /** the stage's camera, for things that turn to the viewer */
  camera: THREE.PerspectiveCamera;
  /** where the visitor's mouse is on the stage (-1..1, y up); null when it isn't */
  pointer(): { readonly x: number; readonly y: number } | null;
  /** the room takes on a little of this colour (null: none) */
  tint(color: string | null): void;
  /**
   * something is brought to the front: the room behind it blurs and dims this much (0..1), and what is on the
   * FRONT layer (veil.ts) is drawn over it, if there is anything
   */
  veil(k: number, front?: boolean): void;
  /** a line for people who don't see the stage (a polite live region) */
  say(text: string): void;
  /** the list of things to do changed (`actions`) */
  changed(): void;
}

/** where a drag is, for a part that is being moved */
export interface Hand {
  /** the pointer on the plane through the point it took hold of, facing the viewer (turntable frame) */
  at: THREE.Vector3;
  /** and its speed there (m/s, turntable frame), when it lets go */
  v: THREE.Vector3;
}

/** something in the artwork that answers the pointer */
export interface Part {
  /** the meshes that catch the pointer (they may be invisible stand-ins, never hidden ones) */
  meshes: THREE.Object3D[];
  cursor?: string;
  /** (without one, a click on it sends a ring through the sculpture) */
  click?(at: THREE.Vector3): void;
  /** what it does itself is only a look on a face: a click sends the ring as well */
  rings?: boolean;
  hover?(on: boolean): void;
  /** take a drag that began on it; null leaves it to the turntable */
  grab?(hand: Hand, p: PointerState): { move(hand: Hand, p: PointerState): void; release(hand: Hand, p: PointerState): void } | null;
  /** on a touch screen it comes along with a finger that rests on it, instead of turning the page */
  liftable?: boolean;
  /** what it is to somebody who asks what visitors play with (StageOptions.onUse); without a name, the model */
  name?: 'seal' | 'strawberry';
}

/** the same things as controls for keyboards and assistive technology */
export interface Action {
  id: string;
  label: string;
  run(): void;
}

export type ShadowPen = (x: number, z: number, rx: number, rz: number, angle?: number, strength?: number, box?: number) => void;

export interface StageScene {
  readonly art: THREE.Group;
  readonly parts: Part[];
  /** where the technology labels come out of (turntable frame) */
  readonly origin: THREE.Vector3;
  /** how much larger it stands on the plate than it was made (nothing: as large) */
  readonly scale?: number;
  /** degrees: how much further from above it is seen at the moment, where that changes (camera.ts) */
  readonly raised?: number;
  /** only a part of it is turned by the visitor's hand, and it sees to that itself (`Motion.yaw`) */
  readonly turnsOne?: boolean;
  /** it is rearranging itself, which a long frame would show in: the other scenes wait with their building */
  readonly moving?: boolean;
  /** how high it reaches (m), where that is more than the plate's usual 1.5: on a narrow screen the labels stand above it */
  readonly tall?: number;
  readonly actions?: Action[];
  /** a finger swiped it across: the next of several exhibits (1), or the one before (-1) */
  swipe?(d: 1 | -1): void;
  /** the way it is looked at now, where the page offers several (an entry's `choices`), and another one */
  readonly chosen?: string;
  choose?(id: string): void;
  /** it has shown what it shows by itself, and nothing of it is going on: something else may have the visitor's attention (homepage only) */
  readonly performed?: boolean;
  /** how much of it is there: 1 whole, 0 nothing yet (it arrived late, or the opening puts it together) */
  assemble(k: number): void;
  /** it stands under the dome of the opening: how it is to be found there (homepage only; then comes enter('intro')) */
  doze?(): void;
  enter(mode: EnterMode): void;
  leave?(): void;
  update(dt: number, t: number, motion: Motion): void;
  /** draw what stands on the turntable as contact shadows */
  shadows(pen: ShadowPen): void;
  dispose(): void;
}

export type { Grab };
