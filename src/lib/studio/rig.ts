import * as THREE from 'three';

/**
 * Character rig runtime.
 *
 * Poses are authored in character space: a bone rotation like
 * `head: [12, 0, 0]` means "tip the head 12° about the character's X axis",
 * independent of how Blender oriented the bone. Each delta is conjugated by
 * the parent's rest frame, so it stays meaningful when the parent moves.
 * Arms are placed by two-bone IK toward goals in character space, hands can
 * be oriented, fingers curl about axes derived from the rest pose, and
 * spring bones (hair clumps, headphone cups) lag behind the head.
 *
 * Character space (glTF): +X = his left, +Y = up, +Z = towards the camera.
 */

export type V3 = [number, number, number];
export type Side = 'L' | 'R';

export const BODY_BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L',
  'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R',
  'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R',
  'phones', 'cup_L', 'cup_R',
] as const;
export type BodyBone = (typeof BODY_BONES)[number];

export const FACE_CHANNELS = [
  'blink', 'closed', 'happy', 'wide', 'lookX', 'lookY',
  'browUp', 'browDown', 'angry', 'sad',
  'open', 'o', 'flat', 'grin', 'frown',
] as const;
export type FaceChannel = (typeof FACE_CHANNELS)[number];

export interface IKGoal {
  /** 0 = pure FK pose, 1 = hand reaches pos */
  w: number;
  pos: THREE.Vector3;
  pole: THREE.Vector3;
  /** hand orientation: rotation (character space) applied to the rest hand */
  hand: THREE.Quaternion;
  handW: number;
}

export interface Curl {
  index: number;
  fingers: number;
  thumb: number;
  spread: number;
}

/** Everything a layer can say about the body this frame. Layers accumulate into it. */
export class Pose {
  rot: Record<string, THREE.Vector3> = {};
  ik: Record<Side, IKGoal>;
  curl: Record<Side, Curl>;
  face: Record<FaceChannel, number>;
  /** world-space point the head and eyes attend to, with weight */
  look = new THREE.Vector3(0, 1, 5);
  lookW = 0;
  /** how much of the head turn the eyes take (0..1) */
  eyeLead = 0.45;
  root = new THREE.Vector3();
  rootYaw = 0;

  constructor() {
    for (const b of BODY_BONES) this.rot[b] = new THREE.Vector3();
    const goal = (): IKGoal => ({ w: 0, pos: new THREE.Vector3(), pole: new THREE.Vector3(), hand: new THREE.Quaternion(), handW: 0 });
    this.ik = { L: goal(), R: goal() };
    const curl = (): Curl => ({ index: 0, fingers: 0, thumb: 0, spread: 0 });
    this.curl = { L: curl(), R: curl() };
    this.face = Object.fromEntries(FACE_CHANNELS.map((c) => [c, 0])) as Record<FaceChannel, number>;
  }

  reset() {
    for (const k in this.rot) this.rot[k].set(0, 0, 0);
    for (const s of ['L', 'R'] as Side[]) {
      const g = this.ik[s];
      g.w = 0;
      g.handW = 0;
      g.hand.identity();
      const c = this.curl[s];
      c.index = c.fingers = c.thumb = c.spread = 0;
    }
    for (const c of FACE_CHANNELS) this.face[c] = 0;
    this.lookW = 0;
    this.eyeLead = 0.45;
    this.root.set(0, 0, 0);
    this.rootYaw = 0;
  }

  /** add a rotation (degrees) to a bone, scaled by w */
  add(bone: BodyBone, x: number, y: number, z: number, w = 1) {
    this.rot[bone].x += x * w;
    this.rot[bone].y += y * w;
    this.rot[bone].z += z * w;
  }

  /** mirrored add for a pair of bones: values given for the left side */
  addPair(base: 'shoulder' | 'upperarm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot', x: number, y: number, z: number, w = 1) {
    this.add(`${base}_L` as BodyBone, x, y, z, w);
    this.add(`${base}_R` as BodyBone, x, -y, -z, w);
  }

  /**
   * Layers composite "over" each other: a later call with weight w moves the
   * goal w of the way toward its target, so a clip at full weight overrides
   * the stance underneath and a half-weight one lands in between.
   */
  reach(side: Side, pos: THREE.Vector3 | V3, pole: THREE.Vector3 | V3, w = 1) {
    if (w <= 0) return;
    const g = this.ik[side];
    const p = Array.isArray(pos) ? tmpA.set(pos[0], pos[1], pos[2]) : pos;
    const q = Array.isArray(pole) ? tmpB.set(pole[0], pole[1], pole[2]) : pole;
    if (g.w <= 0) {
      g.pos.copy(p);
      g.pole.copy(q);
      g.w = w;
      return;
    }
    g.pos.lerp(p, w);
    g.pole.lerp(q, w);
    g.w += (1 - g.w) * w;
  }

  orientHand(side: Side, q: THREE.Quaternion, w = 1) {
    if (w <= 0) return;
    const g = this.ik[side];
    if (g.handW <= 0) {
      g.hand.copy(q);
      g.handW = w;
      return;
    }
    g.hand.slerp(q, w);
    g.handW += (1 - g.handW) * w;
  }

  /** finger curls, composited over */
  grip(side: Side, index: number, fingers: number, thumb: number, w = 1) {
    const c = this.curl[side];
    c.index += (index - c.index) * w;
    c.fingers += (fingers - c.fingers) * w;
    c.thumb += (thumb - c.thumb) * w;
  }

  setFace(c: FaceChannel, v: number, w = 1) {
    this.face[c] += (v - this.face[c]) * w;
  }

  attend(point: THREE.Vector3, w = 1) {
    if (w <= 0) return;
    if (this.lookW <= 0) {
      this.look.copy(point);
      this.lookW = w;
      return;
    }
    this.look.lerp(point, w);
    this.lookW += (1 - this.lookW) * w;
  }
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const DEG = Math.PI / 180;

interface BoneInfo {
  bone: THREE.Bone;
  restLocal: THREE.Quaternion;
  /** parent's rest rotation in character space */
  parentRest: THREE.Quaternion;
  parentRestInv: THREE.Quaternion;
  restRig: THREE.Quaternion;
}

/** Lagging spring bone. */
class Jiggle {
  readonly tipLocal: THREE.Vector3;
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private init = false;
  constructor(
    readonly bone: THREE.Bone,
    length: number,
    readonly stiffness: number,
    readonly damping: number,
    readonly maxAngle: number,
    readonly gravity = 0,
  ) {
    this.tipLocal = new THREE.Vector3(0, length, 0);
  }

  update(dt: number, enabled: boolean) {
    const b = this.bone;
    const parent = b.parent!;
    b.updateMatrixWorld(true);
    const target = _v.copy(this.tipLocal).applyMatrix4(b.matrixWorld);
    if (!this.init || !enabled) {
      this.pos.copy(target);
      this.vel.set(0, 0, 0);
      this.init = true;
      return;
    }
    // semi-implicit spring with substeps, frame-rate independent enough for small dt
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      _v2.copy(target).sub(this.pos).multiplyScalar(this.stiffness);
      _v2.addScaledVector(this.vel, -this.damping);
      _v2.y -= this.gravity;
      this.vel.addScaledVector(_v2, h);
      this.pos.addScaledVector(this.vel, h);
    }
    const root = _v3.setFromMatrixPosition(b.matrixWorld);
    const want = _v2.copy(target).sub(root).normalize();
    const have = _v4.copy(this.pos).sub(root).normalize();
    // keep the tip on the bone's sphere
    this.pos.copy(root).addScaledVector(have, this.tipLocal.length());
    _q.setFromUnitVectors(want, have);
    // clamp
    const angle = 2 * Math.acos(Math.min(1, Math.abs(_q.w)));
    if (angle > this.maxAngle) _q.slerp(_q3.identity(), 1 - this.maxAngle / angle);
    // world delta -> local
    parent.getWorldQuaternion(_q2);
    const pw = _q2;
    const local = _q3.copy(pw).invert().multiply(_q).multiply(pw).multiply(b.quaternion);
    b.quaternion.copy(local);
    b.updateMatrixWorld(true);
  }
}

export class Rig {
  readonly root: THREE.Object3D;
  readonly bones = new Map<string, BoneInfo>();
  private order: BoneInfo[] = [];
  private jiggles: Jiggle[] = [];
  private fingerAxes = new Map<string, THREE.Vector3>();
  private morphMeshes: THREE.Mesh[] = [];
  private morphIndex = new Map<THREE.Mesh, Record<string, number>>();
  private handRest: Record<Side, { finger: THREE.Vector3; palm: THREE.Vector3 }> = {
    L: { finger: new THREE.Vector3(), palm: new THREE.Vector3() },
    R: { finger: new THREE.Vector3(), palm: new THREE.Vector3() },
  };
  /** lengths cached for IK */
  private seg: Record<Side, [number, number]> = { L: [0, 0], R: [0, 0] };
  /** head turn state (springed by caller) */
  readonly headAim = new THREE.Vector2();
  jiggleOn = true;

  constructor(root: THREE.Object3D) {
    this.root = root;
    root.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const rigQ = (o: THREE.Object3D) => {
      _m.multiplyMatrices(rootInv, o.matrixWorld);
      const q = new THREE.Quaternion();
      _m.decompose(_v, q, _v2);
      return q;
    };
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const bone = o as THREE.Bone;
        const parentRest = bone.parent && (bone.parent as THREE.Bone).isBone ? rigQ(bone.parent) : rigQ(bone.parent ?? root);
        const info: BoneInfo = {
          bone,
          restLocal: bone.quaternion.clone(),
          parentRest,
          parentRestInv: parentRest.clone().invert(),
          restRig: rigQ(bone),
        };
        this.bones.set(bone.name, info);
        this.order.push(info);
      }
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).morphTargetDictionary) {
        const m = o as THREE.Mesh;
        if (m.userData.outlineOf) return;
        this.morphMeshes.push(m);
        this.morphIndex.set(m, m.morphTargetDictionary as Record<string, number>);
      }
    });
    for (const s of ['L', 'R'] as Side[]) {
      const S = this.worldPos(`upperarm_${s}`, new THREE.Vector3());
      const E = this.worldPos(`forearm_${s}`, new THREE.Vector3());
      const W = this.worldPos(`hand_${s}`, new THREE.Vector3());
      this.seg[s] = [S.distanceTo(E), E.distanceTo(W)];
      // finger curl axes: perpendicular to the finger and the palm normal (towards the body)
      const palmN = new THREE.Vector3(s === 'L' ? -1 : 1, 0, 0);
      const handInfo = this.bones.get(`hand_${s}`)!;
      const fdir = new THREE.Vector3(0, 1, 0).applyQuaternion(handInfo.restRig).normalize();
      const pn = palmN.clone().addScaledVector(fdir, -palmN.dot(fdir)).normalize();
      this.handRest[s] = { finger: fdir, palm: pn };
      for (const f of ['index', 'fingers', 'thumb']) {
        const info = this.bones.get(`${f}_${s}`);
        if (!info) continue;
        const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(info.restRig);
        let n = palmN.clone();
        if (f === 'thumb') n = new THREE.Vector3(0, 0, -1).add(palmN.clone().multiplyScalar(0.6)).normalize();
        const axis = new THREE.Vector3().crossVectors(dir, n).normalize();
        this.fingerAxes.set(`${f}_${s}`, axis);
      }
    }
    const j = (name: string, len: number, k: number, d: number, max: number, g = 0) => {
      const info = this.bones.get(name);
      if (info) this.jiggles.push(new Jiggle(info.bone, len, k, d, max * DEG, g));
    };
    j('hair_top', 0.12, 140, 9, 9, 0.6);
    j('hair_front', 0.1, 170, 10, 8, 0.4);
    j('hair_back', 0.12, 150, 10, 7, 0.4);
    j('cup_L', 0.1, 220, 12, 6);
    j('cup_R', 0.1, 220, 12, 6);
  }

  /**
   * Rotation (character space) that turns the rest hand so its fingers point
   * along `finger` and its palm faces `palm`.
   */
  handFrame(side: Side, finger: THREE.Vector3, palm: THREE.Vector3, out = new THREE.Quaternion()) {
    const r = this.handRest[side];
    const f1 = _v.copy(finger).normalize();
    const p1 = _v2.copy(palm).addScaledVector(f1, -palm.dot(f1)).normalize();
    const b1 = _v3.crossVectors(f1, p1);
    const m1 = _m.makeBasis(f1, p1, b1);
    const b0 = _v4.crossVectors(r.finger, r.palm);
    const m0 = new THREE.Matrix4().makeBasis(r.finger, r.palm, b0);
    m1.multiply(m0.transpose());
    return out.setFromRotationMatrix(m1);
  }

  bone(name: string) {
    const b = this.bones.get(name);
    if (!b) throw new Error(`[rig] no bone ${name}`);
    return b.bone;
  }

  has(name: string) {
    return this.bones.has(name);
  }

  worldPos(name: string, out: THREE.Vector3) {
    const b = this.bones.get(name)?.bone ?? this.root.getObjectByName(name);
    if (!b) return out.set(0, 0, 0);
    return out.setFromMatrixPosition(b.matrixWorld);
  }

  /** character space -> world */
  toWorld(v: THREE.Vector3, out: THREE.Vector3) {
    return out.copy(v).applyMatrix4(this.root.matrixWorld);
  }

  /** world -> character space */
  toRig(v: THREE.Vector3, out: THREE.Vector3) {
    _m.copy(this.root.matrixWorld).invert();
    return out.copy(v).applyMatrix4(_m);
  }

  private setDelta(info: BoneInfo, x: number, y: number, z: number) {
    if (x === 0 && y === 0 && z === 0) {
      info.bone.quaternion.copy(info.restLocal);
      return;
    }
    _e.set(x * DEG, y * DEG, z * DEG, 'YXZ');
    _q.setFromEuler(_e);
    // L = Cinv * D * C * L0
    info.bone.quaternion.copy(info.parentRestInv).multiply(_q).multiply(info.parentRest).multiply(info.restLocal);
  }

  apply(pose: Pose, dt: number) {
    // 1. FK
    for (const info of this.order) {
      const r = pose.rot[info.bone.name];
      if (r) this.setDelta(info, r.x, r.y, r.z);
      else info.bone.quaternion.copy(info.restLocal);
    }
    // 2. head attention (adds to the FK head/neck/chest)
    if (pose.lookW > 0.001) this.applyLook(pose);
    // 3. fingers
    for (const s of ['L', 'R'] as Side[]) this.applyCurl(s, pose.curl[s]);
    this.root.updateMatrixWorld(true);
    // 4. IK
    for (const s of ['L', 'R'] as Side[]) {
      const g = pose.ik[s];
      if (g.w > 0.001) this.solveArm(s, g);
      if (g.handW > 0.001) this.orientHand(s, g);
    }
    // 5. springs
    for (const j of this.jiggles) j.update(dt, this.jiggleOn);
    // 6. face
    this.applyFace(pose);
  }

  private applyLook(pose: Pose) {
    // direction to the target in character space, measured from the head
    const head = this.bones.get('head')!;
    head.bone.updateMatrixWorld(true);
    const hp = this.worldPos('head', _v3);
    hp.y += 0.16;
    const to = this.toRig(pose.look, _v2).sub(this.toRig(hp, _v4));
    const yaw = Math.atan2(to.x, to.z) / DEG;
    const pitch = -Math.atan2(to.y, Math.hypot(to.x, to.z)) / DEG;
    const w = pose.lookW;
    const cy = Math.max(-60, Math.min(60, yaw)) * w;
    const cp = Math.max(-28, Math.min(30, pitch)) * w;
    this.headAim.set(cy, cp);
    const bodyShare = 1 - pose.eyeLead * 0.5;
    const add = (name: string, k: number) => {
      const info = this.bones.get(name);
      if (!info) return;
      // compose on top of the FK result: rotate in character space about the bone's joint
      _e.set(cp * k * DEG, cy * k * DEG, 0, 'YXZ');
      _q.setFromEuler(_e);
      info.bone.quaternion.premultiply(_q2.copy(info.parentRestInv).multiply(_q).multiply(info.parentRest));
    };
    add('chest', 0.12 * bodyShare);
    add('neck', 0.33 * bodyShare);
    add('head', 0.55 * bodyShare);
    // remainder goes to the eyes
    const eyeX = Math.max(-1, Math.min(1, (cy * (1 - bodyShare) + cy * 0.25) / 22));
    const eyeY = Math.max(-1, Math.min(1, (-cp * (1 - bodyShare) - cp * 0.2) / 16));
    pose.face.lookX += eyeX * pose.eyeLead;
    pose.face.lookY += eyeY * pose.eyeLead;
  }

  private applyCurl(s: Side, c: Curl) {
    const go = (f: string, amount: number, max: number) => {
      const name = `${f}_${s}`;
      const info = this.bones.get(name);
      const axis = this.fingerAxes.get(name);
      if (!info || !axis) return;
      if (Math.abs(amount) < 1e-4) return;
      _q.setFromAxisAngle(axis, amount * max * DEG);
      info.bone.quaternion.premultiply(_q2.copy(info.parentRestInv).multiply(_q).multiply(info.parentRest));
    };
    go('index', c.index, 95);
    go('fingers', c.fingers, 100);
    go('thumb', c.thumb, 55);
  }

  private solveArm(s: Side, g: IKGoal) {
    const up = this.bones.get(`upperarm_${s}`)!.bone;
    const fo = this.bones.get(`forearm_${s}`)!.bone;
    const ha = this.bones.get(`hand_${s}`)!.bone;
    const qUp0 = _q3.copy(up.quaternion);
    const qFo0 = fo.quaternion.clone();
    const S = _v.setFromMatrixPosition(up.matrixWorld);
    const T = this.toWorld(g.pos, new THREE.Vector3());
    const P = this.toWorld(g.pole, new THREE.Vector3());
    const [a, b] = this.seg[s];
    const toT = _v2.copy(T).sub(S);
    let dist = toT.length();
    dist = Math.max(Math.abs(a - b) + 1e-4, Math.min(a + b - 1e-4, dist));
    const d = toT.normalize();
    const cosA = (a * a + dist * dist - b * b) / (2 * a * dist);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pv = _v3.copy(P).sub(S);
    pv.addScaledVector(d, -pv.dot(d));
    if (pv.lengthSq() < 1e-8) pv.set(0, -1, 0);
    pv.normalize();
    const Ed = new THREE.Vector3().copy(S).addScaledVector(d, a * cosA).addScaledVector(pv, a * sinA);
    // upper arm
    const E = _v4.setFromMatrixPosition(fo.matrixWorld);
    this.rotateWorld(up, E.clone().sub(S).normalize(), Ed.clone().sub(S).normalize());
    up.updateMatrixWorld(true);
    // forearm
    const E2 = new THREE.Vector3().setFromMatrixPosition(fo.matrixWorld);
    const W = new THREE.Vector3().setFromMatrixPosition(ha.matrixWorld);
    const Tc = new THREE.Vector3().copy(S).addScaledVector(d, dist);
    this.rotateWorld(fo, W.sub(E2).normalize(), Tc.sub(E2).normalize());
    if (g.w < 0.999) {
      up.quaternion.copy(qUp0.slerp(up.quaternion, g.w));
      fo.quaternion.copy(qFo0.slerp(fo.quaternion, g.w));
    }
    up.updateMatrixWorld(true);
  }

  /** rotate a bone so world direction `from` turns into `to` (about its joint) */
  private rotateWorld(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
    const dq = new THREE.Quaternion().setFromUnitVectors(from, to);
    const pw = new THREE.Quaternion();
    bone.parent!.getWorldQuaternion(pw);
    const bw = new THREE.Quaternion().copy(pw).multiply(bone.quaternion);
    bw.premultiply(dq);
    bone.quaternion.copy(pw.invert().multiply(bw));
  }

  private orientHand(s: Side, g: IKGoal) {
    const info = this.bones.get(`hand_${s}`)!;
    const hand = info.bone;
    // desired rig-space rotation = delta * rest
    const want = _q.copy(g.hand).multiply(info.restRig);
    const rootW = this.root.getWorldQuaternion(_q2);
    want.premultiply(rootW);
    const pw = hand.parent!.getWorldQuaternion(new THREE.Quaternion());
    const local = pw.invert().multiply(want);
    hand.quaternion.slerp(local, g.handW);
    hand.updateMatrixWorld(true);
  }

  private applyFace(pose: Pose) {
    const f = pose.face;
    const blink = Math.min(1, f.blink);
    for (const m of this.morphMeshes) {
      const idx = this.morphIndex.get(m)!;
      const inf = m.morphTargetInfluences!;
      const set = (k: string, v: number) => {
        const i = idx[k];
        if (i !== undefined) inf[i] = Math.max(0, Math.min(1, v));
      };
      const n = m.name;
      if (n.startsWith('Eye')) {
        const closed = Math.min(1, f.closed);
        set('blink', blink * (1 - closed));
        set('closed', closed);
        set('happy', f.happy * (1 - blink) * (1 - closed));
        set('wide', f.wide * (1 - blink));
        set('look_right', Math.max(0, -f.lookX));
        set('look_left', Math.max(0, f.lookX));
        set('look_up', Math.max(0, f.lookY));
        set('look_down', Math.max(0, -f.lookY) + blink * 0.0);
      } else if (n.startsWith('Brow')) {
        set('up', f.browUp + f.wide * 0.6);
        set('down', f.browDown);
        set('angry', f.angry);
        set('sad', f.sad);
      } else if (n.startsWith('Mouth')) {
        set('open', f.open);
        set('o', f.o);
        set('flat', f.flat);
        set('grin', f.grin + f.happy * 0.35);
        set('frown', f.frown);
      }
    }
  }
}
