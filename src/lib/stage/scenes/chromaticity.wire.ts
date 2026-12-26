import * as THREE from 'three';
import { TECH_ACTIVE } from '../palette';
import { BONES, LIMB, P, POINTS, type Player } from './chromaticity.player';
import type { Kit, Look } from './kit';

/**
 * The player in wire: a rod for every line the camera draws between two
 * points of a body, a joint at every point, two rings for the head. The hips
 * are the points the game decides by, so they are the green ones.
 */

const ROD = 0.0052;
const JOINT = 0.0094;

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const D = new THREE.Vector3();
const S = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const NONE = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);

const HIPS = [P.hip_l, P.hip_r];
const OTHERS = POINTS.map((_, i) => i).filter((i) => !HIPS.includes(i));
/** the points of a face are small */
const small = (i: number) => (i <= P.ear_r ? 0.42 : 1);

export class Wire {
  readonly group = new THREE.Group();
  private readonly rods: THREE.InstancedMesh;
  private readonly joints: THREE.InstancedMesh;
  private readonly hips: THREE.InstancedMesh;
  private readonly head = new THREE.Group();
  private readonly hand: THREE.Mesh;
  private readonly made: THREE.BufferGeometry[] = [];

  constructor(kit: Kit) {
    const silver: Look = { as: 'ink', light: ['#DDE1DE', '#8D938F'], dark: ['#474D49', '#2B302D'], from: 0.7, to: -0.2, soft: 0.9, plain: true, gloss: 0.5, edge: 0.2 };
    const make = <T extends THREE.BufferGeometry>(g: T) => (this.made.push(g), g);
    const many = (g: THREE.BufferGeometry, n: number, look: Look) => {
      const m = new THREE.InstancedMesh(g, undefined, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      kit.dress(m, look);
      this.group.add(m);
      return m;
    };
    // the lines of the body, and one up to the head
    this.rods = many(make(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true)), BONES.length + 1, silver);
    const ball = make(new THREE.SphereGeometry(1, 16, 12));
    this.joints = many(ball, OTHERS.length, silver);
    this.hips = many(ball, HIPS.length, { ...silver, light: ['#1F9A60', TECH_ACTIVE], dark: ['#0A3321', '#0A3321'] } as Look);
    (this.glow.uTintColor.value as THREE.Color).set('#65D994');
    const ring = make(new THREE.TorusGeometry(LIMB.head, ROD * 0.8, 8, 40));
    for (const turn of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(ring);
      m.rotation.y = turn;
      kit.dress(m, silver);
      this.head.add(m);
    }
    this.hand = new THREE.Mesh(make(new THREE.CapsuleGeometry(0.0088, 0.05, 4, 12).rotateX(Math.PI / 2).translate(0, 0.006, 0.018)));
    kit.dress(this.hand, { ...silver, light: ['#F2F3EF', '#DADEDA'] } as Look);
    this.group.add(this.head, this.hand);
  }

  /** the green of its hips: brighter when the camera has seen a jump */
  get glow() {
    return (this.hips.material as THREE.ShaderMaterial).uniforms;
  }

  bend(p: Player, seen: number) {
    const at = p.at;
    const rod = (n: number, a: THREE.Vector3, b: THREE.Vector3) => {
      D.copy(b).sub(a);
      const len = D.length();
      M.compose(A.copy(a).addScaledVector(D, 0.5), Q.setFromUnitVectors(UP, D.multiplyScalar(1 / Math.max(1e-6, len))), S.set(ROD, len, ROD));
      this.rods.setMatrixAt(n, M);
    };
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    BONES.forEach(([a, b], n) => rod(n, from.fromArray(at, P[a] * 3), to.fromArray(at, P[b] * 3)));
    // the middle of the shoulders, and the head over it
    from.fromArray(at, P.shoulder_l * 3).add(B.fromArray(at, P.shoulder_r * 3)).multiplyScalar(0.5);
    const middle = B.fromArray(at, P.nose * 3).clone();
    middle.y += LIMB.head * 0.1;
    middle.z -= LIMB.head;
    this.head.position.copy(middle);
    rod(BONES.length, from, to.copy(from).lerp(middle, 1 - LIMB.head / Math.max(LIMB.head, from.distanceTo(middle))));
    this.rods.instanceMatrix.needsUpdate = true;
    const dot = (m: THREE.InstancedMesh, n: number, i: number, r: number) => m.setMatrixAt(n, M.compose(A.fromArray(at, i * 3), NONE, S.setScalar(r)));
    OTHERS.forEach((i, n) => dot(this.joints, n, i, JOINT * small(i)));
    HIPS.forEach((i, n) => dot(this.hips, n, i, JOINT * (1.35 + 0.5 * seen)));
    this.joints.instanceMatrix.needsUpdate = this.hips.instanceMatrix.needsUpdate = true;
    // what it holds points where its arm does
    this.hand.position.fromArray(at, P.wrist_r * 3);
    this.hand.quaternion.setFromUnitVectors(AHEAD, D.copy(this.hand.position).sub(A.fromArray(at, P.elbow_r * 3)).normalize());
  }

  dispose() {
    for (const g of this.made) g.dispose();
    for (const m of [this.rods, this.joints, this.hips]) m.dispose();
  }
}
