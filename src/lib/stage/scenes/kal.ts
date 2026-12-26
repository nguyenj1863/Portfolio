import * as THREE from 'three';
import { Kit, Sculpture, toward, type Look } from './kit';
import { Train } from './gears';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Sheet } from '../stipple/sheet';
import { TECH_ACTIVE } from '../palette';
import { Spring } from '../../motion/spring';
import { clamp01, inOut, lerp, smooth, win } from './motion';
import { ARM, CAM, DROP, END, FLY, FULL, HX, KINDS, LARGER, Line, ORDER, SCAN, USUAL, verdict, type Kind, type Piece } from './kal.line';
import { SCREEN, TAG, drawBelt, drawBoard, drawLens, drawPlate, drawTag, drawTape } from './kal.screens';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Kal-Polymers: a small sorting line that keeps its own score.
 *
 * A piece drops out of the hopper and stops under the camera, a green line
 * runs over it, and the dashboard says what it is. Plastic rides on and falls
 * into the crate; the arm lifts off what isn't. The crate stands on springs:
 * each piece that lands in it pushes the rack, the rack turns the cogs, and
 * the bar of this line goes up.
 *
 * What happens is worked out in kal.line.ts, around one record of the piece
 * all of this is about; here it is only given its shape. (The camera wears a
 * strip of tape that says prototype, because that is what the sorting was.
 * The dashboards were what ran in the factory.)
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
const HEAD = new THREE.Vector3(CAM, 0.86, -0.185);
/** a waiting piece hangs over the slide with its middle here */
const MOUTH = 0.655;
/** the arm: where it stands, its shoulder, its links, from the wrist to between its fingers, and how far those open */
const AX = 0.34;
const AZ = -0.14;
const SHOULDER = 0.5;
const L1 = 0.44;
const L2 = 0.42;
const HANG = 0.158;
const WIDE = 0.058;
const HOME = new THREE.Vector3(-0.1, 0.77, 0.12);
/** the bin for what isn't plastic, the crate for what is: middle, and where a heap in it begins */
const BIN = { x: -0.1, z: 0.4515, top: 0.335, y: 0.185 };
const CRATE = { x: 0.88, y: 0.075, z: 0.16, floor: 0.15 };
/** the dashboard: the middle bar, and from one to the next */
const BARS = { x: 0.8, gap: 0.0855, top: 1.06, h: 0.32 };
const RACK = 0.052;
const LEVER = { x: -0.76, half: 0.112 };
/** how much larger a piece is while somebody holds it up */
const HELD = 1.9;

/** places in the two boxes, as offsets from their middles: x, height, z, turned, tipped. A new piece takes the place of the oldest */
type Spot = [number, number, number, number, number];
const HEAP: Spot[] = [
  [-0.08, 0.02, -0.05, 0.5, 0.1],
  [0.09, 0.025, 0.05, 1.1, 0.35],
  [-0.01, 0.045, 0.09, 2.9, 0.2],
  [-0.1, 0.07, 0.07, 0.2, 0.42],
  [0.11, 0.07, -0.07, 0.6, -0.3],
  [0.01, 0.085, -0.03, 1.9, -0.35],
];
const SCRAP: Spot[] = [
  [0.055, 0.02, -0.01, 0.4, 0.3],
  [-0.06, 0.025, 0.01, 1.3, -0.25],
  [0, 0.06, 0, 2.3, 0.2],
];

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/** one of the things on the line: a node, and where its middle is */
interface Thing {
  kind: Kind;
  node: THREE.Object3D;
  /** the piece it stands for (null: it lies in a box, or isn't there at all) */
  piece: Piece | null;
  box: 'crate' | 'bin' | null;
  spot: number;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** how it lies: turned on the belt, and off its middle */
  yaw: number;
  z: number;
  size: number;
  leaving: boolean;
  /** where it was when it began to do what it does now */
  from: THREE.Vector3;
  turned: THREE.Quaternion;
  mode: string;
}

export async function createKal(ctx: SceneContext): Promise<StageScene> {
  const s = new Kal(ctx);
  await s.build();
  return s;
}

class Kal extends Sculpture {
  readonly tall = 1.34;
  private fonts!: Fonts;
  private readonly things: Thing[] = [];
  private readonly line = new Line({
    known: (p) => this.known(p),
    counted: (p) => this.counted(p),
    gone: (p) => this.settle(p),
    full: () => this.newShift(),
  });
  private readonly spots = { crate: 0, bin: 0 };
  private readonly pile: { node: THREE.Object3D; at: THREE.Vector3; k: number }[] = [];
  private readonly heap = new Spring(0, { frequency: 5, damping: 0.3 });
  private belt!: THREE.ShaderMaterial;
  private belted = 0;
  private gate = 0;

  // the camera
  private light = 0;
  private readonly look = new THREE.Vector3(CAM, TOP, ZB);
  private cone!: THREE.Mesh;
  private ray!: THREE.Mesh;
  private frame!: THREE.Mesh;
  private frameK = 0;
  private framed: Thing | null = null;
  /** the line of light that runs over a piece: its plane as the camera sees it, and how bright it is */
  private readonly beam = { uBeam: { value: new THREE.Vector4() }, uBeamK: { value: 0 }, uBeamColor: { value: new THREE.Color('#3FAE78') } };

  // the arm
  private readonly tip = HOME.clone();
  private spin = 0;
  private grip = 0;
  private readonly from = new THREE.Vector3();
  private spun = 0;
  private busy: Piece | null = null;

  // the score
  private readonly crate = new Spring(0, { frequency: 5.2, damping: 0.26 });
  private readonly cogs = new Spring(0, { frequency: 3.2, damping: 0.55 });
  private readonly train = new Train();
  private readonly bars = Array.from({ length: 9 }, (_, i) => ({ h: new Spring(this.line.counts[i] / FULL, { frequency: 3.2, damping: 0.6 }), wait: 0, tint: i === this.line.line ? 1 : 0 }));
  private screen!: Print;
  private said = '';
  private drawn = 0;

  // what somebody looks at
  private tag!: Print;
  private tagMesh!: THREE.Mesh;

  async build() {
    // brushed silver, graphite and porcelain; what is sorted has no colour of its own
    const silver: Look = { as: 'ink', tone: 1, light: ['#BCC1BD', '#D9DCD9'], dark: ['#171B19', '#3A403C'], metal: 0.24, from: 0.74, to: -0.3, soft: 0.72, pale: 0.6, gloss: 0.4, edge: 0.34, ao: 0.8, scale: 1.75 };
    const graphite: Look = { as: 'ink', tone: 1, light: ['#666C68', '#7B817D'], dark: ['#101312', '#1E2220'], metal: 0.26, from: 0.76, to: -0.3, soft: 0.74, pale: 0.6, gloss: 0.3, edge: 0.42, ao: 0.75, scale: 1.75 };
    const porcelain: Partial<Look> = { light: ['#ECEDE8', '#FFFFFD'], dark: ['#101311', '#1B1E1C'], from: 0.6, to: -0.16, soft: 0.26, pale: 0.5, ao: 0.8, gloss: 0.35, edge: 0.35, scale: 1.7 };
    const thing = { ...this.beamed(), scale: 1.9 };
    const white: Look = { as: 'ink', tone: 1, light: ['#E7E8E3', '#FFFFFD'], dark: ['#1B1F1D', '#2C302E'], from: 0.6, to: -0.3, soft: 0.6, pale: 0.6, ao: 0.4, edge: 0.3, gloss: 0.3, ...thing };
    const metal: Look = { ...silver, light: ['#C9CECA', '#D9DCD9'], metal: 0.5, gloss: 0.6, ao: 0.4, ...thing } as Look;
    const black: Look = { ...graphite, light: ['#4B504D', '#4B504D'], ao: 0.4, ...thing } as Look;
    const calm = { plain: true, ao: 0.28 };
    const looks: Record<string, Partial<Look> | string> = { '@body': porcelain, still_body: { ...silver, ...calm }, still_grey: { ...graphite, ao: 0.4 }, still_board: { ...graphite, light: ['#3C413E', '#4A4F4C'] } as Look };
    for (const n of ['reject', 'crate', 'plate']) looks[n] = { ...graphite, ...calm, light: ['#565C58', '#6B716D'] } as Look;
    looks['@ink_green'] = { light: [TECH_ACTIVE, TECH_ACTIVE], dark: ['#06281A', '#07371F'], soft: 0.5 };
    for (const n of ['item_jug', 'item_cap', 'item_tub', 'item_duck']) looks[n] = white;
    looks.item_brick = { ...white, light: ['#A3A8A4', '#A3A8A4'] } as Look;
    looks.item_bottle = { ...white, light: ['#C9CFCB', '#DDE1DE'], dark: ['#2A302D', '#3C423F'], metal: 0.2, gloss: 0.9, edge: 0.7 } as Look;
    for (const n of ['item_can', 'item_nut', 'item_battery_a']) looks[n] = metal;
    for (const n of ['item_battery', 'item_bottle_a', 'item_jug_a', 'item_duck_a']) looks[n] = black;
    for (let i = 0; i < 9; i++) looks[`bar_${i}`] = { ...white, scale: 1.5, beam: false, uniforms: {} } as Look;
    looks.halo = { ...white, beam: false, uniforms: {} } as Look;
    const [kit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'kal', looks, (k) => {
        for (const n of ['still_board', 'cam', 'upper', 'crate', 'reject', 'plate']) k.line(n, 0.55);
      }),
      printFonts('--font-archivo'),
    ]);
    this.use(kit);
    this.fonts = fonts;
    kit.root.rotation.y = TILT;
    const green = new THREE.Color(TECH_ACTIVE);
    for (let i = 0; i < 9; i++) (kit.uniforms(`bar_${i}`).uTintColor.value as THREE.Color).copy(green);
    (kit.uniforms('halo').uTintColor.value as THREE.Color).set('#2C9C67');

    this.layBelt();
    this.furnish();
    this.lights(green);
    this.stock();
    this.train.add(kit.get('cog_a')).add(kit.get('cog_b'), kit.get('cog_a'));
    this.handles();
    this.tick(0, this.motion);
  }

  private beamed() {
    return { beam: true, uniforms: this.beam };
  }

  /** one long sheet laid round its two pulleys */
  private layBelt() {
    const run = XB - XA;
    const L = run * 2 + Math.PI * R * 2;
    const rubber = createPrint(256, 328, 1);
    rubber.draw((g, w, h) => drawBelt(g, w, h));
    rubber.texture.wrapS = THREE.RepeatWrapping;
    this.belt = this.kit.own(createPicture(rubber.texture, { lit: 0.8, twoSided: true })) as THREE.ShaderMaterial;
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
    this.kit.root.add(sheet.mesh);
  }

  /** screens, stickers and the lens */
  private furnish() {
    const { kit, fonts } = this;
    this.screen = createPrint(SCREEN.w, SCREEN.h, this.ctx.compact() ? 1 : 1.35);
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
    this.tagMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.15), kit.own(createPicture(this.tag.texture, { transparent: true })));
    this.tagMesh.visible = false;
    this.tagMesh.renderOrder = 12;
    kit.root.add(this.tagMesh);
  }

  /** the light the camera throws on the belt, the line that runs through it, and the corners round what it has found */
  private lights(green: THREE.Color) {
    const root = this.kit.root;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1]), 1));
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 3, 2, 1, 4, 3]);
    const cone = new THREE.ShaderMaterial({
      name: 'stage:cone',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 }, uGreen: { value: green } },
      vertexShader: 'attribute float aK; varying float vK; void main() { vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying float vK; uniform float uK; uniform float uAppear; uniform vec3 uGreen;
        void main() {
          gl_FragColor = vec4(mix(vec3(0.8, 0.95, 0.87), uGreen * 1.5, smoothstep(0.0, 0.4, vK)), mix(0.34, 0.1, sqrt(vK)) * uK * uAppear);
          #include <colorspace_fragment>
        }`,
    });
    this.cone = new THREE.Mesh(g, this.kit.own(cone));
    this.cone.name = 'cone';
    this.cone.frustumCulled = false;
    this.cone.renderOrder = 7;
    const ray = new THREE.ShaderMaterial({
      name: 'stage:ray',
      transparent: true,
      depthWrite: false,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 }, uGreen: { value: green } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform float uK; uniform float uAppear; uniform vec3 uGreen;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0;
          float core = 1.0 - smoothstep(0.06, 0.16, x);
          gl_FragColor = vec4(mix(uGreen * 1.4, vec3(0.5, 0.9, 0.7), core), max(core, pow(1.0 - x, 2.0) * 0.5) * uK * uAppear);
          #include <colorspace_fragment>
        }`,
    });
    this.ray = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.29), this.kit.own(ray));
    this.ray.name = 'scan';
    this.ray.rotation.x = -Math.PI / 2;
    this.ray.position.set(CAM, TOP + 0.004, ZB);
    this.ray.renderOrder = 5;
    const mark = new THREE.ShaderMaterial({
      name: 'stage:mark',
      transparent: true,
      depthWrite: false,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 }, uInk: { value: new THREE.Color() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform float uK; uniform float uAppear; uniform vec3 uInk;
        void main() {
          // four corners that close in
          vec2 p = abs(vUv - 0.5) * 2.0;
          float r = mix(1.0, 0.84, smoothstep(0.0, 1.0, uK));
          float edge = max(p.x, p.y);
          float line = smoothstep(r - 0.12, r - 0.1, edge) * (1.0 - smoothstep(r - 0.02, r, edge));
          gl_FragColor = vec4(uInk, line * step(r * 0.45, min(p.x, p.y)) * uK * uAppear);
          #include <colorspace_fragment>
        }`,
    });
    this.frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.kit.own(mark));
    this.frame.name = 'corners';
    this.frame.rotation.order = 'YXZ';
    this.frame.renderOrder = 4;
    this.frame.visible = false;
    root.add(this.cone, this.ray, this.frame);
  }

  /** everything that will ever ride on the belt */
  private stock() {
    const ball = new THREE.SphereGeometry(1, 8, 6);
    for (const kind of Object.values(KINDS)) {
      const mould = this.kit.get(`item_${kind.id}`);
      mould.visible = false;
      for (let i = 0; i < 4; i++) {
        const node = mould.clone(true);
        node.visible = false;
        node.name = `${kind.id}:${i}`;
        const hit = new THREE.Mesh(ball, UNSEEN);
        hit.scale.setScalar(Math.max(0.06, kind.l * 1.05) / LARGER);
        hit.position.y = kind.h / 2 / LARGER;
        node.add(hit);
        this.kit.root.add(node);
        const a: Thing = { kind, node, piece: null, box: null, spot: -1, p: new THREE.Vector3(), q: new THREE.Quaternion(), yaw: 0, z: 0, size: 1, leaving: false, from: new THREE.Vector3(), turned: new THREE.Quaternion(), mode: '' };
        this.things.push(a);
        this.parts.push({
          meshes: [hit],
          cursor: 'pointer',
          click: () => {
            if (a.piece?.mode === 'wait') this.next();
            else if (a.piece) this.line.show(a.piece);
          },
        });
      }
    }
    // the ones that wait above the next one
    const waiting: [string, number, number, number, number][] = [
      ['brick', 0.05, 0.775, -0.03, 2.6],
      ['tub', -0.06, 0.8, 0.03, 0.9],
      ['jug', 0.04, 0.86, 0.02, 0.4],
      ['duck', -0.05, 0.9, -0.04, 2.4],
      ['cap', 0.1, 0.94, 0.05, 0],
      ['bottle', -0.02, 0.965, 0.05, 0.2],
    ];
    waiting.forEach(([id, x, y, z, yaw], i) => {
      const node = this.kit.get(`item_${id}`).clone(true);
      node.visible = true;
      node.name = `waiting:${i}`;
      node.rotation.set(Math.sin(i * 2.4) * 0.5, yaw, Math.cos(i * 1.7) * 0.45);
      node.scale.setScalar(LARGER);
      this.kit.root.add(node);
      this.pile.push({ node, at: new THREE.Vector3(HX + x, y - 0.03, ZB + z), k: 0.4 + i * 0.12 });
    });
    // it has been running for a while: what was sorted before
    for (let i = 0; i < HEAP.length; i++) this.lay(this.take(KINDS[ORDER.filter((id) => KINDS[id].plastic)[i]]), 'crate');
    this.lay(this.take(KINDS.nut), 'bin');
    this.lay(this.take(KINDS.battery), 'bin');
  }

  private handles() {
    this.part(['hit_cam', 'hit_hopper'], { cursor: 'pointer', click: () => this.next() });
    this.part('hit_board', {
      cursor: 'pointer',
      // a bar: that line. The display above them: the next one
      click: (at) => {
        const v = this.into(V.copy(at));
        const i = Math.round((v.x - BARS.x) / BARS.gap) + 4;
        this.watch(v.y < BARS.top && i >= 0 && i < 9 ? i : (this.line.line + 1) % 9);
      },
    });
    this.part('hit_lever', {
      cursor: 'ew-resize',
      click: (at) => this.setLevel(0.5 + (this.into(V.copy(at)).x - LEVER.x) / (2 * LEVER.half), true),
      grab: (hand) => {
        const x0 = this.into(V.copy(hand.at)).x;
        const from = this.line.level;
        return {
          move: (h) => this.setLevel(from + (this.into(V.copy(h.at)).x - x0) / (2 * LEVER.half)),
          release: () => this.setLevel(this.line.level, true),
        };
      },
    });
    this.actions.push(
      { id: 'next', label: 'Inspect the next object', run: () => this.next() },
      { id: 'line', label: 'Show the next production line', run: () => this.watch((this.line.line + 1) % 9) },
      { id: 'speed', label: 'Change the belt’s speed', run: () => this.setLevel(this.line.level < 0.04 ? USUAL : this.line.level < 0.7 ? 1 : 0, true) },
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

  private next() {
    if (this.line.level === 0) this.setLevel(USUAL, true);
    if (this.reduced) this.line.skip();
    else {
      this.line.back();
      this.line.hurry = true;
    }
  }

  private watch(i: number) {
    if (i === this.line.line) return;
    this.line.line = i;
    this.ctx.say(`Line ${i + 1}: ${this.line.counts[i]} pieces.`);
  }

  private setLevel(k: number, done = false) {
    const level = clamp01(k);
    this.line.level = level < 0.05 ? 0 : level;
    if (done) this.ctx.say(this.line.level === 0 ? 'The belt has stopped.' : `The belt runs at ${Math.round((this.line.level / USUAL) * 100)} percent of its usual speed.`);
  }

  private known(p: Piece) {
    // (it goes on by itself: only what somebody asked for is read out)
    if (this.line.shown === p || this.reduced) this.ctx.say(`${p.kind.name}: ${verdict(p.kind).toLowerCase()}.`);
    if (this.line.shown === p) this.tag.draw((g, w, h) => drawTag(g, w, h, p.kind.name, verdict(p.kind), p.kind.plastic, this.fonts));
  }

  /** down goes the crate, and up goes the bar */
  private counted(p: Piece) {
    if (!p.kind.plastic || p.mode !== 'fly') return;
    this.crate.kick(-0.5);
    this.cogs.target += 2.5;
  }

  /** the chart is full: the bars go down one after another, and it starts again */
  private newShift() {
    this.tasks.after('shift', 0.9, () => {
      this.line.shift();
      this.bars.forEach((b, i) => (b.wait = i * 0.06));
    });
  }

  // -------------------------------------------------------------------------
  // the pieces
  // -------------------------------------------------------------------------

  /** a node for one more of these */
  private take(kind: Kind): Thing {
    const all = this.things.filter((a) => a.kind === kind && !a.piece);
    const a = all.find((o) => !o.node.visible) ?? all.find((o) => o.leaving) ?? all[0];
    a.box = null;
    a.leaving = false;
    a.size = 1;
    a.mode = '';
    a.node.visible = true;
    return a;
  }

  private thingOf(p: Piece) {
    return this.things.find((o) => o.piece === p);
  }

  /** the next one: it hangs in the hopper on end, and comes to lie along the belt */
  private appear(p: Piece): Thing {
    const a = this.take(p.kind);
    a.piece = p;
    const r = Math.sin(p.n * 12.9898) * 43758.5453;
    const k = r - Math.floor(r);
    a.yaw = (k - 0.5) * 0.9;
    a.z = (((k * 7) % 1) - 0.5) * 0.05;
    this.upright(a);
    a.p.set(HX, MOUTH, ZB);
    return a;
  }

  private upright(a: Thing) {
    if (a.kind.d > a.kind.l) a.q.setFromAxisAngle(U.set(1, 0, 0), 1.45);
    else if (a.kind.l > 0.05 * LARGER) a.q.setFromAxisAngle(Z, 1.4);
    else a.q.setFromAxisAngle(U.set(0.6, 0, 0.8), 0.5);
    a.q.premultiply(Q.setFromAxisAngle(Y, a.yaw * 2));
  }

  private lying(a: Thing) {
    return Q.setFromAxisAngle(Y, a.yaw);
  }

  /** where something ends up in one of the two boxes */
  private place(a: Thing, box: 'crate' | 'bin', spot: number, at: THREE.Vector3, q: THREE.Quaternion) {
    const s = (box === 'crate' ? HEAP : SCRAP)[spot];
    if (box === 'crate') at.set(CRATE.x + s[0], CRATE.floor + s[1] + a.kind.h * 0.32, CRATE.z + s[2]);
    else at.set(BIN.x + s[0], BIN.y + s[1] + a.kind.h * 0.4, BIN.z + s[2]);
    q.setFromAxisAngle(Y, s[3]).multiply(Q.setFromAxisAngle(Z, s[4]));
  }

  /** the next free place in a box: what lay there sinks away */
  private spot(box: 'crate' | 'bin') {
    const n = (box === 'crate' ? HEAP : SCRAP).length;
    const i = this.spots[box]++ % n;
    for (const a of this.things) if (a.box === box && a.spot === i) a.leaving = true;
    return i;
  }

  /** at once, at rest */
  private lay(a: Thing, box: 'crate' | 'bin') {
    a.piece = null;
    a.box = box;
    a.spot = this.spot(box);
    a.leaving = false;
    this.place(a, box, a.spot, a.p, a.q);
  }

  /** it has come to rest */
  private settle(p: Piece) {
    const a = this.thingOf(p);
    if (!a) return;
    if (!a.box) this.lay(a, p.kind.plastic ? 'crate' : 'bin');
    a.piece = null;
    this.place(a, a.box!, a.spot, a.p, a.q);
  }

  private moveThings(dt: number, m: Motion) {
    for (const p of this.line.pieces) this.movePiece(this.thingOf(p) ?? this.appear(p), p, dt, m);
    for (const a of this.things) {
      if (!a.node.visible) continue;
      if (a.leaving) {
        a.size -= dt * 4;
        a.p.y -= dt * 0.12;
        if (a.size <= 0.02) {
          a.node.visible = false;
          a.leaving = false;
          a.box = null;
          continue;
        }
      }
      a.node.quaternion.copy(a.q);
      a.node.position.copy(a.p).sub(U.set(0, (a.kind.h / 2) * a.size, 0).applyQuaternion(a.q));
      if (a.box === 'crate' && !a.piece) a.node.position.y += this.crate.value;
      a.node.scale.setScalar(a.size * LARGER);
    }
  }

  private movePiece(a: Thing, p: Piece, dt: number, m: Motion) {
    const half = a.kind.h / 2;
    if (a.mode !== p.mode) {
      a.mode = p.mode;
      a.from.copy(a.p);
      a.turned.copy(a.q);
      if (p.mode === 'drop') {
        this.gate = 1;
        this.heap.kick(5);
      } else if (p.mode === 'fly') {
        a.box = p.kind.plastic ? 'crate' : 'bin';
        a.spot = this.spot(a.box);
      }
    }
    if (p.mode === 'wait') {
      // the next one sinks into the hopper's mouth
      const k = smooth(clamp01(p.t / 0.5));
      a.size = Math.max(0.02, k);
      a.p.set(HX, MOUTH + 0.09 * (1 - k), ZB);
    } else if (p.mode === 'drop') {
      const u = clamp01(p.t / DROP);
      a.size = 1;
      a.p.set(HX, lerp(a.from.y, TOP + half, u * u), ZB + a.z * u);
      a.q.copy(a.turned).slerp(this.lying(a), smooth(clamp01(u * 1.15)));
    } else if (p.mode === 'ride') {
      const back = 1 - Math.exp(-dt * 12);
      const bump = p.x > XB + 0.06 ? 0.0022 * Math.abs(Math.sin((p.x * Math.PI) / 0.07)) : p.t < 0.2 && p.x < CAM - 0.02 ? 0.014 * Math.sin((p.t / 0.2) * Math.PI) : 0;
      V.set(p.x, TOP + half + bump, ZB + a.z);
      // from somebody's hands it goes back there; otherwise it is there already
      if (a.size > 1.001 || a.p.distanceToSquared(V) > 0.004) {
        a.p.lerp(V, dt > 0 ? back : 1);
        a.size = dt > 0 ? toward(a.size, 1, 12, dt) : 1;
        a.q.slerp(this.lying(a), dt > 0 ? back : 1);
      } else {
        a.p.copy(V);
        a.size = 1;
        a.q.slerp(this.lying(a), dt > 0 ? back : 1);
      }
    } else if (p.mode === 'fly') {
      const dur = p.kind.plastic ? FLY : ARM.landed - ARM.open;
      const u = clamp01(p.t / dur);
      this.place(a, a.box!, a.spot, V, Q2);
      a.p.lerpVectors(a.from, V, u);
      a.p.y = lerp(a.from.y, V.y, u * u) + (p.kind.plastic ? 0.16 * u * (1 - u) : 0);
      a.q.copy(a.turned).slerp(Q2, smooth(u));
    } else if (p.mode === 'show') {
      // in front of the visitor, whichever way the line is turned
      const c = Math.cos(m.yaw);
      const s = Math.sin(m.yaw);
      const x = this.ctx.compact() ? 0 : -0.03;
      const z = 0.8;
      this.into(V.set(c * x - s * z, 1.06, s * x + c * z));
      const k = this.reduced || dt <= 0 ? 1 : 1 - Math.exp(-dt * 9);
      a.p.lerp(V, k);
      a.size += (HELD - a.size) * k;
      if (dt > 0 && !this.reduced) a.q.premultiply(Q.setFromAxisAngle(Y, dt * 0.7));
    }
  }

  // -------------------------------------------------------------------------
  // the arm
  // -------------------------------------------------------------------------

  private runArm(dt: number) {
    const { arm, now } = this.line;
    if (arm && this.busy !== arm.piece) {
      this.busy = arm.piece;
      this.from.copy(this.tip);
      this.spun = this.spin;
    } else if (!arm) this.busy = null;
    let shut = 0.034;
    if (arm) {
      const a = this.thingOf(arm.piece);
      const { t } = arm;
      const { on, over, shut: has, up, there, open, home } = ARM;
      // the fingers close across it, from whichever side is nearer
      const s = (a?.yaw ?? 0) + Math.PI / 2;
      const across = s - Math.round((s - this.spun) / Math.PI) * Math.PI;
      const y = TOP + Math.max(0.03, arm.piece.kind.h * 0.56);
      const x = arm.piece.x;
      const z = ZB + (a?.z ?? 0);
      if (t < over) this.tip.lerpVectors(this.from, V.set(x, y + 0.17, z), inOut(t / over));
      else if (t < up) this.tip.set(x, y + 0.17 * (1 - inOut(win(t, over, on))) + 0.26 * inOut(win(t, has, up)), z);
      else if (t < there) {
        const k = inOut(win(t, up, there));
        this.tip.set(lerp(x, BIN.x, k), lerp(y + 0.26, BIN.top + 0.13, k * k), lerp(z, BIN.z, k));
      } else if (t < ARM.landed) this.tip.set(BIN.x, BIN.top + 0.13, BIN.z);
      else {
        const k = inOut(win(t, ARM.landed, home));
        this.tip.set(lerp(BIN.x, HOME.x, k), lerp(BIN.top + 0.13, HOME.y, k) + Math.sin(k * Math.PI) * 0.05, lerp(BIN.z, HOME.z, k));
      }
      this.spin = t < up ? lerp(this.spun, across, inOut(clamp01(t / over))) : lerp(across, 0, inOut(win(t, up, there)));
      this.grip = smooth(win(t, on, has)) * (1 - smooth(win(t, there, open)));
      shut = Math.min(WIDE, arm.piece.kind.d * 0.92 + 0.007);
      if (a && arm.piece.mode === 'arm') {
        a.p.set(this.tip.x, this.tip.y - y + TOP + arm.piece.kind.h / 2, this.tip.z);
        a.q.setFromAxisAngle(Y, a.yaw + this.spin - across);
      }
    } else {
      // it waits; for a piece that may go by it makes way, and follows it with its hand
      const t = this.reduced ? 0 : this.t;
      const by = now && now.stage === 'known' && now.piece.kind.plastic && now.piece.mode === 'ride' ? THREE.MathUtils.clamp(now.piece.x - HOME.x, -0.3, 0.45) * 0.34 : 0;
      V.set(HOME.x + by + Math.sin(t * 0.7) * 0.01, HOME.y + Math.sin(t * 1.3) * 0.006 + Math.abs(by) * 0.16, HOME.z);
      if (dt > 0) this.tip.lerp(V, 1 - Math.exp(-dt * 4));
      this.spin = toward(this.spin, 0, 3, dt);
      this.grip = toward(this.grip, 0, 6, dt);
    }
    this.bones(shut);
  }

  /** two links and a hand that hangs straight down: the angles that bring the fingers to `tip` */
  private bones(shut: number) {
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
    const at = lerp(WIDE, shut, this.grip);
    kit.get('jaw_0').position.x = -at;
    kit.get('jaw_1').position.x = at;
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (this.line.level === 0) this.setLevel(USUAL);
    if (mode !== 'first') return;
    // the chart grows out of nothing, one line after another
    this.bars.forEach((b, i) => {
      b.h.snap(0);
      b.wait = 0.1 + i * 0.05;
    });
  }

  leave() {
    super.leave();
    this.line.back();
  }

  protected tick(dt: number, m: Motion) {
    const { kit, line } = this;
    if (!this.reduced) line.step(dt);
    // the belt, its rollers and its pulleys
    const moved = line.gone - this.belted;
    this.belted = line.gone;
    const crop = this.belt.uniforms.uCrop.value as THREE.Vector4;
    crop.x = (crop.x - moved / 0.24) % 1;
    for (let i = 0; i < 8; i++) kit.get(`idler_${i}`).rotation.z -= moved / 0.021;
    for (let i = 0; i < 5; i++) kit.get(`roller_${i}`).rotation.z -= moved / 0.027;
    kit.get('pulley_a').rotation.z -= moved / R;
    kit.get('pulley_b').rotation.z -= moved / R;
    this.gate = Math.max(0, this.gate - dt * 2.6);
    kit.get('gate').position.x = HX - 0.09 * smooth(Math.min(1, this.gate * 1.8));
    this.heap.step(dt);
    for (const w of this.pile) w.node.position.set(w.at.x + this.heap.value * 0.008 * Math.sin(w.k * 31), w.at.y - Math.abs(this.heap.value) * 0.012 * w.k, w.at.z);

    this.moveThings(dt, m);
    this.runArm(dt);
    this.inspect(dt);
    this.present(dt, m);
    this.keepScore(dt);
    const lever = kit.get('lever').position;
    lever.x = toward(lever.x, (line.level - 0.5) * 2 * LEVER.half, 24, Math.max(dt, 0.008));
    // the light at the end is broken by whatever passes
    kit.get('ray').visible = !line.pieces.some((p) => p.mode === 'ride' && Math.abs(p.x - END) < p.kind.l);
    const t = this.reduced ? 0 : this.now;
    kit.get('pi_led').scale.setScalar(Math.sin(t * 9) + Math.sin(t * 23.7) > -0.4 ? 1 : 0.001);
  }

  /** the camera turns to the piece that is spoken of, and lights it */
  private inspect(dt: number) {
    const { kit, line } = this;
    const { now, next } = line;
    const scanning = now?.stage === 'scan';
    const seen = now && now.piece.mode === 'ride' && now.piece.x < CAM + 0.2 ? now.piece : next.mode === 'ride' ? next : null;
    V.set(seen ? Math.max(CAM - 0.2, seen.x) : CAM, TOP + 0.02, ZB);
    this.look.lerp(V, dt > 0 ? 1 - Math.exp(-dt * 7) : 1);
    const head = kit.get('head');
    const dx = this.look.x - HEAD.x;
    const dy = this.look.y - HEAD.y;
    const dz = this.look.z - HEAD.z;
    head.rotation.order = 'YXZ';
    head.rotation.set(Math.atan2(-dy, Math.hypot(dx, dz)) - 0.12, THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.5, 0.5), 0);

    // its light: on while it looks, and a trace of it otherwise
    const lit = scanning || (this.reduced && now?.piece.x === CAM);
    this.light = toward(this.light, lit ? 1 : 0.1, 10, dt > 0 ? dt : 1);
    const k = clamp01(this.light);
    kit.uniforms('halo').uTint.value = Math.max(0, k - 0.1);
    (this.cone.material as THREE.ShaderMaterial).uniforms.uK.value = k;
    head.updateMatrix();
    const pos = this.cone.geometry.getAttribute('position') as THREE.BufferAttribute;
    V.set(0, 0, 0.2).applyMatrix4(head.matrix);
    pos.setXYZ(0, V.x, V.y, V.z);
    const { x } = this.look;
    const hw = 0.11;
    pos.setXYZ(1, x - hw, TOP + 0.003, ZB - 0.145);
    pos.setXYZ(2, x + hw, TOP + 0.003, ZB - 0.145);
    pos.setXYZ(3, x + hw, TOP + 0.003, ZB + 0.145);
    pos.setXYZ(4, x - hw, TOP + 0.003, ZB + 0.145);
    pos.needsUpdate = true;

    // a line of light runs once over the piece and the belt beside it
    const u = scanning ? clamp01(now.t / SCAN) : 0;
    const on = scanning ? smooth(win(u, 0, 0.12)) * (1 - smooth(win(u, 0.88, 1))) : 0;
    const half = scanning ? now.piece.kind.l + 0.035 : 0;
    const at = CAM + lerp(-half, half, inOut(u));
    this.ray.visible = on > 0.01;
    this.ray.position.x = at;
    (this.ray.material as THREE.ShaderMaterial).uniforms.uK.value = on;
    this.beam.uBeamK.value = on;
    if (on > 0.01) {
      kit.root.updateWorldMatrix(true, false);
      PLANE.normal.set(1, 0, 0);
      PLANE.constant = -at;
      PLANE.applyMatrix4(M.multiplyMatrices(this.ctx.camera.matrixWorldInverse, kit.root.matrixWorld));
      this.beam.uBeam.value.set(PLANE.normal.x, PLANE.normal.y, PLANE.normal.z, PLANE.constant);
    }

    // four corners round it from the moment it is known: green for plastic, white for what has to go
    const f = now && now.stage === 'known' && now.piece.mode === 'ride' && now.piece.x < END - 0.12 && !line.shown ? this.thingOf(now.piece) : null;
    if (f) this.framed = f;
    this.frameK = toward(this.frameK, f ? 1 : 0, f ? 9 : 14, dt > 0 ? dt : 1);
    this.frame.visible = this.frameK > 0.01 && !!this.framed;
    if (this.framed && this.frame.visible) {
      const { kind } = this.framed;
      const uniforms = (this.frame.material as THREE.ShaderMaterial).uniforms;
      if (f) {
        this.frame.position.set(f.p.x, TOP + 0.005, f.p.z);
        this.frame.rotation.set(-Math.PI / 2, f.yaw, 0);
        (uniforms.uInk.value as THREE.Color).set(kind.plastic ? '#2FA56C' : '#F6F6F2');
      }
      const s = 1.4 - 0.4 * this.frameK;
      this.frame.scale.set((kind.l * 2 + 0.08) * s, (kind.d * 2 + 0.08) * s, 1);
      uniforms.uK.value = this.frameK;
    }
  }

  /** the words under a piece that is held up */
  private present(dt: number, m: Motion) {
    const p = this.line.shown;
    const a = p && this.thingOf(p);
    const tag = this.tagMesh;
    if (a && p) {
      tag.position.copy(a.p).add(U.set(0, -0.19 - a.kind.h * 0.6, 0));
      tag.rotation.set(-0.12, -m.yaw - TILT, 0, 'YXZ');
    }
    const u = (tag.material as THREE.ShaderMaterial).uniforms.uFade;
    const near = a && p && p.t > 0.12;
    u.value = toward(u.value, near ? 1 : 0, near ? 12 : 20, Math.max(dt, 0.008));
    tag.visible = u.value > 0.01;
  }

  private keepScore(dt: number) {
    const { kit, line } = this;
    this.crate.step(dt);
    this.cogs.step(dt);
    const y = CRATE.y + this.crate.value;
    kit.get('crate').position.y = y;
    kit.get('springs').scale.y = Math.max(0.2, (y - 0.026) / 0.049);
    this.train.turn(this.cogs.value);
    const cog = kit.get('cog_b');
    const a = cog.rotation.z;
    const px = cog.position.x + Math.cos(a) * RACK * 0.67;
    const py = cog.position.y + Math.sin(a) * RACK * 0.67;
    const rod = kit.get('rod');
    rod.position.x = px;
    rod.position.y = py;
    rod.rotation.z = Math.atan2(px - cog.position.x, 0.66 - py);
    this.bars.forEach((b, i) => {
      b.wait -= dt;
      if (b.wait <= 0) b.h.target = line.counts[i] / FULL;
      if (this.reduced) b.h.snap(b.h.target);
      b.h.step(dt);
      kit.get(`bar_${i}`).scale.y = Math.max(0.004, b.h.value) * BARS.h;
      b.tint = toward(b.tint, i === line.line ? 1 : 0, 9, Math.max(dt, 0.008));
      kit.uniforms(`bar_${i}`).uTint.value = b.tint;
    });
    this.show();
  }

  /** the dashboard is drawn again whenever what it says has changed */
  private show() {
    const { line } = this;
    const { now } = line;
    const piece = now && now.stage !== 'scan' ? now.piece : null;
    const state = now?.stage === 'scan' ? 'scan' : line.level === 0 ? 'stopped' : 'running';
    const key = `${line.line}|${line.counts[line.line]}|${state}|${piece?.n}|${line.graph[line.graph.length - 1]}`;
    if (key === this.said || (this.drawn && this.now - this.drawn < 0.05 && this.now > this.drawn)) return;
    this.said = key;
    this.drawn = this.now;
    this.screen.draw((g, w, h) =>
      drawBoard(g, w, h, { line: line.line + 1, count: line.counts[line.line], state, piece: piece && { name: piece.kind.name, plastic: piece.kind.plastic, verdict: verdict(piece.kind) }, graph: line.graph }, this.fonts),
    );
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

const Q2 = new THREE.Quaternion();
const PLANE = new THREE.Plane();
const M = new THREE.Matrix4();
