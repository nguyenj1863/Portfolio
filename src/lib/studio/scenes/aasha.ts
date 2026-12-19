import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { instancedPart, part, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { env, placeHand, v3 } from './common';

/**
 * Track B2, Aasha: a message too big for the slot.
 *
 * A basic phone on the deck buzzes and sends a check-in: an envelope far
 * bigger than the phone pops out of it and rides the record round to John.
 * He tries it in the slot of the triage box beside him and it buckles. He
 * looks at it, then at you, folds it neatly in half, runs a finger down the
 * crease and posts it. Inside, two lamps read it in turn (the guidelines,
 * then the home's own history), the record picks up, and a card flies up
 * into the health worker's visit list: that home rises to the top and a
 * tiny health worker sets off along the route. Next time he folds it first.
 *
 * He is the builder of the pipeline, never a patient, and nobody is a joke.
 * Homes are numbers and everything shown is synthetic demo data. The phone
 * has one bar of signal, and that is enough.
 */

const LABEL: LabelSpec = { title: 'AASHA', side: 'TRACK 03 · B2', color: '#ff681c', ink: '#0b0b0b' };

const ARM_AWAY = -0.45;
const UP = new THREE.Vector3(0, 1, 0);
const XAXIS = new THREE.Vector3(1, 0, 0);

// the phone: front left, leaning back on its stand
const PHONE = v3(-0.6, 0.403, 0.0);
const PHONE_YAW = 0.25;
const PHONE_LEAN = -0.16;
const PH_W = 0.115;
const PH_H = 0.24;
const PH_D = 0.032;

// the triage box: back right, by his left hand
const BOX = v3(0.226, 0.403, -0.262);
const BOX_YAW = -0.08;
const BW = 0.21;
const BH = 0.135;
const BD = 0.15;
/** its top surface (local) */
const TOP_Y = BH + 0.006;
const SLOT_X = -0.03;
const SLOT_Z = 0.026;
const SLOT_LEN = 0.104;
const SLOT_W = 0.016;
const OUT_X = 0.066;
const OUT_Z = -0.03;

// the visit list: up to his left (your right)
const DASH = v3(0.64, 0.88, -0.3);
const DASH_YAW = -0.22;
const DASH_W = 0.4;
const DASH_H = 0.3;

// the envelope: too wide for the slot until it is folded
const ENV_W = 0.14;
const ENV_H = 0.09;
const ENV_T = 0.003;
const RIDE_R = 0.28;
const LAND_A = Math.PI;
const PICK_A = Math.PI * 0.4;
const FLIGHT_T = 0.62;
/** how far each half bends when it is jammed into the slot (rad) */
const BUCKLE = 0.75;
const CARD_T = 0.75;

export const AASHA_WIDE: CameraPose = {
  target: [-0.06, 0.6, -0.08],
  az: 8,
  el: 18,
  fov: 28,
  fit: [1.65, 1.27],
  frac: [0.55, 0.8],
  shift: [0.29, 0.079],
};
export const AASHA_COMPACT: CameraPose = {
  target: [0.07, 0.58, -0.08],
  az: 5,
  el: 24,
  fov: 28,
  fit: [1.72, 1.12],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const INK = '#111113';
const GREY = '#8d8d8d';
const ORANGE = '#ff681c';
const PAPER = '#f5f4f0';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/** a point on the triage box (its own coordinates) in the world */
function boxPoint(x: number, y: number, z: number, out: THREE.Vector3) {
  return out.set(x, y, z).applyAxisAngle(UP, BOX_YAW).add(BOX);
}

/** a point on the phone (its own coordinates, before the lean) in the world */
function phonePoint(x: number, y: number, z: number, out: THREE.Vector3) {
  return out.set(x, y, z).applyAxisAngle(XAXIS, PHONE_LEAN).applyAxisAngle(UP, PHONE_YAW).add(PHONE);
}

/** lying on the record at world angle `a`, its top towards the rim, travelling with the record */
const _fx = new THREE.Vector3();
const _fy = new THREE.Vector3();
const _fm = new THREE.Matrix4();
function flatOn(a: number, out: THREE.Quaternion) {
  _fx.set(Math.sin(a), 0, Math.cos(a));
  _fy.set(Math.cos(a), 0, -Math.sin(a));
  _fm.makeBasis(_fx, _fy, UP);
  return out.setFromRotationMatrix(_fm);
}

// ---------------------------------------------------------------- drawing

function drawEnvelope(g: CanvasRenderingContext2D, w: number, h: number, home: number) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#9a9994';
  g.lineWidth = 6;
  g.strokeRect(3, 3, w - 6, h - 6);
  // the flap
  g.strokeStyle = '#9a9994';
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(8, 10);
  g.lineTo(w / 2, h * 0.56);
  g.lineTo(w - 8, 10);
  g.stroke();
  // the seal is a speech bubble: it came by text
  const r = h * 0.16;
  g.fillStyle = ORANGE;
  g.beginPath();
  g.arc(w / 2, h * 0.56, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = PAPER;
  g.beginPath();
  g.ellipse(w / 2, h * 0.55, r * 0.55, r * 0.4, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(w / 2 - r * 0.25, h * 0.55 + r * 0.25);
  g.lineTo(w / 2 - r * 0.42, h * 0.55 + r * 0.62);
  g.lineTo(w / 2 + r * 0.05, h * 0.55 + r * 0.33);
  g.fill();
  g.fillStyle = '#6f6f6f';
  g.textBaseline = 'alphabetic';
  g.font = `700 ${Math.round(h * 0.14)}px ${MONO}`;
  g.textAlign = 'left';
  g.fillText(`HOME ${home}`, w * 0.06, h * 0.9);
  g.textAlign = 'right';
  g.fillText('SMS', w * 0.94, h * 0.9);
}

function drawCard(g: CanvasRenderingContext2D, w: number, h: number, home: number) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.font = `700 44px ${MONO}`;
  g.fillText(`HOME ${home}`, 16, 54);
  g.fillStyle = ORANGE;
  g.beginPath();
  g.roundRect(16, 70, w - 32, 40, 20);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = `700 22px ${MONO}`;
  g.fillText('VISIT FIRST', w / 2, 98);
  g.fillStyle = GREY;
  g.textAlign = 'left';
  g.font = `600 15px ${MONO}`;
  g.fillText('✓ GUIDELINES  ✓ HISTORY', 16, h - 18);
}

function drawPlate(g: CanvasRenderingContext2D, w: number, h: number, text: string) {
  g.fillStyle = '#e9e8e3';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * 0.46)}px ${MONO}`;
  g.fillText(text, w / 2, h / 2 + 2);
}

/** a house: walls and a roof */
function house(g: CanvasRenderingContext2D, x: number, y: number, s: number, fill: string) {
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(x - s / 2, y + s / 2);
  g.lineTo(x - s / 2, y - s * 0.05);
  g.lineTo(x, y - s / 2);
  g.lineTo(x + s / 2, y - s * 0.05);
  g.lineTo(x + s / 2, y + s / 2);
  g.closePath();
  g.fill();
}

/** where each home and the health worker's base sit on the little map */
const MAP: Record<number, [number, number]> = { 3: [58, 128], 12: [178, 116], 5: [62, 262], 7: [184, 270] };
const BASE: [number, number] = [120, 196];

// ---------------------------------------------------------------- the desk

type Phase = 'idle' | 'buzz' | 'flight' | 'ride' | 'wait' | 'held' | 'process' | 'card' | 'update';

class TriageDesk extends Set {
  private s!: Studio;
  // the phone
  private phoneInner!: THREE.Group;
  private phoneLed!: StudioMaterial;
  private phoneTex!: THREE.CanvasTexture;
  private phoneState: 'idle' | 'sending' | 'sent' = 'idle';
  private phoneDirty = true;
  private phoneT = 0;
  private buzz = 0;
  private launch = 0;
  // the box
  private boxInner!: THREE.Group;
  private rimMats: StudioMaterial[] = [];
  private bulbMats: StudioMaterial[] = [];
  private ledMats: StudioMaterial[] = [];
  private beams: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>[] = [];
  private lit = [0, 0];
  private shake = 0;
  private gulp = 0;
  private rim = 0;
  // the envelope
  private env!: THREE.Group;
  private envL!: THREE.Group;
  private envR!: THREE.Group;
  private envTex!: THREE.CanvasTexture;
  private landAngle = 0;
  private rideA = 0;
  private landed = 0;
  /** what the clip in his hands says about the envelope (its visual centre, world) */
  readonly held = { pos: new THREE.Vector3(), q: new THREE.Quaternion(), fold: 0, buckle: 0, squash: 0 };
  // the card
  private card!: THREE.Group;
  private cardTex!: THREE.CanvasTexture;
  // the visit list
  private dashInner!: THREE.Group;
  private dashTex!: THREE.CanvasTexture;
  private dashDirty = true;
  private dashT = 0;
  private dashPop = 0;
  private order = [3, 12, 5, 7];
  private rowFrom: Record<number, number> = {};
  private rowTo: Record<number, number> = {};
  private sortT = 1;
  private walk = 1;
  private pinT = 1;
  private stilled = false;

  phase: Phase = 'idle';
  private t = 0;
  cycle = 0;
  /** the home whose check-in is on its way */
  home = 7;
  private lastFace = '';
  private stall = 0;

  readonly phoneWorld = new THREE.Vector3();
  readonly envWorld = new THREE.Vector3();
  readonly waitWorld = new THREE.Vector3();
  readonly slotWorld = new THREE.Vector3();
  readonly lampWorld = new THREE.Vector3();
  readonly outWorld = new THREE.Vector3();
  readonly dashWorld = DASH.clone();
  readonly cardWorld = new THREE.Vector3();
  readonly qWait = new THREE.Quaternion();
  readonly qUp = new THREE.Quaternion().setFromAxisAngle(UP, BOX_YAW);
  private readonly qDash = new THREE.Quaternion().setFromAxisAngle(UP, DASH_YAW);
  private readonly rowWorld = new THREE.Vector3();

  protected build(s: Studio) {
    this.s = s;
    phonePoint(0, PH_H * 0.6, PH_D / 2, this.phoneWorld);
    boxPoint(SLOT_X, TOP_Y, SLOT_Z, this.slotWorld);
    boxPoint(-0.035, TOP_Y + 0.06, -0.02, this.lampWorld);
    boxPoint(OUT_X, TOP_Y, OUT_Z, this.outWorld);
    this.rowWorld.set(0.085, 0.085, 0.012).applyQuaternion(this.qDash).add(DASH);
    this.buildPhone();
    this.buildBox();
    this.buildDash();
    this.buildEnvelope();
    this.buildCard();
  }

  private buildPhone() {
    const g = new THREE.Group();
    g.position.copy(PHONE);
    g.rotation.y = PHONE_YAW;
    const stand = part(new RoundedBoxGeometry(0.09, 0.012, 0.09, 2, 0.005), 'Dark', { outline: 1.1 });
    stand.position.set(0, 0.006, -0.02);
    g.add(stand);
    const lean = new THREE.Group();
    lean.rotation.x = PHONE_LEAN;
    g.add(lean);
    const inner = new THREE.Group();
    lean.add(inner);
    const body = part(new RoundedBoxGeometry(PH_W, PH_H, PH_D, 3, 0.014), 'Dark', { outline: 1.3 });
    body.position.y = PH_H / 2;
    inner.add(body);
    // a screen with a bezel, an earpiece and the light that blinks when it sends
    const bezel = part(new RoundedBoxGeometry(0.094, 0.08, 0.004, 2, 0.004), 'Ink', { outline: 0 });
    bezel.position.set(0, PH_H - 0.064, PH_D / 2);
    inner.add(bezel);
    this.phoneTex = canvasTexture(192, 160, (c, w, h) => this.drawPhone(c, w, h));
    const screen = part(new THREE.PlaneGeometry(0.085, 0.07), 'Light', { map: this.phoneTex, outline: 0, cast: false });
    screen.position.set(0, PH_H - 0.064, PH_D / 2 + 0.0024);
    inner.add(screen);
    const ear = part(new RoundedBoxGeometry(0.03, 0.005, 0.003, 1, 0.0016), 'Ink', { outline: 0 });
    ear.position.set(0, PH_H - 0.013, PH_D / 2 + 0.0004);
    inner.add(ear);
    const led = part(new THREE.SphereGeometry(0.005, 12, 8), 'Accent', { outline: 0, cast: false });
    led.position.set(0.04, PH_H - 0.013, PH_D / 2 + 0.0006);
    this.phoneLed = led.material as StudioMaterial;
    this.phoneLed.uniforms.uSat.value = 0;
    inner.add(led);
    // keypad: two soft keys, a navigation disc, then twelve keys
    const keys = instancedPart(new RoundedBoxGeometry(0.025, 0.014, 0.007, 1, 0.0035), 'Plastic', 14, { outline: 0 });
    let n = 0;
    const put = (x: number, y: number) => {
      _m.compose(_v.set(x, y, PH_D / 2 + 0.0012), _q.identity(), _s.set(1, 1, 1));
      keys.setMatrixAt(n++, _m);
    };
    put(-0.037, 0.142);
    put(0.037, 0.142);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) put(-0.031 + c * 0.031, 0.105 - r * 0.022);
    keys.count = n;
    keys.instanceMatrix.needsUpdate = true;
    inner.add(keys);
    const disc = part(new THREE.CylinderGeometry(0.013, 0.013, 0.007, 24).rotateX(Math.PI / 2), 'Plastic', { outline: 0 });
    disc.position.set(0, 0.142, PH_D / 2 + 0.0012);
    inner.add(disc);
    const ant = part(new THREE.CylinderGeometry(0.0075, 0.0085, 0.028, 12), 'Dark', { outline: 1 });
    ant.position.set(0.036, PH_H + 0.012, -0.003);
    inner.add(ant);
    this.phoneInner = inner;
    this.piece(g, PHONE.clone(), 'up');
  }

  private buildBox() {
    const g = new THREE.Group();
    g.position.copy(BOX);
    g.rotation.y = BOX_YAW;
    const inner = new THREE.Group();
    g.add(inner);
    const body = part(new RoundedBoxGeometry(BW, BH, BD, 3, 0.012), 'Dark', { outline: 1.3 });
    body.position.y = BH / 2;
    inner.add(body);
    const top = part(new RoundedBoxGeometry(BW - 0.014, 0.008, BD - 0.014, 2, 0.003), 'Metal', { outline: 0.8 });
    top.position.y = TOP_Y - 0.004;
    inner.add(top);
    // the slot, in a rim that lights when something is going in
    const hole = part(new THREE.BoxGeometry(SLOT_LEN, 0.003, SLOT_W), 'Ink', { outline: 0, cast: false });
    hole.position.set(SLOT_X, TOP_Y + 0.0005, SLOT_Z);
    inner.add(hole);
    const bar = (w: number, d: number, x: number, z: number) => {
      const m = part(new THREE.BoxGeometry(w, 0.004, d), 'Accent', { outline: 0, cast: false });
      m.position.set(x, TOP_Y + 0.002, z);
      const mat = m.material as StudioMaterial;
      mat.uniforms.uSat.value = 0;
      this.rimMats.push(mat);
      inner.add(m);
    };
    const rw = 0.0045;
    bar(SLOT_LEN + 2 * rw, rw, SLOT_X, SLOT_Z - SLOT_W / 2 - rw / 2);
    bar(SLOT_LEN + 2 * rw, rw, SLOT_X, SLOT_Z + SLOT_W / 2 + rw / 2);
    bar(rw, SLOT_W, SLOT_X - SLOT_LEN / 2 - rw / 2, SLOT_Z);
    bar(rw, SLOT_W, SLOT_X + SLOT_LEN / 2 + rw / 2, SLOT_Z);
    // where the card comes out
    const out = part(new THREE.BoxGeometry(0.082, 0.003, 0.01), 'Ink', { outline: 0, cast: false });
    out.position.set(OUT_X, TOP_Y + 0.0005, OUT_Z);
    inner.add(out);
    // two reading lamps over the slot: the guidelines and the home's history
    const target = new THREE.Vector3(SLOT_X, TOP_Y, SLOT_Z);
    [-0.088, 0.03].forEach((lx, i) => {
      const foot = new THREE.Vector3(lx, TOP_Y, -0.05);
      const base = part(new THREE.CylinderGeometry(0.015, 0.017, 0.007, 20), 'Metal', { outline: 0.8 });
      base.position.copy(foot).setY(TOP_Y + 0.0035);
      inner.add(base);
      const knee = new THREE.Vector3(lx, TOP_Y + 0.105, -0.046);
      const head = new THREE.Vector3(lx * 0.4 + SLOT_X * 0.6, TOP_Y + 0.098, SLOT_Z - 0.014);
      inner.add(rod(foot, knee, 0.005, 'Metal'));
      inner.add(rod(knee, head, 0.0045, 'Metal'));
      const down = target.clone().sub(head).normalize();
      const shade = part(new THREE.ConeGeometry(0.024, 0.032, 22, 1, true), 'Dark', { outline: 1.1 });
      (shade.material as StudioMaterial).side = THREE.DoubleSide;
      shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down);
      shade.position.copy(head).addScaledVector(down, 0.008);
      inner.add(shade);
      const bulb = part(new THREE.SphereGeometry(0.0095, 14, 10), 'Accent', { outline: 0, cast: false });
      bulb.position.copy(head).addScaledVector(down, 0.018);
      const bm = bulb.material as StudioMaterial;
      bm.uniforms.uSat.value = 0;
      this.bulbMats.push(bm);
      inner.add(bulb);
      const len = head.distanceTo(target) - 0.016;
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, len, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: ORANGE,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down);
      beam.position.copy(head).addScaledVector(down, 0.018 + len / 2);
      beam.visible = false;
      this.beams.push(beam);
      inner.add(beam);
      // its name on the front, under a light
      const plate = part(new THREE.PlaneGeometry(0.094, 0.026), 'Paper', {
        map: canvasTexture(376, 104, (c, w, h) => drawPlate(c, w, h, i === 0 ? 'GUIDELINES' : 'HISTORY')),
        outline: 0,
        cast: false,
      });
      plate.position.set(i === 0 ? -0.05 : 0.05, 0.062, BD / 2 + 0.0008);
      inner.add(plate);
      const led = part(new THREE.SphereGeometry(0.005, 12, 8), 'Accent', { outline: 0, cast: false });
      led.position.set(i === 0 ? -0.05 : 0.05, 0.094, BD / 2 + 0.001);
      const lm = led.material as StudioMaterial;
      lm.uniforms.uSat.value = 0;
      this.ledMats.push(lm);
      inner.add(led);
    });
    this.boxInner = inner;
    this.piece(g, BOX.clone(), 'up', 0.05);
  }

  private buildDash() {
    const g = new THREE.Group();
    g.position.copy(DASH);
    g.rotation.y = DASH_YAW;
    const inner = new THREE.Group();
    g.add(inner);
    const frame = part(new RoundedBoxGeometry(DASH_W + 0.018, DASH_H + 0.018, 0.014, 3, 0.009), 'Dark', { outline: 1.4 });
    inner.add(frame);
    this.dashTex = canvasTexture(512, 384, (c, w, h) => this.drawDash(c, w, h));
    const glass = part(new THREE.PlaneGeometry(DASH_W, DASH_H), 'Light', { map: this.dashTex, outline: 0, cast: false });
    glass.position.z = 0.0075;
    inner.add(glass);
    this.dashInner = inner;
    this.piece(g, DASH.clone(), 'pop', 0.2);
  }

  /** two halves hinged down the middle, so it can buckle and fold */
  private buildEnvelope() {
    const e = new THREE.Group();
    this.envTex = canvasTexture(320, 208, (c, w, h) => drawEnvelope(c, w, h, this.home));
    const half = (right: boolean) => {
      const pivot = new THREE.Group();
      pivot.position.z = -ENV_T / 2;
      const body = part(new THREE.BoxGeometry(ENV_W / 2, ENV_H, ENV_T), 'Paper', { outline: 1.1 });
      body.position.set((right ? 1 : -1) * (ENV_W / 4), 0, ENV_T / 2);
      pivot.add(body);
      const geo = new THREE.PlaneGeometry(ENV_W / 2, ENV_H);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + (right ? 0.5 : 0));
      const face = part(geo, 'Paper', { map: this.envTex, outline: 0, cast: false });
      face.position.set((right ? 1 : -1) * (ENV_W / 4), 0, ENV_T + 0.0004);
      pivot.add(face);
      e.add(pivot);
      return pivot;
    };
    this.envL = half(false);
    this.envR = half(true);
    e.visible = false;
    this.env = e;
    this.dynamic.add(e);
  }

  private buildCard() {
    const c = new THREE.Group();
    const body = part(new THREE.BoxGeometry(0.076, 0.05, 0.0025), 'Paper', { outline: 1.1 });
    c.add(body);
    this.cardTex = canvasTexture(256, 168, (g, w, h) => drawCard(g, w, h, this.home));
    const face = part(new THREE.PlaneGeometry(0.072, 0.047), 'Paper', { map: this.cardTex, outline: 0, cast: false });
    face.position.z = 0.0012;
    c.add(face);
    c.visible = false;
    this.card = c;
    this.dynamic.add(c);
  }

  // ------------------------------------------------------------ canvases

  private drawPhone(g: CanvasRenderingContext2D, w: number, h: number) {
    g.fillStyle = '#e2e1db';
    g.fillRect(0, 0, w, h);
    // one bar of signal is enough for a text
    for (let i = 0; i < 4; i++) {
      const bh = 8 + i * 6;
      g.fillStyle = i === 0 ? INK : '#b9b8b2';
      g.fillRect(14 + i * 10, 34 - bh, 7, bh);
    }
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'right';
    g.font = `700 18px ${MONO}`;
    g.fillText('SMS', w - 12, 30);
    g.textAlign = 'center';
    g.font = `700 28px ${MONO}`;
    g.fillText('CHECK-IN', w / 2, 84);
    g.font = `700 26px ${MONO}`;
    if (this.phoneState === 'sending') {
      const dots = '.'.repeat(1 + (Math.floor(this.phoneT * 6) % 3));
      g.fillText(`SENDING${dots}`.padEnd(10, ' '), w / 2 + 8, 128);
    } else if (this.phoneState === 'sent') {
      g.fillText('SENT', w / 2 - 14, 128);
      g.fillStyle = ORANGE;
      g.fillText('✓', w / 2 + 46, 128);
    } else g.fillText(`HOME ${this.home}`, w / 2, 128);
  }

  private drawDash(g: CanvasRenderingContext2D, w: number, h: number) {
    g.fillStyle = '#f6f5f1';
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    // title bar
    g.fillStyle = '#dcdbd7';
    g.fillRect(0, 0, w, 52);
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.font = `700 26px ${MONO}`;
    g.fillText('VISIT ORDER', 20, 27);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#a9a8a4';
      g.beginPath();
      g.arc(w - 26 - i * 28, 26, 8, 0, Math.PI * 2);
      g.fill();
    }
    // the map: a few roads, the homes, the base and the route in visit order
    g.fillStyle = '#e9e8e3';
    g.beginPath();
    g.roundRect(12, 64, 216, 268, 10);
    g.fill();
    g.save();
    g.beginPath();
    g.roundRect(12, 64, 216, 268, 10);
    g.clip();
    g.strokeStyle = '#d4d3ce';
    g.lineWidth = 12;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(12, 196);
    g.lineTo(228, 186);
    g.moveTo(118, 64);
    g.lineTo(124, 332);
    g.moveTo(20, 332);
    g.lineTo(220, 70);
    g.stroke();
    const top = this.order[0];
    const pts = [BASE, ...this.order.map((k) => MAP[k])];
    g.lineWidth = 4;
    g.strokeStyle = INK;
    g.setLineDash([9, 8]);
    g.beginPath();
    for (let i = 1; i < pts.length - 1; i++) {
      g.moveTo(pts[i][0], pts[i][1]);
      g.lineTo(pts[i + 1][0], pts[i + 1][1]);
    }
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = ORANGE;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(BASE[0], BASE[1]);
    g.lineTo(MAP[top][0], MAP[top][1]);
    g.stroke();
    // the base: a flag
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(BASE[0] - 6, BASE[1] + 14);
    g.lineTo(BASE[0] - 6, BASE[1] - 16);
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(BASE[0] - 6, BASE[1] - 16);
    g.lineTo(BASE[0] + 14, BASE[1] - 10);
    g.lineTo(BASE[0] - 6, BASE[1] - 4);
    g.fill();
    for (const k of this.order) {
      const [x, y] = MAP[k];
      house(g, x, y, 30, k === top ? ORANGE : INK);
      g.fillStyle = INK;
      g.textAlign = 'center';
      g.font = `700 17px ${MONO}`;
      g.fillText(String(k), x, y + 28);
    }
    // the pin over the home that comes first, dropped in with a bounce
    const [px, py] = MAP[top];
    const drop = this.pinT < 1 ? Math.abs(Math.cos(this.pinT * Math.PI * 2.5)) * (1 - this.pinT) * 26 : 0;
    g.fillStyle = ORANGE;
    g.beginPath();
    g.arc(px, py - 36 - drop, 9, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(px - 6, py - 31 - drop);
    g.lineTo(px, py - 20 - drop);
    g.lineTo(px + 6, py - 31 - drop);
    g.fill();
    // a health worker on the way there
    const k = smooth(this.walk);
    const wx = BASE[0] + (px - BASE[0]) * k;
    const wy = BASE[1] + (py - BASE[1]) * k - Math.abs(Math.sin(this.walk * 18)) * 3 * (this.walk < 1 ? 1 : 0);
    g.fillStyle = INK;
    g.beginPath();
    g.arc(wx + 14, wy - 16, 5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.roundRect(wx + 9, wy - 10, 10, 15, 4);
    g.fill();
    g.restore();
    // the list
    g.textAlign = 'left';
    const tags = ['FIRST', 'SOON', 'SOON', 'LATER'];
    for (let i = 1; i < 4; i++) {
      g.fillStyle = '#dcdbd7';
      g.fillRect(240, 64 + i * 66, w - 254, 2);
    }
    const sk = smooth(this.sortT);
    this.order.forEach((k2) => {
      const from = this.rowFrom[k2] ?? this.rowTo[k2] ?? 0;
      const to = this.rowTo[k2] ?? 0;
      const idx = from + (to - from) * sk;
      const y = 97 + idx * 66;
      const first = to === 0;
      g.fillStyle = GREY;
      g.font = `600 24px ${MONO}`;
      g.fillText(String(Math.round(idx) + 1), 246, y);
      g.fillStyle = first ? ORANGE : INK;
      g.font = `700 32px ${MONO}`;
      g.fillText(`HOME ${k2}`, 276, y);
      const tag = tags[Math.min(3, Math.round(idx))];
      g.font = `700 15px ${MONO}`;
      const tw = g.measureText(tag).width + 18;
      const tx = w - 16 - tw;
      if (first) {
        g.fillStyle = ORANGE;
        g.beginPath();
        g.roundRect(tx, y - 13, tw, 26, 13);
        g.fill();
        g.fillStyle = '#ffffff';
      } else {
        g.strokeStyle = '#b9b8b2';
        g.lineWidth = 2;
        g.beginPath();
        g.roundRect(tx, y - 13, tw, 26, 13);
        g.stroke();
        g.fillStyle = GREY;
      }
      g.fillText(tag, tx + 9, y + 1);
    });
    g.fillStyle = GREY;
    g.font = `600 15px ${MONO}`;
    g.fillText('SYNTHETIC DEMO DATA', 20, h - 26);
  }

  private redraw(tex: THREE.CanvasTexture, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const c = tex.image as HTMLCanvasElement;
    draw(c.getContext('2d')!, c.width, c.height);
    tex.needsUpdate = true;
  }

  // ------------------------------------------------------------ story

  protected reset(s: Studio) {
    this.s = s;
    this.phase = 'idle';
    this.t = 0;
    this.cycle = 0;
    this.order = [3, 12, 5, 7];
    this.home = 7;
    this.rowFrom = {};
    this.rowTo = {};
    this.order.forEach((k, i) => (this.rowTo[k] = i));
    this.sortT = 1;
    this.walk = 1;
    this.pinT = 1;
    this.phoneState = 'idle';
    this.phoneDirty = true;
    this.dashDirty = true;
    this.lit = [0, 0];
    this.shake = this.gulp = this.rim = this.buzz = this.launch = this.stall = 0;
    this.lastFace = '';
    if (this.env) {
      this.env.visible = false;
      this.card.visible = false;
      this.redraw(this.envTex, (c, w, h) => drawEnvelope(c, w, h, this.home));
      this.redraw(this.cardTex, (c, w, h) => drawCard(c, w, h, this.home));
    }
  }

  face(name: string) {
    if (name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor!.express(name);
  }

  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
    const s = this.s;
    if (p === 'idle') {
      this.home = this.order[this.order.length - 1];
      this.phoneState = 'idle';
      this.phoneDirty = true;
      this.redraw(this.envTex, (c, w, h) => drawEnvelope(c, w, h, this.home));
      this.redraw(this.cardTex, (c, w, h) => drawCard(c, w, h, this.home));
    }
    if (p === 'buzz') {
      this.phoneState = 'sending';
      this.phoneDirty = true;
    }
    if (p === 'ride') {
      const d = s.deck!;
      this.landAngle = d.angle;
      this.rideA = d.recordAngle(LAND_A);
      this.landed = 0;
      this.phoneState = 'sent';
      this.phoneDirty = true;
      s.letters?.bounce(0.25, false, 0.1);
    }
    if (p === 'wait') {
      s.deck!.recordFixed(RIDE_R, PICK_A, this.waitWorld);
      this.waitWorld.y += 0.0015;
      flatOn(PICK_A, this.qWait);
      this.held.pos.copy(this.waitWorld);
      this.held.q.copy(this.qWait);
      this.held.fold = this.held.buckle = this.held.squash = 0;
      // the first time he tries it as it is; after that he knows to fold it first
      s.actor!.play(this.cycle % 2 === 0 ? TRY_CLIP : FOLD_CLIP, { restart: true });
    }
    if (p === 'card') this.card.visible = true;
    if (p === 'update') {
      this.card.visible = false;
      const before = this.order.slice();
      this.order = [this.home, ...before.filter((k) => k !== this.home)];
      this.rowFrom = {};
      this.rowTo = {};
      before.forEach((k, i) => (this.rowFrom[k] = i));
      this.order.forEach((k, i) => (this.rowTo[k] = i));
      this.sortT = 0;
      this.pinT = 0;
      this.walk = 0;
      this.dashPop = 1;
      this.dashDirty = true;
      s.letters?.bounce(0.7, true, 0.5);
      s.engine.cam.kick(0.25);
      s.actor!.play(NOD_CLIP, { restart: true });
    }
  }

  /** his fingers close on it */
  grab() {
    this.phase = 'held';
    this.t = 0;
  }

  /** it will not go in: it buckles, the box complains and the record stalls */
  jam() {
    this.shake = 1;
    this.rim = 1;
    this.stall = 0.55;
    this.s.engine.cam.kick(0.4);
    this.s.letters?.bounce(0.35, false, 0.95);
  }

  /** folded, it slides in */
  post() {
    this.rim = 1;
  }

  /** and drops inside */
  swallow() {
    this.gulp = 1;
    this.env.visible = false;
    this.s.engine.cam.kick(0.2);
    this.go('process');
  }

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    const now = s.engine.time;
    this.t += dt;
    if (s.reduced) {
      this.still(s);
      return;
    }
    if (this.stilled) {
      // reduced motion was switched off mid-visit: start the story over
      this.stilled = false;
      this.reset(s);
    }

    let pitch = 0.32;
    let buzz = 0;
    let lit0 = 0;
    let lit1 = 0;
    switch (this.phase) {
      case 'idle':
        if (this.live && this.t > (this.cycle === 0 ? 0.7 : 1.3)) this.go('buzz');
        break;
      case 'buzz':
        buzz = this.t < 0.62 ? 1 : 0;
        this.launch = clamp01((this.t - 0.6) / 0.12);
        if (this.t > 0.72) this.go('flight');
        break;
      case 'flight':
        if (this.t > FLIGHT_T) this.go('ride');
        break;
      case 'ride': {
        pitch = 0.45;
        const aw = LAND_A - (d.angle - this.landAngle);
        if (aw <= PICK_A) this.go('wait');
        break;
      }
      case 'wait':
      case 'held':
        pitch = 0.1;
        break;
      case 'process':
        pitch = 0.25 + 0.95 * smooth(this.t / 1.2);
        lit0 = env(this.t, 0.05, 0.16, 0.5, 0.66);
        lit1 = env(this.t, 0.52, 0.63, 0.98, 1.14);
        if (this.t > 1.32) this.go('card');
        break;
      case 'card':
        pitch = 1.2;
        if (this.t > CARD_T) this.go('update');
        break;
      case 'update':
        pitch = 1.2 - 0.88 * smooth(this.t / 1.6);
        if (this.t > 2.6) {
          this.cycle++;
          this.go('idle');
        }
        break;
    }
    if (this.stall > 0) {
      this.stall -= dt;
      d.motor = false;
      d.hold = 0.7;
    } else {
      d.motor = true;
      d.hold = 0;
    }
    d.pitch = pitch;

    // the phone: buzzes on its stand, blinks, squats and spits the envelope out
    this.buzz += (buzz - this.buzz) * Math.min(1, dt * 18);
    const b = this.buzz;
    this.phoneInner.rotation.set(0, Math.sin(now * 71) * 0.03 * b, Math.sin(now * 93) * 0.045 * b);
    const squat = this.phase === 'buzz' ? env(this.t, 0.52, 0.6, 0.62, 0.74) : 0;
    this.phoneInner.scale.set(1 + 0.06 * squat, 1 - 0.09 * squat, 1 + 0.06 * squat);
    const blink = (this.phase === 'buzz' || this.phase === 'flight') && Math.sin(now * 22) > -0.2 ? 1 : 0;
    this.phoneLed.uniforms.uSat.value = blink;
    this.phoneLed.uniforms.uEmissive.value = blink * 0.8;
    this.phoneT += dt;
    if (this.phoneDirty || (this.phoneState === 'sending' && this.phoneT % 0.16 < dt)) {
      this.phoneDirty = false;
      this.redraw(this.phoneTex, (c, w, h) => this.drawPhone(c, w, h));
    }

    // the box: lamps read in turn, the rim lights while something goes in, it shakes on a jam
    this.lit[0] += (lit0 - this.lit[0]) * Math.min(1, dt * 20);
    this.lit[1] += (lit1 - this.lit[1]) * Math.min(1, dt * 20);
    for (let i = 0; i < 2; i++) {
      const L = this.lit[i];
      this.bulbMats[i].uniforms.uSat.value = L;
      this.bulbMats[i].uniforms.uEmissive.value = L;
      this.ledMats[i].uniforms.uSat.value = L;
      this.ledMats[i].uniforms.uEmissive.value = L;
      this.beams[i].visible = L > 0.01 && this.fade > 0.5;
      this.beams[i].material.opacity = 0.42 * L;
    }
    const going = this.phase === 'held' && this.held.pos.distanceTo(this.slotWorld) < 0.12;
    this.rim = Math.max(going ? 1 : 0, this.rim - dt * 2.2);
    for (const m of this.rimMats) {
      m.uniforms.uSat.value = this.rim;
      m.uniforms.uEmissive.value = 0.5 * this.rim;
    }
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.gulp = Math.max(0, this.gulp - dt * 3.5);
    const hum = this.phase === 'process' ? 1 : 0;
    const sh = this.shake;
    this.boxInner.position.set(Math.sin(now * 61) * 0.004 * sh + Math.sin(now * 113) * 0.0008 * hum, Math.abs(Math.sin(now * 37)) * 0.004 * sh, 0);
    this.boxInner.rotation.set(0, 0, Math.sin(now * 47) * 0.05 * sh);
    const gp = Math.sin(Math.PI * clamp01(1 - this.gulp));
    this.boxInner.scale.set(1 + 0.05 * gp * (this.gulp > 0 ? 1 : 0), 1 - 0.08 * gp * (this.gulp > 0 ? 1 : 0), 1);

    // the visit list: rows re-sort, the pin drops, the health worker walks
    this.dashPop = Math.max(0, this.dashPop - dt * 3.5);
    this.dashInner.scale.setScalar(1 + 0.06 * Math.sin(Math.PI * this.dashPop));
    const moving = this.sortT < 1 || this.pinT < 1 || this.walk < 1;
    this.sortT = Math.min(1, this.sortT + dt / 0.55);
    this.pinT = Math.min(1, this.pinT + dt / 0.9);
    if (this.phase === 'update' || this.walk < 1) this.walk = Math.min(1, this.walk + dt / 2.2);
    this.dashT += dt;
    if (this.dashDirty || (moving && this.dashT > 0.06)) {
      this.dashT = 0;
      this.dashDirty = false;
      this.redraw(this.dashTex, (c, w, h) => this.drawDash(c, w, h));
    }

    this.direct(s);
  }

  /** after the deck has turned for the frame: the envelope and the card */
  late(s: Studio) {
    if (this.gone || s.reduced) return;
    const d = s.deck!;
    const e = this.env;
    const f = Math.max(0.0001, this.fade);
    switch (this.phase) {
      case 'buzz':
      case 'flight': {
        const k = this.phase === 'flight' ? clamp01(this.t / FLIGHT_T) : 0;
        if (this.phase === 'buzz' && this.launch <= 0) {
          e.visible = false;
          break;
        }
        phonePoint(0, PH_H + 0.01, 0, _v);
        d.recordFixed(RIDE_R, LAND_A, _w);
        _w.y += 0.0015;
        const p = _u.lerpVectors(_v, _w, smooth(k));
        p.y = _v.y + (_w.y - _v.y) * k + 0.16 * 4 * k * (1 - k);
        // out of the top of the phone: it starts small and long, as if squeezed out
        const grow = this.phase === 'buzz' ? 0.45 * this.launch : 0.45 + 0.55 * smooth(k / 0.25);
        p.y += this.phase === 'buzz' ? -ENV_H * 0.4 * (1 - this.launch) : 0;
        _q.setFromEuler(_e.set(PHONE_LEAN, PHONE_YAW, 0, 'YXZ'));
        flatOn(LAND_A, _q2);
        _q.slerp(_q2, smooth(k));
        _q2.setFromAxisAngle(UP, Math.PI * 2 * smooth(k));
        _q.premultiply(_q2);
        this.placeEnv(p, _q, 0, 0, grow, grow * (1 + 0.25 * (1 - smooth(k / 0.3))), f);
        break;
      }
      case 'ride': {
        d.recordPoint(RIDE_R, this.rideA, _v);
        _v.y += 0.0015;
        const aw = LAND_A - (d.angle - this.landAngle);
        flatOn(aw, _q);
        this.landed = Math.min(1, this.landed + 1 / 60 / 0.22);
        const sq = Math.sin(Math.PI * this.landed) * (1 - this.landed);
        this.placeEnv(_v, _q, 0, 0, 1 + 0.25 * sq, 1 + 0.25 * sq, f, 1 - 0.5 * sq);
        break;
      }
      case 'wait':
        this.placeEnv(this.waitWorld, this.qWait, 0, 0, 1, 1, f);
        break;
      case 'held': {
        const h = this.held;
        // the clip tracks its visual centre; the hinge sits a quarter-width to the right once folded
        _v.set((ENV_W / 4) * h.fold, 0, 0).applyQuaternion(h.q).add(h.pos);
        this.placeEnv(_v, h.q, h.fold, h.buckle, 1 + 0.06 * h.squash, 1 - 0.24 * h.squash, f);
        break;
      }
      default:
        e.visible = false;
    }

    // the card: up out of the box, then into the list
    const c = this.card;
    if (this.phase === 'process' && this.t > 1.0) {
      const k = smooth((this.t - 1.0) / 0.32);
      c.visible = true;
      _v.copy(this.outWorld).addScaledVector(UP, -0.02 + 0.064 * k);
      c.position.copy(_v);
      c.quaternion.copy(this.qUp);
      c.scale.setScalar(f);
      this.cardWorld.copy(_v);
    } else if (this.phase === 'card') {
      const k = smooth(this.t / CARD_T);
      _v.copy(this.outWorld).addScaledVector(UP, 0.044);
      _w.lerpVectors(_v, this.rowWorld, k);
      _w.y += 0.16 * 4 * k * (1 - k);
      c.visible = true;
      c.position.copy(_w);
      _q.copy(this.qUp).slerp(this.qDash, k);
      _q2.setFromAxisAngle(UP, Math.sin(Math.PI * k) * 0.6);
      c.quaternion.copy(_q).multiply(_q2);
      c.scale.setScalar(Math.max(0.0001, (1 - 0.45 * k) * f));
      this.cardWorld.copy(_w);
    } else if (this.phase !== 'process') c.visible = false;
  }

  private placeEnv(p: THREE.Vector3, q: THREE.Quaternion, fold: number, buckle: number, sx: number, sy: number, f: number, sz = 1) {
    const e = this.env;
    e.visible = f > 0.002;
    e.position.copy(p);
    e.quaternion.copy(q);
    e.scale.set(sx * f, sy * f, sz * f);
    this.envR.rotation.y = Math.PI * fold - BUCKLE * buckle;
    this.envL.rotation.y = BUCKLE * buckle;
    this.envWorld.copy(p);
  }

  /** reduced motion: folded and half posted, both lamps reading, the list already updated */
  private still(s: Studio) {
    const d = s.deck!;
    d.motor = false;
    if (!this.stilled) {
      this.stilled = true;
      this.home = 7;
      this.order = [7, 3, 12, 5];
      this.rowFrom = {};
      this.rowTo = {};
      this.order.forEach((k, i) => (this.rowTo[k] = i));
      this.sortT = this.pinT = this.walk = 1;
      this.walk = 0.6;
      this.phoneState = 'sent';
      this.redraw(this.phoneTex, (c, w, h) => this.drawPhone(c, w, h));
      this.redraw(this.dashTex, (c, w, h) => this.drawDash(c, w, h));
      this.redraw(this.envTex, (c, w, h) => drawEnvelope(c, w, h, 7));
    }
    for (let i = 0; i < 2; i++) {
      this.bulbMats[i].uniforms.uSat.value = 1;
      this.bulbMats[i].uniforms.uEmissive.value = 1;
      this.ledMats[i].uniforms.uSat.value = 1;
      this.ledMats[i].uniforms.uEmissive.value = 1;
      this.beams[i].visible = this.fade > 0.5;
      this.beams[i].material.opacity = 0.3;
    }
    for (const m of this.rimMats) m.uniforms.uSat.value = 1;
    this.phoneLed.uniforms.uSat.value = 0;
    this.phoneInner.rotation.set(0, 0, 0);
    this.phoneInner.scale.setScalar(1);
    this.boxInner.position.set(0, 0, 0);
    this.boxInner.rotation.set(0, 0, 0);
    this.boxInner.scale.setScalar(1);
    this.dashInner.scale.setScalar(1);
    this.card.visible = false;
    // the folded envelope, halfway into the slot
    _v.copy(this.slotWorld).addScaledVector(UP, ENV_H / 2 - 0.028);
    _w.set(ENV_W / 4, 0, 0).applyQuaternion(this.qUp).add(_v);
    this.placeEnv(_w, this.qUp, 1, 0, 1, 1, Math.max(0.0001, this.fade));
    const a = s.actor!;
    a.lookAt(this.slotWorld, 2, 0.5, 0.8);
    this.face('smug');
  }

  private direct(s: Studio) {
    const a = s.actor!;
    const c = a.current;
    if (c === TRY_CLIP || c === FOLD_CLIP) return;
    let face = 'content';
    switch (this.phase) {
      case 'idle':
        a.lookAt(this.cycle % 2 ? this.dashWorld : this.lampWorld, 2, 0.4, 0.5);
        face = 'content';
        break;
      case 'buzz':
        a.lookAt(this.phoneWorld, 4, 0.3, 0.9);
        face = 'focus';
        break;
      case 'flight':
      case 'ride':
      case 'wait':
        a.lookAt(this.envWorld, 4, 0.15, 0.95);
        face = 'focus';
        break;
      case 'process':
        a.lookAt(this.lampWorld, 3, 0.3, 0.8);
        face = 'focus';
        break;
      case 'card':
        a.lookAt(this.cardWorld, 5, 0.12, 1);
        face = 'focus';
        break;
      case 'update':
        if (c !== NOD_CLIP) {
          a.lookAt(this.t > 1.5 ? s.visitor : this.dashWorld, 3, 0.4, 0.8);
          face = this.t > 1.5 ? 'content' : 'delighted';
        } else face = 'delighted';
        break;
      default:
        break;
    }
    this.face(face);
  }
}

/** a round rod between two points (local) */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, style: string) {
  const len = a.distanceTo(b);
  const m = part(new THREE.CylinderGeometry(r, r, len, 10), style, { outline: 0.8 });
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, _v.copy(b).sub(a).normalize());
  return m;
}

export const triageDesk = new TriageDesk();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _h = new THREE.Vector3();
const _h2 = new THREE.Vector3();
const _c = new THREE.Vector3();
const _k = new THREE.Vector3();
const _o = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

const REST_R = v3(-0.235, 0.404, -0.335);
const REST_L = v3(0.05, 0.405, -0.31);
/** in front of his chest, below his chin and to his left, where you can see it */
const HOLD = v3(-0.015, 0.53, -0.24);
const FINGER_R = v3(0.3, -0.45, 0.84);
const FINGER_L = v3(-0.3, -0.45, 0.84);
const PALM = v3(0, -0.9, 0.42);
const DOWN = v3(0, -1, 0);
const GRAB_AT = 0.36;

function aashaStance(p: Pose, a: Actor) {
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

type Get = (out: THREE.Vector3) => THREE.Vector3;
type PKey = [number, Get];

/** through keyed points, eased between them; a getter can move (a hand on a moving envelope) */
function path(keys: PKey[], t: number, out: THREE.Vector3) {
  if (t <= keys[0][0]) return keys[0][1](out);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const k = smooth((t - keys[i - 1][0]) / Math.max(1e-6, keys[i][0] - keys[i - 1][0]));
      keys[i - 1][1](out);
      keys[i][1](_k);
      return out.lerp(_k, k);
    }
  }
  return keys[keys.length - 1][1](out);
}

const at = (p: THREE.Vector3): Get => (out) => out.copy(p);
const waitAt: Get = (out) => out.copy(triageDesk.waitWorld);
/** over the slot, its lower edge `lift` above the top */
const overSlot = (lift: number): Get => (out) => out.copy(triageDesk.slotWorld).addScaledVector(UP, ENV_H / 2 + lift);

/** a point on the envelope as the clip holds it: (lx, ly) on its face, on the half that folds or not */
function onEnv(lx: number, ly: number, out: THREE.Vector3) {
  const h = triageDesk.held;
  const fold = h.fold;
  // hinge = visual centre + a quarter-width once folded
  _o.set((ENV_W / 4) * fold, 0, 0);
  if (lx > 0) {
    const th = Math.PI * fold - BUCKLE * h.buckle;
    _o.x += lx * Math.cos(th);
    _o.z -= lx * Math.sin(th);
  } else {
    const th = BUCKLE * h.buckle;
    _o.x += lx * Math.cos(th);
    _o.z -= lx * Math.sin(th);
  }
  _o.y += ly;
  return out.copy(_o).applyQuaternion(h.q).add(h.pos);
}
const cornerR: Get = (out) => onEnv(0.05, 0.028, out);
const cornerL: Get = (out) => onEnv(-0.05, 0.028, out);
const topL: Get = (out) => onEnv(-0.02, ENV_H / 2, out);
/** the fold, once it is folded: the hinge line, from top to bottom */
const crease = (k: number): Get => (out) => onEnv(0.0001, ENV_H / 2 - 0.004 - (ENV_H - 0.012) * k, out);
const rest = (side: 'L' | 'R'): Get => (out) => out.copy(side === 'L' ? REST_L : REST_R);

const ZAXIS = new THREE.Vector3(0, 0, 1);
const _qr = new THREE.Quaternion();

/** where the envelope is while he has it, and which way it faces (`roll` tips it in its own plane) */
function holdEnvelope(t: number, keys: PKey[], up: number, fold: number, buckle: number, squash: number, roll = 0) {
  const h = triageDesk.held;
  path(keys, t, h.pos);
  h.q.copy(triageDesk.qWait).slerp(triageDesk.qUp, up);
  if (roll) h.q.multiply(_qr.setFromAxisAngle(ZAXIS, roll));
  h.fold = fold;
  h.buckle = buckle;
  h.squash = squash;
}

/** pinching it: fingers over the top edge from behind */
function pinch(p: Pose, a: Actor, side: 'L' | 'R', target: THREE.Vector3, w: number, onIt: number) {
  const fin = side === 'L' ? FINGER_L : FINGER_R;
  _qa.copy(triageDesk.held.q);
  _h2.copy(fin).applyQuaternion(_qa);
  const fingers = _h.copy(_h2).lerp(fin, 1 - onIt);
  placeHand(p, a, side, target, fingers, PALM, pole(a, side === 'L' ? 0.8 : -0.8, 0.45, -0.75), w, 0.012);
  p.grip(side, 0.35 + 0.35 * onIt, 0.45 + 0.35 * onIt, 0.2 + 0.3 * onIt, w);
}

/** the first time: it buckles in the slot, a look at you, a neat fold, a crease, and in it goes */
const TRY_CLIP: Clip = {
  name: 'aasha.try',
  duration: 5.0,
  fadeIn: 0.12,
  fadeOut: 0.45,
  secondary: 0.45,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const D = triageDesk;
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(D.waitWorld, 7, 0.6, 1);
      D.face('focus');
    }
    if (hit(GRAB_AT)) D.grab();
    if (hit(0.86)) {
      a.lookAt(D.slotWorld, 7, 0.7, 1);
      D.face('determined');
    }
    if (hit(1.44)) {
      D.jam();
      D.face('surprised');
    }
    if (hit(1.86)) {
      a.lookAt(D.envWorld, 7, 0.4, 1);
      D.face('focus');
    }
    if (hit(2.3)) {
      a.lookAt(s.visitor, 8, 0.55, 1);
      D.face('deadpan');
    }
    if (hit(2.9)) {
      a.lookAt(D.envWorld, 7, 0.9, 1);
      D.face('determined');
    }
    if (hit(3.86)) a.lookAt(D.slotWorld, 7, 0.6, 1);
    if (hit(4.2)) D.post();
    if (hit(4.5)) {
      D.swallow();
      a.lookAt(s.visitor, 8, 0.5, 1);
      D.face('smug');
    }
  },
  pose(t, p, w, a) {
    const keys: PKey[] = [
      [0, waitAt],
      [GRAB_AT, waitAt],
      [0.8, at(HOLD)],
      [1.1, overSlot(0.07)],
      [1.28, overSlot(0.003)],
      [1.48, overSlot(-0.006)],
      [1.72, overSlot(0.065)],
      [2.2, at(HOLD)],
      [3.86, at(HOLD)],
      [4.2, overSlot(0.05)],
      [4.5, overSlot(-0.085)],
    ];
    const buckle = env(t, 1.3, 1.44, 1.48, 1.62, 'out') - 0.35 * env(t, 1.6, 1.68, 1.7, 1.86);
    const fold = smooth((t - 2.92) / 0.46);
    // spat back out of the slot, it wobbles
    const st = t - 1.52;
    const roll = st > 0 && st < 0.7 ? 0.3 * Math.sin(st * 24) * Math.exp(-st * 5.5) : 0;
    if (w > 0.5 && t >= GRAB_AT && t < 4.5)
      holdEnvelope(t, keys, smooth((t - GRAB_AT) / 0.4), fold, buckle, env(t, 1.3, 1.44, 1.48, 1.6), roll);

    // right hand: picks it up, lets go at the slot, back for the fold and the crease
    const right: PKey[] = [
      [0, rest('R')],
      [GRAB_AT, cornerR],
      [0.84, cornerR],
      [1.12, rest('R')],
      [1.96, rest('R')],
      [2.2, cornerR],
      [3.38, cornerR],
      [3.46, crease(0)],
      [3.78, crease(1)],
      [4.1, rest('R')],
    ];
    const onR = env(t, GRAB_AT - 0.05, GRAB_AT, 0.84, 0.92) + env(t, 2.12, 2.2, 3.78, 3.86);
    path(right, t, _c);
    pinch(p, a, 'R', _c, w, onR);
    // left hand: joins it, guides it into the slot, holds it for the fold, posts it
    const left: PKey[] = [
      [0, rest('L')],
      [0.56, rest('L')],
      [0.8, cornerL],
      [0.92, topL],
      [1.84, topL],
      [2.04, cornerL],
      [3.86, cornerL],
      [3.96, topL],
      [4.32, topL],
      [4.75, rest('L')],
    ];
    const onL = env(t, 0.72, 0.8, 4.32, 4.4);
    path(left, t, _c);
    pinch(p, a, 'L', _c, w, onL);
    // over to the box and back; a step back to look at it
    const lean = env(t, 0.8, 1.1, 1.7, 2.1) + env(t, 3.86, 4.15, 4.4, 4.8);
    p.add('spine', 3 * lean, -7 * lean, -3 * lean, w);
    p.add('chest', 2 * lean, -4 * lean, 0, w);
    p.root.x += 0.022 * lean * w;
    const pick = env(t, 0.1, GRAB_AT, GRAB_AT + 0.05, 0.6);
    p.add('spine', 4 * pick, 3 * pick, 0, w);
    // the jam: eyes wide; the look at you: flat; the crease: a satisfied little grin
    const jam = env(t, 1.42, 1.48, 1.62, 1.86);
    p.setFace('wide', 0.7 * jam, w);
    p.setFace('browUp', 0.6 * jam, w);
    p.setFace('o', 0.4 * jam, w);
    p.add('head', -5 * jam, 0, 0, w);
    const look = env(t, 2.3, 2.42, 2.78, 2.9);
    p.add('head', 0, 0, 5 * look, w);
    const neat = env(t, 3.46, 3.6, 3.76, 3.9);
    p.setFace('grin', 0.35 * neat, w);
    const nod = Math.exp(-Math.pow((t - 4.62) / 0.09, 2));
    p.add('head', 7 * nod, 0, 0, w);
  },
};

/** after the first time: he folds it before he even tries */
const FOLD_CLIP: Clip = {
  name: 'aasha.fold',
  duration: 2.9,
  fadeIn: 0.12,
  fadeOut: 0.45,
  secondary: 0.45,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const D = triageDesk;
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(D.waitWorld, 7, 0.6, 1);
      D.face('smug');
    }
    if (hit(GRAB_AT)) D.grab();
    if (hit(0.8)) {
      a.lookAt(D.envWorld, 7, 0.7, 1);
      D.face('focus');
    }
    if (hit(1.55)) a.lookAt(D.slotWorld, 7, 0.5, 1);
    if (hit(1.86)) D.post();
    if (hit(2.16)) {
      D.swallow();
      a.lookAt(s.visitor, 8, 0.5, 1);
      D.face('smug');
    }
  },
  pose(t, p, w, a) {
    const keys: PKey[] = [
      [0, waitAt],
      [GRAB_AT, waitAt],
      [0.76, at(HOLD)],
      [1.55, at(HOLD)],
      [1.86, overSlot(0.05)],
      [2.16, overSlot(-0.085)],
    ];
    const fold = smooth((t - 0.8) / 0.4);
    if (w > 0.5 && t >= GRAB_AT && t < 2.16) holdEnvelope(t, keys, smooth((t - GRAB_AT) / 0.4), fold, 0, 0);
    const right: PKey[] = [
      [0, rest('R')],
      [GRAB_AT, cornerR],
      [1.2, cornerR],
      [1.26, crease(0)],
      [1.5, crease(1)],
      [1.82, rest('R')],
    ];
    const onR = env(t, GRAB_AT - 0.05, GRAB_AT, 1.5, 1.58);
    path(right, t, _c);
    pinch(p, a, 'R', _c, w, onR);
    const left: PKey[] = [
      [0, rest('L')],
      [0.5, rest('L')],
      [0.74, cornerL],
      [1.55, cornerL],
      [1.64, topL],
      [2.0, topL],
      [2.4, rest('L')],
    ];
    const onL = env(t, 0.66, 0.74, 2.0, 2.08);
    path(left, t, _c);
    pinch(p, a, 'L', _c, w, onL);
    const lean = env(t, 1.55, 1.8, 2.05, 2.45);
    p.add('spine', 3 * lean, -7 * lean, -3 * lean, w);
    p.add('chest', 2 * lean, -4 * lean, 0, w);
    p.root.x += 0.022 * lean * w;
    const pick = env(t, 0.1, GRAB_AT, GRAB_AT + 0.05, 0.6);
    p.add('spine', 4 * pick, 3 * pick, 0, w);
    const neat = env(t, 1.26, 1.4, 1.5, 1.66);
    p.setFace('grin', 0.4 * neat, w);
  },
};

/** the list updates: a look up at it and a pleased nod */
const NOD_CLIP: Clip = {
  name: 'aasha.nod',
  duration: 1.5,
  fadeIn: 0.15,
  fadeOut: 0.4,
  secondary: 0.4,
  events(t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(triageDesk.dashWorld, 7, 0.9, 1);
      triageDesk.face('delighted');
    }
  },
  pose(t, p, w) {
    const nod = Math.exp(-Math.pow((t - 0.55) / 0.1, 2)) + 0.6 * Math.exp(-Math.pow((t - 0.85) / 0.09, 2));
    p.add('head', 8 * nod, 0, 0, w);
    p.add('chest', -2 * env(t, 0.1, 0.3, 1.0, 1.4), 0, 0, w);
    p.setFace('happy', 0.5 * env(t, 0.2, 0.35, 1.1, 1.45), w);
  },
};

export const AASHA_CLIPS: Record<string, Clip> = { try: TRY_CLIP, fold: FOLD_CLIP, nod: NOD_CLIP };

export function aashaEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = 0.32;
  d.hold = 0;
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
  s.letters!.show('AASHA', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.05, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => aashaStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function aashaExit(s: Studio) {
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
