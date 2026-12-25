import * as THREE from 'three';
import { Kit, Sculpture, Train, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Sheet } from '../stipple/sheet';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth } from './motion';
import { SCREEN, TAG, drawBelt, drawBoard, drawLens, drawPlate, drawTag, drawTape } from './kal.screens';
import type { View } from '../camera';
import type { Carry, EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Kal-Polymers: a small recycling line that keeps its own score.
 *
 * Plastic drops out of the hopper, rides past the camera and falls into the
 * crate; what isn't plastic gets a green frame thrown round it, and the arm
 * lifts it out. Each piece that lands knocks the crate down on its springs,
 * the rack turns the cogs, and the bars of the dashboard go up.
 *
 * Every piece is a thing of its own: it can be picked up, thrown, dropped in
 * the wrong bin, or looked at. (The camera wears a strip of tape that says
 * prototype, because that is what the sorting was.)
 *
 * Numbers are in the line's own frame, which stands a little askew on the
 * turntable; `into` and `out` go between the two.
 */

const TILT = -0.2;
const TOP = 0.42;
const R = 0.052;
const ZB = 0.16;
const W = 0.32;
const XA = -0.98;
const XB = 0.27;
/** where the rollers end */
const END = 0.665;
const HX = -0.8;
const CAM = -0.5;
const HEAD = new THREE.Vector3(CAM, 0.86, -0.185);
/** the arm: where it stands, its shoulder, its links, and from the wrist to between its fingers */
const AX = 0.34;
const AZ = -0.14;
const SHOULDER = 0.5;
const L1 = 0.44;
const L2 = 0.42;
const HANG = 0.158;
const HOME = new THREE.Vector3(-0.12, 0.76, 0.1);
/** the reject bin and the crate: middle, half sizes, rim */
const BIN = { x: -0.1, z: 0.4515, hx: 0.132, hz: 0.075, top: 0.335, y: 0.19 };
const CRATE = { x: 0.88, y: 0.075, z: 0.16, hx: 0.19, hz: 0.165, top: 0.3, floor: 0.175 };
const RACK = 0.052;
const G = 7.4;
const SPACE = 0.23;
/** belt speed with the lever all the way over (m/s), and where the lever stands at first */
const FAST = 0.52;
const USUAL = 0.4;
const LEVER = { x: -0.76, half: 0.112 };

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const Q = new THREE.Quaternion();
const BOARD: Carry = { at: new THREE.Vector3(0.81, 1.01, 0.075), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.26), w: 0.745, h: 0.58, edge: 'steel' };
const Y = new THREE.Vector3(0, 1, 0);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

interface Kind {
  part: string;
  name: string;
  plastic: boolean;
  verdict: string;
  /** height, half its length and half its depth, lying down */
  h: number;
  l: number;
  d: number;
  /** how many of them there are */
  n: number;
}

const KINDS: Record<string, Kind> = {
  bottle: { part: 'item_bottle', name: 'Water bottle', plastic: true, verdict: 'Plastic', h: 0.062, l: 0.085, d: 0.036, n: 5 },
  cap: { part: 'item_cap', name: 'Bottle cap', plastic: true, verdict: 'Plastic', h: 0.026, l: 0.038, d: 0.038, n: 5 },
  jug: { part: 'item_jug', name: 'Detergent jug', plastic: true, verdict: 'Plastic', h: 0.05, l: 0.066, d: 0.09, n: 4 },
  tub: { part: 'item_tub', name: 'Yogurt tub', plastic: true, verdict: 'Plastic', h: 0.092, l: 0.044, d: 0.046, n: 4 },
  brick: { part: 'item_brick', name: 'Toy brick', plastic: true, verdict: 'Plastic', h: 0.054, l: 0.047, d: 0.032, n: 4 },
  duck: { part: 'item_duck', name: 'Rubber duck', plastic: true, verdict: 'Plastic, technically', h: 0.113, l: 0.06, d: 0.043, n: 2 },
  can: { part: 'item_can', name: 'Drink can', plastic: false, verdict: 'Not plastic', h: 0.072, l: 0.06, d: 0.038, n: 3 },
  nut: { part: 'item_nut', name: 'Steel nut', plastic: false, verdict: 'Not plastic', h: 0.036, l: 0.052, d: 0.045, n: 3 },
  battery: { part: 'item_battery', name: 'Battery', plastic: false, verdict: 'Not plastic', h: 0.047, l: 0.06, d: 0.0235, n: 3 },
};
/** what comes down the line, over and over */
const DECK = ['bottle', 'cap', 'jug', 'can', 'tub', 'brick', 'bottle', 'cap', 'nut', 'jug', 'tub', 'duck', 'brick', 'bottle', 'battery', 'cap', 'tub', 'jug', 'can', 'brick', 'bottle'];

type Mode = 'off' | 'air' | 'belt' | 'arm' | 'hand' | 'show' | 'crate' | 'bin' | 'floor';

interface Thing {
  kind: Kind;
  node: THREE.Object3D;
  mode: Mode;
  /** its middle, how it moves and turns */
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  yaw: number;
  /** seconds in this mode */
  t: number;
  size: number;
  /** the camera has had a look */
  seen: boolean;
  claimed: boolean;
}

interface Step {
  dur: number;
  to?: (out: THREE.Vector3) => void;
  /** which way the fingers close (line frame), and how far (0 open, 1 shut) */
  spin?: () => number;
  grip?: number;
  /** go there over a hump this high */
  arc?: number;
  done?: () => void;
}

export async function createKal(ctx: SceneContext): Promise<StageScene> {
  const s = new Kal(ctx, 220);
  await s.build();
  return s;
}

class Kal extends Sculpture {
  private fonts!: Fonts;
  private readonly things: Thing[] = [];
  private readonly pile: { node: THREE.Object3D; at: THREE.Vector3; k: number }[] = [];
  private readonly heap = new Spring(0, { frequency: 5, damping: 0.2 });

  // the belt
  private level = USUAL;
  private speed = USUAL * FAST;
  private fed = 0.1;
  private deck = 0;
  private belt!: THREE.ShaderMaterial;
  private loop = 1;
  private gate = 0;

  // the camera
  private readonly halo = new Spring(0, { frequency: 4, damping: 1 });
  private look = new THREE.Vector3(CAM, TOP, ZB);
  private scan = 0;
  private cone!: THREE.Mesh;
  private frame!: THREE.Mesh;
  private flagged: Thing | null = null;
  private frameK = 0;

  // the arm
  private readonly tip = HOME.clone();
  private spin = 0;
  private grip = 0;
  private steps: Step[] = [];
  private st = 0;
  private readonly from = new THREE.Vector3();
  private spinFrom = 0;
  private gripFrom = 0;
  private held: Thing | null = null;
  private rest = 4;

  // the score
  private readonly crate = new Spring(0, { frequency: 5.2, damping: 0.24 });
  private readonly cogs = new Spring(0, { frequency: 3.2, damping: 0.5 });
  private readonly train = new Train();
  private pin = new THREE.Vector3();
  private readonly bars = Array.from({ length: 9 }, () => ({ h: new Spring(0, { frequency: 3.4, damping: 0.42 }), wait: Math.random() * 2, tint: 0 }));
  private readonly counts = [612, 588, 431, 417, 540, 366, 498, 575, 402];
  private line = 3;
  private trend: number[] = [];
  private screen!: Print;
  private note: { title: string; text: string } | null = null;
  private dirty = true;
  private drawn = 0;

  // what is being looked at
  private shown: Thing | null = null;
  private tag!: Print;
  private tagMesh!: THREE.Mesh;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.14, el: 14 } : { top: 1.36, el: 12.5 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'kal', {
        hopper: { order: 9, body: 0.035 },
        pi_board: { tone: ['#1B7A4F', '#176B45'] },
        reject: { albedo: 0.42 },
        item_bottle: { body: 0.06 },
        halo: { depth: 0.12, hull: 0 },
        item_can: { tone: ['#8B928E', '#9AA09C'], spec: 0.75, hull: 0 },
        ...Object.fromEntries(['item_cap', 'item_tub', 'item_brick', 'item_duck', 'item_duck_a', 'item_bottle_a', 'item_jug_a', 'item_battery_a'].map((n) => [n, { hull: 0 }])),
        ...Object.fromEntries([...Array(8).keys()].map((i) => [`idler_${i}`, { hull: 0 }])),
        ...Object.fromEntries([...Array(9).keys()].map((i) => [`bar_${i}`, { hull: 0, depth: 0.16 }])),
      }),
      printFonts(),
    ]);
    this.use(kit);
    this.fonts = fonts;
    kit.root.rotation.y = TILT;
    // sparks and dust fly in the line's frame
    kit.root.add(this.fx.points);

    // the belt: one long sheet laid round its two pulleys
    const run = XB - XA;
    const L = run * 2 + Math.PI * R * 2;
    this.loop = L;
    const rubber = createPrint(256, 328, 1);
    rubber.draw((g, w, h) => drawBelt(g, w, h));
    rubber.texture.wrapS = THREE.RepeatWrapping;
    this.belt = kit.own(createPicture(rubber.texture, { lit: 0.8, twoSided: true })) as THREE.ShaderMaterial;
    (this.belt.uniforms.uCrop.value as THREE.Vector4).z = L / 0.24;
    const sheet = new Sheet(L, W - 0.014, this.belt, 96);
    sheet.bend((x, y, out) => {
      let s = x + L / 2;
      const z = ZB - y;
      const c = TOP - R;
      if (s < run) return out.set(XA + s, TOP, z);
      s -= run;
      if (s < Math.PI * R) return out.set(XB + Math.sin(s / R) * R, c + Math.cos(s / R) * R, z);
      s -= Math.PI * R;
      if (s < run) return out.set(XB - s, TOP - 2 * R, z);
      s -= run;
      return out.set(XA - Math.sin(s / R) * R, c - Math.cos(s / R) * R, z);
    });
    sheet.mesh.name = 'belt';
    kit.root.add(sheet.mesh);

    for (let i = 0; i < 9; i++) (kit.uniforms(`bar_${i}`).uTintColor.value as THREE.Color).set('#26D980');
    (kit.uniforms('halo').uTintColor.value as THREE.Color).set('#6BEFAE');

    this.furnish();
    this.lights();
    this.stock();
    this.train.add(kit.get('cog_a')).add(kit.get('cog_b'), kit.get('cog_a'));
    this.handles();
    this.fill();
    this.tick(0, this.motion);
  }

  /** screens, stickers and the lens */
  private furnish() {
    const { kit, fonts } = this;
    this.screen = createPrint(SCREEN.w, SCREEN.h, 1.35);
    kit.get('screen').material = kit.own(createPicture(this.screen.texture, { gloss: 0.25 }));
    const lens = createPrint(256, 256, 1);
    lens.draw((g, w, h) => drawLens(g, w, h));
    kit.get('eye').material = kit.own(createPicture(lens.texture, { gloss: 1 }));
    const tape = createPrint(400, 112, 1);
    tape.draw((g, w, h) => drawTape(g, w, h, fonts));
    kit.get('tape').material = kit.own(createPicture(tape.texture, { lit: 0.6 }));
    const plate = createPrint(420, 104, 1);
    plate.draw((g, w, h) => drawPlate(g, w, h, fonts));
    kit.get('pi_plate').material = kit.own(createPicture(plate.texture, { lit: 0.5 }));
    this.tag = createPrint(TAG.w, TAG.h, 1.5);
    this.tagMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.16), kit.own(createPicture(this.tag.texture, { transparent: true, back: '#EDEBE3' })));
    this.tagMesh.visible = false;
    this.tagMesh.renderOrder = 12;
    kit.root.add(this.tagMesh);
  }

  /** the light the camera throws on the belt, and the frame it draws round what it has found */
  private lights() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1]), 1));
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 3, 2, 1, 4, 3]);
    const cone = new THREE.ShaderMaterial({
      name: 'stage:cone',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 } },
      vertexShader: 'attribute float aK; varying float vK; void main() { vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying float vK; uniform float uK; uniform float uAppear;
        void main() {
          gl_FragColor = vec4(mix(vec3(0.75, 1.0, 0.86), vec3(0.02, 0.69, 0.27), smoothstep(0.0, 0.3, vK)), mix(0.5, 0.13, sqrt(vK)) * uK * uAppear);
          #include <colorspace_fragment>
        }`,
    });
    this.kit.own(cone);
    this.cone = new THREE.Mesh(g, cone);
    this.cone.frustumCulled = false;
    this.cone.renderOrder = 7;
    const mark = new THREE.ShaderMaterial({
      name: 'stage:mark',
      transparent: true,
      depthWrite: false,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform float uK; uniform float uAppear;
        void main() {
          // four corners that close in, and a faint light between them
          vec2 p = abs(vUv - 0.5) * 2.0;
          float r = mix(1.0, 0.82, smoothstep(0.0, 1.0, uK));
          float edge = max(p.x, p.y);
          float line = smoothstep(r - 0.13, r - 0.11, edge) * (1.0 - smoothstep(r - 0.02, r, edge));
          float corner = step(r * 0.42, min(p.x, p.y));
          float a = max(line * corner, (1.0 - step(r - 0.1, edge)) * 0.16) * uK * uAppear;
          gl_FragColor = vec4(vec3(0.02, 0.69, 0.27), a);
          #include <colorspace_fragment>
        }`,
    });
    this.kit.own(mark);
    this.frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mark);
    this.frame.rotation.order = 'YXZ';
    this.frame.renderOrder = 4;
    this.frame.visible = false;
    this.kit.root.add(this.cone, this.frame);
  }

  /** everything that will ever ride on the belt */
  private stock() {
    const ball = new THREE.SphereGeometry(1, 8, 6);
    for (const kind of Object.values(KINDS)) {
      const mould = this.kit.get(kind.part);
      mould.visible = false;
      for (let i = 0; i < kind.n; i++) {
        const node = mould.clone(true);
        node.visible = false;
        node.name = `${kind.part}:${i}`;
        const hit = new THREE.Mesh(ball, UNSEEN);
        hit.scale.setScalar(Math.max(0.055, kind.l * 0.95));
        hit.position.y = kind.h / 2;
        node.add(hit);
        this.kit.root.add(node);
        const a: Thing = {
          kind,
          node,
          mode: 'off',
          p: new THREE.Vector3(),
          v: new THREE.Vector3(),
          q: new THREE.Quaternion(),
          w: new THREE.Vector3(),
          yaw: 0,
          t: 0,
          size: 1,
          seen: false,
          claimed: false,
        };
        this.things.push(a);
        this.parts.push({
          meshes: [hit],
          hint: () => (this.shown === a ? 'Put back' : a.kind.plastic ? 'Pick up' : 'Inspect'),
          cursor: 'grab',
          liftable: true,
          click: () => (this.shown === a ? this.unshow() : this.show(a)),
          grab: (hand) => this.lift(a, hand),
        });
      }
    }
    // the ones that wait in the hopper
    const waiting: [string, number, number, number, number][] = [
      ['jug', -0.02, 0.74, 0.01, 0.4],
      ['bottle', 0.03, 0.8, 0.02, 2.1],
      ['tub', -0.06, 0.835, -0.03, 0.9],
      ['brick', 0.07, 0.87, -0.05, 2.6],
      ['bottle', -0.02, 0.9, 0.05, 0.2],
      ['cap', 0.09, 0.925, 0.05, 0],
      ['duck', -0.05, 0.945, 0.03, 2.4],
    ];
    waiting.forEach(([id, x, y, z, yaw], i) => {
      const node = this.kit.get(KINDS[id].part).clone(true);
      node.visible = true;
      node.name = `waiting:${i}`;
      node.rotation.set(Math.sin(i * 2.4) * 0.5, yaw, Math.cos(i * 1.7) * 0.45);
      this.kit.root.add(node);
      this.pile.push({ node, at: new THREE.Vector3(HX + x, y, ZB + z), k: 0.4 + i * 0.12 });
    });
  }

  private handles() {
    this.part('hit_cam', { hint: 'Scan', click: () => this.look4() });
    this.part(['hit_upper', 'hit_fore', 'hit_wrist'], { hint: 'Pick', tint: ['fore'], click: () => this.trigger() });
    this.part('hit_hopper', { hint: 'More', tint: ['gate'], click: () => this.handful() });
    this.part('hit_board', { hint: 'Next line', click: () => this.nextLine() });
    this.part('hit_pi', { hint: 'Raspberry Pi', click: () => this.nextLine() });
    this.part('hit_lever', {
      hint: () => (this.level < 0.04 ? 'Start' : 'Speed'),
      cursor: 'ew-resize',
      tint: [],
      click: (at) => this.setLevel(0.5 + (this.into(V.copy(at)).x - LEVER.x) / (2 * LEVER.half)),
      grab: (hand) => {
        const x0 = this.into(V.copy(hand.at)).x;
        const from = this.level;
        return {
          move: (h) => this.setLevel(from + (this.into(V.copy(h.at)).x - x0) / (2 * LEVER.half)),
          release: () => this.sayLevel(),
        };
      },
    });
    this.actions.push(
      { id: 'scan', label: 'Scan the belt', run: () => this.look4() },
      { id: 'pick', label: 'Let the arm pick something out', run: () => this.trigger() },
      {
        id: 'speed',
        label: 'Change the belt’s speed',
        run: () => {
          this.setLevel(this.level < 0.04 ? USUAL : this.level < 0.7 ? 1 : 0);
          this.sayLevel();
        },
      },
      { id: 'line', label: 'Show the next production line', run: () => this.nextLine() },
    );
  }

  /** from the turntable's frame to the line's, and back */
  private into(v: THREE.Vector3) {
    return v.applyAxisAngle(Y, -TILT);
  }
  private out(v: THREE.Vector3) {
    return v.applyAxisAngle(Y, TILT);
  }

  // -------------------------------------------------------------------------
  // what it can do
  // -------------------------------------------------------------------------

  private setLevel(k: number) {
    this.level = clamp01(k);
    if (this.level < 0.05) this.level = 0;
    this.dirty = true;
  }

  private sayLevel() {
    this.ctx.say(this.level === 0 ? 'The belt has stopped.' : `The belt runs at ${Math.round((this.level / USUAL) * 100)} percent of its usual speed.`);
  }

  /** a green sweep across the belt; whatever isn't plastic is marked */
  private look4() {
    this.scan = 1.2;
    this.halo.kick(16);
    this.ctx.poke(this.out(V.copy(HEAD)), 0.5);
    const near = this.things.filter((a) => a.mode === 'belt' && Math.abs(a.p.x - CAM) < 0.2);
    for (const a of near) this.inspect(a, true);
    if (near.length) this.ctx.say(near.map((a) => `${a.kind.name}: ${a.kind.verdict.toLowerCase()}.`).join(' '));
  }

  /** the camera makes up its mind about a piece */
  private inspect(a: Thing, asked = false) {
    a.seen = true;
    this.halo.kick(9);
    if (a.kind.plastic && a.kind !== KINDS.duck) {
      if (asked) this.tell(a.kind.name, a.kind.verdict);
      return;
    }
    this.flagged = a;
    this.tell(a.kind.name, a.kind.verdict);
  }

  private tell(title: string, text: string, sec = 2) {
    this.note = { title, text };
    this.dirty = true;
    this.tasks.after('note', sec, () => {
      this.note = null;
      this.dirty = true;
    });
  }

  /** the arm takes what is nearest, whatever it is */
  private trigger() {
    this.rest = 5;
    if (this.steps.length) return;
    const near = this.things
      .filter((a) => a.mode === 'belt' && !a.claimed && a.p.x > -0.42 && a.p.x < 0.12)
      .sort((a, b) => Number(a.kind.plastic) - Number(b.kind.plastic) || Math.abs(a.p.x + 0.12) - Math.abs(b.p.x + 0.12))[0];
    if (!near) {
      // nothing there: it snaps at the air
      this.program([
        { dur: 0.3, to: (o) => o.set(-0.16, 0.9, 0.18), grip: 0 },
        { dur: 0.12, grip: 1 },
        { dur: 0.12, grip: 0 },
        { dur: 0.12, grip: 1 },
        { dur: 0.4, to: (o) => o.copy(HOME), grip: 0 },
      ]);
      return;
    }
    if (near.kind.plastic) this.consider(near);
    else this.remove(near);
    this.ctx.say(near.kind.plastic ? `The arm picks up a ${near.kind.name.toLowerCase()}, and puts it back.` : `The arm takes the ${near.kind.name.toLowerCase()} off the belt.`);
  }

  /** a few more pieces at once */
  private handful() {
    for (let i = 0; i < 4; i++) this.tasks.after(`more${i}`, i * 0.13, () => this.feed((i - 1.5) * 0.045));
    this.ctx.say('More plastic falls onto the belt.');
  }

  private nextLine() {
    this.line = (this.line + 1) % 9;
    this.trend = this.trend.map((_, i) => 0.3 + 0.5 * this.bars[this.line].h.target * (i / Math.max(1, this.trend.length - 1)) + Math.random() * 0.12);
    this.note = null;
    this.dirty = true;
    this.ctx.say(`Line ${this.line + 1}: ${this.counts[this.line]} pieces.`);
  }

  // -------------------------------------------------------------------------
  // looking at one piece, and carrying it about
  // -------------------------------------------------------------------------

  private show(a: Thing) {
    if (this.shown) this.unshow();
    if (this.held === a) return;
    this.shown = a;
    a.claimed = true;
    a.mode = 'show';
    a.t = 0;
    a.seen = true;
    if (this.flagged === a) this.flagged = null;
    this.tag.draw((g, w, h) => drawTag(g, w, h, a.kind.name, a.kind.verdict, a.kind.plastic, this.fonts));
    this.ctx.say(`${a.kind.name}. ${a.kind.verdict}.`);
    this.tasks.after('unshow', 5, () => this.unshow());
  }

  /** what is plastic goes back on the belt, what isn't goes in the bin beside it */
  private unshow() {
    const a = this.shown;
    if (!a) return;
    this.shown = null;
    this.tasks.stop('unshow');
    if (a.mode !== 'show') return;
    this.toss(a, a.kind.plastic ? V.set(-0.02, TOP + 0.03, ZB) : V.set(BIN.x, BIN.y, BIN.z), a.kind.plastic ? 0.5 : 0.62);
    a.claimed = false;
    if (a.kind.plastic) a.seen = true;
  }

  /** throw something so that it comes down there, `sec` from now */
  private toss(a: Thing, to: THREE.Vector3, sec: number) {
    a.mode = 'air';
    a.t = 0;
    a.v.set((to.x - a.p.x) / sec, (to.y - a.p.y) / sec + (G * sec) / 2, (to.z - a.p.z) / sec);
    a.w.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9);
  }

  private lift(a: Thing, hand: Hand) {
    if (this.held === a) return null;
    if (this.shown === a) {
      this.shown = null;
      this.tasks.stop('unshow');
    } else if (this.shown) this.unshow();
    if (this.flagged === a) this.flagged = null;
    a.mode = 'hand';
    a.claimed = true;
    a.t = 0;
    const off = a.p.clone().sub(this.into(V.copy(hand.at)));
    const move = (h: Hand) => {
      const to = this.into(V.copy(h.at)).add(off);
      off.multiplyScalar(0.9);
      to.y = Math.max(a.kind.h / 2, to.y);
      a.v.copy(to).sub(a.p).multiplyScalar(18);
    };
    move(hand);
    return {
      move,
      release: (h: Hand) => {
        a.mode = 'air';
        a.t = 0;
        a.claimed = false;
        a.seen = false;
        this.into(a.v.copy(h.v)).multiplyScalar(0.8).clampLength(0, 4.5);
        a.w.set(a.v.z * 3 + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4, -a.v.x * 3 + (Math.random() - 0.5) * 3);
      },
    };
  }

  // -------------------------------------------------------------------------
  // pieces
  // -------------------------------------------------------------------------

  private take(id: string) {
    const free = (k: Kind) => this.things.find((a) => a.kind === k && a.mode === 'off');
    return free(KINDS[id]) ?? free(KINDS.cap) ?? free(KINDS.brick) ?? free(KINDS.tub) ?? this.things.find((a) => a.mode === 'off' && a.kind.plastic);
  }

  private put(a: Thing, mode: Mode, x: number, y: number, z: number, yaw = Math.random() * Math.PI) {
    a.mode = mode;
    a.t = 0;
    a.p.set(x, y, z);
    a.v.set(0, 0, 0);
    a.w.set(0, 0, 0);
    a.yaw = yaw;
    a.q.setFromAxisAngle(Y, yaw);
    a.size = 1;
    a.seen = false;
    a.claimed = false;
    a.node.visible = true;
    return a;
  }

  /** the next one out of the hopper */
  private feed(z = (Math.random() - 0.5) * 0.09) {
    const a = this.take(DECK[this.deck++ % DECK.length]);
    if (!a) return;
    // nothing lies straight across: long things ride along the belt
    this.put(a, 'air', HX + (Math.random() - 0.5) * 0.03, 0.6, ZB + z, (Math.random() - 0.5) * 1.1 + (Math.random() < 0.5 ? Math.PI : 0));
    a.v.y = -0.9;
    a.w.set((Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 7);
    this.gate = 1;
    this.heap.kick(7);
  }

  private gone(a: Thing) {
    a.mode = 'off';
    a.node.visible = false;
    a.claimed = false;
    if (this.flagged === a) this.flagged = null;
  }

  /** how high something lies where it is, or -1 where there is nothing under it */
  private carried(a: Thing) {
    return a.p.x > XA - 0.03 && a.p.x < END + 0.01 && Math.abs(a.p.z - ZB) < W / 2 + 0.012 ? TOP + a.kind.h / 2 : -1;
  }

  private moveThing(a: Thing, dt: number) {
    a.t += dt;
    const half = a.kind.h / 2;
    if (a.mode === 'belt') {
      a.p.x += this.speed * dt;
      a.p.z += (THREE.MathUtils.clamp(a.p.z, ZB - W / 2 + a.kind.d * 0.8, ZB + W / 2 - a.kind.d * 0.8) - a.p.z) * Math.min(1, dt * 8);
      const bump = a.p.x > XB + 0.06 ? 0.0022 * Math.abs(Math.sin((a.p.x * Math.PI) / 0.07)) : 0;
      a.p.y = TOP + half + bump;
      Q.setFromAxisAngle(Y, a.yaw);
      a.q.slerp(Q, Math.min(1, dt * 14));
      if (a.p.x > END) {
        a.mode = 'air';
        a.t = 0;
        a.v.set(this.speed * (1.35 + Math.random() * 0.7) + 0.16, 0.1, (Math.random() - 0.5) * 0.2);
        // too fast, and some of it shoots past the crate
        if (this.level > 0.8 && Math.random() < 0.4) a.v.add(U.set(1 + Math.random() * 0.8, 0.9 + Math.random() * 0.5, Math.random() * 0.8));
        a.w.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, -3 - this.speed * 8);
      }
    } else if (a.mode === 'air') {
      const was = a.p.y;
      a.v.y -= G * dt;
      a.p.addScaledVector(a.v, dt);
      this.tumble(a, dt);
      const lie = this.carried(a);
      if (a.v.y < 0 && lie > 0 && was >= lie - 0.03 && a.p.y < lie) {
        a.p.y = lie;
        if (a.v.y < -0.75) {
          a.v.y *= -0.24;
          a.v.x = lerp(a.v.x, this.speed, 0.6);
          a.v.z *= 0.3;
          a.w.multiplyScalar(0.4);
        } else {
          a.mode = 'belt';
          a.t = 0;
          U.set(1, 0, 0).applyQuaternion(a.q);
          a.yaw = Math.atan2(-U.z, U.x);
        }
      }
      const over = (b: { x: number; z: number; hx: number; hz: number; top: number }) => Math.abs(a.p.x - b.x) < b.hx && Math.abs(a.p.z - b.z) < b.hz && a.p.y < b.top + half;
      if (over(CRATE)) this.within(a, CRATE, CRATE.floor, 'crate');
      else if (over(BIN)) this.within(a, BIN, BIN.y, 'bin');
      else if (a.p.y < half && Math.hypot(a.p.x, a.p.z) < 1.84) {
        a.p.y = half;
        const hard = Math.abs(a.v.y);
        a.v.y = hard > 0.5 ? hard * 0.36 : 0;
        a.v.x *= 0.7;
        a.v.z *= 0.7;
        a.w.multiplyScalar(0.55);
        if (hard < 0.5 && a.v.lengthSq() < 0.02) {
          a.mode = 'floor';
          a.t = 0;
          U.set(1, 0, 0).applyQuaternion(a.q);
          a.yaw = Math.atan2(-U.z, U.x);
        }
      } else if (a.p.y < -1.2) this.gone(a);
    } else if (a.mode === 'crate' || a.mode === 'bin') {
      if (a.mode === 'crate') a.node.position.y += 0;
      if (a.size < 1) {
        a.size -= dt * 4;
        if (a.size <= 0.02) this.gone(a);
      }
    } else if (a.mode === 'floor') {
      Q.setFromAxisAngle(Y, a.yaw);
      a.q.slerp(Q, Math.min(1, dt * 14));
      if (a.t > 7) a.size = 1 - easeOut(clamp01((a.t - 7) / 0.3));
      if (a.size <= 0.02) this.gone(a);
    } else if (a.mode === 'hand') {
      a.p.addScaledVector(a.v, dt);
      a.v.multiplyScalar(Math.exp(-dt * 6));
      Q.setFromAxisAngle(Y, a.yaw + a.t * 0.6);
      a.q.slerp(Q, Math.min(1, dt * 5));
    }
  }

  /** something has fallen into a box */
  private within(a: Thing, b: { x: number; z: number; hx: number; hz: number }, floor: number, mode: 'crate' | 'bin') {
    for (const [k, mid, r] of [
      ['x', b.x, b.hx - a.kind.l * 0.6],
      ['z', b.z, b.hz - a.kind.d * 0.6],
    ] as const) {
      const lim = Math.max(0.01, r);
      if (Math.abs(a.p[k] - mid) > lim) {
        a.p[k] = mid + Math.sign(a.p[k] - mid) * lim;
        a.v[k] *= -0.35;
      }
    }
    if (a.p.y > floor + a.kind.h / 2) return;
    a.p.y = floor + a.kind.h / 2;
    if (a.v.y < -0.7) {
      a.v.multiplyScalar(0.35);
      a.v.y *= -0.8;
      a.w.multiplyScalar(0.5);
      if (mode === 'crate') this.score(a);
      return;
    }
    if (a.t > 0 && a.v.y > -0.7) {
      a.mode = mode;
      a.t = 0;
      // the pile sinks away under what comes after
      const all = this.things.filter((o) => o.mode === mode && o.size >= 1).sort((o, p) => p.t - o.t);
      const keep = mode === 'crate' ? 7 : 3;
      for (const o of all.slice(0, Math.max(0, all.length - keep))) o.size = 0.99;
      if (mode === 'bin' && a.kind.plastic) this.tell(a.kind.name, 'That one was fine');
    }
  }

  private tumble(a: Thing, dt: number) {
    const w = a.w.length();
    if (w < 1e-3) return;
    Q.setFromAxisAngle(U.copy(a.w).divideScalar(w), w * dt);
    a.q.premultiply(Q).normalize();
  }

  /** pieces that lie on each other shuffle apart */
  private shuffle(dt: number) {
    const on = this.things.filter((a) => a.mode === 'belt');
    for (let i = 0; i < on.length; i++)
      for (let j = i + 1; j < on.length; j++) {
        const a = on[i];
        const b = on[j];
        const dx = b.p.x - a.p.x;
        const dz = b.p.z - a.p.z;
        const ox = (a.kind.l + b.kind.l) * 0.92 - Math.abs(dx);
        const oz = (a.kind.d + b.kind.d) * 0.92 - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        const k = Math.min(1, dt * 7) * 0.5;
        if (oz < ox * 0.8 && Math.abs(dz) > 0.012) {
          a.p.z -= Math.sign(dz) * oz * k;
          b.p.z += Math.sign(dz) * oz * k;
        } else {
          const s = Math.sign(dx) || 1;
          a.p.x -= s * ox * k;
          b.p.x += s * ox * k;
        }
      }
  }

  /** a piece has landed in the crate: down it goes, and up goes the chart */
  private score(a: Thing) {
    this.crate.kick(-0.62);
    this.cogs.target += 2.5;
    this.counts[this.line]++;
    const bar = this.bars[this.line];
    bar.h.target += 0.052;
    this.trend.push(clamp01(0.3 + 0.5 * bar.h.target + (Math.random() - 0.5) * 0.16));
    if (this.trend.length > 16) this.trend.shift();
    this.dirty = true;
    if (!a.kind.plastic) {
      this.tell(a.kind.name, 'Got past me');
      if (!this.steps.length) this.program([{ dur: 0.5, to: (o) => o.set(-0.02, 0.58, 0.34) }, { dur: 0.7 }, { dur: 0.6, to: (o) => o.copy(HOME) }]);
    }
    if (bar.h.target > 1) this.newShift();
  }

  /** the chart is full: the bars drop one after another, and it starts again */
  private newShift() {
    this.bars.forEach((b, i) => this.tasks.after(`drop${i}`, 0.35 + i * 0.06, () => (b.h.target = 0.1 + Math.random() * 0.14)));
    this.tasks.after('shift', 0.4, () => {
      this.trend = this.trend.slice(-3).map((v) => v * 0.55);
      this.dirty = true;
    });
  }

  // -------------------------------------------------------------------------
  // the arm
  // -------------------------------------------------------------------------

  private program(steps: Step[]) {
    this.steps = steps;
    this.st = 0;
    this.from.copy(this.tip);
    this.spinFrom = this.spin;
    this.gripFrom = this.grip;
  }

  /** come down on something that is moving, and take it up */
  private catch(a: Thing): Step[] {
    a.claimed = true;
    const along = () => {
      // the fingers close across it, from whichever side is nearer
      const s = a.yaw + Math.PI / 2;
      return s - Math.round((s - this.spin) / Math.PI) * Math.PI;
    };
    const y = () => Math.max(TOP + 0.022, a.p.y + 0.006);
    return [
      { dur: 0.42, to: (o) => o.set(a.p.x, y() + 0.17, a.p.z), spin: along, grip: 0 },
      { dur: 0.2, to: (o) => o.set(a.p.x, y(), a.p.z), spin: along },
      {
        dur: 0.09,
        to: (o) => o.set(a.p.x, y(), a.p.z),
        spin: along,
        grip: 1,
        done: () => {
          if (a.mode !== 'belt') return this.letGo();
          a.mode = 'arm';
          a.t = 0;
          this.held = a;
          if (this.flagged === a) this.flagged = null;
        },
      },
    ];
  }

  private letGo() {
    this.held = null;
    this.program([{ dur: 0.5, to: (o) => o.copy(HOME), grip: 0 }]);
  }

  private remove(a: Thing) {
    this.program([
      ...this.catch(a),
      { dur: 0.2, to: (o) => o.set(this.tip.x, TOP + 0.3, ZB + 0.04) },
      { dur: 0.42, to: (o) => o.set(BIN.x, BIN.top + 0.14, BIN.z), spin: () => 0, arc: 0.05 },
      {
        dur: 0.1,
        grip: 0,
        done: () => {
          this.held = null;
          a.mode = 'air';
          a.t = 0;
          a.claimed = false;
          a.v.set(0, -0.2, 0);
          a.w.set((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4);
        },
      },
      { dur: 0.5, to: (o) => o.copy(HOME), arc: 0.04 },
    ]);
  }

  /** plastic: it has a good look, and puts it back where it was going */
  private consider(a: Thing) {
    let s = 0;
    this.program([
      ...this.catch(a),
      { dur: 0.34, to: (o) => o.set(-0.18, 0.88, 0.24), done: () => (s = this.spin) },
      { dur: 0.32, spin: () => s + 0.8 },
      { dur: 0.42, spin: () => s - 0.9 },
      { dur: 0.36, to: (o) => o.set(-0.1, TOP + a.kind.h / 2 + 0.03, ZB), spin: () => s },
      {
        dur: 0.1,
        grip: 0,
        done: () => {
          this.held = null;
          a.mode = 'air';
          a.t = 0;
          a.claimed = false;
          a.v.set(this.speed, 0, 0);
          a.w.set(0, 0, 0);
          a.yaw = Math.atan2(-U.set(1, 0, 0).applyQuaternion(a.q).z, U.x);
        },
      },
      { dur: 0.5, to: (o) => o.copy(HOME), arc: 0.03 },
    ]);
  }

  private runArm(dt: number) {
    const s = this.steps[0];
    if (s) {
      this.st += dt;
      const u = clamp01(this.st / s.dur);
      const k = inOut(u);
      if (s.to) {
        s.to(V);
        this.tip.lerpVectors(this.from, V, k);
        if (s.arc) this.tip.y += Math.sin(u * Math.PI) * s.arc;
      }
      if (s.spin) this.spin = lerp(this.spinFrom, s.spin(), k);
      if (s.grip !== undefined) this.grip = lerp(this.gripFrom, s.grip, k);
      if (u >= 1) {
        const over = this.st - s.dur;
        this.steps.shift();
        this.from.copy(this.tip);
        this.spinFrom = this.spin;
        this.gripFrom = this.grip;
        const next = this.steps[0];
        this.st = over;
        s.done?.();
        if (this.steps[0] !== next) this.st = 0;
      }
    } else {
      // it waits, and never quite holds still
      const t = this.reduced ? 0 : this.t;
      V.copy(HOME);
      V.y += Math.sin(t * 1.3) * 0.008;
      V.x += Math.sin(t * 0.7) * 0.014;
      this.tip.lerp(V, 1 - Math.exp(-dt * 4));
      this.spin = toward(this.spin, 0, 3, dt);
      this.grip = toward(this.grip, 0, 6, dt);
      if (dt > 0 && this.speed > 0.01) {
        const next = this.things.find((a) => a.mode === 'belt' && a.seen && !a.claimed && a.p.x > -0.36 && a.p.x < 0.08 && (!a.kind.plastic || (a.kind === KINDS.duck && a === this.flagged)));
        if (next) {
          if (next.kind.plastic) this.consider(next);
          else this.remove(next);
        }
      }
    }
    this.bones();
    const a = this.held;
    if (a) {
      a.p.copy(this.tip);
      Q.setFromAxisAngle(Y, this.spin - Math.PI / 2);
      if (a.t < 0.02) a.yaw = Math.atan2(-U.set(1, 0, 0).applyQuaternion(a.q).z, U.x) - (this.spin - Math.PI / 2);
      a.t += dt;
      a.q.setFromAxisAngle(Y, this.spin - Math.PI / 2 + a.yaw);
    }
  }

  /** two links and a hand that hangs straight down: the angles that bring the fingers to `tip` */
  private bones() {
    const { kit, tip } = this;
    const dx = tip.x - AX;
    const dz = tip.z - AZ;
    const yaw = Math.atan2(dx, dz);
    const d = Math.hypot(dx, dz);
    const h = tip.y + HANG - SHOULDER;
    const D = Math.min(L1 + L2 - 0.004, Math.max(0.16, Math.hypot(d, h)));
    const a = Math.atan2(d, h);
    const upper = a - Math.acos(THREE.MathUtils.clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
    const fore = a + Math.acos(THREE.MathUtils.clamp((L2 * L2 + D * D - L1 * L1) / (2 * L2 * D), -1, 1));
    kit.get('turret').rotation.y = yaw;
    kit.get('upper').rotation.x = upper;
    kit.get('fore').rotation.x = fore - upper;
    kit.get('wrist').rotation.set(-fore, this.spin - yaw, 0);
    const wide = 0.05;
    const shut = this.held ? Math.min(wide, this.held.kind.d * 0.9 + 0.008) : 0.03;
    const at = lerp(wide, shut, this.grip);
    kit.get('jaw_0').position.x = -at;
    kit.get('jaw_1').position.x = at;
  }

  // -------------------------------------------------------------------------
  // the story
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      this.setLevel(0);
      this.speed = 0;
      this.pose();
      return;
    }
    if (this.level === 0) this.setLevel(USUAL);
    if (mode === 'first') {
      // the day begins: the chart starts from nothing
      this.bars.forEach((b, i) => {
        const to = b.h.target;
        b.h.value = 0;
        b.h.target = 0;
        this.tasks.after(`grow${i}`, 0.15 + i * 0.07, () => (b.h.target = to));
      });
    }
  }

  /** a line that has been running for a while */
  private fill() {
    const on: [string, number, number, number][] = [
      ['bottle', -0.79, 0.02, 0.2],
      ['can', -0.585, -0.01, -0.35],
      ['cap', -0.36, 0.05, 0],
      ['jug', -0.17, -0.01, 1.2],
      ['tub', 0.05, 0.03, 0.5],
      ['brick', 0.24, -0.03, 0.4],
      ['bottle', 0.47, 0.01, 2.8],
    ];
    for (const [id, x, z, yaw] of on) {
      const a = this.take(id);
      if (!a) continue;
      this.put(a, 'belt', x, TOP + KINDS[id].h / 2, ZB + z, yaw);
      a.seen = x > CAM;
    }
    const heap: [string, number, number, number, number, number][] = [
      ['jug', -0.08, 0.02, -0.02, 0.5, 0.1],
      ['tub', 0.09, 0.03, 0.06, 1.1, 0.4],
      ['bottle', 0.0, 0.055, 0.08, 2.9, 0.25],
      ['cap', -0.12, 0.07, 0.09, 0, 0.5],
      ['brick', 0.12, 0.075, -0.06, 0.6, -0.3],
      ['cap', 0.02, 0.09, -0.05, 0, -0.4],
    ];
    for (const [id, x, y, z, yaw, roll] of heap) {
      const a = this.take(id);
      if (!a) continue;
      this.put(a, 'crate', CRATE.x + x, CRATE.floor - 0.035 + y + KINDS[id].h / 2, CRATE.z + z, yaw);
      a.q.multiply(Q.setFromAxisAngle(U.set(0, 0, 1), roll));
    }
    const a = this.take('nut');
    if (a) {
      this.put(a, 'bin', BIN.x + 0.04, BIN.y + 0.03, BIN.z, 0.4);
      a.q.multiply(Q.setFromAxisAngle(U.set(0, 0, 1), 0.3));
    }
    [0.52, 0.66, 0.4, 0.46, 0.74, 0.34, 0.58, 0.68, 0.5].forEach((h, i) => {
      this.bars[i].h.value = this.bars[i].h.target = h;
    });
    this.trend = [0.32, 0.38, 0.35, 0.44, 0.41, 0.47, 0.52, 0.49, 0.55, 0.53];
  }

  /** without motion: the moment the camera finds the can */
  private pose() {
    this.tasks.clear();
    this.steps = [];
    const can = this.things.find((a) => a.kind === KINDS.can && a.mode === 'belt');
    if (can) {
      can.p.x = CAM;
      can.seen = true;
      this.flagged = can;
      this.frameK = 1;
      this.note = { title: can.kind.name, text: can.kind.verdict };
    }
    this.look.set(CAM, TOP + 0.03, ZB);
    this.scan = 1;
    this.halo.value = 1;
    for (const b of this.bars) b.h.value = b.h.target;
    this.dirty = true;
  }

  leave() {
    super.leave();
    if (this.shown) this.unshow();
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected tick(dt: number, m: Motion) {
    const kit = this.kit;
    this.speed = toward(this.speed, this.level * FAST, 5, dt);
    const gone = this.speed * dt;
    this.fed += gone;
    if (this.fed > SPACE) {
      this.fed = 0;
      this.feed();
    }
    // the belt, its rollers and its pulleys
    const crop = this.belt.uniforms.uCrop.value as THREE.Vector4;
    crop.x = (crop.x - gone / 0.24) % 1;
    for (let i = 0; i < 8; i++) kit.get(`idler_${i}`).rotation.z -= gone / 0.021;
    for (let i = 0; i < 5; i++) kit.get(`roller_${i}`).rotation.z -= gone / 0.027;
    this.gate = Math.max(0, this.gate - dt * 3.4);
    kit.get('gate').position.x = HX - 0.05 * smooth(Math.min(1, this.gate * 1.6));
    this.heap.step(dt);
    for (const w of this.pile) {
      w.node.position.set(w.at.x + this.heap.value * 0.01 * Math.sin(w.k * 31), w.at.y - Math.abs(this.heap.value) * 0.014 * w.k, w.at.z);
    }

    if (dt > 0) {
      for (const a of this.things) if (a.mode !== 'off' && a.mode !== 'arm' && a.mode !== 'show') this.moveThing(a, dt);
      this.shuffle(dt);
    }
    this.watch(dt);
    this.runArm(dt);
    this.present(dt, m);
    for (const a of this.things) {
      if (a.mode === 'off') continue;
      a.node.quaternion.copy(a.q);
      a.node.position.copy(a.p).sub(U.set(0, (a.kind.h / 2) * a.size, 0).applyQuaternion(a.q));
      if (a.mode === 'crate') a.node.position.y += this.crate.value;
      a.node.scale.setScalar(a.size);
    }
    this.keepScore(dt);
    kit.get('lever').position.x = toward(kit.get('lever').position.x, (this.level - 0.5) * 2 * LEVER.half, 24, Math.max(dt, 0.008));
    // the light at the end is broken by whatever passes
    const broken = this.things.some((a) => a.mode === 'belt' && Math.abs(a.p.x - END) < a.kind.l);
    kit.get('ray').visible = !broken;
    const t = this.reduced ? 0 : this.now;
    kit.uniforms('pi_led').uTint.value = 0;
    kit.get('pi_led').scale.setScalar(Math.sin(t * 9) + Math.sin(t * 23.7) > -0.4 ? 1 : 0.001);
  }

  /** the camera follows whatever comes under it, and decides */
  private watch(dt: number) {
    const kit = this.kit;
    let next: Thing | null = null;
    for (const a of this.things) {
      if (a.mode !== 'belt' || a.p.x < CAM - 0.2 || a.p.x > CAM + 0.12) continue;
      if (!next || Math.abs(a.p.x - CAM) < Math.abs(next.p.x - CAM)) next = a;
    }
    if (dt > 0) for (const a of this.things) if (a.mode === 'belt' && !a.seen && a.p.x > CAM - 0.015 && a.p.x < CAM + 0.2) this.inspect(a);
    if (this.scan > 0) {
      this.scan = Math.max(0, this.scan - dt);
      const u = 1 - this.scan / 1.2;
      V.set(CAM + 0.17 * Math.sin((u - 0.5) * Math.PI), TOP, ZB);
    } else if (next) V.set(next.p.x, TOP + 0.02, next.p.z);
    else V.set(CAM, TOP, ZB);
    this.look.lerp(V, 1 - Math.exp(-dt * (this.scan > 0 ? 18 : 7)));
    const head = kit.get('head');
    const dx = this.look.x - HEAD.x;
    const dy = this.look.y - HEAD.y;
    const dz = this.look.z - HEAD.z;
    head.rotation.order = 'YXZ';
    head.rotation.set(Math.atan2(-dy, Math.hypot(dx, dz)) - 0.12, THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.5, 0.5), 0);

    // its light
    this.halo.target = this.scan > 0 ? 1 : next ? 0.28 : 0.12;
    this.halo.step(dt);
    const k = clamp01(this.halo.value);
    kit.uniforms('halo').uTint.value = Math.min(1, 0.15 + k);
    const cone = this.cone;
    (cone.material as THREE.ShaderMaterial).uniforms.uK.value = k;
    head.updateMatrix();
    const pos = cone.geometry.getAttribute('position') as THREE.BufferAttribute;
    V.set(0, 0, 0.2).applyMatrix4(head.matrix);
    pos.setXYZ(0, V.x, V.y, V.z);
    const hw = this.scan > 0 ? 0.03 : 0.1;
    const { x } = this.look;
    pos.setXYZ(1, x - hw, TOP + 0.003, ZB - 0.145);
    pos.setXYZ(2, x + hw, TOP + 0.003, ZB - 0.145);
    pos.setXYZ(3, x + hw, TOP + 0.003, ZB + 0.145);
    pos.setXYZ(4, x - hw, TOP + 0.003, ZB + 0.145);
    pos.needsUpdate = true;

    // the frame it throws round what it has found
    const f = this.flagged;
    if (f && (f.mode !== 'belt' || f.p.x > END - 0.05)) this.flagged = null;
    this.frameK = toward(this.frameK, this.flagged ? 1 : 0, this.flagged ? 9 : 16, dt);
    const on = this.frameK > 0.01;
    this.frame.visible = on;
    if (on && f) {
      this.frame.position.set(f.p.x, TOP + 0.004, f.p.z);
      this.frame.rotation.set(-Math.PI / 2, f.yaw, 0);
      const s = 1.5 - 0.5 * this.frameK;
      this.frame.scale.set((f.kind.l * 2 + 0.075) * s, (f.kind.d * 2 + 0.075) * s, 1);
    }
    (this.frame.material as THREE.ShaderMaterial).uniforms.uK.value = this.frameK;
  }

  /** the piece somebody wants to see comes forward, and turns */
  private present(dt: number, m: Motion) {
    const a = this.shown;
    const tag = this.tagMesh;
    if (a) {
      a.t += dt;
      const c = Math.cos(m.yaw);
      const s = Math.sin(m.yaw);
      const small = this.ctx.compact();
      const x = small ? 0 : -0.05;
      const z = 0.86;
      // in front of the visitor, whichever way the line is turned
      this.into(V.set(c * x - s * z, small ? 0.98 : 0.92, s * x + c * z));
      const k = this.reduced ? 1 : 1 - Math.exp(-dt * 9);
      a.p.lerp(V, k);
      a.size += (2.3 - a.size) * k;
      if (dt > 0) a.q.premultiply(Q.setFromAxisAngle(Y, dt * 1.1));
      tag.position.copy(V).add(U.set(0, -0.215, 0)).lerp(a.p, 0.35 * (1 - clamp01(a.t * 4)));
      tag.rotation.set(-0.12, -m.yaw - TILT, 0, 'YXZ');
    }
    const u = (tag.material as THREE.ShaderMaterial).uniforms.uFade;
    u.value = toward(u.value, a ? 1 : 0, a ? 12 : 18, Math.max(dt, 0.008));
    tag.visible = u.value > 0.01;
    // and small again on its way back
    if (dt > 0) for (const b of this.things) if (b !== a && b.size > 1) b.size = Math.max(1, b.size - dt * 5);
  }

  private keepScore(dt: number) {
    const kit = this.kit;
    this.crate.step(dt);
    this.cogs.step(dt);
    const y = CRATE.y + this.crate.value;
    kit.get('crate').position.y = y;
    kit.get('springs').scale.y = Math.max(0.2, (y - 0.026) / 0.049);
    this.train.turn(this.cogs.value);
    const cog = kit.get('cog_b');
    const a = cog.rotation.z;
    this.pin.set(cog.position.x + Math.cos(a) * RACK * 0.67, cog.position.y + Math.sin(a) * RACK * 0.67, 0);
    const rod = kit.get('rod');
    rod.position.x = this.pin.x;
    rod.position.y = this.pin.y;
    rod.rotation.z = Math.atan2(this.pin.x - cog.position.x, 0.66 - this.pin.y);
    this.bars.forEach((b, i) => {
      if (dt > 0 && this.speed > 0.01) {
        b.wait -= dt * (this.speed / (USUAL * FAST));
        if (b.wait < 0) {
          b.wait = 0.9 + Math.random() * 2.2;
          if (i !== this.line && b.h.target < 0.93) {
            b.h.target += 0.015 + Math.random() * 0.03;
            this.counts[i]++;
          }
        }
      }
      b.h.step(dt);
      kit.get(`bar_${i}`).scale.y = Math.max(0.004, b.h.value) * 0.345;
      b.tint = toward(b.tint, i === this.line ? 1 : 0, 9, Math.max(dt, 0.008));
      kit.uniforms(`bar_${i}`).uTint.value = b.tint;
    });
    if (this.dirty && (this.now - this.drawn > 0.1 || this.now < this.drawn || !this.drawn)) {
      this.dirty = false;
      this.drawn = this.now || 0.001;
      this.screen.draw((g, w, h) => drawBoard(g, w, h, { line: this.line + 1, count: this.counts[this.line], running: this.level > 0, trend: this.trend, note: this.note }, this.fonts));
    }
  }

  /** what the dashboard says at this moment */
  handover(to: 'next' | 'prev') {
    if (to !== 'next') return null;
    BOARD.map = this.screen.texture;
    return BOARD;
  }

  shadows(pen: ShadowPen) {
    const at = (x: number, z: number, rx: number, rz: number, k: number, box: number) => {
      this.out(V.set(x, 0, z));
      pen(V.x, V.z, rx, rz, TILT, k, box);
    };
    at(-0.19, ZB, 0.88, 0.2, 0.42, 1);
    at(CRATE.x, CRATE.z, 0.25, 0.23, 0.7, 1);
    at(CAM, -0.29, 0.1, 0.09, 0.55, 1);
    at(AX, AZ, 0.13, 0.13, 0.65, 0);
    at(0.8, -0.14, 0.42, 0.12, 0.42, 1);
  }

  dispose() {
    super.dispose();
    this.belt.dispose();
  }
}
