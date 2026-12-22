import * as THREE from 'three';
import { Kit, Sculpture, TONE, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { addOutlineNormals, createHullMaterial, createSolidMaterial } from '../stipple/materials';
import { Sheet } from '../stipple/sheet';
import { Spring } from '../../motion/spring';
import { clamp01, easeIn, easeOut, inOut, lerp, smooth } from './motion';
import { CAPS, ISSUES, KEY, KEYS, LCD, TICKET, drawCaps, drawLcd, drawSticker, drawTicket, type Issue, type Mark } from './guelph.tickets';
import type { View } from '../camera';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * University of Guelph: a help desk whose printer never stops.
 *
 * Tickets climb out of the printer onto an easel, a stamp swings down like a
 * mousetrap and leaves RESOLVED on them, and they fly onto the pile. The pile
 * leans further with every one, until it doesn't.
 *
 * A visitor can pull the paper (another one comes at once), let the stamp
 * down, ring the bell, look at a ticket, type one of their own, and, of
 * course, turn it off and on again.
 */

const DY = 0.34;
const PX = -0.46;
const TILT = (22 * Math.PI) / 180;
const CO = Math.cos(TILT);
const SI = Math.sin(TILT);
const SLOT = { y: 0.625, z: 0.055 };
const W = TICKET.w / 1000;
const H = TICKET.h / 1000;
/** a ticket that is all the way out, and where on the easel the stamp lands */
const FULL = 0.5;
const LANDS = 0.2;
/** how far off the easel the paper runs */
const OFF = 0.026;
/** the arm: up and waiting, and hanging without power */
const UP = (-152 * Math.PI) / 180;
const LIMP = (-14 * Math.PI) / 180;
const ROLL = 0.112;
const PILE = { x: 0.34, z: -0.175 };
const THICK = 0.011;
/** how many sheets the pile can take, and how many are there to begin with */
const MOST = 50;
const FOUND = 34;
const LOOSE = 52;
const DESK = { x: 0, z: -0.02, hx: 0.92, hz: 0.4 };
const BELL = { x: 0.785, z: 0.19 };

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const Q = new THREE.Quaternion();
const M = new THREE.Matrix4();
const E = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

/** something flat that falls through the air */
interface Flat {
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  yaw: number;
  phase: number;
  rest: boolean;
  /** what it lies on, once it lies */
  t: number;
}

const flat = (): Flat => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), yaw: 0, phase: Math.random() * 9, rest: false, t: 0 });

type Mode = 'off' | 'easel' | 'fly' | 'top' | 'hand' | 'loose' | 'show';

interface Slip extends Flat {
  sheet: Sheet;
  node: THREE.Group;
  print: Print;
  issue: Issue;
  no: number;
  marks: Mark[];
  mode: Mode;
  /** how much of it has come out (m) */
  f: number;
  curl: number;
  size: number;
  p0: THREE.Vector3;
  q0: THREE.Quaternion;
}

export async function createGuelph(ctx: SceneContext): Promise<StageScene> {
  const s = new Guelph(ctx, 160);
  await s.build();
  return s;
}

class Guelph extends Sculpture {
  readonly origin = new THREE.Vector3(-0.2, 0.9, 0.1);
  private fonts!: Fonts;
  private readonly slips: Slip[] = [];
  /** the one on the easel */
  private cur: Slip | null = null;
  private pulled = false;
  private gap = 0.2;
  private queue = 0;
  private next = 0;
  private count = 30;
  private typed: Issue | null = null;

  private readonly arm = new Spring(UP, { frequency: 2.4, damping: 0.32 });
  private swinging = false;
  private readonly sign = new Spring(0, { frequency: 1.5, damping: 0.13 });
  private readonly cut = new Spring(0, { frequency: 9, damping: 0.4 });

  private pile!: THREE.InstancedMesh;
  private pileHull!: THREE.InstancedMesh;
  private high = 0;
  private readonly lie = Array.from({ length: MOST + 2 }, () => ({ x: 0, z: 0, yaw: 0 }));
  private readonly wobble = new Spring(0, { frequency: 1.7, damping: 0.16 });
  private falling = false;

  private sheets!: THREE.InstancedMesh;
  private readonly loose: (Flat & { on: boolean; issue: number; size: number })[] = [];
  private spare = 0;
  private yaw = 0;

  private on = true;
  private lcd!: Print;
  private message: string | null = null;
  private text = '';
  private dirty = true;
  private rings = 0;
  private readonly ding = new Spring(0, { frequency: 11, damping: 0.08 });
  private readonly plunge = new Spring(0, { frequency: 8, damping: 0.5 });
  private readonly feedKey = new Spring(0, { frequency: 7, damping: 0.6 });
  private readonly rocker = new Spring(1, { frequency: 7, damping: 0.6 });

  private keys!: THREE.BufferGeometry;
  private readonly press = KEYS.map(() => new Spring(0, { frequency: 7.5, damping: 0.55 }));
  private keyDown = -1;

  private shown: Slip | null = null;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.5, el: 13 } : { top: 1.54, el: 11.5 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'guelph', { '@shell': { albedo: 1.14 }, '@mid': { albedo: 0.8 }, '@dark': { albedo: 0.4 } }), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    this.lcd = createPrint(LCD.w, LCD.h, 1.5);
    kit.get('lcd').material = kit.own(createPicture(this.lcd.texture, { gloss: 0.3 }));
    (kit.uniforms('pad').uTintColor.value as THREE.Color).set('#26D980');
    kit.uniforms('pad').uTint.value = 1;
    const sticker = createPrint(320, 80, 1);
    sticker.draw((g, w, h) => drawSticker(g, w, h, fonts));
    kit.get('sticker').material = kit.own(createPicture(sticker.texture, { lit: 0.5 }));

    for (let i = 0; i < 6; i++) {
      const print = createPrint(TICKET.w, TICKET.h, 1.3);
      const mat = kit.own(createPicture(print.texture, { lit: 0.3, back: '#EDEBE3' }));
      const sheet = new Sheet(W, H, mat, 10, 18);
      const node = new THREE.Group();
      node.add(sheet.mesh);
      node.visible = false;
      kit.root.add(node);
      const s: Slip = {
        ...flat(),
        sheet,
        node,
        print,
        issue: ISSUES[0],
        no: 0,
        marks: [],
        mode: 'off',
        f: 0,
        curl: 0,
        size: 1,
        p0: new THREE.Vector3(),
        q0: new THREE.Quaternion(),
      };
      this.slips.push(s);
      this.parts.push({
        meshes: [sheet.mesh],
        hint: () => (this.shown === s ? 'Put back' : s.mode === 'easel' ? 'Pull' : 'Read'),
        cursor: 'grab',
        liftable: true,
        click: () => (this.shown === s ? this.unshow() : this.show(s)),
        grab: (hand) => (s.mode === 'easel' ? this.pull(s, hand) : this.carry(s, hand)),
      });
    }
    this.stack();
    this.scatter();
    this.typewriter();
    this.handles();
    this.settle(FOUND);
    this.tick(0, this.motion);
  }

  /** the pile: many copies of one sheet, with ink between them */
  private stack() {
    const g = new THREE.BoxGeometry(W, THICK * 0.94, H);
    const mat = createSolidMaterial({ face: TONE.white as [string, string], side: TONE.white as [string, string], faceAxis: [0, 1, 0], spec: 0, poked: true });
    this.kit.own(mat);
    addOutlineNormals(g);
    this.pile = new THREE.InstancedMesh(g, mat, MOST + 2);
    this.pileHull = new THREE.InstancedMesh(g, createHullMaterial(0.8), MOST + 2);
    this.pileHull.instanceMatrix = this.pile.instanceMatrix;
    this.pile.frustumCulled = this.pileHull.frustumCulled = false;
    this.pile.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.kit.root.add(this.pile, this.pileHull);
    this.lie.forEach((l) => this.toss(l));
    const hit = new THREE.Mesh(new THREE.BoxGeometry(W * 1.06, 1, H * 1.02), new THREE.MeshBasicMaterial({ visible: false }));
    hit.name = 'hit_pile';
    this.kit.root.add(hit);
    this.hitPile = hit;
    this.parts.push({ meshes: [hit], hint: 'Push', click: () => this.nudge() });
  }
  private hitPile!: THREE.Mesh;

  private toss(l: { x: number; z: number; yaw: number }) {
    l.x = (Math.random() - 0.5) * 0.022;
    l.z = (Math.random() - 0.5) * 0.022;
    l.yaw = (Math.random() - 0.5) * 0.13;
  }

  /** what is left of a pile that has fallen over */
  private scatter() {
    const atlas = createPrint(TICKET.w * ISSUES.length, TICKET.h, 0.6);
    atlas.draw((g) => {
      ISSUES.forEach((issue, i) => {
        g.save();
        g.translate(i * TICKET.w, 0);
        g.beginPath();
        g.rect(0, 0, TICKET.w, TICKET.h);
        g.clip();
        drawTicket(g, TICKET.w, TICKET.h, issue, 11 + i, [{ x: 192 + (i % 3) * 14, y: 296 + (i % 2) * 10, a: -0.16 + (i % 4) * 0.08 }], this.fonts);
        g.restore();
      });
    });
    const g = new THREE.PlaneGeometry(W, H, 4, 4);
    // a sheet that has been through a printer is never quite flat
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * (p.getY(i) / H) ** 2 + 0.02 * (p.getX(i) / W) ** 2);
    g.computeVertexNormals();
    const cells = new Float32Array(LOOSE * 4);
    for (let i = 0; i < LOOSE; i++) cells.set([(i % ISSUES.length) / ISSUES.length, 0, 1 / ISSUES.length, 1], i * 4);
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4));
    const mat = this.kit.own(createPicture(atlas.texture, { lit: 0.4, back: '#E6E4DC', cells: true }));
    this.sheets = new THREE.InstancedMesh(g, mat, LOOSE);
    this.sheets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sheets.frustumCulled = false;
    this.kit.root.add(this.sheets);
    for (let i = 0; i < LOOSE; i++) this.loose.push({ ...flat(), on: false, issue: i % ISSUES.length, size: 0 });
    this.parts.push({
      meshes: [this.sheets],
      hint: 'Read',
      click: (at) => {
        let best: (typeof this.loose)[number] | null = null;
        for (const o of this.loose) if (o.on && (!best || o.p.distanceToSquared(at) < best.p.distanceToSquared(at))) best = o;
        const s = best && this.slips.find((x) => x.mode === 'off');
        if (!best || !s) return;
        best.on = false;
        best.size = 0;
        this.write(s, ISSUES[best.issue], 11 + best.issue, [{ x: 196, y: 300, a: -0.12 }]);
        s.p.copy(best.p);
        s.q.copy(best.q);
        this.show(s);
      },
    });
  }

  /** the keys, one mesh for all of them: a key that goes down moves its own corners */
  private typewriter() {
    const { kit, fonts } = this;
    const caps = createPrint(CAPS.cols * CAPS.px, CAPS.rows * CAPS.px, 1);
    caps.draw((g, w, h) => drawCaps(g, w, h, fonts));
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], t: [number, number, number, number]) => {
      const k = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      for (let i = 0; i < 4; i++) nor.push(...n);
      // cells are counted from the top of the picture
      const [c0, r0, cw, ch] = t;
      const u0 = c0 / CAPS.cols;
      const u1 = (c0 + cw) / CAPS.cols;
      const v0 = 1 - (r0 + ch) / CAPS.rows;
      const v1 = 1 - r0 / CAPS.rows;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    const inset = 0.0055;
    for (const key of KEYS) {
      const w = key.w / 2;
      const d = (KEY.pitch - KEY.gap) / 2;
      const [x0, x1, z0, z1] = [key.x - w, key.x + w, key.z - d, key.z + d];
      const [a0, a1, b0, b1] = [x0 + inset, x1 - inset, z0 + inset * 0.7, z1 - inset * 1.3];
      const y = KEY.high;
      const b = 0.002;
      const green = key.c === '\n';
      const plain: [number, number, number, number] = [green ? 5 : 1, 4.3, 1, 0.4];
      quad([a0, y, b1], [a1, y, b1], [a1, y, b0], [a0, y, b0], [0, 1, 0], [key.cell[0] + 0.04, key.cell[1] + 0.04, key.cell[2] - 0.08, 0.92]);
      quad([x0, b, z1], [x1, b, z1], [a1, y, b1], [a0, y, b1], [0, 0.32, 0.95], plain);
      quad([x1, b, z0], [x0, b, z0], [a0, y, b0], [a1, y, b0], [0, 0.2, -0.98], plain);
      quad([x1, b, z1], [x1, b, z0], [a1, y, b0], [a1, y, b1], [0.95, 0.32, 0], plain);
      quad([x0, b, z0], [x0, b, z1], [a0, y, b1], [a0, y, b0], [-0.95, 0.32, 0], plain);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    g.userData.rest = new Float32Array(pos);
    this.keys = g;
    const mesh = new THREE.Mesh(g, kit.own(createPicture(caps.texture, { lit: 0.9 })));
    mesh.name = 'caps';
    mesh.position.y = 0.0095;
    kit.get('keys').add(mesh);
  }

  private handles() {
    const kit = this.kit;
    this.part('hit_hammer', { hint: 'Stamp', tint: ['block'], click: () => this.swing(true) });
    this.part('hit_feed', { hint: 'Next ticket', tint: [], click: () => this.more() });
    this.part('hit_rocker', { hint: () => (this.on ? 'Turn it off' : 'And on again'), tint: [], click: () => this.power(!this.on) });
    this.part('hit_keys', {
      hint: () => (this.text ? 'Enter to print' : 'Type a ticket'),
      click: (at) => {
        kit.get('keys').worldToLocal(this.art.localToWorld(V.copy(at)));
        let best = 0;
        let near = 9;
        KEYS.forEach((k, i) => {
          const d = Math.max(0, Math.abs(V.x - k.x) - k.w / 2) + Math.max(0, Math.abs(V.z - k.z) - KEY.pitch / 2);
          if (d < near) {
            near = d;
            best = i;
          }
        });
        this.type(best);
      },
    });
    this.part('hit_bell', { hint: 'Ring', tint: [], click: () => this.ring() });
    this.part('hit_tangle', { hint: 'Untangle', click: (at) => this.ctx.poke(at, 1.1) });
    this.part('hit_strip', { hint: 'Plugged into itself', click: (at) => this.ctx.poke(at, 0.8) });
    this.actions.push(
      { id: 'bell', label: 'Ring the bell for another ticket', run: () => this.ring() },
      { id: 'stamp', label: 'Stamp the ticket', run: () => this.swing(true) },
      { id: 'read', label: 'Read the ticket on top', run: () => (this.shown ? this.unshow() : this.show(this.slips.find((s) => s.mode === 'top') ?? this.cur)) },
      { id: 'power', label: 'Turn the printer off and on again', run: () => this.power(!this.on) },
    );
  }

  // -------------------------------------------------------------------------
  // what it can do
  // -------------------------------------------------------------------------

  private write(s: Slip, issue: Issue, no: number, marks: Mark[] = []) {
    s.issue = issue;
    s.no = no;
    s.marks = marks;
    s.print.draw((g, w, h) => drawTicket(g, w, h, issue, no, marks, this.fonts));
  }

  /** a new ticket starts to come out */
  private fresh() {
    const s = this.slips.find((x) => x.mode === 'off');
    if (!s) return;
    this.count++;
    this.dirty = true;
    const issue = this.typed ?? ISSUES[this.next++ % ISSUES.length];
    this.typed = null;
    this.write(s, issue, this.count);
    s.mode = 'easel';
    s.f = 0.02;
    s.t = 0;
    s.curl = 0;
    s.size = 1;
    this.cur = s;
  }

  private more() {
    this.feedKey.kick(-24);
    if (!this.on) return;
    this.queue = Math.min(6, this.queue + 1);
    this.gap = 0;
    this.ctx.say('Another ticket.');
  }

  private ring() {
    this.plunge.kick(-30);
    this.ding.kick(9);
    this.ctx.poke(V.set(BELL.x, DY + 0.08, BELL.z), 0.45);
    this.rings++;
    this.tasks.after('quiet', 1.6, () => (this.rings = 0));
    if (!this.on) return;
    this.queue = Math.min(8, this.queue + 1);
    this.gap = 0;
    if (this.rings === 4) this.flash('One at a time.');
    this.ctx.say('Ding. Another ticket.');
  }

  /** the display says something for a moment */
  private flash(text: string, sec = 1.8) {
    this.message = text;
    this.dirty = true;
    this.tasks.after('flash', sec, () => {
      this.message = null;
      this.dirty = true;
    });
  }

  private power(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.rocker.target = on ? 1 : -1;
    this.ctx.say(on ? 'The printer is on again. It works now.' : 'The printer is off.');
    if (on) {
      this.tasks.stop('again');
      this.arm.config = { frequency: 2.4, damping: 0.32 };
      this.arm.target = UP;
      this.flash('It works now.', 1.6);
      this.gap = 0.9;
    } else {
      // without power the arm just drops
      this.tasks.stop('swing');
      this.swinging = false;
      this.arm.config = { frequency: 1.1, damping: 0.22 };
      this.arm.target = LIMP;
      this.queue = 0;
      this.tasks.after('again', 6, () => this.power(true));
    }
    this.dirty = true;
  }

  private type(i: number) {
    this.press[i].kick(-46);
    this.keyDown = i;
    if (!this.on) return;
    const c = KEYS[i].c;
    if (c === '\n') {
      const text = this.text.trim();
      this.text = '';
      if (text) {
        const s = text.charAt(0) + text.slice(1).toLowerCase();
        this.typed = { text: s, fix: /HELLO|HI\b/.test(text) ? 'Hello to you.' : /OFF|ON/.test(text) ? 'That usually helps.' : 'Looking into it.' };
        this.queue = Math.max(1, this.queue);
        this.gap = 0;
        this.flash('Printing...', 1.2);
      } else this.more();
      return;
    }
    if (c === '\b') this.text = this.text.slice(0, -1);
    else if (this.text.length < 26) this.text += c;
    this.message = null;
    this.dirty = true;
    this.tasks.after('forget', 9, () => {
      this.text = '';
      this.dirty = true;
    });
  }

  /** the stamp comes down, whether or not there is anything under it */
  private swing(asked = false) {
    if (this.swinging || !this.on) return;
    this.swinging = true;
    const from = this.arm.value;
    this.tasks.run(
      'swing',
      0.27,
      (_u, t) => {
        const back = UP - 0.16;
        this.arm.value = t < 0.12 ? lerp(from, back, easeOut(t / 0.12)) : lerp(back, 0, easeIn(clamp01((t - 0.12) / 0.13)));
        this.arm.velocity = 0;
      },
      () => {
        this.arm.value = 0;
        this.hit(asked);
        this.tasks.after('lift', 0.09, () => {
          this.swinging = false;
          this.arm.target = UP;
          this.arm.velocity = -9;
        });
      },
    );
  }

  private hit(asked: boolean) {
    const s = this.cur;
    if (s && s.f > LANDS - 0.02) {
      s.marks.push({ x: 200 + (Math.random() - 0.5) * 18, y: (s.f - LANDS) * 1000 + (Math.random() - 0.5) * 12, a: -0.09 + (Math.random() - 0.5) * 0.13 });
      this.write(s, s.issue, s.no, s.marks);
      if (asked) this.ctx.say(`${s.issue.text} Resolved. ${s.issue.fix}`);
    }
    V.set(PX, SLOT.y + LANDS * CO, SLOT.z - LANDS * SI + 0.03);
    this.ctx.poke(V, asked ? 0.9 : 0.5);
    this.ctx.kick(asked ? 0.7 : 0.18);
    if (asked) this.ctx.push(V.set(PX, 0, 1.2), 0.9, 0.35);
    this.sign.kick(asked ? 2.6 : 1.1);
    this.wobble.kick(asked ? 0.9 : 0.35);
    for (const o of this.loose) if (o.on && o.rest && Math.random() < 0.4 && asked) (o.v.y = 0.5 + Math.random() * 0.5), (o.rest = false);
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.spawn({ x: PX + Math.cos(a) * 0.14, y: SLOT.y + LANDS * CO + Math.sin(a) * 0.05, z: SLOT.z - LANDS * SI + 0.03, vx: Math.cos(a) * (0.4 + Math.random() * 0.5), vy: Math.sin(a) * 0.4 + 0.2, vz: 0.2 + Math.random() * 0.3, life: 0.5, size: 0.8 + Math.random() * 0.7, g: 0.8, drag: 2 });
    }
  }

  // -------------------------------------------------------------------------
  // tickets
  // -------------------------------------------------------------------------

  /** where a ticket on the easel is, as a flat thing in the room */
  private poseOnEasel(s: Slip) {
    const mid = s.f - H / 2;
    s.p.set(PX, SLOT.y + mid * CO + OFF * SI, SLOT.z - mid * SI + OFF * CO);
    s.q.setFromAxisAngle(X, -TILT);
  }

  private topOf() {
    return DY + this.high * THICK;
  }

  /** off the easel and through the air to the pile */
  private send(s: Slip, dur = 0.6) {
    if (s.mode === 'easel') this.poseOnEasel(s);
    if (this.cur === s) this.cur = null;
    s.mode = 'fly';
    s.t = 0;
    s.p0.copy(s.p);
    s.q0.copy(s.q);
    s.yaw = (Math.random() - 0.5) * 0.22;
    s.phase = Math.random() < 0.5 ? -1 : 1;
    this.tasks.run(
      `fly${this.slips.indexOf(s)}`,
      dur,
      (u) => {
        const k = inOut(u) * 0.75 + u * u * 0.25;
        V.set(PILE.x, this.topOf() + 0.004, PILE.z);
        s.p.lerpVectors(s.p0, V, k);
        s.p.y += Math.sin(u * Math.PI) * (0.2 + Math.max(0, V.y - s.p0.y) * 0.4);
        // off the easel first, then across
        s.p.z += Math.sin(Math.min(1, u * 1.25) * Math.PI) * 0.2;
        E.set(-Math.PI / 2, 0, s.yaw, 'YXZ');
        Q.setFromEuler(E);
        s.q.slerpQuaternions(s.q0, Q, smooth(u));
        s.q.multiply(Q.setFromAxisAngle(Y, Math.sin(u * Math.PI) * 0.7 * s.phase));
        s.curl = Math.sin(u * Math.PI) * 0.085;
        s.size = lerp(s.size, 1, u);
      },
      () => this.land(s),
    );
  }

  private land(s: Slip) {
    // the one that was on top is one of many now
    for (const o of this.slips) if (o.mode === 'top') this.free(o);
    s.mode = 'top';
    s.curl = 0.012;
    s.size = 1;
    const l = this.lie[this.high];
    this.toss(l);
    s.yaw = l.yaw;
    this.high++;
    this.wobble.kick(0.25);
    for (let i = 0; i < 7; i++)
      this.fx.spawn({ x: PILE.x + (Math.random() - 0.5) * 0.4, y: this.topOf() - 0.01, z: PILE.z + 0.22, vx: (Math.random() - 0.5) * 0.7, vy: 0.1 + Math.random() * 0.2, vz: 0.2 + Math.random() * 0.3, life: 0.45, size: 0.8, g: 0.3, drag: 3 });
    if (this.high >= MOST) this.topple();
  }

  private free(s: Slip) {
    s.mode = 'off';
    s.node.visible = false;
    if (this.cur === s) this.cur = null;
  }

  private nudge() {
    this.wobble.kick(1.6);
    if (this.high > 14 && Math.random() < 0.4 + this.high / 60) this.topple();
  }

  /** the pile has had enough */
  private topple() {
    if (this.falling) return;
    this.falling = true;
    this.wobble.kick(2.6);
    this.flash('Oh no.', 2);
    this.ctx.say('The pile of tickets falls over.');
    this.tasks.after('fall', 0.34, () => {
      const keep = 9;
      const dir = 0.4 + Math.random() * 0.5;
      const top = this.slips.find((s) => s.mode === 'top');
      if (top) this.free(top);
      for (let i = this.high - 1; i >= keep; i--) {
        const k = (i - keep) / (MOST - keep);
        this.placed(i, V, U);
        this.drift(V.x, V.y, V.z, this.lie[i].yaw).v.set(Math.sin(dir) * (0.5 + k * 1.7) + (Math.random() - 0.5) * 0.9, 0.3 + k * 0.7 + Math.random() * 0.4, Math.cos(dir) * (0.5 + k * 1.9) + (Math.random() - 0.5) * 0.9);
      }
      this.high = Math.min(this.high, keep);
      this.ctx.kick(0.5);
      this.ctx.push(V.set(0.5, 0, 1.1), 1.1, 0.8);
      this.falling = false;
    });
  }

  /** a sheet that isn't on the pile any more */
  private drift(x: number, y: number, z: number, yaw: number) {
    const o = this.loose[this.spare++ % LOOSE];
    o.on = true;
    o.rest = false;
    o.size = 1;
    o.t = 0;
    o.yaw = yaw;
    o.phase = Math.random() * 9;
    o.p.set(x, y, z);
    E.set(-Math.PI / 2, 0, yaw, 'YXZ');
    o.q.setFromEuler(E);
    return o;
  }

  private overPile(x: number, z: number) {
    return Math.abs(x - PILE.x) < W * 0.55 && Math.abs(z - PILE.z) < H * 0.52;
  }

  /** how high something flat lies at a place */
  private floorAt(x: number, z: number) {
    if (this.overPile(x, z)) return this.topOf();
    if (Math.hypot(x - BELL.x, z - BELL.z) < 0.16) return DY + 0.07;
    if (Math.abs(x - 0.285) < 0.42 && Math.abs(z - 0.215) < 0.2) return DY + 0.066;
    if (Math.abs(x - DESK.x) < DESK.hx && Math.abs(z - DESK.z) < DESK.hz) return DY;
    return Math.hypot(x, z) < 1.84 ? 0 : -0.24;
  }

  /** paper falls the way paper falls; true when it has come to rest */
  private flutter(o: Flat, dt: number, lift = 0) {
    o.t += dt;
    if (o.rest) return true;
    const s = Math.sin(o.t * 5.2 + o.phase);
    o.v.y -= 7.4 * dt;
    // it rides on the air once it has slowed down
    o.v.y += Math.max(0, -o.v.y - 0.55) * Math.min(1, dt * 11);
    o.v.x += (Math.cos(o.phase * 3) * s * 2.6 - o.v.x * 1.5) * dt;
    o.v.z += (Math.sin(o.phase * 3) * s * 2.6 - o.v.z * 1.5) * dt;
    o.p.addScaledVector(o.v, dt);
    o.yaw += Math.sin(o.phase) * dt * 1.2;
    E.set(-Math.PI / 2 + s * 0.42, 0, o.yaw + Math.cos(o.t * 3.1 + o.phase) * 0.2, 'YXZ');
    o.q.slerp(Q.setFromEuler(E), Math.min(1, dt * 7));
    const y = this.floorAt(o.p.x, o.p.z) + 0.005 + lift;
    if (o.p.y <= y) {
      o.p.y = y;
      E.set(-Math.PI / 2, 0, o.yaw, 'YXZ');
      o.q.setFromEuler(E);
      o.v.set(0, 0, 0);
      o.rest = true;
      o.t = 0;
      return true;
    }
    return false;
  }

  /** pull at the paper: it comes, tears off, and there is another one behind it */
  private pull(s: Slip, hand: Hand) {
    this.pulled = true;
    let last = hand.at.y * CO - hand.at.z * SI;
    let mine: ReturnType<typeof this.carry> = null;
    return {
      move: (h: Hand) => {
        if (mine) return mine.move(h);
        const at = h.at.y * CO - h.at.z * SI;
        const d = at - last;
        last = at;
        this.pay(s, Math.max(-0.01, Math.min(0.12, d)));
        if (s.f > FULL + 0.05) {
          // off it comes
          this.poseOnEasel(s);
          this.cur = null;
          this.pulled = false;
          this.cut.kick(-5);
          this.gap = 0.05;
          this.ctx.say(`${s.issue.text}`);
          mine = this.carry(s, h);
        }
      },
      release: (h: Hand) => {
        this.pulled = false;
        mine?.release(h);
      },
    };
  }

  private pay(s: Slip, d: number) {
    s.f = Math.max(0.02, s.f + d);
    this.kit.get('roll').rotation.x += d / ROLL;
  }

  private carry(s: Slip, hand: Hand) {
    if (s.mode === 'fly' || s.mode === 'off') return null;
    if (this.shown === s) {
      this.shown = null;
      this.tasks.stop('unshow');
    }
    if (s.mode === 'top') this.high = Math.max(0, this.high - 1);
    s.mode = 'hand';
    s.t = 0;
    const off = s.p.clone().sub(hand.at);
    const move = (h: Hand) => {
      // it comes toward whoever is holding it, clear of the stamp
      off.lerp(U.set(-Math.sin(this.yaw) * 0.3, -0.06, Math.cos(this.yaw) * 0.3), 0.12);
      s.v.copy(h.at).add(off).sub(s.p).multiplyScalar(16);
    };
    move(hand);
    return {
      move,
      release: (h: Hand) => {
        s.mode = 'loose';
        s.rest = false;
        s.t = 0;
        s.v.copy(h.v).multiplyScalar(0.7).clampLength(0, 3.6);
      },
    };
  }

  /** somebody wants to read one */
  private show(s: Slip | null) {
    if (!s || s.mode === 'fly' || s.mode === 'hand') return;
    if (this.shown) this.unshow();
    if (s.mode === 'easel') {
      if (s.f < FULL * 0.8) return;
      this.poseOnEasel(s);
      this.cur = null;
      this.gap = 0.5;
    }
    if (s.mode === 'top') this.high = Math.max(0, this.high - 1);
    s.mode = 'show';
    s.t = 0;
    this.shown = s;
    this.ctx.say(`${s.issue.text}${s.marks.length ? ` ${s.issue.fix}` : ''}`);
    this.tasks.after('unshow', 6, () => this.unshow());
  }

  private unshow() {
    const s = this.shown;
    if (!s) return;
    this.shown = null;
    this.tasks.stop('unshow');
    this.send(s, 0.55);
  }

  // -------------------------------------------------------------------------
  // the story
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      this.settle(FOUND);
      return;
    }
    if (mode === 'first') {
      this.gap = 0.05;
      this.queue = 1;
    } else if (this.high < 14) this.high = FOUND;
  }

  /** as it is found: one ticket stamped and waiting, a pile beside it */
  private settle(high: number) {
    this.tasks.clear();
    this.swinging = false;
    for (const s of this.slips) this.free(s);
    for (const o of this.loose) {
      o.on = false;
      o.size = 0;
    }
    this.high = high;
    this.arm.value = this.arm.target = UP;
    this.arm.velocity = 0;
    const top = this.slips[0];
    this.write(top, ISSUES[2], this.count - 1, [{ x: 204, y: 300, a: -0.1 }]);
    top.mode = 'top';
    top.yaw = this.lie[high - 1].yaw;
    top.curl = 0.012;
    top.size = 1;
    const s = this.slips[1];
    this.write(s, ISSUES[0], this.count, [{ x: 198, y: 302, a: -0.11 }]);
    s.mode = 'easel';
    s.f = FULL;
    s.size = 1;
    this.cur = s;
    this.next = 1;
    this.gap = 0.35;
  }

  leave() {
    super.leave();
    if (this.shown) this.unshow();
    if (!this.on) this.power(true);
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected tick(dt: number, m: Motion) {
    const kit = this.kit;
    this.yaw = m.yaw;
    if (dt > 0 && this.on) this.print(dt);

    this.arm.step(this.swinging ? 0 : dt);
    // it rests against the paper at the latest
    if (this.arm.value > 0) {
      this.arm.value = 0;
      this.arm.velocity *= -0.35;
    }
    kit.get('hammer').rotation.x = this.arm.value;
    this.sign.step(dt);
    kit.get('sign').rotation.x = this.sign.value * 0.12 + (this.reduced ? 0 : 0.012 * Math.sin(this.t * 1.7));
    this.cut.step(dt);
    kit.get('cutter').position.y = SLOT.y + 0.012 * CO + 0.03 * SI + Math.min(0.012, this.cut.value * 0.02);

    this.layTickets(dt, m);
    this.layPile(dt);
    this.laySheets(dt);

    // buttons, the bell, the display
    this.plunge.step(dt);
    this.ding.step(dt);
    this.feedKey.step(dt);
    this.rocker.step(dt);
    kit.get('plunger').position.y = DY + 0.102 + Math.min(0.002, this.plunge.value * 0.012);
    kit.get('bell').rotation.set(this.ding.value * 0.05, 0, this.ding.value * 0.08);
    kit.get('feed').position.z = 0.013 + Math.min(0.002, this.feedKey.value * 0.01);
    kit.uniforms('feed').uTint.value = this.on ? 0 : 0.8;
    (kit.uniforms('feed').uTintColor.value as THREE.Color).set('#3A403C');
    kit.get('rocker').rotation.x = this.rocker.value * 0.17;
    this.pressKeys(dt);
    if (this.dirty) {
      this.dirty = false;
      this.lcd.draw((g, w, h) => drawLcd(g, w, h, { on: this.on, text: this.message ?? (this.text || null), typing: !this.message && !!this.text, count: this.count }, this.fonts));
    }
  }

  private print(dt: number) {
    const s = this.cur;
    if (!s) {
      // with less motion, only when somebody asks for one
      if (this.reduced && !this.queue) return;
      this.gap -= dt;
      if (this.gap <= 0) {
        this.fresh();
        if (this.queue) this.queue--;
      }
      return;
    }
    if (this.pulled || this.swinging) return;
    const hurry = this.queue > 0 ? 1.7 : 1;
    if (s.f < FULL) {
      // line by line
      const beat = 0.55 + 0.45 * Math.sign(Math.sin(this.t * 52));
      this.pay(s, Math.min(FULL - s.f, dt * 0.62 * hurry * beat * 1.4));
      this.cut.kick(beat > 0.6 ? 0.05 : -0.05);
      if (s.f >= FULL) s.t = 0;
      return;
    }
    s.t += dt * hurry;
    if (!s.marks.length) {
      if (s.t > 0.22) this.swing();
    } else if (s.t > 0.95 && (!this.reduced || this.queue) && !this.swinging && this.arm.value < -0.9) {
      this.cut.kick(-3.4);
      this.send(s);
      this.gap = this.queue ? 0.1 : 0.45;
    }
  }

  private layTickets(dt: number, m: Motion) {
    for (const s of this.slips) {
      const on = s.mode !== 'off';
      s.node.visible = on;
      if (!on) continue;
      if (s.mode === 'easel') {
        // up the easel in front of the slot, straight down into the printer behind it
        s.node.position.set(PX, SLOT.y + OFF * SI, SLOT.z + OFF * CO);
        s.node.quaternion.setFromAxisAngle(X, -TILT);
        s.node.scale.setScalar(1);
        const loose = 0.018 * smooth(clamp01((s.f - 0.2) / 0.25));
        s.sheet.bend((x, y, out) => {
          const at = s.f - H / 2 + y;
          if (at >= 0) out.set(x, at, loose * (at / FULL) ** 3 + 0.003 * (1 + Math.sin(x * 9)));
          else out.set(x, at * CO, at * SI);
        });
        continue;
      }
      if (s.mode === 'hand') {
        s.t += dt;
        s.p.addScaledVector(s.v, dt);
        // held by its upper edge, it swings behind the hand
        E.set(THREE.MathUtils.clamp(-0.15 + s.v.z * 0.16, -0.9, 0.7), 0, THREE.MathUtils.clamp(-s.v.x * 0.14, -0.7, 0.7), 'YXZ');
        s.q.slerp(Q.setFromEuler(E), 1 - Math.exp(-dt * 9));
        s.curl = toward(s.curl, 0.03 + Math.min(0.06, s.v.length() * 0.03), 8, dt);
      } else if (s.mode === 'loose') {
        const down = this.flutter(s, dt);
        s.curl = toward(s.curl, down ? 0.014 : 0.05, 6, dt);
        if (down) {
          if (this.overPile(s.p.x, s.p.z) && s.p.y > DY) this.land(s);
          else if (s.t > 5) {
            // it becomes one of the sheets lying about
            const o = this.drift(s.p.x, s.p.y, s.p.z, s.yaw);
            o.rest = true;
            this.free(s);
            s.node.visible = false;
            continue;
          }
        }
      } else if (s.mode === 'show') {
        s.t += dt;
        const c = Math.cos(m.yaw);
        const n = Math.sin(m.yaw);
        const small = this.ctx.compact();
        const x = small ? 0 : 0.14;
        const z = 0.98;
        V.set(c * x - n * z, small ? 0.95 : 0.93, n * x + c * z);
        const k = this.reduced ? 1 : 1 - Math.exp(-dt * 9);
        s.p.lerp(V, k);
        E.set(-0.13, -m.yaw, 0, 'YXZ');
        s.q.slerp(Q.setFromEuler(E), k);
        s.size += ((small ? 2.05 : 1.95) - s.size) * k;
        s.curl = toward(s.curl, 0.01, 6, dt);
      } else if (s.mode === 'top') {
        this.placed(Math.max(0, this.high - 1), V, U);
        s.p.set(V.x, this.topOf() + 0.003, V.z);
        E.set(-Math.PI / 2, 0, s.yaw, 'YXZ');
        s.q.setFromEuler(E);
      }
      s.node.position.copy(s.p);
      s.node.quaternion.copy(s.q);
      s.node.scale.setScalar(s.size);
      const c = s.curl;
      s.sheet.bend((x, y, out) => out.set(x, y, c * ((y / (H / 2)) ** 2 - 0.35) + c * 0.45 * (x / (W / 2)) ** 2 - c * 0.2 * Math.sin(y * 9 + s.phase)));
    }
  }

  /** where the i-th sheet of the pile lies */
  private placed(i: number, p: THREE.Vector3, r: THREE.Vector3) {
    const l = this.lie[i];
    const k = i / MOST;
    const sway = this.wobble.value * k * k;
    const lean = this.falling ? 0.1 : 0;
    p.set(PILE.x + l.x + 0.055 * k * k + sway * 0.16 + lean * k * k, DY + (i + 0.5) * THICK, PILE.z + l.z + 0.03 * k * k + sway * 0.1 + lean * k * k * 0.8);
    r.set(0, l.yaw, 0);
  }

  private layPile(dt: number) {
    this.wobble.step(dt);
    const n = this.high;
    for (let i = 0; i < n; i++) {
      this.placed(i, V, U);
      M.compose(V, Q.setFromAxisAngle(Y, U.y), ONE);
      this.pile.setMatrixAt(i, M);
    }
    this.pile.count = this.pileHull.count = n;
    this.pile.instanceMatrix.needsUpdate = true;
    const tall = Math.max(0.02, this.high * THICK);
    this.hitPile.scale.y = tall;
    this.hitPile.position.set(PILE.x + 0.02, DY + tall / 2 - 0.004, PILE.z);
  }

  private laySheets(dt: number) {
    let any = false;
    this.loose.forEach((o, i) => {
      if (o.on) {
        any = true;
        if (dt > 0) this.flutter(o, dt, (i % 9) * 0.0016);
        // they are cleared away in the end
        if (o.rest && o.t > 14) {
          o.size = Math.max(0, o.size - dt * 3);
          if (o.size <= 0) o.on = false;
        }
      }
      M.compose(o.p, o.q, U.setScalar(o.on ? Math.max(0.001, o.size) : 0.0001));
      this.sheets.setMatrixAt(i, M);
    });
    this.sheets.visible = any;
    this.sheets.instanceMatrix.needsUpdate = true;
    if (any) this.sheets.computeBoundingSphere();
  }

  private pressKeys(dt: number) {
    let moved = false;
    const pos = this.keys.getAttribute('position') as THREE.BufferAttribute;
    const rest = this.keys.userData.rest as Float32Array;
    this.press.forEach((s, i) => {
      if (Math.abs(s.value) < 1e-3 && Math.abs(s.velocity) < 1e-2) return;
      s.step(dt);
      moved = true;
      const d = THREE.MathUtils.clamp(s.value * 0.012, -0.012, 0.002);
      for (let k = i * 20; k < i * 20 + 20; k++) pos.setY(k, Math.max(-0.002, rest[k * 3 + 1] + d));
    });
    if (moved) pos.needsUpdate = true;
  }

  assemble(k: number) {
    super.assemble(k);
    this.pileHull.visible = k > 0.96;
  }

  shadows(pen: ShadowPen) {
    pen(0, -0.02, 0.95, 0.43, 0, 0.4, 1);
    pen(0.06, -0.55, 0.24, 0.14, 0, 0.4, 0);
    for (const x of [-0.82, 0.82]) pen(x, -0.025, 0.05, 0.37, 0, 0.4, 1);
  }

  dispose() {
    super.dispose();
    for (const s of this.slips) {
      s.sheet.dispose();
      s.print.texture.dispose();
    }
    this.pile.dispose();
    this.pileHull.dispose();
    this.sheets.dispose();
  }
}
