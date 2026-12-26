import type * as THREE from 'three';
import type { Kit } from './kit';
import { createLamp } from '../stipple/lamp';
import { TECH_ACTIVE } from '../palette';
import type { Joints } from './arm.reach';

/**
 * The robot arm (build_arm.py): six joints and two curved fingers. Where its
 * joints should be is worked out in arm.reach.ts; this only puts them there.
 */

/** what a finger swings about, seen from the middle of the hand, and its pad (build_arm.py) */
const PIN = { x: 0.041, y: 0.0785 };
const PAD = { x: 0.157, y: 0.29 };
const LONG = Math.hypot(PAD.x - PIN.x, PAD.y - PIN.y);
const LEANS = Math.atan2(PAD.x - PIN.x, PAD.y - PIN.y);

export class Arm {
  readonly root: THREE.Object3D;
  /** where its cable goes in */
  readonly socket: THREE.Object3D;
  /** a ring round its wrist: on while it works */
  readonly lamp = createLamp(TECH_ACTIVE, '#141A17');
  /** everything of it that catches the pointer */
  static readonly MESHES = ['base', 'base_dark', 'turret', 'turret_cap', 'upper', 'upper_cap', 'fore', 'fore_cap', 'roll', 'knuckle', 'palm', 'palm_dark', 'finger_l', 'finger_r', 'pad_l', 'pad_r'];
  private readonly j: THREE.Object3D[];
  private readonly fingers: [THREE.Object3D, THREE.Object3D];

  constructor(kit: Kit) {
    this.root = kit.get('arm');
    this.socket = kit.get('socket');
    this.j = [1, 2, 3, 4, 5, 6].map((i) => kit.get(`j${i}`));
    this.fingers = [kit.get('finger_l'), kit.get('finger_r')];
    kit.get('lamp').material = kit.own(this.lamp);
  }

  /** its joints (rad), and half the way between the pads (m) */
  set(q: Joints, open: number) {
    const { j } = this;
    j[0].rotation.y = q[0];
    j[1].rotation.x = q[1];
    j[2].rotation.x = q[2];
    j[3].rotation.y = q[3];
    j[4].rotation.x = q[4];
    j[5].rotation.y = q[5];
    const swing = Math.asin(Math.max(-1, Math.min(1, (open - PIN.x) / LONG))) - LEANS;
    this.fingers[0].rotation.z = swing;
    this.fingers[1].rotation.z = -swing;
  }
}
