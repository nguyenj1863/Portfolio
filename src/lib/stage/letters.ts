import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from './shared';
import { ENV } from './palette';
import { Rigid, Steps, STEP, fall, haul, knock, sane, type World } from './physics';
import { boxEdges, createWire, edgesOf, type Wire } from './stipple/wire';
import { tuck, type Outline } from './kern';

/**
 * A title made of loose letters: heavy extruded glyphs (Archivo Black, built
 * by assets-src/blender/stage/build_letters.py) that stand along the front of
 * the platform and can be played with one by one.
 *
 * Each letter is always in one of these modes:
 * - home: on its spot, hinged at its foot and held upright by a spring. The
 *   pointer makes it lean away, a quick sweep sends a wave along the word, and
 *   a letter that leans too far falls against its neighbour, like a domino;
 * - held: hanging from the visitor's pointer by the point they took it by;
 * - loose: a rigid body (physics.ts), thrown, dropped or knocked over;
 * - back: after a moment's rest, on its way home on a spring;
 * - drop: the opening, falling onto its spot.
 *
 * Whatever happens, every letter ends up home and the word readable.
 */

export interface GlyphSet {
  geo: Map<string, THREE.BufferGeometry>;
  advance: Map<string, number>;
  outline: Map<string, Outline>;
}

const NAMES: Record<string, string> = { '-': 'dash', '&': 'amp', "'": 'apos', '.': 'dot', '!': 'excl', '?': 'quest' };

export function glyphsFrom(root: THREE.Object3D): GlyphSet {
  const geo = new Map<string, THREE.BufferGeometry>();
  const advance = new Map<string, number>();
  const outline = new Map<string, Outline>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.name.startsWith('G_')) return;
    const key = m.name.slice(2);
    const ch = (m.userData.char as string) ?? Object.keys(NAMES).find((k) => NAMES[k] === key) ?? key;
    geo.set(ch, m.geometry);
    advance.set(ch, (m.userData.advance as number) ?? 0.7);
    if (m.userData.left && m.userData.right) outline.set(ch, m.userData as unknown as Outline);
  });
  return { geo, advance, outline };
}

// ---------------------------------------------------------------------------
// how a letter looks
// ---------------------------------------------------------------------------

const VERT = /* glsl */ `
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vPv;
void main() {
  vNv = normalize(normalMatrix * normal);
  vNo = normal;
  vPo = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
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
uniform vec3 uMatcha;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform float uHeld;
/** splashes: x, y on the face, size, how wet (1 = just landed, 0 = gone) */
uniform vec4 uStain[3];
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vPv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  // front and back are the face, the rest is the side
  float facing = smoothstep(0.55, 0.92, abs(vNo.z));
  vec3 face = mix(uFaceD, uFaceL, th);
  vec3 side = mix(uSideD, uSideL, th);
  vec3 base = mix(side, face, facing);
  // a letter in the hand shows it on its sides
  base = mix(base, mix(uAccentD, uAccentL, th), uHeld * (1.0 - facing) * 0.85);
  float wet = 0.0;
  for (int i = 0; i < 3; i++) {
    vec4 s = uStain[i];
    if (s.w <= 0.0) continue;
    vec2 d = vPo.xy - s.xy;
    float edge = noise(vPo.xy * 9.0 + s.xy * 7.0) * 0.5 + noise(vPo.xy * 23.0) * 0.22;
    // it runs down a little as it dries
    d.y += max(0.0, -d.y) * -0.35;
    float k = smoothstep(s.z, s.z * 0.82, length(d) + (edge - 0.36) * s.z);
    // drops around it
    vec2 g = vPo.xy * 7.0 + s.xy * 3.0;
    vec2 c = floor(g) + 0.5 + (vec2(hash(floor(g)), hash(floor(g) + 9.0)) - 0.5) * 0.6;
    float r = hash(floor(g) + 3.0) * 0.3 * smoothstep(s.z * 2.4, s.z, length(d));
    k = max(k, smoothstep(r, r * 0.7, length(g - c)));
    wet = max(wet, k * smoothstep(0.0, 0.35, s.w));
  }
  base = mix(base, uMatcha, wet);
  float k = max(dot(n, uKeyV), 0.0);
  float f = max(dot(n, uFillV), 0.0);
  float light = 0.66 + 0.38 * k + 0.12 * f;
  vec3 h = normalize(uKeyV + v);
  float spec = pow(max(dot(n, h), 0.0), 42.0) * mix(0.06, 0.3, wet);
  gl_FragColor = vec4(base * light + spec, 1.0);
  #include <colorspace_fragment>
}
`;

type LetterMaterial = THREE.ShaderMaterial & { uniforms: { uHeld: { value: number }; uStain: { value: THREE.Vector4[] } } };

function createLetterMaterial(): LetterMaterial {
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
      uMatcha: c('#7FB857'),
      uAccentD: c(ENV.dark.accent),
      uAccentL: c(ENV.light.accent),
      uHeld: { value: 0 },
      uStain: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  }) as unknown as LetterMaterial;
}

// ---------------------------------------------------------------------------
// the word
// ---------------------------------------------------------------------------

type Mode = 'home' | 'held' | 'loose' | 'back' | 'drop' | 'away';

export interface Letter {
  i: number;
  ch: string;
  group: THREE.Group;
  mesh: THREE.Mesh;
  mat: LetterMaterial;
  body: Rigid;
  mode: Mode;
  /** its spot: the middle of its foot, and which way it faces */
  x: number;
  z: number;
  yaw: number;
  /** half of its width, height and depth */
  hx: number;
  hy: number;
  hz: number;
  /** room to the next letter, as the angle at which it would touch it */
  gap: number;
  /** leaning sideways (positive to the right) and forward, a hop, a twist; and their speeds */
  s: number;
  sv: number;
  f: number;
  fv: number;
  hop: number;
  hopV: number;
  tw: number;
  twV: number;
  /** where the pointer would have it lean */
  sT: number;
  fT: number;
  /** a push from a passing pointer (rad/s) that reaches it in `due` seconds */
  push: number;
  due: number;
  /** seconds since it was let go or knocked over */
  since: number;
  delay: number;
  /** where the pointer has it: the point of the letter, and where that point should be */
  grip: THREE.Vector3;
  aim: THREE.Vector3;
  held: number;
  wasAbove: boolean;
}

/** what the word needs to know each frame, in the platform's own frame */
export interface WordEnv {
  world: World;
  /** the platform's acceleration (x, z) */
  swayX: number;
  swayZ: number;
  /** the pointer's ray, when it is somewhere near */
  ray: THREE.Ray | null;
}

/** openings a letter can fall into (the matcha glass): a circle at a height */
export interface Basin {
  x: number;
  z: number;
  r: number;
  y: number;
  dip(l: Letter, speed: number): void;
}

/** between two letters whose sides are straight, and between two words (cap heights) */
const TRACK = 0.062;
const SPACE = 0.34;
/** the hinge: Hz and damping ratio as rates */
const K_LEAN = (2 * Math.PI * 2.25) ** 2;
const C_LEAN = 2 * 0.2 * 2 * Math.PI * 2.25;
/** how far (m) the pointer is felt */
const REACH = 0.36;
/** what a passing pointer gives a letter: rad/s for each metre it moves right beside it, and at most */
const SWEEP = 26;
const SHOVE = 12.5;
/** m/s: a wave runs along the word no faster than this, however quick the hand was */
const WAVE = 9;
/** how much of a pointer's way is felt between here and there: the area under the bell curve, near enough */
const felt = (u: number) => REACH * 0.886 * Math.tanh((1.2 * u) / REACH);
/** rad: a letter pushed over this far comes off its hinge */
const TOPPLE = 0.95;

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E = new THREE.Euler();

export interface WordLayout {
  /** the arc the letters stand on, how much of it they may use (rad) and how tall they may be */
  radius: number;
  arc: number;
  cap: number;
}

export class Word {
  readonly group = new THREE.Group();
  readonly letters: Letter[] = [];
  readonly meshes: THREE.Mesh[] = [];
  readonly basins: Basin[] = [];
  /** height of the letters in the current layout */
  cap = 0.3;
  private readonly glyphs: GlyphSet;
  private readonly steps = new Steps();
  /** the lines of xray(), made the first time they are asked for */
  private lines: { mesh: Wire[]; box: Wire[] } | null = null;
  /** where the pointer was in each letter's plane in the last frame */
  private last: ({ u: number; v: number } | null)[] = [];
  /** seconds until the wave has caught up with the pointer */
  private wave = 0;
  /** how hard letters have been landing (read and reset by the stage, for a shake) */
  thud = 0;
  /** a sweep that knocked at least this many over in a row is a domino run */
  onDomino: (() => void) | null = null;

  constructor(
    readonly text: string,
    glyphs: GlyphSet,
    layout: WordLayout,
  ) {
    this.glyphs = glyphs;
    this.group.name = `word:${text}`;
    for (const ch of [...text.toUpperCase()]) {
      const g = glyphs.geo.get(ch);
      if (!g) continue;
      const mat = createLetterMaterial();
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = `letter:${ch}`;
      const group = new THREE.Group();
      group.add(mesh);
      this.group.add(group);
      this.meshes.push(mesh);
      this.letters.push({
        i: this.letters.length, ch, group, mesh, mat, body: new Rigid(0.1, 0.1, 0.05), mode: 'home',
        x: 0, z: 0, yaw: 0, hx: 0.1, hy: 0.15, hz: 0.05, gap: 1,
        s: 0, sv: 0, f: 0, fv: 0, hop: 0, hopV: 0, tw: 0, twV: 0, sT: 0, fT: 0, push: 0, due: 0,
        since: 0, delay: 0, grip: new THREE.Vector3(), aim: new THREE.Vector3(), held: 0, wasAbove: true,
      });
    }
    this.place(layout);
  }

  /** set out the letters for this platform; whatever was loose is home at once */
  place(o: WordLayout) {
    const chars = [...this.text.toUpperCase()].filter((c) => c === ' ' || this.glyphs.geo.has(c));
    const adv = (c: string) => (c === ' ' ? SPACE : (this.glyphs.advance.get(c) ?? 0.7));
    // open shapes stand closer to their neighbour (kern.ts)
    const inWord = chars.map((c, i) => i < chars.length - 1 && c !== ' ' && chars[i + 1] !== ' ');
    const kern = chars.map((c, i) => (inWord[i] ? tuck(this.glyphs.outline.get(c), this.glyphs.outline.get(chars[i + 1])) : 0));
    let width = 0;
    chars.forEach((c, i) => (width += adv(c) + (inWord[i] ? TRACK - kern[i] : 0)));
    const cap = Math.min(o.cap, (o.arc * o.radius) / width);
    this.cap = cap;
    this.forget();
    let at = -width / 2;
    let n = 0;
    chars.forEach((c, i) => {
      const w = adv(c);
      if (c !== ' ') {
        const l = this.letters[n++];
        const angle = ((at + w / 2) * cap) / o.radius;
        l.x = Math.sin(angle) * o.radius;
        l.z = Math.cos(angle) * o.radius;
        l.yaw = angle;
        l.hx = (w / 2) * cap;
        l.hy = cap / 2;
        l.hz = 0.18 * cap;
        // the boxes they knock into each other with stand as far apart as those of straight letters
        l.body = new Rigid(l.hx - (Math.max(kern[i], kern[i - 1] ?? 0) * cap) / 2, l.hy, l.hz);
        l.mesh.scale.setScalar(cap);
        l.mesh.position.set(-l.hx, -l.hy, -l.hz);
        l.gap = i === chars.length - 1 ? 9 : Math.asin((inWord[i] ? TRACK : SPACE) / 0.8);
        this.settle(l);
      }
      at += w + (inWord[i] ? TRACK - kern[i] : 0);
    });
    this.pose();
  }

  private settle(l: Letter) {
    l.mode = 'home';
    l.s = l.sv = l.f = l.fv = l.hop = l.hopV = l.tw = l.twV = l.push = l.due = l.since = l.delay = 0;
  }

  letterOf(o: THREE.Object3D) {
    const i = this.meshes.indexOf(o as THREE.Mesh);
    return i < 0 ? null : this.letters[i];
  }

  /** is anything off its spot? */
  get busy() {
    return this.letters.some((l) => l.mode !== 'home');
  }

  // --- what a visitor does -------------------------------------------------

  /** a click: it jumps, turns a little and lands where it may; its neighbours feel it leave */
  jump(l: Letter, strength = 1) {
    if (l.mode !== 'home') {
      if (l.mode === 'held') return;
      l.body.vy = Math.max(l.body.vy, 2.1 * strength);
      l.body.wy += (Math.random() - 0.5) * 9;
      l.mode = 'loose';
      l.since = 0;
      return;
    }
    this.loosen(l);
    const r = () => Math.random() * 2 - 1;
    l.body.vy = (2.0 + Math.random() * 0.4) * strength;
    l.body.vx += r() * 0.16;
    l.body.vz += r() * 0.1;
    l.body.wx += r() * 1.5;
    l.body.wy += r() * 6;
    l.body.wz += r() * 2.2;
    this.shock(l, 0.55 * strength, false);
  }

  /** a push through its foot: neighbours lean away, and hop when something has landed */
  private shock(from: Letter, k: number, hop: boolean) {
    for (const o of this.letters) {
      if (o === from || o.mode !== 'home') continue;
      const d = Math.hypot(o.x - from.body.px, o.z - from.body.pz);
      const near = Math.max(0, 1 - d / 0.95);
      if (near <= 0) continue;
      const side = Math.sign((o.x - from.body.px) * Math.cos(o.yaw) - (o.z - from.body.pz) * Math.sin(o.yaw)) || 1;
      o.sv += side * 3.2 * k * near * near;
      if (hop) o.hopV = Math.max(o.hopV, 1.0 * k * near);
    }
  }

  /** take a letter by a point of it (platform frame) */
  grab(l: Letter, at: THREE.Vector3) {
    if (l.mode === 'home') this.loosen(l);
    else if (l.mode === 'drop') this.letters.forEach((o) => o.mode === 'drop' && this.settle(o));
    l.mode = 'held';
    Q.set(l.body.qx, l.body.qy, l.body.qz, l.body.qw).invert();
    l.grip.set(at.x - l.body.px, at.y - l.body.py, at.z - l.body.pz).applyQuaternion(Q);
    l.grip.set(THREE.MathUtils.clamp(l.grip.x, -l.hx, l.hx), THREE.MathUtils.clamp(l.grip.y, -l.hy, l.hy), THREE.MathUtils.clamp(l.grip.z, -l.hz, l.hz));
    l.aim.copy(at);
    l.wasAbove = true;
  }

  /** let go: it keeps the speed the hand gave it (m/s, platform frame) */
  release(l: Letter, v: THREE.Vector3) {
    if (l.mode !== 'held') return;
    l.mode = 'loose';
    l.since = 0;
    const s = Math.min(1, 9 / Math.max(1e-6, v.length()));
    const b = l.body;
    // it swings about the hand, so its middle has nearly the hand's speed; the rest is spin
    b.vx = b.vx * 0.35 + v.x * s * 0.65;
    b.vy = b.vy * 0.35 + v.y * s * 0.65;
    b.vz = b.vz * 0.35 + v.z * s * 0.65;
    b.quiet = 0;
  }

  /** something splashed at (x, z): letters within reach are pushed away, and stained if it was wet */
  splash(x: number, z: number, reach: number, strength: number, wet = true) {
    for (const l of this.letters) {
      const dx = l.x - x;
      const dz = l.z - z;
      const d = Math.hypot(dx, dz);
      const near = Math.max(0, 1 - d / reach);
      if (near <= 0) continue;
      if (wet) this.stain(l, 0.16 + 0.3 * near * strength);
      if (l.mode !== 'home') continue;
      const c = Math.cos(l.yaw);
      const s = Math.sin(l.yaw);
      const side = (dx * c - dz * s) / (d || 1);
      const out = (dx * s + dz * c) / (d || 1);
      l.sv += side * 5 * near * strength;
      l.fv += out * 4 * near * strength;
    }
  }

  /** a push at one end of the word that runs to the other */
  topple(from: 'left' | 'right') {
    const l = from === 'left' ? this.letters[0] : this.letters[this.letters.length - 1];
    if (l?.mode === 'home') l.sv += from === 'left' ? 13 : -13;
  }

  /** put everything away: loose letters go home now (the visitor is leaving) */
  recall() {
    for (const l of this.letters) if (l.mode === 'held' || l.mode === 'loose') this.goBack(l);
  }

  /** everything is home, at once (reduced motion, a stop that comes into view) */
  reset() {
    for (const l of this.letters) this.settle(l);
    this.pose();
  }

  /** the opening: they fall onto the platform one after another, turning */
  drop(delay: number, stagger: number) {
    const mid = (this.letters.length - 1) / 2;
    this.letters.forEach((l, i) => {
      l.mode = 'drop';
      l.delay = delay + Math.abs(i - mid) * stagger + ((i * 37) % 11) * 0.004;
      const side = i % 2 ? 1 : -1;
      Q.setFromEuler(E.set(-1.1 + 0.5 * ((i * 7) % 3), l.yaw + side * 1.5, side * 1.2, 'YXZ'));
      l.body.setPose(l.x * 1.02, 1.75 + ((i * 5) % 4) * 0.09, l.z * 1.02, Q.x, Q.y, Q.z, Q.w);
      l.body.setVelocity(0, -1.6, 0);
    });
    this.pose();
  }

  /** out of sight until the opening drops them */
  hide() {
    for (const l of this.letters) l.mode = 'away';
    this.pose();
  }

  /** a splash of matcha on a letter: it dries off again in a while */
  stain(l: Letter, size = 0.3) {
    const u = l.mat.uniforms.uStain.value;
    const s = u.reduce((a, b) => (b.w < a.w ? b : a));
    s.set((0.2 + Math.random() * 0.6) * (l.hx * 2) / this.cap, 0.25 + Math.random() * 0.5, size, 1);
  }

  /** what the letters are made of: their mesh as lines, and the box each is to the physics and the pointer (0..1) */
  xray(mesh: number, box: number) {
    if (!this.lines) {
      if (mesh <= 0 && box <= 0) return;
      const lines = { mesh: [] as Wire[], box: [] as Wire[] };
      for (const l of this.letters) {
        // on the letter's own colour, so the other way round from the page
        const mesh = createWire(edgesOf(l.mesh.geometry, 'faces'), { width: 1.15, color: [ENV.light.accent, ENV.dark.accent] });
        const around = createWire(boxEdges(l.hx * 1.04, l.hy * 1.02, l.hz * 1.12), { as: 'all', width: 1.3, color: [ENV.dark.accent, ENV.light.accent], near: 0.012 });
        l.mesh.add(mesh);
        l.group.add(around);
        lines.mesh.push(mesh);
        lines.box.push(around);
      }
      this.lines = lines;
    }
    for (const [list, k] of [[this.lines.mesh, mesh], [this.lines.box, box]] as const)
      for (const w of list) {
        w.visible = k > 0.001;
        w.material.uniforms.uAppear.value = k;
      }
  }

  // --- the frame -----------------------------------------------------------

  private loosen(l: Letter) {
    this.pose(l);
    const c = Math.cos(l.yaw);
    const s = Math.sin(l.yaw);
    // leaning turns it about its own depth and width; the middle moves with it
    const wx = c * l.fv - s * l.sv;
    const wz = -s * l.fv - c * l.sv;
    const b = l.body;
    b.setVelocity(l.sv * l.hy * c + l.fv * l.hy * s, l.hopV, -l.sv * l.hy * s + l.fv * l.hy * c, wx, l.twV, wz);
    b.impact = 0;
    l.mode = 'loose';
    l.since = 0;
    l.s = l.sv = l.f = l.fv = l.hop = l.hopV = l.tw = l.twV = 0;
  }

  private goBack(l: Letter) {
    l.mode = 'back';
    const b = l.body;
    const far = Math.hypot(l.x - b.px, l.hy - b.py, l.z - b.pz);
    // over whatever stands between
    b.vy += Math.min(2.6, 0.7 + far * 1.1);
    b.quiet = 0;
  }

  update(dt: number, env: WordEnv) {
    if (dt <= 0) return;
    const { ray } = env;
    // where the pointer passes each letter, in the plane it stands in
    let way = 0;
    this.wave = Math.max(0, this.wave - dt);
    for (const l of this.letters) {
      l.held += ((l.mode === 'held' ? 1 : 0) - l.held) * Math.min(1, dt * 12);
      l.mat.uniforms.uHeld.value = l.held;
      for (const s of l.mat.uniforms.uStain.value) if (s.w > 0) s.w = Math.max(0, s.w - dt / 14);
      if (l.mode !== 'home') {
        this.last[l.i] = null;
        l.push = l.due = 0;
        continue;
      }
      let sT = 0;
      let fT = 0;
      const c = Math.cos(l.yaw);
      const s = Math.sin(l.yaw);
      let now: { u: number; v: number } | null = null;
      if (ray) {
        N.set(s, 0, c);
        const dn = ray.direction.dot(N);
        if (Math.abs(dn) > 0.05) {
          const t = (l.x * s + l.z * c - ray.origin.dot(N)) / dn;
          if (t > 0) {
            ray.at(t, V);
            const u = (V.x - l.x) * c - (V.z - l.z) * s;
            const v = V.y - l.hy;
            now = { u, v };
            const level = (v: number) => Math.exp(-(Math.max(0, Math.abs(v) - l.hy * 0.6) ** 2) / 0.018);
            const near = Math.exp(-(u * u) / (REACH * REACH)) * level(v);
            if (near > 0.01) {
              // it leans away from the pointer, and a little back when the pointer is right on it
              sT = -0.32 * Math.tanh(u / 0.07) * near;
              fT = -0.17 * near;
            }
            const was = this.last[l.i];
            if (was && u !== was.u) {
              // A passing pointer pushes it along: slowly it only leans, quickly it swings. A quick hand
              // clears several letters between two frames, so it is the way that counts, not where it ended.
              const k = THREE.MathUtils.clamp(-was.u / (u - was.u), 0, 1);
              const push = SWEEP * (felt(u) - felt(was.u)) * level(was.v + (v - was.v) * k);
              if (Math.abs(push) > 0.01) {
                if (!l.push) l.due = this.wave + (k * Math.abs(u - was.u)) / WAVE;
                l.push = THREE.MathUtils.clamp(l.push + push, -SHOVE, SHOVE);
              }
              way = Math.max(way, Math.abs(u - was.u));
            }
          }
        }
      }
      this.last[l.i] = now;
      if (l.push && (l.due -= dt) <= 0) {
        l.sv += l.push;
        l.push = 0;
      }
      // carried by the platform: it lags, then swings
      const ax = env.swayX * c - env.swayZ * s;
      const az = env.swayX * s + env.swayZ * c;
      l.sv -= THREE.MathUtils.clamp(ax, -60, 60) * 1.15 * dt;
      l.fv -= THREE.MathUtils.clamp(az, -60, 60) * 1.15 * dt;
      l.sT = sT;
      l.fT = fT;
    }
    // (somebody who scrubs back and forth shouldn't have to wait for it)
    this.wave = Math.min(0.2, this.wave + way / WAVE);

    const n = this.steps.take(dt);
    let run = 0;
    for (let k = 0; k < n; k++) {
      for (const l of this.letters) this.step(l, env);
      run += this.dominoes();
      this.collide();
    }
    if (run > this.letters.length * 0.6) this.onDomino?.();

    for (const l of this.letters) {
      if (l.mode === 'loose') {
        l.since += dt;
        if (!sane(l.body)) {
          l.body.setPose(l.x, l.hy + 1, l.z, 0, Math.sin(l.yaw / 2), 0, Math.cos(l.yaw / 2));
          l.body.setVelocity(0, 0, 0);
          this.goBack(l);
        } else if ((l.body.quiet > 0.35 && l.since > 0.7) || l.since > 3.6) this.goBack(l);
      }
      if ((l.mode === 'loose' || l.mode === 'held') && this.basins.length) {
        for (const b of this.basins) {
          const above = l.body.py - l.hy * 0.4 > b.y;
          if (Math.hypot(l.body.px - b.x, l.body.pz - b.z) < b.r) {
            if (l.wasAbove && !above) b.dip(l, Math.max(0.6, -l.body.vy));
          }
          l.wasAbove = above;
        }
      }
    }
    this.pose();
  }

  private step(l: Letter, env: WordEnv) {
    const b = l.body;
    switch (l.mode) {
      case 'home': {
        l.sv += (K_LEAN * (l.sT - l.s) - C_LEAN * l.sv) * STEP;
        l.fv += (K_LEAN * (l.fT - l.f) - C_LEAN * l.fv) * STEP;
        l.s += l.sv * STEP;
        l.f += l.fv * STEP;
        l.twV += (-170 * l.tw - 5 * l.twV) * STEP;
        l.tw += l.twV * STEP;
        if (l.hop > 0 || l.hopV > 0) {
          l.hopV += env.world.gy * STEP;
          l.hop += l.hopV * STEP;
          if (l.hop <= 0) {
            l.hop = 0;
            l.hopV = l.hopV < -0.35 ? -l.hopV * 0.35 : 0;
          }
        }
        break;
      }
      case 'held':
        haul(b, l.grip.x, l.grip.y, l.grip.z, l.aim.x, l.aim.y, l.aim.z);
        fall(b, env.world);
        break;
      case 'loose': {
        fall(b, env.world);
        if (b.impact > 1.15 && b.touching) {
          this.shock(l, Math.min(1, b.impact / 4.5), true);
          this.thud = Math.max(this.thud, b.impact);
        }
        b.impact = 0;
        break;
      }
      case 'back': {
        this.spring(l, 1.45, 0.66, 1.75, 0.72);
        const near = Math.hypot(b.px - l.x, b.py - l.hy, b.pz - l.z);
        if (near < 0.006 && b.speed < 0.12) {
          this.settle(l);
          l.sv = (Math.random() - 0.5) * 0.7;
        }
        break;
      }
      case 'drop': {
        if (l.delay > 0) {
          l.delay -= STEP;
          break;
        }
        b.vy -= 17 * STEP;
        b.px = l.x;
        b.pz = l.z;
        b.py += b.vy * STEP;
        this.turnHome(l, 1.9, 0.82);
        if (b.py < l.hy) {
          b.py = l.hy;
          if (b.vy < -0.9) {
            this.shock(l, 0.4, true);
            this.thud = Math.max(this.thud, -b.vy * 0.4);
            b.vy *= -0.3;
          } else {
            this.settle(l);
            l.sv = (l.i % 2 ? 1 : -1) * 1.2;
          }
        }
        break;
      }
    }
  }

  /** draw a body toward its spot: position and turning each on a damped spring (Hz, ratio) */
  private spring(l: Letter, f: number, z: number, fr: number, zr: number) {
    const b = l.body;
    const w = 2 * Math.PI * f;
    b.vx += (w * w * (l.x - b.px) - 2 * z * w * b.vx) * STEP;
    b.vy += (w * w * (l.hy - b.py) - 2 * z * w * b.vy) * STEP;
    b.vz += (w * w * (l.z - b.pz) - 2 * z * w * b.vz) * STEP;
    b.px += b.vx * STEP;
    b.py += b.vy * STEP;
    b.pz += b.vz * STEP;
    // it lands on its spot rather than sinking through it
    if (b.py < l.hy && Math.hypot(b.px - l.x, b.pz - l.z) < 0.2) {
      b.py = l.hy;
      if (b.vy < 0) b.vy *= -0.3;
    }
    this.turnHome(l, fr, zr);
  }

  private turnHome(l: Letter, f: number, z: number) {
    const b = l.body;
    Q.set(b.qx, b.qy, b.qz, b.qw);
    Q2.set(0, Math.sin(l.yaw / 2), 0, Math.cos(l.yaw / 2)).multiply(Q.invert());
    if (Q2.w < 0) Q2.set(-Q2.x, -Q2.y, -Q2.z, -Q2.w);
    const half = Math.acos(Math.min(1, Q2.w));
    const k = half < 1e-5 ? 2 : (2 * half) / Math.sin(half);
    const w = 2 * Math.PI * f;
    b.wx += (w * w * Q2.x * k - 2 * z * w * b.wx) * STEP;
    b.wy += (w * w * Q2.y * k - 2 * z * w * b.wy) * STEP;
    b.wz += (w * w * Q2.z * k - 2 * z * w * b.wz) * STEP;
    const { wx, wy, wz, qx, qy, qz, qw } = b;
    b.qx += 0.5 * STEP * (wx * qw + wy * qz - wz * qy);
    b.qy += 0.5 * STEP * (wy * qw + wz * qx - wx * qz);
    b.qz += 0.5 * STEP * (wz * qw + wx * qy - wy * qx);
    b.qw += 0.5 * STEP * (-wx * qx - wy * qy - wz * qz);
    b.turned();
  }

  /** letters at home that lean into each other pass the push on; returns how many knocks there were */
  private dominoes() {
    let hits = 0;
    for (let i = 0; i < this.letters.length - 1; i++) {
      const a = this.letters[i];
      const b = this.letters[i + 1];
      if (a.mode !== 'home' || b.mode !== 'home') continue;
      const over = a.s - b.s - a.gap;
      if (over <= 0) continue;
      const rel = a.sv - b.sv;
      if (rel > 0) {
        const j = rel * 0.5 * 1.25;
        a.sv -= j;
        b.sv += j;
        if (rel > 4) hits++;
      }
      a.s -= over * 0.5;
      b.s += over * 0.5;
    }
    for (const l of this.letters) {
      if (l.mode !== 'home') continue;
      if (Math.abs(l.s) > TOPPLE || Math.abs(l.f) > TOPPLE) {
        l.s = THREE.MathUtils.clamp(l.s, -TOPPLE, TOPPLE);
        l.f = THREE.MathUtils.clamp(l.f, -TOPPLE, TOPPLE);
        l.sv *= -0.2;
        l.fv *= -0.2;
      }
    }
    return hits;
  }

  /** letters that are loose or held against all the others */
  private collide() {
    for (const a of this.letters) {
      if (a.mode !== 'loose' && a.mode !== 'held') continue;
      for (const b of this.letters) {
        if (a === b) continue;
        if (b.mode === 'loose' || b.mode === 'held') {
          if (b.i > a.i) knock(a.body, b.body);
          continue;
        }
        if (b.mode !== 'home') continue;
        const reach = a.body.bound + b.body.bound;
        if (Math.abs(a.body.px - b.x) > reach || Math.abs(a.body.pz - b.z) > reach || a.body.py > b.hy * 2 + a.body.bound) continue;
        // a letter standing on its spot answers as if it were loose, then decides whether it still stands
        this.pose(b);
        b.body.setVelocity(0, 0, 0);
        const hard = knock(a.body, b.body);
        if (!hard) continue;
        const c = Math.cos(b.yaw);
        const s = Math.sin(b.yaw);
        const vx = b.body.vx * c - b.body.vz * s;
        const vz = b.body.vx * s + b.body.vz * c;
        b.sv += (vx / b.hy) * 0.75;
        b.fv += (vz / b.hy) * 0.75;
        b.twV += b.body.wy * 0.6;
        if (hard > 1.7 || Math.abs(b.s) > 0.62 || Math.abs(b.f) > 0.5) this.loosen(b);
      }
    }
  }

  /** place the meshes (one letter's body, or all of them) */
  private pose(only?: Letter) {
    for (const l of only ? [only] : this.letters) {
      const b = l.body;
      l.group.visible = l.mode !== 'away' && !(l.mode === 'drop' && l.delay > 0);
      if (l.mode === 'home') {
        Q.setFromEuler(E.set(l.f, l.yaw + l.tw, -l.s, 'YXZ'));
        V.set(0, l.hy, 0).applyQuaternion(Q);
        // it rocks on the edge of its foot
        const lift = l.hx * Math.abs(Math.sin(l.s)) + l.hz * Math.abs(Math.sin(l.f)) + l.hop;
        b.setPose(l.x + V.x, V.y + lift, l.z + V.z, Q.x, Q.y, Q.z, Q.w);
      }
      l.group.position.set(b.px, b.py, b.pz);
      l.group.quaternion.set(b.qx, b.qy, b.qz, b.qw);
    }
  }

  private forget() {
    for (const w of [...(this.lines?.mesh ?? []), ...(this.lines?.box ?? [])]) {
      w.removeFromParent();
      w.geometry.dispose();
      w.material.dispose();
    }
    this.lines = null;
  }

  dispose() {
    this.forget();
    for (const l of this.letters) l.mat.dispose();
    this.group.removeFromParent();
  }
}
