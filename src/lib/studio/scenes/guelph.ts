import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, instancedPart, createMaterial, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn } from './set';
import { curve, env, placeHand, v3, DOWN } from './common';

/**
 * Track A3, University of Guelph: the turntable becomes a help desk.
 *
 * The phone rings; John tucks the handset against his headphones and listens
 * while the ticket printer spits the call out as a ticket. The record carries
 * the queue round to him and he stamps each ticket RESOLVED (the orange ink)
 * and flicks it onto the paper spike, phone still at his ear when it has to
 * be. Every fourth call is a password reset: the printer shudders out a giant
 * ticket, the queue stops when it reaches him, and he turns, very slowly, to
 * look at you. Then the stamp grows to match, the thump bounces the lettering,
 * and the queue moves on. The monitor keeps the queue and the satisfaction
 * score from his résumé (4.8 / 5); a sticky note on its bezel asks the
 * question every help desk asks.
 */

const LABEL: LabelSpec = { title: 'U OF GUELPH', side: 'TRACK 02 · A3', color: '#ff681c', ink: '#0b0b0b' };

const PITCH = 0.3;
const ARM_AWAY = -0.45;
const CX = -0.16;
const CZ = 0.01;
const RECORD_Y = 0.453;
const RING = 0.28; // tickets ride here
const GIANT_RING = 0.2;
const LAND_A = 0.06; // where printed tickets land (the right edge)
const SPOT_A = 1.75; // the stamping spot, in front of his right hand
const TRAVEL = LAND_A - SPOT_A + Math.PI * 2;
const CALL_EVERY = 5.2;

const ring = (r: number, a: number, y = RECORD_Y) => v3(CX + Math.cos(a) * r, y, CZ - Math.sin(a) * r);

const PRINTER = v3(0.31, 0.403, 0.02);
const SLOT_Y = 0.448;
const PHONE = v3(0.215, 0.403, -0.272);
const KB = v3(0.068, 0.403, -0.3);
const MONITOR = v3(-0.52, 0.403, -0.2);
const SPIKE = v3(-0.335, 0.403, -0.305);
const TICKET = { w: 0.13, l: 0.08 };
const GIANT = { w: 0.2, l: 0.26 };
const SPOT = ring(RING, SPOT_A);
const GIANT_FACE = 0.2; // yaw that turns the standing giant to face you
const GIANT_SPOT = ring(GIANT_RING, SPOT_A);
const STAMP_DROP = 0.089; // handle grip above the pad's face

// John's hands
const STAMP_REST = v3(-0.24, 0.405 + STAMP_DROP, -0.338);
const KB_HAND = v3(0.07, 0.418, -0.297);
const EAR_HAND = v3(0.218, 0.76, -0.43);

export const GUELPH_WIDE: CameraPose = {
  target: [-0.08, 0.56, -0.07],
  az: 12,
  el: 19,
  fov: 28,
  fit: [1.62, 1.24],
  frac: [0.55, 0.8],
  shift: [0.29, 0.03],
};
export const GUELPH_COMPACT: CameraPose = {
  target: [-0.08, 0.54, -0.07],
  az: 7,
  el: 25,
  fov: 28,
  fit: [1.46, 1.02],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const CATS = ['WI-FI', 'PRINTER', 'EMAIL', 'VPN', 'LOGIN'];

// ---------------------------------------------------------------- printed things

function drawTicket(g: CanvasRenderingContext2D, w: number, h: number, id: number, cat: string) {
  g.fillStyle = '#f7f6f2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#c9c8c4';
  for (let x = 6; x < w; x += 14) g.fillRect(x, 5, 7, 3);
  g.fillStyle = '#7a7a7a';
  g.font = `600 ${Math.round(h * 0.13)}px ${MONO}`;
  g.fillText(`TICKET #${id}`, w * 0.07, h * 0.28);
  g.fillStyle = '#121214';
  g.font = `700 ${Math.round(h * 0.27)}px ${MONO}`;
  g.fillText(cat, w * 0.07, h * 0.6);
  g.fillStyle = '#a3a2a0';
  g.fillRect(w * 0.07, h * 0.74, w * 0.6, h * 0.05);
  g.fillRect(w * 0.07, h * 0.84, w * 0.42, h * 0.05);
}

function drawGiant(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f7f6f2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#c9c8c4';
  for (let x = 8; x < w; x += 18) g.fillRect(x, 8, 9, 4);
  g.fillStyle = '#7a7a7a';
  g.font = `600 ${Math.round(w * 0.05)}px ${MONO}`;
  g.fillText('TICKET #1044 · URGENT', w * 0.07, h * 0.1);
  g.fillStyle = '#121214';
  g.font = `700 ${Math.round(w * 0.15)}px ${MONO}`;
  g.fillText('PASSWORD', w * 0.07, h * 0.3);
  g.fillText('RESET', w * 0.07, h * 0.45);
  g.fillStyle = '#4a4a4d';
  g.font = `600 ${Math.round(w * 0.055)}px ${MONO}`;
  g.fillText('"i forgot it"', w * 0.07, h * 0.58);
  g.fillText('"again"', w * 0.07, h * 0.66);
  g.fillStyle = '#a3a2a0';
  for (let i = 0; i < 3; i++) g.fillRect(w * 0.07, h * (0.75 + i * 0.07), w * (0.8 - i * 0.18), h * 0.025);
}

function drawMark(g: CanvasRenderingContext2D, w: number, h: number) {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#ff681c';
  g.fillStyle = '#ff681c';
  g.lineWidth = h * 0.08;
  g.beginPath();
  g.roundRect(h * 0.08, h * 0.08, w - h * 0.16, h * 0.84, h * 0.16);
  g.stroke();
  g.font = `700 ${Math.round(h * 0.48)}px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RESOLVED', w / 2, h * 0.54);
}

function drawNote(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#efeee8';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a2a2c';
  g.font = `700 ${Math.round(h * 0.15)}px ${MONO}`;
  g.textAlign = 'center';
  g.fillText('TRIED', w / 2, h * 0.3);
  g.fillText('OFF AND', w / 2, h * 0.52);
  g.fillText('ON AGAIN?', w / 2, h * 0.74);
}

interface Row {
  id: number;
  cat: string;
  done: boolean;
}

function drawScreen(g: CanvasRenderingContext2D, w: number, h: number, rows: Row[], blink: boolean, typed = -1) {
  g.fillStyle = '#111113';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'left';
  g.fillStyle = '#8d8d8d';
  g.font = `600 16px ${MONO}`;
  g.fillText('HELP DESK · QUEUE', 16, 28);
  g.fillStyle = blink ? '#f3f2ee' : '#4a4a4d';
  g.beginPath();
  g.arc(w - 20, 22, 5, 0, Math.PI * 2);
  g.fill();
  rows.slice(-4).forEach((r, i) => {
    const y = 58 + i * 25;
    g.fillStyle = r.done ? '#6f6f6f' : '#e6e5e0';
    g.font = `600 16px ${MONO}`;
    g.fillText(`#${r.id}`, 16, y);
    g.fillText(r.cat, 92, y);
    g.fillStyle = r.done ? '#8d8d8d' : '#f3f2ee';
    g.fillText(r.done ? '✓' : 'OPEN', w - (r.done ? 32 : 64), y);
  });
  if (typed >= 0) {
    // a reply being typed under the queue
    g.fillStyle = '#8d8d8d';
    g.fillRect(16, h - 52, 8 + typed * 9, 3);
    g.fillStyle = '#f3f2ee';
    g.fillRect(28 + typed * 9, h - 60, 7, 12);
  }
  g.fillStyle = '#2c2c30';
  g.fillRect(16, h - 42, w - 32, 2);
  g.fillStyle = '#d6d6d6';
  g.font = `700 17px ${MONO}`;
  g.fillText('★ 4.8 / 5', 16, h - 15);
  g.fillStyle = '#8d8d8d';
  g.font = `500 13px ${MONO}`;
  g.fillText('SATISFACTION', 132, h - 15);
}

// ---------------------------------------------------------------- the desk

type TPhase = 'idle' | 'print' | 'drop' | 'ride' | 'pinned' | 'fly' | 'spiked';
interface Ticket {
  obj: THREE.Group;
  hinge: THREE.Group;
  stand: number;
  mark: THREE.Mesh;
  tex: THREE.CanvasTexture;
  giant: boolean;
  phase: TPhase;
  t: number;
  land: number;
  from: THREE.Vector3;
  yaw: number;
  stamped: boolean;
  id: number;
  row: Row | null;
}

type PhonePhase = 'idle' | 'ring' | 'reach' | 'lift' | 'talk' | 'hang' | 'back';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

class Desk extends Set {
  private s!: Studio;
  private tickets: Ticket[] = [];
  private giant!: Ticket;
  private spiked: Ticket[] = [];
  private printer!: THREE.Group;
  private printerBase = new THREE.Vector3();
  private printerLight!: StudioMaterial;
  private roll!: THREE.Mesh;
  private ringLight!: StudioMaterial;
  private ringArcs: THREE.Mesh[] = [];
  private handset!: THREE.Group;
  private handsetRest = new THREE.Matrix4();
  private cord!: THREE.Mesh;
  private cordKey = '';
  private keys!: THREE.InstancedMesh;
  private keyPos: THREE.Vector3[] = [];
  private pressed = -1;
  private pressT = 0;
  private screenTex!: THREE.CanvasTexture;
  private stamp!: THREE.Group;
  private stampScale = 1;
  private stampSquash = 0;
  private rows: Row[] = [];

  // state
  phone: PhonePhase = 'idle';
  private phoneT = 0;
  private callT = 1.8;
  private calls = 0;
  giantCall = false;
  private printing: Ticket | null = null;
  private nextId = 1041;
  stampTarget: Ticket | null = null;
  holding = false;
  stampGrow = 0;
  private typing = 0;
  private cursorOn = false;
  private glanceT = 6;
  private screenDirty = true;
  private screenT = 0;
  readonly ticketWorld = new THREE.Vector3();
  readonly phoneWorld = PHONE.clone().setY(0.45);
  readonly screenWorld = v3(MONITOR.x, 0.56, MONITOR.z);
  readonly printerWorld = PRINTER.clone().setY(0.47);
  readonly spikeWorld = SPIKE.clone().setY(0.45);
  /** where the left hand is wanted (stance reads it), and how it is oriented */
  readonly leftAt = new THREE.Vector3();
  readonly leftFinger = new THREE.Vector3();
  readonly leftPalm = new THREE.Vector3();
  earAmt = 0;

  protected build(s: Studio) {
    this.s = s;
    this.buildPrinter();
    this.buildPhone();
    this.buildKeyboard();
    this.buildMonitor();
    this.buildSpike();
    this.buildTickets();
    this.buildStamp();
  }

  private buildPrinter() {
    const g = new THREE.Group();
    const P = PRINTER;
    const body = part(new RoundedBoxGeometry(0.12, 0.072, 0.11, 3, 0.012), 'Plastic', { outline: 1.4 });
    body.position.set(P.x, 0.403 + 0.036, P.z);
    g.add(body);
    const lid = part(new RoundedBoxGeometry(0.1, 0.014, 0.096, 2, 0.005), 'Dark', { outline: 1 });
    lid.position.set(P.x + 0.006, 0.403 + 0.078, P.z);
    g.add(lid);
    // the paper roll in its window
    this.roll = part(new THREE.CylinderGeometry(0.024, 0.024, 0.078, 22).rotateX(Math.PI / 2), 'Paper', { outline: 1 });
    this.roll.position.set(P.x + 0.012, 0.403 + 0.094, P.z);
    g.add(this.roll);
    const slot = part(new THREE.BoxGeometry(0.004, 0.006, 0.084), 'Ink', { outline: 0, cast: false });
    slot.position.set(P.x - 0.0605, SLOT_Y, P.z);
    g.add(slot);
    const light = part(new THREE.SphereGeometry(0.0055, 12, 8), 'Light', { outline: 0, cast: false });
    light.position.set(P.x - 0.03, 0.403 + 0.03, P.z + 0.056);
    g.add(light);
    this.printerLight = light.material as StudioMaterial;
    this.printer = g;
    this.piece(g, PRINTER.clone(), 'up');
    this.printerBase.copy(g.position);
  }

  private buildPhone() {
    const g = new THREE.Group();
    const P = PHONE;
    const base = part(new RoundedBoxGeometry(0.1, 0.034, 0.088, 3, 0.012), 'Dark', { outline: 1.4 });
    base.position.set(P.x, 0.403 + 0.017, P.z);
    g.add(base);
    const pad = part(new THREE.PlaneGeometry(0.05, 0.036).rotateX(-Math.PI / 2), 'Paper', {
      map: canvasTexture(128, 96, (c, w, h) => {
        c.fillStyle = '#2a2a2c';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#d6d6d6';
        for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) c.fillRect(14 + k * 38, 8 + r * 22, 24, 14);
      }),
      outline: 0,
      cast: false,
    });
    pad.position.set(P.x + 0.012, 0.403 + 0.0345, P.z + 0.018);
    g.add(pad);
    for (const x of [-0.034, 0.034]) {
      const cradle = part(new RoundedBoxGeometry(0.018, 0.012, 0.03, 2, 0.004), 'Plastic', { outline: 0 });
      cradle.position.set(P.x + x, 0.403 + 0.038, P.z - 0.024);
      g.add(cradle);
    }
    const light = part(new THREE.SphereGeometry(0.0055, 12, 8), 'Light', { outline: 0, cast: false });
    light.position.set(P.x - 0.03, 0.403 + 0.022, P.z + 0.045);
    g.add(light);
    this.ringLight = light.material as StudioMaterial;
    // ring arcs either side of the handset
    for (const k of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(0.03 + i * 0.016, 0.0022, 4, 16, Math.PI * 0.5).rotateZ(k > 0 ? -Math.PI / 4 : Math.PI * 0.75),
          new THREE.MeshBasicMaterial({ color: '#ff681c', transparent: true, depthWrite: false }),
        );
        arc.position.set(P.x + k * 0.05, 0.403 + 0.06, P.z - 0.024);
        arc.visible = false;
        g.add(arc);
        this.ringArcs.push(arc);
      }
    }
    this.piece(g, PHONE.clone(), 'up');
    // the handset lives in world space (it travels to his ear)
    const hs = new THREE.Group();
    const bar = part(new THREE.CapsuleGeometry(0.0115, 0.085, 4, 10).rotateZ(Math.PI / 2), 'Plastic', { outline: 1.2 });
    bar.position.y = 0.012;
    hs.add(bar);
    for (const x of [-0.052, 0.052]) {
      const cup = part(new THREE.CylinderGeometry(0.019, 0.017, 0.022, 18), 'Plastic', { outline: 1.2 });
      cup.position.set(x, 0.0, 0);
      hs.add(cup);
    }
    this.handset = hs;
    this.handsetRest.compose(v3(P.x, 0.403 + 0.056, P.z - 0.024), new THREE.Quaternion(), v3(1, 1, 1));
    this.dynamic.add(hs);
    this.cord = new THREE.Mesh(new THREE.BufferGeometry(), createMaterial('Cable'));
    this.cord.castShadow = true;
    this.dynamic.add(this.cord);
  }

  private buildKeyboard() {
    const g = new THREE.Group();
    const base = part(new RoundedBoxGeometry(0.2, 0.014, 0.078, 3, 0.006), 'Plastic', { outline: 1.3 });
    base.position.set(KB.x, 0.403 + 0.007, KB.z);
    base.rotation.y = 0.06;
    g.add(base);
    const cols = 12;
    const rowsN = 4;
    const n = cols * rowsN + 1;
    const keys = instancedPart(new RoundedBoxGeometry(0.0125, 0.006, 0.0125, 1, 0.002), 'Dark', n, { outline: 0 });
    keys.count = n;
    for (let r = 0; r < rowsN; r++) {
      for (let c = 0; c < cols; c++) {
        this.keyPos.push(v3(-0.083 + c * 0.0151 + (r % 2) * 0.004, 0.0165, -0.024 + r * 0.0152));
      }
    }
    this.keyPos.push(v3(0, 0.0165, 0.0355)); // spacebar (scaled below)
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
      const down = i === this.pressed ? -0.0028 : 0;
      _v.copy(p);
      _v.y += down;
      const space = i === this.keyPos.length - 1;
      _m.compose(_v, _q.identity(), _w.set(space ? 5 : 1, 1, 1));
      this.keys.setMatrixAt(i, _m);
    });
    this.keys.instanceMatrix.needsUpdate = true;
  }

  private buildMonitor() {
    const g = new THREE.Group();
    const M = MONITOR;
    const foot = part(new RoundedBoxGeometry(0.1, 0.012, 0.07, 2, 0.004), 'Dark', { outline: 1 });
    foot.position.set(M.x, 0.409, M.z);
    g.add(foot);
    const neck = part(new RoundedBoxGeometry(0.02, 0.07, 0.014, 2, 0.004), 'Dark', { outline: 0 });
    neck.position.set(M.x, 0.445, M.z - 0.01);
    g.add(neck);
    const head = new THREE.Group();
    head.position.set(M.x, 0.565, M.z);
    head.rotation.set(-0.08, 0.3, 0);
    const bezel = part(new RoundedBoxGeometry(0.25, 0.165, 0.018, 3, 0.008), 'Dark', { outline: 1.4 });
    head.add(bezel);
    this.screenTex = canvasTexture(320, 208, (c, w, h) => drawScreen(c, w, h, this.rows, true));
    const glass = part(new THREE.PlaneGeometry(0.228, 0.145), 'Light', { map: this.screenTex, outline: 0, cast: false });
    glass.position.z = 0.0095;
    head.add(glass);
    const note = part(new THREE.PlaneGeometry(0.052, 0.052), 'Paper', { map: canvasTexture(128, 128, drawNote), outline: 0.8, cast: false });
    note.position.set(0.105, 0.07, 0.0115);
    note.rotation.z = -0.16;
    head.add(note);
    g.add(head);
    this.piece(g, MONITOR.clone(), 'up', 0.08);
  }

  private buildSpike() {
    const g = new THREE.Group();
    const foot = part(new THREE.CylinderGeometry(0.026, 0.03, 0.012, 24), 'Dark', { outline: 1 });
    foot.position.set(SPIKE.x, 0.409, SPIKE.z);
    g.add(foot);
    const needle = part(new THREE.CylinderGeometry(0.0022, 0.0028, 0.1, 8), 'Chrome', { outline: 0.8 });
    needle.position.set(SPIKE.x, 0.465, SPIKE.z);
    g.add(needle);
    this.piece(g, SPIKE.clone(), 'up', 0.1);
  }

  private makeTicket(giant: boolean): Ticket {
    const g = new THREE.Group();
    const W = giant ? GIANT.w : TICKET.w;
    const L = giant ? GIANT.l : TICKET.l;
    const tex = giant ? canvasTexture(512, 640, drawGiant) : canvasTexture(256, 160, (c, w, h) => drawTicket(c, w, h, 1041, 'WI-FI'));
    const paper = part(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), 'Paper', { map: tex, outline: 1.1 });
    (paper.material as StudioMaterial).side = THREE.DoubleSide;
    // a hinge along the front edge (the giant stands up on it like a sign)
    const hinge = new THREE.Group();
    hinge.position.z = L / 2;
    const content = new THREE.Group();
    content.position.z = -L / 2;
    hinge.add(content);
    g.add(hinge);
    content.add(paper);
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 0.72, W * 0.27).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: giant ? this.markTexBig : this.markTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    mark.position.set(0, 0.0008, giant ? -L * 0.05 : L * 0.08);
    mark.rotation.y = 0.2;
    mark.visible = false;
    mark.renderOrder = 2;
    content.add(mark);
    g.visible = false;
    this.dynamic.add(g);
    return { obj: g, hinge, mark, tex, giant, phase: 'idle', t: 0, land: 0, from: new THREE.Vector3(), yaw: 0, stamped: false, id: 0, row: null, stand: 0 };
  }
  private markTex!: THREE.CanvasTexture;
  private markTexBig!: THREE.CanvasTexture;

  private buildTickets() {
    this.markTex = canvasTexture(256, 96, drawMark);
    this.markTexBig = this.markTex;
    for (let i = 0; i < 6; i++) this.tickets.push(this.makeTicket(false));
    this.giant = this.makeTicket(true);
  }

  private buildStamp() {
    const st = new THREE.Group();
    // a light handle on a dark block: reads as a rubber stamp, not a microphone
    const knob = part(new THREE.SphereGeometry(0.022, 18, 12).scale(1.15, 0.7, 1.15), 'Plastic', { outline: 1.3 });
    const neck = part(new THREE.CylinderGeometry(0.009, 0.014, 0.04, 12), 'Plastic', { outline: 1 });
    neck.position.y = -0.03;
    const body = part(new RoundedBoxGeometry(0.074, 0.028, 0.05, 2, 0.006), 'Dark', { outline: 1.3 });
    body.position.y = -0.064;
    const pad = part(new RoundedBoxGeometry(0.077, 0.011, 0.052, 1, 0.002), 'Rubber', { outline: 0.8 });
    pad.position.y = -STAMP_DROP + 0.0055;
    st.add(knob, neck, body, pad);
    st.visible = false;
    this.stamp = st;
    this.group.add(st);
  }

  protected reset(s: Studio) {
    this.s = s;
    for (const t of [...this.tickets, this.giant]) {
      t.phase = 'idle';
      t.obj.visible = false;
      t.mark.visible = false;
    }
    this.spiked = [];
    this.phone = 'idle';
    this.phoneT = 0;
    this.callT = 1.4;
    this.calls = 0;
    this.giantCall = false;
    this.printing = null;
    this.stampTarget = null;
    this.holding = false;
    this.stampGrow = 0;
    this.stampScale = 1;
    this.rows = [
      { id: 1038, cat: 'EMAIL', done: true },
      { id: 1039, cat: 'LOGIN', done: true },
      { id: 1040, cat: 'WI-FI', done: true },
    ];
    this.nextId = 1041;
    this.screenDirty = true;
    this.handset.matrixAutoUpdate = true;
    this.handsetRest.decompose(this.handset.position, this.handset.quaternion, this.handset.scale);
    // a few already done
    for (let i = 0; i < 3; i++) {
      const t = this.tickets[i];
      t.stamped = true;
      t.mark.visible = true;
      this.spike(t, true);
    }
  }

  // ------------------------------------------------------------ actions

  private print(giant: boolean) {
    let t: Ticket | undefined;
    if (giant) t = this.giant;
    else t = this.tickets.find((x) => x.phase === 'idle') ?? this.spiked.find((x) => !x.giant);
    if (!t) return;
    const onSpike = this.spiked.indexOf(t);
    if (onSpike >= 0) {
      this.spiked.splice(onSpike, 1);
      this.restack();
    }
    const id = giant ? 1044 : this.nextId++;
    if (this.nextId === 1044) this.nextId++;
    const cat = giant ? 'PW RESET' : CATS[id % CATS.length];
    if (!giant) {
      const c = t.tex.image as HTMLCanvasElement;
      drawTicket(c.getContext('2d')!, c.width, c.height, id, cat);
      t.tex.needsUpdate = true;
    }
    t.id = id;
    t.phase = 'print';
    t.t = 0;
    t.stamped = false;
    t.mark.visible = false;
    t.obj.visible = true;
    t.yaw = 0;
    t.stand = 0;
    t.row = { id, cat, done: false };
    this.rows.push(t.row);
    if (this.rows.length > 8) this.rows.shift();
    this.screenDirty = true;
    this.printing = t;
  }

  /** the stamp lands (from John's clip) */
  thump(big: boolean) {
    const t = this.stampTarget;
    this.stampSquash = 1;
    if (!t) return;
    t.stamped = true;
    t.mark.visible = true;
    t.mark.scale.setScalar(1.25);
    if (t.row) t.row.done = true;
    this.screenDirty = true;
    if (big) {
      this.s.letters?.bounce(1.25, true, 0);
      this.s.engine.cam.kick(1.6);
    } else this.s.letters?.bounce(0.18, false, 0.4);
  }

  /** the flick that sends it to the spike */
  flick() {
    const t = this.stampTarget;
    if (!t) return;
    t.phase = 'fly';
    t.t = 0;
    t.from.copy(t.obj.position);
    this.stampTarget = null;
    if (t.giant) {
      // the queue moves on
      const d = this.s.deck!;
      d.motor = true;
      d.hold = 0;
      this.holding = false;
    }
  }

  private spike(t: Ticket, instant = false) {
    t.phase = 'spiked';
    t.t = instant ? 1 : 0;
    this.spiked.push(t);
    const nonGiant = this.spiked.filter((x) => !x.giant);
    if (nonGiant.length > 5) {
      const old = nonGiant[0];
      this.spiked.splice(this.spiked.indexOf(old), 1);
      old.phase = 'idle';
      old.obj.visible = false;
    }
    this.restack();
  }

  private restack() {
    this.spiked.forEach((t, i) => {
      t.obj.visible = true;
      t.obj.position.set(SPIKE.x, 0.416 + i * 0.0032, SPIKE.z);
      t.obj.rotation.set(0, 0.4 + Math.sin(t.id * 2.3) * 0.5, 0);
    });
  }

  // ------------------------------------------------------------ per frame

  protected tick(s: Studio, dt: number) {
    const d = s.deck!;
    const a = s.actor!;
    const fade = this.fade;
    const now = s.engine.time;

    // stamp in hand: pops in with the set
    const pk = this.isLeaving ? fade : popIn(this.time - 0.05, 0.4) * (this.live ? 1 : 0);
    this.stamp.visible = pk > 0.01;
    this.stampGrow += (this.stampGrowTarget - this.stampGrow) * Math.min(1, dt * 10);
    if (this.flatT >= 0) this.flatT += dt;

    if (s.reduced) {
      this.still(s);
      return;
    }

    // --- the phone: a call every so often turns into a ticket ---
    this.phoneT += dt;
    const inFlight = this.tickets.filter((t) => t.phase === 'print' || t.phase === 'drop' || t.phase === 'ride').length;
    if (this.phone === 'idle') {
      this.callT -= dt;
      const giantBusy = this.giant.phase !== 'idle' && this.giant.phase !== 'spiked';
      if (this.callT <= 0 && this.live && inFlight < 3 && !giantBusy && !this.holding) {
        this.calls++;
        this.giantCall = this.calls % 4 === 3;
        this.go('ring');
      }
    } else if (this.phone === 'ring' && this.phoneT > 0.95) this.go('reach');
    else if (this.phone === 'reach' && this.phoneT > 0.32) this.go('lift');
    else if (this.phone === 'lift' && this.phoneT > 0.38) this.go('talk');
    else if (this.phone === 'talk') {
      const len = this.giantCall ? 2.7 : 1.7;
      if (this.phoneT > 0.7 && !this.printing && this.phoneT - dt <= 0.7) this.print(this.giantCall);
      if (this.phoneT > len) this.go('hang');
    } else if (this.phone === 'hang' && this.phoneT > 0.38) this.go('back');
    else if (this.phone === 'back' && this.phoneT > 0.3) {
      this.go('idle');
      this.callT = CALL_EVERY * (0.8 + Math.random() * 0.4);
    }
    const ringing = this.phone === 'ring';
    const blink = Math.sin(now * 22) > 0;
    this.ringLight.uniforms.uColor.value.set(ringing && blink ? '#ff681c' : '#4a4a4d');
    this.ringArcs.forEach((arc, i) => {
      const k = (now * 3 + (i % 2) * 0.5) % 1;
      arc.visible = ringing;
      arc.scale.setScalar((0.8 + 0.4 * k) * fade);
      (arc.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    });
    this.leftHandTarget(now, dt);

    // --- printer ---
    const pr = this.printing;
    this.printerLight.uniforms.uColor.value.set(pr && pr.phase === 'print' ? (blink ? '#ff681c' : '#ffb07a') : '#4a4a4d');
    const shudder = pr && pr.phase === 'print' ? (pr.giant ? 0.004 : 0.0012) : 0;
    this.printer.position.copy(this.printerBase).add(_v.set(Math.sin(now * 61) * shudder, Math.abs(Math.sin(now * 47)) * shudder, Math.sin(now * 53) * shudder * 0.5));
    if (pr && pr.phase === 'print') this.roll.rotation.z += dt * (pr.giant ? 6 : 10);

    // --- tickets ---
    const w = d.speed;
    let next: Ticket | null = null;
    let nextLeft = Infinity;
    for (const t of [...this.tickets, this.giant]) {
      t.t += dt;
      const o = t.obj;
      const R = t.giant ? GIANT_RING : RING;
      switch (t.phase) {
        case 'print': {
          // it feeds out of the slot, edge first
          const dur = t.giant ? 1.9 : 0.6;
          const k = clamp01(t.t / dur);
          const out = (t.giant ? GIANT.w : TICKET.w) * k;
          o.position.set(PRINTER.x - 0.06 - out / 2, SLOT_Y + 0.002, PRINTER.z + (t.giant ? 0.0 : 0));
          o.rotation.set(0, 0, 0);
          o.scale.set(Math.max(0.02, k), 1, t.giant ? 0.32 + 0.68 * smooth((k - 0.4) / 0.6) : 1);
          o.scale.multiplyScalar(fade);
          if (k >= 1) {
            t.phase = 'drop';
            t.t = 0;
            t.from.copy(o.position);
            this.printing = null;
          }
          break;
        }
        case 'drop': {
          const k = clamp01(t.t / 0.28);
          const land = ring(R, LAND_A, RECORD_Y + 0.0012);
          o.position.lerpVectors(t.from, land, k);
          o.position.y += Math.sin(k * Math.PI) * 0.015;
          o.rotation.set(0, LAND_A + Math.PI / 2 * k, Math.sin(k * Math.PI) * 0.25);
          o.scale.setScalar(fade);
          if (k >= 1) {
            t.phase = 'ride';
            t.land = d.angle;
          }
          break;
        }
        case 'ride': {
          const trav = d.angle - t.land;
          const wa = LAND_A - trav;
          d.recordFixed(R, wa, o.position);
          o.position.y = RECORD_Y + 0.0012;
          o.rotation.set(0, wa + Math.PI / 2, 0);
          o.scale.setScalar(fade);
          const left = TRAVEL - trav;
          if (left < nextLeft && !t.stamped) {
            nextLeft = left;
            next = t;
          }
          break;
        }
        case 'pinned': {
          // under the stamp; the giant pops up like a sign, turned to you, until the stamp slams it flat
          o.scale.setScalar(fade);
          if (t.giant) {
            const up = popIn(t.t - 0.15, 0.55);
            const down = smooth((this.flatT - 0) / 0.08);
            t.stand = Math.max(0, up * (1 - down));
            const face = smooth(t.t / 0.5) * (1 - down);
            o.rotation.y = this.pinYaw + (GIANT_FACE - this.pinYaw) * face;
          }
          break;
        }
        case 'fly': {
          // flicked in an arc onto the spike
          const k = clamp01(t.t / 0.42);
          const end = _w.set(SPIKE.x, 0.416 + this.spiked.length * 0.0032, SPIKE.z);
          o.position.lerpVectors(t.from, end, k);
          o.position.y += Math.sin(k * Math.PI) * (t.giant ? 0.09 : 0.11);
          o.rotation.y += dt * (t.giant ? 3 : 14);
          o.rotation.z = Math.sin(k * Math.PI) * 0.6;
          if (k >= 1) this.spike(t);
          break;
        }
        case 'spiked': {
          o.scale.setScalar(fade);
          if (t.giant) {
            // it drapes over the spike like a tent
            o.rotation.z = 0;
          }
          break;
        }
      }
      t.mark.scale.setScalar(Math.max(1, t.mark.scale.x - dt * 3));
      t.hinge.rotation.x = (Math.PI / 2) * t.stand;
    }

    // --- John's stamp work: time the slam to the ticket's arrival ---
    if (next && !this.stampTarget && !this.holding && w > 0.05) {
      const n = next as Ticket;
      if (n.giant) {
        // the queue stops when the giant reaches him
        if (nextLeft <= 0.14) {
          this.holding = true;
          d.motor = false;
          d.hold = 0.9;
          this.stampTarget = n;
          a.play(GIANT_CLIP, { restart: true });
        }
      } else if (nextLeft <= w * STAMP_AT) {
        this.stampTarget = n;
        a.play(STAMP_CLIP, { restart: true });
      }
    }
    // a normal ticket stops under the stamp at contact
    const tg = this.stampTarget;
    if (tg && tg.phase === 'ride') {
      const trav = d.angle - tg.land;
      if (trav >= TRAVEL - 0.002 || (this.holding && tg.giant && d.speed < 0.05)) {
        tg.phase = 'pinned';
        tg.t = 0;
        this.pinYaw = tg.obj.rotation.y;
        this.flatT = -1;
      }
    }
    if (tg) this.ticketWorld.copy(tg.obj.position);

    // --- keyboard: keys go down under his fingers while he types ---
    this.pressT -= dt;
    if (this.pressT <= 0) {
      this.pressT = 0.09 + Math.random() * 0.07;
      this.pressed = this.typing > 0.5 ? Math.floor(Math.random() * (this.keyPos.length - 1)) : -1;
      this.writeKeys();
      if (this.typing > 0.5 || this.cursorOn) this.screenDirty = true;
      this.cursorOn = this.typing > 0.5;
    }

    // --- monitor ---
    this.screenT += dt;
    if (this.screenDirty && this.screenT > 0.12) {
      this.screenT = 0;
      this.screenDirty = false;
      const c = this.screenTex.image as HTMLCanvasElement;
      drawScreen(c.getContext('2d')!, c.width, c.height, this.rows, Math.floor(now * 1.6) % 2 === 0, this.typing > 0.5 ? Math.floor(now * 9) % 14 : -1);
      this.screenTex.needsUpdate = true;
    }

    this.direct(s, dt);
  }

  private stampGrowTarget = 0;
  private pinYaw = 0;
  /** seconds since the stamp started to slam the standing giant flat (-1: not yet) */
  private flatT = -1;
  /** the giant goes flat just before the stamp lands */
  slamFlat() {
    this.flatT = 0;
  }
  setStampGrow(v: number) {
    this.stampGrowTarget = v;
  }

  private go(p: PhonePhase) {
    this.phone = p;
    this.phoneT = 0;
    if (p === 'ring') this.s.actor!.lookAt(this.phoneWorld, 4, 0.7, 0.9);
    if (p === 'talk') this.s.actor!.lookAt(this.screenWorld, 3, 1.2, 0.7);
  }

  /** the left hand: typing, reaching for the phone, at his ear, hanging up */
  private leftHandTarget(now: number, dt: number) {
    const ph = this.phone;
    const T = this.phoneT;
    const cradle = _a.set(PHONE.x, 0.403 + 0.06, PHONE.z - 0.022);
    let atKb = 1;
    let atCradle = 0;
    let atEar = 0;
    if (ph === 'reach') {
      atCradle = smooth(T / 0.32);
      atKb = 1 - atCradle;
    } else if (ph === 'lift') {
      atEar = smooth(T / 0.38);
      atCradle = 1 - atEar;
      atKb = 0;
    } else if (ph === 'talk') {
      atEar = 1;
      atKb = 0;
    } else if (ph === 'hang') {
      atCradle = smooth(T / 0.38);
      atEar = 1 - atCradle;
      atKb = 0;
    } else if (ph === 'back') {
      atKb = smooth(T / 0.3);
      atCradle = 1 - atKb;
    }
    this.typing += ((atKb > 0.9 && ph === 'idle' ? 1 : 0) - this.typing) * Math.min(1, dt * 6);
    // keyboard, with taps
    const tap = this.typing * Math.abs(Math.sin(now * 13)) * 0.007;
    _b.copy(KB_HAND);
    _b.x += Math.sin(now * 3.1) * 0.02 * this.typing;
    _b.y += tap;
    this.leftAt.copy(_b).multiplyScalar(atKb).addScaledVector(cradle, atCradle).addScaledVector(this.handTo, atEar);
    this.leftFinger.set(-0.15, -0.2, 1).multiplyScalar(atKb + atCradle).addScaledVector(_v.set(-0.35, 0.75, 0.35), atEar).normalize();
    this.leftPalm.copy(DOWN).multiplyScalar(atKb + atCradle).addScaledVector(_v.set(-0.85, 0.05, -0.35), atEar).normalize();
    this.earAmt = atEar;
    this.handHeld = ph === 'lift' || ph === 'talk' || (ph === 'hang' && T < 0.34);
  }
  private handHeld = false;
  /** where his left hand holds the tucked handset (last frame) */
  readonly handTo = EAR_HAND.clone();

  /** after the pose: things in his hands */
  late(s: Studio) {
    const a = s.actor!;
    // handset: on the cradle, or in his left hand against his headphones
    if (this.handHeld) {
      // in his hand on the way up; at the ear it is tucked against the outside
      // of his headphone cup (his head is too big to hold it any closer)
      const g = a.socket('socket_grip_L', _v);
      const ear = a.socket('socket_ear_L', _w);
      const neck = a.socket('socket_neck', _a);
      const side = _b.copy(ear).sub(neck).setY(0).normalize();
      const chin = _y.copy(neck).add(_z.set(0, 0.06, 0.18));
      const down = chin.sub(ear).normalize();
      const tucked = _z.copy(ear).addScaledVector(side, 0.05).addScaledVector(down, 0.045);
      const k = this.earAmt;
      this.handset.position.lerpVectors(g, tucked, k);
      // earpiece (+x) up toward the ear, cups (-y) facing his head
      _x.copy(down).negate();
      _x.lerp(_z.copy(ear).sub(g).normalize(), 1 - k).normalize();
      _y.copy(side).addScaledVector(_x, -side.dot(_x)).normalize();
      _z.crossVectors(_x, _y);
      _m.makeBasis(_x, _y, _z);
      this.handset.quaternion.setFromRotationMatrix(_m);
      this.handTo.copy(this.handset.position).addScaledVector(_x, -0.03);
    } else {
      this.handsetRest.decompose(this.handset.position, this.handset.quaternion, this.handset.scale);
      if (this.phone === 'ring') {
        // rattling on its cradle
        const k = Math.sin(s.engine.time * 46);
        this.handset.position.y += Math.abs(k) * 0.004;
        this.handset.rotation.z = k * 0.06;
      }
    }
    this.handset.scale.setScalar(Math.max(0.0001, this.fade));
    this.updateCord();
    // stamp: upright in his right hand, pad down
    const g = a.socket('socket_grip_R', _v);
    const k = 1 + 1.4 * this.stampGrow;
    this.stamp.position.copy(g);
    this.stamp.position.y += 0.006;
    this.stamp.rotation.set(0, 0.25, 0);
    const sq = this.stampSquash;
    this.stampSquash = Math.max(0, sq - 0.08);
    const pk = this.isLeaving ? this.fade : popIn(this.time - 0.05, 0.4) * (this.live ? 1 : 0);
    this.stamp.scale.set(k * (1 + 0.12 * sq), k * (1 - 0.18 * sq), k * (1 + 0.12 * sq)).multiplyScalar(Math.max(0.0001, pk));
    // a pinned ticket sits under the pad
    const tg = this.stampTarget;
    if (tg && tg.phase === 'pinned' && !tg.giant) {
      const pad = _w.copy(g);
      pad.y = RECORD_Y + 0.0012;
      tg.obj.position.x += (pad.x - tg.obj.position.x) * 0.25;
      tg.obj.position.z += (pad.z - tg.obj.position.z) * 0.25;
    }
  }

  private updateCord() {
    // coiled cord from the base to the handset's mouthpiece end
    const jack = _a.set(PHONE.x - 0.05, 0.403 + 0.012, PHONE.z + 0.01);
    const end = _b.set(-0.052, 0, 0).applyQuaternion(this.handset.quaternion).add(this.handset.position);
    const key = `${end.x.toFixed(3)},${end.y.toFixed(3)},${end.z.toFixed(3)}`;
    if (key === this.cordKey) return;
    this.cordKey = key;
    const mid = _w.lerpVectors(jack, end, 0.5);
    mid.y = Math.min(jack.y, end.y) - 0.02 - 0.04 * this.earAmt;
    mid.x -= 0.02;
    const spine = new THREE.CatmullRomCurve3([jack.clone(), mid.clone(), end.clone()]);
    const N = 150;
    const turns = 22;
    const pts: THREE.Vector3[] = [];
    const tan = new THREE.Vector3();
    const n1 = new THREE.Vector3();
    const n2 = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = spine.getPoint(u);
      spine.getTangent(u, tan);
      n1.set(0, 1, 0).cross(tan).normalize();
      if (n1.lengthSq() < 0.01) n1.set(1, 0, 0);
      n2.crossVectors(tan, n1).normalize();
      const ang = u * turns * Math.PI * 2;
      const rr = u < 0.06 || u > 0.94 ? 0 : 0.0045;
      pts.push(p.addScaledVector(n1, Math.cos(ang) * rr).addScaledVector(n2, Math.sin(ang) * rr));
    }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, 0.0016, 4, false);
    this.cord.geometry.dispose();
    this.cord.geometry = geo;
  }

  /** reduced motion: stamped and spiked, one ticket waiting */
  private still(s: Studio) {
    const d = s.deck!;
    d.motor = false;
    const t = this.tickets[3];
    if (t.phase !== 'ride') {
      t.phase = 'ride';
      t.obj.visible = true;
      t.land = d.angle - (TRAVEL - 0.6);
      t.stamped = false;
    }
    const trav = d.angle - t.land;
    d.recordFixed(RING, LAND_A - trav, t.obj.position);
    t.obj.position.y = RECORD_Y + 0.0012;
    t.obj.rotation.set(0, LAND_A - trav + Math.PI / 2, 0);
    t.obj.scale.setScalar(this.fade);
    for (const sp of this.spiked) sp.obj.scale.setScalar(this.fade);
    s.actor!.lookAt(t.obj.position, 2, 0.5, 0.6);
    this.leftAt.copy(KB_HAND);
    this.leftFinger.set(-0.15, -0.2, 1).normalize();
    this.leftPalm.copy(DOWN);
    this.earAmt = 0;
    this.handHeld = false;
  }

  /** where he looks between the scripted beats */
  private direct(s: Studio, dt: number) {
    const a = s.actor!;
    if (a.current === STAMP_CLIP || a.current === GIANT_CLIP) return;
    if (this.phone === 'ring' || this.phone === 'reach') return;
    // the next ticket coming round, mostly
    const t = this.tickets.find((x) => x.phase === 'ride' && !x.stamped) ?? (this.giant.phase === 'ride' ? this.giant : null);
    if (t && this.phone !== 'talk') a.lookAt(t.obj.position, 2, 0.3, 0.5);
    else if (this.typing > 0.5) a.lookAt(this.screenWorld, 2, 0.3, 0.6);
    this.glanceT -= dt;
    if (this.glanceT <= 0) {
      this.glanceT = 6 + Math.random() * 6;
      a.lookAt(s.visitor, 3, 0.8, 1);
    }
  }
}

export const desk = new Desk();

// ---------------------------------------------------------------- John

const STAMP_AT = 0.46; // seconds into the stamp clip when the pad meets the ticket
const _pole = new THREE.Vector3();
const _t = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

function guelphStance(p: Pose, a: Actor) {
  p.eyeLead = 0.8;
  p.add('spine', 7, 0, 0);
  p.add('chest', 5, 0, 0);
  p.add('neck', -4, 0, 0);
  p.add('head', -1, 0, 0);
  p.addPair('shoulder', 0, 0, -2);
  // right hand on the stamp, resting on the plate
  placeHand(p, a, 'R', STAMP_REST, v3(0.25, -0.35, 0.9), DOWN, pole(a, -0.8, 0.5, -0.8), 1, 0.012);
  p.grip('R', 0.85, 0.9, 0.7);
  // left hand: wherever the desk wants it (keys, phone, ear)
  const e = desk.earAmt;
  placeHand(p, a, 'L', desk.leftAt, desk.leftFinger, desk.leftPalm, pole(a, 0.8, 0.45 - 0.1 * e, -0.75), 1, 0.016);
  p.grip('L', 0.25 + 0.6 * e, 0.3 + 0.62 * e, 0.12 + 0.6 * e);
  // phone tucked against his headphones: head tilts into it, a listening nod
  p.add('head', 3 * e + Math.sin(a.time * 3.3) * 2.5 * e, -6 * e, -9 * e);
  p.add('neck', 0, -3 * e, -4 * e);
  p.addPair('shoulder', 0, 0, 2 * e);
  if (desk.giantCall && desk.phone === 'talk') p.setFace('flat', 0.6);
}

const UP_HIGH = (spot: THREE.Vector3, h: number) => _t.set(spot.x - 0.015, spot.y + STAMP_DROP + h, spot.z - 0.01);

const STAMP_Y = curve([
  [0, 0],
  [0.3, 0.13, 'out'],
  [0.36, 0.15],
  [STAMP_AT, 0, 'in'],
  [0.62, 0, 'hold'],
  [0.74, 0.05, 'out'],
  [1.25, 0],
]);

const STAMP_CLIP: Clip = {
  name: 'guelph.stamp',
  duration: 1.25,
  fadeIn: 0.12,
  fadeOut: 0.35,
  secondary: 0.4,
  events(t, prev) {
    const at = (x: number) => prev < x && t >= x;
    if (at(STAMP_AT)) desk.thump(false);
    if (at(0.66)) desk.flick();
  },
  pose(t, p, w, a) {
    const h = STAMP_Y(t);
    const go = env(t, 0, 0.22, 0.7, 1.1);
    // over the spot, then down with the ticket under it
    _t.copy(UP_HIGH(SPOT, h));
    _t.lerp(STAMP_REST, 1 - go);
    // the flick: a sideways swipe off toward the spike
    const fl = env(t, 0.6, 0.66, 0.7, 0.86);
    _t.x -= 0.03 * fl;
    placeHand(p, a, 'R', _t, v3(0.25 - 0.4 * fl, -0.35, 0.9), DOWN, pole(a, -0.8, 0.55, -0.8), w, 0.012);
    const slam = env(t, 0.36, STAMP_AT, 0.56, 0.7);
    p.add('chest', 4 * slam, 4 * slam, 0, w);
    p.add('spine', 2 * slam, 0, 0, w);
    p.setFace('browDown', 0.4 * slam, w);
    p.setFace('grin', 0.35 * slam, w);
  },
};

const GROW = curve([
  [2.5, 0],
  [2.78, 1.12, 'out'],
  [2.9, 1],
  [3.55, 1],
  [3.8, 0, 'inOut'],
]);
const GIANT_Y = curve([
  [0, 0],
  [0.32, 0.13, 'out'],
  [2.55, 0.14],
  [2.9, 0.19, 'out'],
  [3.0, 0.2],
  [3.08, 0.0, 'in'],
  [3.35, 0, 'hold'],
  [3.6, 0.06, 'out'],
  [4.3, 0],
]);
const GIANT_AT = 3.08;

const GIANT_CLIP: Clip = {
  name: 'guelph.giant',
  duration: 4.3,
  fadeIn: 0.15,
  fadeOut: 0.5,
  secondary: 0.5,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(desk.ticketWorld, 7, 0.5, 0.9);
    if (at(0.5)) a.lookAt(s.visitor, 8, 1.95, 1);
    if (at(2.45)) a.lookAt(desk.ticketWorld, 7, 1.3, 0.85);
    if (at(GIANT_AT - 0.08)) desk.slamFlat();
    if (at(GIANT_AT)) desk.thump(true);
    if (at(3.4)) desk.flick();
    if (at(3.75)) a.lookAt(s.visitor, 6, 0.5, 1);
  },
  pose(t, p, w, a) {
    desk.setStampGrow(GROW(t));
    const h = GIANT_Y(t);
    const go = env(t, 0, 0.3, 3.5, 4.0);
    _t.copy(UP_HIGH(GIANT_SPOT, h + STAMP_DROP * 1.4 * desk.stampGrow));
    _t.lerp(STAMP_REST, 1 - go);
    placeHand(p, a, 'R', _t, v3(0.25, -0.35, 0.9), DOWN, pole(a, -0.8, 0.55, -0.8), w, 0.012);
    // freeze, then the slow turn: the head goes first, very slowly, the body doesn't
    const look = env(t, 0.5, 1.7, 2.3, 2.6);
    p.setFace('flat', 0.95 * look, w);
    p.setFace('browDown', 0.15 * look, w);
    p.setFace('wide', 0.3 * env(t, 0.05, 0.15, 0.4, 0.6), w);
    p.setFace('browUp', 0.6 * env(t, 0.05, 0.15, 0.4, 0.6), w);
    // the wind-up and the slam: whole body
    const wind = env(t, 2.55, 2.9, 2.98, 3.08);
    const slam = env(t, 3.0, GIANT_AT, 3.3, 3.6);
    p.add('spine', -4 * wind + 4 * slam, 0, 0, w);
    p.add('chest', -5 * wind + 3 * slam, 5 * slam, 0, w);
    // keep his face up through the slam
    p.add('head', -7 * slam, 0, 0, w);
    p.add('neck', -3 * slam, 0, 0, w);
    p.root.y += (0.01 * wind - 0.008 * slam) * w;
    p.setFace('angry', 0.4 * wind + 0.2 * slam, w);
    p.setFace('grin', 0.6 * slam, w);
    // carry on
    const ok = env(t, 3.6, 3.75, 4.0, 4.3);
    p.setFace('happy', 0.5 * ok, w);
    p.add('head', 6 * Math.exp(-Math.pow((t - 3.9) / 0.08, 2)), 0, 0, w);
  },
};

export const GUELPH_CLIPS: Record<string, Clip> = { stamp: STAMP_CLIP, giant: GIANT_CLIP };

export function guelphEnter(s: Studio, instant: boolean) {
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
  s.letters!.show('U OF GUELPH', instant ? { instant: true } : { from: 'left', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => guelphStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('content');
}

export function guelphExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  desk.setStampGrow(0);
  s.actor!.stop();
}
