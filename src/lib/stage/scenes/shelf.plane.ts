import * as THREE from 'three';
import { ENV_GLSL, SHARED, envUniforms } from '../shared';
import { Kit, type Look } from './kit';
import { COTTON } from './roblox.windmill';
import { PUFFS, Pilot, SMOKE, puff } from './shelf.flight.ts';
import type { SceneContext } from './types';

/**
 * Off the Clock, games and 3D: the plane that circles Windmill Island
 * (build_plane.py), what it leaves behind, and what it is made of, for when the
 * island comes apart. Where it is at a time, and its smoke, says
 * shelf.flight.ts; here is what they look like.
 */

/**
 * Its plates, their rivets, and the white skull over two crossed bones on both
 * of its sides: measured on the real thing (m, nose toward +z), which the model
 * is so much smaller than (uSmall)
 */
const MARKS = /* glsl */ `
uniform float uSmall;
float line(float d, float w, float px) { return (1.0 - smoothstep(w - px * 0.5, w + px * 0.5, abs(d))) * min(1.0, w * 2.0 / px); }
float along(float x, float a, float b) { return step(a, x) * step(x, b); }
float ball(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }
float bar(vec2 p, vec2 a, vec2 b, float r) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)) - r; }
float bone(vec2 p, vec2 a, vec2 b) {
  vec2 u = normalize(b - a), s = vec2(-u.y, u.x) * 0.075;
  float d = bar(p, a, b, 0.058);
  d = min(d, min(length(p - a - s), length(p - a + s)) - 0.092);
  return min(d, min(length(p - b - s), length(p - b + s)) - 0.092);
}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  #ifdef PAINTED
  if (vPaint > 0) return;
  #endif
  vec3 q = at / uSmall;
  float px = max(length(fwidth(q)), 1e-4);
  float x = abs(q.x);
  float seam = 0.0;
  float rows = 0.0;
  if (q.z < -3.55 && (x > 0.34 || q.y > 0.82)) {
    // the tail: what moves on it is set off
    seam = line(q.z + 4.93, 0.028, px);
    seam = max(seam, q.y > 0.82 ? line(q.y - 1.38, 0.022, px) * step(-4.93, q.z) : line(x - 1.25, 0.022, px));
  } else if (x > 0.80) {
    // the wings: across at their bends, and lengthwise where the flaps begin
    seam = max(line(x - 1.42, 0.028, px), max(line(x - 2.62, 0.028, px), max(line(x - 3.86, 0.024, px), line(x - 5.10, 0.024, px))));
    seam = max(seam, line(q.z + 0.50, 0.026, px) * along(x, 1.42, 5.62));
    rows = line(q.z - 0.62, 0.030, px) * along(x, 1.42, 5.10);
  } else {
    // the fuselage: round it, and between the rings here and there along it
    seam = max(line(q.z - 3.20, 0.030, px), max(line(q.z - 1.34, 0.032, px), line(q.z - 0.55, 0.026, px)));
    seam = max(seam, max(line(q.z + 0.32, 0.028, px), max(line(q.z + 1.62, 0.026, px), line(q.z + 3.42, 0.028, px))));
    seam = max(seam, line(q.y - 0.36, 0.024, px) * along(q.z, -0.32, 1.34));
    seam = max(seam, line(q.y + 0.10, 0.024, px) * max(along(q.z, 0.55, 2.02), along(q.z, -1.62, -0.32)));
    rows = max(line(q.z - 3.05, 0.030, px), max(line(q.z - 1.20, 0.030, px), line(q.z - 2.22, 0.030, px)));
    rows *= step(0.5, fract(atan(q.x, q.y) * 7.0));
    rows = max(rows, line(q.y - 0.22, 0.026, px) * along(q.z, -0.32, 1.34) * step(0.5, fract(q.z * 5.0)));
  }
  hi *= 1.0 - 0.62 * seam;
  lo *= 1.0 - 0.45 * seam;
  hi = mix(hi, hi * 1.75 + 0.02, 0.55 * rows * (1.0 - seam));

  // the skull leans back a little, as the plane's back does there
  if (x > 0.16 && q.z < -1.4 && q.z > -3.7) {
    vec2 p = vec2(q.z + 2.52, q.y - 0.235);
    p = vec2(p.x * 0.985 - p.y * 0.174, p.y * 0.985 + p.x * 0.174) / 1.02;
    float head = min(ball(p - vec2(0.0, 0.235), vec2(0.335, 0.300)), max(abs(p.x) - 0.185, abs(p.y + 0.055) - 0.115));
    float holes = min(ball(vec2(abs(p.x) - 0.135, p.y - 0.165), vec2(0.092, 0.100)), ball(p - vec2(0.0, 0.02), vec2(0.045, 0.060)));
    holes = min(holes, max(abs(abs(p.x) - 0.062) - 0.016, abs(p.y + 0.130) - 0.045));
    float bones = min(bone(p, vec2(-0.46, -0.13), vec2(0.40, -0.60)), bone(p, vec2(0.46, -0.13), vec2(-0.40, -0.60)));
    // (it keeps clear of the bones behind it)
    float d = min(max(head, -holes), max(bones, 0.055 - head));
    float white = 1.0 - smoothstep(-px * 0.5, px * 0.5, d);
    hi = mix(hi, vec3(0.86, 0.85, 0.81), white);
    lo = mix(lo, vec3(0.40, 0.39, 0.37), white);
  }
}
`;

const NIGHT = { as: 'ink', night: true, plain: true, dark: ['#13110F', '#12100E'] } as const;
/** matt black: a tone, and no dots, which would be as large as its windows */
const BLACK = { ...NIGHT, light: ['#645E58', '#55504B'], from: 1.04, to: 0.5, soft: 0.78, gloss: 0.1, edge: 0.34, ao: 0.8, paint: MARKS } as Look;
const BLADE = { ...NIGHT, light: ['#645E58', '#504B46'], from: 1.04, to: 0.5, soft: 0.7, gloss: 0, edge: 0.2, ao: 0 } as Look;
const GLASS = { ...NIGHT, light: ['#8FA6B0', '#8FA6B0'], dark: ['#141B1F', '#182126'], from: 1.0, to: 0.4, soft: 0.8, gloss: 0.9, edge: 0.3, ao: 0 } as Look;

/** what one sees of blades that turn this fast: a breath of grey, a little more of it behind each of them */
const createSweep = (r: number) =>
  new THREE.ShaderMaterial({
    name: 'stage:sweep',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { ...envUniforms(), uAppear: { value: 1 }, uMuch: { value: 1 } },
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy / ${r.toFixed(5)};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
${ENV_GLSL}
uniform float uAppear;
uniform float uMuch;
varying vec2 vAt;
void main() {
  float r = length(vAt);
  float behind = fract(atan(vAt.y, vAt.x) * ${(5 / (2 * Math.PI)).toFixed(6)} - 0.25);
  float a = (0.10 + 0.20 * behind * behind) * smoothstep(0.08, 0.3, r) * (1.0 - smoothstep(0.93, 1.0, r)) * uMuch * uAppear;
  gl_FragColor = vec4(mix(vec3(0.55), vec3(0.05), envAt(gl_FragCoord.xy)), a);
  #include <colorspace_fragment>
}
`,
  });

/** its smoke is a string of small clouds: puffs of the same cotton, each turned to whoever looks, and as long as the way to the next one */
function createSmoke() {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  const many = (name: string, size: number) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };
  /** where and how large; which way it was going, and how dense it is; how old, and a number of its own */
  const [at, goes, own] = [many('aAt', 4), many('aGoes', 4), many('aOwn', 2)];
  g.instanceCount = 0;
  const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
  const { light, dark } = COTTON as { light: [string, string]; dark: [string, string] };
  const m = new THREE.ShaderMaterial({
    name: 'stage:smoke',
    transparent: true,
    depthWrite: false,
    uniforms: { ...envUniforms(), uSunV: SHARED.uSunV, uAppear: { value: 1 }, uNext: { value: SMOKE.gap * 0.6 }, uHiD: color(light[0]), uHiL: color(light[1]), uLoD: color(dark[0]), uLoL: color(dark[1]) },
    vertexShader: /* glsl */ `
attribute vec4 aAt;
attribute vec4 aGoes;
attribute vec2 aOwn;
uniform float uNext;
varying vec2 vP;
varying vec2 vUp;
varying vec3 vIs;
void main() {
  vec4 mv = modelViewMatrix * vec4(aAt.xyz, 1.0);
  float big = length(modelViewMatrix[0].xyz);
  vec2 d = (mat3(modelViewMatrix) * aGoes.xyz).xy / big;
  float side = length(d);
  vec2 u = side > 1e-3 ? d / side : vec2(1.0, 0.0);
  vP = position.xy;
  vUp = u;
  vIs = vec3(aOwn, aGoes.w);
  mv.xy += (u * position.x * (aAt.w + uNext * side) + vec2(-u.y, u.x) * position.y * aAt.w) * big;
  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: /* glsl */ `
${ENV_GLSL}
uniform float uAppear;
uniform vec3 uSunV;
uniform vec3 uHiD;
uniform vec3 uHiL;
uniform vec3 uLoD;
uniform vec3 uLoL;
varying vec2 vP;
varying vec2 vUp;
varying vec3 vIs;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float lumps(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  float age = vIs.x;
  float r = length(vP);
  if (r > 1.0) discard;
  float rough = 0.62 * lumps(vP * 1.7 + vIs.y * 31.0) + 0.38 * lumps(vP * 3.9 + vIs.y * 17.0) - 0.5;
  // round when it comes out, and more and more ragged
  float there = 1.0 - smoothstep(0.42 - 0.3 * age, 0.97, r + rough * (0.3 + 0.7 * age));
  float a = there * vIs.z * uAppear;
  if (a < 0.004) discard;
  // a ball of cotton: the light comes from where it comes from for everything else
  vec3 n = normalize(vec3(vUp * vP.x + vec2(-vUp.y, vUp.x) * vP.y, 0.35 + sqrt(1.0 - r * r)));
  float lit = smoothstep(0.02, 0.95, dot(n, uSunV) + rough * 0.42);
  float th = envAt(gl_FragCoord.xy);
  gl_FragColor = vec4(mix(mix(uLoD, uLoL, th), mix(uHiD, uHiL, th), lit), a);
  #include <colorspace_fragment>
}
`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'smoke';
  // (each puff is laid out by its shader, wherever it is)
  mesh.frustumCulled = false;
  mesh.userData.strips = true;
  return { mesh, m, at, goes, own };
}

/** how fast the propeller turns when it flies as usual (1/s): slow enough that one sees its blades go round */
const SPINS = 3.1;
/** what comes off: how far (m of the real thing), and in which order (0: first), as shelf.isle.ts has it for the island */
const OFF: [names: string[], x: number, y: number, z: number, at: number][] = [
  [['prop'], 0, 0, 3.6, 0],
  [['cowl'], 0, 0, 1.75, 0.05],
  [['frame', 'glass'], 0, 1.9, -0.1, 0.1],
  [['wing_l'], 2.3, -0.2, 0.1, 0.14],
  [['wing_r'], -2.3, -0.2, 0.1, 0.14],
  [['tank'], 0, -1.7, 0.2, 0.2],
  [['fin'], 0, 1.5, -1.2, 0.24],
  [['tail_l'], 1.4, 0.1, -1.5, 0.28],
  [['tail_r'], -1.4, 0.1, -1.5, 0.28],
];
const PLATED = ['fuselage', 'cowl', 'wing_l', 'wing_r', 'tail_l', 'tail_r', 'fin', 'frame', 'tank'];

const P = puff();
const AHEAD = new THREE.Vector3();
const UP = new THREE.Vector3();
const SIDE = new THREE.Vector3();
const M = new THREE.Matrix4();

export async function loadPlane(ctx: SceneContext) {
  const small = { value: 1 };
  const black = { ...BLACK, uniforms: { uSmall: small } };
  const kit = await Kit.load(ctx, 'plane', { ...Object.fromEntries(PLATED.map((n) => [n, black])), blades: BLADE, glass: GLASS } as Record<string, unknown> as Record<string, Partial<Look>>, (k) => {
    small.value = k.get('plane').userData.small as number;
    const o = k.get('sweep');
    o.material = k.own(createSweep(o.userData.r as number));
    o.userData.strips = true;
  });
  return new Plane(ctx, kit, small.value);
}

export class Plane {
  readonly group = new THREE.Group();
  /** what a pointer finds of it */
  readonly meshes: THREE.Mesh[];
  /** what comes off it, how far (m), and in which order */
  readonly pieces: { o: THREE.Object3D; off: THREE.Vector3; at: number }[] = [];
  private readonly prop: THREE.Object3D;
  private readonly smoke = createSmoke();
  private pilot = new Pilot();
  /** without motion: how it is shown at the moment */
  private shown = '';
  /** how far the propeller is turned (rad) */
  private turned = 0.3;

  constructor(
    private readonly ctx: SceneContext,
    private readonly kit: Kit,
    small: number,
  ) {
    this.group.add(kit.root, this.smoke.mesh);
    this.prop = kit.get('prop');
    this.meshes = [...PLATED, 'blades'].map((n) => kit.get(n));
    for (const [names, x, y, z, at] of OFF) for (const n of names) this.pieces.push({ o: kit.get(n), off: new THREE.Vector3(x, y, z).multiplyScalar(small), at });
    kit.own(this.smoke.m);
    ctx.prepare(this.smoke.mesh);
    this.step(0, 1, false);
  }

  assemble(k: number) {
    this.kit.assemble(k);
  }

  /** for a bit it flies faster */
  hurry() {
    this.pilot.hurry();
  }

  /** `near`: how much the island stands in front (0..1); `apart`: it is in pieces, which reach further, and so is the plane */
  step(dt: number, near: number, apart: boolean) {
    const still = this.ctx.reduced();
    if (still) {
      // (it hangs in the air where it would be seen first, with its smoke behind it)
      const how = `${near > 0.5} ${apart}`;
      if (how !== this.shown) this.pilot = new Pilot(undefined, near > 0.5 ? 1 : 0, apart);
      this.shown = how;
    } else {
      this.shown = '';
      this.pilot.step(dt, near, apart);
    }
    const { pilot } = this;
    const { root } = this.kit;
    AHEAD.copy(pilot.ahead);
    UP.copy(pilot.up);
    root.quaternion.setFromRotationMatrix(M.makeBasis(SIDE.crossVectors(UP, AHEAD), UP, AHEAD));
    root.position.copy(pilot.at);
    // (off its shaft it only runs out, and gets no faster than one can see)
    const spins = SPINS * Math.min(1.7, 0.4 + 0.6 * pilot.pace) * (apart ? 0.5 : 1);
    if (!still) this.turned = (this.turned + 2 * Math.PI * spins * dt) % (2 * Math.PI);
    this.prop.rotation.z = -this.turned;
    this.kit.uniforms('sweep').uMuch.value = still ? 0 : (apart ? 0.4 : 1) * Math.min(1.6, 0.4 + 0.6 * pilot.pace);

    const { at, goes, own, mesh } = this.smoke;
    let many = 0;
    while (many < PUFFS && pilot.puff(many, near, P)) many++;
    for (let i = 0; i < many; i++) {
      // (the oldest first: the newer ones lie over them)
      pilot.puff(many - 1 - i, near, P);
      at.setXYZW(i, P.x, P.y, P.z, P.r);
      goes.setXYZW(i, P.along.x, P.along.y, P.along.z, P.dense * 0.8);
      own.setXY(i, P.age, P.own);
    }
    (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = many;
    at.needsUpdate = goes.needsUpdate = own.needsUpdate = true;
  }

  dispose() {
    this.smoke.mesh.geometry.dispose();
    this.kit.dispose();
  }
}
