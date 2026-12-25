import * as THREE from 'three';
import { JOINTS, JOINT_NAMES, LANTERNS, levelGeometry, type Joint } from './chromaticity.level';
import type { Runner } from './chromaticity.run';

/**
 * The game's world behind the window of the set. It is the real level, forty
 * metres of it, folded into less than half a metre the way a stage set is
 * built: what is further away is smaller and lies less deep. Seen from the
 * front it looks exactly as it does through the game's own camera; seen from
 * the side the near things move against the far ones, because they are there.
 *
 * The folding is one projective matrix, so straight edges stay straight, and
 * all of it is one mesh in the game's own colours.
 */

/** the game's camera, behind the player, a little above and to the right */
const EYE = new THREE.Vector3(1.35, 2.75, -9.05);
const LOOK = new THREE.Vector3(0.35, 1.32, -19);
const FOV = 45;
/** what lies in the opening, and what lies at the very back (from the camera, in the game's units) */
const NEAR = 3.05;
const FAR = 40;

const VERT = /* glsl */ `
attribute vec3 color;
attribute vec2 part;
uniform mat4 uFold;
uniform mat4 uJoint[7];
varying vec3 vP;
varying vec3 vC;
varying vec2 vPart;
varying vec4 vAt;
void main() {
  vec4 p = uJoint[int(part.x + 0.5)] * vec4(position, 1.0);
  vP = p.xyz;
  vC = color;
  vPart = part;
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
  light += lamp(vec3(0.0, -0.1, -15.0), vec3(0.24, 1.0, 1.25) * 1.5, 5.0, n);
  for (int i = 0; i < ${LANTERNS.length}; i++) light += lamp(uLantern[i], vec3(1.35, 0.62, 0.2) * 3.4, 10.0, n);
  light += lamp(uGem, uGemColor * uGemK, 11.0, n);
  // the runner wears black: a cool light from behind the camera picks them out of the dark
  if (who) light = light * 0.5 + vec3(0.7, 0.82, 1.0) * 0.3 * max(dot(n, eye), 0.0) + uGemColor * uGemK * 0.035;
  vec3 c = vC * light + vC * vPart.y;
  // the cave gets lost in the dark
  c = mix(vec3(0.0085, 0.0125, 0.026), c, exp(-pow(max(far - 9.0, 0.0) / 24.0, 1.25)));
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  gl_FragColor = vec4(c * uCome, 1.0);
  #include <colorspace_fragment>
}
`;

const M = new THREE.Matrix4();
const TURN = new THREE.Matrix4();
const HERE = new THREE.Matrix4();

export class Cave {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** from the game's place of a thing to its place behind the window, and back */
  readonly fold = new THREE.Matrix4();
  readonly unfold = new THREE.Matrix4();
  /** where the light of the crystal is (in the game), its colour, and how bright it is */
  readonly gem = new THREE.Vector3(1, 2, -16);
  readonly gemColor = new THREE.Color();
  private readonly joints = Array.from({ length: 7 }, () => new THREE.Matrix4());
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
          uJoint: { value: this.joints },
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

  /** the runner's six pieces; `lean` and `crouch` 0..1, `t` the time for a breath */
  pose(r: Runner, t: number, eager: number) {
    const air = r.state === 'leap';
    const wait = r.state === 'wait' || r.state === 'crouch';
    const run = Math.min(1, r.speed / 3) * (air ? 0 : 1);
    const swing = Math.sin(r.stride) * 0.78 * run;
    const u = air ? Math.min(1, r.t / 0.64) : 0;
    const low = r.state === 'crouch' ? Math.min(1, r.t / 0.13) : wait ? eager * 0.55 : 0;
    const breath = wait ? Math.sin(t * 2.1) * 0.012 : 0;
    const bob = Math.abs(Math.sin(r.stride)) * 0.07 * run;
    // feet stay on the ground when the knees bend
    HERE.makeRotationY(Math.PI - r.heading).setPosition(r.x, r.y + bob - low * 0.14, r.z);
    const lean = air ? 0.16 * Math.cos(u * Math.PI) : run * 0.14 + low * 0.2;
    HERE.multiply(M.makeRotationX(lean));
    const spread = air ? Math.sin(Math.min(1, u * 1.25) * Math.PI) : 0;
    const angles: Record<Joint, number> = {
      body: 0,
      head: -lean * 0.8 - (wait ? 0.06 : 0),
      arm_l: air ? -2.3 * spread - 0.2 : -swing * 1.15 + low * 0.7,
      arm_r: air ? -2.6 * spread - 0.2 : swing * 1.15 + low * 0.7,
      leg_l: air ? -0.95 * spread : swing - low * 0.3,
      leg_r: air ? 0.75 * spread : -swing + low * 0.34,
    };
    JOINT_NAMES.forEach((name, i) => {
      const [x, y, z] = JOINTS[name];
      const m = this.joints[i + 1];
      m.makeRotationX(angles[name]);
      if (name.startsWith('arm')) m.premultiply(TURN.makeRotationZ(name === 'arm_l' ? -0.1 : 0.1));
      m.setPosition(x, y + (name === 'head' || name === 'body' ? breath : name.startsWith('arm') ? breath : 0), z);
      m.premultiply(HERE);
    });
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
