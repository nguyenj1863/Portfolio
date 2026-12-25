import * as THREE from 'three';
import { INK, toward, type Kit } from './kit';
import { createInkMaterial } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { smooth } from './motion';

/**
 * The seal of whipped cream (build_dessert.py): on the homepage's dessert, and
 * once more beside the printer at the end. It breathes, dozes and blinks, and
 * looks where a scene tells it to.
 *
 * Its face is a rigid part that turns about its neck; the cream's own shader
 * gives way by the same turn, more the higher up.
 */

/** the middle of the turning part (its own frame), and between which heights the cream twists */
const NECK = new THREE.Vector3(0, 0.12, -0.02);
const LOW = 0.02;
const HIGH = 0.2;
/** how far its eyes are open: dozing, and awake */
export const DOZE = 0.66;
export const AWAKE = 1;

/** the cream gives way: the same turn, nod, lean and stretch as the face gets (Seal.pose). `dollop`: it can also still be the spoonful it was made of */
const cream = (dollop: boolean) => /* glsl */ `
uniform vec4 uPose;
${dollop ? 'attribute vec3 aFrom;\nattribute vec3 aFromN;\nuniform float uShape;' : ''}
void deform(inout vec3 p, inout vec3 n) {
  ${
    dollop
      ? `p = mix(aFrom, p, uShape);
  n = normalize(mix(aFromN, n, uShape));
  // the shadows under its face come with the face
  vBaked = mix(vec2(1.0), vBaked, uShape);`
      : ''
  }
  float k = smoothstep(${LOW.toFixed(3)}, ${HIGH.toFixed(3)}, p.y);
  vec3 c = vec3(${NECK.x.toFixed(3)}, ${NECK.y.toFixed(3)}, ${NECK.z.toFixed(3)});
  float cy = cos(uPose.x * k), sy = sin(uPose.x * k);
  float cx = cos(uPose.y * k), sx = sin(uPose.y * k);
  float cz = cos(uPose.z * k), sz = sin(uPose.z * k);
  mat3 m = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx) * mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
  p = m * (p - c) + c;
  n = m * n;
  float tall = 1.0 + uPose.w;
  float wide = 1.0 / sqrt(tall);
  p = vec3(p.x * wide, p.y * tall, p.z * wide);
  n = normalize(vec3(n.x / wide, n.y / tall, n.z / wide));
}
`;

/**
 * An eye: a dark bead, and the lid painted on it. Open, the lid's edge is
 * above it; dozing, it hangs a little over the top; shut, only a soft arc is
 * left.
 */
const EYE = /* glsl */ `
uniform float uOpen;
uniform float uSide;
uniform vec3 uHalf;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec2 q = at.xy / uHalf.xy;
  // high in the middle and lower on the outside while it is open, a smile when it is shut
  float edge = mix(-0.34, 1.22, uOpen) + mix(0.5, -0.34, smoothstep(0.0, 0.5, uOpen)) * q.x * q.x - 0.14 * q.x * uSide * smoothstep(0.1, 0.5, uOpen) * (1.0 - uOpen) * 2.0;
  float aa = fwidth(q.y) * 0.8;
  float ball = smoothstep(edge + aa, edge - aa, q.y);
  float line = 1.0 - smoothstep(0.09, 0.09 + aa * 1.6, abs(q.y - edge));
  float dark = mix(line, ball, smoothstep(0.02, 0.22, uOpen));
  // it sits in the cream: no rim of its own, and a glint where it is wet
  float wet = (1.0 - smoothstep(0.13, 0.2, length((q - vec2(-0.26, 0.2)) * vec2(1.0, 0.9)))) * ball * smoothstep(0.3, 0.6, uOpen);
  hi = mix(mix(hi, vec3(0.012, 0.009, 0.007), dark), vec3(0.9), wet);
  lo = mix(mix(lo, vec3(0.004, 0.003, 0.002), dark), vec3(0.9), wet);
  soft = mix(soft, 0.2, dark);
  gloss = 0.0;
}
`;

const FACE = ['eye_l', 'eye_r', 'nose', 'muzzle', 'freckles', 'spots', 'whiskers'];
const E = new THREE.Euler();

export class Seal {
  readonly body: THREE.Mesh;
  readonly face: THREE.Object3D[] = [];
  readonly turn = new Spring(0, { frequency: 1.5, damping: 0.82 });
  readonly nod = new Spring(0, { frequency: 1.7, damping: 0.8 });
  readonly lean = new Spring(0, { frequency: 1.6, damping: 0.5 });
  readonly tall = new Spring(0, { frequency: 3.4, damping: 0.42 });
  /** how far its eyes are open (1 wide), where that is going, and how far a blink has shut them */
  open = DOZE;
  want = DOZE;
  shut = 0;
  private blinking = 1;
  nextBlink = 4;
  readonly material: THREE.ShaderMaterial;
  private readonly head = new THREE.Group();
  private readonly lids = { value: DOZE };

  /** `kit`: the dessert's model; `dollop`: its geometry knows the shape it was made of (aFrom, aFromN) */
  constructor(kit: Kit, dollop = false) {
    this.body = kit.get('seal');
    const look = { ...INK.cream, from: 0.46, to: -0.12, soft: 0.5, ao: 1, edge: 0.2 };
    this.material = createInkMaterial({ ...look, baked: true, deform: cream(dollop) }, { uPose: { value: new THREE.Vector4() }, ...(dollop ? { uShape: { value: 1 } } : {}) });
    this.body.material = kit.own(this.material);
    kit.get('muzzle').material = kit.own(createInkMaterial({ ...look, baked: true, tone: 0.92 }));
    for (const n of ['eye_l', 'eye_r']) {
      const eye = kit.get(n);
      eye.material = kit.own(createInkMaterial({ ...look, paint: EYE }, { uOpen: this.lids, uSide: { value: n === 'eye_l' ? -1 : 1 }, uHalf: { value: new THREE.Vector3(...(eye.userData.half as [number, number, number])) } }));
    }
    this.body.add(this.head);
    this.head.position.copy(NECK);
    for (const n of FACE) {
      const o = kit.get(n);
      this.head.add(o);
      o.position.sub(NECK);
      this.face.push(o);
    }
  }

  blink() {
    if (this.blinking >= 1) this.blinking = 0;
  }

  /** dozing, looking straight ahead */
  rest() {
    for (const s of [this.turn, this.nod, this.lean, this.tall]) s.snap(0);
    this.open = this.want = DOZE;
    this.shut = 0;
    this.blinking = 1;
  }

  /** its eyelids; `t`: the scene's own time, for how long until the next blink */
  lid(dt: number, t: number, live: boolean) {
    this.open = toward(this.open, this.want, this.want > this.open ? 16 : 3.2, dt);
    this.nextBlink -= dt;
    if (this.nextBlink < 0 && live) {
      this.blink();
      this.nextBlink = 4.2 + 4.6 * Math.abs(Math.sin(t * 7.3));
    }
    if (this.blinking < 1) {
      this.blinking = Math.min(1, this.blinking + dt / 0.2);
      this.shut = Math.sin(Math.PI * smooth(this.blinking));
    }
  }

  /** the body goes on; `breath` 0 keeps it still */
  step(dt: number, t: number, breath = 1) {
    for (const s of [this.turn, this.nod, this.lean, this.tall]) s.step(dt);
    const tall = this.tall.value + 0.006 * breath * Math.sin(t * 1.5);
    const [x, y, z] = [this.turn.value, this.nod.value, this.lean.value];
    (this.material.uniforms.uPose.value as THREE.Vector4).set(x, y, z, tall);
    const wide = 1 / Math.sqrt(1 + tall);
    this.head.position.set(NECK.x * wide, NECK.y * (1 + tall), NECK.z * wide);
    this.head.rotation.copy(E.set(y, x, z, 'YXZ'));
    this.lids.value = this.open * (1 - this.shut);
  }
}
