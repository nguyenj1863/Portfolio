import type * as THREE from 'three';
import type { Dotted } from '../stipple/dotted';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { Grab, PointerState } from '../pointer';
import type { Album } from '@/content/albums';

/**
 * What every scene on the stage provides. A scene stands on a platform: its
 * `art` on the turntable, which the visitor can turn all the way round, and
 * its `ground` (if any) on the part that stays put. Heights are metres above
 * the platform, x is to the right and z toward the viewer.
 *
 * A scene is built once and looks finished from its first frame, because
 * visitors travelling to another stop see it go by. It comes to life when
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

/** how the platform is moving */
export interface Motion {
  /** how far the turntable is turned (rad) and how fast (rad/s) */
  yaw: number;
  yawV: number;
  /** the visitor has hold of it, and how far they have tipped the view (degrees) */
  held: boolean;
  tip: number;
  /** its acceleration sideways and forward (m/s²), in the turntable's own frame: loose and liquid things lean */
  ax: number;
  az: number;
  /** 0..1: how near the visitor is to this stop */
  near: number;
}

/** what the stage does for a scene */
export interface SceneContext {
  /** point spacing for this device (world units) */
  spacing: number;
  /** the visitor asked for less motion */
  reduced: () => boolean;
  /** a portrait screen */
  compact: () => boolean;
  /** have the shaders of something that will be shown soon built in the meantime */
  prepare(o: THREE.Object3D): void;
  /** the stage's camera, for things that turn to the viewer */
  camera: THREE.PerspectiveCamera;
  /** where the visitor's mouse is on the stage (-1..1, y up); null when it isn't */
  pointer(): { readonly x: number; readonly y: number } | null;
  /** a ring runs over the sculpture's surface from this point (turntable frame) */
  poke(at: THREE.Vector3, strength?: number): void;
  /** the camera feels a knock */
  kick(amount: number): void;
  /** letters within `reach` of a point (turntable frame) get a splash of matcha and a push */
  splash(at: THREE.Vector3, reach: number, strength: number): void;
  /** letters within `reach` of a point are pushed away from it */
  push(at: THREE.Vector3, reach: number, strength: number): void;
  /** the title's letters fall over one after another from this side */
  topple(from: 'left' | 'right'): void;
  /** the stage's light comes from here now (rad about the vertical, 0: from the viewer; null: from where it usually does), this much of it */
  light(az: number | null, k?: number): void;
  /** the room takes on a little of this colour (null: none) */
  tint(color: string | null): void;
  /**
   * something is brought to the front: the room behind it blurs and dims this much (0..1), and what is on the
   * FRONT layer (veil.ts) is drawn over it, if there is anything
   */
  veil(k: number, front?: boolean): void;
  /** the title's letters show what they are made of: their mesh as lines, and the box they collide and are touched as (0..1 each) */
  xray(mesh: number, box: number): void;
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
  /** a word or two shown beside the pointer */
  hint?: string | (() => string);
  cursor?: string;
  /** the moment it is pressed, before anyone knows whether that is a click or a drag */
  press?(at: THREE.Vector3): void;
  click?(at: THREE.Vector3): void;
  hover?(on: boolean): void;
  /** take a drag that began on it; null leaves it to the turntable */
  grab?(hand: Hand, p: PointerState): { move(hand: Hand, p: PointerState): void; release(hand: Hand, p: PointerState): void } | null;
  /** on a touch screen it comes along with a finger that rests on it, instead of turning the page */
  liftable?: boolean;
  /** a small keyboard: what the visitor types goes to the scene (`type`) after a press on it, or while the pointer rests on it */
  keys?: boolean;
}

/** the same things as controls for keyboards and assistive technology */
export interface Action {
  id: string;
  label: string;
  run(): void;
}

/** something that goes along to the next stop, or takes in what comes from the one before (handoffs.ts) */
export interface Carry {
  /** where it is now: its middle (turntable frame), how it is turned there, how large it is (m) */
  at: THREE.Vector3;
  q?: THREE.Quaternion;
  w: number;
  h: number;
  /** its picture, and which part of that (u, v, width, height) */
  map?: THREE.Texture;
  crop?: readonly [number, number, number, number];
  /** a picture that is in no scene (handoffs.ts draws it) */
  print?: 'receipt' | 'message';
  /** the scene shows nothing like it at rest: it comes out of nothing, or goes into something */
  fresh?: boolean;
  /** what its edge is drawn in: ink round white paper, the green of the app round its window, the steel of a screen */
  edge?: 'ink' | 'green' | 'steel';
  /** a record: whose it is, and how large the label in its middle is */
  album?: Album;
  label?: number;
}

export type ShadowPen = (x: number, z: number, rx: number, rz: number, angle?: number, strength?: number, box?: number) => void;

export interface StageScene {
  readonly art: THREE.Group;
  readonly ground?: THREE.Group;
  /** the dotted parts */
  readonly dots: Dotted[];
  readonly parts: Part[];
  /** where the technology labels come out of (turntable frame) */
  readonly origin: THREE.Vector3;
  /** what thrown letters bounce off, and what they can fall into (turntable frame, at rest) */
  readonly posts?: Post[];
  readonly basins?: unknown[];
  /** how it is framed, where that differs from the usual view */
  view?(compact: boolean): Partial<View>;
  readonly actions?: Action[];
  /** the way it is looked at now, where the page offers several (an entry's `choices`), and another one */
  readonly chosen?: string;
  choose?(id: string): void;
  /** how much of it is there: 1 whole, 0 nothing yet (it arrived late, or the opening puts it together) */
  assemble(k: number): void;
  enter(mode: EnterMode): void;
  leave?(): void;
  /** the visitor picked one of the technologies (its id in content/tech.ts), or put it away */
  tech?(id: string | null): void;
  /** a key was pressed while the visitor is busy with the sculpture; true: it is taken */
  key?(k: string): boolean;
  /** a key was pressed while they are at one of its own keyboards (Part.keys); true: it is taken */
  type?(k: string): boolean;
  update(dt: number, t: number, motion: Motion): void;
  /** what goes along to the next stop, and what takes in the thing that comes from the previous one */
  handover?(to: 'next' | 'prev'): Carry | null;
  /** it has arrived */
  receive?(): void;
  /** draw what stands on the turntable as contact shadows */
  shadows(pen: ShadowPen): void;
  dispose(): void;
}

export type { Grab };
