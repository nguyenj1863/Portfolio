import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import { Kit, toward, type Look } from './kit';
import { createPicture, createPrint, type Print } from '../stipple/picture';
import { smooth, win } from './motion';
import { createSteam, drawLatte } from './shelf.latte';
import type { Exhibit } from './shelf';
import type { EnterMode, Motion, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, baking and lattes: a cake in the shape of a turtle that is
 * not pleased about it, and a latte (build_treats.py).
 *
 * It does as good as nothing, which suits it: it breathes, and every now and
 * then it sighs. Somebody who pokes it finds out that it is sponge. It gives a
 * little, draws its head in, and looks even less impressed for a moment.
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

const SPONGE = { from: 0.5, to: -0.12, soft: 0.62, pale: 0.35, ao: 1, edge: 0.18 } as const;
const MATCHA = { as: 'ink', light: ['#94A95C', '#A2B768'], dark: ['#2E3A17', '#4A5C27'], ...SPONGE, paint: CRUMB, uniforms: { uPores: { value: 0.075 } } } as Look;
const VANILLA = { as: 'ink', light: ['#EFDCB2', '#FAEBC8'], dark: ['#63481F', '#A37C45'], ...SPONGE, soft: 0.56, paint: CRUMB, uniforms: { uPores: { value: 0.036 } } } as Look;
const CREAM = { as: 'ink', light: ['#F6EFDF', '#FDF8EA'], dark: ['#8A7A5F', '#BFAC8A'], from: 0.46, to: -0.12, soft: 0.5, ao: 0.8, edge: 0.12 } as Look;
const CHOCOLATE = { as: 'ink', light: ['#54301F', '#54301F'], dark: ['#1C0E08', '#1C0E08'], night: true, from: 0.98, to: 0.6, soft: 0, gloss: 0.95, edge: 0 } as Look;
/** glazed white: its shade is a tone, with the dots only just in it. A breath of matcha has fallen on the plate */
const GLAZE = { as: 'ink', light: ['#ECEDE8', '#FEFEFB'], dark: ['#343A37', '#6A706C'], from: 0.66, to: -0.3, soft: 0.9, pale: 0.66, ao: 0.7, gloss: 0.7, edge: 0.2, scale: 1.8 } as Look;
const DUSTED = {
  ...GLAZE,
  paint: /* glsl */ `
uniform float uUnit;
void paint(vec3 rest, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec2 at = rest.xz / uUnit;
  float r = length(at);
  float a = atan(at.x, at.y);
  float there = exp(-pow((r - 0.545) / 0.05, 2.0)) * (exp(-pow((a - 1.02) / 0.4, 2.0)) + 0.5 * exp(-pow((a + 0.95) / 0.3, 2.0)));
  float on = 1.0 - smoothstep(0.46 * there - 0.02, 0.46 * there + 0.02, grainOf(rest));
  hi = mix(hi, vec3(0.262, 0.366, 0.094), on * 0.85);
  lo = mix(lo, vec3(0.06, 0.09, 0.02), on * 0.85);
}
`,
} as Look;

/** where the two stand, and how the turtle is turned: it has seen the latte */
const PLATE = { x: -0.3, z: -0.06 };
const TURNED = 0.72;
const LATTE = { x: 0.665, z: 0.4, turn: -0.5 };
/** it has turned its head, and looks up at whoever stands there (rad) */
const LOOKS = { x: -0.13, y: -0.56 };
/** the turtle sits on the well of the plate */
const SITS = 0.02;

/** what a poke does: how long it stays offended (s) */
const SULKS = 1.15;
/** a sigh: how long it takes, and how long until the next one (s) */
const SIGH = { long: 2.7, every: 9.5 };

export async function loadTreats(ctx: SceneContext, size: number) {
  const mood = { value: 0 };
  const mid = { value: new THREE.Vector3() };
  const face = (look: Look) => ({ ...look, deform: MOOD, uniforms: { ...(look as { uniforms?: object }).uniforms, uMood: mood, uMid: mid } }) as Look;
  const kit = await Kit.load(ctx, 'treats', { '@matcha': MATCHA, '@vanilla': VANILLA, '@cream': CREAM, '@chocolate': CHOCOLATE, plate: DUSTED, cup: GLAZE, face: face(VANILLA), mouth: face(CHOCOLATE), nostrils: face(CHOCOLATE) } as Record<string, Partial<Look>>);
  mid.value.fromArray(kit.get('head').userData.mid as number[]);
  return new Treats(ctx, kit, size, mood);
}

export class Treats implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  private readonly turtle: THREE.Object3D;
  private readonly head: THREE.Object3D;
  private readonly neck: THREE.Vector3;
  private readonly art: Print;
  private readonly steam: ReturnType<typeof createSteam>;
  /** how far it is pressed down, and how far its head is drawn in */
  private readonly press = new Spring(0, { frequency: 2.7, damping: 0.36 });
  private readonly tuck = new Spring(0, { frequency: 1.9, damping: 0.8 });
  /** how long it still sulks (s) */
  private sulks = 0;
  private near = false;

  constructor(
    private readonly ctx: SceneContext,
    readonly kit: Kit,
    size: number,
    private readonly mood: { value: number },
  ) {
    this.group.add(kit.root);
    this.turtle = kit.get('turtle');
    this.turtle.position.set(PLATE.x, SITS, PLATE.z);
    this.turtle.rotation.y = TURNED;
    this.head = kit.get('head');
    // (turned like this it needs a little more room under the rim)
    this.neck = this.head.position.clone().add(new THREE.Vector3(0, -0.004, 0.014));
    for (const n of ['plate', 'crumbs']) kit.get(n).position.set(PLATE.x, 0, PLATE.z);
    const latte = kit.get('latte');
    latte.position.set(LATTE.x, 0, LATTE.z);
    latte.rotation.y = LATTE.turn;
    this.art = createPrint(512, 512);
    this.art.draw((g) => drawLatte(g));
    const milk = kit.get('milk');
    milk.material = kit.own(createPicture(this.art.texture, { lit: 0.55, gloss: 0.35 }));
    // (whoever holds the cup by its handle has the leaf upright)
    milk.rotation.y = Math.PI - LATTE.turn;
    this.steam = createSteam();
    this.steam.position.y = milk.position.y;
    kit.own(this.steam.material);
    latte.add(this.steam);
    ctx.prepare(this.steam);
    kit.scaled(size);
    this.parts.push({
      meshes: ['shell', 'rim', 'piping', 'belly', 'layers', 'limbs', 'face'].map((n) => kit.get(n)),
      cursor: 'pointer',
      rings: true,
      hover: (on) => (this.near = on),
      click: () => this.poke(),
    });
  }

  readonly action = { id: 'poke', label: 'Poke the turtle cake', run: () => this.poke() };

  private poke() {
    this.ctx.say('The turtle cake gives a little, and looks even less impressed.');
    this.sulks = SULKS;
    if (this.ctx.reduced()) {
      this.mood.value = 1;
      return;
    }
    // (however often: it is sponge, not a trampoline)
    this.press.velocity = Math.min(1.05, this.press.velocity + 1.05);
  }

  begin(mode: EnterMode) {
    if (mode !== 'again') this.calm();
  }

  leave() {
    this.near = false;
    this.calm();
  }

  private calm() {
    this.sulks = 0;
    this.press.snap(0);
    this.tuck.snap(0);
    this.mood.value = 0;
    this.pose(0);
  }

  step(dt: number, t: number, live: boolean, _m: Motion) {
    this.steam.material.uniforms.uTime.value = t;
    this.sulks = Math.max(0, this.sulks - dt);
    const sulks = this.sulks > 0;
    this.press.step(dt);
    // (it notices a hand that comes near)
    this.tuck.target = sulks ? 1 : live && this.near ? 0.16 : 0;
    this.tuck.step(dt);
    const sigh = win(t % SIGH.every, SIGH.every - SIGH.long, SIGH.every);
    // in, and out again a little further than before
    const chest = sigh > 0 ? 0.011 * Math.sin(Math.PI * smooth(win(sigh, 0, 0.55))) - 0.013 * Math.sin(Math.PI * smooth(win(sigh, 0.42, 1))) : 0;
    const want = sulks ? 1 : 0.4 * Math.sin(Math.PI * smooth(win(sigh, 0.4, 1))) + (live && this.near ? 0.22 : 0);
    if (dt) this.mood.value = toward(this.mood.value, want, sulks ? 13 : 4.5, dt);
    this.pose(0.0035 * Math.sin(t * 1.25) + chest);
  }

  private pose(breath: number) {
    const tall = 1 + breath - Math.max(-0.02, this.press.value);
    const wide = 1 - (tall - 1) * 0.5;
    this.turtle.scale.set(wide, tall, wide);
    const k = this.tuck.value;
    this.head.position.copy(this.neck);
    this.head.position.y -= 0.014 * k;
    this.head.position.z -= 0.02 * k;
    this.head.rotation.set(LOOKS.x + 0.085 * k, LOOKS.y, 0, 'YXZ');
  }

  shadows(pen: ShadowPen) {
    pen(PLATE.x, PLATE.z, 0.52, 0.52, 0, 0.75);
    pen(PLATE.x, PLATE.z + 0.03, 0.74, 0.71, 0, 0.3);
    pen(LATTE.x, LATTE.z, 0.2, 0.2, 0, 0.75);
    pen(LATTE.x, LATTE.z + 0.02, 0.35, 0.33, 0, 0.3);
  }

  dispose() {
    this.steam.geometry.dispose();
    this.kit.dispose();
    this.art.texture.dispose();
  }
}
