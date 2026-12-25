import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createSolidMaterial } from '../stipple/materials';
import { createPicture, createPrint, printFonts, rigid, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { Keyboard, layKeys } from './keyboard';
import { ASK, BUBBLE, BUTTON, FLOW, INFO, LCD, REPLIES, ROWS, SCREEN, TIERS, TILE, drawBar, drawBubble, drawInfo, drawLcd, drawMark, drawScreen, drawTile, type Patient, type PhoneState } from './aasha.screens';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { Carry, EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Aasha: a text message, all the way from an ordinary phone to a list.
 *
 * A check-in rings the phone. It is answered with a key, and the reply is a
 * thing: it leaves the phone, the mast catches it, it rides down the wire and
 * drops into the display, where one patient's tile is turned over and moves to
 * its new place, because the list is ordered by severity. Turned over, the
 * message tells what happens to it on the way.
 *
 * The visitor can answer, send, throw the message at the mast, or drop it
 * into the slot by hand. If nobody does, the phone answers by itself.
 */

/**
 * quiet: nothing on its way; ring: a check-in arrives; draft: waiting for an
 * answer; fly: from the phone to the mast; mast: caught; wire: riding down;
 * drop: into the slot; hand: the visitor has it; loose: thrown; lost: missed
 */
type Phase = 'quiet' | 'ring' | 'draft' | 'fly' | 'mast' | 'wire' | 'drop' | 'hand' | 'loose' | 'lost';

const G = 7;
/** the message on the wire, against its size beside the phone */
const TINY = 0.62;
/** how far below the wheel its middle hangs, at full size */
const HANG = 0.21;
/** on the display's sheet */
const MM = 0.962 / SCREEN.w;
const YOU = 0;

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const Q = new THREE.Quaternion();
const R = new THREE.Quaternion();
const TEXT: Carry = { print: 'message', at: new THREE.Vector3(-0.71, 0.88, 0.16), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.4), w: 0.4, h: 0.225, fresh: true };
const LAMP: Carry = { at: new THREE.Vector3(-0.13, 1.62, -0.5), w: 0.1, h: 0.1, fresh: true };
const E = new THREE.Euler();
const Z = new THREE.Vector3(0, 0, 1);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

interface Tile {
  p: Patient;
  mesh: THREE.Mesh;
  print: Print;
  /** its row, how far it stands off the glass, and which side is up (half turns) */
  row: Spring;
  out: Spring;
  turn: Spring;
  back: boolean;
}

export async function createAasha(ctx: SceneContext): Promise<StageScene> {
  const s = new Aasha(ctx, 240);
  await s.build();
  return s;
}

class Aasha extends Sculpture {
  readonly origin = new THREE.Vector3(-0.1, 1.2, -0.3);
  readonly posts: Post[] = [
    { x: -0.7, z: 0.16, r: 0.27, y0: 0, y1: 1.1 },
    { x: -0.13, z: -0.53, r: 0.13, y0: 0, y1: 1.4 },
    ...[0.24, 0.6, 0.98].map((x) => ({ x, z: 0.06 + (x - 0.61) * 0.2, r: 0.16, y0: 0.28, y1: 1.04 })),
  ];
  private fonts!: Fonts;
  private pics!: { lcd: Print; bubble: Print };
  private keyboard!: Keyboard;
  private readonly phone: PhoneState = { screen: 'idle', pick: -1, clock: '' };

  private phase: Phase = 'quiet';
  private pt = 0;
  /** until something happens by itself (s) */
  private wait = 1;
  private played = false;
  /** the pointer rests on the phone or on the message: the answer is the visitor's */
  private near = false;
  private round = 0;
  private late = false;

  // the message
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly from = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly spin = new THREE.Vector3();
  private readonly held = new THREE.Vector3();
  private readonly size = new Spring(0, { frequency: 4.2, damping: 0.5 });
  private readonly swing = new Spring(0, { frequency: 1.5, damping: 0.13 });
  private readonly puff = new Spring(0, { frequency: 5, damping: 0.25 });
  private ride = 0;
  private rideV = 0;
  /** turned over and held up to be read: 0..1 */
  private readonly read = new Spring(0, { frequency: 2.2, damping: 0.74 });
  private reading = false;
  private bounced = false;

  // what it travels through
  private buzz = 0;
  private readonly hum = new Spring(0, { frequency: 3.2, damping: 0.2 });
  private readonly waves = [0, 0, 0];
  private readonly calls: number[] = [];
  private readonly leanX = new Spring(0, { frequency: 1.25, damping: 0.075 });
  private readonly leanZ = new Spring(0, { frequency: 1.25, damping: 0.075 });
  private wire!: THREE.Mesh;
  private readonly twang = new Spring(0, { frequency: 3.4, damping: 0.09 });
  private slack = -1;
  private readonly dip = new Spring(0, { frequency: 3.6, damping: 0.2 });
  private readonly steth = new Spring(0, { frequency: 0.92, damping: 0.06 });
  private readonly stethZ = new Spring(0, { frequency: 0.92, damping: 0.06 });
  private readonly tiles: Tile[] = [];
  private readonly home = { phone: new THREE.Quaternion(), desk: new THREE.Quaternion() };

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.5, el: 13 } : { top: 1.64, el: 11.5 };
  }

  async build() {
    const none = Object.fromEntries('led beacon hook wave_0 steth phone_solid'.split(' ').map((n) => [n, { hull: 0 }]));
    const [kit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'aasha', { '@shell': { albedo: 1.14 }, '@mid': { albedo: 0.8 }, '@dark': { albedo: 0.4 }, ...none, wave_0: { hull: 0.8 }, desk_solid: { hull: 0.8, poked: false }, msg: { hull: 1, depth: 0.12, poked: false } }),
      printFonts(),
    ]);
    this.use(kit);
    this.fonts = fonts;
    const own = (m: THREE.ShaderMaterial) => kit.own(m);

    const once = (w: number, h: number, scale: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
      const pr = createPrint(w, h, scale);
      pr.draw(draw);
      return pr.texture;
    };
    this.pics = { lcd: createPrint(LCD.w, LCD.h, 2), bubble: createPrint(BUBBLE.w, BUBBLE.h, 1.5) };
    kit.get('lcd').material = own(rigid(createPicture(this.pics.lcd.texture, { gloss: 0.35 })));
    kit.get('sheet_msg').material = own(rigid(createPicture(this.pics.bubble.texture, { transparent: true })));
    kit.get('sheet_info').material = own(rigid(createPicture(once(INFO.w, INFO.h, 3, (g, w, h) => drawInfo(g, w, h, fonts)), { transparent: true })));
    kit.get('sheet_sticker').material = own(createPicture(once(300, 150, 1.5, (g, w, h) => drawBar(g, w, h, fonts)), { lit: 0.3, transparent: true }));
    kit.get('sheet_logo').material = own(createPicture(once(250, 250, 1.5, (g, w, h) => drawMark(g, w, h, fonts)), { transparent: true }));
    const screen = kit.get('screen');
    screen.material = own(rigid(createPicture(once(SCREEN.w, SCREEN.h, 1.6, (g, w, h) => drawScreen(g, w, h, fonts)), { gloss: 0.05 })));
    this.paint();
    this.write(-1);

    this.keyboard = new Keyboard(
      layKeys(
        [
          { keys: [{ c: 'c', text: 'C', w: 1.44, tone: 'grey' }, { c: '\n', text: 'Send', w: 2.88, tone: 'green' }] },
          { keys: [{ c: '1', w: 1.44 }, { c: '2', sub: 'ABC', w: 1.44 }, { c: '3', sub: 'DEF', w: 1.44 }] },
          { keys: [{ c: '4', sub: 'GHI', w: 1.44 }, { c: '5', sub: 'JKL', w: 1.44 }, { c: '6', sub: 'MNO', w: 1.44 }] },
          { keys: [{ c: '7', sub: 'PQRS', w: 1.44 }, { c: '8', sub: 'TUV', w: 1.44 }, { c: '9', sub: 'WXYZ', w: 1.44 }] },
          { keys: [{ c: '*', w: 1.44, tone: 'grey' }, { c: '0', w: 1.44 }, { c: '#', w: 1.44, tone: 'grey' }] },
        ],
        0.0985,
        0.0105,
        0.021,
        6,
      ),
      fonts,
      own,
    );
    this.keyboard.mesh.position.y = 0.001;
    kit.get('keypad').add(this.keyboard.mesh);

    this.lay(screen);
    this.string();
    for (const n of ['wave_0', 'wave_1', 'wave_2', 'led', 'msg']) kit.uniforms(n).uTintColor.value.set('#26D980');
    kit.tint('msg', 1);
    this.home.phone.copy(kit.get('phone').quaternion);
    this.home.desk.copy(kit.get('desk').quaternion);
    kit.get('hook').visible = false;
    kit.get('msg').visible = false;
    this.handles();
    this.offer();
  }

  // -------------------------------------------------------------------------
  // the display
  // -------------------------------------------------------------------------

  /** the tiles on the glass, in the order they are listed at first */
  private lay(screen: THREE.Mesh) {
    const patients: Patient[] = [
      { no: 7, weeks: 27, tier: 0, when: '3 days ago', past: [1, 0, 1, 0] },
      { no: 3, weeks: 31, tier: 2, when: '2 h ago', past: [0, 1, 1, 2] },
      { no: 12, weeks: 22, tier: 1, when: '5 h ago', past: [0, 0, 1, 1] },
      { no: 9, weeks: 35, tier: 0, when: '1 h ago', past: [1, 1, 0, 0] },
    ];
    const g = slab(TILE.w * MM, TILE.h * MM, 0.017);
    const order = this.order(patients);
    patients.forEach((p, i) => {
      const print = createPrint(TILE.w, TILE.h * 2 + TILE.strip, 1.4);
      print.draw((c) => drawTile(c, p, this.fonts));
      const mesh = new THREE.Mesh(g, this.kit.own(rigid(createPicture(print.texture, { lit: 0.22 }))));
      mesh.name = `tile_${i}`;
      const row = order.indexOf(i);
      screen.add(mesh);
      this.tiles.push({ p, mesh, print, row: new Spring(row, { frequency: 2.1, damping: 0.68 }), out: new Spring(0, { frequency: 3.4, damping: 0.6 }), turn: new Spring(0, { frequency: 1.7, damping: 0.6 }), back: false });
    });
    this.place();
  }

  /** by severity, and what has just come in first among its equals */
  private order(list: Patient[]) {
    return list.map((_, i) => i).sort((a, b) => list[b].tier - list[a].tier || a - b);
  }

  private place() {
    for (const t of this.tiles) {
      const y = SCREEN.h / 2 - (ROWS.y + ROWS.h / 2 + t.row.value * ROWS.pitch);
      t.mesh.position.set((ROWS.x + ROWS.w / 2 - SCREEN.w / 2) * MM, y * MM, 0.0125 + Math.max(0, t.out.value) * 0.1 + Math.abs(Math.sin(t.turn.value * Math.PI)) * 0.05);
      t.mesh.rotation.x = t.turn.value * Math.PI;
    }
  }

  /** the reply is in: the tile is turned over, and the list put in order */
  private sort(pick: number) {
    const you = this.tiles[YOU];
    const before = this.order(this.tiles.map((t) => t.p)).indexOf(YOU);
    you.p.tier = REPLIES[pick].tier;
    you.p.when = 'Now';
    you.p.fresh = true;
    you.p.past = [...you.p.past.slice(-5), REPLIES[pick].tier];
    const order = this.order(this.tiles.map((t) => t.p));
    const at = order.indexOf(YOU);
    const show = () => you.print.draw((c) => drawTile(c, you.p, this.fonts));
    if (this.reduced) {
      show();
      this.tiles.forEach((t, i) => {
        t.row.snap(order.indexOf(i));
        t.out.snap(0);
      });
      this.place();
    } else {
      you.out.target = 1;
      // once round, and it says something new when only its edge shows
      you.turn.snap(you.turn.value);
      you.turn.target = you.back ? 1 : 2 * Math.round(you.turn.value / 2) + 2;
      you.back = false;
      this.tasks.after('print', 0.16, show);
      this.tasks.after('rank', 0.42, () => this.tiles.forEach((t, i) => (t.row.target = order.indexOf(i))));
      this.tasks.after('press', 1.05, () => {
        you.out.target = 0;
        this.dip.kick(-0.5);
        this.steth.kick(0.7);
      });
    }
    const where = ['first', 'second', 'third', 'last'][at];
    if (this.played) this.ctx.say(`The reply has arrived. Patient 7 is marked ${TIERS[you.p.tier].name.toLowerCase()} and is ${at === before ? 'still' : 'now'} ${where} in the list.`);
    this.tasks.after('settle', 9, () => {
      you.p.fresh = false;
      you.p.when = 'Just now';
      show();
    });
  }

  private flip(t: Tile) {
    t.back = !t.back;
    const to = Math.round(t.turn.target) + (t.back ? 1 : -1);
    if (this.reduced) t.turn.snap(to);
    else t.turn.target = to;
    this.place();
    if (t.back) this.tasks.after(`back${t.p.no}`, 6, () => t.back && this.flip(t));
  }

  // -------------------------------------------------------------------------
  // the wire
  // -------------------------------------------------------------------------

  private readonly rings = 26;
  private string() {
    const n = this.rings;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 5 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 5 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < 5; j++) {
        const [a, b] = [i * 5 + j, i * 5 + ((j + 1) % 5)];
        idx.push(a, b, a + 5, b, b + 5, a + 5);
      }
    g.setIndex(idx);
    this.wire = new THREE.Mesh(g, this.kit.own(createSolidMaterial({ face: ['#8A918C', '#2B302D'], side: ['#8A918C', '#2B302D'], spec: 0.1 })));
    this.wire.frustumCulled = false;
    this.art.add(this.wire);
    this.hang(true);
  }

  /** where the wire is at t (0 the mast, 1 the display), with whatever weighs on it */
  private along(t: number, out: THREE.Vector3) {
    out.lerpVectors(A, B, t);
    const load = this.phase === 'wire' ? 0.05 * 4 * this.ride * (1 - this.ride) : 0;
    const s = Math.min(0.999, Math.max(0.001, this.ride));
    out.y -= 0.022 * 4 * t * (1 - t) + load * (t < s ? t / s : (1 - t) / (1 - s)) - this.twang.value * 0.05 * Math.sin(Math.PI * t);
    return out;
  }

  private ends() {
    this.art.updateWorldMatrix(true, false);
    for (const [n, v] of [['wire_a', A], ['wire_b', B]] as const) {
      const o = this.kit.get(n);
      o.updateWorldMatrix(true, false);
      this.art.worldToLocal(v.setFromMatrixPosition(o.matrixWorld));
    }
  }

  private hang(force = false) {
    this.ends();
    const key = A.x * 91 + A.y * 37 + A.z * 53 + B.y * 71 + B.x * 13 + this.twang.value * 7 + (this.phase === 'wire' ? this.ride * 11 : 0);
    if (!force && Math.abs(key - this.slack) < 1e-5) return;
    this.slack = key;
    const pos = this.wire.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.wire.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const n = this.rings;
    // two directions across the wire
    V.subVectors(B, A).normalize();
    const sx = -V.z;
    const sz = V.x;
    const l = Math.hypot(sx, sz) || 1;
    for (let i = 0; i < n; i++) {
      this.along(i / (n - 1), C);
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        nor.setXYZ(i * 5 + j, (sx / l) * c, s, (sz / l) * c);
        pos.setXYZ(i * 5 + j, C.x + (sx / l) * c * 0.0062, C.y + s * 0.0062, C.z + (sz / l) * c * 0.0062);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // the phone
  // -------------------------------------------------------------------------

  private paint() {
    const now = new Date();
    this.phone.clock = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.pics.lcd.draw((g, w, h) => drawLcd(g, w, h, this.phone, this.fonts));
  }

  private write(pick: number) {
    this.phone.pick = pick;
    this.pics.bubble.draw((g, w, h) => drawBubble(g, w, h, pick, this.fonts));
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.pt = 0;
  }

  /** a check-in arrives */
  private ring() {
    if (this.phase !== 'quiet') return;
    this.go('ring');
    this.call(3);
    this.size.snap(0);
    this.write(-1);
    this.phone.screen = 'idle';
    this.tasks.after('ring', this.reduced ? 0 : 0.42, () => {
      this.buzz = 0.75;
      this.phone.screen = 'ask';
      this.paint();
      if (this.played) this.ctx.say(`Check-in on the phone: ${ASK} ${REPLIES.map((r) => r.text).join(', ')}.`);
    });
    this.tasks.after('draft', this.reduced ? 0.02 : 1.0, () => {
      this.go('draft');
      this.kit.get('msg').visible = true;
      this.size.target = 1;
      if (this.reduced) this.size.snap(1);
      this.wait = this.played ? 14 : this.round ? 3.2 : 0.95;
      this.offer();
    });
    this.offer();
  }

  /** a reply is chosen with a key */
  private choose(i: number) {
    if (this.phase !== 'draft') return;
    this.write(i);
    this.paint();
    this.puff.kick(3.2);
    this.wait = this.played ? 14 : 0.7;
    this.offer();
  }

  private send() {
    if (this.phase !== 'draft') return;
    if (this.phone.pick < 0) this.write(0);
    this.phone.screen = 'sending';
    this.paint();
    this.shut();
    if (this.reduced) return this.arrive();
    this.from.copy(this.p);
    this.go('fly');
    this.puff.kick(-4);
    this.hum.kick(-0.7);
    this.offer();
  }

  /** the visitor uses their own keyboard */
  type(k: string) {
    const c = k === 'Enter' ? '\n' : k === 'Backspace' ? 'c' : k;
    if (this.keyboard.find(c) < 0) return false;
    this.played = true;
    this.dial(c);
    return true;
  }

  private dial(c: string) {
    const i = this.keyboard.find(c);
    this.keyboard.tap(i, 0.8);
    this.press(c);
  }

  private press(c: string) {
    if (c === '\n') {
      if (this.phase === 'quiet') this.ring();
      else this.send();
    } else if (c === 'c') {
      if (this.phase === 'draft') {
        this.write(-1);
        this.paint();
        this.offer();
      }
    } else if ('123'.includes(c)) this.choose(+c - 1);
  }

  /** it is in the display's hands */
  private arrive() {
    const pick = this.phone.pick;
    this.kit.get('msg').visible = false;
    this.kit.get('hook').visible = false;
    this.phone.screen = 'sent';
    this.paint();
    this.go('quiet');
    this.sort(pick);
    this.round++;
    this.wait = this.played ? 26 : 8;
    this.tasks.after('idle', 5, () => {
      if (this.phase !== 'quiet') return;
      this.phone.screen = 'idle';
      this.paint();
    });
    this.offer();
  }

  // -------------------------------------------------------------------------
  // the mast
  // -------------------------------------------------------------------------

  /** the arcs light up from the inside out, `n` times */
  private call(n: number) {
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) this.calls.push(0.02 + i * 0.3 + j * 0.085, j);
  }

  private head(out: THREE.Vector3) {
    const w = this.kit.get('wave_0');
    w.updateWorldMatrix(true, false);
    return this.art.worldToLocal(out.setFromMatrixPosition(w.matrixWorld));
  }

  private caught() {
    this.go('mast');
    this.from.copy(this.p);
    this.call(2);
    this.leanX.kick(-0.55);
    this.leanZ.kick(-0.3);
    this.puff.kick(-3);
    this.offer();
  }

  // -------------------------------------------------------------------------
  // the message
  // -------------------------------------------------------------------------

  /** where it hovers beside the phone, turned as the phone is */
  private perch(out: THREE.Vector3) {
    const e = this.kit.get('exit');
    e.updateWorldMatrix(true, false);
    this.art.worldToLocal(out.setFromMatrixPosition(e.matrixWorld));
    out.x += 0.1;
    out.y += 0.225 + Math.sin(this.t * 1.9) * 0.008;
    out.z += 0.06;
    return out;
  }

  private open() {
    if (!this.kit.get('msg').visible) return;
    this.reading = true;
    this.read.target = 1;
    if (this.reduced) this.read.snap(1);
    this.ctx.say(`${FLOW.title}. ${FLOW.steps.join(' ')}`);
    this.tasks.after('shut', 16, () => this.shut());
    this.offer();
  }

  private shut() {
    if (!this.reading) return;
    this.reading = false;
    this.read.target = 0;
    if (this.reduced) this.read.snap(0);
    this.tasks.stop('shut');
    this.offer();
  }

  private take(hand: Hand) {
    if (this.reduced || this.reading || !['draft', 'fly', 'loose', 'lost'].includes(this.phase)) return null;
    if (this.phone.pick < 0) this.write(0);
    this.played = true;
    this.go('hand');
    this.tasks.stop('back');
    this.phone.screen = 'sending';
    this.paint();
    const off = this.p.clone().sub(hand.at);
    this.held.copy(this.p);
    return {
      move: (h: Hand) => void this.held.copy(h.at).add(off.multiplyScalar(0.94)),
      release: (h: Hand) => {
        this.v.copy(h.v).clampLength(0, 5);
        this.spin.set(-this.v.z, 0, -this.v.x).multiplyScalar(1.6);
        this.bounced = false;
        this.go('loose');
      },
    };
  }

  /** thrown: the mast takes it if it comes near, and so does the slot */
  private toss(dt: number) {
    const { p, v } = this;
    v.y -= G * dt;
    p.addScaledVector(v, dt);
    this.head(U);
    const near = p.distanceTo(U);
    if (near < 0.34) return this.caught();
    // a mast pulls at what is meant for it
    if (near < 0.75) v.addScaledVector(V.subVectors(U, p).normalize(), dt * 16);
    const slot = this.kit.get('slot');
    slot.updateWorldMatrix(true, false);
    this.art.worldToLocal(C.setFromMatrixPosition(slot.matrixWorld));
    if (v.y < 0 && Math.abs(p.y - C.y - 0.16) < 0.12 && Math.hypot(p.x - C.x, p.z - C.z) < 0.26) {
      this.go('drop');
      this.from.copy(p);
      return;
    }
    const r = Math.hypot(p.x, p.z);
    const floor = r < 1.75 ? 0.14 : -9;
    if (p.y < floor && v.y < 0) {
      p.y = floor;
      v.y *= this.bounced ? 0 : -0.42;
      v.x *= 0.5;
      v.z *= 0.5;
      this.spin.multiplyScalar(0.3);
      if (this.bounced) this.miss();
      this.bounced = true;
    }
    if (p.y < -1.2) this.miss();
  }

  private miss() {
    this.go('lost');
    this.phone.screen = 'lost';
    this.paint();
    this.tasks.after('back', 0.8, () => {
      this.buzz = 0.35;
      this.from.copy(this.p);
      this.phone.screen = 'ask';
      this.paint();
      this.go('draft');
      this.late = true;
      this.wait = 14;
      this.offer();
    });
  }

  // -------------------------------------------------------------------------
  // the visitor
  // -------------------------------------------------------------------------

  private handles() {
    const kit = this.kit;
    const mine = (fn: () => void) => {
      this.played = true;
      fn();
    };
    const hover = (on: boolean) => (this.near = on);
    this.part('hit_keys', {
      hint: () => (this.phase === 'draft' ? (this.phone.pick < 0 ? 'Press 1, 2 or 3' : 'Press Send') : this.phase === 'quiet' ? 'Press Send' : ''),
      keys: true,
      hover,
      press: (at) => {
        const i = this.keyboard.at(kit.get('keypad').worldToLocal(this.art.localToWorld(V.copy(at))));
        this.keyboard.tap(i);
        mine(() => this.press(this.keyboard.board.keys[i].c));
      },
      click: () => {},
    });
    this.part('hit_phone', { hint: '', hover, click: () => (this.buzz = 0.4) });
    this.part('hit_tower', {
      hint: 'Shake it',
      cursor: 'grab',
      click: () => {
        this.call(2);
        this.leanX.kick(-0.8);
        this.leanZ.kick(0.5);
      },
      grab: () => ({
        move: (h) => {
          const t = kit.get('tower').position;
          this.leanZ.target = THREE.MathUtils.clamp(-(h.at.x - t.x) * 0.34, -0.2, 0.2);
          this.leanX.target = THREE.MathUtils.clamp((h.at.z - t.z) * 0.2, -0.14, 0.14);
        },
        release: () => {
          this.leanX.target = this.leanZ.target = 0;
          this.call(1);
        },
      }),
    });
    this.part('hit_desk', { hint: '', click: (at) => this.ctx.poke(at, 0.6) });
    this.part('hit_steth', { hint: '', click: () => (this.steth.kick(3.2), this.stethZ.kick(1.6)) });
    for (const t of this.tiles) this.parts.push({ meshes: [t.mesh], hint: () => (t.back ? 'Turn it back' : 'Symptom timeline'), click: () => this.flip(t) });
    const b = new THREE.Mesh(new THREE.PlaneGeometry(BUTTON.w * MM, BUTTON.h * MM), UNSEEN);
    b.position.set((BUTTON.x + BUTTON.w / 2 - SCREEN.w / 2) * MM, (SCREEN.h / 2 - BUTTON.y - BUTTON.h / 2) * MM, 0.012);
    kit.get('screen').add(b);
    this.parts.push({ meshes: [b], hint: () => (this.phase === 'quiet' ? 'Send a check-in' : ''), click: () => mine(() => this.ring()) });
    this.parts.push({
      meshes: [kit.get('msg')],
      hint: () => (this.reading ? 'Turn it back' : 'Turn it over, or throw it'),
      liftable: true,
      hover,
      click: () => mine(() => (this.reading ? this.shut() : this.open())),
      grab: (hand) => this.take(hand),
    });
  }

  private offer() {
    const list = this.actions;
    list.length = 0;
    const add = (id: string, label: string, run: () => void) =>
      list.push({
        id,
        label,
        run: () => {
          this.played = true;
          run();
        },
      });
    if (this.phase === 'draft') {
      REPLIES.forEach((r, i) =>
        add(['one', 'two', 'three'][i], `Answer: ${r.text}`, () => {
          this.dial(String(i + 1));
          this.tasks.after('send', this.reduced ? 0.02 : 0.5, () => this.dial('\n'));
        }),
      );
      add('read', this.reading ? 'Turn the message back' : 'Read how a message travels', () => (this.reading ? this.shut() : this.open()));
    } else if (this.phase === 'quiet') add('one', 'Send a check-in to the phone', () => this.ring());
    add('tile', 'Turn over a patient’s tile', () => this.flip(this.tiles[YOU]));
    this.ctx.changed();
  }

  tech(id: string | null) {
    if (!id) return;
    if (id === 'claude') {
      if (this.kit.get('msg').visible) this.open();
      else this.ring();
    } else if (id === 'twilio' || id === 'fastapi') {
      this.call(2);
      this.buzz = 0.4;
    } else this.tiles.forEach((t, i) => !t.back && this.tasks.after(`f${i}`, i * 0.09, () => this.flip(t)));
  }

  // -------------------------------------------------------------------------
  // time
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      if (this.phase === 'quiet') this.ring();
      return;
    }
    if (this.phase === 'quiet') this.wait = mode === 'first' ? 0.25 : 1;
  }

  protected tick(dt: number, m: Motion) {
    const now = new Date();
    if (this.here && this.phone.clock && this.phone.clock !== `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`) this.paint();

    if (this.here && dt > 0 && !this.reduced && !this.reading) {
      this.pt += dt;
      if (this.phase === 'quiet' || this.phase === 'draft') this.wait -= dt;
      // and it doesn't answer for somebody whose hand is there already
      if (this.phase === 'draft' && this.near) this.wait = Math.max(this.wait, 2.5);
      if (this.wait <= 0) {
        if (this.phase === 'quiet') {
          if (this.played && this.round) this.played = false;
          this.ring();
        } else if (this.phase === 'draft') this.dial(this.phone.pick < 0 ? String(([2, 1, 3, 1][this.round % 4])) : '\n');
      }
    }
    this.keyboard.update(dt);
    this.signal(dt, m);
    this.carry(dt, m);
    this.hang();
    for (const t of this.tiles) {
      if (t.row.settled && t.out.settled && t.turn.settled) continue;
      t.row.step(dt);
      t.out.step(dt);
      t.turn.step(dt);
    }
    this.place();
  }

  /** the phone buzzes, the arcs light up, the mast and the display give way */
  private signal(dt: number, m: Motion) {
    const { kit } = this;
    this.buzz = Math.max(0, this.buzz - dt);
    this.hum.step(dt);
    const on = this.buzz > 0 && !this.reduced ? 1 : 0;
    const phone = kit.get('phone');
    phone.quaternion.copy(this.home.phone).multiply(R.setFromEuler(E.set(this.hum.value * 0.12, 0, on * Math.sin(this.t * 150) * 0.013)));
    phone.position.y = 0.088 + on * Math.abs(Math.sin(this.t * 74)) * 0.005;
    kit.tint('led', this.buzz > 0 && Math.sin(this.t * 30) > 0 ? 1 : 0);

    for (let i = 0; i < this.calls.length; ) {
      this.calls[i] -= dt || (this.reduced ? 1 : 0);
      if (this.calls[i] > 0) {
        i += 2;
        continue;
      }
      this.waves[this.calls[i + 1]] = 1;
      this.calls.splice(i, 2);
    }
    this.waves.forEach((w, i) => {
      if (w <= 0) return;
      const k = (this.waves[i] = Math.max(0, w - dt * 2.4));
      kit.tint(`wave_${i}`, smooth(Math.min(1, k * 1.8)));
      kit.get(`wave_${i}`).scale.setScalar(this.reduced ? 1 : 1 + 0.2 * k * k);
    });
    for (const s of [this.leanX, this.leanZ, this.twang, this.dip]) s.step(dt);
    kit.get('tower').rotation.set(this.leanX.value * 0.12, 0, this.leanZ.value * (this.leanZ.target ? 0.55 : 0.2));
    const desk = kit.get('desk');
    desk.position.y = Math.min(0.012, this.dip.value * 0.03);
    desk.quaternion.copy(this.home.desk).multiply(R.setFromEuler(E.set(this.dip.value * 0.03, 0, 0)));
    this.steth.target = THREE.MathUtils.clamp(-m.ax * 0.05, -0.5, 0.5);
    this.stethZ.target = THREE.MathUtils.clamp(m.az * 0.05, -0.4, 0.4);
    this.steth.step(dt);
    this.stethZ.step(dt);
    kit.get('steth').rotation.set(this.stethZ.value * 0.5, 0, Math.max(-0.05, this.steth.value * 0.5));
  }

  /** the message, wherever it is */
  private carry(dt: number, m: Motion) {
    const { kit, p, q } = this;
    const msg = kit.get('msg');
    if (!msg.visible) return;
    this.size.step(dt);
    this.puff.step(dt);
    const still = this.reading ? 0 : dt;
    let s = Math.max(0.001, this.size.value);
    const hook = kit.get('hook');
    hook.visible = this.phase === 'wire' || (this.phase === 'mast' && this.pt > 0.2);
    this.ends();

    if (this.phase === 'draft') {
      this.perch(V);
      if (this.late) {
        // it was dropped and comes back by itself
        const u = clamp01(this.pt / 0.6);
        p.lerpVectors(this.from, V, inOut(u));
        p.y += Math.sin(u * Math.PI) * 0.3;
        if (u >= 1) this.late = false;
      } else p.copy(V);
      Q.setFromEuler(E.set(-0.06, 0.2 + Math.sin(this.t * 1.3) * 0.05, Math.sin(this.t * 1.7) * 0.03, 'YXZ'));
      q.slerp(Q, 1 - Math.exp(-14 * Math.max(dt, 0.001)));
      if (this.pt < 0.05 && !this.late) q.copy(Q);
    } else if (this.phase === 'fly') {
      const u = clamp01(this.pt / 0.82);
      this.head(U);
      const k = inOut(u);
      // up in front of the phone, over, and into the arcs
      const over = C.set(lerp(this.from.x, U.x, 0.35), Math.max(this.from.y, U.y) + 0.34, lerp(this.from.z, U.z, 0.3) + 0.12);
      const v = 1 - k;
      p.set(this.from.x * v * v + 2 * over.x * v * k + U.x * k * k, this.from.y * v * v + 2 * over.y * v * k + U.y * k * k, this.from.z * v * v + 2 * over.z * v * k + U.z * k * k);
      q.setFromEuler(E.set(-0.06 - Math.sin(k * Math.PI) * 0.5, 0.2 * (1 - k) + k * Math.PI * 2, -Math.sin(k * Math.PI) * 0.35, 'YXZ'));
      s *= lerp(1, TINY, smooth(win(k, 0.4, 1)));
      if (dt > 0 && u < 0.95 && Math.random() < dt * 60) this.fx.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, life: 0.7, size: 1.5, accent: true, g: 0.05, drag: 2 });
      if (u >= 1) this.caught();
    } else if (this.phase === 'mast') {
      // from the arcs to the start of the wire
      const u = clamp01((this.pt - 0.16) / 0.3);
      p.lerpVectors(this.from, V.copy(A).setY(A.y - HANG * TINY), smooth(u));
      q.slerp(R.setFromEuler(E.set(0, this.facing(), 0)), 1 - Math.exp(-12 * dt));
      s *= TINY;
      if (u >= 1) {
        this.go('wire');
        this.ride = 0;
        this.rideV = 0.12;
        this.swing.snap(0);
        this.twang.kick(-2);
      }
    } else if (this.phase === 'wire') {
      s *= TINY;
      const before = this.rideV;
      if (this.ride < 1 || this.rideV) this.rideV += 2.5 * still;
      this.rideV *= Math.exp(-0.25 * still);
      this.ride += this.rideV * still;
      if (this.ride > 1) {
        this.ride = 1;
        this.dip.kick(-this.rideV * 0.6);
        this.steth.kick(this.rideV * 0.6);
        // it knocks against the stop once or twice, then it is there
        this.rideV = this.rideV > 0.35 ? this.rideV * -0.26 : 0;
        if (this.pt < 10) this.pt = 10;
      }
      // it hangs, so it swings when the wheel speeds up or stops
      if (still > 0) this.swing.kick((before - this.rideV) * 1.15);
      this.swing.step(still);
      this.along(this.ride, U);
      const a = THREE.MathUtils.clamp(this.swing.value, -1.1, 1.1);
      const yaw = this.facing();
      R.setFromEuler(E.set(0, yaw, 0)).multiply(Q.setFromAxisAngle(Z, a));
      q.copy(R);
      p.set(0, -HANG * TINY, 0).applyQuaternion(R).add(U);
      if (this.pt > 10.42 && Math.abs(this.swing.value) < 0.24) {
        this.go('drop');
        this.from.copy(p);
        this.twang.kick(3.4);
        this.offer();
      }
    } else if (this.phase === 'drop') {
      const u = clamp01(this.pt / 0.34);
      const slot = kit.get('slot');
      slot.updateWorldMatrix(true, false);
      this.art.worldToLocal(C.setFromMatrixPosition(slot.matrixWorld));
      const k = u * u;
      p.set(lerp(this.from.x, C.x, easeOut(clamp01(u * 2.4))), lerp(this.from.y, C.y - 0.24, k), lerp(this.from.z, C.z, easeOut(clamp01(u * 2.4))));
      q.slerp(R.copy(this.home.desk), 1 - Math.exp(-22 * dt));
      s *= Math.min(s, lerp(s, TINY, easeOut(clamp01(u * 2.4))));
      if (u >= 1) {
        this.dip.kick(-1.3);
        this.steth.kick(1.8);
        this.ctx.kick(0.18);
        this.arrive();
      }
    } else if (this.phase === 'hand') {
      const x = p.x;
      const y = p.y;
      p.x = toward(p.x, this.held.x, 20, dt);
      p.y = toward(p.y, Math.max(0.16, this.held.y), 20, dt);
      p.z = toward(p.z, this.held.z, 20, dt);
      if (dt > 0) Q.setFromEuler(E.set(THREE.MathUtils.clamp(((p.y - y) / dt) * 0.12, -0.6, 0.6), 0.1, THREE.MathUtils.clamp(((p.x - x) / dt) * -0.2, -0.8, 0.8)));
      q.slerp(Q, 1 - Math.exp(-10 * dt));
    } else if (this.phase === 'loose' || this.phase === 'lost') {
      const n = Math.max(1, Math.ceil(still / 0.012));
      for (let i = 0; i < n && this.phase === 'loose'; i++) this.toss(still / n);
      const w = this.spin.length();
      if (w > 1e-3 && this.phase === 'loose') q.premultiply(R.setFromAxisAngle(V.copy(this.spin).divideScalar(w), w * still));
    }

    // held up to be read: in front of everything, facing whoever turned it over
    this.read.step(dt);
    const k = clamp01(this.read.value);
    s *= 1 + this.puff.value * 0.12;
    msg.position.copy(p);
    msg.quaternion.copy(q);
    if (k > 0.001) {
      const big = this.ctx.compact() ? 3 : 2.7;
      const e = smooth(k);
      V.set(this.ctx.compact() ? 0 : 0.05, 0.93, 0.72).applyAxisAngle(U.set(0, 1, 0), -m.yaw);
      msg.position.lerp(V, e);
      msg.position.y += Math.sin(e * Math.PI) * 0.12;
      R.setFromEuler(E.set(-0.1, -m.yaw + Math.PI, 0, 'YXZ'));
      // over its long edge, the way a card is turned
      msg.quaternion.slerp(R, e);
      s = lerp(s, big, e);
    }
    msg.scale.setScalar(Math.max(0.001, s));
  }

  /** turned so that it hangs along the wire */
  private facing() {
    return Math.atan2(-(B.z - A.z), B.x - A.x);
  }

  /** a text comes in on the phone, and the signal goes on from the lamp of the mast */
  handover(to: 'next' | 'prev') {
    return to === 'prev' ? TEXT : LAMP;
  }

  shadows(pen: ShadowPen) {
    pen(-0.7, 0.16, 0.36, 0.2, 0.26, 0.5, 1);
    pen(-0.13, -0.53, 0.5, 0.5, 0, 0.34, 0);
    pen(0.61, 0.03, 0.3, 0.19, -0.21, 0.5, 1);
    pen(0.61, 0.06, 0.52, 0.1, -0.21, 0.22, 1);
    if (this.phase === 'hand' || this.phase === 'loose' || this.phase === 'lost') pen(this.p.x, this.p.z, 0.22, 0.1, 0, 0.4 / (1 + this.p.y * 2), 0.5);
  }

  dispose() {
    super.dispose();
    this.keyboard.dispose();
    this.wire.geometry.dispose();
    for (const p of Object.values(this.pics)) p.texture.dispose();
    for (const t of this.tiles) t.print.texture.dispose();
  }
}

/** a thin slab: its front takes the upper part of a picture, its back the middle, its sides the strip at the bottom */
function slab(w: number, h: number, deep: number) {
  const r = 0.018;
  const [x, y] = [w / 2, h / 2];
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: deep - 0.004, bevelThickness: 0.002, bevelSize: 0.002, bevelOffset: -0.002, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(deep - 0.004) / 2);
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const all = TILE.h * 2 + TILE.strip;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / w + 0.5;
    const v = 0.5 - pos.getY(i) / h;
    const n = nor.getZ(i);
    if (n > 0.9) uv.setXY(i, u, 1 - (v * TILE.h) / all);
    // tipped over its long edge, the back stands on its head
    else if (n < -0.9) uv.setXY(i, u, 1 - (TILE.h + (1 - v) * TILE.h) / all);
    else uv.setXY(i, 0.5, (TILE.strip * 0.4) / all);
  }
  return g;
}
