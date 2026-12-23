import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { SCREEN, drawDrum, drawKeys, drawScreen, drawTour, type ScreenState } from './roblox.screens';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Roblox: an obstacle course that goes round a small concert stage.
 *
 * The platforms ride round the stage like marks on a record while the runner
 * stays at the front, so there is always somewhere to land and one thing to
 * do: a click is a jump. Miss, and it comes apart, the record is wound back to
 * the last checkpoint, and it is put together again. Each checkpoint wakes
 * another part of the band; after a whole lap the runner is on.
 *
 * Nobody has to play. When there are no clicks it runs by itself, and it isn't
 * perfect either.
 */

const RM = 0.98;
const BASE = 0.4;
const DEG = Math.PI / 180;
const AHEAD = 2;
/** the deck, and where the singer stands */
const DY = 0.56;
const MIC = new THREE.Vector3(0.03, DY, 0.085);
const G = 6;
const LEAP = 1.72;
/** as far down as it falls in one piece: the letters hide what is below */
const LOST = -0.25;
/** degrees of the ring a second */
const PACE = 31;
/** how far its feet reach to either side (degrees) */
const FEET = 2.5;
const BPM = 112;
/** the clock of a crumb that is still in its place */
const WHOLE = -9;

type Kind = 'spawn' | 'plain' | 'hurdle' | 'check' | 'bob' | 'speaker' | 'spinner' | 'crumble' | 'keys';
/** the same table as in the model: width in degrees, height, and what is on it */
const TABLE: [number, number, Kind][] = [
  [26, 0, 'spawn'],
  [13, 0.03, 'plain'],
  [32, 0, 'hurdle'],
  [18, 0.04, 'check'],
  [14, 0, 'bob'],
  [14, 0, 'speaker'],
  [15, 0.13, 'plain'],
  [18, 0.07, 'check'],
  [32, 0.02, 'spinner'],
  [12, 0.07, 'plain'],
  [18, 0.03, 'check'],
  [14, 0, 'crumble'],
  [16, 0.04, 'keys'],
];
const GAP = (360 - TABLE.reduce((a, p) => a + p[0], 0)) / TABLE.length;

interface Plat {
  i: number;
  kind: Kind;
  y: number;
  /** its middle and its ends on the way round (degrees) */
  a: number;
  from: number;
  to: number;
  node: THREE.Object3D;
  dip: Spring;
  /** its height at this moment, over the ring's */
  now: number;
}

interface Limb {
  node: THREE.Object3D;
  home: THREE.Vector3;
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  from: THREE.Vector3;
  fromQ: THREE.Quaternion;
}

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const S = new THREE.Vector3();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const M = new THREE.Matrix4();
const H = new THREE.Matrix4();
const ONE = new THREE.Quaternion();

type Mode = 'wait' | 'run' | 'broken' | 'rewind' | 'show';

export async function createRoblox(ctx: SceneContext): Promise<StageScene> {
  const s = new Roblox(ctx, 260);
  await s.build();
  return s;
}

class Roblox extends Sculpture {
  readonly origin = new THREE.Vector3(0, 1, -0.1);
  private fonts!: Fonts;
  private readonly plats: Plat[] = [];
  private readonly limbs: Limb[] = [];
  private readonly checks: number[] = [];

  private mode: Mode = 'wait';
  private mt = 0;
  /** how far round it is (degrees), how fast, and the lap */
  private phi = 0;
  private rate = 0;
  private lap = 1;
  private got = 0;
  /** its height over the ring's, and how that changes */
  private y = 0;
  private vy = 0;
  private foot = 0;
  private late = 0;
  private early = 0;
  private stride = 0;
  private readonly tall = new Spring(1, { frequency: 6.5, damping: 0.32 });
  private readonly spin = new Spring(0, { frequency: 3, damping: 0.8 });
  private aim = 3;
  private tapped = -99;
  private back = 0;
  private bar = 0;

  private readonly chunks: { node: THREE.Object3D; home: THREE.Vector3; t: number }[] = [];
  private readonly keys: { node: THREE.Object3D; s: Spring }[] = [];
  private readonly pads = { cone: new Spring(0, { frequency: 7, damping: 0.18 }) };

  // the band
  private readonly on = [0, 0, 0, 0];
  private readonly thump = new Spring(0, { frequency: 9, damping: 0.16 });
  private readonly cymbals = ['cym_hat', 'cym_l', 'cym_r'].map((n) => ({ n, s: new Spring(0, { frequency: 2.6, damping: 0.09 }) }));
  private roll = 0;
  private lastHit = -1;
  private readonly beams: THREE.Mesh[] = [];
  private guitarHome = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private held = 0;
  private readonly twang = new Spring(0, { frequency: 5, damping: 0.14 });
  private pics!: { screen: Print };
  private drawn = '';
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private readonly bars = Array.from({ length: 22 }, () => 0);

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.52, el: 15 } : { top: 1.52, el: 13 };
  }

  async build() {
    // what is small or dark does without an ink line of its own
    const names = 'pole_3 pole_7 pole_10 key_0 key_1 key_2 key_3 key_4 key_5 cones cone_5 speaker_rim can_0 can_1 can_2 can_3 leg_l leg_r keyboard_body post still_graphite still_rubber';
    const small = Object.fromEntries(names.split(' ').map((n) => [n, { hull: 0 }]));
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'roblox', { '@shell': { albedo: 1.14 }, '@mid': { albedo: 0.82 }, '@dark': { albedo: 0.4 }, spawn: { hull: 0, depth: 0.2 }, ...small }), printFonts()]);
    this.use(kit);
    this.fonts = fonts;

    let at = -TABLE[0][0] / 2;
    TABLE.forEach(([w, y, kind], i) => {
      const node = kit.get(`slab_${i}`);
      this.plats.push({ i, kind, y, from: at, to: at + w, a: at + w / 2, node, dip: new Spring(0, { frequency: 3.4, damping: 0.3 }), now: y });
      if (kind === 'check') this.checks.push(i);
      at += w + GAP;
    });
    for (let j = 0; j < 4; j++) {
      const node = kit.get(`crumb_${j}`);
      this.chunks.push({ node, home: node.position.clone(), t: WHOLE });
    }
    for (let j = 0; j < 6; j++) this.keys.push({ node: kit.get(`key_${j}`), s: new Spring(0, { frequency: 7, damping: 0.5 }) });
    for (const n of ['leg_l', 'leg_r', 'torso', 'arm_l', 'arm_r', 'head']) {
      const node = kit.get(n);
      this.limbs.push({ node, home: node.position.clone(), p: node.position.clone(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), from: new THREE.Vector3(), fromQ: new THREE.Quaternion() });
    }
    const guitar = kit.get('guitar');
    this.guitarHome.p.copy(guitar.position);
    this.guitarHome.q.setFromEuler(E.set(-0.2, 0, 0));

    this.pics = { screen: createPrint(SCREEN.w, SCREEN.h, 1) };
    kit.get('screen').material = kit.own(createPicture(this.pics.screen.texture, { gloss: 0.2 }));
    const tour = createPrint(SCREEN.w, SCREEN.h, 1);
    tour.draw((g, w, h) => drawTour(g, w, h, fonts));
    kit.get('tour').material = kit.own(createPicture(tour.texture, { lit: 0.25 }));
    const drum = createPrint(300, 300, 1);
    drum.draw((g, w, h) => drawDrum(g, w, h, fonts));
    kit.get('drumhead').material = kit.own(createPicture(drum.texture, { lit: 0.4, transparent: true }));
    const keys = createPrint(650, 132, 1);
    keys.draw((g, w, h) => drawKeys(g, w, h));
    kit.get('keys_pic').material = kit.own(createPicture(keys.texture, { lit: 0.6 }));
    for (const n of ['flag_3', 'flag_7', 'flag_10', 'still_green']) (kit.uniforms(n).uTintColor.value as THREE.Color).set('#26D980');
    kit.tint('still_green', 1);

    this.rig();
    this.handles();
    this.pose();
    this.tick(0, this.motion);
  }

  /** what the lights throw */
  private rig() {
    const mat = new THREE.ShaderMaterial({
      name: 'stage:beam',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 } },
      vertexShader: 'varying float vK; varying vec3 vN; varying vec3 vP; void main() { vK = -position.y / 1.02; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `
        varying float vK; varying vec3 vN; varying vec3 vP; uniform float uK; uniform float uAppear;
        void main() {
          // brightest where one looks through the most of it
          float edge = abs(dot(normalize(vN), normalize(-vP)));
          float a = pow(edge, 1.5) * (1.0 - smoothstep(0.1, 1.0, vK)) * 0.36 * uK * uAppear;
          gl_FragColor = vec4(vec3(0.02, 0.69, 0.27), a);
          #include <colorspace_fragment>
        }`,
    });
    this.kit.own(mat);
    const g = new THREE.CylinderGeometry(0.024, 0.17, 1.02, 28, 1, true);
    g.translate(0, -0.51, 0);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(g, mat);
      b.position.y = -0.05;
      b.renderOrder = 7;
      this.kit.get(`can_${i}`).add(b);
      this.beams.push(b);
    }
  }

  private handles() {
    this.part('hit_course', { hint: () => (this.byHand ? '' : 'Jump'), press: () => this.hop(), click: () => this.play() });
    this.part('hit_drums', { hint: 'Drum roll', click: () => this.drumroll() });
    this.part(['hit_speaker_l', 'hit_speaker_r'], { hint: 'Turn it up', click: (at) => this.loud(at) });
    this.part('hit_keys', { hint: 'Play', click: () => this.note() });
    this.part('hit_guitar', { hint: 'Strum', tint: ['guitar'], click: () => this.strum() });
    this.part('hit_screen', { hint: () => (this.mode === 'show' ? 'Back to the course' : 'Skip to the concert'), click: () => this.skip() });
    this.actions.push(
      { id: 'jump', label: 'Jump', run: () => (this.hop(), this.play()) },
      { id: 'show', label: 'Skip to the concert, or back to the course', run: () => this.skip() },
      { id: 'drums', label: 'Play a drum roll', run: () => this.drumroll() },
      { id: 'speakers', label: 'Turn the speakers up', run: () => this.loud(V.set(0.68, 0.7, 0.1)) },
    );
  }

  // -------------------------------------------------------------------------
  // the band
  // -------------------------------------------------------------------------

  private drumroll() {
    this.roll = 1.1;
    this.thump.kick(5);
    this.cymbals.forEach((c, i) => this.tasks.after(`cym${i}`, 0.12 * i, () => c.s.kick(6 + i)));
    this.ctx.poke(V.set(0, DY + 0.2, -0.2), 0.4);
  }

  private loud(at: THREE.Vector3) {
    this.thump.kick(16);
    this.ctx.poke(at, 0.8);
    this.ctx.kick(0.4);
    this.ctx.push(V.set(at.x, 0, 0.9), 1.3, 0.75);
  }

  private note() {
    this.tasks.run('note', 0.5, (_u, t) => {
      this.kit.get('keyboard').rotation.x = 9 * DEG + Math.sin(t * 30) * 0.05 * (1 - t * 2);
    });
    this.notes(0.385, DY + 0.32, 0.02, 7);
  }

  private strum() {
    this.twang.kick(5);
    this.notes(-0.2, DY + 0.32, 0.14, 7);
  }

  /** something in the air */
  private notes(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++)
      this.fx.spawn({ x: x + (Math.random() - 0.5) * 0.18, y, z, vx: (Math.random() - 0.5) * 0.35, vy: 0.5 + Math.random() * 0.5, vz: 0.1 + Math.random() * 0.2, life: 0.9, size: 1.5, accent: Math.random() < 0.7, g: 0.25, drag: 1.4 });
  }

  // -------------------------------------------------------------------------
  // the runner
  // -------------------------------------------------------------------------

  private get byHand() {
    return this.now - this.tapped < 6;
  }

  /** the platform at a place on the way round, or null */
  private under(phi: number) {
    const p = phi > 360 - 13 - FEET ? phi - 360 : phi;
    for (const q of this.plats) {
      if (q.kind === 'crumble') {
        // only what is still there
        if (p < q.from - FEET || p > q.to + FEET) continue;
        const j = THREE.MathUtils.clamp(Math.floor(((p - q.from) / (q.to - q.from)) * 4), 0, 3);
        return this.chunks[j].t < 0.12 ? q : null;
      }
      if (p >= q.from - FEET && p <= q.to + FEET) return q;
    }
    return null;
  }

  key(k: string) {
    if (k !== ' ') return false;
    this.hop();
    this.play();
    return true;
  }

  /** a press is a jump, at once: whoever plays can't wait for the finger to come up again */
  private hop() {
    if (this.reduced) return;
    if (this.mode === 'show') {
      // an encore: it jumps where it stands
      this.tasks.run('encore', 0.55, (u) => (this.y = 4 * u * (1 - u) * 0.22), () => (this.y = 0));
      this.confetti(30);
    } else if (this.mode === 'run') this.jump();
    else this.early = 0.15;
  }

  /** and once it proves to be a click, the game is the visitor's */
  private play() {
    if (this.reduced) this.stepOn();
    else this.tapped = this.now;
  }

  private jump() {
    if (this.foot >= 0 || this.late < 0.11) {
      this.vy = LEAP;
      this.foot = -1;
      this.late = 1;
      this.early = 0;
      this.tall.kick(5);
      this.dust(5);
    } else this.early = 0.15;
  }

  /** what it does when nobody is playing */
  private pilot() {
    if (this.byHand || this.foot < 0) return;
    const p = this.plats[this.foot];
    if (p.kind === 'speaker') return;
    const phi = this.phi > 180 && p.i === 0 ? this.phi - 360 : this.phi;
    if (p.kind === 'hurdle' || p.kind === 'spinner') {
      const o = p.a + AHEAD - phi;
      if (o > 0) {
        if (o < 8.4) this.jump();
        return;
      }
    }
    if (p.to - phi < this.aim) this.jump();
  }

  private run(dt: number) {
    this.rate = toward(this.rate, PACE * Math.min(1.25, 1 + (this.lap - 1) * 0.06), 7, dt);
    this.phi += this.rate * dt;
    this.stride += dt * 15;
    this.early = Math.max(0, this.early - dt);
    const p = this.under(this.phi);
    if (this.foot >= 0) {
      if (!p) {
        this.foot = -1;
        this.late = 0;
        this.vy = 0;
      } else {
        if (p.i !== this.foot) this.foot = p.i;
        this.y = p.now;
        this.over(p);
      }
    }
    this.pilot();
    if (this.foot < 0) {
      this.late += dt;
      this.vy -= G * dt;
      this.y += this.vy * dt;
      if (p) {
        if (this.vy <= 0 && this.y <= p.now && this.y > p.now - 0.075) this.land(p);
        else if (this.y < p.now - 0.075 && this.y > p.now - 0.32) return this.shatter(-0.5);
      }
      if (this.y < LOST) return this.shatter(0);
    }
    // what stands in the way
    if (p && (p.kind === 'hurdle' || p.kind === 'spinner')) {
      const o = p.a + AHEAD - this.phi;
      if (Math.abs(o) < 3.1 && this.y < p.now + (p.kind === 'hurdle' ? 0.078 : 0.07)) return this.shatter(-1);
    }
    if (this.phi >= 360 - 1 && this.foot === 0) this.perform();
  }

  private land(p: Plat) {
    this.y = p.now;
    this.foot = p.i;
    this.vy = 0;
    this.tall.kick(-6);
    p.dip.kick(-0.7);
    this.dust(7);
    // it isn't perfect: now and then it dreams on
    this.aim = this.got > 0 && Math.random() < 0.13 ? -20 : 1 + Math.random() * 3;
    if (p.kind === 'speaker') {
      this.vy = 2.35;
      this.foot = -1;
      this.late = 1;
      this.pads.cone.kick(9);
      this.thump.kick(6);
      this.tall.kick(9);
      return;
    }
    if (p.kind === 'crumble') this.chunks.forEach((c, j) => (c.t = c.t < 0 ? -0.16 - j * 0.11 : c.t));
    if (this.early > 0) this.jump();
  }

  /** whatever its feet do to what they are on */
  private over(p: Plat) {
    if (p.kind === 'check') {
      const n = this.checks.indexOf(p.i) + 1;
      if (n > this.got) this.reached(n);
    }
    if (p.kind === 'keys') {
      const j = Math.floor(((this.phi - p.from) / (p.to - p.from)) * 6);
      if (j >= 0 && j < 6 && this.keys[j].s.target === 0) {
        this.keys.forEach((k, i) => (k.s.target = i === j ? -1 : 0));
        this.notes(0.02, BASE + 0.06, RM + 0.1, 2);
      }
    }
  }

  private reached(n: number) {
    this.got = n;
    this.on[n - 1] = 1;
    this.plats[this.checks[n - 1]].dip.kick(-0.5);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.spawn({ x: Math.cos(a) * 0.08, y: BASE + this.y + 0.02, z: RM + Math.sin(a) * 0.08, vx: Math.cos(a) * 0.7, vy: 0.7 + Math.random() * 0.9, vz: Math.sin(a) * 0.6, life: 0.7, size: 1.3, accent: true, g: 1.8, drag: 1.6 });
    }
    if (n === 1) this.drumroll();
    if (n === 2) this.thump.kick(9);
    if (n === 3) this.note();
    if (this.byHand) this.ctx.say(`Checkpoint ${n} of ${this.checks.length}. ${['The drums join in.', 'The speakers are on.', 'The keys and the lights join in.'][n - 1]}`);
  }

  private dust(n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.spawn({ x: Math.cos(a) * 0.05, y: BASE + this.y + 0.01, z: RM + Math.sin(a) * 0.05, vx: Math.cos(a) * 0.4 - 0.3, vy: 0.12 + Math.random() * 0.2, vz: Math.sin(a) * 0.3, life: 0.35, size: 0.8, g: 0.5, drag: 3 });
    }
  }

  private confetti(n: number, x = 0.03, y = DY + 0.4, z = 0.1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.4 + Math.random() * 1.1;
      this.fx.spawn({ x, y, z, vx: Math.cos(a) * v, vy: 1.1 + Math.random() * 1.5, vz: Math.sin(a) * v, life: 1.1 + Math.random() * 0.8, size: 1 + Math.random(), accent: Math.random() < 0.7, g: 2.4, drag: 1.3 });
    }
  }

  /** it comes apart */
  private shatter(push: number) {
    this.mode = 'broken';
    this.mt = 0;
    this.kit.get('fig').rotation.x = 0;
    this.foot = -1;
    const down = push === 0;
    for (const l of this.limbs) {
      l.p.copy(l.node.position);
      l.q.copy(l.node.quaternion);
      const a = Math.random() * Math.PI * 2;
      l.v.set(Math.cos(a) * (0.35 + Math.random() * 0.5) + push * 0.7, (down ? 1.7 : 1.1) + Math.random() * 0.8 + l.home.y * 2, Math.sin(a) * (0.3 + Math.random() * 0.4) + 0.15);
      l.w.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
    }
    this.ctx.poke(V.set(0, BASE + this.y + 0.1, RM), 0.5);
    this.ctx.kick(0.45);
    this.ctx.push(V.set(0, 0, 1.1), 0.7, 0.4);
    this.dust(12);
    if (this.byHand) this.ctx.say('Missed. Back to the last checkpoint.');
  }

  /** its pieces fall and lie where they lie */
  private scatter(dt: number) {
    const fig = this.kit.get('fig');
    fig.updateMatrix();
    for (const l of this.limbs) {
      l.v.y -= G * 1.25 * dt;
      l.p.addScaledVector(l.v, dt);
      // the floor under it, or a platform
      V.copy(l.p).applyMatrix4(fig.matrix);
      const r = Math.hypot(V.x, V.z);
      const p = r > RM - 0.13 && r < RM + 0.13 && V.z > 0 ? this.under((this.phi + Math.atan2(V.x, V.z) / DEG + 360) % 360) : null;
      const top = p ? BASE + p.now : 0;
      const floor = (p && V.y > top - 0.07 ? top : 0) - (BASE + this.y) + 0.035;
      if (l.p.y < floor) {
        l.p.y = floor;
        l.v.y = Math.abs(l.v.y) > 0.4 ? -l.v.y * 0.38 : 0;
        l.v.x *= 0.6;
        l.v.z *= 0.6;
        l.w.multiplyScalar(0.55);
      }
      const k = l.w.length();
      if (k > 0.02) l.q.premultiply(Q.setFromAxisAngle(V.copy(l.w).divideScalar(k), k * dt));
      l.node.position.copy(l.p);
      l.node.quaternion.copy(l.q);
    }
  }

  /** the record goes back to the last checkpoint, and it is put together again */
  private rewind() {
    this.mode = 'rewind';
    this.mt = 0;
    this.back = this.phi;
    for (const l of this.limbs) {
      l.from.copy(l.node.position);
      l.fromQ.copy(l.node.quaternion);
    }
    S.set(0, this.y, 0);
  }

  private get home() {
    return this.got ? this.plats[this.checks[this.got - 1]] : this.plats[0];
  }

  // -------------------------------------------------------------------------
  // the concert
  // -------------------------------------------------------------------------

  private perform() {
    this.mode = 'show';
    this.mt = 0;
    this.phi = 0;
    this.rate = 0;
    this.y = 0;
    this.on.fill(1);
    this.got = this.checks.length;
    if (this.byHand) this.ctx.say('The whole course. It jumps on stage and plays the guitar.');
  }

  private skip() {
    if (this.reduced) {
      this.mode = this.mode === 'show' ? 'wait' : 'show';
      return this.pose();
    }
    if (this.mode === 'show') this.mt = Math.max(this.mt, 8.2);
    else {
      for (const l of this.limbs) {
        l.node.position.copy(l.home);
        l.node.quaternion.identity();
      }
      this.perform();
    }
    this.tapped = -99;
  }

  /** with less motion: the next checkpoint, or the stage after the last one */
  private stepOn() {
    if (this.mode === 'show') this.mode = 'wait';
    else if (this.got < this.checks.length) this.reached(this.got + 1);
    else this.mode = 'show';
    this.pose();
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') return this.pose();
    if (mode === 'first') {
      this.mode = 'wait';
      this.mt = 0;
    }
  }

  /** where it stands when nothing moves */
  private pose() {
    this.y = this.home.y;
    this.phi = this.home.a;
    this.foot = this.home.i;
    this.vy = 0;
    this.rate = 0;
    this.mt = this.mode === 'show' ? 3 : 0;
    if (this.mode !== 'show') this.mode = 'wait';
    else this.on.fill(1);
    this.held = this.mode === 'show' ? 1 : 0;
    for (const l of this.limbs) {
      l.node.position.copy(l.home);
      l.node.quaternion.identity();
    }
  }

  protected tick(dt: number, _m: Motion) {
    const { kit } = this;
    this.mt += dt;
    if (dt > 0 && this.here && !this.reduced) {
      if (this.mode === 'wait' && this.mt > 0.6) {
        this.mode = 'run';
        this.foot = this.home.i;
        this.aim = 1.5 + Math.random() * 2;
      }
      if (this.mode === 'run') this.run(dt);
      else if (this.mode === 'broken') {
        this.rate = toward(this.rate, 0, 14, dt);
        this.phi += this.rate * dt;
        this.scatter(dt);
        if (this.mt > 1.05) this.rewind();
      } else if (this.mode === 'rewind') {
        const u = clamp01(this.mt / 0.8);
        this.phi = lerp(this.back, this.home.a, inOut(u));
        this.y = lerp(S.y, this.home.now, easeOut(clamp01(u * 1.3)));
        this.limbs.forEach((l, i) => {
          const k = smooth(win(u, 0.12 + i * 0.07, 0.6 + i * 0.07));
          l.node.position.lerpVectors(l.from, l.home, k);
          l.node.quaternion.slerpQuaternions(l.fromQ, ONE, k);
        });
        for (const c of this.chunks) c.t = Math.min(c.t, 0.5 * (1 - u) - 0.01);
        if (u >= 1) {
          for (const c of this.chunks) c.t = WHOLE;
          this.mode = 'wait';
          this.mt = 0.2;
          this.foot = this.home.i;
          this.y = this.home.now;
          this.tall.kick(-5);
          this.dust(8);
        }
      } else if (this.mode === 'show' && this.mt > 9) {
        this.lap++;
        this.got = 0;
        this.on.fill(0.6);
        this.on[3] = 0;
        this.mode = 'wait';
        this.mt = 0.35;
        this.foot = 0;
        this.y = 0;
        for (const c of this.chunks) c.t = WHOLE;
      }
    }
    this.layRing(dt);
    this.layFigure(dt);
    this.playBand(dt);
    this.show();
  }

  private layRing(dt: number) {
    const { kit } = this;
    this.bar += dt * 3.4;
    for (const p of this.plats) {
      p.dip.step(dt);
      const sway = p.kind === 'bob' ? Math.sin(this.t * 1.9) * 0.05 : Math.sin(this.t * 1.1 + p.i * 1.7) * 0.006;
      p.now = p.y + sway + THREE.MathUtils.clamp(p.dip.value * 0.1, -0.05, 0.02);
      p.node.position.set(0, BASE + p.now, 0);
      p.node.rotation.y = (p.a - this.phi) * DEG;
    }
    kit.get('bar').rotation.y = this.bar;
    // the hurdle breathes a little, so that it is seen to be alive
    kit.get('hurdle').scale.y = 1 + 0.12 * Math.sin(this.t * 2.6);
    this.pads.cone.step(dt);
    kit.get('cone_5').position.y = Math.max(-0.02, this.pads.cone.value * 0.028);
    this.checks.forEach((i, n) => {
      const on = this.got > n ? 1 : 0;
      kit.tint(`flag_${i}`, on);
      kit.get(`flag_${i}`).rotation.y = Math.sin(this.t * 2.3 + n) * 0.22 - (this.plats[i].a - this.phi) * DEG;
    });
    for (const k of this.keys) {
      if (this.mode !== 'run' || this.foot !== 12) k.s.target = 0;
      k.s.step(dt);
      k.node.position.y = -0.004 + k.s.value * 0.011;
    }
    for (const c of this.chunks) {
      if (c.t > -5) c.t += dt;
      const t = Math.max(0, c.t);
      c.node.position.copy(c.home);
      c.node.position.y -= Math.min(1.2, 2.6 * t * t);
      c.node.rotation.set(t * 1.6, 0, t * (c.home.x > 0 ? 1.3 : -1.1));
      if (c.t > -5 && c.t < 0) c.node.position.x += Math.sin(this.t * 60) * 0.0022;
      c.node.visible = t < 0.62;
    }
  }

  private layFigure(dt: number) {
    const { kit } = this;
    const fig = kit.get('fig');
    this.tall.step(dt);
    const s = THREE.MathUtils.clamp(this.tall.value, 0.6, 1.35);
    const loose = this.mode === 'broken' || this.mode === 'rewind';
    const get = (n: string) => kit.get(n);
    const beat = (this.t * BPM) / 60;

    if (this.mode === 'show') {
      const t = this.mt;
      // up, the guitar, the song, and back down
      const up = inOut(win(t, 0.3, 1.1));
      const down = inOut(win(t, 8.2, 8.95));
      const k = up * (1 - down);
      const air = Math.sin(Math.PI * win(t, 0.3, 1.1)) + Math.sin(Math.PI * win(t, 8.2, 8.95));
      const solo = win(t, 1.6, 7.9) > 0 && t < 7.9;
      fig.position.lerpVectors(V.set(0, BASE, RM), MIC, k);
      fig.position.y += air * 0.42 + this.y + (solo ? Math.abs(Math.sin(beat * Math.PI)) * 0.026 : 0);
      // a jump in the middle of the song
      const big = win(t, 5.05, 5.75);
      fig.position.y += 4 * big * (1 - big) * 0.24;
      const whirl = smooth(win(t, 5.05, 5.75)) * Math.PI * 2;
      const facing = t < 1.05 ? Math.PI * smooth(win(t, 0, 0.3)) : t > 8.05 ? 0 : Math.PI * (1 - smooth(win(t, 1.05, 1.4)));
      // a somersault on the way up, about its middle rather than its feet
      const flip = Math.PI * 2 * smooth(win(t, 0.36, 1.04));
      fig.rotation.set(flip, facing + whirl + (solo ? Math.sin(beat * Math.PI * 0.25) * 0.35 : 0), solo ? Math.sin(beat * Math.PI) * 0.07 : 0, 'YXZ');
      if (flip > 0 && t < 1.04) fig.position.add(U.set(0, 0.15, 0)).sub(U.applyEuler(fig.rotation));
      this.held = toward(this.held, t > 1.15 && t < 8 ? 1 : 0, 10, dt);
      const strum = solo ? Math.sin(beat * Math.PI * 2) : 0;
      get('head').rotation.set(solo ? 0.12 + Math.sin(beat * Math.PI * 2) * 0.24 : 0, 0, 0);
      get('arm_l').rotation.set(-0.95 * this.held - air * 1.4, 0, 0.35 * this.held + strum * 0.3 * this.held - air * 0.5);
      get('arm_r').rotation.set(-1.05 * this.held - air * 1.4, 0.4 * this.held, 0.85 * this.held + air * 0.5);
      get('leg_l').rotation.set(solo ? Math.max(0, Math.sin(beat * Math.PI)) * -0.5 : air * 0.7, 0, solo ? -0.16 : 0);
      get('leg_r').rotation.set(solo ? Math.max(0, -Math.sin(beat * Math.PI)) * -0.5 : -air * 0.6, 0, solo ? 0.16 : 0);
      if (solo && Math.floor(beat) !== this.lastHit) {
        this.lastHit = Math.floor(beat);
        this.notes(MIC.x + 0.1, DY + 0.26, MIC.z + 0.08, 2);
        if (this.lastHit % 4 === 0) this.ctx.push(V.set((Math.random() - 0.5) * 1.2, 0, 0.95), 0.8, 0.22);
      }
      if (dt > 0 && t > 1.55 && t - dt <= 1.55) this.confetti(70);
      if (dt > 0 && t > 5.7 && t - dt <= 5.7) {
        this.confetti(60);
        this.thump.kick(14);
        this.ctx.kick(0.4);
        this.ctx.push(V.set(0, 0, 1), 1.5, 0.5);
        this.cymbals.forEach((c) => c.s.kick(7));
      }
    } else {
      this.held = toward(this.held, 0, 10, dt);
      fig.position.set(0, BASE + this.y, RM);
      fig.rotation.set(0, loose ? fig.rotation.y : 1.02, 0, 'YXZ');
      if (!loose) {
        const moving = this.mode === 'run' ? Math.min(1, this.rate / PACE) : 0;
        const air = this.foot < 0;
        const step = Math.sin(this.stride) * 0.95 * moving;
        this.spin.target = air ? 1 : 0;
        this.spin.step(dt);
        const a = this.spin.value;
        get('leg_l').rotation.set(lerp(step, 0.75, a), 0, 0);
        get('leg_r').rotation.set(lerp(-step, -0.85, a), 0, 0);
        get('arm_l').rotation.set(lerp(-step, -2.6, a), 0, -0.08);
        get('arm_r').rotation.set(lerp(step, -2.5, a), 0, 0.08);
        get('head').rotation.set(air ? -0.12 : 0.05 * Math.sin(this.stride * 2) * moving, this.mode === 'wait' ? -0.7 : -0.1, 0);
        fig.rotation.x = 0.1 * moving * (air ? 0.3 : 1);
      }
    }
    // a little larger on the stage, which is further away
    const grown = lerp(1, 1.18, smooth(clamp01((RM - fig.position.z) / (RM - MIC.z))));
    fig.scale.set(grown / Math.sqrt(s), grown * s, grown / Math.sqrt(s));

    // the guitar: on its stand, or in its hands
    this.twang.step(dt);
    const guitar = kit.get('guitar');
    fig.updateMatrix();
    H.compose(V.set(-0.012, 0.128, 0.066), Q.setFromEuler(E.set(-0.1, 0, -1.12)), U.setScalar(0.8));
    M.multiplyMatrices(fig.matrix, H).decompose(V, Q, U);
    const h = smooth(clamp01(this.held));
    guitar.position.lerpVectors(this.guitarHome.p, V, h);
    guitar.position.y += Math.sin(h * Math.PI) * 0.1;
    guitar.quaternion.slerpQuaternions(this.guitarHome.q, Q, h);
    guitar.rotateZ(this.twang.value * 0.12 * (1 - h));
    guitar.scale.setScalar(lerp(1, 0.8 * grown, h));
  }

  private playBand(dt: number) {
    const { kit } = this;
    const beat = (this.t * BPM) / 60;
    const live = this.reduced ? 0 : 1;
    this.roll = Math.max(0, this.roll - dt);
    this.thump.step(dt);
    // drums
    const d = this.on[0] * live;
    const pulse = (k: number) => Math.pow(0.5 + 0.5 * Math.cos(k * Math.PI * 2), 8);
    const boom = pulse(beat / 2) * d;
    const kick = kit.get('kick');
    kick.scale.set(1 + boom * 0.035, 1 + boom * 0.035, 1 + boom * 0.06 + Math.max(0, this.thump.value * 0.02));
    (['l', 'r'] as const).forEach((n, i) => {
      const fast = this.roll > 0;
      const hit = fast ? 0.5 + 0.5 * Math.cos(this.t * 62 + i * Math.PI) : Math.pow(0.5 + 0.5 * Math.cos((beat + i * 0.5) * Math.PI * 2), 3) * Math.max(d, 0.0001);
      const stick = kit.get(`stick_${n}`);
      const reach = Math.max(d, fast ? 1 : 0);
      stick.position.set((i ? 0.066 : -0.066) + (fast ? Math.sin(this.t * 7 + i) * 0.03 : i ? 0 : -0.1 * d * (Math.floor(beat) % 2)), DY + 0.462, -0.23 - 0.1);
      stick.rotation.set(0.66 - (1 - hit) * 0.75 * reach, i ? 0.1 : -0.1, 0);
      const tom = kit.get(i ? 'tom_r' : 'tom_l');
      tom.position.y = DY + 0.325 - hit * 0.006 * reach;
    });
    if (d > 0.5 && dt > 0) {
      const b = Math.floor(beat);
      if (b !== Math.floor(beat - (dt * BPM) / 60)) {
        this.cymbals[0].s.kick(1.4);
        if (b % 8 === 0) this.cymbals[1].s.kick(4);
        if (b % 8 === 4) this.cymbals[2].s.kick(4);
      }
    }
    for (const c of this.cymbals) {
      c.s.step(dt);
      kit.get(c.n).rotation.set(0.14 + c.s.value * 0.09, 0, (c.n === 'cym_r' ? -0.16 : 0.12) + c.s.value * 0.05);
    }
    // speakers
    const loud = this.on[1] * live * Math.pow(0.5 + 0.5 * Math.cos(beat * Math.PI * 2), 5) + this.thump.value * 0.6;
    kit.get('cones').position.z = THREE.MathUtils.clamp(loud * 0.012, -0.008, 0.022);
    // the keyboard rocks, the lights look about
    if (!this.tasks.has('note')) kit.get('keyboard').rotation.x = 9 * DEG + Math.sin(beat * Math.PI) * 0.025 * this.on[2] * live;
    const show = this.mode === 'show' && this.mt > 0.8 ? 1 : 0;
    const light = (this.beams[0].material as THREE.ShaderMaterial).uniforms.uK;
    const bright = this.on[2] * (show ? 1 : 0.62);
    light.value = this.reduced ? bright : toward(light.value, bright, 4, dt);
    for (let i = 0; i < 4; i++) {
      const can = kit.get(`can_${i}`);
      const to = (0.03 - can.position.x) * 0.9;
      can.rotation.set(-0.42 - Math.sin(this.t * (show ? 2.1 : 0.7) + i * 1.3) * 0.17 * live, 0, to + Math.sin(this.t * (show ? 1.7 : 0.55) + i * 2) * 0.28 * live);
      this.beams[i].visible = light.value > 0.01;
    }
  }

  private show() {
    const lit = this.mode === 'show';
    const beat = (this.t * BPM) / 60;
    if (lit) this.bars.forEach((_, i) => (this.bars[i] = 0.22 + 0.7 * Math.abs(Math.sin(i * 1.7 + Math.floor(this.t * 8) * 2.3)) * (0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.cos(beat * Math.PI * 2), 2))));
    const mode: ScreenState['mode'] = lit ? 'show' : this.mode === 'broken' || this.mode === 'rewind' ? 'broken' : this.tapped < 0 && this.got === 0 ? 'ready' : 'run';
    const at = Math.round(clamp01(this.phi / 360) * 40) / 40;
    const words = this.mt > 5.7 || this.reduced ? '4,500+ VISITS' : 'LIVE';
    const key = lit ? `show${this.reduced ? 0 : Math.floor(this.t * 8)}` : `${mode}${this.lap}${this.got}${at}`;
    if (key === this.drawn) return;
    this.drawn = key;
    this.pics.screen.draw((g, w, h) => drawScreen(g, w, h, { mode, lap: this.lap, got: this.got, of: this.checks.length, at, bars: this.bars, words, touch: this.touch }, this.fonts));
  }

  assemble(k: number) {
    super.assemble(k);
    for (const b of this.beams) b.visible = k > 0.9;
  }

  shadows(pen: ShadowPen) {
    pen(0, -0.08, 0.56, 0.36, 0, 0.5, 1);
    for (const s of [-1, 1]) pen(s * 0.685, -0.02, 0.12, 0.12, 0, 0.5, 1);
    for (const p of this.plats) {
      const a = (p.a - this.phi) * DEG;
      pen(Math.sin(a) * RM, Math.cos(a) * RM, (p.to - p.from) * DEG * RM * 0.46, 0.1, a, 0.3, 1);
    }
  }

  dispose() {
    super.dispose();
    this.pics.screen.texture.dispose();
    this.beams[0]?.geometry.dispose();
  }
}
