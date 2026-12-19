import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { env, placeHand, v3 } from './common';

/**
 * Track B3, Chromaticity: the record is the level, and the runner only jumps
 * when John does.
 *
 * In the game a villain has stolen every colour in the world, which suits a
 * studio that is grey anyway. Grey platforms ride the record like a treadmill
 * and a tiny grey runner holds its place at the front. An arcade screen behind
 * the deck watches John through a webcam and draws his keypoints over him;
 * when he jumps, the runner jumps. A crystal hangs over each gap: cyan,
 * magenta, yellow. He clears two, then checks the calorie counter at the
 * worst moment and the runner drops into the pit up to its neck. He gives you
 * a look, shakes out his hands, spins the record back like a DJ and jumps
 * twice as high. With the last crystal in, colour floods the level, the title
 * and the third-place trophy, then drains away for the next go. Every second
 * go he jumps too early instead.
 *
 * Kept true to the project: MoveNet keypoints turn a real jump into a game
 * jump, the HUD counts calories (small numbers, as in the real game) and three
 * crystals, and the trophy reads Third Place in Interactive & Entertainment
 * Game Design at DandyHacks 2025.
 */

const LABEL: LabelSpec = { title: 'CHROMATICITY', side: 'TRACK 03 · B3', color: '#ff681c', ink: '#0b0b0b' };

const ARM_AWAY = -0.45;
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

// ---- the level: three grey platforms on the record, with a gap and a crystal between each pair
const R_IN = 0.212;
const R_OUT = 0.288;
const R_MID = (R_IN + R_OUT) / 2;
const LV_H = 0.014;
const BEVEL = 0.002;
/** platform top, above the vinyl */
const TOP = LV_H + 2 * BEVEL;
/** half a gap, as an angle on the ring */
const GAP_HW = 0.15;
/** gap centres, in record angles */
const GAPS = [0.5, 0.5 + TAU / 3, 0.5 + (2 * TAU) / 3];
/** half the runner's footprint on the ring */
const FOOT = 0.04;
/** the runner is built small and scaled up */
const RUN_S = 1.35;
const GEM_Y = TOP + 0.13;
const PITCH = 0.32;
/** the runner keeps its place at the front left of the record, facing upstream (and half towards you) */
const RUN_A = -Math.PI / 2 - 0.5;
/** how deep it sinks when it misses: up to its neck */
const PIT = -0.068;
const HOP = { h: 0.05, t: 0.5 };
const BIG_HOP = { h: 0.075, t: 0.62 };
/** the spin back: a smooth bump of backwards speed */
const SPIN_T = 0.75;
const SPIN_V = 2.6;

const CMY_HEX = ['#13b2d8', '#e5438a', '#f6c31a'];
const CMY = CMY_HEX.map((c) => new THREE.Color(c));
const SLAB_GREY = new THREE.Color('#d4d3cf');

// ---- the arcade screen, floating behind the deck on his left
const CAB = v3(0.6, 0.86, -0.32);
const CAB_YAW = -0.3;
const CAB_W = 0.43;
const CAB_H = 0.38;
const CAB_D = 0.05;
const SCR_W = 0.36;
const SCR_H = 0.27;
const SCR_Y = -0.035;
const MQ_W = 0.4;
const MQ_H = 0.07;
const MQ_Y = 0.135;
/** HUD crystal slots on the screen canvas (512 x 384) */
const SLOT_PX = [356, 406, 456];
const SLOT_PY = 236;

// ---- the trophy, front left
const TROPHY = v3(-0.6, 0.403, 0.03);
const TROPHY_YAW = 0.3;

// ---- the sweatband: below the crown socket, dipping at the front
const BAND_OFFSET = v3(0, -0.15, 0.014);
const BAND_TILT = -0.05;
const BAND_R = 0.262;

export const CHROMA_WIDE: CameraPose = {
  target: [-0.05, 0.66, -0.06],
  az: 8,
  el: 21,
  fov: 28,
  fit: [1.89, 1.55],
  frac: [0.55, 0.82],
  shift: [0.29, 0.029],
};
export const CHROMA_COMPACT: CameraPose = {
  target: [0.07, 0.63, -0.06],
  az: 5,
  el: 22,
  fov: 28,
  fit: [1.74, 1.24],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** an angle folded into (-pi, pi] */
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const INK = '#111113';
const ORANGE = '#ff681c';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

/** a point on the arcade screen (its own coordinates) in the world */
function cabPoint(x: number, y: number, z: number, out: THREE.Vector3) {
  return out.set(x, y, z).applyAxisAngle(UP, CAB_YAW).add(CAB);
}

/** a pixel of the screen canvas, in the world */
function screenPx(px: number, py: number, out: THREE.Vector3) {
  return cabPoint((px / 512 - 0.5) * SCR_W, SCR_Y + (0.5 - py / 384) * SCR_H, CAB_D / 2 + 0.002, out);
}

// ---------------------------------------------------------------- canvases

/** 5 x 7 pixel letters for the marquee, as in the game's title */
const PIX: Record<string, string[]> = {
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
};

function drawMarquee(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#0d0d0e';
  g.fillRect(0, 0, w, h);
  const word = 'CHROMATICITY';
  const cell = 7;
  let x = Math.round((w - (word.length * 6 - 1) * cell) / 2);
  const y = 12;
  for (let i = 0; i < word.length; i++) {
    const glyph = PIX[word[i]];
    g.fillStyle = CMY_HEX[i % 3];
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 5; c++) if (glyph[r][c] === '1') g.fillRect(x + c * cell, y + r * cell, cell - 1, cell - 1);
    x += 6 * cell;
  }
  g.fillStyle = '#a3a3a3';
  g.font = `600 13px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText('THE VILLAIN STOLE ALL COLORS FROM THE WORLD', w / 2, h - 13);
}

function drawPlaque(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#e9e7e1';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7d7b76';
  g.lineWidth = 4;
  g.strokeRect(7, 7, w - 14, h - 14);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `700 42px ${MONO}`;
  g.fillText('3RD PLACE', w / 2, 56);
  g.font = `600 16px ${MONO}`;
  g.fillText('INTERACTIVE & ENTERTAINMENT', w / 2, 86);
  g.fillText('GAME DESIGN', w / 2, 106);
  g.font = `700 16px ${MONO}`;
  g.fillText('DANDYHACKS 2025', w / 2, 130);
}

/** keypoints the camera reads, MoveNet-style */
const KP_BONES = ['upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'] as const;
const KP_EDGES: [string, string][] = [
  ['upperarm_L', 'upperarm_R'],
  ['upperarm_L', 'forearm_L'],
  ['forearm_L', 'hand_L'],
  ['upperarm_R', 'forearm_R'],
  ['forearm_R', 'hand_R'],
  ['upperarm_L', 'thigh_L'],
  ['upperarm_R', 'thigh_R'],
  ['thigh_L', 'thigh_R'],
  ['thigh_L', 'shin_L'],
  ['shin_L', 'foot_L'],
  ['thigh_R', 'shin_R'],
  ['shin_R', 'foot_R'],
  ['nose', 'eye_L'],
  ['nose', 'eye_R'],
  ['eye_L', 'ear_L'],
  ['eye_R', 'ear_R'],
];

// ---------------------------------------------------------------- the set

type Phase = 'intro' | 'play' | 'missed' | 'rewind' | 'restored' | 'drain';
type Plan = 'hit' | 'late' | 'early' | 'big';
type RunState = 'run' | 'air' | 'fall' | 'pit';

/** what each go holds: a miss is always followed by the big jump */
const PLANS: Plan[][] = [
  ['hit', 'hit', 'late', 'big'],
  ['hit', 'early', 'big', 'hit'],
];
/** seconds before the gap's edge reaches the runner that he starts each kind of jump */
const LEAD: Record<Plan, number> = { hit: 0.46, big: 0.58, early: 0.98, late: -1 };

class Arcade extends Set {
  private s!: Studio;
  // the level
  private spin!: THREE.Group;
  private slabMats: StudioMaterial[] = [];
  private recC = new THREE.Vector3();
  private recTop = 0.453;
  // the crystals
  private gems: THREE.Mesh[] = [];
  private gemState: ('ride' | 'fly' | 'gone')[] = ['gone', 'gone', 'gone'];
  private gemT = [0, 0, 0];
  private gemPop = [0, 0, 0];
  private gemFrom = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private have = [false, false, false];
  // the runner
  private runner!: THREE.Group;
  private runBody!: THREE.Group;
  private legs: THREE.Group[] = [];
  private arms: THREE.Group[] = [];
  private rState: RunState = 'run';
  private ry = 0;
  private rT = 0;
  private rAir = { h: 0.05, t: 0.5 };
  private rPhase = 0;
  private squash = 0;
  private runPop = 0;
  /** the runner is only on the level during a go */
  private runVis = false;
  private pitHop = 0;
  readonly runWorld = new THREE.Vector3();
  // the screen
  private scrTex!: THREE.CanvasTexture;
  private scrT = 0;
  private scrDue = true;
  private kp: Record<string, THREE.Vector3> = {};
  private poseLabel = 'STAND';
  private flash = 0;
  private missFlag = 0;
  kcal = 0;
  private mqMat!: StudioMaterial;
  private camLed!: StudioMaterial;
  private cabInner!: THREE.Group;
  private cabPop = 0;
  // the trophy
  private trophyMats: StudioMaterial[] = [];
  private trophyInner!: THREE.Group;
  private trophyHop = 0;
  // the sweatband
  private bandRoot = new THREE.Group();
  private bandScale = 1;
  // the story
  phase: Phase = 'intro';
  private t = 0;
  cycle = 0;
  private plan: Plan[] = [];
  private step = 0;
  private armed = false;
  private target = -1;
  private colour = 0;
  private colourDir = 0;
  private spinT = -1;
  /** how far the hand has spun the record back so far (rad) */
  spun = 0;
  private lastFace = '';
  private stilled = false;
  /** reduced motion: John holds the top of the big jump */
  stillPose = false;
  /** how much he bounces on his toes */
  bounce = 1;

  readonly screenWorld = new THREE.Vector3();
  readonly hudWorld = new THREE.Vector3();
  readonly trophyWorld = new THREE.Vector3();
  readonly marqueeWorld = new THREE.Vector3();
  readonly rimWorld = new THREE.Vector3();
  private readonly slotWorld = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  constructor() {
    super();
    for (const k of [...KP_BONES, 'nose', 'eye_L', 'eye_R', 'ear_L', 'ear_R']) this.kp[k] = new THREE.Vector3();
  }

  protected build(s: Studio) {
    this.s = s;
    const d = s.deck!;
    d.recordFixed(0, 0, this.recC);
    this.recTop = this.recC.y - 0.002;
    this.runWorld.set(this.recC.x + Math.cos(RUN_A) * R_MID, this.recTop + TOP, this.recC.z - Math.sin(RUN_A) * R_MID);
    cabPoint(0, SCR_Y, CAB_D / 2, this.screenWorld);
    screenPx(400, 120, this.hudWorld);
    cabPoint(0, MQ_Y, CAB_D / 2, this.marqueeWorld);
    this.trophyWorld.copy(TROPHY).setY(TROPHY.y + 0.1);
    d.recordFixed(0.31, Math.PI * 0.42, this.rimWorld);
    for (let i = 0; i < 3; i++) screenPx(SLOT_PX[i], SLOT_PY, this.slotWorld[i]);
    this.buildLevel();
    this.buildRunner();
    this.buildGems();
    this.buildCabinet();
    this.buildTrophy();
    this.buildBand();
  }

  private buildLevel() {
    const root = new THREE.Group();
    root.position.copy(this.recC).setY(this.recTop + 0.0004);
    const spin = new THREE.Group();
    root.add(spin);
    for (let i = 0; i < 3; i++) {
      const a0 = GAPS[i] + GAP_HW;
      const a1 = GAPS[(i + 1) % 3] - GAP_HW + (i === 2 ? TAU : 0);
      const shape = new THREE.Shape();
      const n = 30;
      for (let k = 0; k <= n; k++) {
        const a = a0 + ((a1 - a0) * k) / n;
        const x = Math.cos(a) * (R_OUT - BEVEL);
        const y = Math.sin(a) * (R_OUT - BEVEL);
        if (k === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      for (let k = n; k >= 0; k--) {
        const a = a0 + ((a1 - a0) * k) / n;
        shape.lineTo(Math.cos(a) * (R_IN + BEVEL), Math.sin(a) * (R_IN + BEVEL));
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: LV_H,
        bevelEnabled: true,
        bevelThickness: BEVEL,
        bevelSize: BEVEL,
        bevelSegments: 2,
        curveSegments: 4,
      });
      // shape (x, y) -> (x, up, -y): x = r cos a, z = -r sin a, as for every angle on the record
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, BEVEL, 0);
      const slab = part(geo, 'Plastic', { outline: 1.2 });
      const m = slab.material as StudioMaterial;
      m.uniforms.uColor.value.copy(SLAB_GREY);
      this.slabMats.push(m);
      spin.add(slab);
    }
    this.spin = spin;
    this.piece(root, root.position.clone(), 'pop', 0.05);
  }

  /** a little grey block of a hero, built facing +x (upstream at the front of the record) */
  private buildRunner() {
    const r = new THREE.Group();
    const body = new THREE.Group();
    r.add(body);
    const grey = (m: THREE.Mesh) => {
      (m.material as StudioMaterial).uniforms.uColor.value.set('#67676b');
      return m;
    };
    const torso = grey(part(new RoundedBoxGeometry(0.026, 0.03, 0.018, 2, 0.004), 'Plastic', { outline: 1 }));
    torso.position.y = 0.034;
    body.add(torso);
    const head = grey(part(new RoundedBoxGeometry(0.024, 0.022, 0.022, 2, 0.005), 'Plastic', { outline: 1 }));
    head.position.y = 0.061;
    body.add(head);
    const visor = part(new THREE.BoxGeometry(0.004, 0.007, 0.016), 'Ink', { outline: 0 });
    visor.position.set(0.0122, 0.063, 0);
    body.add(visor);
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(0, 0.02, side * 0.0055);
      const leg = grey(part(new RoundedBoxGeometry(0.009, 0.02, 0.009, 1, 0.002), 'Plastic', { outline: 0.8 }));
      leg.position.y = -0.01;
      hip.add(leg);
      body.add(hip);
      this.legs.push(hip);
      const sh = new THREE.Group();
      sh.position.set(0, 0.046, side * 0.0155);
      const arm = grey(part(new RoundedBoxGeometry(0.007, 0.018, 0.007, 1, 0.002), 'Plastic', { outline: 0.8 }));
      arm.position.y = -0.008;
      sh.add(arm);
      body.add(sh);
      this.arms.push(sh);
    }
    r.position.copy(this.runWorld);
    r.rotation.y = Math.atan2(Math.cos(RUN_A), -Math.sin(RUN_A));
    this.runner = r;
    this.runBody = body;
    this.dynamic.add(r);
  }

  private buildGems() {
    const geo = new THREE.OctahedronGeometry(0.017, 0).scale(1, 1.45, 1);
    for (let i = 0; i < 3; i++) {
      const g = part(geo, 'Accent', { outline: 1.1, cast: false });
      const u = (g.material as StudioMaterial).uniforms;
      u.uColor.value.copy(CMY[i]);
      u.uShade.value.copy(CMY[i]).multiplyScalar(0.5);
      u.uEmissive.value = 0.25;
      u.uSpec.value = 0.9;
      g.visible = false;
      this.gems.push(g);
      this.dynamic.add(g);
    }
  }

  private buildCabinet() {
    const g = new THREE.Group();
    g.position.copy(CAB);
    g.rotation.y = CAB_YAW;
    const inner = new THREE.Group();
    g.add(inner);
    const frame = part(new RoundedBoxGeometry(CAB_W, CAB_H, CAB_D, 3, 0.012), 'Dark', { outline: 1.4 });
    inner.add(frame);
    const mq = part(new THREE.PlaneGeometry(MQ_W, MQ_H), 'Light', { map: canvasTexture(576, 104, drawMarquee), outline: 0, cast: false });
    mq.position.set(0, MQ_Y, CAB_D / 2 + 0.0008);
    this.mqMat = mq.material as StudioMaterial;
    this.mqMat.uniforms.uSat.value = 0;
    inner.add(mq);
    this.scrTex = canvasTexture(512, 384, (c, w, h) => this.drawScreen(c, w, h));
    const scr = part(new THREE.PlaneGeometry(SCR_W, SCR_H), 'Light', { map: this.scrTex, outline: 0, cast: false });
    scr.position.set(0, SCR_Y, CAB_D / 2 + 0.0008);
    inner.add(scr);
    const strip = part(new THREE.BoxGeometry(CAB_W - 0.03, 0.006, 0.006), 'Metal', { outline: 0 });
    strip.position.set(0, MQ_Y - MQ_H / 2 - 0.009, CAB_D / 2 + 0.002);
    inner.add(strip);
    // the webcam on top, turned to watch him
    const cam = new THREE.Group();
    cam.position.set(-0.07, CAB_H / 2 + 0.02, 0);
    cam.rotation.y = -1.45;
    const tilt = new THREE.Group();
    tilt.rotation.x = 0.2;
    cam.add(tilt);
    const cbody = part(new RoundedBoxGeometry(0.075, 0.03, 0.03, 2, 0.008), 'Dark', { outline: 1.1 });
    tilt.add(cbody);
    const ring = part(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 24).rotateX(Math.PI / 2), 'Chrome', { outline: 0 });
    ring.position.z = 0.0155;
    tilt.add(ring);
    const lens = part(new THREE.CylinderGeometry(0.0085, 0.0085, 0.003, 24).rotateX(Math.PI / 2), 'Ink', { outline: 0 });
    lens.position.z = 0.0172;
    tilt.add(lens);
    const led = part(new THREE.SphereGeometry(0.0036, 10, 8), 'Accent', { outline: 0, cast: false });
    led.position.set(0.024, 0.0155, 0.006);
    this.camLed = led.material as StudioMaterial;
    this.camLed.uniforms.uSat.value = 0;
    tilt.add(led);
    const clip = part(new RoundedBoxGeometry(0.04, 0.022, 0.036, 2, 0.004), 'Dark', { outline: 0.8 });
    clip.position.set(0, -0.022, -0.004);
    cam.add(clip);
    inner.add(cam);
    this.cabInner = inner;
    this.piece(g, CAB.clone(), 'pop', 0.2);
  }

  private buildTrophy() {
    const g = new THREE.Group();
    g.position.copy(TROPHY);
    g.rotation.y = TROPHY_YAW;
    const inner = new THREE.Group();
    g.add(inner);
    const base = part(new RoundedBoxGeometry(0.076, 0.034, 0.056, 2, 0.005), 'Dark', { outline: 1.2 });
    base.position.y = 0.017;
    inner.add(base);
    const plaque = part(new THREE.PlaneGeometry(0.066, 0.025), 'Paper', { map: canvasTexture(384, 146, drawPlaque), outline: 0, cast: false });
    plaque.position.set(0, 0.017, 0.0283);
    inner.add(plaque);
    const bronze = (m: THREE.Mesh) => {
      const mat = m.material as StudioMaterial;
      mat.uniforms.uColor.value.set('#c98a4b');
      mat.uniforms.uShade.value.set('#5e3a17');
      mat.uniforms.uSat.value = 0;
      this.trophyMats.push(mat);
      return m;
    };
    const foot = bronze(part(new THREE.CylinderGeometry(0.016, 0.02, 0.008, 24), 'Metal', { outline: 1 }));
    foot.position.y = 0.038;
    inner.add(foot);
    const stem = bronze(part(new THREE.CylinderGeometry(0.005, 0.008, 0.03, 16), 'Metal', { outline: 1 }));
    stem.position.y = 0.057;
    inner.add(stem);
    const prof = [
      [0.004, 0],
      [0.012, 0.004],
      [0.022, 0.014],
      [0.029, 0.03],
      [0.032, 0.048],
      [0.033, 0.056],
      [0.03, 0.057],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const cup = bronze(part(new THREE.LatheGeometry(prof, 32), 'Metal', { outline: 1.1 }));
    (cup.material as StudioMaterial).side = THREE.DoubleSide;
    cup.position.y = 0.071;
    inner.add(cup);
    for (const side of [-1, 1]) {
      const h = bronze(part(new THREE.TorusGeometry(0.013, 0.0032, 8, 20, Math.PI), 'Metal', { outline: 0.8 }));
      h.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      h.position.set(side * 0.031, 0.071 + 0.034, 0);
      inner.add(h);
    }
    this.trophyInner = inner;
    this.piece(g, TROPHY.clone(), 'up', 0.1);
  }

  /** a terry band: flat, a little thick, two dark stripes */
  private buildBand() {
    const band = new THREE.Group();
    const ring = (r: number, h: number, t: number) => {
      const prof = [
        new THREE.Vector2(r, -h / 2),
        new THREE.Vector2(r + t, -h / 2 + 0.002),
        new THREE.Vector2(r + t, h / 2 - 0.002),
        new THREE.Vector2(r, h / 2),
      ];
      return new THREE.LatheGeometry(prof, 64).scale(1, 1, 1.12);
    };
    const terry = part(ring(BAND_R, 0.046, 0.012), 'Shirt', { outline: 1.1 });
    band.add(terry);
    for (const y of [-0.011, 0.011]) {
      const stripe = part(ring(BAND_R + 0.0115, 0.0055, 0.002), 'Ink', { outline: 0 });
      stripe.position.y = y;
      band.add(stripe);
    }
    band.rotation.x = BAND_TILT;
    this.bandRoot.add(band);
  }

  /**
   * Hang the sweatband on the crown socket, as Kal-Polymers hangs its hard hat:
   * snap the socket's axes to the world's, undo them, and the band sits level
   * on a level head and follows it from there.
   */
  private attachBand(a: Actor) {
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
    this.bandRoot.quaternion.copy(_q);
    this.bandRoot.position.copy(BAND_OFFSET).applyQuaternion(_q).divideScalar(_s.x);
    this.bandRoot.scale.setScalar(0.0001);
    sock.add(this.bandRoot);
    this.bandScale = 1 / _s.x;
  }

  protected onGone() {
    this.bandRoot.removeFromParent();
  }

  // ------------------------------------------------------------ the screen

  private drawScreen(g: CanvasRenderingContext2D, w: number, h: number) {
    g.fillStyle = '#0f0f10';
    g.fillRect(0, 0, w, h);
    // the camera's view of him, with his keypoints drawn over
    const vx = 12;
    const vy = 12;
    const vw = 294;
    const vh = 360;
    g.fillStyle = '#29292b';
    g.fillRect(vx, vy, vw, vh);
    const sc = 236;
    const ox = vx + vw / 2;
    const oy = vy + vh - 14;
    const P = (k: string) => {
      const p = this.kp[k];
      return [ox + p.x * sc, oy - p.y * sc] as const;
    };
    g.fillStyle = '#323235';
    g.fillRect(vx, oy, vw, vy + vh - oy);
    const ready = this.kp.upperarm_L.lengthSq() > 0;
    if (ready) {
      // silhouette: a big round head, a torso, thick limbs
      g.fillStyle = '#48484c';
      g.strokeStyle = '#48484c';
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const [lx, ly] = P('ear_L');
      const [rx, ry] = P('ear_R');
      const hr = Math.hypot(lx - rx, ly - ry) * 0.53;
      g.beginPath();
      g.arc((lx + rx) / 2, (ly + ry) / 2 - hr * 0.08, hr, 0, TAU);
      g.fill();
      g.beginPath();
      const [s1x, s1y] = P('upperarm_L');
      const [s2x, s2y] = P('upperarm_R');
      const [h1x, h1y] = P('thigh_L');
      const [h2x, h2y] = P('thigh_R');
      g.moveTo(s1x + 8, s1y - 4);
      g.lineTo(s2x - 8, s2y - 4);
      g.lineTo(h2x - 6, h2y + 6);
      g.lineTo(h1x + 6, h1y + 6);
      g.closePath();
      g.fill();
      g.lineWidth = 0.065 * sc;
      for (const s of ['L', 'R']) {
        g.beginPath();
        g.moveTo(...P(`upperarm_${s}`));
        g.lineTo(...P(`forearm_${s}`));
        g.lineTo(...P(`hand_${s}`));
        g.stroke();
      }
      g.lineWidth = 0.08 * sc;
      for (const s of ['L', 'R']) {
        g.beginPath();
        g.moveTo(...P(`thigh_${s}`));
        g.lineTo(...P(`shin_${s}`));
        g.lineTo(...P(`foot_${s}`));
        g.stroke();
      }
      // keypoints
      const f = this.flash;
      g.strokeStyle = ORANGE;
      g.lineWidth = 3.5 + 2.5 * f;
      for (const [a, b] of KP_EDGES) {
        g.beginPath();
        g.moveTo(...P(a));
        g.lineTo(...P(b));
        g.stroke();
      }
      for (const k of Object.keys(this.kp)) {
        const [x, y] = P(k);
        g.fillStyle = ORANGE;
        g.beginPath();
        g.arc(x, y, 5.5, 0, TAU);
        g.fill();
        g.fillStyle = '#f3f2ee';
        g.beginPath();
        g.arc(x, y, 3, 0, TAU);
        g.fill();
      }
    }
    g.fillStyle = '#9b9b9b';
    g.font = `600 14px ${MONO}`;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText('CAMERA · MOVENET', vx + 10, vy + 22);
    // what the camera thinks he is doing
    g.font = `700 26px ${MONO}`;
    g.fillStyle = this.poseLabel === 'JUMP' ? ORANGE : '#d6d6d6';
    g.fillText(this.poseLabel, vx + 12, vy + vh - 18);

    // HUD: calories, crystals
    const hx = 318;
    const hw = 182;
    g.fillStyle = '#18181a';
    g.fillRect(hx, 12, hw, 150);
    g.fillRect(hx, 172, hw, 120);
    g.fillRect(hx, 302, hw, 70);
    g.fillStyle = '#9b9b9b';
    g.font = `600 14px ${MONO}`;
    g.fillText('CALORIES', hx + 12, 36);
    const active = this.phase === 'play' || this.phase === 'intro';
    g.textAlign = 'right';
    g.fillStyle = active ? ORANGE : '#6d6d6d';
    g.fillText(active ? 'ACTIVE' : 'IDLE', hx + hw - 12, 36);
    g.fillStyle = '#f3f2ee';
    g.textAlign = 'left';
    g.font = `700 54px ${MONO}`;
    g.fillText(this.kcal.toFixed(2), hx + 12, 108);
    g.fillStyle = '#9b9b9b';
    g.font = `600 18px ${MONO}`;
    g.fillText('kcal', hx + 12, 140);
    g.font = `600 14px ${MONO}`;
    g.fillText('CRYSTALS', hx + 12, 196);
    const n = this.have.filter(Boolean).length;
    g.textAlign = 'right';
    g.fillStyle = n === 3 ? '#f3f2ee' : '#9b9b9b';
    g.fillText(`${n}/3`, hx + hw - 12, 196);
    for (let i = 0; i < 3; i++) {
      const cx = SLOT_PX[i];
      const cy = SLOT_PY;
      g.beginPath();
      g.moveTo(cx, cy - 24);
      g.lineTo(cx + 15, cy);
      g.lineTo(cx, cy + 24);
      g.lineTo(cx - 15, cy);
      g.closePath();
      if (this.have[i]) {
        g.fillStyle = CMY_HEX[i];
        g.fill();
      } else {
        g.strokeStyle = '#59595c';
        g.lineWidth = 3;
        g.stroke();
      }
    }
    g.textAlign = 'left';
    g.fillStyle = '#9b9b9b';
    g.font = `600 13px ${MONO}`;
    g.fillText('POSE MODEL', hx + 12, 328);
    g.fillStyle = '#d6d6d6';
    g.font = `700 15px ${MONO}`;
    g.fillText('IN THE BROWSER', hx + 12, 352);
    // a miss
    if (this.missFlag > 0.01) {
      g.globalAlpha = this.missFlag;
      g.fillStyle = '#0b0b0b';
      g.fillRect(vx, 150, vw, 72);
      g.fillStyle = '#f3f2ee';
      g.font = `700 40px ${MONO}`;
      g.textAlign = 'center';
      g.fillText('MISSED', vx + vw / 2, 201);
      g.globalAlpha = 1;
    }
  }

  /** where the camera sees him: keypoints from his bones, eyes and ears from the head */
  private readPose(a: Actor) {
    const r = a.rig;
    for (const b of KP_BONES) r.worldPos(b, this.kp[b]);
    a.socket('socket_face', this.kp.nose);
    a.socket('socket_ear_L', this.kp.ear_L);
    a.socket('socket_ear_R', this.kp.ear_R);
    this.kp.eye_L.lerpVectors(this.kp.nose, this.kp.ear_L, 0.38).y += 0.045;
    this.kp.eye_R.lerpVectors(this.kp.nose, this.kp.ear_R, 0.38).y += 0.045;
    this.kp.nose.y -= 0.01;
    const y = (a.root.children[0]?.position.y ?? 0) as number;
    this.poseLabel = y > 0.03 ? 'JUMP' : y < -0.014 ? 'CROUCH' : 'STAND';
  }

  // ------------------------------------------------------------ story

  protected reset(s: Studio) {
    this.s = s;
    this.cycle = 0;
    this.kcal = 0;
    this.colour = 0;
    this.colourDir = 0;
    this.spinT = -1;
    this.spun = 0;
    this.lastFace = '';
    this.stillPose = false;
    this.bounce = 1;
    this.rState = 'run';
    this.ry = 0;
    this.rT = 0;
    this.squash = 0;
    this.runPop = 0;
    this.runVis = false;
    this.pitHop = 0;
    this.flash = 0;
    this.missFlag = 0;
    this.trophyHop = 0;
    this.cabPop = 0;
    this.go('intro');
    for (let i = 0; i < 3; i++) this.gemPop[i] = 0;
    this.attachBand(s.actor!);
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
    if (p === 'intro') {
      this.plan = PLANS[this.cycle % 2].slice();
      this.step = 0;
      this.armed = false;
      this.target = -1;
      for (let i = 0; i < 3; i++) {
        this.gemState[i] = 'ride';
        this.have[i] = false;
      }
      this.scrDue = true;
    }
    if (p === 'restored') {
      this.colourDir = 1;
      this.trophyHop = 1;
      if (this.rState === 'run') {
        this.rState = 'air';
        this.rT = 0;
        this.rAir = { h: 0.09, t: 0.6 };
      }
      s.letters?.bounce(1.1, true, 0.5);
      s.engine.cam.kick(0.6);
      s.actor!.play(CHEER_CLIP, { restart: true });
    }
    if (p === 'drain') this.colourDir = -1;
  }

  /** the gap the runner meets next: its index, the angle to its near edge, and roughly when */
  nextGap() {
    const d = this.s.deck!;
    const w = Math.max(d.speed, 0.55 * d.rpm * PITCH);
    let best = -1;
    let lead = Infinity;
    for (let i = 0; i < 3; i++) {
      const c = wrap(GAPS[i] - d.angle - RUN_A);
      let l = c - GAP_HW;
      // a gap it is already over still comes first
      if (l < -2 * GAP_HW) l += TAU;
      if (l < lead) {
        lead = l;
        best = i;
      }
    }
    return { i: best, lead, time: lead / w };
  }

  /** where gap `i` is, relative to the runner (positive: still to come) */
  private gapAt(i: number) {
    return wrap(GAPS[i] - this.s.deck!.angle - RUN_A);
  }

  private overGap() {
    for (let i = 0; i < 3; i++) if (Math.abs(this.gapAt(i)) < GAP_HW - FOOT) return i;
    return -1;
  }

  /** the camera saw him jump */
  detected(kind: 'assist' | 'plain' | 'pit', spec = HOP) {
    this.flash = 1;
    this.camLed.uniforms.uEmissive.value = 1;
    if (kind === 'pit') {
      if (this.rState === 'pit') this.pitHop = 1;
      return;
    }
    this.jumpRunner(spec, kind === 'assist');
  }

  /** his feet are back on the floor */
  landed(kcal: number) {
    this.kcal += kcal;
    this.scrDue = true;
  }

  private jumpRunner(spec: { h: number; t: number }, assist: boolean) {
    if (this.rState !== 'run') return;
    let air = spec.t;
    if (assist) {
      // stay up until the far edge of the gap has gone by
      const d = this.s.deck!;
      const w = Math.max(0.3, d.speed);
      const g = this.nextGap();
      const clear = (g.lead + 2 * GAP_HW + FOOT) / w;
      if (g.lead < 1.2) air = Math.min(0.95, Math.max(spec.t, clear + 0.05));
    }
    this.rState = 'air';
    this.rT = 0;
    this.rAir = { h: spec.h, t: air };
  }

  /** off the edge, into gap `i` */
  private fall(i: number) {
    this.rState = 'fall';
    this.rT = 0;
    this.target = i;
    const s = this.s;
    if (this.phase !== 'play') return;
    this.go('missed');
    this.missFlag = 1;
    this.scrDue = true;
    s.engine.cam.kick(0.25);
    s.letters?.bounce(0.3, false, 0.5);
    // he was looking at his calories
    const a = s.actor!;
    if (a.current !== EARLY_CLIP) a.play(LATE_CLIP, { restart: true });
  }

  /** after the miss: spin the record back */
  rewind() {
    if (this.phase !== 'missed') return;
    this.go('rewind');
    this.s.actor!.play(REWIND_CLIP, { restart: true });
  }

  /** his flick: the record runs backwards for a moment */
  spinBack() {
    this.spinT = 0;
    this.spun = 0;
    this.s.engine.cam.kick(0.2);
  }

  /** and on with the game, the big jump next */
  resume() {
    if (this.phase !== 'rewind') return;
    this.step++;
    this.armed = false;
    this.target = -1;
    this.phase = 'play';
    this.t = 0;
  }

  private collect(i: number) {
    this.gemState[i] = 'fly';
    this.gemT[i] = 0;
    this.gems[i].getWorldPosition(this.gemFrom[i]);
    this.s.engine.cam.kick(0.15);
  }

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    this.t += dt;
    // the sweatband grows in with the set and shrinks away with it
    const pk = this.isLeaving ? this.fade : popIn(this.time - 0.05, 0.4) * (this.live ? 1 : 0);
    this.bandRoot.scale.setScalar(Math.max(0.0001, pk) * this.bandScale);
    if (s.reduced) {
      this.still(s);
      return;
    }
    if (this.stilled) {
      // reduced motion was switched off mid-visit: start the story over
      this.stilled = false;
      this.reset(s);
    }

    let pitch = PITCH;
    let motor = true;
    let hold = 0;
    switch (this.phase) {
      case 'intro':
        // crystals back in; the runner spawns when the next gap is far enough off to react to
        if (!this.runVis && this.live && this.t > 0.6 && this.nextGap().time > 1.35) {
          this.runVis = true;
          this.runPop = 0;
          this.rState = 'run';
          this.ry = 0;
        }
        if (this.runVis && this.runPop > 0.9) this.go('play');
        break;
      case 'play':
        this.play(s);
        break;
      case 'missed':
        motor = false;
        hold = 1.4;
        break;
      case 'rewind':
        motor = false;
        hold = this.spinT >= 0 ? 0 : 0.5;
        break;
      case 'restored':
        // level complete: the runner leaves at the top of its victory hop
        if (this.t > 0.28) this.runVis = false;
        pitch = this.t < 0.6 ? 0.85 : Math.max(0.16, 0.85 - (this.t - 0.6) * 0.6);
        if (this.t > 3.4) this.go('drain');
        break;
      case 'drain':
        pitch = 0.16 + (PITCH - 0.16) * smooth(this.t / 1.1);
        if (this.t > 1.2) {
          this.cycle++;
          this.go('intro');
        }
        break;
    }
    // the spin back: a smooth bump of backwards speed, then the record is let go
    if (this.spinT >= 0) {
      this.spinT += dt;
      const k = this.spinT / SPIN_T;
      d.scratch = k < 1 ? 1 : 0;
      d.scratchVel = -SPIN_V * Math.sin(Math.PI * clamp01(k));
      this.spun += -d.speed * dt;
      if (k >= 1) this.spinT = -1;
    } else d.scratch = 0;
    d.motor = motor;
    d.hold = hold;
    d.pitch = pitch;

    this.tickRunner(s, dt);
    this.tickGems(dt);

    // colour comes back in a sweep: the level, then the title, then the trophy
    if (this.colourDir !== 0) {
      this.colour = clamp01(this.colour + dt * (this.colourDir > 0 ? 1 / 1.1 : -1 / 0.9));
      if (this.colour === 0 || this.colour === 1) this.colourDir = 0;
    }
    const c = this.colour;
    for (let i = 0; i < 3; i++) {
      const k = smooth(c * 1.8 - i * 0.25);
      this.slabMats[i].uniforms.uColor.value.copy(SLAB_GREY).lerp(CMY[i], k);
    }
    this.mqMat.uniforms.uSat.value = smooth(c * 1.6 - 0.3);
    for (const m of this.trophyMats) m.uniforms.uSat.value = smooth(c * 1.6 - 0.5);
    this.trophyHop = Math.max(0, this.trophyHop - dt * 1.6);
    const th = this.trophyHop;
    const hop = th > 0 ? Math.abs(Math.sin((1 - th) * Math.PI * 3)) * th : 0;
    this.trophyInner.position.y = 0.03 * hop;
    this.trophyInner.rotation.z = 0.12 * Math.sin((1 - th) * Math.PI * 6) * th;

    // the webcam's light: on while it is watching for jumps
    const watching = this.phase === 'play' || this.phase === 'intro' ? 1 : 0.25;
    this.camLed.uniforms.uSat.value = watching;
    this.camLed.uniforms.uEmissive.value = Math.max(0.35 * watching, this.camLed.uniforms.uEmissive.value - dt * 3);
    this.cabPop = Math.max(0, this.cabPop - dt * 3);
    this.cabInner.scale.setScalar(1 + 0.05 * Math.sin(Math.PI * this.cabPop));

    // calories: a trickle while he bounces on his toes
    if (this.phase === 'play' || this.phase === 'intro') this.kcal += dt * 0.004;
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.phase !== 'missed') this.missFlag = Math.max(0, this.missFlag - dt * 2.5);
    this.scrT += dt;
    if (this.scrT > 1 / 24) {
      this.scrT = 0;
      this.scrDue = true;
    }
    this.bounce += ((this.phase === 'play' || this.phase === 'intro' ? 1 : 0.4) - this.bounce) * Math.min(1, dt * 3);
    this.direct(s);
  }

  /** start his jump so the runner leaves the ground just before the gap */
  private play(s: Studio) {
    const a = s.actor!;
    const plan = this.plan[this.step] ?? 'hit';
    const g = this.nextGap();
    if (!this.armed && g.i >= 0 && plan !== 'late' && g.time <= LEAD[plan] && this.rState === 'run') {
      a.play(plan === 'big' ? BIG_CLIP : plan === 'early' ? EARLY_CLIP : JUMP_CLIP, { restart: true });
      this.armed = true;
      this.target = g.i;
    }
    if (plan === 'late' && this.target < 0) this.target = g.i;
    // the gap it was all about has gone by, with the runner still on its feet
    if (this.target >= 0 && this.rState === 'run' && this.gapAt(this.target) < -GAP_HW - FOOT) {
      this.step++;
      this.armed = false;
      this.target = -1;
    }
  }

  private tickRunner(s: Studio, dt: number) {
    const d = s.deck!;
    this.runPop = this.runVis ? Math.min(1, this.runPop + dt * 2.6) : Math.max(0, this.runPop - dt * 3.5);
    this.squash = Math.max(0, this.squash - dt * 5);
    this.pitHop = Math.max(0, this.pitHop - dt * 2.2);
    this.rT += dt;
    // the legs go as fast as the ground (and backwards when it does)
    const ground = d.speed * R_MID;
    switch (this.rState) {
      case 'run': {
        this.ry = 0;
        this.rPhase += dt * ground * 110;
        // it is only on the level during a go, and in a go a gap underfoot is a fall
        const over = this.overGap();
        if (over >= 0 && this.phase === 'play' && this.runVis) this.fall(over);
        break;
      }
      case 'air': {
        const u = this.rT / this.rAir.t;
        this.ry = this.rAir.h * 4 * u * (1 - u);
        this.rPhase += dt * 4;
        if (u >= 1) {
          this.ry = 0;
          this.squash = 1;
          this.rState = 'run';
          const over = this.overGap();
          if (over >= 0 && this.phase === 'play') this.fall(over);
        }
        // a crystal in reach at the top of the jump
        for (let i = 0; i < 3 && this.phase === 'play'; i++) {
          if (this.gemState[i] !== 'ride' || this.gemPop[i] < 0.5) continue;
          if (Math.abs(this.gapAt(i)) < 0.13 && this.ry > 0.55 * this.rAir.h) this.collect(i);
        }
        break;
      }
      case 'fall':
        this.ry = Math.max(PIT, -0.5 * 9.8 * this.rT * this.rT);
        if (this.ry <= PIT) {
          this.rState = 'pit';
          this.squash = 1;
          this.rT = 0;
        }
        break;
      case 'pit': {
        this.ry = PIT + 0.016 * Math.sin(Math.PI * (1 - this.pitHop)) * (this.pitHop > 0 ? 1 : 0);
        // the record has spun back far enough: up it pops, onto the platform behind
        if (this.phase === 'rewind' && this.target >= 0 && this.gapAt(this.target) > GAP_HW + FOOT) {
          this.rState = 'run';
          this.ry = 0;
          this.runPop = 0.4;
          this.squash = 1;
        } else if (this.phase !== 'missed' && this.phase !== 'rewind') {
          this.rState = 'run';
          this.ry = 0;
          this.runPop = 0.4;
        }
        break;
      }
    }
  }

  private tickGems(dt: number) {
    for (let i = 0; i < 3; i++) {
      if (this.gemState[i] === 'ride') this.gemPop[i] = Math.min(1, this.gemPop[i] + dt * (this.live && this.phase !== 'drain' ? 1.6 : 0));
      if (this.gemState[i] === 'fly') {
        this.gemT[i] += dt / 0.55;
        if (this.gemT[i] >= 1) {
          this.gemState[i] = 'gone';
          this.have[i] = true;
          this.cabPop = 1;
          this.scrDue = true;
          this.s.letters?.bounce(0.35, false, 0.2 + 0.3 * i);
          if (this.have.every(Boolean) && this.phase === 'play') this.go('restored');
        }
      }
    }
  }

  /** after the deck has turned for the frame: the level, the runner, the crystals, the screen */
  late(s: Studio) {
    if (this.gone) return;
    const d = s.deck!;
    const a = s.actor!;
    const f = Math.max(0.0001, this.fade);
    this.spin.rotation.y = -d.angle;
    // the runner
    const r = this.runner;
    const pop = this.runVis ? popIn(this.runPop * 0.6, 0.6) : smooth(this.runPop);
    const k = Math.max(0.0001, f * Math.max(0.0001, pop));
    r.position.copy(this.runWorld);
    r.position.y += this.ry;
    const sq = this.squash;
    const ks = k * RUN_S;
    r.scale.set(ks * (1 + 0.22 * sq), ks * (1 - 0.3 * sq), ks * (1 + 0.22 * sq));
    const air = this.rState === 'air';
    const sw = air ? 0 : Math.sin(this.rPhase);
    this.legs[0].rotation.z = air ? 0.7 : 0.75 * sw;
    this.legs[1].rotation.z = air ? -0.3 : -0.75 * sw;
    const up = air || this.phase === 'restored';
    this.arms[0].rotation.z = up ? 2.6 : -0.7 * sw;
    this.arms[1].rotation.z = up ? 2.6 : 0.7 * sw;
    this.runBody.position.y = air ? 0 : 0.0025 * Math.abs(Math.cos(this.rPhase));
    // blinking while it waits in the pit
    r.visible = this.runPop > 0.002 && !(this.rState === 'pit' && this.phase === 'missed' && Math.sin(s.engine.time * 26) < -0.3);
    // the crystals
    for (let i = 0; i < 3; i++) {
      const g = this.gems[i];
      const st = this.gemState[i];
      g.visible = st !== 'gone' && this.gemPop[i] > 0.01;
      if (!g.visible) continue;
      if (st === 'ride') {
        d.recordPoint(R_MID, GAPS[i], g.position);
        g.position.y = this.recTop + GEM_Y + 0.006 * Math.sin(s.engine.time * 2.4 + i * 2);
        g.rotation.y = s.engine.time * 1.3 + i;
        g.scale.setScalar(f * Math.max(0.0001, popIn(this.gemPop[i] * 0.7, 0.7)));
      } else {
        const u = smooth(this.gemT[i]);
        g.position.lerpVectors(this.gemFrom[i], this.slotWorld[i], u);
        g.position.y += 0.16 * Math.sin(Math.PI * u);
        g.rotation.y += 0.3;
        g.scale.setScalar(f * (1.25 - 0.6 * u));
      }
    }
    // the screen, at a webcam's frame rate
    if (this.scrDue) {
      this.scrDue = false;
      this.readPose(a);
      const c = this.scrTex.image as HTMLCanvasElement;
      this.drawScreen(c.getContext('2d')!, c.width, c.height);
      this.scrTex.needsUpdate = true;
    }
  }

  /** reduced motion: the top of the big jump, the last crystal at the runner's head */
  private still(s: Studio) {
    const d = s.deck!;
    d.motor = false;
    d.speed = 0;
    d.scratch = 0;
    d.hold = 0;
    // the runner over the near edge of the last gap, its crystal just ahead of it
    d.angle = GAPS[2] - RUN_A - 0.13;
    this.stillPose = true;
    if (!this.stilled) {
      this.stilled = true;
      this.phase = 'play';
      this.gemState = ['gone', 'gone', 'ride'];
      this.gemPop = [0, 0, 1];
      this.have = [true, true, false];
      this.kcal = 0.21;
      this.rState = 'air';
      this.rAir = { h: BIG_HOP.h, t: BIG_HOP.t };
      this.ry = BIG_HOP.h;
      this.rT = BIG_HOP.t / 2;
      this.runPop = 1;
      this.runVis = true;
      this.squash = 0;
      this.colour = 0;
      this.colourDir = 0;
      this.missFlag = 0;
      this.flash = 0.6;
      this.scrDue = true;
    }
    this.ry = BIG_HOP.h;
    this.rState = 'air';
    this.rT = BIG_HOP.t / 2;
    for (const m of this.slabMats) m.uniforms.uColor.value.copy(SLAB_GREY);
    this.mqMat.uniforms.uSat.value = 0;
    for (const m of this.trophyMats) m.uniforms.uSat.value = 0;
    this.camLed.uniforms.uSat.value = 1;
    this.camLed.uniforms.uEmissive.value = 0.6;
    this.trophyInner.position.y = 0;
    this.trophyInner.rotation.z = 0;
    this.cabInner.scale.setScalar(1);
    this.scrT += 1 / 60;
    if (this.scrT > 0.5) {
      this.scrT = 0;
      this.scrDue = true;
    }
    const a = s.actor!;
    a.lookAt(this.runWorld, 2, 0.5, 0.9);
    this.face('delighted');
  }

  private direct(s: Studio) {
    const a = s.actor!;
    const c = a.current;
    if (c && c !== JUMP_CLIP && c !== BIG_CLIP) return;
    let face = 'focus';
    switch (this.phase) {
      case 'intro':
        a.lookAt(this.runWorld, 3, 0.4, 0.8);
        face = 'content';
        break;
      case 'play': {
        const g = this.nextGap();
        const plan = this.plan[this.step];
        if (plan === 'late' && !this.armed && g.time < 1.6) {
          // checking his calories, at the worst possible moment
          a.lookAt(this.hudWorld, 4, 0.3, 1);
          face = 'smug';
        } else {
          a.lookAt(this.runWorld, 4, 0.3, 0.95);
          face = g.time < 0.9 ? 'determined' : 'focus';
        }
        break;
      }
      case 'restored':
        a.lookAt(this.t < 1.6 ? this.marqueeWorld : s.visitor, 3, 0.4, 0.8);
        face = 'delighted';
        break;
      case 'drain':
        a.lookAt(this.marqueeWorld, 3, 0.4, 0.8);
        face = 'deadpan';
        break;
      default:
        break;
    }
    if (!c) this.face(face);
  }
}

export const arcade = new Arcade();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _h = new THREE.Vector3();
const _h2 = new THREE.Vector3();
const _fd = new THREE.Vector3();
const _pd = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

/** fists up in front of his chest, ready (left side; the right mirrors it) */
const GUARD = v3(0.11, 0.535, -0.37);
/** swung down and back for the crouch */
const BACK = v3(0.2, 0.43, -0.56);
/** flung out and up at the top of a jump */
const OUT = v3(0.36, 0.75, -0.44);
const F_GUARD = v3(-0.25, 0.45, 0.86);
const P_GUARD = v3(-0.9, 0, 0.2);
const F_BACK = v3(0.1, -0.9, -0.3);
const P_BACK = v3(-0.5, 0, -0.85);
const F_OUT = v3(0.75, 0.6, 0.15);
const P_OUT = v3(0, 0.2, 1);
const mirror = (v: THREE.Vector3, side: 'L' | 'R', out: THREE.Vector3) => out.set(side === 'L' ? v.x : -v.x, v.y, v.z);

interface JumpSpec {
  /** take-off */
  t0: number;
  air: number;
  h: number;
  crouch: number;
  /** how far the arms fling out */
  reach: number;
}
const J_HIT: JumpSpec = { t0: 0.26, air: 0.5, h: 0.11, crouch: 0.035, reach: 1 };
const J_BIG: JumpSpec = { t0: 0.36, air: 0.62, h: 0.16, crouch: 0.05, reach: 1.12 };
const J_EARLY: JumpSpec = { t0: 0.22, air: 0.5, h: 0.12, crouch: 0.03, reach: 1 };
const J_LATE: JumpSpec = { t0: 0.2, air: 0.4, h: 0.07, crouch: 0.025, reach: 0.7 };
/** the camera notices a moment after his feet leave the floor */
const DETECT = 0.07;

/** the jump itself: anticipation, take-off, tuck, landing */
function jumpPose(t: number, p: Pose, w: number, a: Actor, J: JumpSpec) {
  const cr = env(t, 0.02, J.t0 * 0.8, J.t0 * 0.92, J.t0 + 0.05);
  const u = (t - J.t0) / J.air;
  const air = u > 0 && u < 1 ? 4 * u * (1 - u) : 0;
  const tl = J.t0 + J.air;
  const land = env(t, tl - 0.01, tl + 0.06, tl + 0.1, tl + 0.34);
  const stretch = env(t, J.t0 - 0.03, J.t0 + 0.03, J.t0 + 0.1, J.t0 + J.air * 0.6);
  const y = -J.crouch * cr + J.h * air - 0.028 * land;
  p.root.y += y * w;
  // torso folds in the crouch, stretches tall at take-off, folds again on landing
  p.add('spine', (9 * cr - 6 * stretch + 7 * land) * w, 0, 0);
  p.add('chest', (6 * cr - 4 * stretch + 4 * land) * w, 0, 0);
  p.add('neck', (-6 * cr + 3 * stretch - 4 * land) * w, 0, 0);
  p.add('head', (-3 * cr + 3 * stretch - 2 * land) * w, 0, 0);
  // knees: bent in the crouch and on landing, tucked in the air
  p.addPair('thigh', (-26 * cr - 48 * air - 20 * land) * w, 0, 4 * air * w);
  p.addPair('shin', (46 * cr + 82 * air + 36 * land) * w, 0, 0);
  p.addPair('shoulder', 0, 0, (5 * stretch - 3 * land) * w);
  // arms: down and back, flung out and up, back to the guard for the landing
  const a1 = smooth(t / (J.t0 * 0.85));
  const a2 = smooth((t - J.t0 + 0.08) / 0.18);
  const a3 = smooth((t - (tl - 0.1)) / 0.32);
  for (const side of ['L', 'R'] as const) {
    mirror(GUARD, side, _h);
    mirror(BACK, side, _t1);
    _t2.set(side === 'L' ? OUT.x * J.reach : -OUT.x * J.reach, OUT.y + 0.05 * (J.reach - 1), OUT.z);
    _h.lerp(_t1, a1).lerp(_t2, a2);
    mirror(GUARD, side, _t1);
    _h.lerp(_t1, a3);
    _h.y += y;
    mirror(F_GUARD, side, _fd).lerp(mirror(F_BACK, side, _t1), a1 * (1 - a2)).lerp(mirror(F_OUT, side, _t1), a2 * (1 - a3));
    mirror(P_GUARD, side, _pd).lerp(mirror(P_BACK, side, _t1), a1 * (1 - a2)).lerp(mirror(P_OUT, side, _t1), a2 * (1 - a3));
    const sg = side === 'L' ? 1 : -1;
    placeHand(p, a, side, _h, _fd, _pd, pole(a, sg * 0.9, 0.3 + y, -0.85), w, 0.02);
    const open = a2 * (1 - a3);
    p.grip(side, 0.85 - 0.6 * open, 0.9 - 0.65 * open, 0.6 - 0.45 * open, w);
  }
  // face: set the jaw, then a grin all the way up
  p.setFace('angry', 0.3 * cr, w);
  p.setFace('grin', 0.25 * cr + 0.6 * air, w);
  p.setFace('open', 0.3 * air, w);
  p.setFace('wide', 0.3 * air, w);
  p.setFace('happy', 0.4 * land, w);
}

/** ready on his toes: fists up, a little bounce to the beat */
function chromaStance(p: Pose, a: Actor) {
  p.eyeLead = 0.8;
  if (arcade.stillPose) {
    // reduced motion: hold the top of the big jump
    jumpPose(J_BIG.t0 + J_BIG.air / 2, p, 1, a, J_BIG);
    return;
  }
  const b = 0.5 + 0.5 * Math.sin(a.time * Math.PI * 2 * 1.55);
  const bob = 0.007 * b * arcade.bounce;
  p.root.y += bob;
  p.add('spine', 4, 0, 0);
  p.add('chest', 3, 0, 0);
  p.add('neck', -3, 0, 0);
  p.addPair('shoulder', 0, 0, -2);
  p.addPair('thigh', -8 * arcade.bounce, 0, 0);
  p.addPair('shin', 14 * arcade.bounce, 0, 0);
  for (const side of ['L', 'R'] as const) {
    mirror(GUARD, side, _h);
    _h.y += bob;
    const sg = side === 'L' ? 1 : -1;
    placeHand(p, a, side, _h, mirror(F_GUARD, side, _fd), mirror(P_GUARD, side, _pd), pole(a, sg * 0.9, 0.3, -0.85), 1, 0.02);
    p.grip(side, 0.85, 0.9, 0.6);
  }
}

const JUMP_CLIP: Clip = {
  name: 'chroma.jump',
  duration: 1.05,
  fadeIn: 0.1,
  fadeOut: 0.3,
  secondary: 0.4,
  events(t, prev, a) {
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(arcade.runWorld, 7, 0.95, 1);
    if (hit(J_HIT.t0 + DETECT)) arcade.detected('assist', HOP);
    if (hit(J_HIT.t0 + J_HIT.air)) arcade.landed(0.035);
  },
  pose(t, p, w, a) {
    jumpPose(t, p, w, a, J_HIT);
  },
};

/** after the miss: a deeper crouch and twice the height */
const BIG_CLIP: Clip = {
  name: 'chroma.big',
  duration: 1.3,
  fadeIn: 0.1,
  fadeOut: 0.3,
  secondary: 0.45,
  events(t, prev, a) {
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(arcade.runWorld, 7, 1.2, 1);
      arcade.face('determined');
    }
    if (hit(J_BIG.t0 + DETECT)) arcade.detected('assist', BIG_HOP);
    if (hit(J_BIG.t0 + J_BIG.air)) arcade.landed(0.06);
  },
  pose(t, p, w, a) {
    jumpPose(t, p, w, a, J_BIG);
  },
};

/** shaking out his hands, low at his sides */
function shakeOut(t: number, p: Pose, w: number, a: Actor, t0: number, t1: number) {
  const k = env(t, t0, t0 + 0.15, t1 - 0.15, t1);
  if (k <= 0) return;
  for (const side of ['L', 'R'] as const) {
    const sg = side === 'L' ? 1 : -1;
    const sh = Math.sin(t * 38 + (side === 'L' ? 0 : 1.7));
    _h.set(sg * 0.2, 0.47 + 0.02 * sh, -0.4);
    _h2.copy(_h);
    mirror(GUARD, side, _t1);
    _h.lerpVectors(_t1, _h2, k);
    placeHand(p, a, side, _h, _fd.set(sg * 0.1, -0.95, 0.25 + 0.2 * sh), _pd.set(-sg * 0.9, 0, 0.3), pole(a, sg * 0.9, 0.3, -0.85), w * k, 0.02);
    p.grip(side, 0.15, 0.2, 0.1, w * k);
    p.add(`hand_${side}`, 0, 0, 25 * sh * k * w);
  }
}

/** checking the calories while the gap went by: too late, a look at you, shake it off */
const LATE_CLIP: Clip = {
  name: 'chroma.late',
  duration: 2.7,
  fadeIn: 0.08,
  fadeOut: 0.4,
  secondary: 0.5,
  events(t, prev, a) {
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(arcade.runWorld, 7, 0.9, 1);
      arcade.face('surprised');
      a.blink(true);
    }
    if (hit(J_LATE.t0 + DETECT)) arcade.detected('pit');
    if (hit(J_LATE.t0 + J_LATE.air)) arcade.landed(0.02);
    if (hit(0.95)) {
      a.lookAt((a.ctx as Studio).visitor, 7, 0.95, 1);
      arcade.face('oops');
    }
    if (hit(1.95)) {
      a.lookAt(arcade.runWorld, 6, 0.8, 1);
      arcade.face('determined');
    }
    if (hit(2.55)) arcade.rewind();
  },
  pose(t, p, w, a) {
    jumpPose(t, p, w, a, J_LATE);
    // a sheepish shrug at you
    const sh = env(t, 0.95, 1.15, 1.55, 1.8);
    p.addPair('shoulder', 0, 0, 9 * sh * w);
    p.add('head', 0, 0, 6 * sh * w);
    p.setFace('grin', 0.35 * sh, w);
    shakeOut(t, p, w, a, 1.85, 2.6);
  },
};

/** too keen: he goes early, the runner lands short and walks into it */
const EARLY_CLIP: Clip = {
  name: 'chroma.early',
  duration: 2.75,
  fadeIn: 0.1,
  fadeOut: 0.4,
  secondary: 0.45,
  events(t, prev, a) {
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(arcade.runWorld, 7, 1.1, 1);
      arcade.face('determined');
    }
    if (hit(J_EARLY.t0 + DETECT)) arcade.detected('plain', HOP);
    if (hit(J_EARLY.t0 + J_EARLY.air)) arcade.landed(0.035);
    if (hit(1.2)) {
      a.lookAt((a.ctx as Studio).visitor, 7, 0.8, 1);
      arcade.face('deadpan');
    }
    if (hit(2.0)) {
      a.lookAt(arcade.runWorld, 6, 0.7, 1);
      arcade.face('determined');
    }
    if (hit(2.6)) arcade.rewind();
  },
  pose(t, p, w, a) {
    jumpPose(t, p, w, a, J_EARLY);
    shakeOut(t, p, w, a, 1.95, 2.65);
  },
};

/** a DJ's spin back: fingers on the edge of the record, a flick, and let go */
const REWIND_CLIP: Clip = {
  name: 'chroma.rewind',
  duration: 1.35,
  fadeIn: 0.12,
  fadeOut: 0.35,
  secondary: 0.4,
  events(t, prev, a) {
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(arcade.rimWorld, 7, 0.5, 1);
      arcade.face('determined');
    }
    if (hit(0.3)) arcade.spinBack();
    if (hit(0.5)) a.lookAt(arcade.runWorld, 7, 0.8, 1);
    if (hit(1.3)) arcade.resume();
  },
  pose(t, p, w, a) {
    const s = a.ctx as Studio;
    const reach = env(t, 0, 0.28, 0.48, 0.85);
    // the fingers ride the edge back for the length of the flick, then lift
    const ride = Math.min(arcade.spun, 0.35);
    s.deck!.recordFixed(0.31, Math.PI * 0.42 + ride, _h);
    _h.y += 0.012 + 0.03 * smooth((t - 0.46) / 0.25);
    mirror(GUARD, 'R', _t1);
    _h2.lerpVectors(_t1, _h, reach);
    placeHand(p, a, 'R', _h2, _fd.set(0.15, -0.5, 0.85), _pd.set(0, -1, 0.1), pole(a, -0.9, 0.35, -0.8), w, 0.012);
    p.grip('R', 0.3, 0.35, 0.2, w);
    p.add('spine', 8 * reach * w, -5 * reach * w, 0);
    p.add('chest', 4 * reach * w, 0, 0);
    p.root.x -= 0.02 * reach * w;
  },
};

/** colour is back: two fist pumps, a look at the trophy, then at you */
const CHEER_CLIP: Clip = {
  name: 'chroma.cheer',
  duration: 2.6,
  fadeIn: 0.12,
  fadeOut: 0.45,
  secondary: 0.45,
  events(t, prev, a) {
    const hit = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(arcade.marqueeWorld, 7, 0.9, 1);
      arcade.face('delighted');
    }
    if (hit(0.95)) a.lookAt(arcade.trophyWorld, 7, 0.7, 1);
    if (hit(1.65)) {
      a.lookAt((a.ctx as Studio).visitor, 7, 0.9, 1);
      arcade.face('smug');
    }
  },
  pose(t, p, w, a) {
    const pumpK = env(t, 0, 0.12, 0.85, 1.1);
    const pump = Math.max(0, Math.sin(Math.min(1, t / 0.8) * Math.PI * 2 * 2 - 0.4));
    p.root.y += 0.012 * pump * pumpK * w;
    for (const side of ['L', 'R'] as const) {
      const sg = side === 'L' ? 1 : -1;
      _h.set(sg * 0.2, 0.62 + 0.06 * pump, -0.36);
      mirror(GUARD, side, _t1);
      _h2.lerpVectors(_t1, _h, pumpK);
      placeHand(p, a, side, _h2, _fd.set(sg * 0.1, 0.95, 0.2), _pd.set(-sg * 0.9, 0, 0.3), pole(a, sg * 0.9, 0.2, -0.8), w, 0.02);
      p.grip(side, 0.9, 0.95, 0.7, w);
    }
    p.setFace('open', 0.3 * pump * pumpK, w);
    p.addPair('shoulder', 0, 0, 4 * pump * pumpK * w);
  },
};

export const CHROMA_CLIPS: Record<string, Clip> = {
  jump: JUMP_CLIP,
  big: BIG_CLIP,
  late: LATE_CLIP,
  early: EARLY_CLIP,
  rewind: REWIND_CLIP,
  cheer: CHEER_CLIP,
};

export function chromaEnter(s: Studio, instant: boolean) {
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
  d.labelColor.target = 0;
  d.stylusColor.target = 0;
  d.paintLabel(LABEL);
  s.letters!.show('CHROMATICITY', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => chromaStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function chromaExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.scratch = 0;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
  s.actor!.express('content');
}
