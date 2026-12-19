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
 * Track A1, Karbon Digital: the turntable becomes a document factory.
 *
 * A feeder rolls each page onto the record, which now turns slowly as a
 * conveyor. The tonearm hovers with a scan bar on its head; as a page passes
 * under the orange beam the lines that matter light up, lift off and gather
 * over the spindle. The rest of the page is played into the label, the
 * fragments fold into one answer card, and it pops out to John, who catches
 * it, reads it and files it. Every third page jams: the page buckles, the
 * record stalls, the gauge drops. He looks at it, looks at you, knocks twice
 * on the scan bar, and it carries on. The feeder's gauge reads 85, his
 * accuracy figure (up from 60, marked on the dial), for whoever looks.
 */

const LABEL: LabelSpec = { title: 'KARBON', side: 'TRACK 02 · A1', color: '#ff681c', ink: '#0b0b0b' };

const HOVER_LIFT = 0.075; // tonearm lift while scanning (rad)
const GROOVE = 0.292; // radius the scan bar's outer end sits over
const PITCH = 0.25; // conveyor speed, x 33 1/3
const PAGE = { w: 0.15, l: 0.19, r: 0.205 };
const LAND = 2.92; // world angle where pages land (rad, just behind 9 o'clock)
const FEED_T = 0.8;
const LINE_F = [0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8];
const LINE_LEN = [0.86, 0.72, 0.9, 0.64, 0.82, 0.78, 0.55, 0.7];
const RELEVANT = [1, 3, 4];
const JAM_AT = 0.42; // fraction of the page under the beam when it jams
const FEEDER = v3(-0.615, 0.403, -0.03);
const SLOPE = 0.375; // input tray angle
const PILE = v3(0.165, 0.4045, -0.255);
const GATHER = v3(-0.16, 0.6, 0.01);
const REST_R = v3(-0.215, 0.404, -0.335);
const REST_L = v3(0.115, 0.404, -0.285);
const CATCH_AT = 0.75;
const RELEASE_AT = 2.4;
const BAR_LEN = 0.185;
const RECORD_TOP = 0.4545;

export const KARBON_WIDE: CameraPose = {
  target: [-0.07, 0.55, -0.06],
  az: 16,
  el: 19,
  fov: 28,
  fit: [1.67, 1.27],
  frac: [0.55, 0.8],
  // right far enough that the longest dates and outcomes clear the deck at laptop widths
  shift: [0.39, 0.043],
  // on a wide screen the column of words stops growing: the deck comes back towards it
  panelEdge: -0.196,
};
export const KARBON_COMPACT: CameraPose = {
  target: [-0.08, 0.54, -0.06],
  az: 8,
  el: 25,
  fov: 28,
  fit: [1.45, 1.0],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

function drawPage(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f7f6f2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#161616';
  g.fillRect(w * 0.1, h * 0.08, w * 0.5, h * 0.05);
  g.fillStyle = '#9b9b9b';
  g.fillRect(w * 0.1, h * 0.15, w * 0.3, h * 0.018);
  LINE_F.forEach((f, i) => {
    g.fillStyle = '#8a8a8a';
    g.fillRect(w * 0.1, h * f - h * 0.014, w * 0.8 * LINE_LEN[i], h * 0.028);
  });
}

function drawCard(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#0b0b0b';
  g.font = '700 25px "IBM Plex Mono", ui-monospace, monospace';
  g.fillText('ANSWER', w * 0.11, h * 0.16);
  g.fillStyle = '#ff681c';
  g.fillRect(w * 0.11, h * 0.25, w * 0.78, h * 0.075);
  g.fillStyle = '#9a9a9a';
  for (let i = 0; i < 3; i++) g.fillRect(w * 0.11, h * (0.42 + i * 0.1), w * (0.78 - i * 0.16), h * 0.035);
  g.strokeStyle = '#0b0b0b';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w * 0.62, h * 0.82);
  g.lineTo(w * 0.7, h * 0.89);
  g.lineTo(w * 0.86, h * 0.72);
  g.stroke();
}

/** dial: 0..100 over 270°, a grey mark where it started (60), the needle on top */
function drawGauge(g: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w / 2;
  const cy = h / 2;
  g.fillStyle = '#151517';
  g.beginPath();
  g.arc(cx, cy, w / 2, 0, Math.PI * 2);
  g.fill();
  const at = (v: number) => (225 - 270 * v) * (Math.PI / 180);
  for (let i = 0; i <= 20; i++) {
    const a = at(i / 20);
    const major = i % 5 === 0;
    const r1 = w * 0.43;
    const r2 = w * (major ? 0.33 : 0.38);
    g.strokeStyle = major ? '#f3f2ee' : '#8d8d8d';
    g.lineWidth = major ? 6 : 3;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r1, cy - Math.sin(a) * r1);
    g.lineTo(cx + Math.cos(a) * r2, cy - Math.sin(a) * r2);
    g.stroke();
  }
  // where it started
  const a60 = at(0.6);
  g.strokeStyle = '#6a6a6a';
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(cx + Math.cos(a60) * w * 0.2, cy - Math.sin(a60) * w * 0.2);
  g.lineTo(cx + Math.cos(a60) * w * 0.3, cy - Math.sin(a60) * w * 0.3);
  g.stroke();
  g.fillStyle = '#f3f2ee';
  g.font = '600 46px "IBM Plex Mono", ui-monospace, monospace';
  g.textAlign = 'center';
  g.fillText('85', cx, cy + h * 0.33);
  g.fillStyle = '#8d8d8d';
  g.font = '500 17px "IBM Plex Mono", ui-monospace, monospace';
  g.fillText('ACC %', cx, cy + h * 0.15);
}

type PagePhase = 'none' | 'feed' | 'ride' | 'drain';
type FragPhase = 'idle' | 'lit' | 'fly' | 'hover' | 'merge' | 'gone';
type CardPhase = 'none' | 'pop' | 'fly' | 'held' | 'drop';

interface Frag {
  mesh: THREE.Mesh;
  line: number;
  phase: FragPhase;
  t: number;
  from: THREE.Vector3;
  slot: number;
  yaw0: number;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const UP = v3(0, 1, 0);
const Z_AXIS = v3(0, 0, 1);

class Factory extends Set {
  private s!: Studio;
  // static pieces
  private rollers: THREE.Mesh[] = [];
  private stack: THREE.Mesh[] = [];
  private needle!: THREE.Object3D;
  private lights: StudioMaterial[] = [];
  private bar!: THREE.Group;
  private barRollers: THREE.Mesh[] = [];
  private barLight!: StudioMaterial;
  private beam!: THREE.Mesh;
  private beamLine!: THREE.Mesh;
  // moving parts
  private page!: THREE.Mesh;
  private pageRest!: Float32Array;
  private bent = false;
  private frags: Frag[] = [];
  private card!: THREE.Group;
  private pile: THREE.Object3D[] = [];
  private cardTemplate!: THREE.Group;

  // state
  pagePhase: PagePhase = 'none';
  private pageT = 0;
  private pageLocal = 0; // record angle the page rides at
  private pageR = PAGE.r;
  private pageSpin = 0;
  private pageCount = 0;
  private jamCycle = false;
  jammed = false;
  private jamTaps = 0;
  private buckle = 0;
  private buckleTarget = 0;
  private hop = 0;
  private hopV = 0;
  private shake = 0;
  cardPhase: CardPhase = 'none';
  private cardT = 0;
  private cardFrom = new THREE.Vector3();
  private catchTrack: { t: number } | null = null;
  private gauge = 0.85;
  private gaugeV = 0;
  private feedCooldown = 0.35;
  private glanceT = 6;
  readonly beamWorld = new THREE.Vector3();
  readonly pageWorld = new THREE.Vector3();
  readonly cardWorld = new THREE.Vector3();
  private beamAngle = 0;
  private beamR = GROOVE;

  protected build(s: Studio) {
    this.s = s;
    this.buildFeeder();
    this.buildBar();
    this.buildMoving();
  }

  private buildFeeder() {
    const g = new THREE.Group();
    const rb = (w: number, h: number, d: number, r = 0.01) => new RoundedBoxGeometry(w, h, d, 3, r);
    const X = FEEDER.x;
    const Z = FEEDER.z;
    const body = part(rb(0.2, 0.072, 0.22, 0.016), 'Plastic', { outline: 1.5 });
    body.position.set(X, 0.403 + 0.036, Z);
    g.add(body);
    const foot = part(rb(0.205, 0.012, 0.225, 0.005), 'Dark', { outline: 0 });
    foot.position.set(X, 0.409, Z);
    g.add(foot);
    // wedge under the tray, so it doesn't float
    const wedge = part(rb(0.17, 0.06, 0.2, 0.012), 'Plastic', { outline: 1.2 });
    wedge.position.set(X - 0.012, 0.462, Z);
    wedge.rotation.z = -SLOPE * 0.55;
    g.add(wedge);
    // the slanted input tray, high end away from the record
    const tray = new THREE.Group();
    tray.position.set(X + 0.01, 0.5, Z);
    tray.rotation.z = -SLOPE;
    g.add(tray);
    const plate = part(rb(0.2, 0.008, 0.214, 0.004), 'Dark');
    tray.add(plate);
    for (const z of [-0.104, 0.104]) {
      const rail = part(rb(0.19, 0.022, 0.008, 0.003), 'Plastic');
      rail.position.set(0, 0.012, z);
      tray.add(rail);
    }
    const sheet = new THREE.BoxGeometry(PAGE.w, 0.0028, PAGE.l);
    for (let i = 0; i < 7; i++) {
      const p = part(sheet, 'Paper', { outline: i === 6 ? 1 : 0, cast: i === 6 });
      p.position.set(0.004 * (i % 2) - 0.012, 0.006 + i * 0.0034, ((i * 5) % 3) * 0.0015);
      p.rotation.y = (i - 3) * 0.012;
      tray.add(p);
      this.stack.push(p);
    }
    // pinch rollers at the mouth
    for (const y of [0.4745, 0.4555]) {
      const r = part(new THREE.CylinderGeometry(0.0085, 0.0085, 0.2, 18).rotateX(Math.PI / 2), 'Rubber', { outline: 0 });
      r.position.set(X + 0.098, y, Z);
      g.add(r);
      this.rollers.push(r);
    }
    for (const z of [-0.106, 0.106]) {
      const cheek = part(rb(0.03, 0.05, 0.012, 0.004), 'Dark', { outline: 0 });
      cheek.position.set(X + 0.098, 0.466, Z + z);
      g.add(cheek);
    }
    // front face: gauge and status lights
    const FZ = Z + 0.111;
    const bezel = part(new THREE.CylinderGeometry(0.029, 0.029, 0.008, 32).rotateX(Math.PI / 2), 'Chrome', { outline: 1 });
    bezel.position.set(X - 0.045, 0.441, FZ);
    g.add(bezel);
    const face = part(new THREE.CircleGeometry(0.025, 40), 'Paper', { map: canvasTexture(256, 256, drawGauge), outline: 0, cast: false });
    face.position.set(X - 0.045, 0.441, FZ + 0.0042);
    g.add(face);
    const needlePivot = new THREE.Group();
    needlePivot.position.set(X - 0.045, 0.441, FZ + 0.0052);
    const needle = part(new THREE.BoxGeometry(0.0026, 0.02, 0.0012).translate(0, 0.008, 0), 'Accent', { outline: 0, cast: false });
    needlePivot.add(needle);
    const hub = part(new THREE.CylinderGeometry(0.003, 0.003, 0.002, 12).rotateX(Math.PI / 2), 'Dark', { outline: 0, cast: false });
    needlePivot.add(hub);
    g.add(needlePivot);
    this.needle = needlePivot;
    for (let i = 0; i < 3; i++) {
      const l = part(new THREE.SphereGeometry(0.0055, 14, 10), 'Light', { outline: 0, cast: false });
      l.position.set(X + 0.02 + i * 0.024, 0.45, FZ + 0.001);
      g.add(l);
      this.lights.push(l.material as StudioMaterial);
    }
    this.piece(g, FEEDER.clone(), 'up');
  }

  private buildBar() {
    const g = new THREE.Group();
    const body = part(new RoundedBoxGeometry(BAR_LEN, 0.02, 0.036, 3, 0.007), 'Dark', { outline: 1.3 });
    g.add(body);
    const cap = part(new RoundedBoxGeometry(0.03, 0.026, 0.04, 2, 0.006), 'Plastic', { outline: 1 });
    cap.position.set(BAR_LEN / 2 - 0.012, 0.004, 0);
    g.add(cap);
    const emitter = part(new THREE.BoxGeometry(BAR_LEN - 0.03, 0.003, 0.006), 'Accent', { outline: 0, cast: false });
    emitter.position.set(-0.008, -0.011, 0);
    (emitter.material as StudioMaterial).uniforms.uEmissive.value = 0.85;
    g.add(emitter);
    for (const z of [-0.021, 0.021]) {
      const r = part(new THREE.CylinderGeometry(0.0065, 0.0065, BAR_LEN - 0.035, 14).rotateZ(Math.PI / 2), 'Rubber', { outline: 0 });
      r.position.set(-0.01, -0.012, z);
      g.add(r);
      this.barRollers.push(r);
    }
    const light = part(new THREE.SphereGeometry(0.0052, 12, 8), 'Light', { outline: 0, cast: false });
    light.position.set(BAR_LEN / 2 - 0.012, 0.018, 0);
    g.add(light);
    this.barLight = light.material as StudioMaterial;
    // the beam: a sheet of light from the emitter to the record, and its line on the vinyl
    this.beam = new THREE.Mesh(
      new THREE.PlaneGeometry(BAR_LEN - 0.03, 1),
      new THREE.MeshBasicMaterial({ color: '#ff7a2e', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.beam.position.x = -0.008;
    g.add(this.beam);
    this.beamLine = new THREE.Mesh(new THREE.PlaneGeometry(BAR_LEN - 0.02, 0.0055).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff681c' }));
    this.beamLine.position.x = -0.008;
    g.add(this.beamLine);
    // built around its own origin: stand it at the base so piece() keeps it there
    const base = v3(0.08, 0.48, -0.14);
    g.position.copy(base);
    this.bar = this.piece(g, base, 'pop', 0.12);
  }

  private buildMoving() {
    // the page: subdivided so it can buckle; the texture's top is the leading edge
    const geo = new THREE.PlaneGeometry(PAGE.w, PAGE.l, 10, 18).rotateX(-Math.PI / 2).rotateY(Math.PI);
    this.pageRest = (geo.getAttribute('position').array as Float32Array).slice();
    this.page = part(geo, 'Paper', { map: canvasTexture(256, 320, drawPage), outline: 1.1 });
    (this.page.material as StudioMaterial).side = THREE.DoubleSide;
    this.page.visible = false;
    this.dynamic.add(this.page);
    for (let i = 0; i < RELEVANT.length; i++) {
      const line = RELEVANT[i];
      const len = 0.8 * LINE_LEN[line] * PAGE.w;
      const m = part(new RoundedBoxGeometry(len, 0.004, 0.0085, 1, 0.0018), 'Accent', { outline: 0 });
      (m.material as StudioMaterial).uniforms.uEmissive.value = 0.35;
      m.visible = false;
      this.dynamic.add(m);
      this.frags.push({ mesh: m, line, phase: 'idle', t: 0, from: new THREE.Vector3(), slot: i, yaw0: 0 });
    }
    // the answer card: a plain body and a printed face
    const card = new THREE.Group();
    const body = part(new THREE.BoxGeometry(0.084, 0.11, 0.0024), 'Paper', { outline: 1.2 });
    card.add(body);
    const face = part(new THREE.PlaneGeometry(0.08, 0.106), 'Paper', { map: canvasTexture(256, 340, drawCard), outline: 0, cast: false });
    face.position.z = 0.0013;
    card.add(face);
    this.cardTemplate = card;
    this.card = card.clone();
    this.card.visible = false;
    this.dynamic.add(this.card);
  }

  protected reset(s: Studio) {
    this.s = s;
    this.pagePhase = 'none';
    this.page.visible = false;
    this.cardPhase = 'none';
    this.card.visible = false;
    this.catchTrack = null;
    this.jammed = false;
    this.jamTaps = 0;
    this.buckle = this.buckleTarget = 0;
    this.feedCooldown = 0.35;
    this.pageCount = 0;
    this.gauge = 0.85;
    this.gaugeV = 0;
    for (const f of this.frags) {
      f.phase = 'idle';
      f.mesh.visible = false;
    }
    for (const c of this.pile) c.removeFromParent();
    this.pile = [];
    // a couple of answers already filed: work in progress, not a fresh demo
    for (let i = 0; i < 2; i++) this.addToPile();
  }

  private addToPile() {
    const c = this.cardTemplate.clone();
    const n = this.pile.length;
    c.position.set(PILE.x + Math.sin(n * 2.1) * 0.006, PILE.y + 0.0013 + n * 0.0026, PILE.z + Math.cos(n * 1.7) * 0.005);
    c.rotation.set(-Math.PI / 2, 0, 0.35 + Math.sin(n * 2.7) * 0.22);
    this.dynamic.add(c);
    this.pile.push(c);
    if (this.pile.length > 5) {
      this.pile.shift()!.removeFromParent();
      this.pile.forEach((p, i) => (p.position.y = PILE.y + 0.0013 + i * 0.0026));
    }
  }

  /** world point on top of the scan bar, near its outer end (where he knocks) */
  tapPoint(out: THREE.Vector3) {
    return out.set(BAR_LEN / 2 - 0.05, 0.012, 0).applyMatrix4(this.bar.matrixWorld);
  }

  /** a knock on the scan bar (from John's clip) */
  tap(n: number) {
    this.shake = 1;
    if (!this.jammed) return;
    this.jamTaps = n;
    if (n === 1) this.buckleTarget = 0.55;
    if (n >= 2) this.unjam();
  }

  private unjam() {
    const d = this.s.deck!;
    this.jammed = false;
    this.buckleTarget = 0;
    this.hopV = 0.22;
    d.hold = 0;
    d.motor = true;
    d.speed = d.rpm * PITCH * 2.2; // it lurches back into motion
    this.gaugeV = 2.2;
  }

  private jam() {
    const d = this.s.deck!;
    this.jammed = true;
    this.jamTaps = 0;
    this.buckleTarget = 1;
    d.motor = false;
    d.hold = 0.9;
    this.shake = 0.6;
    this.s.actor!.play(JAM_CLIP, { restart: true });
  }

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    const a = s.actor!;
    const fade = this.fade;
    const now = s.engine.time;
    this.shake = Math.max(0, this.shake - dt * 4);

    // --- the scan bar rides the hovering tonearm, across the page path ---
    const S = d.socket('socket_stylus', _v);
    this.beamAngle = d.angleOf(S);
    this.beamR = Math.max(0.2, Math.hypot(S.x + 0.16, S.z - 0.01));
    const ca = Math.cos(this.beamAngle);
    const sa = Math.sin(this.beamAngle);
    const rc = this.beamR - BAR_LEN / 2 + 0.012;
    const jit = (this.jammed ? 0.0012 : 0) + this.shake * 0.0025;
    this.bar.position.set(-0.16 + ca * rc + Math.sin(now * 71) * jit, S.y + 0.006 + Math.abs(Math.sin(now * 53)) * jit, 0.01 - sa * rc);
    this.bar.rotation.set(0, this.beamAngle, 0);
    const beamH = Math.max(0.002, this.bar.position.y - 0.012 - RECORD_TOP);
    this.beam.scale.y = beamH;
    this.beam.position.y = -0.012 - beamH / 2;
    this.beamLine.position.y = RECORD_TOP + 0.0028 - this.bar.position.y;
    const flicker = this.jammed ? (Math.sin(now * 37) > 0.1 ? 1 : 0.25) : 1;
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.3 * flicker;
    this.beamLine.visible = flicker > 0.5;
    this.beamWorld.set(-0.16 + ca * (this.beamR - 0.08), RECORD_TOP, 0.01 - sa * (this.beamR - 0.08));
    for (const r of this.barRollers) r.rotation.x += dt * (this.jammed ? 0 : d.speed * 9);
    const blink = this.jammed ? (Math.sin(now * 14) > 0 ? 1 : 0) : 1;
    this.barLight.uniforms.uColor.value.set(blink ? '#ff681c' : '#3a3a3a');

    // --- gauge: 85, sagging and trembling while jammed ---
    const gTarget = this.jammed ? 0.22 + Math.sin(now * 23) * 0.03 : 0.85;
    this.gaugeV += ((gTarget - this.gauge) * 60 - this.gaugeV * 9) * dt;
    this.gauge += this.gaugeV * dt;
    this.needle.rotation.z = ((135 - 270 * this.gauge) * Math.PI) / 180;
    this.lights.forEach((l, i) => {
      const on = i === 1 && (this.jammed ? blink : this.pagePhase === 'feed');
      l.uniforms.uColor.value.set(i === 0 ? '#f3f2ee' : on ? '#ff681c' : '#4a4a4d');
    });

    if (s.reduced) {
      this.still(s);
      return;
    }

    // --- page ---
    this.feedCooldown -= dt;
    const handsFree = this.cardPhase === 'none' || this.cardPhase === 'held' || this.cardPhase === 'drop';
    if (this.pagePhase === 'none' && this.feedCooldown <= 0 && this.live && handsFree && this.frags.every((f) => f.phase === 'idle' || f.phase === 'gone')) {
      this.pagePhase = 'feed';
      this.pageT = 0;
      this.pageCount++;
      this.jamCycle = this.pageCount % 3 === 2;
      for (const f of this.frags) {
        f.phase = 'idle';
        f.mesh.visible = false;
      }
      this.pageR = PAGE.r;
      this.pageSpin = 0;
    }
    this.pageT += dt;
    let rollerSpin = 0;
    const top = this.stack[this.stack.length - 1];
    if (this.pagePhase === 'feed') {
      const k = smooth(this.pageT / FEED_T);
      rollerSpin = 1;
      // stack top -> through the rollers -> flat on the record
      const p0 = top.getWorldPosition(_w);
      top.visible = false;
      const land = d.recordFixed(PAGE.r, LAND, _v);
      _p1.set(FEEDER.x + 0.12, 0.466, FEEDER.z);
      const u = 1 - k;
      this.page.position.set(
        u * u * p0.x + 2 * u * k * _p1.x + k * k * land.x,
        u * u * (p0.y + 0.002) + 2 * u * k * _p1.y + k * k * (land.y + 0.0012),
        u * u * p0.z + 2 * u * k * _p1.z + k * k * land.z,
      );
      _q.setFromEuler(_e.set(0, LAND, 0));
      _q2.setFromAxisAngle(Z_AXIS, -SLOPE * (1 - smooth((k - 0.25) / 0.6)));
      this.page.quaternion.copy(_q2.multiply(_q));
      this.page.scale.setScalar(fade);
      this.page.visible = true;
      if (this.pageT >= FEED_T) {
        this.pagePhase = 'ride';
        this.pageLocal = d.recordAngle(LAND);
        top.visible = true;
      }
    } else if (this.pagePhase === 'ride' || this.pagePhase === 'drain') {
      if (this.pagePhase === 'drain') {
        const k = clamp01(this.pageT / 1.05);
        const e = k * k * (3 - 2 * k);
        this.pageR = PAGE.r * (1 - e);
        this.pageSpin += dt * (1.5 + 9 * e);
        this.page.scale.setScalar(Math.max(0.02, 1 - 0.92 * e) * fade);
        if (k >= 1) {
          this.pagePhase = 'none';
          this.page.visible = false;
          d.labelColor.value = Math.max(d.labelColor.value, 0.75);
          this.tryMerge();
        }
      } else this.page.scale.setScalar(fade);
      const wa = d.worldAngle(this.pageLocal) - this.pageSpin;
      d.recordFixed(this.pageR, wa, this.page.position);
      this.page.position.y += 0.0012 + this.hop;
      this.page.rotation.set(0, wa, 0);
      // where the beam is on the page (page-local z; +l/2 is the leading edge)
      const u = wrap(wa - this.beamAngle) * this.pageR;
      if (this.pagePhase === 'ride') {
        for (const f of this.frags) {
          const z = (0.5 - LINE_F[f.line]) * PAGE.l;
          if (f.phase === 'idle' && u <= z) {
            f.phase = 'lit';
            f.t = 0;
          }
        }
        if (this.jamCycle && !this.jammed && this.jamTaps === 0 && u <= (0.5 - JAM_AT) * PAGE.l) this.jam();
        if (u < -PAGE.l / 2 - 0.05 && !this.jammed) {
          this.pagePhase = 'drain';
          this.pageT = 0;
        }
      }
    }
    if (this.page.visible) this.pageWorld.copy(this.page.position);
    for (const r of this.rollers) r.rotation.z -= dt * 24 * rollerSpin;

    // buckle: the jammed page folds up like an accordion, and pops flat when knocked
    this.buckle += (this.buckleTarget - this.buckle) * Math.min(1, dt * (this.buckleTarget > this.buckle ? 10 : 7));
    this.hopV -= dt * 3.4;
    this.hop = Math.max(0, this.hop + this.hopV * dt * 0.1);
    if (this.hop === 0 && this.hopV < 0) this.hopV = 0;
    if (this.page.visible) this.deform(this.buckle);

    // --- fragments: light up under the beam, lift off, gather over the spindle ---
    let hovering = 0;
    for (const f of this.frags) {
      f.t += dt;
      const m = f.mesh;
      if (f.phase === 'idle' || f.phase === 'gone') {
        m.visible = false;
        continue;
      }
      m.visible = true;
      if (f.phase === 'lit') {
        // sits on its line and sweeps on
        const z = (0.5 - LINE_F[f.line]) * PAGE.l;
        const xc = (0.5 - (0.1 + 0.4 * LINE_LEN[f.line])) * PAGE.w;
        m.position.set(xc, 0.0024, z).applyMatrix4(this.page.matrixWorld);
        m.quaternion.copy(this.page.quaternion);
        const sw = smooth(f.t / 0.14);
        m.scale.set(Math.max(0.01, sw) * fade, fade, fade);
        if (f.t > 0.26 && !this.jammed) {
          f.phase = 'fly';
          f.t = 0;
          f.from.copy(m.position);
          _e.setFromQuaternion(m.quaternion, 'YXZ');
          f.yaw0 = _e.y;
        }
      } else if (f.phase === 'fly' || f.phase === 'hover') {
        const slot = this.slot(f.slot, _w);
        if (f.phase === 'fly') {
          const k = smooth(f.t / 0.62);
          m.position.lerpVectors(f.from, slot, k);
          m.position.y += Math.sin(k * Math.PI) * 0.06;
          m.rotation.set(Math.sin(k * Math.PI) * 0.5, f.yaw0 + (this.slotYaw(f.slot) - f.yaw0) * k, Math.sin(k * Math.PI * 2) * 0.3);
          const st = 1 + Math.sin(k * Math.PI) * 0.25;
          m.scale.set(st * fade, fade / st, fade);
          if (k >= 1) {
            f.phase = 'hover';
            f.t = 0;
          }
        } else {
          hovering++;
          m.position.copy(slot);
          m.rotation.set(0, this.slotYaw(f.slot), 0);
          m.scale.setScalar(fade);
        }
      } else if (f.phase === 'merge') {
        // squash together, then the card takes their place
        const k = smooth(f.t / 0.22);
        this.slot(f.slot, _w);
        m.position.lerpVectors(_w, GATHER, k);
        m.scale.set((1 - 0.6 * k) * fade, (1 + 2 * k) * fade, fade);
        if (f.t >= 0.22) f.phase = 'gone';
      }
    }
    if (this.pagePhase === 'none' && hovering === this.frags.length) this.tryMerge();

    // --- the answer card ---
    this.cardT += dt;
    if (this.cardPhase === 'pop') {
      const k = popIn(this.cardT - 0.18, 0.32);
      this.card.visible = this.cardT > 0.18;
      this.card.position.copy(GATHER);
      this.card.position.y += 0.02 * k;
      this.card.rotation.set(-0.25, -0.6 + this.cardT * 2, 0);
      this.card.scale.setScalar(Math.max(0.01, k) * fade);
      if (this.cardT - 0.18 >= 0.32) {
        this.cardPhase = 'fly';
        this.cardT = 0;
        this.cardFrom.copy(this.card.position);
      }
    } else if (this.cardPhase === 'fly') {
      const k = clamp01(this.cardT / 0.42);
      const e = 1 - Math.pow(1 - k, 2);
      a.socket('socket_grip_L', _w);
      this.card.position.lerpVectors(this.cardFrom, _w, e);
      this.card.position.y += Math.sin(k * Math.PI) * 0.06;
      this.card.rotation.set(-0.25 - k * 0.6, 0.4 + k * 2.6, k * 0.4);
      this.card.scale.setScalar(fade);
      if (k >= 1) {
        this.cardPhase = 'held';
        this.cardT = 0;
        this.feedCooldown = 0.2;
      }
    } else if (this.cardPhase === 'held') {
      const tc = this.catchTrack?.t ?? 99;
      if (tc >= RELEASE_AT || a.current !== CATCH_CLIP) {
        this.cardPhase = 'drop';
        this.cardT = 0;
        this.cardFrom.copy(this.card.position);
      }
    } else if (this.cardPhase === 'drop') {
      const k = clamp01(this.cardT / 0.16);
      const y = PILE.y + 0.0013 + Math.min(this.pile.length, 5) * 0.0026;
      this.card.position.lerpVectors(this.cardFrom, _w.set(PILE.x, y, PILE.z), k * k);
      _q.setFromEuler(_e.set(-Math.PI / 2, 0, 0.4));
      this.card.quaternion.slerp(_q, k);
      if (k >= 1) {
        this.cardPhase = 'none';
        this.card.visible = false;
        this.addToPile();
      }
    }
    if (this.card.visible) this.cardWorld.copy(this.card.position);
    for (const c of this.pile) c.scale.setScalar(fade);

    this.direct(s, dt);
  }

  /** the card in his hand: placed after the pose so it sits in his fingers this frame */
  late(s: Studio) {
    if (this.cardPhase !== 'held') return;
    const a = s.actor!;
    const tc = this.catchTrack?.t ?? 0;
    a.socket('socket_grip_L', this.card.position);
    // turned between his eyes and yours while he reads, flat as it goes onto the pile
    a.socket('socket_face', _v).sub(this.card.position).normalize();
    _w.copy(s.engine.cam.camera.position).sub(this.card.position).normalize();
    _v.multiplyScalar(0.55).addScaledVector(_w, 0.45).normalize().add(this.card.position);
    _m.lookAt(_v, this.card.position, UP);
    _q.setFromRotationMatrix(_m);
    _q2.setFromEuler(_e.set(-Math.PI / 2, 0, 0.4));
    this.card.quaternion.copy(_q).slerp(_q2, smooth((tc - 1.95) / 0.35));
    // the catch squashes it a little
    const sq = Math.max(0, 1 - this.cardT / 0.12);
    this.card.scale.set((1 + 0.12 * sq) * this.fade, (1 - 0.12 * sq) * this.fade, this.fade);
    this.cardWorld.copy(this.card.position);
  }

  private slot(i: number, out: THREE.Vector3) {
    return out.set(GATHER.x, GATHER.y - 0.01 + i * 0.011 + Math.sin(this.time * 2.2 - i * 0.5) * 0.0025, GATHER.z);
  }

  private slotYaw(i: number) {
    // a neat stack that turns slowly as one, each strip lagging a touch behind the one below
    return this.time * 0.55 - i * 0.12;
  }

  private tryMerge() {
    if (this.cardPhase !== 'none') return;
    if (!this.frags.every((f) => f.phase === 'hover')) return;
    for (const f of this.frags) {
      f.phase = 'merge';
      f.t = 0;
    }
    this.cardPhase = 'pop';
    this.cardT = 0;
    this.card.visible = false;
    // he sees it coming and gets ready: the clip's catch lands when the card arrives
    this.catchTrack = this.s.actor!.play(CATCH_CLIP, { restart: true });
  }

  /** reduced motion: one held tableau instead of the loop */
  private still(s: Studio) {
    const d = s.deck!;
    d.motor = false;
    const wa = this.beamAngle + 0.02 / PAGE.r;
    d.recordFixed(PAGE.r, wa, this.page.position);
    this.page.position.y += 0.0012;
    this.page.rotation.set(0, wa, 0);
    this.page.visible = true;
    this.page.scale.setScalar(this.fade);
    this.deform(0);
    this.frags.forEach((f, i) => {
      f.mesh.visible = true;
      this.slot(i, f.mesh.position);
      f.mesh.rotation.set(0, i * 0.6, 0);
      f.mesh.scale.setScalar(this.fade);
    });
    this.card.visible = false;
    for (const c of this.pile) c.scale.setScalar(this.fade);
  }

  /** where he looks */
  private direct(s: Studio, dt: number) {
    const a = s.actor!;
    if (a.current === JAM_CLIP) return;
    if (this.cardPhase === 'pop' || this.cardPhase === 'fly' || this.cardPhase === 'held') {
      a.lookAt(this.cardWorld, 4, 0.25, 0.85);
    } else if (this.pagePhase !== 'none') {
      const scanning = this.pagePhase === 'ride' && this.frags.some((f) => f.phase === 'lit');
      a.lookAt(scanning ? this.beamWorld : this.pageWorld, 2, 0.25, 0.55);
    }
    this.glanceT -= dt;
    if (this.glanceT <= 0) {
      this.glanceT = 7 + Math.random() * 6;
      if (this.cardPhase === 'none') a.lookAt(s.visitor, 3, 0.9, 1);
    }
  }

  private deform(k: number) {
    if (k < 0.001 && !this.bent) return;
    const geo = this.page.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const r = this.pageRest;
    if (k < 0.001) {
      arr.set(r);
      this.bent = false;
    } else {
      for (let i = 0; i < arr.length; i += 3) {
        const x = r[i];
        const z = r[i + 2];
        const zz = (z + PAGE.l / 2) / PAGE.l;
        // three big folds that tent up against the bar, a little skewed so it reads as crumpled
        arr[i] = x * (1 - 0.06 * k) + k * 0.006 * Math.sin(zz * 11);
        arr[i + 1] = k * (0.026 * Math.abs(Math.sin(zz * Math.PI * 3 + x * 6)) + 0.012 * Math.sin(zz * Math.PI) + 0.004 * Math.sin(x * 60));
        arr[i + 2] = z * (1 - 0.42 * k) + 0.02 * k;
      }
      this.bent = true;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
}

export const factory = new Factory();

// ---------------------------------------------------------------- John

const _pole = new THREE.Vector3();
const _t = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

/** standing at the machine: leaning in, hands resting on the back edge of the plinth */
function karbonStance(p: Pose, a: Actor) {
  // he watches the work with his eyes more than his head, so his face stays readable
  p.eyeLead = 0.95;
  p.add('spine', 9, 0, 0);
  p.add('chest', 6, 0, 0);
  p.add('neck', -3, 0, 0);
  p.add('head', 3, 0, 0);
  p.addPair('shoulder', 0, 0, -3);
  placeHand(p, a, 'R', REST_R, v3(0.65, -0.1, 0.75), DOWN, pole(a, -0.8, 0.5, -0.8));
  placeHand(p, a, 'L', REST_L, v3(-0.55, -0.1, 0.8), DOWN, pole(a, 0.8, 0.5, -0.8));
  p.grip('R', 0.25, 0.35, 0.15);
  p.grip('L', 0.2, 0.3, 0.12);
}

const READY = v3(0.035, 0.585, -0.285);
const READ = v3(0.075, 0.675, -0.27);
const FILE = v3(PILE.x, PILE.y + 0.028, PILE.z - 0.01);

const CATCH_CLIP: Clip = {
  name: 'karbon.catch',
  duration: 2.95,
  fadeIn: 0.25,
  fadeOut: 0.45,
  secondary: 0.6,
  events(t, prev, a) {
    // pleased: a look at you after the nod
    if (prev < 1.72 && t >= 1.72) a.lookAt((a.ctx as Studio).visitor, 5, 0.5, 1);
  },
  pose(t, p, w, a) {
    // left hand: rest -> ready (open) -> catch (dip) -> read -> pile -> away
    const toReady = smooth((t - 0.05) / 0.5);
    const toRead = smooth((t - CATCH_AT - 0.05) / 0.3);
    const toFile = smooth((t - 1.95) / 0.38);
    const away = smooth((t - RELEASE_AT - 0.05) / 0.4);
    _t.lerpVectors(REST_L, READY, toReady).lerp(READ, toRead).lerp(FILE, toFile);
    _t.y += 0.03 * away;
    _t.z -= 0.02 * away;
    // absorbing the catch
    _t.y -= 0.016 * Math.exp(-Math.pow((t - CATCH_AT - 0.06) / 0.07, 2));
    const finger = v3(-0.2, 0.6, 0.75).lerp(v3(-0.3, 0.75, 0.55), toRead).lerp(v3(-0.25, -0.15, 1), toFile);
    const palm = v3(-0.3, -0.1, 0.95).lerp(v3(-0.9, 0.1, 0.25), toRead).lerp(DOWN, toFile);
    placeHand(p, a, 'L', _t, finger, palm, pole(a, 0.75, 0.45, -0.9), w, 0.02);
    const held = t > CATCH_AT && t < RELEASE_AT;
    const open = t < CATCH_AT ? 0.05 : held ? 0.62 : 0.1;
    p.grip('L', open, open + 0.05, held ? 0.75 : 0.15, w);
    // reading: lean in, head down a touch, a pleased nod
    const read = env(t, CATCH_AT, CATCH_AT + 0.3, 1.9, 2.15);
    p.add('chest', 3 * read, -4 * read, 0, w);
    p.add('head', 5 * read, -3 * read, -3 * read, w);
    const nod = Math.exp(-Math.pow((t - 1.62) / 0.09, 2));
    p.add('head', 9 * nod, 0, 0, w);
    p.add('neck', 4 * nod, 0, 0, w);
    p.setFace('lookX', Math.sin(t * 9) * 0.25 * env(t, 1.0, 1.1, 1.45, 1.55), w);
    p.setFace('happy', 0.65 * env(t, 1.5, 1.62, 2.2, 2.6), w);
    p.setFace('grin', 0.55 * env(t, 1.5, 1.62, 2.3, 2.7), w);
    p.setFace('browUp', 0.45 * env(t, 0.45, 0.7, 0.85, 1.1), w);
  },
};

const JAM_CLIP: Clip = {
  name: 'karbon.jam',
  duration: 3.6,
  fadeIn: 0.1,
  fadeOut: 0.5,
  secondary: 0.35,
  pose(t, p, w, a) {
    // startle: a jolt back, eyes wide
    const st = env(t, 0, 0.06, 0.28, 0.5);
    p.add('chest', -5 * st, 0, 0, w);
    p.add('head', -7 * st, 0, 0, w);
    p.root.y += 0.006 * st * w;
    p.setFace('wide', 0.85 * st, w);
    p.setFace('o', 0.5 * st, w);
    // confused: head tilted, squinting at it
    const cf = env(t, 0.3, 0.55, 1.2, 1.4);
    p.add('spine', 3 * cf, 0, 0, w);
    p.add('head', -2 * cf, -6 * cf, 15 * cf, w);
    p.setFace('sad', 0.55 * cf, w);
    p.setFace('browUp', 0.55 * cf + 0.9 * st, w);
    p.setFace('frown', 0.4 * cf, w);
    // the look at you: flat, held long enough to land
    const dp = env(t, 1.35, 1.48, 2.05, 2.2);
    p.setFace('flat', 0.95 * dp + 0.3 * cf, w);
    p.setFace('browDown', 0.25 * dp, w);
    p.add('head', 0, 0, 4 * dp, w);
    // two knocks on the scan bar, head kept up so you still see his face
    const kn = env(t, 2.1, 2.3, 2.95, 3.2);
    if (kn > 0) {
      p.add('spine', 4 * kn, -5 * kn, 0, w);
      p.add('chest', 3 * kn, -6 * kn, 0, w);
      p.add('head', -6 * kn, 0, 0, w);
      p.root.z += 0.035 * kn * w;
      factory.tapPoint(_t);
      const up = 1 - Math.max(Math.exp(-Math.pow((t - 2.45) / 0.045, 2)), Math.exp(-Math.pow((t - 2.75) / 0.045, 2)));
      _t.y += 0.004 + 0.028 * up + 0.04 * (1 - kn);
      placeHand(p, a, 'L', _t, v3(-0.1, -0.85, 0.5), v3(0.15, 0.35, -0.9), pole(a, 0.8, 0.5, -0.6), kn * w, 0.012);
      p.grip('L', 0.95, 0.95, 0.7, kn * w);
    }
    // pleased with himself
    const sm = env(t, 2.82, 3.0, 3.35, 3.6);
    p.setFace('grin', 0.8 * sm, w);
    p.setFace('happy', 0.6 * sm, w);
    p.add('head', -3 * sm, 0, -4 * sm, w);
  },
  events(t, prev, a) {
    const s = a.ctx as Studio;
    if (prev <= 0.0001) a.lookAt(factory.beamWorld, 6, 1.35, 0.8);
    if (prev < 1.35 && t >= 1.35) a.lookAt(s.visitor, 7, 0.8, 1);
    if (prev < 2.15 && t >= 2.15) a.lookAt(factory.beamWorld, 6, 0.9, 0.7);
    if (prev < 2.45 && t >= 2.45) factory.tap(1);
    if (prev < 2.75 && t >= 2.75) {
      factory.tap(2);
      a.blink(true);
    }
  },
};

export const KARBON_CLIPS: Record<string, Clip> = { catch: CATCH_CLIP, jam: JAM_CLIP };

export function karbonEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = PITCH;
  d.hold = 0;
  d.scratch = 0;
  d.armYaw.target = d.playYaw(GROOVE);
  d.armLift.target = HOVER_LIFT;
  if (instant) {
    d.armYaw.snap(d.armYaw.target);
    d.armLift.snap(HOVER_LIFT);
  }
  d.labelColor.target = 0.08;
  d.stylusColor.target = 0;
  d.paintLabel(LABEL);
  s.letters!.show('KARBON', instant ? { instant: true } : { from: 'left', spin: 0.55, stagger: 0.045, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => karbonStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function karbonExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
}
