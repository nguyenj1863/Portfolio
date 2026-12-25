import * as THREE from 'three';
import { INK, Kit, Sculpture, toward, type Look } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { GRAIN_GLSL, createInkMaterial, grainUniforms } from '../stipple/ink';
import { Cable } from '../stipple/cable';
import { SHARED } from '../shared';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { CAMERA, pieces, reading, type Piece } from './kal.line';
import { BOARD, FIELD, PLATE, SHEET, drawBoard, drawPlate, drawSheet, type Board } from './kal.screens';
import type { View } from '../camera';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Kal-Polymers: a plastics recycling factory, cut open like an architect's
 * model, and the software that connects it.
 *
 * It lies in the dark until somebody turns the main switch. The first line
 * starts, its signal runs up a cable, the dashboard wakes; then the others
 * follow one after another, the lights go on, and the small displays with
 * them. After that every line can be stopped by itself, and the dashboard
 * knows at once.
 */

// where things are (build_kal.py has the same numbers)
const LINES = 9;
const PITCH = 0.168;
const FIRST = -0.735;
const FLOOR = 0.1;
const BELT = { z0: 0.05, y0: 0.268, z1: 0.345, y1: 0.182 };
const RUN = Math.hypot(BELT.z1 - BELT.z0, BELT.y1 - BELT.y0);
const BOX = 0.392;
const BOARD_AT = { x: -0.052, y: 0.913, z: -0.02 };
const SMALL = 10;
/** the displays that belong to the inspection line's camera, and to nobody */
const VERDICT = LINES + 7;
const lineX = (i: number) => FIRST + PITCH * i;
/** it stands a little turned (rad): one looks along its roof and into it at the same time */
const TURN = -0.2;

/** m/s: how fast a belt runs */
const SPEED = 0.1;
/** when what happens once there is power (s) */
const ON = { lamp: 0.16, wire: [0.2, 0.52], first: 0.5, up: [0.62, 1.02], wake: 1.0, rest: 1.2, each: 0.085, pulse: 0.36, small: 1.55, draw: [1.75, 2.95] } as const;
/** it shows what the switch does after this long without a hand on it (s) */
const PATIENCE = 9;

/** what the lamps in the roof do to a place: they come on from the left to the right */
const LAMPS = /* glsl */ `
uniform float uHall;
vec3 lamps(vec3 c, float x) {
  float k = smoothstep(0.0, 0.7, uHall * 2.7 - (x + 0.95));
  return c * mix(vec3(0.44, 0.47, 0.52), vec3(1.05, 1.0, 0.92), k);
}
`;
/** what stands in the hall is drawn (ink) or painted (oil); copies of a line know where they stand */
const DRAWN = (x = 'at.x') => `${LAMPS}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) { hi = lamps(hi, ${x}); }`;
const COPY = 'at.x / 1.7';

const INSIDE = `${LAMPS}
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  float in_ = step(-0.8255, at.x) * step(at.x, 1.0055) * step(-0.5255, at.z);
  hi = mix(hi, lamps(hi, at.x), in_);
  lo = mix(lo, lamps(lo, at.x), in_);
}`;

const GROUND = `${LAMPS}
float box(vec2 p, vec2 c, vec2 h, float s) {
  vec2 d = abs(p - c) - h;
  return 1.0 - smoothstep(-s, s, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
}
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  float n = clamp(floor((at.x - ${FIRST.toFixed(3)}) / ${PITCH} + 0.5), 0.0, 8.0);
  vec2 p = vec2(at.x - (${FIRST.toFixed(3)} + n * ${PITCH}), at.z);
  float shade = max(box(p, vec2(0.012, -0.28), vec2(0.05, 0.19), 0.035) * 0.75, box(p, vec2(0.012, 0.2), vec2(0.045, 0.17), 0.04) * 0.55);
  shade = max(shade, box(p, vec2(0.01, ${BOX}), vec2(0.066, 0.05), 0.02) * 0.8);
  // a line nobody crosses while the machines run
  float aa = fwidth(at.z);
  float stripe = smoothstep(0.0055 + aa, 0.0055 - aa, abs(at.z - 0.466)) * step(at.x, 0.672);
  hi = mix(hi, vec3(0.86, 0.5, 0.045), stripe);
  hi *= 1.0 - 0.6 * shade;
  hi = lamps(hi, at.x);
  lo = lamps(lo, at.x);
}`;

/** people in a coat of paint: trousers, a vest with two bands, a face, a helmet */
const PEOPLE = /* glsl */ `
uniform vec3 uVest;
uniform vec3 uHat;
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  float y = at.y;
  hi = y < 0.03 ? vec3(0.055, 0.075, 0.1) : y < 0.087 ? uVest : y < 0.1145 ? vec3(0.76, 0.45, 0.235) : uHat;
  if (abs(abs(y - 0.057) - 0.0085) < 0.0026) hi = vec3(0.85, 0.86, 0.8);
  lo = hi * vec3(0.2, 0.19, 0.24);
}`;

export async function createKal(ctx: SceneContext): Promise<StageScene> {
  const s = new Kal(ctx);
  await s.build();
  return s;
}

const UP = new THREE.Vector3(0, 1, 0);
const V = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const S = new THREE.Vector3();

interface Line {
  /** it should run; it was stopped by the visitor */
  on: boolean;
  stopped: boolean;
  /** 0..1, and how far its belt has run (m) */
  speed: number;
  run: number;
  /** its display and its lamp: 0 dark .. 1 */
  lit: number;
  /** a signal on its way to the dashboard: 0 begins, 1 is there (then it is gone) */
  signal: number;
  /** the dashboard has heard from it: 0..1 */
  seen: number;
  shake: number;
}

class Kal extends Sculpture {
  private fonts!: Fonts;
  private readonly lines: Line[] = Array.from({ length: LINES }, (_, i) => ({ on: false, stopped: false, speed: 0, run: 0.013 * ((i * 5) % 9), lit: 0, signal: 2, seen: 0, shake: 0 }));
  private readonly hall = { value: 0 };
  private board!: Print;
  private readonly shown: Board = { awake: 0, lines: this.lines, drawn: 0, now: 0 };
  private dirty = true;
  /** of all displays but the dashboard: how bright, and which field of the common picture */
  private readonly lit = new Float32Array(LINES + SMALL);
  private readonly field = new Float32Array(LINES + SMALL);
  private readonly smallLit = new Float32Array(SMALL);
  private readonly runs = new Float32Array(LINES);
  /** the lines' lamps: how bright, and whether they are amber */
  private readonly lamps = Array.from({ length: LINES }, () => new THREE.Vector2());
  private readonly cables: Cable[] = [];
  private wire!: Cable;
  private wireAt = 2;
  /** there is power; the handle, 0 off .. 1 on, and the hand that turns it */
  private power = false;
  private readonly handle = new Spring(0, { frequency: 3.4, damping: 0.52 });
  private turning = false;
  private hovered = false;
  private glow = 0;
  private known = false;
  private idle = 0;
  private wind = 0;
  private readonly belt: Piece[] = Array.from({ length: 6 }, () => ({ n: 0, kind: 'plastic', at: 0, off: 0 }));
  private chips!: THREE.InstancedMesh;
  private nuts!: THREE.InstancedMesh;
  private readonly beam = { value: 0 };
  private people: { o: THREE.Object3D; y: number; yaw: number; hop: number; look: number }[] = [];
  private minute = -1;
  private sheet!: Print;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.52, el: 13.5 } : { top: 1.52, el: 12.5 };
  }

  async build() {
    const u = { uHall: this.hall };
    const cream: Look = { as: 'oil', light: ['#F6ECD6', '#F8F0DE'], dark: ['#92866D', '#A0957E'], along: 'y', span: [0.62, 0.55], strokes: 0.13, relief: 0.45, paint: INSIDE, uniforms: u };
    const terracotta: Look = { as: 'oil', light: ['#E4593A', '#DC5231'], dark: ['#6E1E0F', '#8A2C18'], second: ['#EE7455', '#E86B4B'], along: 'x', span: [0.5, 0.3], strokes: 0.3, gloss: 0.1 };
    const mustard: Look = { as: 'ink', light: ['#E5AF42', '#DDA437'], dark: ['#4C3209', '#6B4A12'], from: 0.66, to: -0.12, soft: 0.6, pale: 0.72, gloss: 0.5, edge: 0.3, scale: 1.4 };
    const kraft: Look = { as: 'oil', light: ['#CBA26C', '#C79C66'], dark: ['#4A3520', '#6B5032'], second: ['#DDB987', '#D7B07B'], along: 'x', span: [0.4, 0.22], strokes: 0.3 };
    const enamel: Look = { as: 'ink', light: ['#E9ECE8', '#F7F8F5'], dark: ['#3A423E', '#59615C'], from: 0.62, to: -0.42, soft: 0.88, pale: 0.85, gloss: 0.4, edge: 0.22, ao: 0.8, scale: 1.8, paint: DRAWN(COPY), uniforms: u };
    const looks: Record<string, Partial<Look> | string> = {
      base: { as: 'oil', light: ['#7A5138', '#8A5E42'], dark: ['#22140C', '#3A2417'], second: ['#8F6246', '#9C6E50'], along: 'x', span: [1.1, 0.42], strokes: 0.6, gloss: 0.12 },
      floor: { as: 'oil', light: ['#B4BAAF', '#C2C8BC'], dark: ['#2C322C', '#565C52'], second: ['#C2C8BD', '#CDD3C8'], along: 'x', span: [0.7, 0.4], strokes: 0.3, paint: GROUND, uniforms: u },
      walls: cream,
      room: { ...cream, along: 'x' },
      roof: { as: 'oil', light: ['#7F929B', '#8799A1'], dark: ['#1A2227', '#334048'], second: ['#93A5AD', '#9AABB2'], along: 'x', span: [0.6, 0.3], strokes: 0.4 },
      cut: terracotta,
      stripe: terracotta,
      reject: terracotta,
      tap: { ...terracotta, gloss: 0.4 },
      gate: { as: 'oil', light: ['#93A3AA', '#98A8AF'], dark: ['#232C31', '#3B474E'], along: 'x', span: [0.5, 0.25], strokes: 0.35 },
      pipes: { ...mustard, paint: DRAWN(), uniforms: u },
      line_body: enamel,
      line_feed: enamel,
      line_sides: enamel,
      switchbox: 'enamel',
      camera: 'enamel',
      case: 'enamel',
      line_box: { ...kraft, paint: INSIDE.replaceAll('at.x', '(at.x / 1.7)').replace('step(-0.5255, at.z)', '1.0'), uniforms: u },
      pallet: { as: 'oil', light: ['#A87C50', '#A87C50'], dark: ['#38230F', '#503619'], along: 'x', span: [0.4, 0.2], strokes: 0.4 },
      goods: kraft,
      handle: { as: 'ink', light: ['#E0432C', '#D93C26'], dark: ['#4D0D05', '#6B150A'], from: 0.6, to: -0.1, soft: 0.6, pale: 0.6, gloss: 0.75, edge: 0.3 },
      mark: { as: 'solid', tone: ['#FFF8EA', '#FFF8EA'], spec: 0 },
      eye: 'bead',
    };
    this.fonts = await printFonts();
    this.board = createPrint(BOARD.w, BOARD.h, this.ctx.compact() ? 0.75 : 1);
    this.sheet = createPrint(SHEET.cols * SHEET.w, SHEET.rows * SHEET.h, 1);
    this.clock();
    const plate = createPrint(PLATE.w, PLATE.h, 1);
    plate.draw((g) => drawPlate(g, this.fonts));
    this.draw();
    const kit = await Kit.load(this.ctx, 'kal', looks, (k) => this.furnish(k, plate));
    this.use(kit);
    kit.root.rotation.y = TURN;
    const own = (at: THREE.Vector3) => V.copy(at).applyAxisAngle(UP, -TURN);

    this.part(['handle', 'plate', 'switchbox'], {
      cursor: 'grab',
      liftable: true,
      hover: (on) => (this.hovered = on),
      click: () => this.flip(!this.power),
      grab: (_, p) => {
        const from = this.handle.value;
        const { px, py } = p;
        // from the left to the top: its tip goes as far up as it goes to the right, wherever one has hold of it
        const far = Math.max(90, innerHeight * 0.13);
        this.turning = this.known = true;
        return {
          move: (_h, q) => {
            this.handle.snap(clamp01(from + (q.px - px - (q.py - py)) / far));
            this.handle.target = this.handle.value;
          },
          release: () => {
            this.turning = false;
            this.flip(this.handle.value > 0.5);
          },
        };
      },
    });
    this.part(['line_body', 'line_feed', 'line_belt', 'line_sides', 'line_box'], {
      cursor: 'pointer',
      click: (at) => this.press(Math.max(0, Math.min(LINES - 1, Math.round((own(at).x - FIRST) / PITCH)))),
    });
    // whatever else one tries first: the switch shows itself
    this.part(['screen_main', 'case', 'walls', 'roof', 'silo'], { cursor: 'grab', click: () => this.power || this.nudge() });
    this.actions.push(
      { id: 'power', label: 'Turn the main switch', run: () => this.flip(!this.power) },
      { id: 'line', label: 'Stop or start line 3', run: () => this.press(2) },
    );
    this.apply();
  }

  /** what the model doesn't bring with it */
  private furnish(k: Kit, plate: Print) {
    const u = { uHall: this.hall };
    // nine lines from one
    const places = this.lines.map((_, i) => new THREE.Matrix4().makeTranslation(lineX(i), 0, 0));
    const belt = k.get('line_belt');
    belt.material = k.own(
      createInkMaterial(
        {
          ...INK.coal,
          night: true,
          from: 1.05,
          to: 0.4,
          edge: 0.2,
          baked: true,
          mapped: true,
          paint: /* glsl */ `
${LAMPS}
uniform float uRuns[${LINES}];
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  // ribs across it, so that it can be seen to move
  int i = int(clamp(floor((at.x / 1.7 - ${FIRST.toFixed(3)}) / ${PITCH} + 0.5), 0.0, 8.0));
  float s = fract((vMap.x * ${(2 * RUN + 0.0691).toFixed(4)} - uRuns[i]) / 0.034);
  float aa = fwidth(vMap.x) * ${((2 * RUN + 0.0691) / 0.034).toFixed(2)};
  lo = mix(lo, hi * 0.62, smoothstep(0.2 + aa, 0.2 - aa, abs(s - 0.5)) * (1.0 - smoothstep(0.3, 0.8, aa)));
  hi = lamps(hi, at.x / 1.7);
  lo = lamps(lo, at.x / 1.7);
}`,
        },
        { uRuns: { value: this.runs }, ...u },
      ),
    );
    const lamp = k.get('line_lamp');
    lamp.material = k.own(createLamps(this.lamps));
    for (const n of ['line_body', 'line_feed', 'line_belt', 'line_sides', 'line_box', 'line_lamp']) k.many(n, places);

    // nineteen small displays in one piece
    k.root.updateMatrixWorld(true);
    const small = [...this.lines.map((_, i) => ({ m: k.get('line_screen'), x: lineX(i) })), ...Array.from({ length: SMALL }, (_, i) => ({ m: k.get(`screen_${i}`), x: 0 }))];
    const screens = new THREE.Mesh(gather(small), k.own(createScreens(this.sheet.texture, this.lit, this.field)));
    screens.name = 'screens';
    screens.raycast = () => {};
    k.root.add(screens);
    for (const { m } of small) m.removeFromParent();
    this.lines.forEach((_, i) => (this.field[i] = FIELD.line + i));
    for (let i = 0; i < SMALL; i++) this.field[LINES + i] = FIELD.small + i;

    k.get('screen_main').material = k.own(createPicture(this.board.texture, { gloss: 0.1 }));
    k.get('plate').material = k.own(createPicture(plate.texture, { lit: 0.8 }));
    k.get('glow').material = k.own(createLight(this.hall, '#FFE0A6', '#2A2C2B', 1));
    k.get('lights').material = k.own(createLight(this.hall, '#FFE9BE', '#39464D'));
    k.get('switchlamp').material = k.own(createLight({ value: 0 }, '#3BE084', '#123321'));

    // what the machines make: white in the first hall, yellow in the second, red in the third
    const colors = ['#F1E7CE', '#EDB13B', '#E05B3C'].map((c) => new THREE.Color(c));
    const grains = createGrains(this.runs, this.hall, colors);
    k.root.add(grains);
    k.own(grains.material as THREE.ShaderMaterial);
    const solid = k.own(createSolid(this.hall));
    const chip = new THREE.CylinderGeometry(0.0165, 0.0165, 0.009, 22);
    const nut = new THREE.ExtrudeGeometry(hexagon(0.0155, 0.0075), { depth: 0.011, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 1, curveSegments: 14 });
    nut.rotateX(Math.PI / 2).translate(0, 0.0055, 0);
    this.chips = new THREE.InstancedMesh(chip, solid, this.belt.length);
    this.nuts = new THREE.InstancedMesh(nut, solid, this.belt.length);
    for (const m of [this.chips, this.nuts]) {
      m.frustumCulled = false;
      m.raycast = () => {};
      for (let i = 0; i < this.belt.length; i++) m.setColorAt(i, new THREE.Color('#AEB6B8'));
      k.root.add(m);
    }
    this.colors = colors;
    k.root.add(createBeam(this.beam));

    // the cables: from the switch to the first line, and from every line to the dashboard
    const thread = { light: ['#4C5450', '#6A726D'], dark: ['#0E110F', '#262C29'] } satisfies Pick<ConstructorParameters<typeof Cable>[0], 'light' | 'dark'>;
    this.wire = new Cable({ thick: 0.0085, length: 0.5, ...thread });
    this.wire.a.set(-0.87, 0.15, 0.32);
    this.wire.b.set(-0.8, 0.13, 0.32);
    this.wire.c.set(-0.79, 0.11, 0.1);
    this.wire.d.set(lineX(0) - 0.045, 0.18, 0);
    this.lines.forEach((_, i) => {
      const c = new Cable({ thick: 0.0042, length: 0.4, ...thread });
      const x = lineX(i);
      const to = BOARD_AT.x + (i - 4) * 0.082;
      c.a.set(x - 0.03, 0.396, -0.02);
      c.b.set(x - 0.03, 0.52, 0.03);
      c.c.set(to, 0.55, 0.0);
      c.d.set(to, 0.672, -0.012);
      this.cables.push(c);
    });
    for (const c of [this.wire, ...this.cables]) {
      k.own(c.material);
      k.root.add(c.mesh);
    }

    // people: one at the first lines, one at the last ones, one with the goods, one in the control room
    const one = k.get('person');
    const vest = ['#E8622F', '#D9C22E', '#E8622F', '#3C6E8F'];
    [
      { x: lineX(1) + PITCH / 2, y: FLOOR, z: 0.492, yaw: 2.5, look: 2.95 },
      { x: lineX(5) + PITCH / 2, y: FLOOR, z: 0.496, yaw: -0.5, look: -2.8 },
      { x: 0.93, y: FLOOR, z: 0.47, yaw: -0.9, look: -2.3 },
      { x: 0.612, y: 0.672, z: -0.2, yaw: 0.2, look: -0.25 },
    ].forEach((p, i) => {
      const m = new THREE.Mesh(one.geometry);
      m.name = `person_${i}`;
      k.dress(m, {
        as: 'oil',
        light: ['#fff', '#fff'],
        dark: ['#222', '#222'],
        along: 'y',
        span: [0.16, 0.1],
        strokes: 0.3,
        gloss: 0.12,
        paint: PEOPLE,
        uniforms: { uVest: { value: new THREE.Color(vest[i]) }, uHat: { value: new THREE.Color(i === 3 ? '#5B3A22' : '#F4F0E4') } },
      });
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.yaw;
      k.root.add(m);
      this.people.push({ o: m, y: p.y, yaw: p.yaw, hop: 0, look: p.look });
    });
    one.removeFromParent();
  }

  private colors: THREE.Color[] = [];

  /** the displays show the time it is */
  private clock() {
    const now = new Date();
    if (now.getMinutes() === this.minute) return;
    this.minute = now.getMinutes();
    this.sheet.draw((g) => drawSheet(g, this.fonts, now));
  }

  private draw() {
    this.board.draw((g) => drawBoard(g, this.shown, this.fonts));
    this.dirty = false;
  }

  /** the main switch */
  private flip(on: boolean) {
    this.known = true;
    this.idle = 0;
    this.handle.target = on ? 1 : 0;
    if (on === this.power) return;
    this.power = on;
    this.tasks.clear();
    if (this.reduced) {
      this.settle(on);
      return this.tell();
    }
    if (on) this.start();
    else this.stop();
  }

  private start() {
    const { tasks, lines, shown } = this;
    tasks.run('lamp', 0.12, (u) => this.light(u), undefined, ON.lamp);
    tasks.run('wire', ON.wire[1] - ON.wire[0], (u) => (this.wireAt = u), () => (this.wireAt = 2), ON.wire[0]);
    const send = (i: number, wait: number, long: number, there?: () => void) =>
      tasks.run(
        `signal${i}`,
        long,
        (u) => (lines[i].signal = u),
        () => {
          lines[i].signal = 2;
          there?.();
          tasks.run(`seen${i}`, 0.3, (u) => {
            lines[i].seen = easeOut(u);
            this.dirty = true;
          });
        },
        wait,
      );
    tasks.after('first', ON.first, () => this.go(0));
    send(0, ON.up[0], ON.up[1] - ON.up[0], () => {
      // the dashboard wakes: a flicker, then it is there
      tasks.run('wake', 0.34, (u) => {
        shown.awake = u < 0.2 ? u * 3 : u < 0.35 ? 0.25 : smooth(win(u, 0.35, 1)) * 0.75 + 0.25;
        this.dirty = true;
      });
      this.people.forEach((p, i) => tasks.run(`hop${i}`, 0.42, (u) => (p.hop = Math.sin(Math.PI * u) * 0.03), undefined, 0.05 + i * 0.09));
    });
    for (let i = 1; i < LINES; i++) {
      const at = ON.rest + (i - 1) * ON.each;
      tasks.after(`line${i}`, at, () => this.go(i));
      send(i, at + 0.08, ON.pulse);
    }
    for (let i = 0; i < SMALL; i++) tasks.run(`small${i}`, 0.22, (u) => (this.smallLit[i] = u < 0.3 ? 0.7 : u < 0.5 ? 0.2 : smooth(win(u, 0.5, 1))), undefined, ON.small + i * 0.07);
    tasks.run(
      'draw',
      ON.draw[1] - ON.draw[0],
      (u) => {
        shown.drawn = 0.25 * u + 0.75 * inOut(u);
        this.dirty = true;
      },
      () => this.tell(),
      ON.draw[0],
    );
  }

  private go(i: number) {
    this.lines[i].on = true;
    this.lines[i].stopped = false;
    this.lines[i].shake = 1;
  }

  private stop() {
    const { shown, lines } = this;
    const from = { awake: shown.awake, drawn: shown.drawn };
    const seen = lines.map((l) => l.seen);
    const small = [...this.smallLit];
    this.wireAt = 2;
    this.light(0);
    lines.forEach((l) => {
      l.on = l.stopped = false;
      l.signal = 2;
    });
    this.tasks.run(
      'down',
      0.7,
      (u) => {
        shown.awake = from.awake * (1 - smooth(win(u, 0.35, 0.75)));
        shown.drawn = from.drawn;
        lines.forEach((l, i) => (l.seen = seen[i] * (1 - smooth(win(u, 0.3 + i * 0.03, 0.5 + i * 0.03)))));
        small.forEach((k, i) => (this.smallLit[i] = u * 0.7 > i * 0.05 ? 0 : k));
        this.dirty = true;
      },
      () => {
        shown.drawn = 0;
        this.tell();
      },
    );
  }

  /** without motion, or before anybody has seen it: at once as it will be */
  private settle(on: boolean) {
    this.power = on;
    this.handle.snap(on ? 1 : 0);
    this.light(on ? 1 : 0);
    this.lines.forEach((l) => {
      l.on = on;
      l.stopped = false;
      l.speed = l.lit = l.seen = on ? 1 : 0;
      l.signal = 2;
      l.shake = 0;
    });
    this.hall.value = on ? 1 : 0;
    this.smallLit.fill(on ? 1 : 0);
    Object.assign(this.shown, { awake: on ? 1 : 0, drawn: on ? 1 : 0, now: on ? 1 : 0 });
    this.wireAt = 2;
    this.dirty = true;
  }

  /** a line is stopped, or runs again */
  private press(i: number) {
    if (!this.power) return this.nudge();
    const l = this.lines[i];
    // (it is still starting)
    if (this.tasks.has(`line${i}`) || (i === 0 && this.tasks.has('first'))) return;
    this.known = true;
    l.on = !l.on;
    l.stopped = !l.on;
    l.shake = 1;
    if (this.reduced) l.speed = l.on ? 1 : 0;
    else this.tasks.run(`signal${i}`, 0.3, (u) => (l.signal = u), () => ((l.signal = 2), (this.dirty = true)));
    this.dirty = true;
    const running = this.lines.filter((x) => x.on).length;
    this.ctx.say(`Line ${i + 1} ${l.on ? 'runs again' : 'has stopped'}. The dashboard says ${running} of 9 running.`);
  }

  /** there is no power yet: that is the thing to turn */
  private nudge() {
    if (!this.reduced) this.handle.kick(3.2);
  }

  private light(k: number) {
    (this.kit.get('switchlamp').material as THREE.ShaderMaterial).uniforms.uOn.value = k;
  }

  private tell() {
    this.ctx.say(this.power ? 'All nine production lines are running, and the dashboard and nineteen displays show it.' : 'The factory is switched off. Its displays are dark.');
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.idle = 0;
    this.known = false;
    this.turning = false;
    // whoever comes for the first time finds the switch off; later, and without motion, it runs
    this.settle(mode !== 'first');
    if (!this.reduced) this.clock();
    this.apply();
  }

  protected tick(dt: number) {
    const { lines, shown } = this;
    if (this.here && !this.known && !this.power && !this.reduced && dt) {
      this.idle += dt;
      if (this.idle > PATIENCE && !this.motion.held) {
        this.flip(true);
        this.known = false;
      } else if (this.idle > 2.4 && (this.idle - 2.4) % 3.4 < dt) this.nudge();
    }
    this.glow = toward(this.glow, this.hovered ? 1 : 0, 12, dt);
    if (!this.turning) this.handle.step(dt);
    let now = 0;
    for (const l of lines) {
      l.speed = toward(l.speed, l.on ? 1 : 0, l.on ? 3.2 : 4.6, dt);
      if (!this.reduced) l.run += l.speed * SPEED * dt;
      l.lit = toward(l.lit, l.on || l.stopped ? 1 : 0, 16, dt);
      l.shake = toward(l.shake, 0, 5.5, dt);
      now += l.on ? 1 : 0;
    }
    if (this.reduced) for (const l of lines) l.speed = l.lit = l.on ? 1 : l.stopped ? l.lit : 0;
    const hall = this.power ? Math.max(now / LINES, lines.some((l) => l.stopped) ? 1 : 0) : 0;
    this.hall.value = toward(this.hall.value, hall, this.power ? 3.4 : 5, dt);
    // what is made right now, as the end of the dashboard's curve
    const was = shown.now;
    shown.now = toward(was, now / LINES, 4.5, dt);
    if (Math.abs(shown.now - was) > 0.0006 && shown.drawn > 0) this.dirty = true;
    this.wind += this.hall.value * dt * 7;
    this.apply();
    if (this.dirty) this.draw();
  }

  /** everything where it is now */
  private apply() {
    const { kit, lines } = this;
    kit.get('handle').rotation.z = (1 - this.handle.value) * (Math.PI / 2) + this.glow * (this.power ? 0.05 : -0.07);
    kit.get('tap').rotation.z = -Math.PI * 2 * smooth(clamp01(this.hall.value));
    for (const i of [0, 1]) kit.get(`vent_${i}`).rotation.y = this.wind * (i ? 1 : 0.86) + i;
    const feed = kit.get('line_feed') as unknown as THREE.InstancedMesh;
    lines.forEach((l, i) => {
      this.runs[i] = l.run;
      this.lit[i] = l.lit;
      this.field[i] = (l.stopped ? FIELD.stopped : FIELD.line) + i;
      this.lamps[i].set(l.lit, l.stopped ? 1 : 0);
      // a hopper trembles while its line starts
      M.makeRotationZ(l.shake > 0.01 ? Math.sin(this.now * 62 + i) * 0.03 * l.shake : 0);
      M.setPosition(lineX(i), 0, 0);
      feed.setMatrixAt(i, M);
      this.cables[i].signal(l.signal, l.signal <= 1 ? Math.sin(Math.PI * clamp01(0.12 + l.signal * 0.8)) * 1.4 : 0);
    });
    feed.instanceMatrix.needsUpdate = true;
    this.wire.signal(this.wireAt, this.wireAt <= 1 ? 1.4 : 0);
    for (let i = 0; i < SMALL; i++) this.lit[LINES + i] = this.smallLit[i];
    this.inspect();
    this.people.forEach(({ o, y, yaw, hop, look }) => {
      o.position.y = y + hop;
      o.rotation.y = lerp(yaw, look, smooth(clamp01(this.shown.awake)));
    });
  }

  /** the last line: what lies on it, and what its camera says */
  private inspect() {
    const run = this.lines[LINES - 1].run;
    const x = lineX(LINES - 1);
    const n = pieces(run, RUN + 0.05, this.belt);
    this.belt.forEach((p, i) => {
      const on = i < n;
      const metal = p.kind === 'metal';
      const u = clamp01(p.at / RUN);
      const over = Math.max(0, p.at - RUN);
      V.set(x + (p.n % 2 ? 0.008 : -0.008), lerp(BELT.y0, BELT.y1, u) + 0.001 - over * over * 30, lerp(BELT.z0, BELT.z1, u) + over * 0.95);
      E.set(0.284 * (1 - clamp01(over * 30)), p.n * 1.9, 0);
      if (p.off > 0) {
        // blown off, over the side and into its bin
        V.x = lerp(V.x, 0.742, p.off);
        V.y = lerp(V.y, 0.135, p.off) + 0.2 * p.off * (1 - p.off);
        V.z = lerp(V.z, 0.31, p.off);
        E.set(p.off * 5, p.n * 1.9, p.off * 7);
      }
      const size = on && p.off < 0.995 && p.at > -0.02 ? 1 : 0;
      M.compose(V, Q.setFromEuler(E), S.setScalar(metal ? 0 : size));
      this.chips.setMatrixAt(i, M);
      M.compose(V, Q, S.setScalar(metal ? size : 0));
      this.nuts.setMatrixAt(i, M);
      if (!metal) this.chips.setColorAt(i, this.colors[((p.n % 3) + 3) % 3]);
    });
    this.chips.instanceMatrix.needsUpdate = this.nuts.instanceMatrix.needsUpdate = true;
    this.chips.instanceColor!.needsUpdate = true;
    const now = reading(run);
    this.field[VERDICT] = !now || !now.says ? FIELD.look : now.says === 'plastic' ? FIELD.yes : FIELD.no;
    this.beam.value = this.lines[LINES - 1].lit * (now ? (now.says === null ? 0.7 : 1) : 0.35);
  }

  shadows(pen: ShadowPen) {
    pen(-0.02, -0.02, 1.16, 0.63, TURN, 0.95, 1);
  }

  dispose() {
    super.dispose();
    for (const c of [this.wire, ...this.cables]) c.dispose();
  }
}

// ---------------------------------------------------------------------------
// materials and shapes of its own
// ---------------------------------------------------------------------------

/** many displays as one mesh; each corner knows which one it belongs to */
function gather(from: { m: THREE.Mesh; x: number }[]) {
  const at: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const id: number[] = [];
  const index: number[] = [];
  const n = new THREE.Matrix3();
  from.forEach(({ m, x }, k) => {
    const g = m.geometry;
    const [p, q, t] = ['position', 'normal', 'uv'].map((a) => g.getAttribute(a));
    const first = at.length / 3;
    n.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      at.push(V.x + x, V.y, V.z);
      V.fromBufferAttribute(q, i).applyMatrix3(n).normalize();
      nrm.push(V.x, V.y, V.z);
      uv.push(t.getX(i), t.getY(i));
      id.push(k);
    }
    for (let i = 0; i < g.index!.count; i++) index.push(first + g.index!.getX(i));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aId', new THREE.Float32BufferAttribute(id, 1));
  g.setIndex(index);
  return g;
}

const PLAIN_VERT = (own = '', set = '') => /* glsl */ `
${own}
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
void main() {
  vec3 p = position;
  vec3 n = normal;
  ${set}
  vRest = p;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNv = normalMatrix * n;
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;
const PLAIN_FRAG = /* glsl */ `
${GRAIN_GLSL}
uniform float uAppear;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
void appear() { if (uAppear < 1.0 && grainOf(vRest) > uAppear * 1.02 - 0.01) discard; }
`;

/** displays: dark glass, or a field of a common picture */
function createScreens(map: THREE.Texture, lit: Float32Array, field: Float32Array) {
  return new THREE.ShaderMaterial({
    name: 'stage:screens',
    uniforms: { ...grainUniforms(), uMap: { value: map }, uLit: { value: lit }, uField: { value: field }, uSunV: SHARED.uSunV, uAppear: { value: 1 } },
    vertexShader: PLAIN_VERT(
      `attribute float aId;
uniform float uLit[${lit.length}];
uniform float uField[${field.length}];
varying vec2 vUv;
varying float vLit;`,
      `int i = int(aId + 0.5);
  float f = uField[i];
  vUv = vec2(mod(f, ${SHEET.cols}.0) + clamp(uv.x, 0.02, 0.98), ${SHEET.rows - 1}.0 - floor(f / ${SHEET.cols}.0) + clamp(uv.y, 0.02, 0.98)) / vec2(${SHEET.cols}.0, ${SHEET.rows}.0);
  vLit = uLit[i];`,
    ),
    fragmentShader: `${PLAIN_FRAG}
uniform sampler2D uMap;
uniform vec3 uSunV;
varying vec2 vUv;
varying float vLit;
void main() {
  appear();
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  vec3 col = texture2D(uMap, vUv).rgb * vLit * (1.0 + 0.4 * vLit * (1.0 - vLit) * 4.0);
  col += vec3(0.004, 0.006, 0.005) + vec3(0.05, 0.055, 0.06) * pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += vec3(0.1) * pow(max(dot(n, normalize(uSunV + v)), 0.0), 26.0);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
  });
}

/** glass or a wall with a light behind or over it */
function createLight(on: { value: number }, lit: string, dark: string, fall = 0) {
  return new THREE.ShaderMaterial({
    name: 'stage:light',
    uniforms: { ...grainUniforms(), uOn: on, uFall: { value: fall }, uLitC: { value: new THREE.Color(lit) }, uDarkC: { value: new THREE.Color(dark) }, uAppear: { value: 1 } },
    vertexShader: PLAIN_VERT(),
    fragmentShader: `${PLAIN_FRAG}
uniform float uOn;
uniform float uFall;
uniform vec3 uLitC;
uniform vec3 uDarkC;
void main() {
  appear();
  float f = clamp(dot(normalize(vNv), normalize(-vPv)), 0.0, 1.0);
  float k = smoothstep(0.0, 1.0, uOn);
  vec3 col = mix(uDarkC * (0.55 + 0.55 * f), uLitC * (0.86 + 0.16 * f) * (1.0 - uFall * 0.62 * smoothstep(1.02, 0.7, vRest.y)), k);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
  });
}

/** the lines' lamps: dark, green, or amber when somebody has stopped it */
function createLamps(state: THREE.Vector2[]) {
  return new THREE.ShaderMaterial({
    name: 'stage:lamps',
    uniforms: { ...grainUniforms(), uState: { value: state }, uAppear: { value: 1 } },
    vertexShader: PLAIN_VERT(`uniform vec2 uState[${state.length}];\nvarying vec2 vState;`, 'vState = uState[gl_InstanceID];\n  p = (instanceMatrix * vec4(p, 1.0)).xyz;'),
    fragmentShader: `${PLAIN_FRAG}
varying vec2 vState;
void main() {
  appear();
  float f = clamp(dot(normalize(vNv), normalize(-vPv)), 0.0, 1.0);
  vec3 lit = mix(vec3(0.05, 0.75, 0.24), vec3(0.95, 0.4, 0.04), vState.y);
  vec3 col = mix(vec3(0.05, 0.075, 0.06) * (0.5 + f), lit * (0.75 + 0.45 * f) + vec3(0.6) * pow(f, 7.0), vState.x);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
  });
}

const HALL_GLSL = /* glsl */ `
${LAMPS}
uniform vec3 uSunV;
uniform vec3 uFillV;
vec3 shine(vec3 c, float x) {
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  float key = clamp((dot(n, uSunV) + 0.35) / 1.35, 0.0, 1.0);
  float lit = 0.24 + 0.78 * key + 0.12 * max(dot(n, uFillV), 0.0);
  vec3 col = lamps(c, x) * lit;
  return col + vec3(0.32) * pow(max(dot(n, normalize(uSunV + v)), 0.0), 32.0);
}
`;

/** pieces in a plain, bright colour of their own (instanceColor) */
function createSolid(hall: { value: number }) {
  return new THREE.ShaderMaterial({
    name: 'stage:pieces',
    uniforms: { ...grainUniforms(), uSunV: SHARED.uSunV, uFillV: SHARED.uFillV, uHall: hall, uAppear: { value: 1 } },
    vertexShader: PLAIN_VERT('varying vec3 vColor;', 'vColor = instanceColor;\n  p = (instanceMatrix * vec4(p, 1.0)).xyz;\n  n = mat3(instanceMatrix) * n;'),
    fragmentShader: `${PLAIN_FRAG}
varying vec3 vColor;
${HALL_GLSL}
void main() {
  appear();
  gl_FragColor = vec4(shine(vColor, vRest.x), 1.0);
  #include <colorspace_fragment>
}
`,
  });
}

/** what eight of the lines make: grains that ride down their belts, and heaps of them in the boxes */
function createGrains(runs: Float32Array, hall: { value: number }, colors: THREE.Color[]) {
  const RIDING = 26;
  const LYING = 34;
  const grain = new THREE.IcosahedronGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', grain.getAttribute('position'));
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const own: number[] = [];
  const at: number[] = [];
  for (let l = 0; l < LINES; l++) {
    // the last line carries larger things (kal.line.ts), and there are a few in its box
    const riding = l === LINES - 1 ? 0 : RIDING;
    for (let i = 0; i < riding; i++) {
      own.push(l, (i + rnd() * 0.7) / riding, 0.0085 + rnd() * 0.0025, 0);
      at.push((rnd() - 0.5) * 0.068, 0, 0);
    }
    for (let i = 0; i < LYING; i++) {
      const [cx, cz] = [(((i % 7) + 0.5 + rnd() * 0.5 - 0.25) / 7 - 0.5) * 0.116, ((Math.floor(i / 7) + 0.5 + rnd() * 0.4 - 0.2) / 5 - 0.5) * 0.082];
      own.push(l, rnd(), 0.0105 + rnd() * 0.002, 1);
      at.push(cx, FLOOR + 0.054 + 0.012 * Math.max(0, 1 - (cx / 0.06) ** 2) * Math.max(0, 1 - (cz / 0.045) ** 2) + rnd() * 0.005, BOX + cz);
    }
  }
  g.setAttribute('aOwn', new THREE.InstancedBufferAttribute(new Float32Array(own), 4));
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
  g.instanceCount = own.length / 4;
  const material = new THREE.ShaderMaterial({
    name: 'stage:grains',
    uniforms: { ...grainUniforms(), uSunV: SHARED.uSunV, uFillV: SHARED.uFillV, uHall: hall, uRuns: { value: runs }, uColors: { value: colors }, uAppear: { value: 1 } },
    vertexShader: PLAIN_VERT(
      `attribute vec4 aOwn;
attribute vec3 aAt;
uniform float uRuns[${LINES}];
uniform vec3 uColors[3];
varying vec3 vColor;`,
      `int l = int(aOwn.x + 0.5);
  n = position;
  vec3 q = aAt;
  float size = aOwn.z;
  if (aOwn.w < 0.5) {
    // it comes out under the hood, rides down and drops into the box
    const float WAY = ${(RUN + 0.07).toFixed(4)};
    float s = fract(aOwn.y + uRuns[l] / WAY) * WAY - 0.03;
    float over = max(0.0, s - ${RUN.toFixed(4)});
    float u = clamp(s / ${RUN.toFixed(4)}, -0.1, 1.0);
    q.y = mix(${BELT.y0}, ${BELT.y1}, u) + size - over * over * 22.0;
    q.z = mix(${BELT.z0}, ${BELT.z1}, u) + over * 1.1;
    q.x *= 1.0 - 0.1 * over;
    size *= smoothstep(-0.03, -0.018, s);
  }
  p = q + n * size;
  p.x += ${FIRST.toFixed(3)} + ${PITCH} * aOwn.x;
  vColor = uColors[l / 3] * (0.9 + 0.2 * fract(aOwn.y * 7.0));`,
    ),
    fragmentShader: `${PLAIN_FRAG}
varying vec3 vColor;
${HALL_GLSL}
void main() {
  appear();
  gl_FragColor = vec4(shine(vColor, vRest.x), 1.0);
  #include <colorspace_fragment>
}
`,
  });
  const m = new THREE.Mesh(g, material);
  m.name = 'grains';
  m.frustumCulled = false;
  m.raycast = () => {};
  return m;
}

function hexagon(r: number, hole: number) {
  const s = new THREE.Shape(Array.from({ length: 6 }, (_, i) => new THREE.Vector2(r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3))));
  s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true));
  return s;
}

/** the light the camera looks by */
function createBeam(k: { value: number }) {
  const u = CAMERA / RUN;
  const [y, z] = [lerp(BELT.y0, BELT.y1, u), lerp(BELT.z0, BELT.z1, u)];
  const h = 0.3 - y;
  const g = new THREE.CylinderGeometry(0.012, 0.032, h, 24, 1, true).translate(0, y + h / 2, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { uK: k },
    vertexShader: 'varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
uniform float uK;
varying float vY;
void main() {
  gl_FragColor = vec4(vec3(0.2, 0.85, 0.42), uK * mix(0.1, 0.34, vY));
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const o = new THREE.Mesh(g, m);
  o.position.set(lineX(LINES - 1), 0, z);
  o.renderOrder = 8;
  o.raycast = () => {};
  return o;
}
