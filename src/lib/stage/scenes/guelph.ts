import * as THREE from 'three';
import { INK, Kit, Sculpture, toward } from './kit';
import { createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createInkMaterial, createPaperMaterial } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { clamp01, easeIn, easeOut, inOut, lerp, smooth } from './motion';
import { ISSUES, TICKET, drawFace, drawTicket } from './guelph.tickets';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * University of Guelph: a help desk in three things.
 *
 * Ring the bell and the printer sends up a ticket; the stamp comes down on it
 * like a hammer, and it is resolved. It stays there to be read until the bell
 * rings again and it goes onto the pile.
 */

// where things are (build_guelph.py has the same numbers)
const PX = -0.13;
const SLOT = { y: 0.44, z: -0.05 };
const TILT = (17 * Math.PI) / 180;
const CO = Math.cos(TILT);
const SI = Math.sin(TILT);
const W = 0.48;
const H = 0.564;
const BELL = { x: 0.72, z: 0, top: 0.24 };
const PILE = { x: -0.9, z: 0.02, y: 0.076 };
/** how much of a ticket stands above the slot when it is out (m) */
const FULL = H - 0.03;
/** the stamp's arm: raised, and on the ticket (rad) */
const UP = -2.62;
const HIT = 0.012;
/** the stamp's face: from the hinge, and how large (m) */
const FACE = { arm: 0.44, off: 0.0052 - 0.052, w: 0.284, h: 0.102 };
/** a ticket's life (s): it takes this long to come out, is looked at, stamped, and then to go onto the pile */
const PRINT = 0.62;
const FLY = 0.52;

const X = new THREE.Vector3(1, 0, 0);
const V = new THREE.Vector3();
const E = new THREE.Euler();
/** how a ticket leans on the rest, and how it lies on the pile */
const LEANS = new THREE.Quaternion().setFromAxisAngle(X, -TILT);

/** paper bends a little toward the viewer at its upper end */
const CURL = /* glsl */ `
uniform float uCurl;
void deform(inout vec3 p, inout vec3 n) {
  float s = p.y / ${H.toFixed(3)} + 0.5;
  p.z += uCurl * s * s;
  n = normalize(n - vec3(0.0, 2.0 * uCurl * s / ${H.toFixed(3)} * n.z, 0.0));
}
`;

interface Slip {
  mesh: THREE.Mesh;
  print: Print;
  curl: { value: number };
  /** in the printer, on the rest, in the air, on the pile */
  at: 'in' | 'out' | 'air' | 'pile';
  /** how far out of the slot, how far along its way */
  k: number;
  /** how it lies on the pile */
  turn: number;
  issue: number;
  no: number;
  angle: number;
}

export async function createGuelph(ctx: SceneContext): Promise<StageScene> {
  const s = new Guelph(ctx, 0);
  await s.build();
  return s;
}

class Guelph extends Sculpture {
  private fonts!: Fonts;
  private readonly slips: Slip[] = [];
  private lamp!: THREE.MeshBasicMaterial;
  private arm = UP;
  private count = 0;
  private busy = false;
  private again = false;
  private near = 0;
  private hovered = false;
  /** the button of the bell, how the bell rocks, and the printer's own shaking */
  private readonly knob = new Spring(0, { frequency: 7, damping: 0.5 });
  private readonly ring = new Spring(0, { frequency: 11, damping: 0.09 });
  private readonly jolt = new Spring(0, { frequency: 8, damping: 0.28 });
  private hum = 0;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.46, el: 14 } : { top: 1.5, el: 12.5 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'guelph'), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    this.lamp = new THREE.MeshBasicMaterial({ color: '#16834C' });
    kit.get('lamp').material = this.lamp;
    const first = kit.get('ticket');
    for (let i = 0; i < 3; i++) {
      const print = createPrint(TICKET.w, TICKET.h, 1.6);
      const curl = { value: 0 };
      const mat = kit.own(createPaperMaterial(print.texture, { deform: CURL }, { uCurl: curl }));
      const mesh = i ? new THREE.Mesh(first.geometry, mat) : first;
      mesh.material = mat;
      mesh.name = `ticket_${i}`;
      kit.line(mesh, 0.9);
      this.art.add(mesh);
      this.slips.push({ mesh, print, curl, at: 'in', k: 0, turn: 0, issue: 0, no: 0, angle: 0 });
    }
    this.face();
    const call = { cursor: 'pointer', click: () => this.call(), hover: (on: boolean) => (this.hovered = on) };
    this.part(['base', 'dome', 'knob'], call);
    this.part(['body', 'rest'], { cursor: 'pointer', click: () => this.call() });
    this.actions.push({ id: 'ring', label: 'Ring the service bell', run: () => this.call() });
    this.lay();
  }

  /** the word on the stamp, as stamps have it: the wrong way round until it is printed */
  private face() {
    const { kit } = this;
    const print = createPrint(284, 102, 1);
    print.draw((g, w, h) => drawFace(g, w, h, this.fonts));
    const geo = new THREE.PlaneGeometry(FACE.w, FACE.h).rotateY(Math.PI);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    geo.rotateX(-TILT).translate(0, -FACE.arm * CO + FACE.off * SI, FACE.arm * SI + FACE.off * CO);
    const mat = createInkMaterial(
      {
        light: ['#0E6338', '#0E6338'],
        dark: INK.shell.dark,
        edge: 0,
        mapped: true,
        paint: /* glsl */ `
uniform sampler2D uFace;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  hi = mix(hi, vec3(0.128, 0.638, 0.292), texture2D(uFace, vMap).r);
}
`,
      },
      { uFace: { value: print.texture } },
    );
    const mesh = new THREE.Mesh(geo, kit.own(mat));
    mesh.name = 'face';
    kit.get('hammer').add(mesh);
  }

  /** one ticket on the rest, one on the pile */
  private lay() {
    this.tasks.clear();
    this.busy = this.again = false;
    this.arm = UP;
    this.hum = 0;
    this.count = 214;
    const [a, b, c] = this.slips;
    this.write(a, 0, true);
    a.at = 'out';
    a.k = 1;
    this.write(b, 3, true);
    b.no--;
    b.at = 'pile';
    b.k = 1;
    b.turn = -0.3;
    c.at = 'in';
    this.pose();
  }

  private write(s: Slip, issue: number, done: boolean) {
    s.issue = issue % ISSUES.length;
    s.no = this.count;
    s.angle = -0.07 - 0.05 * Math.sin(this.count * 2.3);
    this.draw(s, done);
  }

  private draw(s: Slip, done: boolean) {
    s.print.draw((g, w, h) => drawTicket(g, w, h, ISSUES[s.issue], s.no, done ? s.angle : null, this.fonts));
  }

  // -------------------------------------------------------------------------
  // the bell
  // -------------------------------------------------------------------------

  private call() {
    this.knob.velocity = -34;
    this.ring.velocity += 9;
    if (this.busy) {
      // it was heard: one more after this one
      this.again = true;
      return;
    }
    this.serve();
  }

  private serve() {
    this.busy = true;
    this.again = false;
    const old = this.slips.find((s) => s.at === 'out')!;
    const next = this.slips.find((s) => s.at === 'in')!;
    const under = this.slips.find((s) => s.at === 'pile');
    this.count++;
    this.write(next, old.issue + 1, false);
    const issue = ISSUES[next.issue];
    if (this.reduced) {
      this.draw(next, true);
      if (under) under.at = 'in';
      Object.assign(old, { at: 'pile', k: 1, turn: 0.2 * Math.sin(this.count * 1.7) - 0.3 });
      Object.assign(next, { at: 'out', k: 1 });
      this.busy = false;
      this.ctx.say(`A ticket: ${issue.text} Resolved: ${issue.fix}`);
      return;
    }
    old.at = 'air';
    old.k = 0;
    old.turn = 0.2 * Math.sin(this.count * 1.7) - 0.3;
    this.tasks.run('fly', FLY, (u) => (old.k = u), () => {
      old.at = 'pile';
      old.k = 1;
      if (under) under.at = 'in';
    }, 0.06);
    next.at = 'out';
    next.k = 0;
    this.lamp.color.set('#65D994');
    // it comes out in short pulls, as printers do
    this.tasks.run('print', PRINT, (u) => {
      const n = 7;
      const i = Math.min(n - 1, Math.floor(u * n));
      next.k = (i + smooth(clamp01((u * n - i) * 1.35))) / n;
      this.hum = u < 1 ? 1 : 0;
    }, () => ((this.hum = 0), this.lamp.color.set('#16834C')), 0.32);
    const at = 0.32 + PRINT + 0.3;
    // the hammer draws back a little, and comes down
    this.tasks.run('hammer', 0.24, (u) => (this.arm = u < 0.35 ? UP - 0.16 * Math.sin((Math.PI / 2) * (u / 0.35)) : lerp(UP - 0.16, HIT, easeIn((u - 0.35) / 0.65))), () => {
      this.jolt.velocity -= 2.6;
      this.draw(next, true);
      this.ctx.say(`A ticket: ${issue.text} Resolved: ${issue.fix}`);
      this.tasks.run('raise', 0.42, (u) => (this.arm = lerp(HIT, UP, inOut(u))), () => {
        this.busy = false;
        if (this.again) this.serve();
      }, 0.1);
    }, at);
  }

  protected begin(mode: EnterMode) {
    this.lay();
    // the first time somebody has just rung
    if (mode === 'first') this.tasks.after('ring', 0.45, () => this.call());
  }

  protected tick(dt: number, _m: Motion) {
    this.near = toward(this.near, this.hovered ? 1 : 0, 14, dt);
    // a hand near the bell already weighs on its button
    this.knob.target = -this.near * 0.35;
    for (const s of [this.knob, this.ring, this.jolt]) s.step(dt);
    this.pose();
  }

  private pose() {
    const { kit } = this;
    kit.get('hammer').rotation.x = this.arm;
    kit.get('knob').position.y = BELL.top + Math.max(-0.027, Math.min(0, this.knob.value * 0.027));
    const dome = kit.get('dome');
    dome.rotation.z = this.ring.value * 0.05;
    dome.rotation.x = this.ring.value * 0.02;
    const body = kit.get('body');
    const shake = this.hum * 0.0016 * Math.sin(this.t * 95);
    const down = this.jolt.value * 0.02;
    body.position.set(PX + shake, down < 0 ? down * 0.4 : down, body.position.z);
    body.rotation.x = -this.jolt.value * 0.03;
    for (const s of this.slips) this.place(s, shake);
  }

  private onRest(k: number, out: THREE.Vector3) {
    const s = (k - 1) * (FULL + 0.02) + FULL - H / 2;
    return out.set(PX, SLOT.y + s * CO + 0.006 * SI, SLOT.z - s * SI + 0.006 * CO);
  }

  private place(s: Slip, shake: number) {
    const { mesh } = s;
    mesh.visible = s.at !== 'in';
    if (s.at === 'out') {
      this.onRest(s.k, mesh.position);
      mesh.position.x += shake;
      mesh.quaternion.copy(LEANS);
      s.curl.value = 0.016 * s.k;
      return;
    }
    const lies = E.set(-Math.PI / 2, 0, s.turn, 'YXZ');
    const flat = Q1.setFromEuler(lies);
    if (s.at === 'pile') {
      mesh.position.set(PILE.x, PILE.y + 0.004, PILE.z);
      mesh.quaternion.copy(flat);
      s.curl.value = 0.012;
      return;
    }
    if (s.at !== 'air') return;
    // up out of the slot, over, and down onto the pile
    const u = s.k;
    const from = this.onRest(1, V);
    const e = inOut(u);
    mesh.position.set(lerp(from.x, PILE.x, e), lerp(from.y, PILE.y + 0.004, easeIn(u) * 0.6 + e * 0.4) + 0.36 * Math.sin(Math.PI * Math.min(1, u * 1.05)) * (1 - u * 0.25), lerp(from.z, PILE.z, easeOut(u)));
    mesh.quaternion.slerpQuaternions(LEANS, flat, smooth(u));
    s.curl.value = 0.016 + 0.13 * Math.sin(Math.PI * u) * (1 - u);
  }

  shadows(pen: ShadowPen) {
    pen(PX, -0.04, 0.4, 0.34, 0, 0.95, 1);
    pen(BELL.x, BELL.z, 0.24, 0.24, 0, 0.95);
    pen(PILE.x, PILE.z, 0.27, 0.31, -0.3, 0.8, 1);
  }

  dispose() {
    this.lamp.dispose();
    super.dispose();
  }
}

const Q1 = new THREE.Quaternion();
