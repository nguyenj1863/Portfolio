import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { env, placeHand, v3, DOWN } from './common';

/**
 * Track A4, Code Ninjas: the turntable becomes a classroom.
 *
 * Two tiny students have programmed the turntable with physical code blocks
 * on a little board: RUN, FOREVER, PLAY. The coder hops on the big run
 * button; the record plays a note and the PLAY block copies itself, and every
 * pass of the loop doubles the copies while the record spins faster. John
 * reaches over, pulls the FOREVER tile off the board, turns it over (the back
 * says REPEAT 3) and slots it back. Run again: three notes, the record stops,
 * the students jump for joy and John claps. Wait a little and the coder
 * tiptoes back to the board and turns the tile to FOREVER again; John sighs,
 * and is a little quicker the next time. The students are original
 * characters, with no brand imagery (no dojo, no belts).
 */

const LABEL: LabelSpec = { title: 'CODE NINJAS', side: 'TRACK 02 · A4', color: '#ff681c', ink: '#0b0b0b' };

const ARM_AWAY = -0.45;
const CX = -0.16;
const CZ = 0.01;
const RECORD_Y = 0.453;
/** the code board: back right, in reach of his left hand */
const BOARD = v3(0.2, 0.403, -0.27);
const BOARD_YAW = -0.2;
/** the board is drawn a size up so its labels read */
const BOARD_SCALE = 1.25;
/** the big run button, front right */
const BUTTON = v3(0.22, 0.403, 0.27);
const BUTTON_TOP = v3(BUTTON.x, 0.432, BUTTON.z);
const CAP_Y = 0.426;
/** the coder stands right of the record, the friend left of it */
const KID_A = v3(0.29, 0.403, 0.1);
const KID_B = v3(-0.58, 0.403, 0.02);
/** where the coder stands to reach the board */
const AT_BOARD = v3(0.32, 0.403, -0.17);
const JOHN = v3(0, 0.8, -0.45);
const A_YAW = -0.5;
const B_YAW = 0.6;
const KID_SCALE = 1.15;
const PLAY_W = 0.1;
const BLOCK_H = 0.03;
const MAX_COPIES = 15;
const PRESS_AT = 0.42;

export const CN_WIDE: CameraPose = {
  target: [-0.1, 0.55, -0.05],
  az: 8,
  el: 20,
  fov: 28,
  fit: [1.67, 1.27],
  frac: [0.55, 0.8],
  shift: [0.29, 0.012],
};
export const CN_COMPACT: CameraPose = {
  target: [-0.1, 0.53, -0.05],
  az: 5,
  el: 26,
  fov: 28,
  fit: [1.5, 1.02],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** 0 → 1 → 0 over k in 0..1 */
const hop = (k: number) => (k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

// ---------------------------------------------------------------- blocks

type LabelKind = 'run' | 'forever' | 'repeat' | 'play';

function drawLabel(g: CanvasRenderingContext2D, w: number, h: number, kind: LabelKind) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#0b0b0b';
  g.strokeStyle = '#0b0b0b';
  g.font = `700 ${Math.round(h * 0.52)}px ${MONO}`;
  g.textBaseline = 'middle';
  const y = h * 0.54;
  if (kind === 'run') {
    g.beginPath();
    g.moveTo(w * 0.08, h * 0.24);
    g.lineTo(w * 0.08, h * 0.82);
    g.lineTo(w * 0.18, h * 0.53);
    g.closePath();
    g.fill();
    g.fillText('RUN', w * 0.26, y);
  } else if (kind === 'forever') {
    g.fillText('FOREVER', w * 0.06, y);
    // a loop arrow
    const cx = w * 0.87;
    g.lineWidth = h * 0.09;
    g.beginPath();
    g.arc(cx, h * 0.53, h * 0.22, -Math.PI * 0.15, Math.PI * 1.4);
    g.stroke();
    g.beginPath();
    g.moveTo(cx + h * 0.31, h * 0.3);
    g.lineTo(cx + h * 0.2, h * 0.53);
    g.lineTo(cx + h * 0.06, h * 0.33);
    g.closePath();
    g.fill();
  } else if (kind === 'repeat') {
    g.fillText('REPEAT 3', w * 0.06, y);
  } else {
    g.fillText('PLAY', w * 0.08, y);
    // a note
    const nx = w * 0.66;
    g.beginPath();
    g.ellipse(nx, h * 0.68, h * 0.13, h * 0.1, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillRect(nx + h * 0.09, h * 0.2, h * 0.06, h * 0.48);
    g.fillRect(nx + h * 0.09, h * 0.2, h * 0.2, h * 0.07);
  }
}

interface Tile {
  g: THREE.Group;
  mat: StudioMaterial;
  pegMat: StudioMaterial;
}

/** a code block: a chunky tile with a peg on top, labelled front (and back) */
function block(kind: LabelKind, w: number, h: number, style: string, back?: LabelKind): Tile {
  const g = new THREE.Group();
  const body = part(new RoundedBoxGeometry(w, h, 0.022, 2, 0.006), style, { outline: 1.2 });
  g.add(body);
  const peg = part(new RoundedBoxGeometry(0.024, 0.007, 0.016, 1, 0.002), style, { outline: 0 });
  peg.position.set(-w / 2 + 0.028, h / 2 + 0.002, 0);
  g.add(peg);
  const face = (k: LabelKind, z: number, ry: number) => {
    const tex = canvasTexture(256, 64, (c, cw, ch) => drawLabel(c, cw, ch, k));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, h * 0.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.position.z = z;
    m.rotation.y = ry;
    m.renderOrder = 2;
    g.add(m);
  };
  face(kind, 0.0115, 0);
  if (back) face(back, -0.0115, Math.PI);
  return { g, mat: body.material as StudioMaterial, pegMat: peg.material as StudioMaterial };
}

// ---------------------------------------------------------------- students

/** a small original student: round head, short body, stubby arms */
class Kid {
  readonly root = new THREE.Group();
  private hip = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private smile: THREE.Mesh;
  private open: THREE.Mesh;
  /** body yaw (world) and where it is turning */
  yaw = 0;
  yawTarget = 0;
  /** the world yaw the head wants */
  lookYaw = 0;
  jump = 0;
  armsUp = 0;
  /** hands to the cheeks: uh-oh */
  worry = 0;
  tilt = 0;
  joy = 0;

  constructor(hair: 'bowl' | 'buns', shirt: string) {
    this.root.add(this.hip);
    this.root.scale.setScalar(KID_SCALE);
    const legGeo = new THREE.CapsuleGeometry(0.0085, 0.022, 4, 8);
    const shoeGeo = new THREE.SphereGeometry(0.011, 10, 8).scale(1, 0.6, 1.4);
    for (const x of [-0.012, 0.012]) {
      const leg = part(legGeo, 'Pants', { outline: 1 });
      leg.position.set(x, 0.02, 0);
      this.hip.add(leg);
      const shoe = part(shoeGeo, 'Shoe', { outline: 1 });
      shoe.position.set(x, 0.006, 0.004);
      this.hip.add(shoe);
    }
    const tint = (m: THREE.Mesh) => (m.material as StudioMaterial).uniforms.uColor.value.set(shirt);
    const body = part(new THREE.CapsuleGeometry(0.024, 0.026, 6, 12).scale(1, 1, 0.85), 'Shirt', { outline: 1.1 });
    tint(body);
    body.position.y = 0.062;
    this.hip.add(body);
    for (const [arm, x] of [
      [this.armL, 0.027],
      [this.armR, -0.027],
    ] as const) {
      arm.position.set(x, 0.08, 0);
      const limb = part(new THREE.CapsuleGeometry(0.0078, 0.022, 4, 8).translate(0, -0.016, 0), 'Shirt', { outline: 1 });
      tint(limb);
      arm.add(limb);
      const hand = part(new THREE.SphereGeometry(0.0088, 10, 8), 'Skin', { outline: 1 });
      hand.position.y = -0.033;
      arm.add(hand);
      this.hip.add(arm);
    }
    this.head.position.y = 0.126;
    this.hip.add(this.head);
    this.head.add(part(new THREE.SphereGeometry(0.043, 24, 18), 'Skin', { outline: 1.2 }));
    if (hair === 'bowl') {
      const cap = part(new THREE.SphereGeometry(0.0462, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), 'Hair', { outline: 1.2 });
      cap.rotation.x = -0.32;
      cap.position.set(0, 0.002, -0.003);
      this.head.add(cap);
      const tuft = part(new THREE.ConeGeometry(0.008, 0.024, 8).rotateZ(-0.5), 'Hair', { outline: 1 });
      tuft.position.set(0.006, 0.049, -0.008);
      this.head.add(tuft);
    } else {
      const cap = part(new THREE.SphereGeometry(0.0458, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), 'Hair', { outline: 1.2 });
      cap.rotation.x = -0.3;
      this.head.add(cap);
      for (const x of [-0.031, 0.031]) {
        const bun = part(new THREE.SphereGeometry(0.0175, 14, 10), 'Hair', { outline: 1.1 });
        bun.position.set(x, 0.037, -0.01);
        this.head.add(bun);
      }
    }
    for (const x of [-0.016, 0.016]) {
      const eye = part(new THREE.SphereGeometry(0.0064, 10, 8).scale(0.85, 1.15, 0.6), 'Eye', { outline: 0, cast: false });
      eye.position.set(x, 0, 0.04);
      this.head.add(eye);
      this.eyes.push(eye);
      const glint = part(new THREE.SphereGeometry(0.0019, 6, 4), 'EyeHi', { outline: 0, cast: false });
      glint.position.set(0.0022, 0.0026, 0.0035);
      eye.add(glint);
    }
    this.smile = part(new THREE.TorusGeometry(0.0064, 0.0015, 4, 10, Math.PI).rotateZ(Math.PI), 'Mouth', { outline: 0, cast: false });
    this.smile.position.set(0, -0.014, 0.041);
    this.head.add(this.smile);
    this.open = part(new THREE.SphereGeometry(0.0068, 10, 8).scale(1, 0.85, 0.4), 'Mouth', { outline: 0, cast: false });
    this.open.position.set(0, -0.016, 0.04);
    this.open.visible = false;
    this.head.add(this.open);
  }

  /** pose from the fields; `calm` freezes the idle motion (reduced motion) */
  update(time: number, dt: number, seed: number, calm = false) {
    if (calm) {
      this.yaw = this.yawTarget;
      time = seed;
    } else this.yaw += wrap(this.yawTarget - this.yaw) * Math.min(1, dt * 9);
    this.root.rotation.y = this.yaw;
    const breathe = Math.sin(time * 2.4 + seed);
    this.hip.position.y = 0.11 * this.jump + 0.0015 * breathe;
    // squash on the ground, stretch in the air
    const air = Math.min(1, this.jump * 3);
    this.hip.scale.set(1 - 0.04 * air, 1 + 0.03 * breathe * (1 - air) + 0.08 * air, 1 - 0.04 * air);
    const rel = THREE.MathUtils.clamp(wrap(this.lookYaw - this.yaw), -0.95, 0.95);
    this.head.rotation.set(-0.1 + 0.18 * this.tilt - 0.15 * this.joy, rel, Math.sin(time * 1.3 + seed) * 0.05 + 0.3 * this.tilt);
    // cheering: a V of waving arms; worried: both hands up to the cheeks
    const wave = this.armsUp * Math.sin(time * 15 + seed) * 0.3;
    const out = 0.25 + 2.05 * this.armsUp * (1 - this.worry) - 0.1 * this.worry;
    this.armL.rotation.set(-2.3 * this.worry, 0, out + wave);
    this.armR.rotation.set(-2.3 * this.worry, 0, -out - wave);
    const blink = (time + seed * 1.7) % 3.9 < 0.11 && !calm;
    for (const e of this.eyes) e.scale.y = blink ? 0.12 : 1 + 0.25 * this.worry;
    const o = this.joy > 0.5 || this.worry > 0.5;
    this.smile.visible = !o;
    this.open.visible = o;
  }
}

// ---------------------------------------------------------------- the classroom

type Phase = 'idle' | 'hop1' | 'loop' | 'fixing' | 'hop2' | 'run2' | 'cheer' | 'pause' | 'sneak';

interface Copy {
  obj: THREE.Group;
  phase: 'off' | 'fly' | 'ride' | 'poof';
  t: number;
  from: THREE.Vector3;
  r: number;
  /** landing angle (world, fixed) and its angle on the record once landed */
  a: number;
  ra: number;
  level: number;
  spin: number;
}

type Deck = NonNullable<Studio['deck']>;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const FLIP = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

class Classroom extends Set {
  private s!: Studio;
  private header!: Tile;
  private headerHome!: THREE.Group;
  private bracketMats: StudioMaterial[] = [];
  private play!: Tile;
  private button!: THREE.Mesh;
  private buttonMat!: StudioMaterial;
  private kidA = new Kid('bowl', '#e8e7e3');
  private kidB = new Kid('buns', '#9a9996');
  private copies: Copy[] = [];

  phase: Phase = 'idle';
  private t = 0;
  private iter = 0;
  private iterT = 0;
  private made = 0;
  private cycle = 0;
  private hopT = -1;
  private pressed = 0;
  private pulse = 0;
  private loopSat = 0;
  private idleFor = 1.6;
  private glanceT = 5;
  private lastFace = '';
  private stilled = false;
  /** 0: FOREVER faces out, 1: REPEAT 3 */
  flipped = 0;
  /** the tile is off the board, in his hand */
  held = false;
  /** 0..1: from the board slot to his hand; how far it is held up to show you (set by his clip) */
  carry = 0;
  show = 0;
  private grabOff = new THREE.Vector3();
  private measured = false;
  readonly aPos = KID_A.clone();
  readonly slotWorld = new THREE.Vector3();
  readonly headerWorld = new THREE.Vector3();
  readonly kidWorld = KID_A.clone().setY(0.56);
  readonly recordWorld = v3(CX, RECORD_Y + 0.02, CZ + 0.1);

  protected build(s: Studio) {
    this.s = s;
    this.buildBoard();
    this.buildButton();
    this.kidA.root.position.copy(KID_A);
    this.kidB.root.position.copy(KID_B);
    this.piece(this.kidA.root, KID_A.clone(), 'pop', 0.15);
    this.piece(this.kidB.root, KID_B.clone(), 'pop', 0.2);
    const template = block('play', PLAY_W, BLOCK_H, 'Plastic').g;
    for (let i = 0; i < MAX_COPIES; i++) {
      const o = template.clone();
      o.visible = false;
      this.dynamic.add(o);
      this.copies.push({ obj: o, phase: 'off', t: 0, from: new THREE.Vector3(), r: 0.2, a: 0, ra: 0, level: 0, spin: 0 });
    }
  }

  private buildBoard() {
    const g = new THREE.Group();
    g.position.copy(BOARD);
    g.rotation.y = BOARD_YAW;
    g.scale.setScalar(BOARD_SCALE);
    const foot = part(new RoundedBoxGeometry(0.17, 0.012, 0.06, 2, 0.004), 'Dark', { outline: 1 });
    foot.position.y = 0.006;
    g.add(foot);
    const panel = part(new RoundedBoxGeometry(0.18, 0.15, 0.012, 3, 0.006), 'Dark', { outline: 1.3 });
    panel.position.set(0, 0.088, -0.014);
    g.add(panel);
    // the program, top to bottom: RUN; a loop (a reversible tile on its C bracket); PLAY inside the loop
    const run = block('run', 0.11, BLOCK_H, 'Plastic');
    run.g.position.set(-0.02, 0.138, 0);
    g.add(run.g);
    this.headerHome = new THREE.Group();
    this.headerHome.position.set(0, 0.104, 0);
    g.add(this.headerHome);
    this.header = block('forever', 0.14, BLOCK_H, 'Accent', 'repeat');
    this.headerHome.add(this.header.g);
    for (const [w, h, x, y] of [
      [0.018, 0.046, -0.061, 0.07],
      [0.1, 0.014, -0.02, 0.046],
    ]) {
      const m = part(new RoundedBoxGeometry(w, h, 0.022, 2, 0.004), 'Accent', { outline: 1 });
      m.position.set(x, y, 0);
      g.add(m);
      this.bracketMats.push(m.material as StudioMaterial);
    }
    this.play = block('play', PLAY_W, BLOCK_H, 'Plastic');
    this.play.g.position.set(0.012, 0.072, 0.002);
    g.add(this.play.g);
    this.piece(g, BOARD.clone(), 'up', 0.05);
  }

  private buildButton() {
    const g = new THREE.Group();
    const base = part(new THREE.CylinderGeometry(0.04, 0.045, 0.018, 28), 'Dark', { outline: 1.2 });
    base.position.set(BUTTON.x, 0.412, BUTTON.z);
    g.add(base);
    this.button = part(new THREE.CylinderGeometry(0.031, 0.032, 0.014, 28), 'Accent', { outline: 1.1 });
    this.button.position.set(BUTTON.x, CAP_Y, BUTTON.z);
    this.buttonMat = this.button.material as StudioMaterial;
    g.add(this.button);
    this.piece(g, BUTTON.clone(), 'up', 0.05);
  }

  protected reset(s: Studio) {
    this.s = s;
    this.phase = 'idle';
    this.t = 0;
    this.iter = 0;
    this.iterT = 0;
    this.made = 0;
    this.cycle = 0;
    this.hopT = -1;
    this.pressed = 0;
    this.pulse = 0;
    this.idleFor = 1.6;
    this.glanceT = 5;
    this.lastFace = '';
    this.flipped = 0;
    this.held = false;
    this.carry = 0;
    this.show = 0;
    for (const c of this.copies) {
      c.phase = 'off';
      c.obj.visible = false;
    }
    this.dock();
    this.placeA(KID_A);
    this.kidA.yaw = this.kidA.yawTarget = A_YAW;
    this.kidB.yaw = this.kidB.yawTarget = B_YAW;
  }

  /** the coder's root lives in a pivot at KID_A */
  private placeA(world: THREE.Vector3) {
    this.aPos.copy(world);
    this.kidA.root.position.copy(world).sub(KID_A);
  }

  /** the loop tile back in its slot, showing whichever side is turned out */
  private dock() {
    const o = this.header.g;
    if (o.parent !== this.headerHome) this.headerHome.add(o);
    o.position.set(0, 0, 0);
    o.rotation.set(0, Math.PI * this.flipped, 0);
    o.scale.setScalar(1);
  }

  private go(p: Phase) {
    const s = this.s;
    const d = s.deck!;
    const a = s.actor!;
    this.phase = p;
    this.t = 0;
    this.iter = 0;
    this.iterT = 0;
    if (p === 'hop1' || p === 'hop2') this.hopT = 0;
    if (p === 'loop') {
      this.made = 0;
      d.motor = true;
      d.hold = 0;
      d.pitch = 0.35;
    }
    if (p === 'run2') {
      d.motor = true;
      d.hold = 0;
      d.pitch = 0.55;
    }
    if (p === 'fixing') a.play(FIX_CLIP, { restart: true });
    if (p === 'cheer') {
      d.motor = false;
      d.hold = 0.35;
      a.play(CLAP_CLIP, { restart: true });
    }
  }

  /** his hand has the tile: the loop is broken and every copy goes */
  grabLoop() {
    if (this.held) return;
    const s = this.s;
    const d = s.deck!;
    this.held = true;
    this.measured = false;
    d.motor = false;
    d.hold = 0.6;
    s.engine.cam.kick(0.5);
    s.letters?.bounce(0.45, false, 0.5);
    for (const c of this.copies) {
      if (c.phase === 'off') continue;
      if (c.phase === 'fly' && c.t < 0) {
        c.phase = 'off';
        c.obj.visible = false;
        continue;
      }
      if (c.phase === 'fly') c.ra = c.a + d.angle;
      c.phase = 'poof';
      c.t = -Math.random() * 0.22;
    }
  }

  placeLoop() {
    this.held = false;
    this.carry = 0;
    this.show = 0;
    this.dock();
    this.s.letters?.bounce(0.25, false, 0.5);
  }

  /** one pass of the program: a note leaves the record (and the loop copies PLAY) */
  private execute(repeat: boolean) {
    const s = this.s;
    this.pulse = 1;
    _w.set((Math.random() - 0.5) * 0.14, 0.4 + Math.random() * 0.12, 0.08 + Math.random() * 0.05);
    s.notes?.spawn(this.recordWorld, _w, { orange: repeat, life: 1.5 });
    s.letters?.bounce(repeat ? 0.35 : 0.18 + 0.08 * this.iter, false, Math.random());
    if (!repeat) {
      const n = Math.min(MAX_COPIES - this.made, 2 ** this.iter);
      this.play.g.getWorldPosition(_v);
      for (let i = 0; i < n; i++) {
        const c = this.copies[this.made++];
        c.phase = 'fly';
        c.t = -i * 0.06;
        c.from.copy(_v);
        c.r = 0.12 + Math.random() * 0.18;
        // land on the front half, where you can see them
        c.a = -Math.PI * 0.95 + Math.random() * Math.PI * 0.9;
        c.spin = (Math.random() - 0.5) * 2;
        c.level = 0;
        c.obj.visible = false;
      }
      s.deck!.pitch = Math.min(2.3, 0.35 + 0.45 * (this.iter + 1));
    }
    this.iter++;
  }

  /** how many copies already lie under a spot on the record (record space) */
  private levelAt(c: Copy, ra: number) {
    let level = 0;
    for (const o of this.copies) {
      if (o === c || o.phase !== 'ride') continue;
      const dx = c.r * Math.cos(ra) - o.r * Math.cos(o.ra);
      const dz = c.r * Math.sin(ra) - o.r * Math.sin(o.ra);
      if (dx * dx + dz * dz < 0.0036) level = Math.max(level, o.level + 1);
    }
    return Math.min(level, 3);
  }

  private hopCoder(dt: number) {
    if (this.hopT < 0) return;
    const A = this.kidA;
    this.hopT += dt;
    const k = this.hopT;
    const there = smooth(k / 0.32) * (1 - smooth((k - 0.66) / 0.32));
    this.placeA(_v.lerpVectors(KID_A, BUTTON_TOP, there));
    A.jump = 0.5 * hop(k / 0.32) + 0.5 * hop((k - 0.66) / 0.32) + 0.14 * hop((k - 0.35) / 0.14);
    A.yawTarget = k < 0.3 ? yawTo(KID_A, BUTTON) : k < 0.64 ? -0.35 : yawTo(BUTTON, KID_A);
    A.armsUp = 0.45 * hop((k - 0.3) / 0.36);
    if (k > 0.34 && k < 0.66) this.pressed = 1;
    if (k > 1.0) {
      this.hopT = -1;
      this.placeA(KID_A);
    }
  }

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    const a = s.actor!;
    const now = s.engine.time;
    this.t += dt;
    this.headerHome.getWorldPosition(this.slotWorld);

    if (s.reduced) {
      this.still(s, dt);
      return;
    }
    if (this.stilled) {
      // reduced motion was switched off mid-visit: start the story over
      this.stilled = false;
      this.reset(s);
    }

    const A = this.kidA;
    const B = this.kidB;
    A.jump = A.armsUp = A.worry = A.joy = A.tilt = 0;
    B.jump = B.armsUp = B.worry = B.joy = B.tilt = 0;
    A.yawTarget = A_YAW;
    B.yawTarget = B_YAW;
    A.lookYaw = yawTo(this.aPos, this.recordWorld);
    B.lookYaw = yawTo(KID_B, this.recordWorld);

    switch (this.phase) {
      case 'idle':
        A.lookYaw = yawTo(this.aPos, BUTTON);
        if (this.live && this.t > this.idleFor) this.go('hop1');
        break;
      case 'hop1':
      case 'hop2':
        if (this.hopT >= PRESS_AT) this.go(this.phase === 'hop1' ? 'loop' : 'run2');
        break;
      case 'loop': {
        // FOREVER: faster and faster, until he steps in (sooner once he knows the trick)
        this.iterT -= dt;
        if (this.iterT <= 0 && this.iter < 5) {
          this.execute(false);
          this.iterT = Math.max(0.45, 0.95 - 0.15 * this.iter);
        }
        if (this.cycle === 0 && this.t >= 1.35 && this.t - dt < 1.35) a.play(NOTICE_CLIP, { restart: true });
        const uh = smooth((this.t - 1.7) / 0.45);
        A.worry = uh;
        B.worry = 0.6 * smooth((this.t - 2.0) / 0.4);
        B.tilt = 0.5 * uh;
        if (this.t >= (this.cycle > 0 ? 2.4 : 3.0)) this.go('fixing');
        break;
      }
      case 'fixing':
        A.lookYaw = yawTo(this.aPos, JOHN);
        B.lookYaw = yawTo(KID_B, JOHN);
        A.worry = 1 - smooth(this.t / 0.7);
        A.tilt = 0.6 * env(this.t, 0.9, 1.1, 1.6, 1.9);
        if (this.t > 2.9) this.go('hop2');
        break;
      case 'run2':
        // REPEAT 3: three notes, and the record winds down
        this.iterT -= dt;
        if (this.iterT <= 0 && this.iter < 3) {
          this.execute(true);
          this.iterT = 0.7;
        }
        if (this.t > 2.2) this.go('cheer');
        break;
      case 'cheer': {
        const k = this.t;
        A.jump = Math.max(hop(k / 0.42), hop((k - 0.5) / 0.42), hop((k - 1.0) / 0.42)) * 0.75;
        A.armsUp = smooth(k / 0.15) * (1 - smooth((k - 1.7) / 0.3));
        A.joy = A.armsUp;
        A.yawTarget = A.lookYaw = -0.25;
        B.yawTarget = B.lookYaw = 0.3;
        B.armsUp = smooth((k - 0.1) / 0.2) * (1 - smooth((k - 1.6) / 0.3));
        B.jump = Math.max(hop((k - 0.15) / 0.42), hop((k - 0.65) / 0.42)) * 0.6;
        B.joy = B.armsUp;
        if (k > 2.4) this.go('pause');
        break;
      }
      case 'pause':
        A.lookYaw = yawTo(this.aPos, this.slotWorld);
        if (this.t > 2.2) this.go('sneak');
        break;
      case 'sneak': {
        // tiptoe to the board, turn the tile back to FOREVER, tiptoe home
        const t = this.t;
        const there = smooth(t / 1.4) * (1 - smooth((t - 2.3) / 1.4));
        this.placeA(_v.lerpVectors(KID_A, AT_BOARD, there));
        const walking = t < 1.4 || (t > 2.3 && t < 3.7);
        A.jump = walking ? Math.abs(Math.sin(t * 13)) * 0.08 : 0;
        A.yawTarget = t < 1.4 ? yawTo(KID_A, AT_BOARD) : t < 2.3 ? yawTo(AT_BOARD, this.slotWorld) : yawTo(AT_BOARD, KID_A);
        A.lookYaw = t < 2.3 ? yawTo(this.aPos, this.slotWorld) : yawTo(this.aPos, JOHN);
        if (t > 1.45 && t < 2.25) {
          A.armsUp = 0.55;
          this.flipped = 1 - smooth((t - 1.6) / 0.45);
        }
        B.lookYaw = yawTo(KID_B, this.aPos);
        B.tilt = 0.4 * env(t, 1.6, 1.8, 2.6, 3);
        if (t >= 1.9 && t - dt < 1.9) a.play(SIGH_CLIP, { restart: true });
        if (t > 3.8) {
          this.placeA(KID_A);
          this.flipped = 0;
          this.idleFor = 0.9;
          this.cycle++;
          this.go('idle');
        }
        break;
      }
    }
    this.hopCoder(dt);

    // the run button sinks and lights while it is stood on
    this.pressed = Math.max(0, this.pressed - dt * 3);
    this.button.position.y = CAP_Y - 0.006 * Math.min(1, this.pressed * 2);
    this.buttonMat.uniforms.uSat.value = this.pressed;
    // the program lights up as it runs; the loop tile is orange whenever it is the thing being acted on
    this.pulse = Math.max(0, this.pulse - dt * 4);
    this.play.g.scale.setScalar(1 + 0.16 * this.pulse);
    const lit =
      this.phase === 'loop' || (this.phase === 'run2' && this.t < 2) || this.held || (this.phase === 'sneak' && this.t > 1.45 && this.t < 2.5);
    this.loopSat += ((lit ? 1 : 0) - this.loopSat) * Math.min(1, dt * 10);
    this.header.mat.uniforms.uSat.value = this.loopSat;
    this.header.pegMat.uniforms.uSat.value = this.loopSat;
    for (const m of this.bracketMats) m.uniforms.uSat.value = this.held ? 0 : this.loopSat;
    if (!this.held) {
      this.header.g.rotation.y = Math.PI * this.flipped;
      this.header.g.scale.setScalar(1 + 0.06 * this.pulse);
      this.header.g.getWorldPosition(this.headerWorld);
    }

    this.updateCopies(d, now, dt);
    A.update(now, dt, 0);
    B.update(now, dt, 2.1);
    this.kidWorld.copy(this.aPos).setY(0.56);
    this.direct(s, dt);
  }

  private ride(c: Copy, d: Deck, y: number) {
    const o = c.obj;
    d.recordPoint(c.r, c.ra, o.position);
    o.position.y = y;
    o.rotation.set(-Math.PI / 2, 0, c.ra - d.angle + c.spin);
  }

  private updateCopies(d: Deck, now: number, dt: number) {
    const fade = this.fade;
    // at full tilt the pile rattles
    const rattle = Math.max(0, d.speed - 4.5) * 0.0011;
    for (let i = 0; i < this.copies.length; i++) {
      const c = this.copies[i];
      if (c.phase === 'off') continue;
      c.t += dt;
      const o = c.obj;
      const rest = RECORD_Y + 0.0115 + c.level * 0.022;
      if (c.phase === 'fly') {
        if (c.t < 0) continue;
        o.visible = true;
        const k = clamp01(c.t / 0.5);
        c.level = this.levelAt(c, c.a + d.angle);
        const to = d.recordFixed(c.r, c.a, _w);
        to.y = RECORD_Y + 0.0115 + c.level * 0.022;
        o.position.lerpVectors(c.from, to, k);
        o.position.y += Math.sin(k * Math.PI) * 0.14;
        o.rotation.set((-Math.PI / 2) * k, 0, (c.a + c.spin) * k);
        o.scale.setScalar(popIn(c.t, 0.25) * fade);
        if (k >= 1) {
          c.phase = 'ride';
          c.ra = c.a + d.angle;
        }
      } else if (c.phase === 'ride') {
        this.ride(c, d, rest + rattle * Math.sin(now * 70 + i * 2.3));
        o.scale.setScalar(fade);
      } else {
        // poof: a swell, then gone
        const k = clamp01(c.t / 0.22);
        this.ride(c, d, rest + 0.03 * k);
        o.scale.setScalar((1 + 0.5 * k) * (1 - k) * fade);
        if (k >= 1) {
          c.phase = 'off';
          o.visible = false;
        }
      }
    }
  }

  /** the tile in his hand: out of the slot, held up and turned over, back in */
  late(s: Studio) {
    if (!this.held) return;
    const g = s.actor!.socket('socket_grip_L', _v);
    const o = this.header.g;
    if (o.parent !== this.dynamic) this.dynamic.add(o);
    if (!this.measured) {
      this.measured = true;
      this.grabOff.copy(this.slotWorld).sub(g);
    }
    const k = BOARD_SCALE * (1 + 0.45 * this.show);
    // held by its right end, so it hangs toward the middle where you can read it
    _w.copy(this.grabOff).lerp(_u.set(-0.05 * k, 0.004, 0.016), this.show).add(g);
    o.position.copy(this.slotWorld).lerp(_w, this.carry);
    FLIP.setFromAxisAngle(UP, Math.PI * this.flipped);
    this.headerHome.getWorldQuaternion(_q).multiply(FLIP);
    _q2.setFromEuler(_e.set(-0.2, 0, 0)).multiply(FLIP);
    o.quaternion.copy(_q).slerp(_q2, this.show);
    o.scale.setScalar(this.fade * k);
    o.getWorldPosition(this.headerWorld);
  }

  /** reduced motion: the fixed program, the students cheering */
  private still(s: Studio, dt: number) {
    this.stilled = true;
    const d = s.deck!;
    d.motor = false;
    this.held = false;
    this.flipped = 1;
    this.dock();
    for (const m of [this.header.mat, this.header.pegMat, ...this.bracketMats]) m.uniforms.uSat.value = 1;
    this.buttonMat.uniforms.uSat.value = 0;
    for (const c of this.copies) c.obj.visible = false;
    const A = this.kidA;
    const B = this.kidB;
    this.placeA(KID_A);
    A.yawTarget = -0.45;
    A.lookYaw = yawTo(KID_A, JOHN);
    A.jump = A.worry = A.tilt = 0;
    A.armsUp = A.joy = 1;
    B.yawTarget = B_YAW;
    B.lookYaw = yawTo(KID_B, this.recordWorld);
    B.jump = B.worry = B.tilt = 0;
    B.armsUp = B.joy = 1;
    A.update(0, dt, 0, true);
    B.update(0, dt, 2.1, true);
    s.actor!.lookAt(this.kidWorld, 2, 0.5, 0.7);
    this.face('delighted');
  }

  /** set his expression (clips call this too, so the scene knows what he is wearing) */
  face(name: string) {
    if (name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor!.express(name);
  }

  private direct(s: Studio, dt: number) {
    const a = s.actor!;
    if (a.current === FIX_CLIP || a.current === CLAP_CLIP || a.current === SIGH_CLIP || a.current === NOTICE_CLIP) return;
    let face = 'content';
    switch (this.phase) {
      case 'idle':
        a.lookAt(this.kidWorld, 1, 0.3, 0.5);
        break;
      case 'hop1':
      case 'hop2':
        a.lookAt(this.kidWorld, 2, 0.3, 0.7);
        break;
      case 'loop':
        a.lookAt(this.t < 0.7 ? this.slotWorld : this.recordWorld, 3, 0.3, 0.85);
        face = this.cycle > 0 ? (this.t < 0.8 ? 'focus' : 'deadpan') : this.t < 1.3 ? 'focus' : 'oops';
        break;
      case 'run2':
        a.lookAt(this.recordWorld, 3, 0.3, 0.8);
        break;
      case 'pause':
      case 'sneak':
        a.lookAt(s.visitor, 3, 0.3, 0.9);
        face = 'smug';
        break;
      default:
        break;
    }
    this.face(face);
    this.glanceT -= dt;
    if (this.glanceT <= 0 && this.phase === 'idle') {
      this.glanceT = 6 + Math.random() * 4;
      a.lookAt(s.visitor, 3, 0.8, 1);
    }
  }
}

export const classroom = new Classroom();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _t = new THREE.Vector3();
const _h = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

const REST_R = v3(-0.235, 0.404, -0.335);
const REST_L = v3(0.05, 0.405, -0.3);
/** where his hand holds the tile up for you to read */
const SHOW_AT = v3(0.2, 0.575, -0.27);
const FINGER_L = v3(-0.25, -0.25, 0.93);
const PALM_L = v3(-0.1, -0.95, 0.25);

function cnStance(p: Pose, a: Actor) {
  p.eyeLead = 0.8;
  p.add('spine', 7, 0, 0);
  p.add('chest', 5, 0, 0);
  p.add('neck', -4, 0, 0);
  p.add('head', -1, 0, 0);
  p.addPair('shoulder', 0, 0, -3);
  placeHand(p, a, 'R', REST_R, v3(0.45, -0.1, 0.85), DOWN, pole(a, -0.8, 0.5, -0.8));
  placeHand(p, a, 'L', REST_L, v3(-0.45, -0.1, 0.85), DOWN, pole(a, 0.8, 0.5, -0.8));
  p.grip('R', 0.2, 0.3, 0.12);
  p.grip('L', 0.2, 0.3, 0.12);
}

/** where his fingers close on the tile: over its top edge, near the right end */
function slotGrab(out: THREE.Vector3) {
  return out.copy(classroom.slotWorld).add(_t.set(0.062, 0.025, 0.005));
}

const GRAB_AT = 0.3;
const PLACE_AT = 1.96;

const FIX_CLIP: Clip = {
  name: 'cn.fix',
  duration: 3.2,
  fadeIn: 0.12,
  fadeOut: 0.45,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(classroom.slotWorld, 7, 0.75, 1);
    if (prev <= 0.0001) classroom.face('determined');
    if (at(GRAB_AT)) classroom.grabLoop();
    if (at(0.62)) {
      a.lookAt(classroom.headerWorld, 7, 0.55, 1);
      classroom.face('focus');
    }
    if (at(1.18)) {
      a.lookAt(s.visitor, 7, 0.45, 1);
      classroom.face('smug');
    }
    if (at(1.65)) a.lookAt(classroom.slotWorld, 6, 0.4, 0.9);
    if (at(PLACE_AT)) classroom.placeLoop();
    if (at(2.12)) {
      a.lookAt(classroom.kidWorld, 6, 0.9, 1);
      classroom.face('delighted');
    }
  },
  pose(t, p, w, a) {
    // reach for the tile, pull it, hold it up and turn it over, put it back
    const a1 = smooth(t / GRAB_AT);
    const a2 = smooth((t - 0.4) / 0.26);
    const a3 = smooth((t - 1.64) / 0.3);
    const a4 = smooth((t - 2.02) / 0.32);
    slotGrab(_h);
    _h.lerpVectors(REST_L, _h, a1);
    _h.lerp(SHOW_AT, a2 * (1 - a3));
    _h.lerp(REST_L, a4);
    placeHand(p, a, 'L', _h, FINGER_L, PALM_L, pole(a, 0.8, 0.5, -0.75), w, 0.014);
    const g = env(t, 0.22, GRAB_AT, PLACE_AT - 0.04, PLACE_AT + 0.08);
    p.grip('L', 0.75 * g, 0.8 * g, 0.6 * g, w);
    if (w > 0.5 && t < PLACE_AT) {
      classroom.carry = env(t, GRAB_AT, GRAB_AT + 0.12, PLACE_AT - 0.1, PLACE_AT - 0.01);
      classroom.show = env(t, 0.48, 0.68, 1.5, 1.72);
      if (t > 0.7 && t < 1.3) classroom.flipped = smooth((t - 0.78) / 0.4);
    }
    // the lunge over to the board, and again to put it back
    const lean = env(t, 0, 0.26, 0.36, 0.7) + 0.6 * env(t, 1.6, 1.86, 1.98, 2.3);
    p.add('spine', 3 * lean, -8 * lean, -4 * lean, w);
    p.add('chest', 2 * lean, -5 * lean, 0, w);
    p.root.x += 0.025 * lean * w;
    // wide eyes on the way in; a knowing grin at you over the turned tile; a nod: try it now
    const know = env(t, 1.18, 1.28, 1.55, 1.7);
    const pleased = env(t, 2.2, 2.35, 2.8, 3.1);
    p.setFace('wide', 0.6 * env(t, 0, 0.08, 0.28, 0.45), w);
    p.setFace('browUp', 0.55 * env(t, 0, 0.08, 0.28, 0.45) + 0.45 * know, w);
    p.setFace('grin', 0.45 * know + 0.2 * pleased, w);
    const nod = Math.exp(-Math.pow((t - 2.45) / 0.1, 2));
    p.add('head', 9 * nod, 0, 0, w);
  },
};

const CLAP_CLIP: Clip = {
  name: 'cn.clap',
  duration: 2.0,
  fadeIn: 0.15,
  fadeOut: 0.45,
  secondary: 0.5,
  events(t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(classroom.kidWorld, 6, 1.4, 1);
      classroom.face('delighted');
    }
  },
  pose(t, p, w, a) {
    const k = env(t, 0, 0.25, 1.45, 1.8);
    // hands meet in front of his chest: three claps
    const c = Math.max(0, Math.cos((t - 0.3) * Math.PI * 2 * 2.2));
    const gap = 0.012 + 0.05 * (1 - c);
    placeHand(p, a, 'R', _h.set(-gap, 0.6, -0.3), v3(0.55, 0.5, 0.65), v3(1, 0, 0.2), pole(a, -0.8, 0.45, -0.75), w * k, 0.02);
    placeHand(p, a, 'L', _h.set(gap, 0.6, -0.3), v3(-0.55, 0.5, 0.65), v3(-1, 0, 0.2), pole(a, 0.8, 0.45, -0.75), w * k, 0.02);
    p.grip('R', 0.1, 0.12, 0.1, w * k);
    p.grip('L', 0.1, 0.12, 0.1, w * k);
    p.setFace('happy', 0.85 * k, w);
    p.setFace('grin', 0.8 * k, w);
    p.setFace('browUp', 0.35 * k, w);
    p.add('chest', -2 * k, 0, 0, w);
  },
};

const SIGH_CLIP: Clip = {
  name: 'cn.sigh',
  duration: 2.6,
  fadeIn: 0.2,
  fadeOut: 0.5,
  secondary: 0.5,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(classroom.slotWorld, 6, 0.7, 0.9);
    if (at(1.25)) {
      a.lookAt((a.ctx as Studio).visitor, 7, 0.9, 1);
      classroom.face('deadpan');
    }
  },
  pose(t, p, w) {
    // shoulders up on the in-breath, eyes shut, all the way down on the out
    const inn = env(t, 0.2, 0.75, 0.85, 1.25);
    const out = env(t, 0.95, 1.25, 1.6, 2.1);
    p.addPair('shoulder', 0, 0, 7 * inn - 3 * out, w);
    p.add('chest', -3 * inn + 3 * out, 0, 0, w);
    p.add('head', -4 * inn + 5 * out, 0, 0, w);
    p.setFace('closed', 0.9 * env(t, 0.75, 0.9, 1.15, 1.3), w);
    p.setFace('flat', 0.8 * env(t, 1.2, 1.35, 2.1, 2.5), w);
    p.setFace('sad', 0.3 * env(t, 1.2, 1.35, 2.1, 2.5), w);
  },
};

/** the first time the copies pile up: a double take */
const NOTICE_CLIP: Clip = {
  name: 'cn.notice',
  duration: 1.2,
  fadeIn: 0.06,
  fadeOut: 0.4,
  secondary: 0.6,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(classroom.recordWorld, 6, 1.1, 1);
    if (at(0.05)) a.blink(true);
    if (at(0.5)) classroom.face('oops');
  },
  pose(t, p, w) {
    // head snaps back, eyes go wide, then he leans in to look
    const jerk = env(t, 0, 0.07, 0.28, 0.55);
    const lean = env(t, 0.4, 0.7, 1.0, 1.2);
    p.add('head', -9 * jerk + 6 * lean, 0, 0, w);
    p.add('neck', -4 * jerk + 3 * lean, 0, 0, w);
    p.add('chest', -3 * jerk + 2 * lean, 0, 0, w);
    p.setFace('wide', 0.9 * jerk, w);
    p.setFace('browUp', 0.9 * jerk, w);
    p.setFace('o', 0.55 * env(t, 0.04, 0.1, 0.35, 0.6), w);
  },
};

export const CN_CLIPS: Record<string, Clip> = { fix: FIX_CLIP, clap: CLAP_CLIP, sigh: SIGH_CLIP, notice: NOTICE_CLIP };

export function cnEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = false;
  d.pitch = 0.35;
  d.hold = 0.4;
  d.scratch = 0;
  d.armYaw.target = ARM_AWAY;
  d.armLift.target = 0.09;
  if (instant) {
    d.armYaw.snap(ARM_AWAY);
    d.armLift.snap(0.09);
  }
  d.labelColor.target = 0.08;
  d.stylusColor.target = 0;
  d.paintLabel(LABEL);
  s.letters!.show('CODE NINJAS', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => cnStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function cnExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
  s.actor!.express('content');
}
