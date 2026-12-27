import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import { SHARED } from '../shared';
import { Kit, toward, type Look } from './kit';
import { createPicture, createPrint, type Print } from '../stipple/picture';
import { lerp, smooth, win } from './motion';
import { createSteam, drawLatte } from './shelf.latte';
import { FLOATS, OTHERS, RIG, RINGS, ROUND, SHOWN, angler, fish, leant, ringAge, type Spot } from './shelf.fishing.ts';
import { solid, type Exhibit } from './shelf';
import type { EnterMode, Motion, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, baking and lattes: a turtle that is not pleased about it sits
 * on a cake and fishes for marshmallows in a latte (build_treats.py).
 *
 * How it does that is a round of shelf.fishing.ts, over and over, while it is
 * in front: with its whole body, which is cake and bends like it. At the side it
 * only sits there with its line in the latte. Somebody who pokes it finds out
 * that it is sponge. It gives a little, draws its head in, and looks even less
 * impressed for a moment.
 */

/** soft crumb: it is a little uneven all over, and here and there a pore is open */
const CRUMB = /* glsl */ `
uniform float uPores;
float crumbHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float crumb(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(crumbHash(i), crumbHash(i + e.yxx), f.x), mix(crumbHash(i + e.xyx), crumbHash(i + e.yyx), f.x), f.y),
             mix(mix(crumbHash(i + e.xxy), crumbHash(i + e.yxy), f.x), mix(crumbHash(i + e.xyy), crumbHash(i + e.yyy), f.x), f.y), f.z);
}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float rough = 0.6 * crumb(at * 17.0) + 0.4 * crumb(at * 46.0);
  hi *= 0.93 + 0.14 * rough;
  float t = grainOf(at * 1.31 + 3.7);
  hi = mix(hi, mix(hi, lo, 0.42), (1.0 - smoothstep(uPores - 0.012, uPores + 0.012, t)) * smoothstep(0.35, 0.7, rough));
}
`;

/**
 * Even less impressed (uMood): the brows come down, most of all toward the nose, and so do the ends of the mouth.
 * What lies on the face goes with it, because all of it is moved by the same field.
 */
const MOOD = /* glsl */ `
uniform float uMood;
uniform vec3 uMid;
void deform(inout vec3 p, inout vec3 n) {
  vec3 q = p - uMid;
  float x = abs(q.x);
  float front = smoothstep(0.02, 0.09, q.z);
  vec2 brow = vec2(x - 0.112, q.y - 0.072) / vec2(0.058, 0.032);
  vec2 end = vec2(x - 0.092, q.y + 0.092) / vec2(0.044, 0.040);
  p.y -= uMood * front * (0.0155 * (1.3 - x * 4.0) * exp(-dot(brow, brow)) + 0.0125 * exp(-dot(end, end)));
}
`;

/** it leans back and forward (uLean) and bends in doing so, the more the higher up: the same as `leant` in shelf.fishing.ts. And its feet go up (uKick) */
const LEAN = /* glsl */ `
uniform float uLean;
uniform float uKick;
void deform(inout vec3 p, inout vec3 n) {
  float up = uKick * smoothstep(0.10, 0.32, p.z) * (1.0 - smoothstep(0.24, 0.34, p.y));
  p.y += up * 0.62 * (p.z - 0.10);
  p.x *= 1.0 + 0.10 * up;
  // (there is light under them then)
  vBaked.r = mix(vBaked.r, 1.0, min(1.0, up * 1.1));
  const float H = ${RIG.spine.toFixed(3)};
  float h = max(p.y, 0.0);
  float low = min(h, H);
  float a = uLean * low / H;
  float c = cos(a), s = sin(a), z = p.z;
  p.z = z * c - uLean * (low * low / (2.0 * H) + max(h - H, 0.0));
  p.y += z * s - uLean * uLean * low * low * low / (6.0 * H * H);
  n = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s);
}
`;

/** the shade the flippers lay on the belly, wherever they are (uLift: how far they are lifted) */
const UNDER = `${CRUMB.replace('void paint(', 'void crumbs(')}
uniform float uUnit;
uniform float uLift;
float off(vec3 p, vec3 a, vec3 b) {
  vec3 d = b - a;
  return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0));
}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  crumbs(at, th, hi, lo, soft, gloss);
  // (from the shoulders, and as if they had never been lifted; both sides are alike)
  vec3 p = at / uUnit - vec3(0.0, 0.505, -0.03);
  float c = cos(uLift), s = sin(uLift);
  p = vec3(abs(p.x), p.y * c - p.z * s, p.y * s + p.z * c);
  const vec3 A = vec3(0.330, 0.0, 0.112), B = vec3(0.318, -0.081, 0.256), C = vec3(0.188, -0.131, 0.386), D = vec3(0.03, -0.119, 0.44);
  covered = 1.0 - 0.5 * (1.0 - smoothstep(0.045, 0.145, min(off(p, A, B), min(off(p, B, C), off(p, C, D)))));
}
`;

const SPONGE = { from: 0.5, to: -0.12, soft: 0.62, pale: 0.35, ao: 1, edge: 0.18 } as const;
const MATCHA = { as: 'ink', light: ['#94A95C', '#A2B768'], dark: ['#2E3A17', '#4A5C27'], ...SPONGE, paint: CRUMB, uniforms: { uPores: { value: 0.075 } } } as Look;
const VANILLA = { as: 'ink', light: ['#EFDCB2', '#FAEBC8'], dark: ['#63481F', '#A37C45'], ...SPONGE, soft: 0.56, paint: CRUMB, uniforms: { uPores: { value: 0.036 } } } as Look;
const CREAM = { as: 'ink', light: ['#F6EFDF', '#FDF8EA'], dark: ['#8A7A5F', '#BFAC8A'], from: 0.46, to: -0.12, soft: 0.5, ao: 0.8, edge: 0.12 } as Look;
const CHOCOLATE = { as: 'ink', light: ['#54301F', '#54301F'], dark: ['#1C0E08', '#1C0E08'], night: true, from: 0.98, to: 0.6, soft: 0, gloss: 0.95, edge: 0 } as Look;
/** the cake's layers are baked: a little darker where they were cut and where they touched the tin */
const BAKED = {
  as: 'ink',
  light: ['#EBCF96', '#F6DDA6'],
  dark: ['#5B3D17', '#96693A'],
  ...SPONGE,
  soft: 0.52,
  paint: `${CRUMB.replace('void paint(', 'void crumbs(')}
uniform vec4 uLayers;
uniform float uUnit;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float y = at.y / uUnit;
  float t = (y - (y < uLayers.y - 0.01 ? uLayers.x : y < uLayers.z - 0.01 ? uLayers.y : uLayers.z)) / uLayers.w;
  float crust = 1.0 - smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.84, 1.0, t));
  hi = mix(hi, vec3(0.62, 0.36, 0.13), crust * 0.42);
  crumbs(at, th, hi, lo, soft, gloss);
}
`,
} as const;
/** a breath of matcha has fallen on the cream, along its edge */
const DUSTED = {
  ...CREAM,
  paint: /* glsl */ `
uniform float uUnit;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec3 p = at / uUnit;
  float r = length(p.xz);
  float a = atan(p.x, p.z);
  float there = step(0.36, p.y) * exp(-pow((r - 0.492) / 0.024, 2.0)) * (0.62 + 0.3 * sin(a * 2.0 + 0.6));
  float on = 1.0 - smoothstep(0.5 * there - 0.02, 0.5 * there + 0.02, grainOf(at));
  hi = mix(hi, vec3(0.262, 0.366, 0.094), on * 0.9);
  lo = mix(lo, vec3(0.06, 0.09, 0.02), on * 0.9);
}
`,
} as Look;
/** glazed white: its shade is a tone, with the dots only just in it */
const GLAZE = { as: 'ink', light: ['#ECEDE8', '#FEFEFB'], dark: ['#343A37', '#6A706C'], from: 0.66, to: -0.3, soft: 0.9, pale: 0.66, ao: 0.7, gloss: 0.7, edge: 0.2, scale: 1.8 } as Look;
/** sugar and air: as good as white, and nothing on it is quite dark */
const MALLOW = { as: 'ink', light: ['#F7F1E6', '#FFFBF2'], dark: ['#8C7F6B', '#B9A88F'], from: 0.52, to: -0.26, soft: 0.8, pale: 0.45, edge: 0.42, scale: 1.5 } as Look;

/** the rod is one piece, and gives where it is pulled at */
const GIVES = /* glsl */ `
uniform float uBend;
void deform(inout vec3 p, inout vec3 n) {
  const float L = ${RIG.long.toFixed(3)};
  float k = max(0.0, p.z / L);
  p.y -= uBend * k * k;
  // (it doesn't get longer by being bent)
  p.z -= 2.0 * uBend * uBend * k * k * k / (3.0 * L);
}
`;

/** what lies on the latte: the shade of what floats there (a place on it, how wide, how dark), and rings (a place, how old, how strong) */
const FLOATING = /* glsl */ `
uniform vec4 uSpots[5];
uniform vec4 uWaves[${RINGS.length}];
void paint(vec2 at, inout vec3 col) {
  for (int i = 0; i < 5; i++) {
    // (the light comes from the left, and from in front of the cup)
    float d = length(at - uSpots[i].xy - vec2(-0.12, 0.10) * uSpots[i].z) / uSpots[i].z;
    float e = length(at - uSpots[i].xy) / uSpots[i].z;
    col *= 1.0 - 0.62 * uSpots[i].w * (1.0 - smoothstep(0.72, 1.62, d));
    // it clings to them
    col = mix(col, vec3(0.84, 0.66, 0.46), 0.42 * uSpots[i].w * smoothstep(1.05, 1.13, e) * (1.0 - smoothstep(1.13, 1.32, e)));
  }
  for (int i = 0; i < ${RINGS.length}; i++) {
    vec2 q = at - uWaves[i].xy;
    float r = length(q);
    float age = uWaves[i].z;
    float s = (r - 0.03 - 0.36 * age) / (0.022 + 0.018 * age);
    float side = dot(q / max(r, 1e-4), vec2(0.7, -0.71));
    float slope = -s * exp(-s * s) + 0.5 * (s + 2.6) * exp(-(s + 2.6) * (s + 2.6));
    col *= 1.0 + 0.9 * uWaves[i].w * (1.0 - age) * (1.0 - age) * slope * side;
  }
}
`;

/** a thread between two points, bent through a third, always as thin on the window */
function createLine() {
  const g = new THREE.PlaneGeometry(1, 2, 20, 1).translate(0.5, 0, 0);
  const m = new THREE.ShaderMaterial({
    name: 'stage:line',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uFrom: { value: new THREE.Vector3() }, uVia: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uRes: SHARED.uRes, uPx: SHARED.uPx, uThick: { value: 1 }, uAppear: { value: 1 } },
    vertexShader: /* glsl */ `
uniform vec3 uFrom;
uniform vec3 uVia;
uniform vec3 uTo;
uniform vec2 uRes;
uniform float uPx;
uniform float uThick;
varying float vSide;
vec4 way(float t) { return projectionMatrix * modelViewMatrix * vec4(mix(mix(uFrom, uVia, t), mix(uVia, uTo, t), t), 1.0); }
void main() {
  vSide = position.y;
  vec4 p = way(position.x);
  vec4 q = way(position.x + 0.02);
  vec2 d = normalize((q.xy / q.w - p.xy / p.w) * uRes + vec2(0.0, 1e-5));
  // (half as wide again as it looks: its edges are soft)
  p.xy += vec2(-d.y, d.x) * position.y * (uThick + 0.7) * uPx / uRes * p.w;
  gl_Position = p;
}
`,
    fragmentShader: /* glsl */ `
uniform float uAppear;
uniform float uThick;
varying float vSide;
void main() {
  float a = smoothstep(1.0, max(0.0, 1.0 - 1.4 / (uThick + 0.7)), abs(vSide)) * 0.86 * uAppear;
  gl_FragColor = vec4(vec3(0.036, 0.043, 0.038), a);
  #include <colorspace_fragment>
}
`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'line';
  // (it is wherever its two ends are)
  mesh.frustumCulled = false;
  mesh.userData.strips = true;
  return { mesh, u: m.uniforms as Record<'uFrom' | 'uVia' | 'uTo', { value: THREE.Vector3 }> & { uThick: { value: number }; uAppear: { value: number } }, m };
}

/** the turtle turns its head: to whoever stands there, or to the marshmallow (rad: down, and to its left; how high that is, it follows with its eyes) */
const LOOKS = { there: { x: -0.13, y: -0.66 }, prey: { x: -0.02, y: -0.27 } };

/** what a poke does: how long it stays offended (s) */
const SULKS = 1.15;
/** how soon it is back to sitting there when nobody looks any more (s) */
const RESTS = 0.55;

export async function loadTreats(ctx: SceneContext, size: number) {
  const mood = { value: 0 };
  const mid = { value: new THREE.Vector3() };
  const layers = { value: new THREE.Vector4() };
  const bend = { value: 0 };
  const lift = { value: 0 };
  const lean = { value: 0 };
  const kick = { value: 0 };
  const bends = (look: Look) => ({ ...look, deform: LEAN, uniforms: { ...(look as { uniforms?: object }).uniforms, uLean: lean, uKick: kick } }) as Look;
  const under = (look: Look) => ({ ...look, paint: UNDER, uniforms: { uPores: { value: 0.036 }, ...(look as { uniforms?: object }).uniforms, uLift: lift } }) as Look;
  const face = (look: Look) => ({ ...look, deform: MOOD, uniforms: { ...(look as { uniforms?: object }).uniforms, uMood: mood, uMid: mid } }) as Look;
  const kit = await Kit.load(ctx, 'treats', {
    '@matcha': MATCHA,
    '@vanilla': VANILLA,
    '@cream': CREAM,
    '@chocolate': CHOCOLATE,
    '@china': GLAZE,
    '@mallow': MALLOW,
    '@sponge': { ...BAKED, uniforms: { uPores: { value: 0.062 }, uLayers: layers } },
    cream: DUSTED,
    shell: bends(MATCHA),
    rim: bends(MATCHA),
    piping: bends(CREAM),
    belly: bends(under(VANILLA)),
    layers: bends(CREAM),
    limbs: bends(VANILLA),
    face: face(VANILLA),
    mouth: face(CHOCOLATE),
    nostrils: face(CHOCOLATE),
    rod: { deform: GIVES, uniforms: { uBend: bend } },
  } as Record<string, unknown> as Record<string, Partial<Look>>);
  mid.value.fromArray(kit.get('head').userData.mid as number[]);
  layers.value.fromArray(kit.get('sponge').userData.layers as number[]);
  return new Treats(ctx, kit, size, { mood, bend, lift, lean, kick });
}

const TURTLE = ['shell', 'rim', 'piping', 'belly', 'layers', 'limbs', 'flippers', 'face'];
const V = new THREE.Vector3();
const W = new THREE.Vector3();
const MORE = new THREE.Vector3();
const Q = new THREE.Quaternion();
const L = { f: 0, y: 0, turn: 0 };

export class Treats implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  readonly body: THREE.Mesh[];
  private readonly turtle: THREE.Object3D;
  private readonly head: THREE.Object3D;
  private readonly neck: THREE.Vector3;
  private readonly reach: THREE.Object3D;
  private readonly rod: THREE.Object3D;
  private readonly hook: THREE.Object3D;
  private readonly mallows: THREE.Mesh[];
  private readonly shoulders = RIG.shoulders;
  /** where the turtle sits, which way it looks (rad), and where the cup is */
  private readonly seat: THREE.Vector3;
  private readonly turn: number;
  private readonly cup: THREE.Vector3;
  private readonly cake: THREE.Vector3;
  private readonly art: Print;
  private readonly milk: { spots: THREE.Vector4[]; waves: THREE.Vector4[] };
  private readonly line = createLine();
  private readonly steam: ReturnType<typeof createSteam>;
  /** how far it is pressed down, and how far its head is drawn in */
  private readonly press = new Spring(0, { frequency: 2.7, damping: 0.36 });
  private readonly tuck = new Spring(0, { frequency: 1.9, damping: 0.8 });
  /** how long it still sulks (s) */
  private sulks = 0;
  private near = false;
  /** where in its round it is (s), how much of that there is (1: all of it), and whether it is on its way back to only sitting there */
  private u = 0;
  private k = 0;
  private rests = false;
  private readonly now = angler();

  constructor(
    private readonly ctx: SceneContext,
    private readonly kit: Kit,
    size: number,
    private readonly drawn: Record<'mood' | 'bend' | 'lift' | 'lean' | 'kick', { value: number }>,
  ) {
    this.group.add(kit.root);
    this.turtle = kit.get('turtle');
    this.seat = this.turtle.position.clone();
    this.turn = yawOf(this.turtle);
    this.head = kit.get('head');
    // (turned like this it needs a little more room under the rim)
    this.neck = this.head.position.clone().add(new THREE.Vector3(0, -0.004, 0.014));
    this.reach = kit.get('reach');
    this.rod = kit.get('rod');
    this.hook = kit.get('hook');
    this.mallows = kit.all('mallow');
    this.cake = kit.get('plate').position.clone();
    const latte = kit.get('latte');
    this.cup = latte.position.clone();
    this.art = createPrint(512, 512);
    this.art.draw((g) => drawLatte(g));
    const milk = kit.get('milk');
    this.milk = { spots: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 1, 0)), waves: RINGS.map(() => new THREE.Vector4(0, 0, 1, 0)) };
    milk.material = kit.own(createPicture(this.art.texture, { lit: 0.55, gloss: 0.35, paint: FLOATING, uniforms: { uSpots: { value: this.milk.spots }, uWaves: { value: this.milk.waves } } }));
    // (whoever holds the cup by its handle has the leaf upright)
    milk.rotation.y = Math.PI - yawOf(latte);
    this.steam = createSteam(0.34, 0.5, 0.55);
    this.steam.position.y = RIG.level;
    this.steam.scale.setScalar(1.5);
    kit.own(this.steam.material);
    latte.add(this.steam);
    kit.own(this.line.m);
    this.group.add(this.line.mesh);
    ctx.prepare(this.steam);
    ctx.prepare(this.line.mesh);
    kit.scaled(size);
    this.body = [solid(new THREE.CylinderGeometry(0.5, 0.62, 1.32, 16), this.cake.x, 0.66, this.cake.z), solid(new THREE.CylinderGeometry(0.52, 0.5, 0.36, 16), this.cup.x, 0.18, this.cup.z)];
    this.parts.push({
      meshes: TURTLE.map((n) => kit.get(n)),
      cursor: 'pointer',
      rings: true,
      hover: (on) => (this.near = on),
      click: () => this.poke(),
    });
  }

  readonly action = { id: 'poke', label: 'Poke the turtle', run: () => this.poke() };

  private poke() {
    this.ctx.say('The turtle gives a little, and looks even less impressed.');
    this.sulks = SULKS;
    if (this.ctx.reduced()) {
      this.drawn.mood.value = 1;
      return;
    }
    // (however often: it is sponge, not a trampoline)
    this.press.velocity = Math.min(1.05, this.press.velocity + 1.05);
  }

  assemble(k: number) {
    this.kit.assemble(k);
  }

  begin(mode: EnterMode) {
    if (mode !== 'again') this.calm();
  }

  leave() {
    this.near = false;
    this.sulks = 0;
  }

  aside() {
    this.near = false;
  }

  private calm() {
    this.sulks = 0;
    this.press.snap(0);
    this.tuck.snap(0);
    this.drawn.mood.value = 0;
    this.u = this.k = 0;
    this.rests = false;
    this.pose(0, 0);
  }

  step(dt: number, t: number, live: boolean, _m: Motion, near: number) {
    if (this.ctx.reduced()) {
      // without motion: what it has caught, or at the side its line in the latte
      this.u = SHOWN;
      this.k = near > 0.5 ? 1 : 0;
      this.drawn.mood.value = Math.max(this.sulks > 0 ? 1 : 0, this.now.mood);
      this.sulks = Math.max(0, this.sulks - dt);
      this.pose(0, 0);
      return;
    }
    if (!live && this.k) this.rests = true;
    if (this.rests) {
      this.k = Math.max(0, this.k - dt / RESTS);
      if (!this.k) {
        this.u = 0;
        this.rests = false;
      }
    } else if (live && dt) {
      this.k = 1;
      this.u = (this.u + dt) % ROUND;
    }
    this.steam.material.uniforms.uTime.value = t;
    this.sulks = Math.max(0, this.sulks - dt);
    const sulks = this.sulks > 0;
    this.press.step(dt);
    // (it notices a hand that comes near)
    this.tuck.target = sulks ? 1 : live && this.near ? 0.16 : 0;
    this.tuck.step(dt);
    const want = Math.max(sulks ? 1 : live && this.near ? 0.22 : 0, this.now.mood);
    if (dt) this.drawn.mood.value = toward(this.drawn.mood.value, want, sulks ? 13 : 9, dt);
    this.pose(0.0035 * Math.sin(t * 1.25), t);
  }

  /** from the plane it fishes in to where that is */
  private at(p: Spot, out: THREE.Vector3) {
    const [c, s] = [Math.cos(this.turn), Math.sin(this.turn)];
    return out.set(this.seat.x + p.f * s + p.s * c, p.y, this.seat.z + p.f * c - p.s * s);
  }

  private pose(breath: number, t: number) {
    const { now } = this;
    fish(this.u, smooth(this.k), now);
    const tall = now.tall + breath - Math.max(-0.02, this.press.value);
    const wide = 1 - (tall - 1) * 0.5;
    this.turtle.scale.set(wide, tall, wide);
    const { drawn, neck, head, reach } = this;
    drawn.lean.value = now.back;
    drawn.kick.value = now.kick;
    drawn.bend.value = now.bend;
    drawn.lift.value = now.lift;
    // its head keeps level when it leans, more or less
    const k = this.tuck.value;
    leant(neck.z, neck.y, now.back, L);
    head.position.set(neck.x, L.y - 0.014 * k - 0.012 * now.crane, L.f - 0.02 * k + 0.06 * now.crane);
    const { there, prey } = LOOKS;
    head.rotation.set(lerp(there.x, prey.x - now.gaze, now.look) + 0.085 * k - 0.45 * L.turn, lerp(there.y, prey.y, now.look), 0, 'YXZ');
    leant(this.shoulders.f, this.shoulders.y, now.back, L);
    reach.position.set(0, L.y, L.f);
    reach.rotation.x = -now.lift - L.turn;
    this.rod.rotation.x = -(RIG.steep + now.wrist);

    // the tip of the rod goes with the turtle, and what hangs in the air with the tip
    const { uFrom, uVia, uTo } = this.line.u;
    // (what that adds to it by itself: a breath, or a poke)
    const from = this.at({ f: now.tip.f * (wide / (1 - (now.tall - 1) * 0.5)), y: RIG.seat + ((now.tip.y - RIG.seat) * tall) / now.tall, s: 0 }, uFrom.value);
    const free = smooth(win(now.hook.y - RIG.level, 0, 0.07));
    const more = MORE.subVectors(from, this.at(now.tip, W)).multiplyScalar(free);
    const to = this.at(now.hook, uTo.value).add(more);
    this.hook.position.copy(to);
    // it hangs on the line, whichever way that goes, and is turned to the viewer: so its bend can be seen
    this.hook.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, V.subVectors(from, to).normalize()).multiply(Q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, 0.35));
    const [c, s] = [Math.cos(this.turn), Math.sin(this.turn)];
    // (the line hangs out toward the far side of the cup)
    uVia.value.addVectors(from, to).multiplyScalar(0.5);
    uVia.value.x += 2 * now.slack * s;
    uVia.value.z += 2 * now.slack * c;
    to.y += 0.012;

    const { spots, waves } = this.milk;
    // (its picture is turned half round: the leaf on it points to the viewer)
    const on = (x: number, z: number, wide: number, dark: number, out: THREE.Vector4) => out.set(0.5 - (x - this.cup.x) / (2 * RIG.pond), 0.5 - (z - this.cup.z) / (2 * RIG.pond), wide / (2 * RIG.pond), dark);
    this.mallows.forEach((m, i) => {
      const r = m.userData.wide as number;
      if (!i) {
        this.at(now.prey, m.position).add(now.prey.y > RIG.level + FLOATS + 0.001 ? more : V.set(0, 0, 0));
        // (it leans about what is square to the way it leans)
        m.quaternion.setFromAxisAngle(W.set(s, 0, c), -now.leans.s).multiply(Q.setFromAxisAngle(W.set(c, 0, -s), now.leans.f)).multiply(Q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, 0.4));
        const thin = 1 / Math.sqrt(now.long);
        m.scale.set(thin, now.long, thin);
        const up = m.position.y - RIG.level - FLOATS;
        const high = win(up, 0, 0.3);
        on(m.position.x + 0.2 * up, m.position.z + 0.08 * up, r * (1 + 0.6 * high), 1 - 0.8 * high, spots[0]);
        if (up < 0.004 && now.long < 1.02) this.floats(m, i, t, 0.6);
        return;
      }
      const o = OTHERS[i - 1];
      this.at({ f: RIG.cup + o.f, y: RIG.level + FLOATS, s: o.s }, m.position);
      m.rotation.set(...LIES[i - 1], 'YXZ');
      this.floats(m, i, t, 1);
      on(m.position.x, m.position.z, r, 1, spots[i]);
    });
    // where the line goes in
    on(to.x, to.z, 0.011, 1 - free, spots[4]);
    RINGS.forEach((r, i) => {
      const age = ringAge(i, this.u);
      this.at({ f: RIG.cup + r.f, y: 0, s: r.s }, W);
      on(W.x, W.z, 1, 0, waves[i]);
      waves[i].z = age;
      waves[i].w = this.rests || !this.k ? 0 : r.strong;
    });
  }

  /** nothing that floats keeps quite still, and a ring that comes by lifts it */
  private floats(m: THREE.Mesh, i: number, t: number, how: number) {
    m.position.x += how * 0.0045 * Math.sin(t * 0.43 + i * 2.1);
    m.position.z += how * 0.0045 * Math.cos(t * 0.37 + i * 1.3);
    m.position.y += how * 0.0024 * Math.sin(t * 1.15 + i * 1.9);
    m.rotation.z += how * 0.035 * Math.sin(t * 0.83 + i);
    if (!i || !this.k) return;
    RINGS.forEach((r, j) => {
      const age = ringAge(j, this.u);
      if (age >= 1) return;
      this.at({ f: RIG.cup + r.f, y: 0, s: r.s }, W);
      const s = (Math.hypot(m.position.x - W.x, m.position.z - W.z) - 2 * RIG.pond * (0.03 + 0.36 * age)) / 0.05;
      const lifts = r.strong * (1 - age) * Math.exp(-s * s);
      m.position.y += 0.013 * lifts;
      m.rotation.x += 0.16 * lifts * Math.sin(s * 2);
    });
  }

  shadows(pen: ShadowPen) {
    const { cake, cup } = this;
    pen(cake.x, cake.z, 0.56, 0.56, 0, 0.75);
    pen(cake.x + 0.02, cake.z + 0.04, 0.78, 0.75, 0, 0.32);
    pen(cup.x, cup.z, 0.36, 0.36, 0, 0.75);
    pen(cup.x + 0.02, cup.z + 0.03, 0.62, 0.59, 0, 0.32);
  }

  dispose() {
    this.steam.geometry.dispose();
    this.line.mesh.geometry.dispose();
    this.kit.dispose();
    this.art.texture.dispose();
  }
}

/** how the others lie in the latte (rad): one on its side, two as good as upright */
const LIES: [number, number, number][] = [
  [0.12, 1.2, -0.08],
  [1.32, 0.6, 0.1],
  [-0.1, 2.3, 0.14],
];

/** how far something in a model is turned about its upright axis (rad) */
const yawOf = (o: THREE.Object3D) => 2 * Math.atan2(o.quaternion.y, o.quaternion.w);
