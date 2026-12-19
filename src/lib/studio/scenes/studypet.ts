import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { instancedPart, part, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { env, placeHand, v3, DOWN } from './common';

/**
 * Track B1, Desktop Study Pet: time flies when you are asleep.
 *
 * The turntable becomes a study desk. The record is the countdown: a ring of
 * orange ticks round the label runs down while the app's timer window floats
 * beside him, counting from 25:00 far faster than it should. John types,
 * slows, nods off (the record winds down with him and Zs drift up), and the
 * alarm clock on the deck goes off. He jolts awake, slaps it quiet and types
 * as if nothing happened, while the window grows a study plan, made on his
 * own computer, that he ticks off. Every other time he hits snooze and goes
 * straight back to sleep, and the clock rings again, harder. The app's
 * mascot is a third-party character and never appears; the window shows only
 * the study tools.
 */

const LABEL: LabelSpec = { title: 'STUDY PET', side: 'TRACK 03 · B1', color: '#ff681c', ink: '#0b0b0b' };

const ARM_AWAY = -0.45;
const CX = -0.16;
const CZ = 0.01;
const RECORD_Y = 0.453;
const KB = v3(0.068, 0.403, -0.3);
const KEYS_R = v3(0.022, 0.418, -0.3);
const KEYS_L = v3(0.115, 0.418, -0.296);
const CLOCK = v3(0.268, 0.403, -0.255);
const CLOCK_YAW = -0.28;
const CLOCK_SCALE = 1.3;
const WINDOW = v3(-0.5, 0.69, -0.14);
const WINDOW_YAW = 0.22;
const WIN_W = 0.34;
const WIN_H = 0.26;
const TICKS = 48;
const TICK_R = 0.15;
/** scene seconds for the whole 25 minutes */
const COUNTDOWN = 7.0;
const STUDY_FOR = 2.4;
const DROWSY_FOR = 3.2;
const MAX_Z = 5;

export const STUDY_WIDE: CameraPose = {
  target: [-0.12, 0.58, -0.06],
  az: 8,
  el: 19,
  fov: 28,
  fit: [1.64, 1.26],
  frac: [0.55, 0.8],
  shift: [0.29, 0.059],
};
export const STUDY_COMPACT: CameraPose = {
  target: [-0.12, 0.55, -0.06],
  az: 5,
  el: 25,
  fov: 28,
  fit: [1.52, 1.06],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const hop = (k: number) => (k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k));
const pad = (n: number) => String(n).padStart(2, '0');
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const INK = '#111113';
const ORANGE = '#ff681c';

// ---------------------------------------------------------------- drawing

function drawClockFace(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f6f5f1';
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = i % 3 === 0 ? w * 0.34 : w * 0.39;
    g.lineWidth = i % 3 === 0 ? 5 : 3;
    g.beginPath();
    g.moveTo(w / 2 + Math.sin(a) * r0, h / 2 - Math.cos(a) * r0);
    g.lineTo(w / 2 + Math.sin(a) * w * 0.45, h / 2 - Math.cos(a) * w * 0.45);
    g.stroke();
  }
}

interface PlanRow {
  label: string;
  done: boolean;
}

// ---------------------------------------------------------------- the desk

type Phase = 'study' | 'drowsy' | 'asleep' | 'ring' | 'snoozed' | 'cram';

interface Zee {
  obj: THREE.Mesh;
  t: number;
  life: number;
  sway: number;
  on: boolean;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

class StudyDesk extends Set {
  private s!: Studio;
  // keyboard
  private keys!: THREE.InstancedMesh;
  private keyPos: THREE.Vector3[] = [];
  private pressed = -1;
  private pressT = 0;
  // the record as the countdown
  private ticks!: THREE.InstancedMesh;
  // alarm clock
  private clockBody!: THREE.Group;
  private hammer!: THREE.Group;
  private hammerMat!: StudioMaterial;
  private minHand!: THREE.Mesh;
  private hourHand!: THREE.Mesh;
  private ringArcs: THREE.Mesh[] = [];
  private squash = 0;
  // the app window
  private winTex!: THREE.CanvasTexture;
  private winGroup!: THREE.Group;
  private winDirty = true;
  private winT = 0;
  private shake = 0;
  private winPop = 0;
  private stilled = false;
  // Zs
  private zees: Zee[] = [];
  private zT = 0;

  phase: Phase = 'study';
  private t = 0;
  private cycle = 0;
  /** 0..1 of the 25 minutes left */
  remaining = 1;
  /** the plan in the window: 0 hidden .. 1 shown */
  private plan = 0;
  private planRows: PlanRow[] = [
    { label: 'NOTES', done: false },
    { label: 'PROBLEMS', done: false },
    { label: 'BREAK', done: false },
  ];
  ringing = false;
  private loud = 1;
  private ringBeat = 0;
  /** for his stance */
  drowse = 0;
  typing = 1;
  typeSpeed = 1;
  /** a nod-off jerk: the head snaps up, then sinks again */
  jerk = 0;
  private lastFace = '';
  private glanced = false;
  readonly clockWorld = v3(CLOCK.x, 0.49, CLOCK.z);
  readonly windowWorld = WINDOW.clone();
  readonly keysWorld = v3(KB.x, 0.42, KB.z);

  protected build(s: Studio) {
    this.s = s;
    this.buildKeyboard();
    this.buildTicks();
    this.buildClock();
    this.buildWindow();
    this.buildZees();
  }

  private buildKeyboard() {
    const g = new THREE.Group();
    const base = part(new RoundedBoxGeometry(0.2, 0.014, 0.078, 3, 0.006), 'Dark', { outline: 1.3 });
    base.position.set(KB.x, 0.403 + 0.007, KB.z);
    base.rotation.y = 0.06;
    g.add(base);
    const cols = 12;
    const rowsN = 4;
    const n = cols * rowsN + 1;
    const keys = instancedPart(new RoundedBoxGeometry(0.0125, 0.006, 0.0125, 1, 0.002), 'Plastic', n, { outline: 0 });
    keys.count = n;
    for (let r = 0; r < rowsN; r++) {
      for (let c = 0; c < cols; c++) this.keyPos.push(v3(-0.083 + c * 0.0151 + (r % 2) * 0.004, 0.0165, -0.024 + r * 0.0152));
    }
    this.keyPos.push(v3(0, 0.0165, 0.0355));
    this.keys = keys;
    const holder = new THREE.Group();
    holder.position.set(KB.x, 0.403, KB.z);
    holder.rotation.y = 0.06;
    holder.add(keys);
    g.add(holder);
    this.writeKeys();
    this.piece(g, KB.clone(), 'up', 0.05);
  }

  private writeKeys() {
    this.keyPos.forEach((p, i) => {
      _v.copy(p);
      if (i === this.pressed) _v.y -= 0.0028;
      const space = i === this.keyPos.length - 1;
      _m.compose(_v, _q.identity(), _s.set(space ? 5 : 1, 1, 1));
      this.keys.setMatrixAt(i, _m);
    });
    this.keys.instanceMatrix.needsUpdate = true;
  }

  /** the countdown: orange ticks round the label, from twelve o'clock (as you see it) clockwise */
  private buildTicks() {
    const ticks = instancedPart(new THREE.BoxGeometry(0.0055, 0.0018, 0.02), 'Accent', TICKS, { outline: 0, cast: false });
    for (let i = 0; i < TICKS; i++) {
      const a = Math.PI / 2 - (i / TICKS) * Math.PI * 2;
      _v.set(CX + Math.cos(a) * TICK_R, RECORD_Y + 0.0014, CZ - Math.sin(a) * TICK_R);
      _q.setFromAxisAngle(UP, a + Math.PI / 2);
      _m.compose(_v, _q, _s.set(1, 1, i % 4 === 0 ? 1.5 : 1));
      ticks.setMatrixAt(i, _m);
    }
    ticks.instanceMatrix.needsUpdate = true;
    ticks.count = TICKS;
    this.ticks = ticks;
    this.dynamic.add(ticks);
  }

  private buildClock() {
    const g = new THREE.Group();
    g.position.copy(CLOCK);
    g.rotation.y = CLOCK_YAW;
    g.scale.setScalar(CLOCK_SCALE);
    const body = new THREE.Group();
    g.add(body);
    for (const x of [-1, 1]) {
      const leg = part(new THREE.CylinderGeometry(0.0045, 0.006, 0.02, 8), 'Dark', { outline: 1 });
      leg.position.set(x * 0.028, 0.009, 0);
      leg.rotation.z = -x * 0.35;
      body.add(leg);
    }
    const cs = part(new THREE.CylinderGeometry(0.046, 0.046, 0.032, 36).rotateX(Math.PI / 2), 'Dark', { outline: 1.3 });
    cs.position.y = 0.062;
    body.add(cs);
    const rim = part(new THREE.TorusGeometry(0.043, 0.004, 8, 36), 'Chrome', { outline: 0 });
    rim.position.set(0, 0.062, 0.016);
    body.add(rim);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.04, 36), new THREE.MeshBasicMaterial({ map: canvasTexture(128, 128, drawClockFace) }));
    face.position.set(0, 0.062, 0.0163);
    body.add(face);
    this.hourHand = part(new THREE.BoxGeometry(0.004, 0.02, 0.0015).translate(0, 0.009, 0), 'Ink', { outline: 0, cast: false });
    this.minHand = part(new THREE.BoxGeometry(0.003, 0.03, 0.0015).translate(0, 0.014, 0), 'Ink', { outline: 0, cast: false });
    for (const h of [this.hourHand, this.minHand]) {
      h.position.set(0, 0.062, 0.0175);
      body.add(h);
    }
    for (const x of [-1, 1]) {
      const bell = part(new THREE.SphereGeometry(0.024, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 'Chrome', { outline: 1.1 });
      bell.position.set(x * 0.028, 0.104, 0);
      bell.rotation.z = -x * 0.5;
      body.add(bell);
    }
    const btn = part(new THREE.CylinderGeometry(0.008, 0.009, 0.01, 14), 'Dark', { outline: 1 });
    btn.position.set(0, 0.11, -0.012);
    body.add(btn);
    this.hammer = new THREE.Group();
    this.hammer.position.set(0, 0.1, 0.008);
    const stick = part(new THREE.CylinderGeometry(0.0018, 0.0018, 0.024, 6), 'Metal', { outline: 0 });
    stick.position.y = 0.012;
    this.hammer.add(stick);
    const knob = part(new THREE.SphereGeometry(0.006, 12, 8), 'Accent', { outline: 1 });
    knob.position.y = 0.025;
    this.hammerMat = knob.material as StudioMaterial;
    this.hammerMat.uniforms.uSat.value = 0;
    this.hammer.add(knob);
    body.add(this.hammer);
    // ring arcs either side of the bells
    for (const k of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(0.04 + i * 0.02, 0.0028, 4, 16, Math.PI * 0.5).rotateZ(k > 0 ? -Math.PI / 4 : Math.PI * 0.75),
          new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, depthWrite: false }),
        );
        arc.position.set(k * 0.04, 0.1, 0);
        arc.visible = false;
        body.add(arc);
        this.ringArcs.push(arc);
      }
    }
    this.clockBody = body;
    this.piece(g, CLOCK.clone(), 'up', 0.05);
  }

  private buildWindow() {
    const g = new THREE.Group();
    g.position.copy(WINDOW);
    g.rotation.y = WINDOW_YAW;
    const inner = new THREE.Group();
    g.add(inner);
    const frame = part(new RoundedBoxGeometry(WIN_W + 0.018, WIN_H + 0.018, 0.014, 3, 0.009), 'Dark', { outline: 1.4 });
    inner.add(frame);
    this.winTex = canvasTexture(512, 392, (c, w, h) => this.drawWindow(c, w, h));
    const glass = part(new THREE.PlaneGeometry(WIN_W, WIN_H), 'Light', { map: this.winTex, outline: 0, cast: false });
    glass.position.z = 0.0075;
    inner.add(glass);
    this.winGroup = inner;
    this.piece(g, WINDOW.clone(), 'pop', 0.15);
  }

  private buildZees() {
    const z = new THREE.Shape();
    z.moveTo(0, 1);
    z.lineTo(0.8, 1);
    z.lineTo(0.8, 0.8);
    z.lineTo(0.3, 0.2);
    z.lineTo(0.8, 0.2);
    z.lineTo(0.8, 0);
    z.lineTo(0, 0);
    z.lineTo(0, 0.2);
    z.lineTo(0.5, 0.8);
    z.lineTo(0, 0.8);
    z.closePath();
    const geo = new THREE.ExtrudeGeometry(z, { depth: 0.24, bevelEnabled: false }).translate(-0.4, -0.5, -0.12).scale(0.045, 0.045, 0.045);
    geo.computeVertexNormals();
    for (let i = 0; i < MAX_Z; i++) {
      const m = part(geo, 'Dark', { outline: 1.2, cast: false });
      m.visible = false;
      this.dynamic.add(m);
      this.zees.push({ obj: m, t: 0, life: 2.2, sway: 0, on: false });
    }
  }

  private drawWindow(g: CanvasRenderingContext2D, w: number, h: number) {
    g.fillStyle = '#f6f5f1';
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    // title bar
    g.fillStyle = '#dcdbd7';
    g.fillRect(0, 0, w, 50);
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.font = `700 24px ${MONO}`;
    g.fillText(this.plan > 0.5 ? 'STUDY PLAN' : 'STUDY TIMER', 22, 27);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#a9a8a4';
      g.beginPath();
      g.arc(w - 26 - i * 28, 25, 8, 0, Math.PI * 2);
      g.fill();
    }
    const up = this.ringing || (this.phase === 'snoozed' && this.remaining <= 0);
    const secs = Math.max(0, Math.ceil(this.remaining * 25 * 60 - 0.001));
    const text = `${pad(Math.floor(secs / 60))}:${pad(secs % 60)}`;
    g.textAlign = 'center';
    if (this.plan < 0.5) {
      g.fillStyle = up ? ORANGE : INK;
      g.font = `700 132px ${MONO}`;
      g.fillText(text, w / 2, 168);
      if (up) {
        g.font = `700 34px ${MONO}`;
        g.fillText("TIME'S UP", w / 2, 270);
      } else {
        // progress bar
        g.fillStyle = '#d6d5d1';
        g.fillRect(48, 262, w - 96, 14);
        g.fillStyle = INK;
        g.fillRect(48, 262, (w - 96) * this.remaining, 14);
      }
      // quick actions
      for (let i = 0; i < 4; i++) {
        const x = w / 2 - 105 + i * 70;
        g.strokeStyle = '#8d8d8d';
        g.lineWidth = 4;
        g.strokeRect(x - 22, 312, 44, 44);
      }
      g.fillStyle = '#8d8d8d';
      g.font = `700 26px ${MONO}`;
      ['A', '{}', '♪', '@'].forEach((c, i) => g.fillText(c, w / 2 - 105 + i * 70, 335));
    } else {
      // the plan: three rows ticked off as he types
      g.textAlign = 'left';
      this.planRows.forEach((r, i) => {
        const y = 102 + i * 82;
        g.strokeStyle = INK;
        g.lineWidth = 5;
        g.strokeRect(36, y - 26, 52, 52);
        if (r.done) {
          g.strokeStyle = ORANGE;
          g.lineWidth = 10;
          g.beginPath();
          g.moveTo(44, y);
          g.lineTo(58, y + 16);
          g.lineTo(86, y - 22);
          g.stroke();
        }
        g.fillStyle = r.done ? '#8d8d8d' : INK;
        g.font = `700 44px ${MONO}`;
        g.fillText(r.label, 112, y + 2);
        if (r.done) g.fillRect(112, y + 2, g.measureText(r.label).width, 5);
      });
      g.fillStyle = '#8d8d8d';
      g.font = `600 22px ${MONO}`;
      g.fillText('made on this computer', 36, h - 34);
    }
  }

  protected reset(s: Studio) {
    this.s = s;
    this.phase = 'study';
    this.t = 0;
    this.cycle = 0;
    this.remaining = 1;
    this.plan = 0;
    this.ringing = false;
    this.loud = 1;
    this.drowse = 0;
    this.typing = 1;
    this.typeSpeed = 1;
    this.jerk = 0;
    this.squash = 0;
    this.shake = 0;
    this.lastFace = '';
    this.glanced = false;
    this.winDirty = true;
    for (const r of this.planRows) r.done = false;
    for (const z of this.zees) {
      z.on = false;
      z.obj.visible = false;
    }
  }

  /** set his expression; clips call this too */
  face(name: string) {
    if (name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor!.express(name);
  }

  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
    this.winDirty = true;
    const s = this.s;
    if (p === 'ring') {
      this.ringing = true;
      this.ringBeat = 0;
      s.engine.cam.kick(0.8 * this.loud);
      s.letters?.bounce(0.9 * this.loud, false, 0.5);
      this.popZees();
    }
    if (p === 'cram') {
      for (const r of this.planRows) r.done = false;
      this.glanced = false;
    }
    if (p === 'study') this.remaining = 1;
  }

  /** his hand comes down on the clock; snooze means it will ring again */
  slap(snooze = false) {
    this.ringing = false;
    this.squash = 1;
    this.winDirty = true;
    this.s.engine.cam.kick(0.35);
    this.s.letters?.bounce(0.3, false, 0.85);
    if (snooze) this.go('snoozed');
  }

  private popZees() {
    for (const z of this.zees) if (z.on) z.t = Math.max(z.t, z.life - 0.15);
  }

  private spawnZee() {
    const z = this.zees.find((x) => !x.on);
    if (!z) return;
    z.on = true;
    z.t = 0;
    z.life = 2.1 + Math.random() * 0.4;
    z.sway = Math.random() * Math.PI * 2;
    z.obj.visible = true;
  }

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    const a = s.actor!;
    const now = s.engine.time;
    this.t += dt;

    if (s.reduced) {
      this.still(s);
      return;
    }
    if (this.stilled) {
      // reduced motion was switched off mid-visit: start the story over
      this.stilled = false;
      this.ringing = false;
      this.reset(s);
    }

    let pitch = 0.5;
    let drowse = 0;
    let typing = 1;
    let speed = 1;
    switch (this.phase) {
      case 'study':
        if (this.live) this.remaining -= dt / COUNTDOWN;
        if (this.t > STUDY_FOR) this.go('drowsy');
        break;
      case 'drowsy': {
        this.remaining -= dt / COUNTDOWN;
        const k = this.t / DROWSY_FOR;
        // he sinks, catches himself twice, sinks further
        drowse = 0.85 * smooth(k * 1.2) * (1 - 0.7 * env(this.t, 1.15, 1.22, 1.4, 1.7) - 0.6 * env(this.t, 2.3, 2.37, 2.5, 2.8));
        if (this.t > 1.15 && this.t - dt <= 1.15) this.jerk = 1;
        if (this.t > 2.3 && this.t - dt <= 2.3) this.jerk = 0.8;
        typing = 1 - smooth(k * 1.4);
        pitch = 0.5 - 0.38 * smooth(k);
        if (this.t > DROWSY_FOR) this.go('asleep');
        break;
      }
      case 'asleep':
        this.remaining -= dt / COUNTDOWN;
        drowse = 0.85 + 0.15 * smooth(this.t / 0.6);
        typing = 0;
        pitch = 0.08;
        if (this.remaining <= 0) {
          this.remaining = 0;
          this.go('ring');
        }
        break;
      case 'ring':
        drowse = 1 - smooth(this.t / 0.12);
        typing = 0;
        pitch = 1.5;
        if (this.t > 0.08 && this.t - dt <= 0.08) a.play(this.cycle % 2 === 1 && this.loud === 1 ? SNOOZE_CLIP : JOLT_CLIP, { restart: true });
        if (!this.ringing && this.t > 0.5) this.go('cram');
        break;
      case 'snoozed':
        // straight back to sleep, hand still warm on the clock; then it goes again, harder
        drowse = smooth((this.t - 0.4) / 0.6);
        typing = 0;
        pitch = 0.1;
        if (this.t > 1.9) {
          this.loud = 1.7;
          this.go('ring');
        }
        break;
      case 'cram': {
        typing = 1;
        speed = 2.3;
        pitch = 1;
        // the plan arrives and gets ticked off, one row per burst of typing
        if (this.plan < 1 && this.t < 3.2) {
          this.plan = 1;
          this.winDirty = true;
          this.winPop = 1;
        }
        this.planRows.forEach((r, i) => {
          const at = 0.75 + i * 0.7;
          if (!r.done && this.t > at) {
            r.done = true;
            this.winDirty = true;
            s.letters?.bounce(0.2, false, 0.2 + 0.3 * i);
          }
        });
        if (this.t > 3.2) {
          // the window folds back to the timer, which refills round the record
          if (this.plan > 0) {
            this.plan = 0;
            this.winPop = 1;
          }
          this.winDirty = true;
          this.remaining = Math.min(1, this.remaining + dt / 0.6);
          if (this.remaining >= 1) {
            this.cycle++;
            this.loud = 1;
            this.go('study');
          }
        }
        break;
      }
    }
    if (this.phase !== 'cram' && this.plan > 0) this.plan = 0;
    this.drowse += (drowse - this.drowse) * Math.min(1, dt * 8);
    this.typing += (typing - this.typing) * Math.min(1, dt * 6);
    this.typeSpeed = speed;
    this.jerk = Math.max(0, this.jerk - dt * 3.5);
    d.motor = true;
    d.hold = 0;
    d.pitch = pitch;

    // Zs while he sleeps
    this.zT -= dt;
    if (this.drowse > 0.6 && !this.ringing && this.zT <= 0) {
      this.zT = 0.75;
      this.spawnZee();
    }
    a.socket('socket_crown', _w);
    for (const z of this.zees) {
      if (!z.on) continue;
      z.t += dt;
      const k = z.t / z.life;
      if (k >= 1) {
        z.on = false;
        z.obj.visible = false;
        continue;
      }
      z.obj.position.set(_w.x - 0.18 - 0.2 * k + Math.sin(z.sway + z.t * 2.2) * 0.025, _w.y - 0.1 + 0.2 * k, _w.z + 0.12);
      z.obj.rotation.set(0, 0.25, Math.sin(z.sway + z.t * 1.7) * 0.25);
      const sc = popIn(z.t, 0.4) * (0.7 + 0.6 * k) * (1 - smooth((k - 0.8) / 0.2)) * this.fade;
      z.obj.scale.setScalar(Math.max(0.0001, sc));
    }

    // the countdown round the record
    const left = Math.ceil(clamp01(this.remaining) * TICKS);
    this.ticks.count = left;
    this.ticks.visible = this.fade > 0.01;

    // the alarm clock: hands race while he sleeps; when it rings it rattles and walks
    const mins = (1 - this.remaining) * 25;
    this.minHand.rotation.z = -(mins / 60) * Math.PI * 2;
    this.hourHand.rotation.z = -0.9 - (mins / 720) * Math.PI * 2;
    this.squash = Math.max(0, this.squash - dt * 4);
    const r = this.ringing ? this.loud : 0;
    this.hammer.rotation.z = r ? Math.sin(now * 70) * 0.5 : 0;
    this.hammerMat.uniforms.uSat.value = r ? 1 : 0;
    this.clockBody.position.set(Math.sin(now * 53) * 0.002 * r, Math.abs(Math.sin(now * 31)) * 0.006 * r, Math.sin(now * 47) * 0.0015 * r);
    this.clockBody.rotation.set(0, 0, Math.sin(now * 41) * 0.07 * r);
    this.clockBody.scale.set(1 + 0.12 * this.squash, 1 - 0.22 * this.squash, 1 + 0.12 * this.squash);
    this.ringArcs.forEach((arc, i) => {
      const k = (now * 3.4 + (i % 2) * 0.5) % 1;
      arc.visible = r > 0;
      arc.scale.setScalar((0.8 + 0.4 * k) * (0.9 + 0.2 * r) * this.fade);
      (arc.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    });
    if (this.ringing) {
      this.ringBeat -= dt;
      if (this.ringBeat <= 0) {
        this.ringBeat = 0.42;
        s.letters?.bounce(0.25 * this.loud, false, Math.random());
      }
    }

    // the window: shakes when time is up, redrawn a few times a second
    this.shake = this.ringing ? 1 : Math.max(0, this.shake - dt * 4);
    this.winGroup.position.set(Math.sin(now * 61) * 0.004 * this.shake, Math.sin(now * 43) * 0.003 * this.shake, 0);
    this.winGroup.rotation.z = Math.sin(now * 37) * 0.02 * this.shake;
    this.winPop = Math.max(0, this.winPop - dt * 5);
    this.winGroup.scale.setScalar(1 + 0.05 * Math.sin(Math.PI * this.winPop));
    this.winT += dt;
    if ((this.winDirty || this.phase === 'study' || this.phase === 'drowsy' || this.phase === 'asleep') && this.winT > 0.08) {
      this.winT = 0;
      this.winDirty = false;
      const c = this.winTex.image as HTMLCanvasElement;
      this.drawWindow(c.getContext('2d')!, c.width, c.height);
      this.winTex.needsUpdate = true;
    }

    // keys go down under his fingers
    this.pressT -= dt;
    if (this.pressT <= 0) {
      this.pressT = (0.09 + Math.random() * 0.07) / this.typeSpeed;
      this.pressed = this.typing * (1 - this.drowse) > 0.4 ? Math.floor(Math.random() * (this.keyPos.length - 1)) : -1;
      this.writeKeys();
    }

    this.direct(s);
  }

  /** reduced motion: the moment the alarm goes, Zs still in the air */
  private still(s: Studio) {
    this.stilled = true;
    const d = s.deck!;
    d.motor = false;
    this.remaining = 0;
    this.ticks.count = 0;
    this.drowse = 0;
    this.typing = 0;
    this.hammer.rotation.z = 0.4;
    this.hammerMat.uniforms.uSat.value = 1;
    this.ringArcs.forEach((arc, i) => {
      arc.visible = true;
      arc.scale.setScalar(0.9 + 0.2 * (i % 2));
      (arc.material as THREE.MeshBasicMaterial).opacity = 0.9;
    });
    if (!this.ringing) {
      this.ringing = true;
      const c = this.winTex.image as HTMLCanvasElement;
      this.drawWindow(c.getContext('2d')!, c.width, c.height);
      this.winTex.needsUpdate = true;
    }
    const a = s.actor!;
    a.socket('socket_crown', _w);
    this.zees.forEach((z, i) => {
      const show = i < 2;
      z.obj.visible = show;
      if (!show) return;
      z.obj.position.set(_w.x - 0.22 - 0.1 * i, _w.y - 0.06 + 0.1 * i, _w.z + 0.12);
      z.obj.rotation.set(0, 0.25, 0.15 - 0.3 * i);
      z.obj.scale.setScalar(0.8 + 0.3 * i);
    });
    a.lookAt(this.clockWorld, 2, 0.5, 0.8);
    this.face('surprised');
  }

  private direct(s: Studio) {
    const a = s.actor!;
    const c = a.current;
    if (c === JOLT_CLIP || c === SNOOZE_CLIP) return;
    let face = 'content';
    switch (this.phase) {
      case 'study':
        a.lookAt(this.windowWorld, 2, 0.3, 0.6);
        face = 'focus';
        break;
      case 'drowsy':
      case 'asleep':
      case 'snoozed':
        face = this.drowse > 0.5 ? 'sleepy' : 'focus';
        a.lookAt(this.keysWorld, 2, 0.3, 0.4);
        break;
      case 'cram':
        if (!this.glanced && this.t > 1.35) {
          this.glanced = true;
          a.lookAt(s.visitor, 6, 0.7, 1);
        }
        face = this.t > 1.35 && this.t < 2.1 ? 'deadpan' : 'determined';
        if (this.t < 1.3 || this.t > 2.1) a.lookAt(this.windowWorld, 3, 0.3, 0.85);
        break;
      default:
        break;
    }
    this.face(face);
  }
}

export const studyDesk = new StudyDesk();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _h = new THREE.Vector3();
const _h2 = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

const FINGER = v3(0.15, -0.35, 0.92);
const FINGER_L = v3(-0.15, -0.35, 0.92);

function studyStance(p: Pose, a: Actor) {
  const d = studyDesk.drowse;
  const j = studyDesk.jerk;
  p.eyeLead = 0.8;
  // dozing: he slumps and his head lolls to one side, so you still see him sleep
  p.add('spine', 7 + 7 * d, 0, 2 * d);
  p.add('chest', 5 + 5 * d, 0, 0);
  p.add('neck', -4 + 4 * d - 7 * j, 0, 5 * d);
  p.add('head', -1 + 6 * d - 11 * j, 3 * d, 12 * d);
  p.addPair('shoulder', 0, 0, -2 - 3 * d);
  // fingers on the keys: taps while he types, still while he sleeps
  const tap = studyDesk.typing * (1 - d);
  const f = studyDesk.typeSpeed;
  const t = a.time;
  _h.copy(KEYS_R);
  _h.x += Math.sin(t * 2.7 * f) * 0.016 * tap;
  _h.y += Math.abs(Math.sin(t * 13 * f)) * 0.008 * tap;
  placeHand(p, a, 'R', _h, FINGER, DOWN, pole(a, -0.8, 0.45, -0.75), 1, 0.014);
  _h2.copy(KEYS_L);
  _h2.x += Math.sin(t * 3.1 * f + 1) * 0.016 * tap;
  _h2.y += Math.abs(Math.sin(t * 13 * f + 1.6)) * 0.008 * tap;
  placeHand(p, a, 'L', _h2, FINGER_L, DOWN, pole(a, 0.8, 0.45, -0.75), 1, 0.014);
  p.grip('R', 0.3, 0.35, 0.15);
  p.grip('L', 0.3, 0.35, 0.15);
  // the cram: a little bounce in the shoulders
  p.add('chest', 0, Math.sin(t * 6) * 2 * (f > 1 ? 1 : 0), 0);
  p.setFace('closed', 0.9 * d);
}

const ABOVE_CLOCK = v3(CLOCK.x - 0.01, 0.62, CLOCK.z - 0.01);
const CLOCK_TOP = v3(CLOCK.x - 0.006, 0.556, CLOCK.z - 0.004);
const FLAIL_R = v3(-0.17, 0.6, -0.36);
const FLAIL_L = v3(0.2, 0.62, -0.34);
const SLAP_AT = 0.66;

const JOLT_CLIP: Clip = {
  name: 'study.jolt',
  duration: 1.7,
  fadeIn: 0.05,
  fadeOut: 0.4,
  secondary: 0.7,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      studyDesk.face('surprised');
      a.blink(true);
      a.lookAt((a.ctx as Studio).visitor, 7, 0.25, 1);
    }
    if (at(0.26)) a.lookAt(studyDesk.clockWorld, 7, 0.6, 1);
    if (at(SLAP_AT)) studyDesk.slap(false);
    if (at(0.95)) {
      a.lookAt(studyDesk.windowWorld, 6, 0.6, 0.9);
      studyDesk.face('determined');
    }
  },
  pose(t, p, w, a) {
    // the jolt: head snaps back, shoulders up, a little hop off the stool
    const st = env(t, 0, 0.05, 0.3, 0.6);
    p.add('head', -13 * st, 0, 0, w);
    p.add('neck', -6 * st, 0, 0, w);
    p.add('chest', -5 * st, 0, 0, w);
    p.addPair('shoulder', 0, 0, 9 * st, w);
    p.root.y += 0.035 * hop(t / 0.32) * w;
    p.setFace('wide', 0.95 * st, w);
    p.setFace('browUp', 0.9 * st, w);
    p.setFace('o', 0.7 * env(t, 0.02, 0.08, 0.3, 0.5), w);
    // hands fly up off the keys; the left comes down on the clock; both go back to typing
    const fl = env(t, 0, 0.1, 0.24, 0.46);
    _h.lerpVectors(KEYS_R, FLAIL_R, fl);
    placeHand(p, a, 'R', _h, v3(0.25, 0.4, 0.88), v3(0.3, -0.5, 0.8), pole(a, -0.8, 0.45, -0.75), w, 0.014);
    const a1 = smooth(t / 0.12);
    const a2 = smooth((t - 0.28) / 0.26);
    const a3 = clamp01((t - 0.56) / (SLAP_AT - 0.56)) ** 2;
    const a4 = smooth((t - 0.95) / 0.3);
    _h2.lerpVectors(KEYS_L, FLAIL_L, a1).lerp(ABOVE_CLOCK, a2).lerp(CLOCK_TOP, a3).lerp(KEYS_L, a4);
    placeHand(p, a, 'L', _h2, FINGER_L, DOWN, pole(a, 0.8, 0.45, -0.75), w, 0.012);
    const flat = env(t, 0.5, SLAP_AT, 0.85, 1.0);
    p.grip('L', 0.1 + 0.2 * (1 - flat), 0.1, 0.1, w);
    // leaning over to the clock
    const lean = env(t, 0.35, 0.6, 0.85, 1.2);
    p.add('spine', 2 * lean, -6 * lean, -3 * lean, w);
    p.root.x += 0.02 * lean * w;
  },
};

/** half awake: a lazy slap on the snooze, and straight back to sleep */
const SNOOZE_CLIP: Clip = {
  name: 'study.snooze',
  duration: 1.5,
  fadeIn: 0.08,
  fadeOut: 0.5,
  secondary: 0.5,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      studyDesk.face('sleepy');
      a.lookAt(studyDesk.clockWorld, 6, 0.8, 0.6);
    }
    if (at(0.62)) studyDesk.slap(true);
  },
  pose(t, p, w, a) {
    const st = env(t, 0, 0.1, 0.25, 0.5);
    p.add('head', -5 * st, 0, 0, w);
    p.addPair('shoulder', 0, 0, 3 * st, w);
    p.setFace('closed', 0.45 + 0.4 * smooth((t - 0.8) / 0.4), w);
    p.setFace('browUp', 0.3 * st, w);
    const a2 = smooth((t - 0.1) / 0.35);
    const a3 = clamp01((t - 0.5) / 0.12) ** 2;
    const a4 = smooth((t - 0.85) / 0.4);
    _h2.lerpVectors(KEYS_L, ABOVE_CLOCK, a2).lerp(CLOCK_TOP, a3).lerp(KEYS_L, a4);
    placeHand(p, a, 'L', _h2, FINGER_L, DOWN, pole(a, 0.8, 0.45, -0.75), w, 0.012);
    const lean = env(t, 0.2, 0.5, 0.8, 1.2);
    p.add('spine', 2 * lean, -6 * lean, -3 * lean, w);
    p.root.x += 0.02 * lean * w;
  },
};

export const STUDY_CLIPS: Record<string, Clip> = { jolt: JOLT_CLIP, snooze: SNOOZE_CLIP };

export function studyEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = 0.5;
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
  s.letters!.show('STUDY PET', instant ? { instant: true } : { from: 'left', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => studyStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('focus');
}

export function studyExit(s: Studio) {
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
