import * as THREE from 'three';
import { INK, toward, type Kit } from './kit';
import { ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, createInkMaterial, grainUniforms } from '../stipple/ink';
import { createLamp } from '../stipple/lamp';
import { Spring } from '../../motion/spring';
import { TECH_ACTIVE } from '../palette';
import { smooth } from './motion';

/**
 * The seal of whipped cream (build_dessert.py): on the homepage's dessert, on
 * the page about how all this was made, and once more beside the printer at
 * the end. It breathes and blinks, and looks where a scene tells it to.
 *
 * Its face is a rigid part that turns about its neck; the cream's own shader
 * gives way by the same turn, more the higher up. What it feels is a matter of
 * millimetres: where the edge of a lid is, and which way one thin line bends.
 *
 * When it concentrates it does so with everything it has: the two spots over
 * its eyes draw out into brows and come down toward the nose, its cheeks puff,
 * its mouth gets small, and it leans in. At rest none of that is to be seen.
 */

/** the middle of the turning part (its own frame), and between which heights the cream twists */
const NECK = new THREE.Vector3(0, 0.12, -0.02);
const LOW = 0.02;
const HIGH = 0.2;

/** the cream gives way: the same turn, nod, lean and stretch as the face gets (Seal.pose), and leaning forward the way it faces */
const GIVE = /* glsl */ `
uniform vec4 uPose;
uniform float uFore;
void give(inout vec3 p, inout vec3 n) {
  float k = smoothstep(${LOW.toFixed(3)}, ${HIGH.toFixed(3)}, p.y);
  vec3 c = vec3(${NECK.x.toFixed(3)}, ${NECK.y.toFixed(3)}, ${NECK.z.toFixed(3)});
  float cy = cos(uPose.x * k), sy = sin(uPose.x * k);
  float cx = cos(uPose.y * k), sx = sin(uPose.y * k);
  float cz = cos(uPose.z * k), sz = sin(uPose.z * k);
  mat3 m = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx) * mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
  p = m * (p + vec3(0.0, 0.0, uFore * k) - c) + c;
  n = m * n;
  float tall = 1.0 + uPose.w;
  float wide = 1.0 / sqrt(tall);
  p = vec3(p.x * wide, p.y * tall, p.z * wide);
  n = normalize(vec3(n.x / wide, n.y / tall, n.z / wide));
}
`;
/** (under the helmet it is darker: the model knows both ways) */
const cream = (helmet: boolean) => `${GIVE}
uniform float uPuff;
// a cheek: it swells beside the muzzle, never under it
void puff(vec2 mid, inout vec3 p, inout vec3 n) {
  vec2 d = (p.xy - mid) / vec2(0.064, 0.056);
  float h = 0.034 * uPuff * exp(-dot(d, d)) * smoothstep(0.0, 0.1, p.z);
  vec3 g = vec3(-2.0 * h * d / vec2(0.064, 0.056), 0.0);
  p += n * h;
  n = normalize(n - (g - n * dot(g, n)));
}
void deform(inout vec3 p, inout vec3 n) {
  ${helmet ? 'vBaked.x = color.b;' : ''}
  if (uPuff > 0.001) {
    puff(vec2(-0.158, 0.203), p, n);
    puff(vec2(0.162, 0.206), p, n);
  }
  give(p, n);
}
`;

/**
 * An eye: a dark bead, and the lids painted on it. Wide open, the upper one is
 * above it. It can sink, and slant toward the nose; the lower one can rise.
 * Shut, only an arc is left: hanging when it enjoys something, standing when
 * it beams.
 */
const EYE = /* glsl */ `
uniform vec4 uLids;
uniform float uFlat;
uniform float uBold;
uniform float uSide;
uniform vec3 uHalf;
uniform vec2 uGaze;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec2 q = at.xy / uHalf.xy;
  float open = uLids.x;
  float wide = smoothstep(0.0, 0.5, open);
  float x2 = q.x * q.x;
  // high in the middle and lower on the outside while it is open
  float arc = mix(mix(-0.34 + 0.5 * x2 + 0.36 * uBold, 0.3 - 0.86 * x2, uLids.w), mix(-0.34, 1.22, open) - 0.34 * (1.0 - uFlat) * x2, wide);
  float edge = arc - 0.14 * q.x * uSide * smoothstep(0.1, 0.5, open) * (1.0 - min(open, 1.0)) * 2.0 * (1.0 - uFlat) + uLids.y * q.x * uSide * wide;
  float under = mix(-1.4, -0.3, uLids.z) - 0.16 * x2;
  float aa = fwidth(q.y) * 0.8;
  float ball = smoothstep(edge + aa, edge - aa, q.y) * smoothstep(under - aa, under + aa, q.y);
  // (the line of a shut eye thins out toward its ends)
  float thin = mix(0.09, 0.15 - 0.09 * x2, max(uLids.w, 0.35)) + 0.07 * uBold * (1.0 - 0.6 * x2);
  float line = (1.0 - smoothstep(thin, thin + aa * 1.6, abs(q.y - edge))) * (1.0 - smoothstep(0.86, 0.98, abs(q.x)));
  float dark = mix(line, ball, smoothstep(0.02, 0.22, open));
  // it sits in the cream: no rim of its own, and a glint where it is wet (under the lid, however low that is)
  vec2 glint = vec2(-0.26 + 0.78 * uLids.y * max(uSide, 0.0), 0.2 - 0.46 * uLids.y);
  float wet = (1.0 - smoothstep(0.13, 0.2, length((q - glint - uGaze) * vec2(1.0, 0.9)))) * ball * smoothstep(0.3, 0.6, open);
  hi = mix(mix(hi, vec3(0.012, 0.009, 0.007), dark), vec3(0.9), wet);
  lo = mix(mix(lo, vec3(0.004, 0.003, 0.002), dark), vec3(0.9), wet);
  soft = mix(soft, 0.2, dark);
  gloss = 0.0;
}
`;

/** the mouth: one line on a skin just over the cream. It bends up or lies flat, and it can open. `ink`: what it is drawn with */
export function createMouth(mid: THREE.Vector3, pose: THREE.IUniform, unit: number, ink = new THREE.Color().setRGB(0.036, 0.024, 0.017), fore: THREE.IUniform = { value: 0 }) {
  return new THREE.ShaderMaterial({
    name: 'stage:mouth',
    transparent: true,
    depthWrite: false,
    uniforms: { ...envUniforms(), ...grainUniforms(), uPose: pose, uFore: fore, uMid: { value: mid }, uUnit: { value: unit }, uSmile: { value: 0 }, uAsk: { value: 0 }, uAja: { value: 0 }, uSmall: { value: 0 }, uAppear: { value: 1 }, uInk: { value: ink } },
    vertexShader: /* glsl */ `
${GIVE}
uniform vec3 uMid;
uniform float uUnit;
varying vec2 vAt;
varying vec3 vRest;
varying vec3 vPv;
varying float vFront;
void main() {
  vec3 p = position;
  vec3 n = normal;
  vAt = position.xy - uMid.xy;
  vRest = position * uUnit;
  give(p, n);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vPv = mv.xyz;
  vFront = dot(normalize(normalMatrix * n), normalize(-mv.xyz));
  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
uniform float uSmile;
uniform float uAsk;
uniform float uAja;
uniform float uSmall;
uniform float uAppear;
uniform vec3 uInk;
varying vec2 vAt;
varying vec3 vRest;
varying vec3 vPv;
varying float vFront;
#ifdef CUT
uniform vec4 uCut;
#endif
void main() {
  #ifdef CUT
  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;
  #endif
  if (uAppear < 1.0 && grainOf(vRest) > uAppear * 1.02 - 0.01) discard;
  // half as wide as this; the more it smiles, the wider
  float w = (0.0325 + 0.0065 * abs(uSmile)) * (1.0 - 0.46 * uSmall) - 0.012 * uAja;
  float x = vAt.x / w;
  float bend = 0.0145 * uSmile * (x * x - 0.45) + 0.0045 * uAsk * x + 0.004;
  float d = vAt.y - bend;
  float aa = fwidth(vAt.y) * 0.75;
  float thick = 0.0034 * (1.0 + 0.3 * uSmall) * (1.0 - 0.5 * x * x);
  float line = (1.0 - smoothstep(thick - aa, thick + aa, abs(d))) * (1.0 - smoothstep(0.92, 1.04, abs(x)));
  // open: from that line down
  vec2 r = vec2(0.0185, 0.019) * uAja + 1e-4;
  float in_ = length(vec2(vAt.x, vAt.y - 0.002 + r.y * 0.55) / r);
  float ab = fwidth(in_) * 0.8;
  float hole = (1.0 - smoothstep(1.0 - ab, 1.0 + ab, in_)) * step(0.02, uAja);
  float a = max(line, hole);
  vec3 col = mix(uInk, vec3(0.082, 0.016, 0.012), hole);
  float tongue = hole * (1.0 - smoothstep(0.5, 0.62, length(vec2(vAt.x, vAt.y + r.y * 1.02) / (r * vec2(0.92, 0.86)))));
  col = mix(col, vec3(0.42, 0.085, 0.065), tongue);
  gl_FragColor = vec4(col, a * smoothstep(0.02, 0.2, vFront));
  #include <colorspace_fragment>
}
`,
  });
}

/**
 * What a face can do. open: how far the eyes are (1: awake); slant: the upper lids, toward the nose; low: the
 * lower ones, risen; joy: how shut eyes bend, and bold: how strongly they are drawn; flat: a lid without a curve;
 * wide: how large the eyes are;
 * smile: the mouth, -1..1; ask: one corner of it; aja: how far it is open; small: how small it is made;
 * brow: how much of its brows there is; tilt: how far their inner ends are down (rad); press: how low they sit;
 * puff: its cheeks
 */
export interface Face {
  open: number;
  slant: number;
  low: number;
  joy: number;
  bold: number;
  flat: number;
  wide: number;
  smile: number;
  ask: number;
  aja: number;
  small: number;
  brow: number;
  tilt: number;
  press: number;
  puff: number;
}

const plain: Face = { open: 0.94, slant: 0, low: 0, joy: 0, bold: 0, flat: 0, wide: 1, smile: 0.72, ask: 0, aja: 0, small: 0, brow: 0, tilt: 0, press: 0, puff: 0 };
export const FEELS = {
  /** at rest: awake, a little smile */
  happy: plain,
  /** something is good: its eyes are shut */
  content: { ...plain, open: 0, smile: 1 },
  curious: { ...plain, open: 1, wide: 1.13, smile: 0.5 },
  /** it has made up its mind */
  willed: { ...plain, open: 0.9, slant: 0.4, low: 0.12, flat: 0.3, brow: 1, tilt: 0.4, press: 0.3, smile: 0.4, small: 0.5 },
  /** nothing in the world matters but this strawberry: it holds its breath */
  focused: { ...plain, open: 0.76, slant: 0.52, low: 0.46, flat: 0.4, brow: 1, tilt: 0.48, press: 0.65, puff: 0.8, smile: -0.22, small: 0.85 },
  /** and even less so now */
  strained: { ...plain, open: 0.66, slant: 0.6, low: 0.62, flat: 0.4, brow: 1, tilt: 0.56, press: 1, puff: 1, smile: -0.5, small: 0.95 },
  /** that was not its mouth */
  unmoved: { ...plain, open: 0.5, flat: 1, low: 0.06, brow: 1, press: 0.45, smile: -0.12, ask: 0.5 },
  hungry: { ...plain, open: 0.86, slant: 0.4, low: 0.2, flat: 0.3, brow: 1, tilt: 0.42, press: 0.4, smile: 0.2, aja: 1 },
  /** its mouth is full, and it is good */
  chews: { ...plain, open: 0, bold: 1, smile: 1, puff: 0.8 },
  savours: { ...plain, open: 0, bold: 1, smile: 1 },
  proud: { ...plain, open: 0, joy: 1, smile: 1 },
  asleep: { ...plain, open: 0, smile: 0.35 },
} satisfies Record<string, Face>;
export type Feeling = keyof typeof FEELS;

const FACE = ['eye_l', 'eye_r', 'nose', 'muzzle', 'freckles', 'spots', 'whiskers'];
const HELMET = ['helm', 'helm_dark', 'helm_lamp', 'plug'];
const E = new THREE.Euler();
const M = new THREE.Matrix4();
const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const OUT = new THREE.Vector3(0, 0, 1);

/** a brow: a short stroke that thins out toward its ends, a little bent like what it lies on (as long as this; x outward) */
const BROW = 0.086;
function browShape() {
  const [long, around] = [18, 8];
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= long; i++) {
    const u = (i / long) * 2 - 1;
    // (thickest near the nose)
    const r = 0.0088 * Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.6), 0.6) * (1 - 0.22 * u) + 1e-4;
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      at.push((u * BROW) / 2, 0.0065 * (1 - u * u) + Math.cos(a) * r, -0.007 * u * u + Math.sin(a) * r * 0.55);
      if (i < long) index.push(i * around + j, i * around + ((j + 1) % around), (i + 1) * around + j, i * around + ((j + 1) % around), (i + 1) * around + ((j + 1) % around), (i + 1) * around + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class Seal {
  readonly body: THREE.Mesh;
  readonly face: THREE.Object3D[] = [];
  readonly turn = new Spring(0, { frequency: 1.5, damping: 0.82 });
  readonly nod = new Spring(0, { frequency: 1.7, damping: 0.8 });
  readonly lean = new Spring(0, { frequency: 1.6, damping: 0.5 });
  readonly tall = new Spring(0, { frequency: 3.4, damping: 0.42 });
  /** how far it leans forward, the way it looks (its own metres) */
  readonly fore = new Spring(0, { frequency: 1.5, damping: 0.78 });
  /** where its eyes go before its head does (-1..1 each way) */
  readonly gaze = { x: 0, y: 0 };
  /** what its face does, where that is going, and how far a blink has shut its eyes */
  private readonly now: Face = { ...plain };
  private want: Face = { ...plain };
  feeling: Feeling = 'happy';
  private shut = 0;
  private blinking = 1;
  nextBlink = 4;
  readonly material: THREE.ShaderMaterial;
  /** the light on its helmet, 0..1 (nothing without one) */
  readonly lamp: THREE.ShaderMaterial | null = null;
  /** where the cable leaves the helmet: a node of its own, z pointing out */
  readonly plug: THREE.Object3D;
  /** what is rigid of it: its face, about its neck */
  readonly head = new THREE.Group();
  private readonly cap = new THREE.Group();
  private readonly pose = { value: new THREE.Vector4() };
  private readonly uFore = { value: 0 };
  private readonly uPuff = { value: 0 };
  private readonly u = { uLids: { value: new THREE.Vector4(1, 0, 0, 0) }, uFlat: { value: 0 }, uBold: { value: 0 }, uGaze: { value: new THREE.Vector2() } };
  private readonly mouth: THREE.ShaderMaterial;
  private readonly eyes: { o: THREE.Object3D; at: THREE.Vector3; brow: THREE.Mesh; side: number }[] = [];
  private readonly look = new THREE.Vector2();

  /** `kit`: the dessert's model; `unit`: how much larger it stands than it was made; `helmet`: whether it wears one */
  constructor(kit: Kit, unit = 1, helmet = true) {
    this.body = kit.get('seal');
    const look = { ...INK.cream, from: 0.46, to: -0.12, soft: 0.5, ao: 1, edge: 0.2 };
    this.material = createInkMaterial({ ...look, baked: true, deform: cream(helmet) }, { uPose: this.pose, uFore: this.uFore, uPuff: this.uPuff });
    this.body.material = kit.own(this.material);
    kit.get('muzzle').material = kit.own(createInkMaterial({ ...look, baked: true, tone: 0.92 }));
    this.body.add(this.head);
    this.head.position.copy(NECK);
    for (const n of FACE) {
      const o = kit.get(n);
      this.head.add(o);
      o.position.sub(NECK);
      this.face.push(o);
    }
    const shape = browShape();
    for (const n of ['eye_l', 'eye_r']) {
      const eye = kit.get(n);
      const brow = new THREE.Mesh(shape);
      brow.name = n.replace('eye', 'brow');
      brow.visible = false;
      kit.dress(brow, { as: 'ink', light: ['#3A2E25', '#3A2E25'], dark: ['#17110D', '#17110D'], plain: true, soft: 1, ao: 0, edge: 0 });
      this.head.add(brow);
      eye.material = kit.own(createInkMaterial({ ...look, paint: EYE }, { ...this.u, uSide: { value: n === 'eye_l' ? -1 : 1 }, uHalf: { value: new THREE.Vector3(...(eye.userData.half as [number, number, number])) } }));
      this.eyes.push({ o: eye, at: eye.position.clone(), brow, side: n === 'eye_l' ? -1 : 1 });
    }
    // the mouth lies on the cream and moves with it, not with the head
    const mouth = kit.get('mouth');
    this.mouth = createMouth(new THREE.Vector3(...(mouth.userData.at as [number, number, number])), this.pose, unit, undefined, this.uFore);
    mouth.material = kit.own(this.mouth);
    mouth.renderOrder = 1;
    this.face.push(mouth);
    this.plug = kit.get('plug');
    for (const n of HELMET) {
      const o = kit.get(n);
      this.cap.add(o);
      o.visible = helmet;
    }
    this.cap.matrixAutoUpdate = false;
    this.body.add(this.cap);
    if (helmet) {
      this.lamp = createLamp(TECH_ACTIVE, '#141A17');
      kit.get('helm_lamp').material = kit.own(this.lamp);
    }
  }

  /** what it feels; `at_once`: without the way there */
  feel(name: Feeling, atOnce = false) {
    this.feeling = name;
    this.want = FEELS[name];
    if (atOnce) Object.assign(this.now, this.want);
  }

  blink() {
    if (this.blinking >= 1) this.blinking = 0;
  }

  /** at rest, looking straight ahead */
  rest(feeling: Feeling = 'happy') {
    for (const s of [this.turn, this.nod, this.lean, this.tall, this.fore]) s.snap(0);
    this.feel(feeling, true);
    this.gaze.x = this.gaze.y = 0;
    this.look.set(0, 0);
    this.shut = 0;
    this.blinking = 1;
  }

  /** the face follows what it feels; `t`: the scene's own time, for how long until the next blink */
  lid(dt: number, t: number, live: boolean) {
    const { now, want } = this;
    for (const k of Object.keys(now) as (keyof Face)[]) now[k] = toward(now[k], want[k], k === 'open' ? (want.open > now.open ? 15 : 11) : k === 'aja' ? 16 : 10, dt);
    this.look.set(toward(this.look.x, this.gaze.x, 9, dt), toward(this.look.y, this.gaze.y, 9, dt));
    this.nextBlink -= dt;
    if (this.nextBlink < 0 && live) {
      if (want.open > 0.4) this.blink();
      this.nextBlink = 4.2 + 4.6 * Math.abs(Math.sin(t * 7.3));
    }
    if (this.blinking < 1) {
      this.blinking = Math.min(1, this.blinking + dt / 0.2);
      this.shut = Math.sin(Math.PI * smooth(this.blinking));
    }
  }

  /** the body goes on; `t`: the scene's own time, for its breath */
  step(dt: number, t: number) {
    for (const s of [this.turn, this.nod, this.lean, this.tall, this.fore]) s.step(dt);
    const tall = this.tall.value + 0.006 * Math.sin(t * 1.5);
    const [x, y, z] = [this.turn.value, this.nod.value, this.lean.value];
    this.pose.value.set(x, y, z, tall);
    const wide = 1 / Math.sqrt(1 + tall);
    this.head.rotation.copy(E.set(y, x, z, 'YXZ'));
    this.uFore.value = this.fore.value;
    this.head.position.set(NECK.x * wide, NECK.y * (1 + tall), NECK.z * wide).add(V.set(0, 0, this.fore.value).applyEuler(E));
    // (the helmet sits on cream that gives way: it goes exactly where that goes)
    this.cap.matrix
      .makeScale(wide, 1 + tall, wide)
      .multiply(M.makeTranslation(NECK.x, NECK.y, NECK.z))
      .multiply(M.makeRotationFromEuler(E))
      .multiply(M.makeTranslation(-NECK.x, -NECK.y, this.fore.value - NECK.z));
    const { now, u, mouth, look } = this;
    this.uPuff.value = now.puff;
    u.uLids.value.set(now.open * (1 - this.shut), now.slant, now.low, now.joy);
    u.uFlat.value = now.flat;
    u.uBold.value = now.bold;
    // (the glints stay toward the viewer when it turns away in earnest)
    u.uGaze.value.set(look.x * 0.1 - x * 0.42 * now.brow, look.y * (0.1 - 0.05 * now.brow) + 0.2 * now.brow);
    for (const { o, at, brow, side } of this.eyes) {
      o.position.set(at.x + look.x * 0.0048, at.y + look.y * 0.004, at.z);
      o.scale.setScalar(now.wide);
      // the brows lie on the cream over the eyes, turned the way those are
      brow.visible = now.brow > 0.02;
      if (!brow.visible) continue;
      brow.quaternion.copy(o.quaternion).multiply(Q.setFromAxisAngle(OUT, side * now.tilt));
      brow.position.copy(at).add(V.set(side * 0.004, 0.068 - 0.02 * now.press, 0.0125).applyQuaternion(o.quaternion));
      brow.scale.set(side * now.brow, 0.4 + 0.6 * now.brow, 0.4 + 0.6 * now.brow);
    }
    mouth.uniforms.uSmile.value = now.smile;
    mouth.uniforms.uAsk.value = now.ask;
    mouth.uniforms.uAja.value = now.aja;
    mouth.uniforms.uSmall.value = now.small;
  }
}

