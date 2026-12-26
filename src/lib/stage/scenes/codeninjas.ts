import * as THREE from 'three';
import { Kit, Sculpture, toward, type Look } from './kit';
import { TECH_ACTIVE } from '../palette';
import { createPrint, printFonts } from '../stipple/picture';
import { DONE, FOLDS, GUST, LEG, TAILS, angle, bowed, gust, hips, pleats, stepped, tail, wave } from './codeninjas.fold';
import { LANGUAGES, PX, QUARTER, drawSheet, type Language } from './codeninjas.print';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Code Ninjas: a ninja folded from paper that was printed with somebody's
 * first program.
 *
 * The first time a visitor comes by it is still closed; it steps into its
 * stance and unfolds, piece by piece, in a fixed order, as a program does what
 * it says (codeninjas.fold.ts). From then on it stands. Now and then a breath
 * of air goes through the ends of its headband, and they trail behind when the
 * figure is turned.
 */

/** how the figure stands on the plate (rad), as in build_codeninjas.py */
const TURN = (55 * Math.PI) / 180;

/** which piece of the paper has which program on it */
const PRINTED: Record<string, Language> = { sleeve_r: 'python', skirt_front: 'javascript', jacket: 'java', skirt_right: 'c' };

const INKED = /* glsl */ `
uniform sampler2D uSheet;
uniform vec2 uQuarter;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec2 q = vMap / vec2(${QUARTER.w.toFixed(3)}, ${QUARTER.h.toFixed(3)});
  if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
    vec2 uv = (uQuarter + q) * 0.5;
    float ink = texture2D(uSheet, vec2(uv.x, 1.0 - uv.y)).r;
    hi = mix(hi, vec3(0.045, 0.052, 0.048), ink * 0.82);
  }
}
`;

/** pleats that are shut lie closer round the leg: the further down it, the more */
const PLEATED = /* glsl */ `
uniform vec3 uKnee;
uniform vec3 uHem;
uniform float uOpen;
void deform(inout vec3 p, inout vec3 n) {
  float a = clamp(dot(p, uKnee) / dot(uKnee, uKnee), 0.0, 1.0);
  vec3 d = uHem - uKnee;
  float b = clamp(dot(p - uKnee, d) / dot(d, d), 0.0, 1.0);
  vec3 q = b > 0.0 ? uKnee + d * b : uKnee * a;
  float s = b > 0.0 ? 0.6 + 0.4 * b : 0.6 * a;
  p = q + (p - q) * mix(1.0, uOpen, smoothstep(0.0, 0.75, s));
}
`;

export async function createCodeNinjas(ctx: SceneContext): Promise<StageScene> {
  const s = new CodeNinjas(ctx);
  await s.build();
  return s;
}

type Three = [number, number, number];
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();

class CodeNinjas extends Sculpture {
  readonly scale = 1.08;
  readonly tall = 1.55;
  private sheet!: THREE.Texture;
  private readonly open = { value: 1 };
  private readonly axes = new Map<string, THREE.Vector3>();
  private legs!: { node: THREE.Object3D; foot: THREE.Object3D; ankle: Three; by: number }[];
  /** how far the folding has come (s); nobody has been here yet */
  private at = 0;
  /** seconds since the last breath of air began, and how much of it there is */
  private air = GUST.lasts;
  private trail = 0;
  private drawn = -1;

  async build() {
    const fonts = await printFonts('--font-archivo');
    const print = createPrint(QUARTER.w * 2 * PX, QUARTER.h * 2 * PX, this.ctx.compact() ? 0.6 : 1);
    print.draw((g) => drawSheet(g, fonts));
    this.sheet = print.texture;
    const paper: Look = { as: 'ink', tone: 1, light: ['#F4F4EF', '#FFFFFD'], dark: ['#383E3B', '#4A504D'], from: 0.72, to: -0.2, soft: 0.86, pale: 0.62, ao: 0.8, gloss: 0, edge: 0.12, scale: 1.75 };
    const dark: Look = { as: 'ink', tone: 1, light: ['#59605B', '#666C68'], dark: ['#131614', '#191D1B'], from: 0.8, to: -0.12, soft: 0.8, pale: 0.6, ao: 0.7, gloss: 0, edge: 0.2, scale: 1.75 };
    const green: Look = { as: 'ink', tone: 1, light: ['#1D8C58', TECH_ACTIVE], dark: ['#0A3321', '#0A3321'], from: 0.72, to: -0.2, soft: 0.8, pale: 0.5, ao: 0.6, gloss: 0, edge: 0.1, scale: 1.75 };
    const looks: Record<string, Partial<Look> | string> = { '@porcelain': paper, '@slate': dark, '@ink_green': green };
    for (const [name, l] of Object.entries(PRINTED)) {
      const i = LANGUAGES.indexOf(l);
      looks[name] = { ...paper, mapped: true, paint: INKED, uniforms: { uSheet: { value: this.sheet }, uQuarter: { value: new THREE.Vector2(i % 2, Math.floor(i / 2)) } } } as Look;
    }
    // small wound strips: dots on them would be noise
    for (const s of ['r', 'l']) looks[`shin_${s}`] = { ...dark, plain: true, ao: 0.5 } as Look;
    const kit = await Kit.load(this.ctx, 'codeninjas', looks, (k) => {
      for (const s of ['r', 'l']) {
        const m = k.get(`trouser_${s}`);
        const b = m.userData.bone as number[];
        k.dress(m, { ...paper, deform: PLEATED, uniforms: { uKnee: { value: new THREE.Vector3(...b.slice(0, 3)) }, uHem: { value: new THREE.Vector3(...b.slice(3, 6)) }, uOpen: this.open } } as Look);
      }
    });
    this.use(kit);
    for (const f of FOLDS) this.axes.set(f.piece, new THREE.Vector3(...(f.axis ?? (kit.get(f.piece).userData.axis as Three))).normalize());
    this.legs = (['r', 'l'] as const).map((s) => ({ node: kit.get(`trouser_${s}`), foot: kit.get(`foot_${s}`), ankle: kit.get(`trouser_${s}`).userData.ankle as Three, by: LEG[s] }));
    if (this.reduced) this.at = DONE;
    this.fold();
    this.flutter();
  }

  protected begin(mode: EnterMode) {
    if (mode === 'still') this.at = DONE;
    else if (this.at >= DONE) this.air = -0.5;
  }

  leave() {
    super.leave();
    // whoever goes on finds it finished the next time
    if (this.at > 0) this.at = DONE;
  }

  private fold() {
    if (this.drawn === this.at) return;
    this.drawn = this.at;
    const { kit, at } = this;
    for (const f of FOLDS) kit.get(f.piece).quaternion.setFromAxisAngle(this.axes.get(f.piece)!, angle(f, at));
    kit.get('jacket').quaternion.setFromAxisAngle(X, bowed(at));
    this.open.value = pleats(at);
    const k = stepped(at);
    const legs = this.legs.map((l) => l.by * k);
    this.legs.forEach((l, i) => {
      l.node.quaternion.setFromAxisAngle(X, legs[i]);
      l.foot.quaternion.setFromAxisAngle(X, -legs[i]);
    });
    kit.get('ninja').position.y = hips(this.legs.map((l) => l.ankle), legs);
  }

  /** the ends of the headband: still folded, or in the air */
  private flutter() {
    const air = gust(this.air) + 0.35 * (1 - Math.min(1, Math.abs(this.at - DONE + 0.3) / 0.5));
    for (const [name, n] of Object.entries(TAILS))
      for (let i = 0; i < n; i++) {
        const [side, up] = wave(i, this.t, air, name === 'b');
        const q = this.kit.get(`tail_${name}${i}`).quaternion;
        q.setFromAxisAngle(Y, tail(i, this.at) + side + this.trail * (0.3 + 0.12 * i));
        q.multiply(Q.setFromAxisAngle(X, up));
      }
    if (this.at >= DONE) {
      // and the corner of a skirt lifts
      const f = this.axes.get('skirt_right')!;
      this.kit.get('skirt_right').quaternion.setFromAxisAngle(f, -0.1 * gust(this.air - 0.25));
    }
  }

  protected tick(dt: number, m: Motion) {
    if (this.here && this.at < DONE) {
      this.at = Math.min(DONE, this.at + dt);
      this.fold();
    }
    if (this.here && !this.reduced) {
      this.air += dt;
      if (this.air > GUST.every) this.air = 0;
    }
    // turned quickly, the ends stay behind
    this.trail = toward(this.trail, this.reduced ? 0 : Math.max(-0.5, Math.min(0.5, -m.yawV * 0.12)), 5, dt);
    this.flutter();
  }

  shadows(pen: ShadowPen) {
    const k = 1 - stepped(this.at);
    const [c, s] = [Math.cos(TURN), Math.sin(TURN)];
    for (const [x, z] of [[-0.24, -0.62 * k], [0.15, 0.12 + 0.3 * k]]) pen(x * c + z * s, -x * s + z * c, 0.15, 0.1, 0, 0.75, 0);
    pen(-0.05 * k, 0.04, 0.25 + 0.42 * k, 0.24 + 0.12 * k, 0, 0.36, 0);
  }

  dispose() {
    super.dispose();
    this.sheet.dispose();
  }
}
