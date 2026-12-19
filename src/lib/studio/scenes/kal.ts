import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, instancedPart, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { curve, env, placeHand, v3, DOWN } from './common';

/**
 * Track A2, Kal-Polymers: the turntable becomes a recycling line.
 *
 * A belt drops plastic flakes onto the record, which turns slowly as a
 * sorting table. A camera on a gooseneck looks at every piece that passes
 * (a grey box blinks round it). When something doesn't belong it boxes it in
 * orange and hangs a question mark over it, and that is all the camera does:
 * John checks the spec on his clipboard, grabs the oversized lever and yanks
 * it, and the gate on the reject bin swings out and knocks the piece in.
 * Good flakes ride on round to the sack.
 *
 * The machinery is a metaphor. He built the production dashboards (the small
 * screen shows the nine lines) and prototyped a classifier; nothing here
 * shows an automated reject system.
 *
 * Gags: the yank shakes his oversized hard hat loose and it slides down over
 * his eyes a beat later (puffing at it doesn't work; a toss of the head
 * does), and every so often the contaminant is a rubber duck, which ends up
 * peeking out of the reject bin.
 */

const LABEL: LabelSpec = { title: 'KAL-POLYMERS', side: 'TRACK 02 · A2', color: '#ff681c', ink: '#0b0b0b' };

const PITCH = 0.25; // sorting-table speed, x 33 1/3
const ARM_AWAY = -0.45; // tonearm swung back out of the way (relative yaw)
const RING = 0.255; // radius the flakes ride at
const CX = -0.16;
const CZ = 0.01;
const RECORD_Y = 0.453;
const DROP_A = Math.PI; // world angle where the belt drops them (9 o'clock)
const CAM_A = 2.0; // where the camera looks
const GATE_A = -0.12; // where the gate's paddle crosses the ring
const EXIT_A = -2.6; // where the fixed guide sweeps good flakes into the sack
// angle travelled since landing (the record turns clockwise: world angle falls)
const CAM_T = DROP_A - CAM_A;
const GATE_T = DROP_A - GATE_A;
const EXIT_T = DROP_A - EXIT_A;

const ring = (r: number, a: number, y = RECORD_Y) => v3(CX + Math.cos(a) * r, y, CZ - Math.sin(a) * r);

const BELT = { x0: -0.715, x1: -0.44, z: 0.01, top: 0.497, w: 0.09 };
const BELT_SPEED = 0.2;
const FEED_EVERY = 0.85;
const HOPPER = v3(-0.655, 0.592, 0.01);
const CAM_POST = v3(-0.3, 0.403, -0.305);
const CAM_SPOT = ring(RING, CAM_A);
const CAM_HEAD = v3(CAM_SPOT.x, 0.575, CAM_SPOT.z);
const LEVER = v3(0.25, 0.403, -0.29);
const LEVER_Y = 0.448;
const LEVER_LEN = 0.26;
const LEVER_REST = -0.12; // rotation.z at rest: top leaning out a touch
const LEVER_PULL = 1.15; // extra rotation when pulled all the way across
const BIN = ring(0.43, GATE_A, 0.403);
const BIN_SIZE = { w: 0.1, h: 0.066, d: 0.122 };
const GATE_MOUNT = ring(0.36, GATE_A - 0.14, 0.403);
const SACK = ring(0.42, -2.72, 0.403);
const FENCE_MOUNT = ring(0.365, EXIT_A - 0.15, 0.403);
const SCREEN = v3(-0.45, 0.403, -0.2);
const PEL = { w: 0.036, h: 0.016, d: 0.028 };
const HAT_OFFSET = v3(0, -0.125, 0.03); // hat base below the crown socket (world)
const PELLET_MAX = [12, 10];

// John's hands
const CB_REST = v3(-0.165, 0.515, -0.335);
const CB_READ = v3(-0.095, 0.625, -0.29);
const CB_FINGER = v3(0.85, 0.05, 0.5);
const CB_PALM = v3(0.1, 0.95, 0.3);
const CB_FINGER_READ = v3(0.75, 0.25, 0.6);
const CB_PALM_READ = v3(0.05, 0.75, 0.65);
const REST_L = v3(0.135, 0.404, -0.29);
const KNOB_FINGER = v3(0, -0.35, 1);

export const KAL_WIDE: CameraPose = {
  target: [-0.1, 0.62, -0.04],
  az: 9,
  el: 18,
  fov: 28,
  fit: [1.76, 1.52],
  frac: [0.55, 0.8],
  shift: [0.29, 0.033],
};
export const KAL_COMPACT: CameraPose = {
  target: [-0.1, 0.6, -0.05],
  az: 5,
  el: 24,
  fov: 28,
  fit: [1.48, 1.2],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

// ---------------------------------------------------------------- printed things

function drawSpec(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f7f6f2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#121214';
  g.font = `700 26px ${MONO}`;
  g.fillText('QC SPEC', w * 0.1, h * 0.12);
  g.fillStyle = '#9b9b9b';
  g.fillRect(w * 0.1, h * 0.155, w * 0.8, 3);
  const row = (y: number, icon: (x: number, y: number) => void, name: string, mark: string) => {
    icon(w * 0.2, y);
    g.fillStyle = '#3a3a3a';
    g.font = `600 20px ${MONO}`;
    g.fillText(name, w * 0.36, y + 7);
    g.fillStyle = '#121214';
    g.font = `700 28px ${MONO}`;
    g.fillText(mark, w * 0.8, y + 10);
  };
  row(h * 0.3, (x, y) => {
    g.fillStyle = '#c9c8c4';
    g.strokeStyle = '#3a3a3a';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x - 18, y - 11, 36, 22, 6);
    g.fill();
    g.stroke();
  }, 'FLAKE', '✓');
  row(h * 0.52, (x, y) => {
    g.fillStyle = '#2a2a2c';
    g.beginPath();
    g.arc(x, y, 16, 0, Math.PI * 2);
    g.fill();
  }, 'CAP', '✗');
  row(h * 0.74, (x, y) => {
    g.fillStyle = '#d6d5d0';
    g.strokeStyle = '#3a3a3a';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(x - 2, y + 5, 18, 11, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(x + 10, y - 9, 8, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }, 'DUCK', '?');
  g.fillStyle = '#b8b7b3';
  g.fillRect(w * 0.1, h * 0.9, w * 0.5, 3);
}

function drawBox(g: CanvasRenderingContext2D, w: number, h: number) {
  // detection brackets: four corners, white so the material colour tints them
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#ffffff';
  g.lineWidth = w * 0.07;
  g.lineCap = 'square';
  const m = w * 0.08;
  const l = w * 0.26;
  for (const [x, y, sx, sy] of [
    [m, m, 1, 1],
    [w - m, m, -1, 1],
    [m, h - m, 1, -1],
    [w - m, h - m, -1, -1],
  ]) {
    g.beginPath();
    g.moveTo(x, y + sy * l);
    g.lineTo(x, y);
    g.lineTo(x + sx * l, y);
    g.stroke();
  }
}

function drawTag(g: CanvasRenderingContext2D, w: number, h: number) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#ff681c';
  g.beginPath();
  g.roundRect(2, 2, w - 4, h - 4, w * 0.22);
  g.fill();
  g.fillStyle = '#0b0b0b';
  g.font = `700 ${Math.round(h * 0.72)}px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', w / 2, h * 0.54);
}

function drawReject(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#0b0b0b';
  g.font = `700 ${Math.round(h * 0.36)}px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('REJECT', w / 2, h * 0.5);
}

function drawSackLabel(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a2a2c';
  g.font = `700 ${Math.round(h * 0.4)}px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('FLAKES', w / 2, h * 0.52);
}

function drawScreen(g: CanvasRenderingContext2D, w: number, h: number, bars: number[], live: boolean) {
  g.fillStyle = '#111113';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#8d8d8d';
  g.font = `600 15px ${MONO}`;
  g.textAlign = 'left';
  g.fillText('PRODUCTION · LINES 1–9', 14, 24);
  g.fillStyle = live ? '#f3f2ee' : '#4a4a4d';
  g.beginPath();
  g.arc(w - 18, 19, 5, 0, Math.PI * 2);
  g.fill();
  const x0 = 14;
  const bw = (w - 28) / 9;
  const base = h - 30;
  const top = 42;
  g.fillStyle = '#2c2c30';
  g.fillRect(x0, base, w - 28, 2);
  g.textAlign = 'center';
  for (let i = 0; i < 9; i++) {
    const bh = (base - top) * bars[i];
    g.fillStyle = '#d6d6d6';
    g.fillRect(x0 + i * bw + 5, base - bh, bw - 10, bh);
    g.fillStyle = '#6f6f6f';
    g.font = `500 13px ${MONO}`;
    g.fillText(String(i + 1), x0 + i * bw + bw / 2, h - 10);
  }
}

// ---------------------------------------------------------------- the line

type Kind = 'pellet' | 'cap' | 'duck';
type Phase = 'hopper' | 'belt' | 'fall' | 'ride' | 'reject' | 'exit' | 'done';

interface Item {
  kind: Kind;
  tone: 0 | 1;
  phase: Phase;
  t: number;
  x: number;
  zOff: number;
  r: number;
  land: number;
  yaw0: number;
  yaw: number;
  tumble: number;
  squash: number;
  scanned: boolean;
  flagged: boolean;
  half: number;
  pos: THREE.Vector3;
  from: THREE.Vector3;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const UP = v3(0, 1, 0);
const Z_AXIS = v3(0, 0, 1);

class Line extends Set {
  private s!: Studio;
  // static pieces
  private cleats: THREE.Mesh[] = [];
  private rollers: THREE.Mesh[] = [];
  private led!: StudioMaterial;
  private cone!: THREE.LineSegments;
  private leverArm!: THREE.Group;
  private knobMat!: StudioMaterial;
  private paddle!: THREE.Group;
  private paddleRest = 0;
  private paddleOut = 0;
  private binLabel!: StudioMaterial;
  private sack!: THREE.Object3D;
  private screenTex!: THREE.CanvasTexture;
  // moving parts
  private pellets: THREE.InstancedMesh[] = [];
  private cap!: THREE.Group;
  private duck!: THREE.Group;
  private beakMat!: StudioMaterial;
  private binDucks: THREE.Object3D[] = [];
  private blinkBox!: THREE.Mesh;
  private flagBox!: THREE.Mesh;
  private tag!: THREE.Mesh;
  // John's props
  private hatRoot = new THREE.Group();
  private hatTilt = new THREE.Group();
  private clipboard!: THREE.Group;

  // state
  private items: Item[] = [];
  private feedT = 0;
  private count = 0;
  private nextBad = 4;
  private badCount = 0;
  private blinkItem: Item | null = null;
  private blinkT = 9;
  flagItem: Item | null = null;
  private flagT = 0;
  isDuck = false;
  slipDue = false;
  slipNow = false;
  private lineHeld = false;
  private lever = 0;
  private leverV = 0;
  private leverDrive = -1;
  private gate = 0;
  private gateShake = 0;
  private labelFlash = 0;
  private sackSquash = 0;
  private slip = 0;
  private slipDrive = -1;
  private wobble = 0;
  private wobbleV = 0;
  readAmt = 0;
  private appear = 0;
  private bars = [0.6, 0.72, 0.5, 0.8, 0.66, 0.58, 0.74, 0.62, 0.7];
  private barT = 0;
  private glanceT = 5;
  readonly flagWorld = new THREE.Vector3();
  readonly clipWorld = new THREE.Vector3();
  readonly binWorld = BIN.clone().setY(0.47);
  readonly scanWorld = CAM_SPOT.clone();
  readonly screenWorld = v3(SCREEN.x, 0.53, SCREEN.z);
  readonly sackWorld = SACK.clone().setY(0.5);

  protected build(s: Studio) {
    this.s = s;
    this.buildFeed();
    this.buildCamera();
    this.buildLever();
    this.buildBin();
    this.buildFence();
    this.buildSack();
    this.buildScreen();
    this.buildMoving();
    this.buildProps();
  }

  // --- the feed: hopper over a short belt that runs onto the record ---
  private buildFeed() {
    const g = new THREE.Group();
    const rb = (w: number, h: number, d: number, r = 0.006) => new RoundedBoxGeometry(w, h, d, 2, r);
    const len = BELT.x1 - BELT.x0;
    const mid = (BELT.x0 + BELT.x1) / 2;
    const belt = part(rb(len, 0.01, BELT.w, 0.004), 'Rubber', { outline: 1.2 });
    belt.position.set(mid, BELT.top - 0.005, BELT.z);
    g.add(belt);
    for (const z of [-1, 1]) {
      const rail = part(rb(len + 0.02, 0.026, 0.008, 0.003), 'Dark', { outline: 1 });
      rail.position.set(mid, BELT.top - 0.002, BELT.z + z * (BELT.w / 2 + 0.006));
      g.add(rail);
    }
    for (const x of [BELT.x0 + 0.012, BELT.x1 - 0.004]) {
      const r = part(new THREE.CylinderGeometry(0.012, 0.012, BELT.w + 0.004, 18).rotateX(Math.PI / 2), 'Metal', { outline: 0 });
      r.position.set(x, BELT.top - 0.012, BELT.z);
      g.add(r);
      this.rollers.push(r);
    }
    // legs stand on the plinth, clear of the record
    for (const x of [BELT.x0 + 0.04, -0.53]) {
      for (const z of [-1, 1]) {
        const leg = part(rb(0.012, BELT.top - 0.41, 0.012, 0.003), 'Dark', { outline: 0 });
        leg.position.set(x, 0.403 + (BELT.top - 0.41) / 2, BELT.z + z * (BELT.w / 2 + 0.006));
        g.add(leg);
      }
    }
    const cleat = rb(0.007, 0.007, BELT.w - 0.01, 0.002);
    for (let i = 0; i < 6; i++) {
      const c = part(cleat, 'Plastic', { outline: 0 });
      c.position.set(BELT.x0, BELT.top + 0.003, BELT.z);
      g.add(c);
      this.cleats.push(c);
    }
    // hopper: a square funnel on two posts, a few flakes waiting in it
    const funnel = part(new THREE.CylinderGeometry(0.078, 0.026, 0.1, 4, 1, true).rotateY(Math.PI / 4), 'Plastic', { outline: 1.3 });
    (funnel.material as StudioMaterial).side = THREE.DoubleSide;
    funnel.position.copy(HOPPER);
    g.add(funnel);
    const lip = part(new THREE.TorusGeometry(0.11, 0.004, 6, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4), 'Dark', { outline: 0 });
    lip.position.set(HOPPER.x, HOPPER.y + 0.05, HOPPER.z);
    g.add(lip);
    for (const z of [-1, 1]) {
      const post = part(rb(0.01, HOPPER.y - BELT.top, 0.01, 0.003), 'Dark', { outline: 0 });
      post.position.set(HOPPER.x - 0.04, (HOPPER.y + BELT.top) / 2, BELT.z + z * (BELT.w / 2 + 0.006));
      g.add(post);
    }
    const flake = new RoundedBoxGeometry(PEL.w, PEL.h, PEL.d, 2, 0.005);
    for (let i = 0; i < 5; i++) {
      const f = part(flake, i % 2 ? 'Plastic' : 'Paper', { outline: 0, cast: false });
      f.position.set(HOPPER.x + Math.sin(i * 2.3) * 0.03, HOPPER.y + 0.03 + (i % 2) * 0.008, HOPPER.z + Math.cos(i * 1.7) * 0.03);
      f.rotation.set(Math.sin(i) * 0.5, i * 1.3, Math.cos(i * 2) * 0.4);
      g.add(f);
    }
    this.piece(g, v3(-0.58, 0.403, BELT.z), 'up');
  }

  // --- the classifier: a camera on a gooseneck, looking straight down at the ring ---
  private buildCamera() {
    const g = new THREE.Group();
    const foot = part(new THREE.CylinderGeometry(0.03, 0.034, 0.012, 24), 'Dark', { outline: 1 });
    foot.position.set(CAM_POST.x, 0.409, CAM_POST.z);
    g.add(foot);
    const top = v3(CAM_POST.x, 0.62, CAM_POST.z);
    const post = part(new THREE.CylinderGeometry(0.006, 0.006, top.y - 0.415, 10), 'Chrome', { outline: 0 });
    post.position.set(CAM_POST.x, (top.y + 0.415) / 2, CAM_POST.z);
    g.add(post);
    const neck = new THREE.CatmullRomCurve3([top, v3(top.x + 0.004, top.y + 0.035, top.z + 0.03), v3(CAM_HEAD.x - 0.01, CAM_HEAD.y + 0.05, CAM_HEAD.z - 0.04), v3(CAM_HEAD.x, CAM_HEAD.y + 0.02, CAM_HEAD.z - 0.012)]);
    const tube = part(new THREE.TubeGeometry(neck, 24, 0.0055, 8), 'Rubber', { outline: 1 });
    g.add(tube);
    const head = new THREE.Group();
    head.position.copy(CAM_HEAD);
    head.rotation.y = Math.atan2(CAM_HEAD.x - top.x, CAM_HEAD.z - top.z);
    const body = part(new RoundedBoxGeometry(0.062, 0.044, 0.076, 3, 0.012), 'Plastic', { outline: 1.3 });
    head.add(body);
    const lens = part(new THREE.CylinderGeometry(0.019, 0.021, 0.016, 20), 'Dark', { outline: 1 });
    lens.position.set(0, -0.026, 0.01);
    head.add(lens);
    const glass = part(new THREE.CircleGeometry(0.014, 20).rotateX(Math.PI / 2), 'Glass', { outline: 0, cast: false });
    glass.position.set(0, -0.0345, 0.01);
    head.add(glass);
    const led = part(new THREE.SphereGeometry(0.0055, 12, 8), 'Light', { outline: 0, cast: false });
    led.position.set(0, 0.022, -0.026);
    head.add(led);
    this.led = led.material as StudioMaterial;
    g.add(head);
    // its field of view, faint, down to the scan square on the ring
    const lensAt = v3(CAM_HEAD.x, CAM_HEAD.y - 0.035, CAM_HEAD.z + 0.004);
    const half = 0.05;
    const t = v3(Math.sin(CAM_A), 0, Math.cos(CAM_A)); // tangent
    const n = v3(Math.cos(CAM_A), 0, -Math.sin(CAM_A)); // outward
    const y = RECORD_Y + 0.002;
    const corners = [
      CAM_SPOT.clone().addScaledVector(t, half).addScaledVector(n, half).setY(y),
      CAM_SPOT.clone().addScaledVector(t, -half).addScaledVector(n, half).setY(y),
      CAM_SPOT.clone().addScaledVector(t, -half).addScaledVector(n, -half).setY(y),
      CAM_SPOT.clone().addScaledVector(t, half).addScaledVector(n, -half).setY(y),
    ];
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 4; i++) pts.push(lensAt, corners[i], corners[i], corners[(i + 1) % 4]);
    this.cone = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#9a9a9a', transparent: true, opacity: 0.3, depthWrite: false }),
    );
    g.add(this.cone);
    this.piece(g, CAM_POST.clone(), 'up', 0.05);
  }

  // --- the oversized lever ---
  private buildLever() {
    const g = new THREE.Group();
    const housing = part(new RoundedBoxGeometry(0.075, 0.05, 0.064, 3, 0.01), 'Dark', { outline: 1.3 });
    housing.position.set(LEVER.x, 0.428, LEVER.z);
    g.add(housing);
    const plate = part(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 24, 1, false, -Math.PI * 0.12, Math.PI * 0.62).rotateX(Math.PI / 2), 'Metal', { outline: 0 });
    plate.position.set(LEVER.x, LEVER_Y, LEVER.z + 0.034);
    g.add(plate);
    const arm = new THREE.Group();
    arm.position.set(LEVER.x, LEVER_Y, LEVER.z);
    const shaft = part(new THREE.CylinderGeometry(0.0075, 0.0085, LEVER_LEN, 12).translate(0, LEVER_LEN / 2, 0), 'Chrome', { outline: 1 });
    arm.add(shaft);
    const sleeve = part(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 14).translate(0, LEVER_LEN - 0.06, 0), 'Rubber', { outline: 1 });
    arm.add(sleeve);
    const knob = part(new THREE.SphereGeometry(0.024, 20, 14).translate(0, LEVER_LEN, 0), 'Accent', { outline: 1.3 });
    this.knobMat = knob.material as StudioMaterial;
    this.knobMat.uniforms.uSat.value = 0;
    arm.add(knob);
    const hub = part(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 18).rotateX(Math.PI / 2), 'Metal', { outline: 1 });
    arm.add(hub);
    arm.rotation.z = LEVER_REST;
    g.add(arm);
    this.leverArm = arm;
    this.piece(g, LEVER.clone(), 'up', 0.08);
  }

  /** world position of the lever knob at pull amount v */
  knob(v: number, out: THREE.Vector3) {
    const a = LEVER_REST + LEVER_PULL * v;
    return out.set(LEVER.x - Math.sin(a) * LEVER_LEN, LEVER_Y + Math.cos(a) * LEVER_LEN, LEVER.z);
  }

  // --- reject bin with the gate on its corner ---
  private buildBin() {
    const g = new THREE.Group();
    const { w, h, d } = BIN_SIZE;
    const wall = 0.007;
    const rb = (x: number, y: number, z: number) => new RoundedBoxGeometry(x, y, z, 2, 0.003);
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, style = 'Dark') => {
      const m = part(geo, style, { outline: 1 });
      m.position.set(BIN.x + x, 0.403 + y, BIN.z + z);
      g.add(m);
      return m;
    };
    add(rb(w, wall, d), 0, wall / 2, 0);
    add(rb(wall, h, d), -w / 2 + wall / 2, h / 2, 0);
    add(rb(wall, h, d), w / 2 - wall / 2, h / 2, 0);
    add(rb(w, h, wall), 0, h / 2, -d / 2 + wall / 2);
    add(rb(w, h, wall), 0, h / 2, d / 2 - wall / 2);
    const label = part(new THREE.PlaneGeometry(w * 0.8, h * 0.42), 'Accent', { map: canvasTexture(256, 96, drawReject), outline: 0, cast: false });
    label.position.set(BIN.x, 0.403 + h * 0.5, BIN.z + d / 2 + 0.0008);
    this.binLabel = label.material as StudioMaterial;
    this.binLabel.uniforms.uSat.value = 0;
    g.add(label);
    // gate: a post and a paddle that swings across the ring
    const post = part(rb(0.014, 0.072, 0.014), 'Dark', { outline: 1 });
    post.position.set(GATE_MOUNT.x, 0.403 + 0.036, GATE_MOUNT.z);
    g.add(post);
    const pad = new THREE.Group();
    pad.position.set(GATE_MOUNT.x, 0.466, GATE_MOUNT.z);
    const plate = part(new RoundedBoxGeometry(0.175, 0.022, 0.006, 2, 0.002).translate(0.0875, 0, 0), 'Plastic', { outline: 1.1 });
    pad.add(plate);
    const cap = part(new THREE.CylinderGeometry(0.011, 0.011, 0.03, 14), 'Metal', { outline: 0 });
    pad.add(cap);
    const dirTo = (p: THREE.Vector3) => Math.atan2(-(p.z - GATE_MOUNT.z), p.x - GATE_MOUNT.x);
    this.paddleRest = dirTo(v3(GATE_MOUNT.x + 0.01, 0, GATE_MOUNT.z - 1));
    this.paddleOut = dirTo(ring(0.2, GATE_A + 0.1));
    pad.rotation.y = this.paddleRest;
    g.add(pad);
    this.paddle = pad;
    this.piece(g, BIN.clone(), 'up');
  }

  // --- fixed guide that sweeps good flakes off into the sack ---
  private buildFence() {
    const g = new THREE.Group();
    const post = part(new RoundedBoxGeometry(0.014, 0.07, 0.014, 2, 0.003), 'Dark', { outline: 1 });
    post.position.set(FENCE_MOUNT.x, 0.403 + 0.035, FENCE_MOUNT.z);
    g.add(post);
    const end = ring(0.19, EXIT_A + 0.12);
    const len = Math.hypot(end.x - FENCE_MOUNT.x, end.z - FENCE_MOUNT.z);
    const guide = part(new RoundedBoxGeometry(len, 0.02, 0.006, 2, 0.002).translate(len / 2, 0, 0), 'Plastic', { outline: 1.1 });
    guide.position.set(FENCE_MOUNT.x, 0.466, FENCE_MOUNT.z);
    guide.rotation.y = Math.atan2(-(end.z - FENCE_MOUNT.z), end.x - FENCE_MOUNT.x);
    g.add(guide);
    this.piece(g, FENCE_MOUNT.clone(), 'up', 0.05);
  }

  private buildSack() {
    const g = new THREE.Group();
    const prof = [
      [0.001, 0],
      [0.046, 0.002],
      [0.058, 0.018],
      [0.06, 0.045],
      [0.055, 0.07],
      [0.04, 0.088],
      [0.031, 0.095],
      [0.036, 0.1],
      [0.045, 0.106],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const sack = part(new THREE.LatheGeometry(prof, 22), 'Paper', { outline: 1.3 });
    (sack.material as StudioMaterial).side = THREE.DoubleSide;
    (sack.material as StudioMaterial).uniforms.uColor.value.set('#dcd8cd');
    const inner = part(new THREE.CircleGeometry(0.04, 20).rotateX(-Math.PI / 2), 'Dark', { outline: 0, cast: false });
    inner.position.y = 0.092;
    const tie = part(new THREE.TorusGeometry(0.032, 0.0035, 6, 24).rotateX(Math.PI / 2), 'Cable', { outline: 0 });
    tie.position.y = 0.094;
    const label = part(new THREE.PlaneGeometry(0.06, 0.024), 'Paper', { map: canvasTexture(192, 80, drawSackLabel), outline: 0, cast: false });
    label.position.set(0, 0.045, 0.061);
    const body = new THREE.Group();
    body.add(sack, inner, tie, label);
    body.position.copy(SACK);
    body.rotation.y = 0.35;
    g.add(body);
    this.sack = body;
    this.piece(g, SACK.clone(), 'pop', 0.05);
  }

  private buildScreen() {
    const g = new THREE.Group();
    const foot = part(new RoundedBoxGeometry(0.07, 0.01, 0.05, 2, 0.003), 'Dark', { outline: 1 });
    foot.position.set(SCREEN.x, 0.408, SCREEN.z);
    g.add(foot);
    const neck = part(new RoundedBoxGeometry(0.014, 0.07, 0.01, 2, 0.003), 'Dark', { outline: 0 });
    neck.position.set(SCREEN.x, 0.44, SCREEN.z - 0.006);
    g.add(neck);
    const head = new THREE.Group();
    head.position.set(SCREEN.x, 0.53, SCREEN.z);
    head.rotation.set(-0.12, 0.12, 0);
    const bezel = part(new RoundedBoxGeometry(0.186, 0.122, 0.014, 3, 0.006), 'Dark', { outline: 1.3 });
    head.add(bezel);
    this.screenTex = canvasTexture(256, 160, (c, w, h) => drawScreen(c, w, h, this.bars, true));
    const glass = part(new THREE.PlaneGeometry(0.166, 0.104), 'Light', { map: this.screenTex, outline: 0, cast: false });
    glass.position.z = 0.0075;
    head.add(glass);
    g.add(head);
    this.piece(g, SCREEN.clone(), 'up', 0.1);
  }

  private buildMoving() {
    const flake = new RoundedBoxGeometry(PEL.w, PEL.h, PEL.d, 2, 0.005);
    this.pellets = [
      instancedPart(flake, 'Plastic', PELLET_MAX[0], { outline: 1, look: { color: '#ecebe6', shade: '#9d9c98' } }),
      instancedPart(flake.clone(), 'Plastic', PELLET_MAX[1], { outline: 1, look: { color: '#a8a7a3', shade: '#575654' } }),
    ];
    for (const m of this.pellets) this.dynamic.add(m);
    // a bottle cap: dark, ribbed
    const capGeo = new THREE.CylinderGeometry(0.022, 0.024, 0.016, 48, 1);
    const pos = capGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.02) continue;
      const k = 1 + 0.06 * Math.sign(Math.cos(Math.atan2(z, x) * 24));
      pos.setX(i, x * k);
      pos.setZ(i, z * k);
    }
    capGeo.computeVertexNormals();
    this.cap = new THREE.Group();
    this.cap.add(part(capGeo, 'Dark', { outline: 1.2 }));
    const capTop = part(new THREE.CylinderGeometry(0.017, 0.017, 0.002, 24), 'Plinth', { outline: 0, cast: false });
    capTop.position.y = 0.0085;
    this.cap.add(capTop);
    this.cap.visible = false;
    this.dynamic.add(this.cap);
    // a rubber duck, pale until the camera boxes it (then its beak is the orange)
    const duck = new THREE.Group();
    const pale = (m: THREE.Mesh) => ((m.material as StudioMaterial).uniforms.uColor.value.set('#f1efe6'), m);
    const body = pale(part(new THREE.SphereGeometry(0.03, 18, 14).scale(1.3, 0.85, 1), 'Plastic', { outline: 1.2 }));
    body.position.y = 0.0255;
    const head = pale(part(new THREE.SphereGeometry(0.02, 16, 12), 'Plastic', { outline: 1.2 }));
    head.position.set(0.024, 0.056, 0);
    const tail = pale(part(new THREE.ConeGeometry(0.012, 0.024, 10).rotateZ(0.9), 'Plastic', { outline: 1 }));
    tail.position.set(-0.036, 0.04, 0);
    const beak = part(new THREE.SphereGeometry(0.011, 12, 8).scale(1.4, 0.45, 1), 'Accent', { outline: 1 });
    beak.position.set(0.045, 0.052, 0);
    this.beakMat = beak.material as StudioMaterial;
    this.beakMat.uniforms.uSat.value = 0;
    duck.add(body, head, tail, beak);
    for (const z of [-1, 1]) {
      const eye = part(new THREE.SphereGeometry(0.0034, 8, 6), 'Eye', { outline: 0, cast: false });
      eye.position.set(0.036, 0.063, z * 0.0115);
      duck.add(eye);
    }
    duck.visible = false;
    this.duck = duck;
    this.dynamic.add(duck);
    // camera overlays: a grey blink for every piece, orange for the one it flags
    const boxTex = canvasTexture(128, 128, drawBox);
    const boxMat = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ map: boxTex, color, transparent: true, opacity, depthWrite: false });
    this.blinkBox = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07).rotateX(-Math.PI / 2), boxMat('#d6d6d6', 0.85));
    this.flagBox = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11).rotateX(-Math.PI / 2), boxMat('#ff681c', 1));
    this.tag = new THREE.Mesh(new THREE.PlaneGeometry(0.046, 0.046), new THREE.MeshBasicMaterial({ map: canvasTexture(64, 64, drawTag), transparent: true, depthWrite: false }));
    for (const o of [this.blinkBox, this.flagBox, this.tag]) {
      o.visible = false;
      o.renderOrder = 2;
      this.dynamic.add(o);
    }
  }

  private buildProps() {
    // an oversized white hard hat (on his head, see attachHat)
    const hat = new THREE.Group();
    const shell = (m: THREE.Mesh) => {
      const u = (m.material as StudioMaterial).uniforms;
      u.uColor.value.set('#f2f1ec');
      u.uSpec.value = 0.12;
      u.uSpecSize.value = 0.12;
      return m;
    };
    const R = 0.288;
    const dome = shell(part(new THREE.SphereGeometry(R, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1.1), 'Plastic', { outline: 1.6 }));
    hat.add(dome);
    // a short peak at the front, a narrow brim elsewhere
    const brim = shell(part(new THREE.CylinderGeometry(R + 0.03, R + 0.036, 0.014, 48).scale(1, 1, 1.13).translate(0, 0.004, 0.022), 'Plastic', { outline: 1.6 }));
    hat.add(brim);
    // three ridges over the crown
    for (const k of [-1, 0, 1]) {
      const ridge = shell(part(new THREE.TorusGeometry(R, k === 0 ? 0.019 : 0.011, 8, 40, Math.PI).rotateY(Math.PI / 2).scale(1, 0.95, 1.1).rotateZ(k * 0.32), 'Plastic', { outline: 1.1 }));
      hat.add(ridge);
    }
    const band = part(new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.02, 40, 1, true).scale(1, 1, 1.1), 'Dark', { outline: 0 });
    (band.material as StudioMaterial).side = THREE.DoubleSide;
    band.position.y = -0.006;
    hat.add(band);
    // pivot near the top of the dome: a slip tips the peak down over his eyes
    // while the crown stays over his headphones
    hat.position.set(0, -0.2, 0);
    this.hatTilt.position.set(0, 0.2, 0);
    this.hatTilt.add(hat);
    this.hatRoot.add(this.hatTilt);
    // clipboard: board, clip, spec sheet
    const cb = new THREE.Group();
    const board = part(new RoundedBoxGeometry(0.1, 0.135, 0.006, 2, 0.004), 'Dark', { outline: 1.2 });
    cb.add(board);
    const sheet = part(new THREE.PlaneGeometry(0.088, 0.112), 'Paper', { map: canvasTexture(256, 320, drawSpec), outline: 0, cast: false });
    sheet.position.set(0, -0.006, 0.0032);
    cb.add(sheet);
    const clip = part(new RoundedBoxGeometry(0.045, 0.016, 0.01, 2, 0.003), 'Chrome', { outline: 1 });
    clip.position.set(0, 0.058, 0.005);
    cb.add(clip);
    cb.visible = false;
    this.clipboard = cb;
    this.group.add(cb);
  }

  protected reset(s: Studio) {
    this.s = s;
    for (const it of this.items) it.phase = 'done';
    this.items = [];
    this.feedT = 0;
    this.count = 0;
    this.nextBad = 4;
    this.badCount = 0;
    this.blinkItem = null;
    this.blinkT = 9;
    this.flagItem = null;
    this.isDuck = false;
    this.slipDue = false;
    this.slipNow = false;
    this.lineHeld = false;
    this.lever = this.leverV = 0;
    this.leverDrive = -1;
    this.gate = 0;
    this.slip = 0;
    this.slipDrive = -1;
    this.wobble = this.wobbleV = 0;
    this.readAmt = 0;
    this.appear = 0;
    this.cap.visible = false;
    this.duck.visible = false;
    for (const d of this.binDucks) d.removeFromParent();
    this.binDucks = [];
    this.attachHat(s.actor!);
  }

  /**
   * Hang the hat on the crown socket. The socket's frame is whatever the rig
   * gave it, so snap its current axes to the nearest world axes (dropping the
   * small head tilt of the moment) and undo that: the hat sits upright on a
   * level head and then follows the head wherever it goes.
   */
  private attachHat(a: Actor) {
    const sock = a.sockets.get('socket_crown');
    if (!sock) return;
    sock.updateWorldMatrix(true, false);
    sock.matrixWorld.decompose(_v, _q, _s);
    _m.makeRotationFromQuaternion(_q);
    const e = _m.elements;
    const snap = (x: number, y: number, z: number, out: THREE.Vector3) => {
      const ax = Math.abs(x);
      const ay = Math.abs(y);
      const az = Math.abs(z);
      if (ax >= ay && ax >= az) return out.set(Math.sign(x), 0, 0);
      if (ay >= az) return out.set(0, Math.sign(y), 0);
      return out.set(0, 0, Math.sign(z));
    };
    snap(e[0], e[1], e[2], _x);
    snap(e[4], e[5], e[6], _y);
    snap(e[8], e[9], e[10], _z);
    _m.makeBasis(_x, _y, _z);
    _q.setFromRotationMatrix(_m).invert();
    this.hatRoot.quaternion.copy(_q);
    this.hatRoot.position.copy(HAT_OFFSET).applyQuaternion(_q).divideScalar(_s.x);
    this.hatRoot.scale.setScalar(0.0001);
    sock.add(this.hatRoot);
    this.hatScale = 1 / _s.x;
  }
  private hatScale = 1;

  protected onGone() {
    this.hatRoot.removeFromParent();
    this.clipboard.visible = false;
  }

  /** the lever, driven by John's hand while he holds it (else it springs back) */
  driveLever(v: number) {
    this.leverDrive = v;
  }

  driveSlip(v: number) {
    this.slipDrive = v;
  }

  kickHat(k: number) {
    this.wobbleV += k;
  }

  // ------------------------------------------------------------ per frame

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    const a = s.actor!;
    const fade = this.fade;
    const now = s.engine.time;
    this.appear += dt;

    // John's props come in with the set and go with it
    const pk = this.isLeaving ? fade : popIn(this.appear - 0.3, 0.45);
    this.hatRoot.scale.setScalar(Math.max(0.0001, pk) * this.hatScale);
    this.clipboard.visible = pk > 0.01;
    this.clipboard.scale.setScalar(Math.max(0.0001, pk));

    if (s.reduced) {
      this.still(s);
      return;
    }

    // --- lever: held, or springing back with a wobble ---
    if (this.leverDrive >= 0) {
      this.leverV = (this.leverDrive - this.lever) / Math.max(dt, 1e-4);
      this.lever = this.leverDrive;
      this.leverDrive = -1;
    } else {
      this.leverV += (-this.lever * 120 - this.leverV * 9) * dt;
      this.lever += this.leverV * dt;
    }
    this.knobMat.uniforms.uSat.value += ((a.current === FLAG_CLIP && this.flagT > 1.3 ? 1 : 0) - this.knobMat.uniforms.uSat.value) * Math.min(1, dt * 10);
    // the gate is linked to it
    const want = smooth((this.lever - 0.35) / 0.45);
    this.gate += (want - this.gate) * Math.min(1, dt * 18);
    this.gateShake = Math.max(0, this.gateShake - dt * 5);
    this.paddle.rotation.y = this.paddleRest + (this.paddleOut - this.paddleRest) * this.gate + Math.sin(now * 60) * 0.05 * this.gateShake;

    // --- hat: slipping (driven by the clip) and wobbling ---
    if (this.slipDrive >= -0.5) {
      this.slip = this.slipDrive;
      this.slipDrive = -1;
    } else this.slip += (0 - this.slip) * Math.min(1, dt * 6);
    this.wobbleV += (-this.wobble * 160 - this.wobbleV * 7) * dt;
    this.wobble += this.wobbleV * dt;

    // --- belt and hopper ---
    const running = this.live && !this.lineHeld;
    const beltLen = BELT.x1 - BELT.x0 - 0.02;
    this.cleats.forEach((c, i) => {
      const u = ((this.time * BELT_SPEED * (running ? 1 : 0) + (i * beltLen) / this.cleats.length) % beltLen + beltLen) % beltLen;
      c.position.x = BELT.x0 + 0.01 + u;
      c.visible = u > 0.006 && u < beltLen - 0.006;
    });
    for (const r of this.rollers) r.rotation.z -= dt * (running ? BELT_SPEED / 0.012 : 0);
    if (running) this.feedT += dt;
    if (this.feedT >= FEED_EVERY && this.live) {
      this.feedT -= FEED_EVERY;
      this.spawn();
    }

    // --- dashboard: nine lines, live ---
    this.barT += dt;
    if (this.barT > 0.18) {
      this.barT = 0;
      for (let i = 0; i < 9; i++) {
        const target = 0.55 + 0.3 * Math.sin(now * (0.7 + i * 0.13) + i * 1.9) * Math.sin(now * 0.31 + i);
        this.bars[i] += (Math.max(0.2, Math.min(0.95, target)) - this.bars[i]) * 0.5;
      }
      const c = this.screenTex.image as HTMLCanvasElement;
      drawScreen(c.getContext('2d')!, c.width, c.height, this.bars, Math.floor(now * 1.6) % 2 === 0);
      this.screenTex.needsUpdate = true;
    }

    // --- the items ---
    this.flagT += dt;
    const counts = [0, 0];
    for (const it of this.items) {
      it.t += dt;
      switch (it.phase) {
        case 'hopper': {
          const k = clamp01(it.t / 0.16);
          it.pos.set(it.x, HOPPER.y - 0.06 + (BELT.top + it.half - HOPPER.y + 0.06) * k * k, BELT.z + it.zOff);
          if (k >= 1) {
            it.phase = 'belt';
            it.squash = 0.6;
          }
          break;
        }
        case 'belt': {
          if (running) it.x += BELT_SPEED * dt;
          it.pos.set(it.x, BELT.top + it.half, BELT.z + it.zOff);
          if (it.x >= BELT.x1) {
            it.phase = 'fall';
            it.t = 0;
            it.from.copy(it.pos);
          }
          break;
        }
        case 'fall': {
          // off the end roller and onto the vinyl
          const k = clamp01(it.t / 0.24);
          const to = ring(it.r, DROP_A, RECORD_Y + it.half);
          it.pos.lerpVectors(it.from, to, k);
          it.pos.x += Math.sin(k * Math.PI) * 0.012;
          it.pos.y += Math.sin(k * Math.PI) * 0.012;
          it.tumble = Math.sin(k * Math.PI) * 0.5;
          if (k >= 1) {
            it.phase = 'ride';
            it.land = d.angle;
            it.squash = 1;
            it.tumble = 0;
          }
          break;
        }
        case 'ride': {
          const trav = d.angle - it.land;
          const wa = DROP_A - trav;
          d.recordFixed(it.r, wa, it.pos);
          it.pos.y = RECORD_Y + it.half;
          it.yaw = it.yaw0 - trav;
          if (!it.scanned && trav >= CAM_T) {
            it.scanned = true;
            this.classify(it, a);
          }
          if (it.flagged && trav >= GATE_T - 0.06) {
            if (this.gate > 0.7) this.knockIn(it, d);
            else if (!this.lineHeld) {
              // he hasn't got to the lever yet: the line waits for him
              this.lineHeld = true;
              d.motor = false;
              d.hold = 0.9;
              if (a.current !== FLAG_CLIP) a.play(FLAG_CLIP, { restart: true });
            }
          }
          if (!it.flagged && trav >= EXIT_T) {
            it.phase = 'exit';
            it.t = 0;
            it.from.copy(it.pos);
          }
          break;
        }
        case 'reject': {
          // knocked along the paddle, over the wall, into the bin
          const k = clamp01(it.t / 0.5);
          const e = 1 - Math.pow(1 - k, 2);
          const ctrl = _c.set(GATE_MOUNT.x + 0.01, 0.53, GATE_MOUNT.z - 0.02);
          const end = _w.set(BIN.x, 0.403 + 0.01 + it.half, BIN.z);
          if (it.kind === 'duck') end.y = 0.403 + 0.026;
          const u = 1 - e;
          it.pos.set(
            u * u * it.from.x + 2 * u * e * ctrl.x + e * e * end.x,
            u * u * it.from.y + 2 * u * e * ctrl.y + e * e * end.y,
            u * u * it.from.z + 2 * u * e * ctrl.z + e * e * end.z,
          );
          it.tumble = k * Math.PI * (it.kind === 'duck' ? 0.6 : 1.6);
          it.yaw += dt * 5;
          if (k >= 1) {
            it.phase = 'done';
            this.labelFlash = 1;
            this.flagItem = null;
            if (it.kind === 'duck') this.binDuck();
          }
          break;
        }
        case 'exit': {
          const k = clamp01(it.t / 0.55);
          const top = _w.set(SACK.x, 0.512, SACK.z);
          const ctrl = _c.set((it.from.x + top.x) / 2, 0.53, (it.from.z + top.z) / 2);
          const u = 1 - k;
          it.pos.set(
            u * u * it.from.x + 2 * u * k * ctrl.x + k * k * top.x,
            u * u * it.from.y + 2 * u * k * ctrl.y + k * k * top.y - (k > 0.85 ? (k - 0.85) * 0.25 : 0),
            u * u * it.from.z + 2 * u * k * ctrl.z + k * k * top.z,
          );
          it.tumble = k * 2.5;
          if (k >= 1) {
            it.phase = 'done';
            this.sackSquash = 1;
          }
          break;
        }
      }
      it.squash = Math.max(0, it.squash - dt * 6);
      if (it.phase === 'done') continue;
      // draw it
      if (it.kind === 'pellet') {
        const mesh = this.pellets[it.tone];
        const sq = 1 - 0.3 * it.squash;
        _q.setFromEuler(_e.set(it.tumble, it.yaw, it.tumble * 0.3));
        _s.set((2 - sq) * fade, sq * fade, (2 - sq) * fade);
        _m.compose(it.pos, _q, _s);
        if (counts[it.tone] < PELLET_MAX[it.tone]) mesh.setMatrixAt(counts[it.tone]++, _m);
      } else {
        const o = it.kind === 'cap' ? this.cap : this.duck;
        o.visible = true;
        o.position.copy(it.pos);
        o.position.y -= it.half;
        o.rotation.set(it.tumble, it.yaw, 0);
        o.scale.setScalar(fade * (1 + 0.2 * it.squash));
      }
    }
    this.items = this.items.filter((it) => it.phase !== 'done');
    if (!this.items.some((it) => it.kind === 'cap')) this.cap.visible = false;
    if (!this.items.some((it) => it.kind === 'duck')) this.duck.visible = false;
    this.pellets.forEach((m, i) => {
      m.count = counts[i];
      m.instanceMatrix.needsUpdate = true;
    });
    for (const dk of this.binDucks) dk.scale.setScalar(fade);

    // the line starts again once the piece is in the bin
    if (this.lineHeld && !this.flagItem) {
      this.lineHeld = false;
      d.motor = true;
      d.hold = 0;
    }

    // --- camera overlays ---
    this.blinkT += dt;
    const bi = this.blinkItem;
    const blinkOn = bi && bi.phase === 'ride' && this.blinkT < 0.42;
    this.blinkBox.visible = !!blinkOn;
    if (blinkOn && bi) {
      this.blinkBox.position.set(bi.pos.x, RECORD_Y + 0.0015, bi.pos.z);
      this.blinkBox.rotation.y = DROP_A - (d.angle - bi.land);
      const k = popIn(this.blinkT, 0.18);
      this.blinkBox.scale.setScalar(Math.max(0.01, 1.25 - 0.25 * k) * fade);
      (this.blinkBox.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - smooth((this.blinkT - 0.28) / 0.14));
    }
    const fi = this.flagItem;
    const flagged = !!fi && (fi.phase === 'ride' || fi.phase === 'reject');
    this.flagBox.visible = flagged;
    this.tag.visible = flagged;
    if (fi && flagged) {
      this.flagWorld.copy(fi.pos);
      const k = popIn(this.flagT, 0.3);
      const out = fi.phase === 'reject' ? smooth(fi.t / 0.3) : 0;
      this.flagBox.position.set(fi.pos.x, fi.phase === 'ride' ? RECORD_Y + 0.0015 : fi.pos.y - fi.half + 0.001, fi.pos.z);
      this.flagBox.rotation.y = fi.phase === 'ride' ? DROP_A - (d.angle - fi.land) : this.flagBox.rotation.y;
      this.flagBox.scale.setScalar(Math.max(0.01, (1.5 - 0.5 * k) * (1 + out)) * fade);
      (this.flagBox.material as THREE.MeshBasicMaterial).opacity = 1 - out;
      this.tag.position.set(fi.pos.x, fi.pos.y + 0.075 + Math.sin(now * 5) * 0.005, fi.pos.z);
      this.tag.quaternion.copy(s.engine.cam.camera.quaternion);
      this.tag.scale.setScalar(Math.max(0.01, k * (1 - out)) * fade);
    }
    // LED: white blink per look, orange while something is flagged
    const led = flagged ? '#ff681c' : blinkOn && this.blinkT < 0.2 ? '#f3f2ee' : '#4a4a4d';
    this.led.uniforms.uColor.value.set(led);
    (this.cone.material as THREE.LineBasicMaterial).opacity = flagged ? 0.55 : blinkOn ? 0.45 : 0.25;
    (this.cone.material as THREE.LineBasicMaterial).color.set(flagged ? '#ff914d' : '#9a9a9a');
    this.beakMat.uniforms.uSat.value = flagged && fi?.kind === 'duck' ? 1 : 0;

    // --- bin label and sack ---
    this.labelFlash = Math.max(0, this.labelFlash - dt * 1.2);
    this.binLabel.uniforms.uSat.value = Math.min(1, this.labelFlash * 1.6);
    this.sackSquash = Math.max(0, this.sackSquash - dt * 5);
    this.sack.scale.set(1 + 0.05 * this.sackSquash, 1 - 0.07 * this.sackSquash, 1 + 0.05 * this.sackSquash);

    // the hat slides a beat after the yank (started here, not inside a clip event)
    if (this.slipNow) {
      this.slipNow = false;
      a.play(HAT_CLIP, { restart: true });
    }

    this.direct(s, dt);
  }

  private spawn() {
    const pellets = this.items.filter((it) => it.kind === 'pellet').length;
    this.count++;
    let kind: Kind = 'pellet';
    if (this.count >= this.nextBad && !this.items.some((it) => it.kind !== 'pellet')) {
      const n = this.badCount++;
      kind = n % 3 === 1 ? 'duck' : 'cap';
      const slip = n % 3 === 0;
      this.nextBad = this.count + (slip ? 12 : 8);
    } else if (pellets >= 18) return;
    const half = kind === 'pellet' ? PEL.h / 2 : kind === 'cap' ? 0.008 : 0.0;
    this.items.push({
      kind,
      tone: this.count % 3 === 0 ? 1 : 0,
      phase: 'hopper',
      t: 0,
      x: HOPPER.x,
      zOff: (Math.random() - 0.5) * 0.03,
      r: kind === 'pellet' ? RING + (Math.random() - 0.5) * 0.024 : RING,
      land: 0,
      yaw0: Math.random() * Math.PI * 2,
      yaw: 0,
      tumble: 0,
      squash: 0,
      scanned: false,
      flagged: false,
      half,
      pos: new THREE.Vector3(),
      from: new THREE.Vector3(),
    });
    const it = this.items[this.items.length - 1];
    if (kind === 'duck') it.yaw0 = Math.PI / 2; // swims in head first
    it.yaw = it.yaw0;
  }

  private classify(it: Item, a: Actor) {
    if (it.kind === 'pellet') {
      this.blinkItem = it;
      this.blinkT = 0;
      return;
    }
    // something that doesn't belong: box it, flag it, and let John decide
    it.flagged = true;
    this.flagItem = it;
    this.flagT = 0;
    this.isDuck = it.kind === 'duck';
    this.slipDue = it.kind === 'cap' && (this.badCount - 1) % 3 === 0;
    a.play(FLAG_CLIP, { restart: true });
  }

  private knockIn(it: Item, d: NonNullable<Studio['deck']>) {
    it.phase = 'reject';
    it.t = 0;
    it.from.copy(it.pos);
    this.gateShake = 1;
    d.motor = true;
  }

  private binDuck() {
    // it settles in the bin with its head over the rim
    const dk = this.duck.clone();
    const n = this.binDucks.length;
    dk.visible = true;
    dk.position.set(BIN.x - 0.018 + n * 0.03, 0.403 + 0.026, BIN.z - 0.02 + n * 0.035);
    dk.rotation.set(0, 0.5 + n * 0.9, 0);
    dk.traverse((o) => {
      const m = (o as THREE.Mesh).material as StudioMaterial | undefined;
      if (m?.styleName === 'Accent') {
        const c = m.clone() as StudioMaterial;
        c.uniforms.uSat.value = 0;
        (o as THREE.Mesh).material = c;
      }
    });
    this.dynamic.add(dk);
    this.binDucks.push(dk);
    if (this.binDucks.length > 2) this.binDucks.shift()!.removeFromParent();
  }

  /** after the pose: the hat tilt, the lever under his hand, the clipboard in it */
  late(s: Studio) {
    const a = s.actor!;
    this.hatTilt.rotation.set(0.42 * this.slip + 0.05 * this.wobble, 0, 0.06 * this.wobble);
    this.hatTilt.position.y = 0.2 - 0.045 * Math.max(0, this.slip);
    this.leverArm.rotation.z = LEVER_REST + LEVER_PULL * (this.leverDrive >= 0 ? this.leverDrive : this.lever);
    // the clipboard: gripped at its side edge, face tilted up toward his face (and you)
    const grip = a.socket('socket_grip_R', _v);
    const r = this.readAmt;
    _z.set(0.1 + 0.05 * r, 1, 0.35 + 0.4 * r).normalize();
    _y.copy(Z_AXIS).addScaledVector(_z, -_z.dot(Z_AXIS)).normalize();
    _x.crossVectors(_y, _z).normalize();
    _m.makeBasis(_x, _y, _z);
    this.clipboard.quaternion.setFromRotationMatrix(_m);
    // the board extends from his hand toward the middle (+x)
    const side = _x.x >= 0 ? 1 : -1;
    this.clipboard.position.copy(grip).addScaledVector(_x, side * 0.044).addScaledVector(_z, 0.006);
    this.clipWorld.copy(this.clipboard.position);
    this.readAmt = 0;
  }

  /** reduced motion: one held tableau */
  private still(s: Studio) {
    const d = s.deck!;
    d.motor = false;
    const counts = [0, 0];
    const spots = [0.2, 0.75, 1.6, 2.3, 3.0, 3.7, 4.4, 5.1];
    spots.forEach((trav, i) => {
      const wa = DROP_A - trav;
      d.recordFixed(RING + Math.sin(i * 2.1) * 0.01, wa, _v);
      _v.y = RECORD_Y + PEL.h / 2;
      _q.setFromEuler(_e.set(0, i * 1.7, 0));
      _s.setScalar(this.fade);
      _m.compose(_v, _q, _s);
      this.pellets[i % 2].setMatrixAt(counts[i % 2]++, _m);
    });
    this.pellets.forEach((m, i) => {
      m.count = counts[i];
      m.instanceMatrix.needsUpdate = true;
    });
    this.cap.visible = true;
    d.recordFixed(RING, CAM_A - 0.05, this.cap.position);
    this.cap.scale.setScalar(this.fade);
    this.flagBox.visible = true;
    this.flagBox.position.set(this.cap.position.x, RECORD_Y + 0.0015, this.cap.position.z);
    this.flagBox.rotation.y = CAM_A;
    this.flagBox.scale.setScalar(this.fade);
    this.tag.visible = true;
    this.tag.position.copy(this.cap.position).setY(RECORD_Y + 0.06);
    this.tag.quaternion.copy(s.engine.cam.camera.quaternion);
    this.tag.scale.setScalar(this.fade);
    this.led.uniforms.uColor.value.set('#ff681c');
    this.flagWorld.copy(this.cap.position);
    s.actor!.lookAt(this.flagWorld, 2, 0.5, 0.6);
  }

  /** where he looks */
  private direct(s: Studio, dt: number) {
    const a = s.actor!;
    if (a.current === FLAG_CLIP || a.current === HAT_CLIP) return;
    a.lookAt(this.scanWorld, 2, 0.3, 0.5);
    this.glanceT -= dt;
    if (this.glanceT <= 0) {
      this.glanceT = 6 + Math.random() * 5;
      const r = Math.random();
      if (r < 0.4) a.lookAt(s.visitor, 3, 0.9, 1);
      else if (r < 0.7) a.lookAt(this.screenWorld, 3, 1.1, 0.8);
      else a.lookAt(this.sackWorld, 3, 0.8, 0.7);
    }
  }
}

export const line = new Line();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _t = new THREE.Vector3();
const _k = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

/** on the line: upright, clipboard in his right hand, left hand by the lever */
function kalStance(p: Pose, a: Actor) {
  p.eyeLead = 0.85;
  p.add('spine', 5, 0, 0);
  p.add('chest', 3, 0, 0);
  p.add('neck', -2, 0, 0);
  p.add('head', 2, 0, 0);
  p.addPair('shoulder', 0, 0, -2);
  placeHand(p, a, 'R', CB_REST, CB_FINGER, CB_PALM, pole(a, -0.75, 0.45, -0.85), 1, 0.018);
  placeHand(p, a, 'L', REST_L, v3(-0.45, -0.1, 0.85), DOWN, pole(a, 0.8, 0.5, -0.8));
  p.grip('R', 0.72, 0.78, 0.55);
  p.grip('L', 0.2, 0.3, 0.12);
}

// lever pull over the clip: a small push the other way, the yank, held, let go
const LEVER_CURVE = curve([
  [1.66, 0],
  [1.76, -0.05, 'out'],
  [1.98, 1.04, 'out'],
  [2.08, 1, 'inOut'],
  [2.6, 1],
]);

const FLAG_CLIP: Clip = {
  name: 'kal.flag',
  duration: 3.6,
  fadeIn: 0.15,
  fadeOut: 0.5,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(line.flagWorld, 6, 0.42, 0.9);
    if (at(0.4)) a.lookAt(line.clipWorld, 6, line.isDuck ? 0.5 : 0.72, 0.75);
    if (line.isDuck && at(0.92)) a.lookAt(line.flagWorld, 7, 0.14, 1);
    if (line.isDuck && at(1.04)) a.lookAt(line.clipWorld, 7, 0.12, 0.9);
    if (at(1.14)) {
      a.lookAt(line.flagWorld, 7, 1.3, 0.9);
      a.blink();
    }
    if (at(1.95)) line.kickHat(5);
    if (at(2.45)) a.lookAt(line.binWorld, 6, 0.45, 0.8);
    if (at(2.72) && line.slipDue) {
      line.slipDue = false;
      line.slipNow = true;
    }
    if (at(2.95)) a.lookAt(s.visitor, 6, 0.6, 1);
  },
  pose(t, p, w, a) {
    const duck = line.isDuck;
    // notice: a small start, brows up
    const no = env(t, 0, 0.06, 0.25, 0.45);
    p.add('chest', -3 * no, 0, 0, w);
    p.add('head', -4 * no, 0, 0, w);
    p.setFace('browUp', 0.7 * no, w);
    p.setFace('wide', 0.45 * no, w);
    // the clipboard comes up: check the spec
    const rd = env(t, 0.25, 0.55, 1.05, 1.35);
    line.readAmt = Math.max(line.readAmt, rd * w);
    _t.lerpVectors(CB_REST, CB_READ, rd);
    placeHand(p, a, 'R', _t, _f.lerpVectors(CB_FINGER, CB_FINGER_READ, rd), _n.lerpVectors(CB_PALM, CB_PALM_READ, rd), pole(a, -0.75, 0.45, -0.85), w, 0.018);
    p.add('head', 3 * rd, 0, 0, w);
    p.add('neck', 1 * rd, 0, 0, w);
    p.setFace('lookY', -0.45 * rd, w);
    p.setFace('browDown', 0.35 * env(t, 0.45, 0.6, 1.0, 1.15), w);
    p.setFace('lookX', Math.sin(t * 10) * 0.22 * env(t, 0.55, 0.65, 0.95, 1.05), w);
    // the duck gets a double take
    if (duck) {
      const dt1 = env(t, 0.9, 0.95, 1.02, 1.08);
      p.add('head', -6 * dt1, 0, 7 * dt1, w);
    }
    // it clicks
    const re = env(t, 1.1, 1.18, 1.4, 1.6);
    p.setFace('wide', 0.85 * re, w);
    p.setFace('browUp', 0.8 * re, w);
    p.setFace('o', 0.45 * re, w);
    p.add('head', -6 * re, 0, 0, w);
    // grab the lever, wind up, yank it across
    const lev = t >= 1.66 && t <= 2.6 ? LEVER_CURVE(t) : 0;
    if (t >= 1.66 && t <= 2.6) line.driveLever(lev);
    const grab = env(t, 1.3, 1.58, 2.62, 2.92);
    if (grab > 0) {
      line.knob(t > 2.6 ? 1 : lev, _k);
      _k.y += 0.02 + (t > 2.6 ? 0.05 * smooth((t - 2.6) / 0.3) : 0);
      placeHand(p, a, 'L', _k, KNOB_FINGER, DOWN, pole(a, 0.85, 0.5, -0.7), grab * w, 0.012);
      p.grip('L', 0.92, 0.95, 0.75, grab * w);
    }
    const an = env(t, 1.58, 1.68, 1.72, 1.78);
    const yk = env(t, 1.76, 1.96, 2.5, 2.88);
    p.add('spine', 3 * an - 3 * yk, 7 * an - 10 * yk, -3 * an + 5 * yk, w);
    p.add('chest', 2 * an - 2 * yk, 5 * an - 8 * yk, -2 * an + 4 * yk, w);
    p.root.x -= 0.014 * yk * w;
    // his head trails the yank
    const lag = env(t, 1.9, 2.04, 2.22, 2.55);
    p.add('head', 5 * lag, 7 * lag, -5 * lag, w);
    const ef = env(t, 1.74, 1.84, 2.4, 2.6);
    p.setFace('angry', 0.4 * ef, w);
    p.setFace('grin', 0.6 * ef, w);
    p.setFace('browDown', 0.45 * ef, w);
    // afterwards: relief, or trying not to laugh at a duck
    const rl = env(t, 2.85, 3.0, 3.35, 3.6);
    if (!duck) {
      p.setFace('happy', 0.6 * rl, w);
      p.setFace('grin', 0.45 * rl, w);
      p.add('chest', -2 * rl, 0, 0, w);
    } else {
      p.setFace('flat', 0.7 * rl, w);
      p.setFace('happy', 0.8 * rl, w);
      const sh = Math.sin(t * 38) * rl;
      p.addPair('shoulder', 0, 0, 1.6 * sh, w);
      p.add('chest', 1.2 * sh, 0, 0, w);
    }
  },
};

const SLIP = curve([
  [0, 0],
  [0.1, 0.04],
  [0.3, 1.06, 'in'],
  [0.38, 0.97],
  [0.46, 1],
  [0.84, 1],
  [0.92, 0.9, 'out'],
  [1.02, 1, 'in'],
  [1.42, 1],
  [1.53, -0.14, 'out'],
  [1.68, 0.05],
  [1.82, 0],
]);

const HAT_CLIP: Clip = {
  name: 'kal.hat',
  duration: 2.9,
  fadeIn: 0.1,
  fadeOut: 0.5,
  secondary: 0.5,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (at(1.92)) a.lookAt((a.ctx as Studio).visitor, 6, 0.9, 1);
    if (at(1.53)) line.kickHat(3);
  },
  pose(t, p, w) {
    line.driveSlip(t < 1.82 ? SLIP(t) : 0);
    // frozen under it
    const fr = env(t, 0.28, 0.4, 1.2, 1.35);
    p.addPair('shoulder', 0, 0, 3 * fr, w);
    p.setFace('o', 0.25 * fr, w);
    p.setFace('flat', 0.3 * fr, w);
    // a puff at the brim: nothing
    const pf = env(t, 0.78, 0.85, 0.98, 1.08);
    p.setFace('o', 0.85 * pf, w);
    p.add('head', -4 * pf, 0, 0, w);
    // a dip and a sharp toss of the head: it pops back up
    const dip = env(t, 1.22, 1.32, 1.36, 1.42);
    const toss = env(t, 1.38, 1.46, 1.55, 1.9);
    p.add('head', 6 * dip - 20 * toss, 0, 0, w);
    p.add('neck', 2 * dip - 8 * toss, 0, 0, w);
    p.add('chest', -3 * toss, 0, 0, w);
    // nailed it
    const sm = env(t, 1.85, 2.0, 2.6, 2.9);
    p.setFace('grin', 0.7 * sm, w);
    p.setFace('happy', 0.5 * sm, w);
    p.setFace('browUp', 0.35 * sm, w);
    p.add('head', 0, 0, -4 * sm, w);
  },
};

export const KAL_CLIPS: Record<string, Clip> = { flag: FLAG_CLIP, hat: HAT_CLIP };

export function kalEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = PITCH;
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
  s.letters!.show('KAL-POLYMERS', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.035, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => kalStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function kalExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
}
