import * as THREE from 'three';
import { LEG, between, hipsAt, leaps, runs, swing } from './chromaticity.gait';
import { ENDS, JOINTS, JOINT_NAMES, LANTERNS, levelGeometry, type Joint } from './chromaticity.level';
import { GAP, LAP, STAND, lapped, type Runner } from './chromaticity.run';
import { lerp, smooth, win } from './motion';

/**
 * The game's world behind the window of the set. It is the real level, forty
 * metres of it, folded into less than half a metre the way a stage set is
 * built: what is further away is smaller and lies less deep. Seen from the
 * front it looks exactly as it does through the game's own camera; seen from
 * the side the near things move against the far ones, because they are there.
 *
 * The folding is one projective matrix, so straight edges stay straight, and
 * all of it is one mesh in the game's own colours.
 *
 * The runner stays in front of the camera and the level comes toward them: a
 * piece that has gone by starts again in the dark at the far end.
 */

/** the game's camera, behind the player, a little above and to the right */
export const EYE = new THREE.Vector3(1.35, 2.75, -9.05);
const LOOK = new THREE.Vector3(0.35, 1.32, -19);
const FOV = 45;
/** what lies in the opening, and what lies at the very back (from the camera, in the game's units) */
const NEAR = 3.05;
const FAR = 40;

const VERT = /* glsl */ `
attribute vec3 color;
attribute vec3 part;
uniform mat4 uFold;
uniform mat4 uJoint[${JOINT_NAMES.length + 1}];
uniform vec2 uWay;
varying vec3 vP;
varying vec3 vC;
varying vec2 vPart;
varying vec4 vAt;
void main() {
  vec4 p = uJoint[int(part.x + 0.5)] * vec4(position, 1.0);
  // what is on the lap: how far it has come, and how far the camera has gone up
  if (part.z < -0.5) {
    p.z += uWay.x - ${LAP.toFixed(1)} * floor((part.z + uWay.x - (${(ENDS - LAP).toFixed(1)})) / ${LAP.toFixed(1)});
    p.y -= uWay.y;
  }
  vP = p.xyz;
  vC = color;
  vPart = part.xy;
  vAt = uFold * p;
  gl_Position = projectionMatrix * modelViewMatrix * vAt;
}
`;

const FRAG = /* glsl */ `
uniform vec2 uHalf;
uniform vec3 uEye;
uniform vec3 uGem;
uniform vec3 uGemColor;
uniform float uGemK;
uniform float uCome;
uniform vec2 uGap;
uniform vec3 uFeet;
uniform vec3 uLantern[${LANTERNS.length}];
varying vec3 vP;
varying vec3 vC;
varying vec2 vPart;
varying vec4 vAt;
vec3 lamp(vec3 at, vec3 color, float reach, vec3 n) {
  vec3 l = at - vP;
  float d = length(l);
  float edge = clamp(1.0 - pow(d / reach, 4.0), 0.0, 1.0);
  return color * edge * edge / (0.6 + d * d * 0.32) * (0.18 + 0.82 * max(dot(n, l / d), 0.0));
}
void main() {
  vec3 at = vAt.xyz / vAt.w;
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
  // it ends where the set does, round corners and all
  if (at.z > 0.0 || length(max(abs(at.xy) - uHalf + 0.03, 0.0)) > 0.03) discard;
  vec3 eye = uEye - vP;
  float far = length(eye);
  eye /= far;
  if (dot(n, eye) < 0.0) n = -n;
  bool who = vPart.x > 0.5;
  // the cave's own light: blue from everywhere, a little more from the front and above
  vec3 light = vec3(0.56, 0.7, 1.0) * (0.62 + 0.3 * n.y) + vec3(0.95, 1.05, 1.25) * 0.8 * max(dot(n, normalize(vec3(0.42, 0.78, 0.46))), 0.0);
  light += lamp(vec3(0.0, uGap), vec3(0.24, 1.0, 1.25) * 1.5, 5.0, n);
  for (int i = 0; i < ${LANTERNS.length}; i++) light += lamp(uLantern[i], vec3(1.35, 0.62, 0.2) * 3.4, 10.0, n);
  light += lamp(uGem, uGemColor * uGemK, 11.0, n);
  // the runner wears black: a cool light from behind the camera picks them out of the dark
  if (who) light = light * 0.5 + vec3(0.7, 0.82, 1.0) * 0.3 * max(dot(n, eye), 0.0) + uGemColor * uGemK * 0.035;
  // and they stand on what they run over
  else light *= 1.0 - uFeet.z * smoothstep(0.62, 0.12, length((vP.xz - uFeet.xy) * vec2(1.0, 0.82))) * step(0.5, n.y);
  vec3 c = vC * light + vC * vPart.y;
  // the cave gets lost in the dark, and what comes, comes out of it
  c = mix(vec3(0.0085, 0.0125, 0.026), c, exp(-pow(max(far - 9.0, 0.0) / 24.0, 1.25)) * (1.0 - smoothstep(25.0, 35.0, far)));
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  gl_FragColor = vec4(c * uCome, 1.0);
  #include <colorspace_fragment>
}
`;

const M = new THREE.Matrix4();
const HERE = new THREE.Matrix4();
const TORSO = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const AIM = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);
const DOWN = new THREE.Vector3(0, -1, 0);
/** to a joint, from the one it hangs on */
const to = (n: Joint) => M.makeTranslation(JOINTS[n][0], JOINTS[n][1], JOINTS[n][2]);

/** what else there is to know about the runner */
export interface Doing {
  /** 0..1: an arm is up and points at the crystal; 0..1: what the shot does to it */
  aims: number;
  kick: number;
}

export class Cave {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** from the game's place of a thing to its place behind the window, and back */
  readonly fold = new THREE.Matrix4();
  readonly unfold = new THREE.Matrix4();
  /** where the light of the crystal is (in the game), its colour, and how bright it is */
  readonly gem = new THREE.Vector3(1, 2, -16);
  readonly gemColor = new THREE.Color();
  private readonly joints = JOINT_NAMES.map(() => new THREE.Matrix4());
  private readonly of = Object.fromEntries(JOINT_NAMES.map((n, i) => [n, this.joints[i]])) as Record<Joint, THREE.Matrix4>;
  private readonly size: number;

  /** `w`, `h`: the opening; the cave goes on for `more` behind its edges */
  constructor(w: number, h: number, deep: number, more: number) {
    const f = 1 / Math.tan((FOV * Math.PI) / 360);
    this.size = (h / 2) * f;
    const k = deep / (1 - NEAR / FAR);
    const view = new THREE.Matrix4().lookAt(EYE, LOOK, new THREE.Vector3(0, 1, 0)).setPosition(EYE).invert();
    this.fold.set(this.size, 0, 0, 0, 0, this.size, 0, 0, 0, 0, k, k * NEAR, 0, 0, -1, 0).multiply(view);
    this.unfold.copy(this.fold).invert();
    this.mesh = new THREE.Mesh(
      levelGeometry(),
      new THREE.ShaderMaterial({
        name: 'stage:cave',
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          uFold: { value: this.fold },
          uJoint: { value: [new THREE.Matrix4(), ...this.joints] },
          uWay: { value: new THREE.Vector2() },
          uGap: { value: new THREE.Vector2() },
          uFeet: { value: new THREE.Vector3() },
          uHalf: { value: new THREE.Vector2(w / 2 + more, h / 2 + more * 0.7) },
          uEye: { value: EYE },
          uGem: { value: this.gem },
          uGemColor: { value: this.gemColor },
          uGemK: { value: 1 },
          uCome: { value: 1 },
          uLantern: { value: LANTERNS.map((p) => new THREE.Vector3(...p)) },
        },
      }),
    );
    this.mesh.name = 'cave';
    this.mesh.frustumCulled = false;
  }

  get uniforms() {
    return this.mesh.material.uniforms;
  }

  /** where something in the game is behind the window; how large a metre is there */
  at(p: THREE.Vector3, out: THREE.Vector3) {
    const e = this.fold.elements;
    const w = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15];
    out.copy(p).applyMatrix4(this.fold);
    return this.size / w;
  }

  /** the runner's pieces and the ground under them; `gem`: what they aim at */
  pose(r: Runner, doing: Doing) {
    const u = this.uniforms;
    (u.uWay.value as THREE.Vector2).set(r.way, r.rise);
    (u.uGap.value as THREE.Vector2).set(-0.1 - r.rise, lapped((GAP.from + GAP.to) / 2 + r.way, ENDS - LAP));
    (u.uLantern.value as THREE.Vector3[]).forEach((l, i) => l.set(LANTERNS[i][0], LANTERNS[i][1] - r.rise, lapped(LANTERNS[i][2] + r.way, ENDS - LAP)));

    const air = r.state === 'leap' ? r.over : 0;
    // how much of a run the leap still is, and is again
    const fly = r.state === 'leap' ? smooth(win(air, 0.02, 0.22)) * (1 - smooth(win(air, 0.8, 0.99))) : 0;
    const p = r.phase;
    const { aims, kick } = doing;
    const steady = 1 - 0.6 * aims;
    const lead = swing(p + 0.5);
    const low = r.state === 'crouch' ? 0.035 * smooth(win(r.t, 0, 0.12)) : 0;
    const hip = lerp(hipsAt(p) - low, LEG.hip, fly);
    const y = r.y - r.rise;
    (u.uFeet.value as THREE.Vector3).set(STAND.x, STAND.z, 0.62 / (1 + 8.8 * air * (1 - air)));

    HERE.makeRotationY(Math.PI).setPosition(STAND.x, y + hip - LEG.hip, STAND.z);
    // the shoulders turn against the hips, and all of it leans into the run
    const lean = lerp(0.17, 0.1 + 0.16 * (1 - 2 * air), fly);
    const turn = lerp(-0.2 * lead * steady, -0.3 * (r.front * 2 - 1), fly) + 0.16 * aims;
    TORSO.copy(HERE).multiply(M.makeTranslation(0, LEG.hip, 0)).multiply(M.makeRotationFromEuler(E.set(lean, turn, 0.035 * lead * (1 - fly), 'YXZ'))).multiply(M.makeTranslation(0, -LEG.hip, 0));
    this.of.body.copy(TORSO).multiply(to('body'));
    // the head stays where it looks
    this.of.head
      .copy(TORSO)
      .multiply(M.makeTranslation(0, 1.5, 0))
      .multiply(M.makeRotationFromEuler(E.set(-lean * 0.75, -turn * 0.85 - 0.22 * aims, 0, 'YXZ')))
      .multiply(M.makeTranslation(JOINTS.head[0], JOINTS.head[1] - 1.5, JOINTS.head[2]));

    for (const side of ['l', 'r'] as const) {
      const q = side === 'l' ? -1 : 1;
      const mine = side === 'l' ? p : p + 0.5;
      const front = side === 'l' ? r.front : 1 - r.front;

      const leg = between(runs(mine), between(leaps(false, air), leaps(true, air), front), fly);
      const at = this.of[`leg_${side}`].copy(HERE).multiply(M.makeRotationY(-turn * 0.4 * (1 - aims))).multiply(to(`leg_${side}`)).multiply(M.makeRotationX(-leg.thigh));
      const shin = this.of[`shin_${side}`].copy(at).multiply(to(`shin_${side}`)).multiply(M.makeRotationX(leg.knee));
      this.of[`foot_${side}`].copy(shin).multiply(to(`foot_${side}`)).multiply(M.makeRotationX(leg.toes + leg.thigh - leg.knee));

      // bent arms, against the legs; over the gap the one across from the leg in front goes with it
      const s = lerp(swing(mine), 1 - 2 * front, fly);
      const up = lerp(0.62 * s - 0.12, 0.95 * s + 0.35, fly);
      let bent = 1.5 + 0.22 * s - 0.45 * fly;
      const arm = this.of[`arm_${side}`].copy(TORSO).multiply(to(`arm_${side}`));
      Q.setFromEuler(E.set(-up, 0, q * (0.1 + 0.42 * fly), 'ZXY'));
      if (side === 'l' && aims > 0.001) {
        // the one next to the crystal is up while they aim
        V.copy(this.gem).applyMatrix4(INV.copy(arm).invert()).normalize();
        AIM.setFromUnitVectors(DOWN, V);
        Q.slerp(AIM, aims);
        bent = lerp(bent, 0.06 + 0.55 * kick, aims);
        Q.multiply(AIM.setFromEuler(E.set(-0.22 * kick * aims, 0, 0)));
      }
      arm.multiply(M.compose(V.set(0, 0, 0), Q, ONE));
      this.of[`fore_${side}`].copy(arm).multiply(to(`fore_${side}`)).multiply(M.makeRotationX(-bent));
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
