import * as THREE from 'three';
import { Kit, Sculpture, toward, type Look } from './kit';
import { createPrint, printFonts } from '../stipple/picture';
import { createInkMaterial, type InkOpts } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, lerp, smooth, win } from './motion';
import { DREAD, END, HITS, LINK, PRINT, TICKETS, crank, hits, linkage, printed, taken } from './guelph.run';
import { COUNT, HANGS, PILE, TICKET, lay } from './guelph.strip';
import { ISSUES, SHEET, STAMP, drawTickets } from './guelph.tickets';
import type { View } from '../camera';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * University of Guelph: a help desk, and a ticket printer that somebody has
 * glued eyes to.
 *
 * Ring the bell and it prints a ticket, then another, and then it can't stop:
 * a strip of eight shoots into the air. The stamp catches up with it, one
 * ticket at a time, and the strip folds itself onto a neat pile. Everything
 * follows from the time since the bell (guelph.run.ts); only what is loose, the
 * eyes, the paper, the drawer, moves by itself.
 */

/** the counter goes down this far under what is y = 0 in the model, and its top is here: the pile's lowest ticket lies on it (m) */
const COUNTER = 0.12;
const FLOOR = 0.08;
/** tickets on the pile while nothing happens, and the first one that is on top */
const LYING = 7;
/** the desk looks at the viewer, more or less (rad) */
const TURN = (-50 * Math.PI) / 180;
const PRINTER = { x: -0.6, y: 0.08 };
const BELL = { x: 0.02, z: 0.655, y: 0.08 };
/** the bell rings itself, once, after this long without a hand on it (s) */
const PATIENCE = 9;

const YELLOW = { light: ['#F7E3A0', '#FFF1BF'], dark: ['#5E4B1C', '#A88F4C'] } satisfies Pick<InkOpts, 'light' | 'dark'>;

/** the print on the strip, and on what lies on the pile: vMap is how far across it, and its place in tickets */
const PRINTED = /* glsl */ `
uniform sampler2D uFront;
uniform float uHits;
uniform float uHead;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float n = floor(vMap.y);
  float f = vMap.y - n;
  vec2 dx = dFdx(vMap) / vec2(${SHEET.cols}.0, 2.0);
  vec2 dy = dFdy(vMap) / vec2(${SHEET.cols}.0, 2.0);
  float aa = fwidth(vMap.x);
  if (vMap.x > -0.5 && vMap.x < 1.5) {
    if (gl_FrontFacing) {
      float row = n < uHits + 0.5 ? 0.0 : 1.0;
      vec2 uv = vec2((mod(n, ${SHEET.cols}.0) + clamp(vMap.x, 0.004, 0.996)) / ${SHEET.cols}.0, (row + clamp(f, 0.004, 0.996)) / 2.0);
      hi *= textureGrad(uFront, uv, dx, dy).rgb;
      // the stamp takes the light from it before it touches it
      if (n == uHits + 1.0 || n == uHits) {
        vec2 d = abs(vec2(vMap.x - 0.5 - 0.35 * uHead, f - ${STAMP.at.toFixed(2)} + 0.12 * uHead)) - vec2(0.27, 0.12);
        covered = 1.0 - 0.75 * (1.0 - smoothstep(-0.02 - 0.12 * uHead, 0.03 + 0.12 * uHead, max(d.x, d.y))) * (1.0 - smoothstep(0.25, 0.9, uHead));
      }
    }
    // a line along both edges, and where the tickets come apart
    float e = min(vMap.x, 1.0 - vMap.x);
    float line = 0.6 * (1.0 - smoothstep(aa * 0.9, aa * 1.9, e));
    float a2 = length(vec2(dFdx(vMap.y), dFdy(vMap.y)));
    float p = min(f, 1.0 - f);
    line = max(line, 0.55 * (1.0 - smoothstep(max(0.0045, a2 * 0.7), max(0.007, a2 * 1.5), p)) * step(0.35, fract(vMap.x * 21.0)));
    hi *= 1.0 - line;
  } else if (vMap.x < 0.0) hi *= 0.9;
}
`;

/** its dots go with the paper */
const MOVES = /* glsl */ `
void deform(inout vec3 p, inout vec3 n) { vRest = vec3(uv.x * ${TICKET.w}, uv.y * ${TICKET.l}, 0.0) * uUnit; }
`;
/** on the pile every other one lies on its face */
const LIES = /* glsl */ `
attribute float aNo;
void deform(inout vec3 p, inout vec3 n) {
  vMap.y += aNo;
  if (vMap.x > -0.5 && mod(aNo, 2.0) > 0.5) vMap.x += 3.0;
}
`;

export async function createGuelph(ctx: SceneContext): Promise<StageScene> {
  const s = new Guelph(ctx);
  await s.build();
  return s;
}

const UP = new THREE.Vector3(0, 1, 0);
const V = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);

/** the same for every ticket: how crooked it lies before the pile is squared */
const crooked = (n: number, k: number) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/** an eye from a craft shop: a black disc that is loose under glass */
class Eye {
  x = 0;
  y = -1;
  private vx = 0;
  private vy = 0;

  /** `look`: where it would like to look (-1..1), how much it can; `ax`, `ay`: what shakes it */
  step(dt: number, look: { x: number; y: number }, calm: number, ax: number, ay: number) {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += ((look.x - this.x) * 190 * calm - this.vx * (3 + 17 * calm) + ax) * h;
      this.vy += ((look.y - this.y) * 190 * calm - this.vy * (3 + 17 * calm) + ay - 62 * (1 - calm)) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
      const r = Math.hypot(this.x, this.y);
      if (r > 1) {
        // it knocks against the rim
        const [nx, ny] = [this.x / r, this.y / r];
        const out = this.vx * nx + this.vy * ny;
        if (out > 0) {
          this.vx -= 1.5 * out * nx;
          this.vy -= 1.5 * out * ny;
        }
        this.x = nx;
        this.y = ny;
      }
    }
  }

  still(look: { x: number; y: number }) {
    this.x = look.x;
    this.y = look.y;
    this.vx = this.vy = 0;
  }
}

class Guelph extends Sculpture {
  readonly scale = 1.24;
  /** seconds since the bell, while it is at work */
  private s = 0;
  private runs = false;
  private again = false;
  /** tickets of all the rings before, and the number of the one that lies lowest on the board */
  private before = 0;
  private lowest = -LYING - 2;
  private strip!: THREE.Mesh;
  private pile!: THREE.InstancedMesh;
  private readonly rows = new Float32Array(COUNT * 3);
  private readonly count = { value: 0 };
  private readonly head = { value: 1 };
  private readonly eyes = [new Eye(), new Eye()];
  private readonly look = { x: 0.7, y: -0.45 };
  /** the bell's button, and how the bell rocks; the printer's drawer, how it hops, leans and squats */
  private readonly knob = new Spring(0, { frequency: 7, damping: 0.5 });
  private readonly rock = new Spring(0, { frequency: 11, damping: 0.09 });
  private readonly drawer = new Spring(0, { frequency: 5, damping: 0.42 });
  private readonly hop = new Spring(0, { frequency: 6, damping: 0.4 });
  private readonly lean = new Spring(0, { frequency: 4.4, damping: 0.3 });
  private readonly squat = new Spring(0, { frequency: 3.4, damping: 0.34 });
  /** the paper in the air: a wave in it, and how it leans when the plate turns */
  private wave = 0;
  private phase = 0;
  private readonly sway = new Spring(0, { frequency: 1.5, damping: 0.22 });
  private hovered = false;
  private near = 0;
  private known = false;
  private idle = 0;
  private stroke = 0;
  private strokes: THREE.Mesh[] = [];

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.5, el: 16 } : { top: 1.5, el: 14.5 };
  }

  async build() {
    const wood: Look = { as: 'oil', light: ['#C99A63', '#CE9F69'], dark: ['#4A2F18', '#77502C'], second: ['#DDB582', '#E0B988'], along: 'x', span: [1.1, 0.34], strokes: 0.45, gloss: 0.12 };
    const blue: Look = { as: 'oil', light: ['#8FB9CC', '#8DB8CC'], dark: ['#24424F', '#3F6577'], second: ['#A6CBDA', '#A5CAD9'], along: 'y', span: [0.6, 0.4], strokes: 0.3, relief: 0.5, gloss: 0.3 };
    const cream: Look = { as: 'oil', light: ['#F1E8D4', '#F6EEDD'], dark: ['#5F563F', '#8E836A'], along: 'z', span: [0.4, 0.2], strokes: 0.25, gloss: 0.2 };
    const brass: Look = { as: 'ink', light: ['#E9C063', '#E2B54E'], dark: ['#4F340C', '#64430F'], metal: 0.3, from: 0.62, to: -0.08, soft: 0.62, pale: 0.6, gloss: 0.9, edge: 0.35, scale: 1.5 };
    const looks: Record<string, Look | string> = {
      board: wood,
      slats: { ...wood, light: ['#B98650', '#C08E58'], second: ['#CFA06A', '#D3A772'], along: 'y', span: [0.2, 0.05] },
      body: blue,
      drawer: cream,
      keys: cream,
      sign: cream,
      eye_0: { as: 'ink', light: ['#F9F8F3', '#FFFFFF'], dark: ['#3A3F3C', '#777D79'], from: 0.4, to: -0.4, soft: 0.5, pale: 0.8, gloss: 0.3, edge: 0.55 },
      eye_1: { as: 'ink', light: ['#F9F8F3', '#FFFFFF'], dark: ['#3A3F3C', '#777D79'], from: 0.4, to: -0.4, soft: 0.5, pale: 0.8, gloss: 0.3, edge: 0.55 },
      pupil_0: 'bead',
      pupil_1: 'bead',
      slope: 'enamel',
      dome: brass,
      button: brass,
      felt: { as: 'felt', light: ['#4B8A68', '#47845F'], dark: ['#12301F', '#1D4630'], nap: 0.006 },
      head: { as: 'oil', light: ['#D9AE74', '#D6AA70'], dark: ['#4A2F18', '#6F4B28'], second: ['#E6C595', '#E3C08E'], along: 'x', span: [0.5, 0.25], strokes: 0.4, gloss: 0.3 },
      rubber: { as: 'oil', light: ['#1F8A58', '#1A8252'], dark: ['#07351F', '#0B3F26'], along: 'x', span: [0.6, 0.3], strokes: 0.3 },
      roll: {
        as: 'ink',
        ...YELLOW,
        from: 0.5,
        to: -0.3,
        soft: 0.6,
        pale: 0.7,
        edge: 0.4,
        // the turns of paper on it, seen from the side
        paint: /* glsl */ `
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float side = step(0.197, abs(at.z));
  float r = length(at.xy) / 0.0068;
  float w = fwidth(r);
  hi *= 1.0 - side * 0.3 * smoothstep(0.36 - w, 0.36 + w, abs(fract(r) - 0.5)) * (1.0 - smoothstep(0.35, 0.8, w));
}`,
      },
    };
    const fonts = await printFonts();
    const sheet = createPrint(SHEET.w * SHEET.cols, SHEET.h * SHEET.rows, this.ctx.compact() ? 0.75 : 1);
    sheet.draw((g) => drawTickets(g, fonts));
    const kit = await Kit.load(this.ctx, 'guelph', looks, (k) => this.furnish(k, sheet.texture));
    this.use(kit);
    kit.root.rotation.y = TURN;
    kit.root.position.y = COUNTER;

    const bell = { cursor: 'pointer', hover: (on: boolean) => (this.hovered = on), click: () => this.ring() };
    this.part(['dome', 'button', 'foot', 'felt'], bell);
    // the printer doesn't like to be poked
    this.part(['body', 'drawer', 'eye_0', 'eye_1', 'pupil_0', 'pupil_1', 'roll', 'sign'], { cursor: 'grab', click: () => this.poke() });
    this.actions.push({ id: 'ring', label: 'Ring the service bell', run: () => this.ring() });
    this.apply(0);
  }

  private furnish(k: Kit, sheet: THREE.Texture) {
    const paper: InkOpts = { ...YELLOW, from: 0.5, to: -0.36, soft: 0.8, pale: 0.75, edge: 0.12, mapped: true, paint: PRINTED };
    const shared = { uFront: { value: sheet }, uHits: this.count, uHead: this.head };
    // the strip: two corners to a row
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(COUNT * 2 * size), size).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < COUNT - 1; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    g.setIndex(index);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < COUNT; i++) uv.setX(i * 2 + 1, 1);
    this.strip = new THREE.Mesh(g, k.own(createInkMaterial({ ...paper, twoSided: true, deform: MOVES }, shared)));
    this.strip.name = 'strip';
    this.strip.frustumCulled = false;
    this.strip.raycast = () => {};
    k.root.add(this.strip);

    // the pile: one box to a ticket, its top is the ticket's face
    const box = new THREE.BoxGeometry(TICKET.l, PILE.thick * 0.86, TICKET.w);
    const [at, facing, map] = ['position', 'normal', 'uv'].map((a) => box.getAttribute(a));
    for (let i = 0; i < at.count; i++) map.setXY(i, facing.getY(i) > 0.5 ? 0.5 - at.getZ(i) / TICKET.w : -1, 0.5 - (at.getX(i) / TICKET.l) * 0.996);
    const many = LYING + TICKETS + 4;
    box.setAttribute('aNo', new THREE.InstancedBufferAttribute(new Float32Array(many), 1).setUsage(THREE.DynamicDrawUsage));
    this.pile = new THREE.InstancedMesh(box, k.own(createInkMaterial({ ...paper, deform: LIES }, shared)), many);
    this.pile.name = 'pile';
    this.pile.frustumCulled = false;
    this.pile.raycast = () => {};
    k.root.add(this.pile);

    // what one hears of a bell in a picture
    const rod = new THREE.CapsuleGeometry(0.0052, 0.05, 3, 8);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(rod);
      k.dress(m, { as: 'solid', tone: ['#F3F2EC', '#191B19'], spec: 0 });
      m.name = `stroke_${i}`;
      m.visible = false;
      m.raycast = () => {};
      this.strokes.push(m);
      k.root.add(m);
    }
  }

  // -------------------------------------------------------------------------
  // the bell
  // -------------------------------------------------------------------------

  private ring() {
    this.known = true;
    this.idle = 0;
    this.chime(1);
    if (this.reduced) return this.settle();
    // it was heard: once more after this
    if (this.runs) this.again = this.s > HITS[4];
    else this.start();
  }

  private chime(k: number) {
    this.knob.velocity = -34 * k;
    this.rock.velocity += 9 * k;
    if (this.reduced) return;
    this.tasks.run('stroke', 0.42, (u) => (this.stroke = k > 0.5 ? 1 - u : 0), () => (this.stroke = 0));
  }

  private poke() {
    this.lean.kick(this.lean.value > 0 ? -1.6 : 1.6);
    this.hop.kick(0.5);
    if (!this.runs) this.chime(0.35);
  }

  private start() {
    this.runs = true;
    this.again = false;
    this.s = 0;
    // the pile sinks into the board, and there is room for ten more
    const from = this.lowest;
    const to = this.before - LYING - 2;
    if (to !== from) this.tasks.run('sink', 0.36, (u) => (this.lowest = lerp(from, to, smooth(u))));
    this.ctx.say('The bell rings. Ten tickets come out of the printer, eight of them at once.');
  }

  /** at once as it will be */
  private settle() {
    this.lowest = this.before - LYING - 2;
    this.before += TICKETS;
    this.s = 0;
    this.runs = false;
    this.tell();
    this.apply(0);
  }

  private tell() {
    const on = ISSUES[this.before % ISSUES.length];
    this.ctx.say(`All ten tickets are stamped as resolved and lie on a neat pile. On the desk: "${on.text}" ${on.fix}`);
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.runs = this.again = this.known = false;
    this.idle = this.s = this.stroke = this.wave = 0;
    this.before = mode === 'first' ? 0 : TICKETS;
    this.lowest = -LYING - 2;
    for (const s of [this.knob, this.rock, this.drawer, this.hop, this.lean, this.squat, this.sway]) s.snap(0);
    this.eyes.forEach((e) => e.still(this.look));
    this.apply(0);
  }

  protected tick(dt: number) {
    const was = this.s;
    if (this.runs) {
      this.s = Math.min(END, this.s + dt);
      this.happen(was, this.s);
      if (this.s >= END) {
        this.before += TICKETS;
        this.runs = false;
        this.s = 0;
        this.tell();
        if (this.again) {
          this.chime(1);
          this.start();
        }
      }
    } else if (this.here && !this.known && !this.reduced && dt) {
      this.idle += dt;
      if (this.idle > PATIENCE && !this.motion.held) this.ring();
      else if (this.idle > 2.4 && (this.idle - 2.4) % 3.4 < dt) this.chime(0.4);
    }
    this.near = toward(this.near, this.hovered ? 1 : 0, 14, dt);
    // a hand near the bell already weighs on its button
    this.knob.target = -this.near * 0.35;
    // paper leans away from where it is turned to
    this.sway.target = this.reduced ? 0 : Math.max(-0.09, Math.min(0.09, this.motion.ax * -0.01));
    for (const s of [this.knob, this.rock, this.drawer, this.hop, this.lean, this.squat, this.sway]) s.step(dt);
    this.apply(dt);
  }

  /** what happens once, when its moment has come */
  private happen(a: number, b: number) {
    const now = (t: number) => a < t && b >= t;
    if (now(PRINT.one[0]) || now(PRINT.two[0])) this.hop.kick(0.35);
    if (now(DREAD[0])) this.squat.target = -0.5;
    if (now(PRINT.flood[0])) {
      // it can't hold it any longer
      this.squat.target = 0.35;
      this.squat.kick(5);
      this.hop.kick(1.5);
      this.drawer.target = 1;
      this.drawer.kick(9);
      this.lean.kick(-1.4);
    }
    if (now(PRINT.flood[1])) {
      this.squat.target = -0.45;
      this.lean.kick(1.1);
      this.hop.kick(-0.6);
    }
    if (now(HITS[TICKETS - 1] - 0.3)) this.drawer.target = 0;
    if (now(HITS[TICKETS - 1])) this.squat.target = 0;
    if (now(END - 0.34)) this.chime(0.3);
  }

  // -------------------------------------------------------------------------
  // everything where it is now
  // -------------------------------------------------------------------------

  private apply(dt: number) {
    const { kit, s } = this;
    const out = printed(s);
    const over = taken(s);
    const slack = Math.max(0, out - over);
    this.count.value = this.before + hits(s);

    // the stamp
    const c = crank(s);
    const { pin, end, arm } = linkage(c);
    kit.get('wheel').rotation.z = Math.atan2(pin.y - LINK.wheel.y, pin.x - LINK.wheel.x);
    kit.get('arm').rotation.z = -Math.max(0, arm);
    const rod = kit.get('rod');
    rod.position.x = pin.x;
    rod.position.y = pin.y;
    rod.rotation.z = Math.atan2(end.y - pin.y, end.x - pin.x);
    this.head.value = clamp01(arm / LINK.open);

    // the printer: it hums, shivers when it feels it coming, and shakes while it can't stop
    const [f0, f1] = PRINT.flood;
    const flood = this.runs ? win(s, f0, f0 + 0.08) * (1 - win(s, f1 - 0.05, f1 + 0.25)) : 0;
    const dread = this.runs ? win(s, ...DREAD) * (1 - win(s, f0, f0 + 0.1)) : 0;
    const prints = this.runs && (win(s, ...PRINT.one) % 1 > 0 || win(s, ...PRINT.two) % 1 > 0) ? 1 : 0;
    const shake = (f: number, p: number) => Math.sin(s * f + p) * (0.0016 * prints + 0.0032 * dread + 0.006 * flood);
    const body = kit.get('printer');
    body.position.set(PRINTER.x + shake(83, 0), PRINTER.y + Math.max(0, this.hop.value * 0.05) + Math.abs(shake(61, 1)) * 0.8, shake(71, 2));
    body.rotation.set(shake(47, 3) * 5 * (0.3 + flood), 0, this.lean.value * 0.09 + shake(53, 1) * 3 * (0.3 + flood));
    const tall = 1 + this.squat.value * 0.07;
    body.scale.set(1 / Math.sqrt(tall), tall, 1 / Math.sqrt(tall));
    kit.get('drawer').position.x = 0.237 + Math.max(0, this.drawer.value) * 0.062 + Math.abs(shake(90, 0)) * this.drawer.value;
    const fed = (this.before + out) * TICKET.l;
    kit.get('roll').rotation.z = fed / 0.106;
    kit.get('knob').rotation.z = -fed / 0.05;
    const drawn = ((this.before + over) * TICKET.l) / 0.019;
    kit.get('roller_0').rotation.z = -drawn;
    kit.get('roller_1').rotation.z = -drawn * 1.36;

    // its eyes
    if (dt) {
      const p = this.ctx.pointer();
      // at the bell, at a visitor's hand, or at what it has done
      const to = this.runs ? (s > f1 ? { x: -0.75, y: -0.35 } : { x: 0.1, y: 0.85 }) : p ? { x: clamp(-0.55 - p.x * 1.5), y: clamp(p.y * 1.4 + 0.1) } : { x: 0.7, y: -0.45 };
      const l = Math.max(1, Math.hypot(to.x, to.y) / 0.86);
      this.look.x = to.x / l;
      this.look.y = to.y / l;
      const wild = Math.max(flood, this.runs ? 1 - win(s, f1, f1 + 0.9) : 0) * (s > f0 ? 1 : 0);
      const calm = Math.max(0, 1 - wild) * (1 - 0.7 * dread) * (1 - clamp01(Math.abs(this.lean.velocity) * 0.5));
      this.eyes.forEach((e, i) => e.step(dt, this.look, calm, Math.sin(s * (57 + i * 9) + i * 2) * (170 * flood + 46 * dread) - this.lean.velocity * 22, Math.cos(s * (63 - i * 7) + i) * (210 * flood + 40 * dread) + this.hop.velocity * 16));
    }
    this.eyes.forEach((e, i) => {
      const o = kit.get(`pupil_${i}`);
      o.position.z = e.x * 0.0255;
      o.position.y = e.y * 0.0255;
    });

    // the bell
    kit.get('button').position.y = BELL.y + 0.166 + Math.max(-0.024, Math.min(0, this.knob.value * 0.024));
    const dome = kit.get('dome');
    dome.rotation.z = this.rock.value * 0.05;
    dome.rotation.x = this.rock.value * 0.03;
    const u = easeOut(1 - this.stroke);
    this.strokes.forEach((m, i) => {
      m.visible = this.stroke > 0.12;
      if (!m.visible) return;
      const a = ((i - 2) * 34 * Math.PI) / 180;
      const r = 0.2 + 0.06 * u;
      // (in the plane that looks at the viewer)
      V.set(Math.sin(a) * r, 0.1 + Math.cos(a) * r, 0).applyAxisAngle(UP, -TURN);
      m.position.set(BELL.x + V.x, BELL.y + V.y, BELL.z + V.z);
      m.quaternion.setFromAxisAngle(UP, -TURN).multiply(Q.setFromAxisAngle(V.set(0, 0, 1), -a));
      m.scale.set(1, Math.max(0.05, Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.75))), 1);
    });

    // the paper
    const speed = flood + (this.runs ? win(s, f1, f1 + 0.2) * (1 - win(s, HITS[8], HITS[9])) * 0.6 : 0);
    this.wave = toward(this.wave, 0.026 * speed + 0.006 * prints, 7, dt);
    this.phase += dt * (1.4 + 2.2 * speed);
    this.fold(over, slack);
  }

  /** the strip and the pile */
  private fold(over: number, slack: number) {
    const top = Math.floor(over - 1 + 1e-6) - 1 + this.before;
    const tidy = this.runs ? smooth(win(this.s, END - 0.5, END - 0.2)) : 1;
    const y = (n: number) => FLOOR + (n - this.lowest) * PILE.thick;
    const air = lay({ hangs: HANGS + slack * TICKET.l, taken: over, pile: y(top), wave: this.wave, phase: this.phase }, this.rows);
    const g = this.strip.geometry;
    const [at, nrm, uv] = [g.attributes.position.array as Float32Array, g.attributes.normal.array as Float32Array, g.attributes.uv.array as Float32Array];
    const { rows } = this;
    const lean = this.sway.value * (0.5 + Math.min(1.2, slack * 0.5));
    for (let i = 0; i < COUNT; i++) {
      const [x, h, m] = [rows[i * 3], rows[i * 3 + 1], rows[i * 3 + 2]];
      const [a, b] = [Math.max(0, i - 1) * 3, Math.min(COUNT - 1, i + 1) * 3];
      let [tx, ty] = [rows[b] - rows[a], rows[b + 1] - rows[a + 1]];
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      // in the air it sways and turns a little
      const s = i < air ? Math.sin((Math.PI * i) / (air - 1)) : 0;
      const dz = lean * s * s;
      const w = TICKET.w / 2;
      const roll = s * (lean * 0.8 + this.wave * 2.2 * Math.sin(this.phase * 5));
      const [c, d] = [Math.cos(roll) * w, Math.sin(roll) * w];
      for (const k of [0, 1]) {
        const side = k ? -1 : 1;
        const o = (i * 2 + k) * 3;
        at[o] = x - ty * d * side;
        at[o + 1] = h + tx * d * side;
        at[o + 2] = dz + c * side;
        nrm[o] = -ty;
        nrm[o + 1] = tx;
        nrm[o + 2] = -Math.sin(roll);
        uv[(i * 2 + k) * 2 + 1] = m + this.before;
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.uv.needsUpdate = true;

    const no = this.pile.geometry.getAttribute('aNo') as THREE.InstancedBufferAttribute;
    const n = this.pile.count;
    for (let i = 0; i < n; i++) {
      const id = top - i;
      const fresh = this.runs && id >= this.before - 1;
      const k = fresh ? lerp(1, 0.22, tidy) : 0.22;
      Q.setFromAxisAngle(UP, crooked(id, 1) * 0.035 * k);
      M.compose(V.set((PILE.a + PILE.b) / 2 + crooked(id, 2) * 0.008 * k, y(id) - PILE.thick / 2, crooked(id, 3) * 0.01 * k), Q, ONE);
      this.pile.setMatrixAt(i, M);
      no.setX(i, id);
    }
    this.pile.instanceMatrix.needsUpdate = no.needsUpdate = true;
  }

  shadows(pen: ShadowPen) {
    pen(0, 0, 0.9, 0.9, 0, 0.95);
  }
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
