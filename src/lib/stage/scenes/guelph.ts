import * as THREE from 'three';
import { Kit, Sculpture, type Look } from './kit';
import { TECH_ACTIVE } from '../palette';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { KEYS, REQUESTS, STROKES, T, lamp, stroke } from './guelph.call';
import { SCREEN, drawScreen, sizeOf } from './guelph.screen';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * University of Guelph: a support headset, far too large, and between its ear
 * cups the workstation it belongs to.
 *
 * It is there to be looked at. Now and then a request comes up on the small
 * screen; the light on the microphone goes on, somebody says what is wrong, a
 * few keys go down, and it gets its green mark (guelph.call.ts). Then nothing
 * happens for a while.
 */

/** how the headset stands: the left cup in front (rad), as in build_guelph.py */
const TURN = (21 * Math.PI) / 180;
const EAR = 0.655;
/** the keys on the keyboard: how high they lie, how far down one goes, and how far apart they are (m) */
const HIGH = 0.0243;
const DOWN = 0.0074;
const PITCH = 0.0292;

/** wide keys are the same key drawn out, and one that is down lies in the shade of the others */
const KEY = /* glsl */ `
attribute float aWide;
attribute float aDown;
void deform(inout vec3 p, inout vec3 n) {
  p.x += sign(p.x) * aWide;
  p.y -= aDown * ${DOWN.toFixed(4)};
  vBaked.g *= 1.0 - 0.75 * aDown;
}
`;

/** turned on a lathe: the light stands in it as two fans, and goes round with the viewer */
const SPUN = /* glsl */ `
uniform vec3 uUp;
uniform vec3 uSide;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec2 q = vec2(at.z, at.y / 1.1);
  float r = length(q);
  q /= max(r, 1e-4);
  vec3 groove = normalize(q.x * uUp - q.y * uSide);
  vec3 v = normalize(-vPv);
  float a = dot(groove, normalize(normalize(uSunV) + v));
  float b = dot(groove, normalize(normalize(uFillV) + v));
  float fan = pow(max(0.0, 1.0 - a * a), 14.0) + 0.35 * pow(max(0.0, 1.0 - b * b), 22.0);
  float fine = 0.5 + 0.5 * sin(r * 900.0);
  fine = mix(fine, 0.5, smoothstep(0.6, 1.6, fwidth(r * 900.0) / 3.14159));
  hi = mix(hi * (0.72 + 0.03 * fine), hi * 1.12, clamp(fan, 0.0, 1.0));
}
`;

export async function createGuelph(ctx: SceneContext): Promise<StageScene> {
  const s = new Guelph(ctx);
  await s.build();
  return s;
}

const M = new THREE.Matrix4();

class Guelph extends Sculpture {
  readonly scale = 1.07;
  readonly tall = 1.55;
  private fonts!: Fonts;
  private screen!: Print;
  private px = 60;
  private down!: THREE.InstancedBufferAttribute;
  private readonly discs: { mesh: THREE.Object3D; up: THREE.Vector3; side: THREE.Vector3 }[] = [];
  /** the request on the screen, and how long it has been there (s): the first one has long been put right */
  private n = 0;
  private at = 99;
  private drawn = '';

  async build() {
    const silver: Look = { as: 'ink', tone: 1, light: ['#C6CBC7', '#DCDFDC'], dark: ['#191D1B', '#343A36'], metal: 0.34, from: 0.76, to: -0.26, soft: 0.7, pale: 0.6, gloss: 0.5, edge: 0.36, ao: 0.8, scale: 1.75 };
    const slate: Look = { as: 'ink', tone: 1, light: ['#575D59', '#686E6A'], dark: ['#0F1210', '#1B1F1D'], metal: 0.24, from: 0.74, to: -0.26, soft: 0.74, pale: 0.6, gloss: 0.3, edge: 0.42, ao: 0.75, scale: 1.75 };
    // matt, and soft to the touch
    const cushion: Look = { ...slate, light: ['#4B504D', '#535855'], dark: ['#0C0E0D', '#161917'], metal: 0, from: 0.86, to: -0.12, soft: 0.8, gloss: 0, edge: 0.3, ao: 0.9 };
    const spun = (up: THREE.Vector3, side: THREE.Vector3): Look => ({ ...silver, light: ['#CDD2CE', '#E4E7E4'], metal: 0, from: 0.4, to: -0.4, gloss: 0, ao: 0.5, paint: SPUN, uniforms: { uUp: { value: up }, uSide: { value: side } } });
    const looks: Record<string, Partial<Look> | string> = {
      '@silver': silver,
      '@slate': slate,
      // small flat things: a few dots on them would only be dirt
      stand: { ...silver, plain: true, ao: 0.5 } as Look,
      monitor: { ...silver, plain: true, ao: 0.3 } as Look,
      keyboard: { ...silver, plain: true, ao: 0.3 } as Look,
      lamp: { ...slate, light: ['#3C423E', '#454B47'], plain: true, metal: 0, gloss: 0.4, ao: 0, edge: 0 } as Look,
      hub_cap: { ...silver, from: 0.6 } as Look,
      cable: { ...slate, light: ['#3C413E', '#383D3A'], dark: ['#0B0C0B', '#101211'], metal: 0, gloss: 0.5, from: 0.8, to: 0.05, soft: 0.7, ao: 0.6, edge: 0.2 } as Look,
      glass: { ...slate, light: ['#191C1A', '#1C1F1D'], dark: ['#0B0C0B', '#0E100F'], gloss: 0.8, plain: true, ao: 0.2 } as Look,
      key: { ...slate, light: ['#4A4F4C', '#505653'], plain: true, metal: 0, gloss: 0, ao: 0.6, edge: 0, deform: KEY } as Look,
    };
    for (const n of ['pad', 'mic', 'cushion_l', 'cushion_r']) looks[n] = cushion;
    for (const side of ['l', 'r']) {
      looks[`lining_${side}`] = { ...cushion, light: ['#3A3F3C', '#3E4340'], plain: true, ao: 0.6 } as Look;
      const d = { up: new THREE.Vector3(), side: new THREE.Vector3() };
      looks[`disc_${side}`] = spun(d.up, d.side);
      this.discs.push({ mesh: null!, ...d });
    }
    const [kit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'guelph', looks, (k) => {
        this.screen = createPrint(SCREEN.w, SCREEN.h, this.ctx.compact() ? 1 : 1.35);
        k.get('screen').material = k.own(createPicture(this.screen.texture, { gloss: 0.25 }));
        this.keys(k);
      }),
      printFonts('--font-archivo'),
    ]);
    this.use(kit);
    this.fonts = fonts;
    this.px = sizeOf(this.screen.g, fonts);
    ['l', 'r'].forEach((s, i) => (this.discs[i].mesh = kit.get(`disc_${s}`)));
    (kit.uniforms('lamp').uTintColor.value as THREE.Color).set(TECH_ACTIVE);
    this.tick(0);
  }

  private keys(k: Kit) {
    const g = k.get('key').geometry;
    g.setAttribute('aWide', new THREE.InstancedBufferAttribute(new Float32Array(KEYS.map((q) => ((q.w - 1) * PITCH) / 2)), 1));
    this.down = new THREE.InstancedBufferAttribute(new Float32Array(KEYS.length), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('aDown', this.down);
    const all = k.many('key', KEYS.map((q) => new THREE.Matrix4().makeTranslation(q.x * PITCH, HIGH, q.z * PITCH)));
    all.frustumCulled = false;
  }

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      this.at = 99;
      return;
    }
    // the next one is not long in coming
    if (this.at > T.off) this.at = T.end - (mode === 'first' ? 1 : 3);
  }

  protected tick(dt: number) {
    if (this.here && !this.reduced) {
      this.at += dt;
      if (this.at >= T.end) {
        this.at = 0;
        this.n = (this.n + 1) % REQUESTS.length;
      }
    }
    const { n, at } = this;
    this.kit.tint('lamp', lamp(at));

    const down = this.down.array as Float32Array;
    down.fill(0);
    for (const s of STROKES[n]) down[s.key] = Math.max(down[s.key], stroke(s.at, at));
    this.down.needsUpdate = true;

    // it is drawn again only while something on it changes
    const moment = at > T.done + 0.6 ? 'done' : at.toFixed(2);
    if (this.drawn !== `${n}:${moment}`) {
      this.drawn = `${n}:${moment}`;
      this.screen.draw((g) => drawScreen(g, this.fonts, this.px, n, moment === 'done' ? 99 : at));
    }

    for (const d of this.discs) {
      M.multiplyMatrices(this.ctx.camera.matrixWorldInverse, d.mesh.matrixWorld);
      d.up.setFromMatrixColumn(M, 1).normalize();
      d.side.setFromMatrixColumn(M, 2).normalize();
    }
  }

  shadows(pen: ShadowPen) {
    const [c, s] = [Math.cos(TURN), Math.sin(TURN)];
    for (const k of [-1, 1]) pen(k * EAR * c, -k * EAR * s, 0.13, 0.22, TURN, 0.75, 0);
    pen(0.018, 0, 0.47, 0.47, 0, 0.62, 0);
    pen(0.93, -0.42, 0.24, 0.3, 0, 0.22, 0);
    pen(0.5, -0.68, 0.4, 0.09, 0, 0.25, 0);
  }

  dispose() {
    super.dispose();
    this.screen.texture.dispose();
  }
}
