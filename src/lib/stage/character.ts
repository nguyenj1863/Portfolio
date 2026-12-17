import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp, Spring, SPRINGS } from '@/lib/motion/spring';
import {
  computeOutlineNormals,
  createSharedUniforms,
  FACE_DEFAULTS,
  outlineMaterial,
  toonMaterial,
  type FaceState,
  type SharedUniforms,
} from './toon';

/**
 * The portfolio character: a rigid-part rig (every mesh rides one bone, see
 * assets-src/blender/build_character.py) animated procedurally in layers:
 *   1. listening idle: head nod, body sway, record spin
 *   2. secondary motion: lean from layout travel, hair lag, hop
 *   3. attention: head + eyes follow the pointer or a hovered element
 *   4. face: eyes, blink, talk flaps, happy reaction (shader uniforms)
 * Every layer is a spring or a closed-form function of time, so any input can
 * change at any frame without pops.
 */

export const CHARACTER_TIMING = {
  /** listening nod tempo (Hz). Not synced to the actual track. */
  nodHz: 1.35,
  nodAmount: 0.05,
  swayAmount: 0.035,
  /** 33 1/3 rpm */
  recordSpin: (33.333 / 60) * Math.PI * 2,
  blinkEvery: [2.6, 5.4] as [number, number],
  blinkTime: 0.13,
  happyTime: 1.25,
  faceRate: 14,
  /** px of pointer distance (relative to slot height) that still draws attention */
  attentionRange: 1.25,
};

/**
 * Framing so the 3D character covers the same box as the PNG illustration:
 * model height `top` sits `topPad` below the slot top, `bottom` sits
 * `bottomPad` above the slot bottom (legs continue below the viewport edge).
 */
export const CHARACTER_FRAMING = {
  topPad: 0.05,
  bottomPad: 0.04,
  baseYaw: -0.16,
  basePitch: 0.04,
  xOffset: 0.0,
};

const BONES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head', 'hair', 'headphones', 'prop', 'record', 'tonearm',
] as const;
type BoneName = (typeof BONES)[number];

export interface Rect {
  x: number; // stage px, centre origin, y up
  y: number;
  w: number;
  h: number;
}

export class Character {
  readonly holder = new THREE.Group();
  readonly shared: SharedUniforms = createSharedUniforms();
  root: THREE.Object3D | null = null;
  vinyl: THREE.Object3D | null = null;
  private bones: Partial<Record<BoneName, THREE.Object3D>> = {};
  private rest: Partial<Record<BoneName, THREE.Quaternion>> = {};
  private span = { top: 1.03, bottom: 0.31 };
  private face: FaceState = { ...FACE_DEFAULTS };
  private yaw = new Spring(0, SPRINGS.gaze);
  private pitch = new Spring(0, SPRINGS.gaze);
  private eyeX = new Spring(0, SPRINGS.gaze);
  private eyeY = new Spring(0, SPRINGS.gaze);
  private lean = new Spring(0, SPRINGS.body);
  private hop = new Spring(0, { frequency: 2.3, damping: 0.55 });
  private hairLag = new Spring(0, { frequency: 2.0, damping: 0.35 });
  private spinBoost = 0;
  private recordAngle = 0;
  private nextBlink = 3;
  private blinkT = -1;
  private happyT = -1;
  private hover = false;
  private talking = false;
  private talkPhase = 0;
  private lastX = 0;
  private lastHead = 0;
  private vx = 0;
  private presentT = -1;
  private presentDir = 1;
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private tmpV = new THREE.Vector3();
  scale = 1;
  headScreen = new THREE.Vector2();
  ready = false;

  async load(url: string, onProgress?: (p: number) => void) {
    const gltf = await new GLTFLoader().loadAsync(url, (ev) => {
      if (ev.total) onProgress?.(ev.loaded / ev.total);
    });
    const root = gltf.scene;
    const nodes: Record<string, THREE.Object3D> = {};
    root.traverse((o) => {
      nodes[o.name] = o;
    });
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const head = nodes['Head'];
    const headMeshes = new Set<THREE.Object3D>();
    head?.traverse((o) => headMeshes.add(o));
    const outline = outlineMaterial(this.shared);
    for (const m of meshes) {
      const name = (m.material as THREE.Material).name;
      (m.material as THREE.Material).dispose();
      m.material = toonMaterial(name, this.shared, headMeshes.has(m));
      computeOutlineNormals(m.geometry);
      const ol = new THREE.Mesh(m.geometry, outline);
      ol.name = m.name + '_outline';
      ol.raycast = () => {};
      ol.renderOrder = -1;
      m.add(ol);
      m.frustumCulled = false;
      ol.frustumCulled = false;
    }
    for (const b of BONES) {
      const node = nodes[b];
      if (node) {
        this.bones[b] = node;
        this.rest[b] = node.quaternion.clone();
      }
    }
    this.vinyl = nodes['Vinyl'] ?? null;
    // measure the visible span used for framing
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const hair = nodes['Hair'];
    const player = nodes['RecordPlayer'];
    if (hair) this.span.top = box.setFromObject(hair).max.y;
    if (player) this.span.bottom = box.setFromObject(player).min.y;
    this.root = root;
    this.holder.add(root);
    this.ready = true;
  }

  setHover(on: boolean) {
    this.hover = on;
  }

  setTalking(on: boolean) {
    this.talking = on;
  }

  /** Click / tap reaction. */
  poke() {
    this.happyT = CHARACTER_TIMING.happyTime;
    this.hop.kick(1.1);
    this.spinBoost = 14;
  }

  /** Look toward the content after arriving on an interior page. */
  present(dir: 1 | -1) {
    this.presentT = 1.6;
    this.presentDir = dir;
  }

  setRecordVisible(on: boolean) {
    if (this.vinyl) this.vinyl.visible = on;
  }

  /** World transform of the record, for the point cloud to dock into. */
  recordTransform(pos: THREE.Vector3, quat: THREE.Quaternion) {
    if (!this.vinyl) return 0;
    this.vinyl.updateWorldMatrix(true, false);
    this.vinyl.matrixWorld.decompose(pos, quat, this.tmpV);
    // record radius in model units (see build_character.py) times world scale
    return 0.104 * this.tmpV.x;
  }

  /**
   * @param slot   character slot in stage px (centre origin, y up)
   * @param look   world-space (stage px) point to look at, or null
   * @param attention 0..1 how engaged the character should be
   */
  update(dt: number, time: number, slot: Rect, look: THREE.Vector2 | null, attention: number, reduced: boolean) {
    if (!this.root) return;
    const T = CHARACTER_TIMING;
    const F = CHARACTER_FRAMING;

    // ---- framing ----------------------------------------------------------
    const topY = slot.y + slot.h / 2 - F.topPad * slot.h;
    const botY = slot.y - slot.h / 2 + F.bottomPad * slot.h;
    const s = Math.max(1, (topY - botY) / (this.span.top - this.span.bottom));
    this.scale = s;
    // with reduced motion the character stays put: only the face reacts
    const hop = this.hop.step(dt) * (reduced ? 0 : 1);
    this.holder.position.set(slot.x + F.xOffset * slot.h, botY - this.span.bottom * s + hop * s * 0.12, 0);
    this.holder.scale.setScalar(s);

    // velocity of the slot (layout travel) drives lean and a glance
    const rawVx = dt > 0 ? (slot.x - this.lastX) / dt : 0;
    this.lastX = slot.x;
    this.vx = damp(this.vx, clamp(rawVx, -4000, 4000), 10, dt);
    this.lean.target = reduced ? 0 : clamp(-this.vx * 0.00011, -0.16, 0.16);
    const lean = this.lean.step(dt);

    // ---- attention & gaze -------------------------------------------------
    const headX = slot.x;
    const headY = botY + (0.8 - this.span.bottom) * s;
    this.headScreen.set(headX, headY);
    let tx = 0;
    let ty = 0;
    let engaged = attention;
    if (Math.abs(this.vx) > 120) {
      tx = Math.sign(this.vx) * 0.5;
      ty = 0.05;
      engaged = Math.max(engaged, 0.6);
    } else if (this.presentT > 0) {
      this.presentT -= dt;
      tx = this.presentDir * 0.45;
      ty = -0.05;
      engaged = Math.max(engaged, 0.8);
    } else if (look) {
      const dx = look.x - headX;
      const dy = look.y - headY;
      tx = clamp(dx / (slot.h * 2.2), -0.55, 0.55);
      ty = clamp(dy / (slot.h * 2.6), -0.3, 0.35);
    }
    if (this.hover) engaged = 1;
    if (this.talking) engaged = Math.max(engaged, 0.85);
    this.yaw.target = reduced ? 0 : tx * engaged;
    this.pitch.target = reduced ? 0 : -ty * engaged;
    this.eyeX.target = clamp(tx * 2.2, -1, 1) * engaged;
    this.eyeY.target = clamp(ty * 2.6, -1, 1) * engaged;
    const yaw = this.yaw.step(dt);
    const pitch = this.pitch.step(dt);
    const eyeX = this.eyeX.step(dt);
    const eyeY = this.eyeY.step(dt);

    // ---- idle listening ---------------------------------------------------
    const idle = reduced ? 0 : 1 - engaged * 0.6;
    const beat = Math.sin(2 * Math.PI * T.nodHz * time);
    const nod = T.nodAmount * Math.pow(0.5 + 0.5 * beat, 2) * idle;
    const sway = Math.sin(Math.PI * T.nodHz * time) * T.swayAmount * idle;
    // hair trails the head: target opposes the head's angular velocity
    const headAngle = pitch + nod;
    const headVel = dt > 0 ? (headAngle - this.lastHead) / dt : 0;
    this.lastHead = headAngle;
    this.hairLag.target = reduced ? 0 : clamp(-headVel * 0.035, -0.09, 0.09);
    const hairLag = this.hairLag.step(dt);

    // ---- apply to bones (deltas on rest pose) ------------------------------
    this.applyBone('root', 0, F.baseYaw + yaw * 0.25, 0);
    this.applyBone('chest', F.basePitch * 0.5, sway * 0.6 + yaw * 0.15, lean + sway * 0.3);
    this.applyBone('hips', 0, 0, -lean * 0.35);
    this.applyBone('head', pitch + nod + F.basePitch * 0.5, yaw * 0.75, sway * 0.4 - lean * 0.5);
    this.applyBone('hair', -nod * 0.35 + hairLag, 0, -lean * 0.4);
    this.applyBone('headphones', nod * 0.15, 0, 0);

    this.spinBoost = damp(this.spinBoost, 0, 1.8, dt);
    if (!reduced) this.recordAngle += (T.recordSpin + this.spinBoost) * dt;
    this.applyBone('record', 0, this.recordAngle, 0);

    // ---- face ---------------------------------------------------------------
    const f = this.face;
    const happy = this.happyT > 0;
    if (happy) this.happyT -= dt;
    const awake = engaged > 0.35 || this.talking;
    let eyeOpen = happy ? 0 : awake ? 1 : 0;
    let eyeArc = happy ? 0 : awake ? 0 : 1;
    // blink (only matters with open eyes)
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinkT = T.blinkTime;
      this.nextBlink = T.blinkEvery[0] + Math.random() * (T.blinkEvery[1] - T.blinkEvery[0]);
    }
    if (this.blinkT > 0) {
      this.blinkT -= dt;
      const k = 1 - Math.sin((Math.max(0, this.blinkT) / T.blinkTime) * Math.PI);
      eyeOpen *= k;
      if (eyeOpen < 0.2 && awake && !happy) eyeArc = 0;
    }
    let mouth = 0;
    if (this.talking) {
      this.talkPhase += dt * (9 + 3 * Math.sin(time * 2.3));
      mouth = 0.18 + 0.5 * Math.pow(Math.abs(Math.sin(this.talkPhase)), 1.6) * (0.6 + 0.4 * Math.sin(time * 5.1));
    } else if (happy) {
      mouth = 0.45;
    }
    const r = T.faceRate;
    f.eyeOpen = this.blinkT > 0 ? eyeOpen : damp(f.eyeOpen, eyeOpen, r, dt);
    f.eyeArc = damp(f.eyeArc, eyeArc, r, dt);
    f.happy = damp(f.happy, happy ? 1 : 0, r, dt);
    f.smile = damp(f.smile, awake && !happy ? 0.75 : 1, r * 0.5, dt);
    f.brow = damp(f.brow, this.hover || happy ? 0.6 : 0, r * 0.6, dt);
    f.mouthOpen = damp(f.mouthOpen, mouth, 22, dt);
    f.lookX = eyeX;
    f.lookY = eyeY;
    const u = this.shared;
    u.uEyeOpen.value = f.eyeOpen;
    u.uEyeArc.value = f.eyeArc;
    u.uHappy.value = f.happy;
    u.uSmile.value = f.smile;
    u.uBrow.value = f.brow;
    u.uMouthOpen.value = f.mouthOpen;
    u.uLook.value.set(f.lookX, f.lookY);
    u.uOutline.value = clamp(slot.h / 180, 1.2, 2.4);
  }

  private applyBone(name: BoneName, x: number, y: number, z: number) {
    const b = this.bones[name];
    const rest = this.rest[name];
    if (!b || !rest) return;
    this.e.set(x, y, z, 'YXZ');
    this.q.setFromEuler(this.e);
    b.quaternion.copy(rest).multiply(this.q);
  }

  dispose() {
    this.root?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.holder.clear();
    this.root = null;
    this.ready = false;
  }
}
