import * as THREE from 'three';
import type { TechId } from '@/content/tech';
import { Kit, Sculpture, toward, type Look } from './kit';
import { createInkMaterial } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { clamp01, inOut, lerp, smooth, win } from './motion';
import { TURN, arm, car, rocket, turned, turning } from './codeninjas.loop';
import { LOOPS, drawWriting, tip, write, type Tip, type Writing } from './codeninjas.chalk';
import type { View } from '../camera';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Code Ninjas: a small mechanical classroom.
 *
 * The chalk writes a loop of two lines on the board. A belt takes hold of the
 * one shaft that runs through three desks, the shaft turns once, and what a
 * student made on each of them does what it does: the car drives, the rocket
 * lifts off, the robot waves (codeninjas.loop.ts). Next time the same loop is
 * written in the next of the four languages; pressing the label of one of them
 * writes it in that one.
 */

/** where the desks stand, the top of them, and their middle from the front to the back (build_codeninjas.py) */
const DESKS = [-0.63, 0, 0.63] as const;
const FLOOR = 0.15;
const TOP = FLOOR + 0.43;
const DZ = 0.17;
const SHAFT = FLOOR + 0.302;
/** the ways: of the car (m), of the two rods, and how far the robot's arm goes up (rad) */
const DRIVE = 0.18;
const LIFT = 0.066;
const ROD = 0.04;
const RAISE = 2.62;
/** the belt's wheels: how large, and where */
const WHEELS = { x: 0.315, low: 0.041, high: 0.031 };
/** the slate (m), and what is written on it (px per m, how thick the chalk is) */
const SLATE = { w: 1.366, h: 0.566 };
const PRINT = { px: 800, thick: 0.0118 };
/** where the bar with the chalk waits, how far it goes to the left, and how far the chalk's tip is from it */
const BAR = { rest: 0.655, left: -0.665, tip: 0.0635 };
/** how long the bar takes to wipe the board, to go to the first letter, and to come home (s) */
const WIPE = 0.62;
const GLIDE = 0.5;
const HOME = 0.85;
/** from the last stroke until the belt takes hold (s) */
const THEN = 0.08;
/** it shows what it does, once, after this long without a hand on it (s) */
const PATIENCE = 9;

const CHALK = /* glsl */ `
uniform sampler2D uChalk;
uniform float uNow;
uniform float uClean;
uniform float uDust;
float cnHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cnNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cnHash(i), cnHash(i + vec2(1.0, 0.0)), f.x), mix(cnHash(i + vec2(0.0, 1.0)), cnHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  // chalk of the lessons before, wiped from side to side
  vec2 q = vMap + vec2(0.0, 0.05 * sin(vMap.x * 4.1 + 0.6) + 0.02 * sin(vMap.x * 9.0 + vMap.y * 5.0));
  float streak = cnNoise(q * vec2(2.2, 13.0)) * 0.6 + cnNoise(q * vec2(5.0, 37.0) + 3.1) * 0.4;
  float cloud = smoothstep(0.2, 1.0, cnNoise(q * vec2(4.2, 2.6) + 7.7) * 0.75 + streak * 0.35);
  vec3 white = vec3(0.94, 0.93, 0.87);
  float dust = (0.045 + 0.085 * uDust) * cloud;
  hi = mix(hi, white, dust);
  lo = mix(lo, white, dust);
  // what is older than now, and hasn't been wiped away
  vec4 c = texture(uChalk, vMap);
  float on = c.a * step(c.r / max(c.a, 1e-3) + 0.002, uNow) * step(vMap.x, uClean);
  // the stick skips over the roughness of the slate
  float skip = cnNoise(vMap * vec2(610.0, 253.0)) * 0.55 + cnNoise(vMap * vec2(290.0, 120.0) + 9.0) * 0.45;
  float line = smoothstep(0.16, 0.5, on - 0.52 * skip * skip);
  hi = mix(hi, white, line * 0.97);
  lo = mix(lo, white * 0.86, line * 0.97);
}
`;

const WEAVE = /* glsl */ `
uniform float uRun;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float k = step(0.72, fract(vMap.x * 30.0 - uRun));
  hi = mix(hi, vec3(0.95, 0.9, 0.8), k);
}
`;

/** boards of a floor: a line where two meet, and their ends */
const PLANKS = /* glsl */ `
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  float row = at.z / 0.12 + 0.5;
  float n = floor(row);
  float w = fwidth(row);
  float gap = 1.0 - smoothstep(0.012 + w * 0.4, 0.03 + w * 1.4, abs(fract(row) - 0.5 - 0.5 * sign(fract(row) - 0.5)));
  float col = at.x / 0.86 + fract(n * 0.382) ;
  float v = fwidth(col);
  gap = max(gap, 1.0 - smoothstep(0.0015 + v * 0.4, 0.004 + v * 1.4, min(fract(col), 1.0 - fract(col))));
  float tone = fract(sin(n * 12.98 + floor(col) * 78.2) * 437.5);
  hi *= (0.93 + 0.12 * tone) * (1.0 - 0.5 * gap);
  lo *= (0.93 + 0.12 * tone) * (1.0 - 0.3 * gap);
}
`;

export async function createCodeNinjas(ctx: SceneContext): Promise<StageScene> {
  const s = new CodeNinjas(ctx);
  await s.build();
  return s;
}

class CodeNinjas extends Sculpture {
  readonly scale = 1.06;
  /** the language that is being written, or whose toys are moving */
  active: TechId | null = null;
  /** seconds since the chalk was sent off, while anything goes on; the times at which it writes, and the belt takes hold */
  private s = 0;
  private runs = false;
  private from = { write: 0, turn: 0, end: 0 };
  /** the board had something on it that has to go first; what is on it now, and what comes next */
  private wipes = false;
  private shown = -1;
  private now_ = 0;
  private next = -1;
  private readonly texts: Writing[] = LOOPS.map((l) => write(l.lines));
  private readonly canvas = document.createElement('canvas');
  private sheet!: THREE.CanvasTexture;
  private readonly on = { value: 0 };
  private readonly clean = { value: 1 };
  private readonly dust = { value: 0 };
  private readonly belt = { value: 0 };
  private readonly at: Tip = { x: 0, y: 0, down: false };
  /** where the bar is, how high the chalk, and how hard it is pressed */
  private bar = BAR.rest as number;
  private high = 0;
  private press = 0;
  private felt = 0;
  private readonly tap = new Spring(0, { frequency: 6, damping: 0.45 });
  /** how the three give when they start and stop, or when they are poked */
  private readonly nod = [0, 1, 2].map(() => new Spring(0, { frequency: 4.6, damping: 0.26 }));
  private readonly hop = [0, 1, 2].map(() => new Spring(0, { frequency: 5, damping: 0.5 }));
  private readonly was = { car: 0, rocket: 0 };
  private hovered = false;
  private near = 0;
  private gaze = 0;
  private idle = 0;
  private known = false;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.66, el: 14.5 } : { top: 1.5, el: 13 };
  }

  async build() {
    const birch: Look = { as: 'oil', light: ['#D9B485', '#D8B487'], dark: ['#4A331F', '#7A5B3C'], second: ['#EBD0A8', '#E8CDA5'], along: 'x', span: [0.8, 0.3], strokes: 0.4, gloss: 0.16 };
    const petrol: Look = { as: 'oil', light: ['#33606A', '#3C7480'], dark: ['#10252B', '#1D3F48'], second: ['#417682', '#4B8894'], along: 'x', span: [0.6, 0.3], strokes: 0.4, gloss: 0.2 };
    const coral: Look = { as: 'oil', light: ['#D65A3F', '#DB6246'], dark: ['#4E170D', '#7C2B1B'], second: ['#E57A5C', '#E98264'], along: 'x', span: [0.4, 0.2], strokes: 0.35, gloss: 0.34 };
    const mustard: Look = { as: 'oil', light: ['#E2A93F', '#E4AE48'], dark: ['#5B3A0C', '#8A601D'], second: ['#EFC064', '#F0C46C'], along: 'x', span: [0.4, 0.2], strokes: 0.35, gloss: 0.36 };
    const cream: Look = { as: 'oil', light: ['#EDE3CD', '#F4EBD8'], dark: ['#5D543F', '#8D836B'], along: 'x', span: [0.4, 0.2], strokes: 0.25, gloss: 0.3 };
    const teal: Look = { as: 'oil', light: ['#7FB3AC', '#86BBB4'], dark: ['#1F3D3B', '#3C6663'], second: ['#98C7C0', '#9ED0C8'], along: 'y', span: [0.3, 0.2], strokes: 0.35, gloss: 0.3 };
    const glassy: Look = { as: 'ink', light: ['#4F6E75', '#4D6D75'], dark: ['#0E1A1D', '#12262B'], night: true, from: 1.1, to: 0.6, soft: 0.6, gloss: 0.95, edge: 0.2 };
    const white: Look = { as: 'solid', tone: ['#F1EEE4', '#F7F4EB'], spec: 0.05 };
    const looks: Record<string, Look | string> = {
      base: petrol,
      floor: { ...birch, light: ['#A87A4C', '#B88958'], dark: ['#2F1D10', '#5E4229'], second: ['#BE905F', '#CBA06E'], paint: PLANKS },
      rug: { as: 'felt', light: ['#3A6F7A', '#437E8A'], dark: ['#10262C', '#1C434C'], nap: 0.008 },
      desk: birch,
      drawers: coral,
      ...Object.fromEntries([0, 1, 2].map((i) => [`no_${i}`, cream])),
      car: mustard,
      panes: glassy,
      lights: cream,
      wheel_0: { ...birch, along: 'y', span: [0.1, 0.05] },
      wheel_1: { ...birch, along: 'y', span: [0.1, 0.05] },
      rocket: { ...cream, along: 'y' },
      nose: { ...coral, along: 'y' },
      pane: glassy,
      flame: { as: 'felt', light: ['#F2A33A', '#F2A33A'], dark: ['#A34A12', '#A34A12'], nap: 0.01 },
      pad: { as: 'felt', light: ['#7A3426', '#8C3E2E'], dark: ['#2C0F0A', '#4B1D14'], nap: 0.004 },
      robot: teal,
      feet: coral,
      chest: cream,
      hand_l: coral,
      hand_r: coral,
      head: teal,
      antenna: coral,
      frame: { ...birch, light: ['#C99B66', '#CB9F6B'], second: ['#DFB888', '#DDB786'] },
      back: 'coal',
      motor: petrol,
      // (long and thin: dots would be noise on them)
      rails: 'steel',
      shaft: 'steel',
      posts: { ...birch, light: ['#C99B66', '#CB9F6B'], along: 'y' },
      ledge: { ...birch, light: ['#C99B66', '#CB9F6B'] },
      sticks: white,
      stick_y: { as: 'solid', tone: ['#EFC15A', '#EFC15A'], spec: 0.05 },
      block: { ...birch, light: ['#C99B66', '#CB9F6B'] },
      pad_felt: { as: 'felt', light: ['#CF5A42', '#CF5A42'], dark: ['#4E170D', '#6A2013'], nap: 0.006 },
      wiper: { as: 'felt', light: ['#CF5A42', '#CF5A42'], dark: ['#4E170D', '#6A2013'], nap: 0.006 },
      chalk: white,
    };
    this.canvas.width = Math.round(SLATE.w * PRINT.px);
    this.canvas.height = Math.round(SLATE.h * PRINT.px);
    this.sheet = new THREE.CanvasTexture(this.canvas);
    this.sheet.premultiplyAlpha = true;
    this.sheet.anisotropy = 4;
    const kit = await Kit.load(this.ctx, 'codeninjas', looks, (k) => this.furnish(k));
    this.use(kit);

    this.part(['slate', 'frame', 'ledge', 'posts', 'back', 'bar', 'shoes', 'holder', 'chalk', 'rails', 'sticks', 'stick_y', 'block', 'pad_felt', 'wiper', 'motor'], {
      cursor: 'pointer',
      hover: (on) => (this.hovered = on),
      click: () => this.teach(),
    });
    (
      [
        ['car', 'panes', 'lights', 'fender', 'wheel_0', 'wheel_1'],
        ['rocket', 'nose', 'porthole', 'pane'],
        ['robot', 'feet', 'chest', 'neck', 'hand_l', 'head', 'ears', 'antenna', 'arm', 'hand_r'],
      ] as const
    ).forEach((names, i) => this.part([...names], { cursor: 'grab', click: () => this.poke(i) }));
    this.actions.push({ id: 'write', label: 'Write the loop on the chalkboard, in the next language', run: () => this.teach() });
    this.apply(0);
  }

  private furnish(k: Kit) {
    const places = DESKS.map((x) => new THREE.Matrix4().makeTranslation(x, 0, 0));
    for (const name of ['desk', 'groove', 'drawers', 'knobs', 'legs', 'bushes']) k.many(name, places);
    k.get('slate').material = k.own(
      createInkMaterial(
        { light: ['#2C4037', '#33493F'], dark: ['#15211C', '#1B2A24'], from: 0.52, to: -0.5, soft: 0.94, pale: 0.9, edge: 0, ao: 0.4, baked: true, mapped: true, paint: CHALK },
        { uChalk: { value: this.sheet }, uNow: this.on, uClean: this.clean, uDust: this.dust },
      ),
    );

    // the belt: round both wheels and straight between them
    const easel = k.get('easel');
    easel.updateMatrix();
    const up = k.get('pulley').position.clone().applyMatrix4(easel.matrix);
    const g = new THREE.TubeGeometry(new Belt(new THREE.Vector2(DZ, SHAFT), WHEELS.low, new THREE.Vector2(up.z, up.y), WHEELS.high, WHEELS.x), 120, 0.0062, 7, true);
    const belt = new THREE.Mesh(g, k.own(createInkMaterial({ light: ['#D65A3F', '#DB6246'], dark: ['#5A1C10', '#7C2B1B'], from: 0.6, to: -0.3, soft: 0.8, pale: 0.8, edge: 0.2, mapped: true, paint: WEAVE }, { uRun: this.belt })));
    belt.name = 'belt';
    belt.raycast = () => {};
    k.root.add(belt);
  }

  // -------------------------------------------------------------------------
  // the lesson
  // -------------------------------------------------------------------------

  /** a label was pressed: that language, please */
  tech(id: TechId) {
    const i = LOOPS.findIndex((l) => l.id === id);
    if (i >= 0) this.teach(i);
  }

  private teach(i = this.runs && this.next < 0 ? -1 : (this.now_ + 1) % LOOPS.length) {
    this.known = true;
    this.idle = 0;
    // one lesson at a time: what is asked for in the meantime comes after it (the toys' turn is the time to ask)
    if (this.runs) {
      if (i < 0 && this.s > this.from.turn) i = (this.now_ + 1) % LOOPS.length;
      if (i >= 0 && i !== this.now_) this.next = i;
      return;
    }
    if (this.shown < 0 && i === (this.now_ + 1) % LOOPS.length && !this.asked) i = 0;
    this.asked = true;
    this.now_ = i;
    this.active = LOOPS[i].id;
    if (this.reduced) return this.finish(i);
    this.wipes = this.shown >= 0;
    const start = this.wipes ? WIPE : GLIDE;
    const turn = start + this.texts[i].time + THEN;
    this.from = { write: start, turn, end: turn + TURN };
    this.runs = true;
    this.s = 0;
    if (!this.wipes) this.print(i);
    this.ctx.say(`The chalk writes a loop in ${LOOPS[i].name}: ${LOOPS[i].lines.map((l) => l.trim()).join(' ')} Then the car drives, the rocket lifts off, and the robot waves.`);
  }

  private asked = false;

  /** what the chalk is going to write is on the slate, not to be seen yet */
  private print(i: number) {
    this.shown = i;
    this.on.value = 0;
    this.clean.value = 2;
    const g = this.canvas.getContext('2d')!;
    drawWriting(g, this.canvas.width, this.canvas.height, this.texts[i], SLATE, PRINT.thick);
    this.sheet.needsUpdate = true;
  }

  /** at once as it is afterwards: the loop on the board, everything in its place */
  private finish(i: number) {
    this.print(i);
    this.on.value = 1;
    this.runs = false;
    this.next = -1;
    this.s = 0;
    this.bar = BAR.rest;
    this.high = 0;
    this.press = this.felt = 0;
    this.apply(0);
  }

  private poke(i: number) {
    this.hop[i].kick(17);
    this.nod[i].kick(i === 1 ? 20 : -26);
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.idle = 0;
    this.known = this.asked = false;
    this.next = -1;
    this.active = null;
    this.belt.value = 0;
    for (const s of [...this.nod, ...this.hop, this.tap]) s.snap(0);
    this.was.car = this.was.rocket = 0;
    this.now_ = 0;
    this.finish(0);
    // whoever comes for the first time finds a clean board
    if (mode === 'first') {
      this.shown = -1;
      this.on.value = 0;
      this.dust.value = 0.3;
    } else this.asked = true;
    this.apply(0);
  }

  protected tick(dt: number) {
    if (this.runs) {
      const was = this.s;
      this.s += dt;
      if (this.wipes && was < WIPE && this.s >= WIPE) {
        this.dust.value = Math.min(1, this.dust.value + 0.35);
        this.print(this.now_);
      }
      if (this.s >= this.from.end + 0.1) {
        this.runs = false;
        this.active = null;
        this.s = 0;
        this.on.value = 1;
        const i = this.next;
        this.next = -1;
        if (i >= 0) this.teach(i);
      }
    } else if (this.reduced) this.active = null;
    else if (this.here && !this.known && this.shown < 0 && dt) {
      this.idle += dt;
      if (this.idle > PATIENCE && !this.motion.held) this.teach(0);
      else if (this.idle > 2.4 && (this.idle - 2.4) % 3.4 < dt) this.tap.kick(34);
    }
    this.near = toward(this.near, this.hovered ? 1 : 0, 12, dt);
    const p = this.ctx.pointer();
    this.gaze = toward(this.gaze, p && !this.reduced ? Math.max(-1, Math.min(1, p.x * 1.6 - 0.75)) : 0, 3.5, dt);
    for (const s of [...this.nod, ...this.hop, this.tap]) s.step(dt);
    this.apply(dt);
  }

  // -------------------------------------------------------------------------
  // everything where it is now
  // -------------------------------------------------------------------------

  private apply(dt: number) {
    const { kit, s, from } = this;
    this.chalk();

    // one turn of the shaft
    const t = this.runs ? s - from.turn : 0;
    const u = turned(t);
    const speed = turning(t) * TURN;
    kit.get('shaft').rotation.x = u * Math.PI * 2;
    kit.get('pulley').rotation.x = (u * Math.PI * 2 * WHEELS.low) / WHEELS.high;
    // (a mark on the belt goes as far as the wheel's rim)
    this.belt.value = (u * 2 * Math.PI * WHEELS.low * 30) / Belt.last;

    // the car on its pin: it leans back as it sets off, and forward as it stops
    const way = car(u) * DRIVE;
    const v = dt ? (way - this.was.car) / dt : 0;
    this.was.car = way;
    this.nod[0].target = Math.max(-0.5, Math.min(0.5, v * 2.6));
    kit.get('pin').position.x = DESKS[0] - DRIVE / 2 + way;
    const c = kit.get('car');
    c.position.set(DESKS[0] - DRIVE / 2 + way, TOP + Math.max(0, this.hop[0].value * 0.05), DZ);
    c.rotation.z = this.nod[0].value * 0.09;
    for (const i of [0, 1]) kit.get(`wheel_${i}`).rotation.z = -way / 0.0265;

    // the rocket on its rod
    const h = rocket(u);
    const landed = this.was.rocket > 0.002 && h <= 0.002;
    if (landed && dt) this.nod[1].kick(9);
    this.was.rocket = h;
    const push = kit.get('push');
    push.position.y = SHAFT + 0.0365 + h * LIFT;
    const r = kit.get('rocket');
    r.position.y = TOP + h * LIFT + Math.max(0, this.hop[1].value * 0.05);
    r.rotation.z = this.nod[1].value * 0.05 + h * 0.016 * Math.sin(this.t * 17);
    r.rotation.x = h * 0.012 * Math.sin(this.t * 23 + 1);
    const flame = kit.get('flame');
    const f = smooth(win(h, 0.12, 0.75));
    flame.visible = f > 0.02;
    flame.scale.set(0.6 + 0.4 * f, f * (0.94 + 0.13 * Math.sin(this.t * 41) + 0.07 * Math.sin(this.t * 67)), 0.6 + 0.4 * f);

    // the robot: a rod lifts its arm, and it looks where the visitor is
    const a = arm(u);
    kit.get('lift').position.y = SHAFT + 0.0365 + a * ROD;
    kit.get('arm').rotation.z = a * RAISE + this.nod[2].value * 0.2;
    const body = kit.get('robot');
    body.position.y = TOP + Math.max(0, this.hop[2].value * 0.05);
    body.rotation.z = this.nod[2].value * 0.03 - a * 0.025;
    const head = kit.get('head');
    head.rotation.set(-0.05 * a, this.gaze * 0.42 * (1 - 0.6 * clamp01(a)), -0.13 * a - this.nod[2].value * 0.05);
    kit.get('needle').rotation.z = lerp(0.85, -0.75, clamp01(speed)) + (speed > 0.1 ? 0.05 * Math.sin(this.t * 31) : 0);
  }

  /** the bar, the chalk on it, and the felt that wipes */
  private chalk() {
    const { s, from, at } = this;
    const L = BAR.left;
    let x: number = BAR.rest;
    let y = 0;
    let press = 0;
    let felt = 0;
    if (this.runs) {
      const w = this.texts[this.now_];
      const first = tip(w, 0, at);
      const [x0, y0] = [first.x + BAR.tip, first.y];
      if (s < from.write) {
        if (this.wipes) {
          // felt on, all the way to the left, and there to the first letter
          const k = inOut(win(s, 0.06, WIPE - 0.1));
          x = lerp(BAR.rest, L, k);
          felt = win(s, 0, 0.07) * (1 - win(s, WIPE - 0.1, WIPE));
          this.clean.value = 0.5 + (x + 0.004) / SLATE.w;
          this.on.value = 1;
          x = lerp(x, x0, smooth(win(s, WIPE - 0.1, WIPE)));
          y = lerp(0, y0, smooth(win(s, 0.2, WIPE)));
        } else {
          x = lerp(BAR.rest, x0, inOut(win(s, 0, GLIDE - 0.04)));
          y = lerp(0, y0, smooth(win(s, 0.1, GLIDE - 0.04)));
        }
        press = win(s, from.write - 0.06, from.write);
      } else {
        const k = s - from.write;
        const p = tip(w, k, at);
        x = p.x + BAR.tip;
        y = p.y;
        press = k > w.time ? 1 - win(k, w.time, w.time + 0.12) : p.down ? 1 : 0.45;
        this.on.value = clamp01(k / w.time);
        if (k > w.time) {
          const home = inOut(win(k, w.time + 0.1, w.time + 0.1 + HOME));
          x = lerp(x, BAR.rest, home);
          y = lerp(y, 0, home);
          this.on.value = 1;
        }
      }
      this.bar = x;
      this.high = y;
      this.press = press;
      this.felt = felt;
    }
    const { kit } = this;
    // (the bar can't stand still at once: it trembles a little when it is tapped)
    const ready = this.near * 0.3 * (this.runs ? 0 : 1);
    kit.get('bar').position.x = this.bar - ready * 0.03 - Math.max(0, this.tap.value) * 0.055;
    kit.get('holder').position.y = this.high + this.tap.value * 0.025;
    kit.get('chalk').position.z = 0.0115 * (1 - this.press) - (this.runs ? 0 : Math.max(0, this.tap.value) * 0.022 + ready * 0.02);
    kit.get('wiper').position.z = -0.012 - this.felt * 0.0135;
  }

  shadows(pen: ShadowPen) {
    pen(0, 0, 0.99, 0.59, 0, 0.95, 1);
  }

  dispose() {
    this.sheet.dispose();
    super.dispose();
  }
}

/** a belt round two wheels that turn about x: their middles are given as (z, y) */
class Belt extends THREE.Curve<THREE.Vector3> {
  /** how long the last one made is (m) */
  static last = 1;
  private readonly pts: { z: number; y: number; l: number }[] = [];
  private readonly whole: number;

  constructor(a: THREE.Vector2, ra: number, b: THREE.Vector2, rb: number, private readonly x: number) {
    super();
    const d = b.clone().sub(a);
    const base = Math.atan2(d.y, d.x);
    // where the straight parts leave the wheels
    const off = Math.acos((ra - rb) / d.length());
    const add = (z: number, y: number) => {
      const last = this.pts[this.pts.length - 1];
      this.pts.push({ z, y, l: last ? last.l + Math.hypot(z - last.z, y - last.y) : 0 });
    };
    for (let i = 0; i <= 24; i++) {
      const w = base + off + ((2 * Math.PI - 2 * off) * i) / 24;
      add(a.x + ra * Math.cos(w), a.y + ra * Math.sin(w));
    }
    for (let i = 0; i <= 24; i++) {
      const w = base - off + (2 * off * i) / 24;
      add(b.x + rb * Math.cos(w), b.y + rb * Math.sin(w));
    }
    add(this.pts[0].z, this.pts[0].y);
    this.whole = this.pts[this.pts.length - 1].l;
    Belt.last = this.whole;
  }

  getPoint(t: number, out = new THREE.Vector3()) {
    const l = (((t % 1) + 1) % 1) * this.whole;
    let i = 1;
    while (i < this.pts.length - 1 && this.pts[i].l < l) i++;
    const [p, q] = [this.pts[i - 1], this.pts[i]];
    const k = (l - p.l) / Math.max(1e-6, q.l - p.l);
    return out.set(this.x, lerp(p.y, q.y, k), lerp(p.z, q.z, k));
  }
}
