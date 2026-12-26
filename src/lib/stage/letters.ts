import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from './shared';
import { ENV } from './palette';
import { clearance, narrowed, outside, tuck, type Outline } from './kern.ts';
import { titleOf } from './titles.ts';
import { Rail, type Spot } from './rail.ts';
import { Body, Shape, Sheet, overlap, surround } from './sheet.ts';
import { Lean } from './lean.ts';
import { PLATE } from './platform';
import { FLOOR } from './space.ts';

/**
 * A title made of solid letters that stand in a circle round the plate.
 *
 * The titles of all entries share that circle: as the visitor travels, the
 * stage turns it (`turn`), one title goes round to the left while the next one
 * comes round from the right. Out at the sides a letter sinks into the plate
 * or rises out of it, by nothing but where on the circle it is, so a journey
 * can be stopped or turned round at any moment.
 *
 * Every letter is an object of its own and does two things, which have nothing
 * to do with each other:
 *
 * - The pointer is on it: it tilts where it stands, on the edge of its foot,
 *   the way the pointer pushes it. Only the letter that is under the pointer
 *   does this, and it comes upright again once the pointer has gone. It never
 *   leaves its spot.
 * - The visitor presses and drags it: it comes along, hanging from the point
 *   it was taken by. Let go, it falls, lands and stays where it lands
 *   (sheet.ts), next to or on top of the others. Any number of them may lie
 *   about.
 *
 * Letters that nobody touches do nothing at all. The title is whole again when
 * the visitor travels on (`gather`), or asks for it (`tidy`).
 */

export interface GlyphSet {
  geo: Map<string, THREE.BufferGeometry>;
  advance: Map<string, number>;
  outline: Map<string, Outline>;
  hull: Map<string, number[]>;
}

export function glyphsFrom(root: THREE.Object3D): GlyphSet {
  const set: GlyphSet = { geo: new Map(), advance: new Map(), outline: new Map(), hull: new Map() };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.name.startsWith('G_')) return;
    const { char, advance, hull } = m.userData as { char: string; advance: number; hull: number[] };
    set.geo.set(char, m.geometry);
    set.advance.set(char, advance);
    set.outline.set(char, m.userData as unknown as Outline);
    set.hull.set(char, hull);
  });
  return set;
}

// ---------------------------------------------------------------------------
// how a letter looks
// ---------------------------------------------------------------------------

/** depth of the letters (cap heights): build_letters.py */
const DEPTH = 0.34;
const VERT = /* glsl */ `
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPv;
/** along its depth (0 back, 1 front), and where that is, seen from the middle of the plate's face (m) */
varying float vDeep;
varying vec3 vAt;
void main() {
  vNv = normalize(normalMatrix * normal);
  vNo = normal;
  vDeep = clamp(position.z / ${DEPTH} + 0.5, 0.0, 1.0);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vAt = world.xyz;
  vec4 mv = viewMatrix * world;
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uFaceD;
uniform vec3 uFaceL;
uniform vec3 uSideD;
uniform vec3 uSideL;
uniform vec3 uKeyV;
uniform vec3 uFillV;
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPv;
varying float vDeep;
varying vec3 vAt;
void main() {
  // what has sunk into the plate is gone; it would show again under its edge
  if (vAt.y < -0.008 && length(vAt.xz) < ${PLATE.radius.toFixed(3)}) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  float key = max(dot(n, uKeyV), 0.0);
  float fill = max(dot(n, uFillV), 0.0);
  // the face is lit evenly and keeps its colour; the light models the sides: the tops
  // and the left ones are bright, the right ones stand in their own shade
  float front = smoothstep(0.86, 0.985, abs(vNo.z));
  vec3 face = mix(uFaceD, uFaceL, th) * (0.97 + 0.04 * key);
  float shape = 0.15 + 1.05 * key + 0.12 * fill;
  // darker toward the back, and where they stand on the platform
  shape *= mix(0.55, 1.0, vDeep);
  shape *= 1.0 - 0.42 * exp(-max(vAt.y, 0.0) / 0.045);
  vec3 side = mix(uSideD, uSideL, th) * shape;
  // the rounded edge of the face catches the light (the one at the back is never seen for itself)
  float edge = smoothstep(0.16, 0.45, vNo.z) * (1.0 - front);
  vec3 h = normalize(uKeyV + v);
  float glint = pow(max(dot(n, h), 0.0), 22.0);
  vec3 col = mix(side, face, front);
  col += edge * glint * mix(0.08, 0.3, th);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function createLetterMaterial() {
  const c = (hex: string) => ({ value: new THREE.Color(hex) });
  return new THREE.ShaderMaterial({
    name: 'stage:letter',
    uniforms: {
      ...envUniforms(),
      uFaceD: c(ENV.dark.letter),
      uFaceL: c(ENV.light.letter),
      uSideD: c(ENV.dark.letterSide),
      uSideL: c(ENV.light.letterSide),
      uKeyV: SHARED.uKeyV,
      uFillV: SHARED.uFillV,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}

// ---------------------------------------------------------------------------
// the title
// ---------------------------------------------------------------------------

/**
 * home: on its spot. held: in the visitor's hand. loose: let go, wherever it
 * is now. back: on its way to its spot.
 */
type Mode = 'home' | 'held' | 'loose' | 'back';

export interface Letter {
  i: number;
  ch: string;
  group: THREE.Group;
  mesh: THREE.Mesh;
  /** the letter upright on its spot, for the pointer: a letter that tilts away from it is still under it */
  spot: THREE.Mesh;
  mode: Mode;
  /** its spot along the rail (the middle of its ink), and half of its width */
  s: number;
  hw: number;
  /** its body in the sheet, and where the middle of that is in the letter (from the middle of the ink, from the foot) */
  body: Body;
  ox: number;
  oy: number;
  /** the edges of its foot, from the middle of the ink */
  foot: [number, number];
  /** as far as it may tilt to the left and to the right before it would touch its neighbour (rad) */
  room: [number, number];
  /** the tilt */
  tilt: Lean;
  /** where the middle of its foot was drawn last, in the sheet, and how it was turned */
  now: { s: number; y: number; a: number };
  /** how far it has sunk into the plate: 0 it stands on it, 1 nothing of it is left */
  sunk: number;
  /** how far it is in front of the row (m), and where it is on its way to */
  front: number;
  frontV: number;
  /** a letter in the hand gives a little: turned and leaning by how it is moved (rad) */
  sway: number;
  /** its way home: from where, for how long it has been going, and how long it takes (s) */
  from: { s: number; y: number; a: number; front: number };
  since: number;
  time: number;
}

export interface WordLayout {
  /** the radius of the circle the letters stand on, and of the plate (m) */
  ring: number;
  radius: number;
  /** letters are never taller than this share of what their title asks for (narrow screens) */
  scale: number;
}

/** a title goes this far round to either side at most (rad): its last letters still face the viewer */
const MOST = 0.85;
/** and this far out a letter begins to sink into the plate, and is gone (rad) */
const SINK = 1.02;
const SUNK = 1.62;
/** m: a letter in the hand passes in front of the others */
const FRONT = 0.15;
/** in the row, and in front of it */
const ROW = 1;
const AHEAD = 2;
/** a letter that is put down this close to its spot (m, rad) goes back into it */
const NEAR = 0.07;
const NEAR_TURN = 0.3;
/** seconds a letter needs to go home, and how much later the next one starts; and when the visitor travels on */
const HOME = 0.52;
const AFTER = 0.03;
const HURRY = 0.2;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const V = new THREE.Vector3();
const O = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const RAY = new THREE.Raycaster();
const INV = new THREE.Matrix4();
const HITS: THREE.Intersection[] = [];
const SPOT: Spot = { x: 0, z: 0, yaw: 0 };
const TAU = Math.PI * 2;
const ease = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

export class Word {
  readonly group = new THREE.Group();
  readonly letters: Letter[] = [];
  readonly sheet = new Sheet();
  /** height of the letters in the current layout, and how large that makes them in each direction */
  cap = 0.3;
  private readonly size = new THREE.Vector3(0.3, 0.3, 0.3);
  /** how far round the circle the title is from its place in front (rad) */
  angle = 0;
  private rail!: Rail;
  private readonly material: THREE.ShaderMaterial;
  private bounds = { left: -2.6, right: 2.6, top: 1.9 };
  /** how high the ground is at a place along the row */
  private floor: (s: number) => number = () => 0;
  private hovered: Letter | null = null;
  /** a letter has been carried off, or brought back */
  onStray: ((stray: boolean) => void) | null = null;
  private stray = false;

  constructor(
    readonly text: string,
    private readonly glyphs: GlyphSet,
    layout: WordLayout,
  ) {
    this.group.name = `word:${text}`;
    this.material = createLetterMaterial();
    for (const ch of [...text.toUpperCase()]) {
      const g = glyphs.geo.get(ch);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, this.material);
      mesh.name = `letter:${ch}`;
      const group = new THREE.Group();
      group.add(mesh);
      this.group.add(group);
      const spot = new THREE.Mesh(g, this.material);
      spot.matrixAutoUpdate = spot.matrixWorldAutoUpdate = false;
      const i = this.letters.length;
      this.letters.push({
        i, ch, group, mesh, spot, mode: 'home', s: 0, hw: 0.1, body: null!, ox: 0, oy: 0, foot: [0, 0], room: [0.1, 0.1],
        tilt: new Lean(), now: { s: 0, y: 0, a: 0 }, sunk: 0, front: 0, frontV: 0, sway: 0, from: { s: 0, y: 0, a: 0, front: 0 }, since: 0, time: HOME,
      });
    }
    this.sheet.onKnock = (hit, _by, speed, x) => {
      // a letter that stands in the row feels it when another one lands on it, and stays
      const l = hit.owner as Letter | null;
      if (l?.mode === 'home') l.tilt.v += Math.max(-1, Math.min(1, (l.s - x) / l.hw)) * Math.min(1.1, speed * 0.4);
    };
    this.place(layout);
  }

  /** set the title for this plate; whatever was loose is home at once */
  place({ ring, radius, scale }: WordLayout) {
    const set = titleOf(this.text);
    const chars = [...this.text.toUpperCase()].filter((c) => c === ' ' || this.glyphs.geo.has(c));
    const space = set.space ?? 0.36;
    const cut = set.wide ?? 1;
    const wide = (c: string) => (c === ' ' ? space : this.glyphs.advance.get(c)! * cut);
    const outlines = new Map([...new Set(chars)].map((c) => [c, narrowed(this.glyphs.outline.get(c), cut)]));
    const out = (c: string) => outlines.get(c)!;
    // open shapes stand closer to their neighbour (kern.ts)
    const gaps = chars.map((c, i) => {
      const next = chars[i + 1];
      return next === undefined || c === ' ' || next === ' ' ? 0 : set.track - tuck(out(c), out(next));
    });
    let width = 0;
    chars.forEach((c, i) => (width += wide(c) + gaps[i]));
    const cap = Math.min(set.cap * scale, (2 * MOST * ring) / width);
    this.cap = cap;
    this.size.set(cap * cut, cap, cap * (set.deep ?? 1));
    this.rail = new Rail({ front: ring, bend: ring, width: width * cap }, radius);
    let at = -width / 2;
    let n = 0;
    chars.forEach((c, i) => {
      const w = wide(c);
      if (c !== ' ') {
        const l = this.letters[n];
        const hull = this.glyphs.hull.get(c)!.map((v, k) => (k % 2 ? v : v * cut));
        const shape = new Shape(hull, cap);
        l.hw = (w / 2) * cap;
        l.s = (at + w / 2) * cap;
        l.ox = shape.cx - l.hw;
        l.oy = shape.cy;
        // what it stands on (a hyphen stands on nothing: its ends will do)
        const low = hull.some((v, k) => k % 2 === 1 && v < 0.03) ? 0.03 : Infinity;
        const feet = hull.filter((_, k) => k % 2 === 0 && hull[k + 1] < low).map((x) => (x - w / 2) * cap);
        l.foot = [Math.min(...feet), Math.max(...feet)];
        l.body = new Body(shape, l);
        // a narrow letter tips further than a wide one
        l.tilt.most = 0.1 + 0.05 * Math.max(0, Math.min(1, (0.62 - w) / 0.33));
        l.mesh.scale.copy(this.size);
        l.mesh.position.set(-l.hw, 0, 0);
        const prev = i ? chars[i - 1] : ' ';
        const next = chars[i + 1] ?? ' ';
        l.room = [
          prev === ' ' ? 0.2 : clearance(out(prev).right, out(c).left, gaps[i - 1], w, l.foot[0] / cap),
          next === ' ' ? 0.2 : clearance(out(next).left, out(c).right, gaps[i], w, -l.foot[1] / cap),
        ];
        n++;
      }
      at += w + gaps[i];
    });
    const { sheet } = this;
    sheet.bodies.length = 0;
    for (const l of this.letters) sheet.bodies.push(l.body);
    this.ground();
    this.reset();
  }

  /** how far letters may be taken: along the row to either side, and up (m) */
  fence(left: number, right: number, top: number) {
    this.bounds = { left, right, top };
    this.ground();
  }

  /** how far the face of a letter in the hand is in front of the title's line (m) */
  get reach() {
    return FRONT + (DEPTH / 2) * this.size.z;
  }

  /** a point of the title's line (m from its middle), in the plate's own frame while the title is in front */
  spot(s: number, out?: Spot) {
    return this.rail.at(s, out);
  }

  /** the place on that line for which `f` is 0; f rises along it */
  find(f: (s: number) => number) {
    return this.rail.find(f);
  }

  /** the plate, the floor of the room beside it, and the limits of what the visitor can see */
  private ground() {
    const { sheet } = this;
    const { fixed, within, at } = surround(this.bounds, this.rail.rim, FLOOR, 2 * Math.max(...this.letters.map((l) => l.body.shape.reach)));
    for (const b of fixed) b.layers = ROW | AHEAD;
    sheet.fixed.splice(0, Infinity, ...fixed);
    sheet.within = within;
    this.floor = at;
    // in another window there may be no floor any more where one lies
    for (const { mode, body: b } of this.letters) if (mode === 'loose' && b.low < at(b.x)) b.put(b.x, b.y + at(b.x) - b.low, b.a).still();
    sheet.wake();
  }

  // --- the pointer ---------------------------------------------------------

  /**
   * The letter a ray meets first, and where; the ray is in the room. One that
   * goes through the hole of an O or between the arms of a U means that letter
   * as well, and so does one that passes it within `reach` (cap heights).
   */
  pick(ray: THREE.Ray, reach = 0): { letter: Letter; point: THREE.Vector3; distance: number } | null {
    RAY.ray.copy(ray);
    let best: { letter: Letter; point: THREE.Vector3; distance: number } | null = null;
    const there = this.letters.filter((l) => l.group.visible);
    for (const l of there) {
      HITS.length = 0;
      if (l.mode === 'home') l.spot.raycast(RAY, HITS);
      l.mesh.raycast(RAY, HITS);
      for (const h of HITS) if (!best || h.distance < best.distance) best = { letter: l, point: h.point.clone(), distance: h.distance };
    }
    if (best) return best;
    let least = Infinity;
    for (const l of there) {
      const at = (l.mode === 'home' ? l.spot : l.mesh).matrixWorld;
      const { origin, direction } = RAY.ray.copy(ray).applyMatrix4(INV.copy(at).invert());
      const k = (DEPTH / 2 - origin.z) / direction.z;
      if (!(k > 0)) continue;
      RAY.ray.at(k, V);
      const off = outside(this.glyphs.hull.get(l.ch)!, V.x, V.y);
      if (off > reach || off >= least) continue;
      least = off;
      const point = V.clone().applyMatrix4(at);
      best = { letter: l, point, distance: point.distanceTo(ray.origin) };
    }
    return best;
  }

  /**
   * The pointer passes over a letter (or over none). `way` is how far it has
   * moved sideways since it was last asked (CSS px), so a letter knows which
   * way it is pushed; `at` is where it touches it.
   */
  touch(l: Letter | null, at: THREE.Vector3 | null, way: number) {
    if (l && at) this.lean(l, at, way, l !== this.hovered);
    this.hovered = l;
  }

  /** the same for one letter that something else than the pointer touches (guide.ts); it counts for a moment */
  lean(l: Letter, at: THREE.Vector3, way: number, first = false) {
    if (l.mode !== 'home' && l.mode !== 'loose') return;
    V.copy(at);
    this.group.worldToLocal(V);
    const spot = this.rail.at(l.mode === 'home' ? l.s : l.body.x, SPOT);
    const u = ((V.x - spot.x) * Math.cos(spot.yaw) - (V.z - spot.z) * Math.sin(spot.yaw)) / l.hw;
    l.tilt.touch(u, V.y / this.cap, way, first);
  }

  /** a point in the plane of a letter's face as it stands on its spot: across from the middle of its ink and up from its foot (m), in the room */
  front(l: Letter, u: number, v: number, out: THREE.Vector3) {
    const { x, z, yaw } = this.rail.at(l.s, SPOT);
    const d = (DEPTH / 2) * this.size.z;
    out.set(x + Math.cos(yaw) * u + Math.sin(yaw) * d, v, z - Math.sin(yaw) * u + Math.cos(yaw) * d);
    return this.group.localToWorld(out);
  }

  /** take a letter by a point of it (in the room); null: it can't be taken now */
  grab(l: Letter, at: THREE.Vector3) {
    const b = l.body;
    if (l.mode === 'home' || l.mode === 'back') {
      const { s, y, a } = l.now;
      const c = Math.cos(a);
      const d = Math.sin(a);
      b.put(s + c * l.ox - d * l.oy, y + d * l.ox + c * l.oy, a);
    }
    b.free().still();
    b.layers = AHEAD;
    l.mode = 'held';
    const p = this.flat(at, l);
    const c = Math.cos(-b.a);
    const d = Math.sin(-b.a);
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    this.sheet.hold = { body: b, lx: c * dx - d * dy, ly: d * dx + c * dy, x: p.x, y: p.y };
    this.sheet.wake();
  }

  /** the hand is here now: a ray from the eye through it (in the room) */
  carry(l: Letter, ray: THREE.Ray) {
    const { hold } = this.sheet;
    if (hold?.body !== l.body) return;
    const { rail, bounds } = this;
    O.copy(ray.origin);
    V.copy(ray.direction);
    this.group.worldToLocal(O);
    V.transformDirection(Q_INV.copy(this.group.matrixWorld).invert());
    // the place on the rail that is behind the pointer: how far its line of sight passes to the right of it
    const side = (s: number) => {
      const p = rail.at(s, SPOT);
      const x = p.x + Math.sin(p.yaw) * l.front;
      const z = p.z + Math.cos(p.yaw) * l.front;
      return (x - O.x) * V.z - (z - O.z) * V.x;
    };
    // (seen from in front, V.z is negative: the sign turns round)
    const s = rail.find((u) => -side(u));
    const p = rail.at(s, SPOT);
    const x = p.x + Math.sin(p.yaw) * l.front;
    const z = p.z + Math.cos(p.yaw) * l.front;
    const t = ((x - O.x) * V.x + (z - O.z) * V.z) / (V.x * V.x + V.z * V.z);
    const y = O.y + V.y * t;
    // the way it hangs from the hand, all of it stays between the walls and under the top
    const { a, x: cx, y: cy, wx, wy } = l.body;
    const hx = cx + Math.cos(a) * hold.lx - Math.sin(a) * hold.ly;
    const hy = cy + Math.sin(a) * hold.lx + Math.cos(a) * hold.ly;
    let [lo, hi, high] = [Infinity, -Infinity, -Infinity];
    for (const v of wx) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (const v of wy) high = Math.max(high, v);
    hold.x = Math.max(bounds.left + hx - lo, Math.min(bounds.right - (hi - hx), s));
    hold.y = Math.max(this.floor(hold.x) + 0.02, Math.min(bounds.top - (high - hy), y));
  }

  /** let go: it keeps the speed it has */
  release(l: Letter) {
    if (l.mode !== 'held') return;
    this.sheet.hold = null;
    const b = l.body;
    // put down on its own spot it stands there again
    const a = b.a - Math.round(b.a / TAU) * TAU;
    if (Math.abs(b.x - l.ox - l.s) < NEAR && Math.abs(b.y - l.oy) < NEAR && Math.abs(a) < NEAR_TURN && Math.hypot(b.vx, b.vy) < 0.8) {
      this.goHome(l, 0);
      return;
    }
    l.mode = 'loose';
    // a hand moves faster than anything here should fly
    const k = Math.min(1, 3.4 / Math.max(1e-6, Math.hypot(b.vx, b.vy)));
    b.vx *= k;
    b.vy *= k;
    b.w = Math.max(-9, Math.min(9, b.w));
    this.settleIn(l);
    this.sheet.wake();
    this.tell();
  }

  /** let go of one that isn't meant to stay where it is: it goes back to its spot */
  bring(l: Letter) {
    if (l.mode !== 'held' && l.mode !== 'loose') return;
    if (this.sheet.hold?.body === l.body) this.sheet.hold = null;
    this.goHome(l, 0);
    this.sheet.wake();
    this.tell();
  }

  /** a loose letter belongs to the row again as soon as nothing of the row is behind it */
  private settleIn(l: Letter) {
    const clear = this.letters.every((o) => o === l || o.mode === 'held' || o.mode === 'back' || !(o.body.layers & ROW) || overlap(l.body, o.body) < 0.002);
    l.body.layers = clear ? ROW : AHEAD;
  }

  // --- the whole title -----------------------------------------------------

  /** is anything off its spot? */
  get busy() {
    return this.letters.some((l) => l.mode !== 'home');
  }

  private tell() {
    const stray = this.letters.some((l) => l.mode === 'loose');
    if (stray === this.stray) return;
    this.stray = stray;
    this.onStray?.(stray);
  }

  /** everybody back to their spots */
  tidy() {
    let n = 0;
    for (const l of this.letters) if (l.mode === 'loose' || l.mode === 'held') this.goHome(l, n++ * AFTER);
    this.sheet.hold = null;
    this.sheet.wake();
    this.tell();
  }

  /** the visitor travels on: all of them hurry home, and take their part in the title's way round */
  gather() {
    for (const l of this.letters) if (l.mode !== 'home') this.goHome(l, 0, HURRY);
    this.sheet.hold = null;
    this.sheet.wake();
    this.tell();
  }

  private goHome(l: Letter, delay: number, time = HOME) {
    const b = l.body;
    // (one that is on its way already goes on from where it is)
    if (l.mode === 'back') b.put(l.now.s + Math.cos(l.now.a) * l.ox - Math.sin(l.now.a) * l.oy, l.now.y + Math.sin(l.now.a) * l.ox + Math.cos(l.now.a) * l.oy, l.now.a);
    b.free(false).still();
    b.layers = 0;
    l.mode = 'back';
    l.since = -delay;
    l.time = time;
    l.from = { s: b.x - Math.cos(b.a) * l.ox + Math.sin(b.a) * l.oy, y: b.y - Math.sin(b.a) * l.ox - Math.cos(b.a) * l.oy, a: b.a - Math.round(b.a / TAU) * TAU, front: l.front };
  }

  /** everything is on its spot, at once */
  reset() {
    this.sheet.hold = null;
    this.hovered = null;
    for (const l of this.letters) this.home(l);
    this.sheet.wake();
    this.draw();
    this.tell();
  }

  private home(l: Letter) {
    l.mode = 'home';
    l.tilt.still();
    l.front = l.frontV = l.sway = l.since = 0;
    l.body.free(false).still().put(l.s + l.ox, l.oy, 0);
    l.body.layers = ROW;
  }

  // --- the frame -----------------------------------------------------------

  /** the circle has carried the title this far from its place in front (rad, to the right) */
  turn(angle: number) {
    this.angle = angle;
    this.group.rotation.y = angle;
    for (const l of this.letters) l.sunk = ease(clamp01((Math.abs(angle + l.s / this.rail.size.bend) - SINK) / (SUNK - SINK)));
    this.group.visible = this.letters.some((l) => l.sunk < 1);
    this.group.updateWorldMatrix(true, false);
  }

  /** `sway`: how hard the circle speeds up under the letters (m/s²), which they hardly notice */
  update(dt: number, sway: number) {
    if (dt <= 0) return;
    this.sheet.update(dt);
    for (const l of this.letters) {
      l.tilt.update(dt, l.mode === 'home' ? l.room : null, l.mode === 'home' ? sway : 0, l === this.hovered);
      if (l.mode === 'back') {
        l.since += dt;
        if (l.since >= l.time) this.home(l);
      }
      // out of the row while it is carried, and back into it when there is room
      const to = l.mode === 'held' || (l.mode === 'loose' && l.body.layers === AHEAD) ? FRONT : 0;
      if (l.mode !== 'back' && (l.front !== to || l.frontV)) {
        const w = TAU * 2.6;
        const e = Math.exp(-w * dt);
        const x = l.front - to;
        const c = l.frontV + w * x;
        l.front = to + (x + c * dt) * e;
        l.frontV = (l.frontV - w * c * dt) * e;
        if (Math.abs(l.front - to) < 2e-4 && Math.abs(l.frontV) < 1e-3) {
          l.front = to;
          l.frontV = 0;
        }
      }
      const carried = l.mode === 'held' ? Math.max(-0.26, Math.min(0.26, l.body.vx * 0.11)) : 0;
      l.sway += (carried - l.sway) * (1 - Math.exp(-dt * 9));
      if (l.mode !== 'loose') continue;
      if (l.body.layers === AHEAD && l.body.quiet > 0.1) this.settleIn(l);
      // the others leave it no place there: it goes back to its own
      if (l.body.quiet > 0.25 && Math.abs(this.sheet.beyond(l.body)) > 0.03) {
        this.goHome(l, 0);
        this.sheet.wake();
        this.tell();
      }
    }
    this.draw();
  }

  /** put the meshes where their letters are */
  private draw() {
    const { rail, cap } = this;
    const hz = (DEPTH / 2) * this.size.z;
    for (const l of this.letters) {
      const g = l.group;
      g.visible = l.sunk < 1;
      if (!g.visible) continue;
      const { tilt } = l;
      let s = l.s;
      let y = 0;
      let a = 0;
      let front = l.front;
      if (l.mode === 'back') {
        const k = ease(clamp01(l.since / l.time));
        s = l.from.s + (l.s - l.from.s) * k;
        // over whatever stands between
        y = l.from.y * (1 - k) + Math.sin(Math.PI * k) * Math.min(0.2, 0.05 + Math.abs(l.from.s - l.s) * 0.12);
        a = l.from.a * (1 - k);
        front = l.from.front * (1 - k) + Math.sin(Math.PI * k) * 0.05;
      } else if (l.mode !== 'home') {
        const b = l.body;
        const c = Math.cos(b.a);
        const d = Math.sin(b.a);
        s = b.x - c * l.ox + d * l.oy;
        y = b.y - d * l.ox - c * l.oy;
        a = b.a;
      }
      Object.assign(l.now, { s, y, a });
      const p = rail.at(s, SPOT);
      // (what has sunk below the plate is hidden by it)
      g.position.set(p.x + Math.sin(p.yaw) * front, y - l.sunk * cap * 1.06, p.z + Math.cos(p.yaw) * front);
      Q.setFromAxisAngle(Y, p.yaw + l.sway);
      if (l.mode === 'home') {
        // round the edge of its foot: to the side, then back or forward, then a little about itself
        const r = -tilt.a;
        const px = r > 0 ? l.foot[0] : l.foot[1];
        const f = -tilt.f;
        const pz = f < 0 ? -hz : hz;
        V.set(-px, 0, 0).applyAxisAngle(Z, r);
        V.x += px;
        Object.assign(l.now, { s: l.s + V.x, y: V.y, a: r });
        V.z -= pz;
        V.applyAxisAngle(X, f);
        V.z += pz;
        V.applyAxisAngle(Y, tilt.t);
        g.position.add(V.applyQuaternion(Q));
        Q.multiply(Q2.setFromAxisAngle(Y, tilt.t)).multiply(Q2.setFromAxisAngle(X, f)).multiply(Q2.setFromAxisAngle(Z, r));
      } else {
        // a letter that lies about gives a little under the pointer too
        Q.multiply(Q2.setFromAxisAngle(X, -tilt.f)).multiply(Q2.setFromAxisAngle(Y, tilt.t)).multiply(Q2.setFromAxisAngle(Z, a));
      }
      g.quaternion.copy(Q);
      if (l.mode === 'home') {
        // the letter upright on its spot, for the pointer
        const q = rail.at(l.s, SPOT);
        V.set(-l.hw, 0, 0).applyAxisAngle(Y, q.yaw);
        l.spot.matrix.compose(O.set(q.x + V.x, 0, q.z + V.z), Q2.setFromAxisAngle(Y, q.yaw), this.size);
        l.spot.matrixWorld.multiplyMatrices(this.group.matrixWorld, l.spot.matrix);
      }
    }
  }

  /** a point of the room in the sheet, at a letter's depth */
  private flat(at: THREE.Vector3, l: Letter) {
    V.copy(at);
    this.group.worldToLocal(V);
    const near = this.rail.at(l.body.x, SPOT);
    return { x: l.body.x + (V.x - near.x) * Math.cos(near.yaw) - (V.z - near.z) * Math.sin(near.yaw), y: V.y };
  }

  /** what a letter covers of the ground, for its shadow: where, half of its width, and how high above the ground it is */
  footprint(l: Letter, out: { x: number; z: number; yaw: number; w: number; high: number; floor: boolean }) {
    if (l.mode === 'home') {
      const p = this.rail.at(l.s, SPOT);
      out.x = p.x;
      out.z = p.z;
      out.yaw = p.yaw;
      out.w = l.hw;
      out.high = 0;
      out.floor = false;
      return out;
    }
    const b = l.body;
    const p = this.rail.at(b.x, SPOT);
    out.x = p.x + Math.sin(p.yaw) * l.front;
    out.z = p.z + Math.cos(p.yaw) * l.front;
    out.yaw = p.yaw;
    out.w = (b.right - b.left) / 2;
    out.floor = Math.abs(b.x) > this.rail.rim;
    out.high = Math.max(0, b.low - (out.floor ? FLOOR : 0));
    return out;
  }

  dispose() {
    this.material.dispose();
    this.group.removeFromParent();
  }
}

const Q_INV = new THREE.Matrix4();
