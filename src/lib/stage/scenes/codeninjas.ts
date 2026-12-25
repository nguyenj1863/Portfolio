import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Sheet } from '../stipple/sheet';
import { Spring } from '../../motion/spring';
import { clamp01, easeIn, easeOut, inOut, lerp, smooth } from './motion';
import { BOARD, LANGS, drawBoard, drawFaces, drawFlag, drawNet, drawThought, lineY, type Lang } from './codeninjas.board';
import { Figure } from './codeninjas.figure';
import type { View } from '../camera';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Code Ninjas: a program you can walk on, with one instruction missing.
 *
 * A small block with legs runs the program from left to right. Where the third
 * instruction should be there is a hole, so it falls into the net, is thrown
 * back to the start and tries something else. A visitor can put an instruction
 * into the hole: jump() gets it to the finish and down the slide, and the
 * others are carried out just as faithfully.
 *
 * The whiteboard shows the same program in the four languages of the lessons.
 * On its back is the class.
 */

const BW = 0.42;
const BH = 0.25;
const X = [-0.86, -0.43, 0, 0.43, 0.86];
const TOP = [0.47, 0.47, 0.47, 0.73, 0.88];
const CZ = 0.36;
const RAIL = 0.22;
const NET = 0.212;
const EDGE = X[1] + BW / 2 - 0.05;
const SLOT = new THREE.Vector3(0, RAIL, CZ);
const RACK = { x: -0.555, z: -0.27 };
const BOARD_AT = { x: 0.215, y: 1.085 };
const LID = 0.204;
const POLE = { x: 1.105, z: CZ - 0.04 };
const G = 7.6;
/** the slide, by the same points as in the model */
const SLIDE = [
  [0.86, 0.875, 0.2], [0.965, 0.835, -0.12], [0.8, 0.775, -0.5], [0.4, 0.72, -0.68],
  [-0.3, 0.645, -0.7], [-0.8, 0.575, -0.52], [-0.985, 0.515, -0.12], [-0.86, 0.472, 0.2],
] as const;
/** facing right, but still showing its face */
const RIGHT = 1.02;

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const C = new THREE.Vector3();
const N = new THREE.Vector3();

type Id = 'jump' | 'dance' | 'sleep';
interface Spare {
  id: Id;
  node: THREE.Object3D;
  home: THREE.Vector3;
  p: THREE.Vector3;
  aim: THREE.Vector3;
  mode: 'rack' | 'fly' | 'hand' | 'slot';
  rx: Spring;
  rz: Spring;
  ry: number;
}

/** one thing after another; whatever starts a new list drops the old one */
interface Beat {
  dur: number | (() => number);
  start?(): void;
  run?(u: number, t: number, dt: number): void;
  end?(): void;
}

const NOTES: Record<Id | 'none' | 'done' | 'hand', string> = {
  none: 'What goes on line 3?',
  jump: 'Try it.',
  dance: 'Good moves. Still stuck.',
  sleep: 'Five more minutes.',
  done: 'It works!',
  hand: 'That works too.',
};

export async function createCodeNinjas(ctx: SceneContext): Promise<StageScene> {
  const s = new CodeNinjas(ctx, 260);
  await s.build();
  return s;
}

class CodeNinjas extends Sculpture {
  readonly origin = new THREE.Vector3(0.1, 0.95, 0);
  private fonts!: Fonts;
  private fig!: Figure;
  private readonly spares: Spare[] = [];
  private slot: Spare | null = null;

  private beats: Beat[] = [];
  private bt = 0;
  private bd = 0;
  /** the block it stands on (-1: in the air) */
  private on = 0;
  /** the line that is running */
  private line = 0;
  private tries = 0;
  private turn = 0;
  private held: THREE.Vector3 | null = null;
  private readonly fly = new THREE.Vector3();
  /** a hop on top of whatever else it is doing */
  private up = 0;
  private upV = 0;
  private sliding = false;

  private readonly dips = X.map(() => new Spring(0, { frequency: 6, damping: 0.28 }));
  private readonly glow = X.map(() => 0);
  private readonly lid = new Spring(0, { frequency: 5.5, damping: 0.25 });
  private readonly net = new Spring(0, { frequency: 2.1, damping: 0.16 });
  private netSheet!: Sheet;
  private readonly magnet = new Spring(lineY(0), { frequency: 3.4, damping: 0.62 });
  private readonly flagUp = new Spring(0, { frequency: 1.5, damping: 0.5 });
  private flag!: Sheet;
  private readonly runKey = new Spring(0, { frequency: 7, damping: 0.4 });
  private blob!: THREE.Mesh;

  private print!: Print;
  private lang: Lang = 'python';
  private note: string = NOTES.none;
  private dirty = true;
  private bubble!: THREE.Mesh;
  private bubblePrint!: Print;
  private thought = '';
  private readonly pop = new Spring(0, { frequency: 4.6, damping: 0.42 });
  private readonly curve = new THREE.CatmullRomCurve3(SLIDE.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', 0.5);

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.3, el: 14 } : { top: 1.5, el: 12.5 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'codeninjas', { '@shell': { albedo: 1.14 }, '@mid': { albedo: 0.72 }, fig_eyes: { hull: 0 }, still_white: { hull: 1 } }), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    this.fig = new Figure(kit);

    this.print = createPrint(BOARD.w, BOARD.h, 1);
    kit.get('board').material = kit.own(createPicture(this.print.texture, { lit: 0.25, gloss: 0.12 }));
    const faces = createPrint(BOARD.w, BOARD.h, 1);
    faces.draw((g, w, h) => drawFaces(g, w, h, fonts));
    kit.get('faces').material = kit.own(createPicture(faces.texture, { lit: 0.25 }));

    const net = createPrint(420, 236, 1);
    net.draw((g, w, h) => drawNet(g, w, h));
    this.netSheet = new Sheet(0.42, 0.236, kit.own(createPicture(net.texture, { transparent: true, twoSided: true })), 12, 6);
    this.netSheet.mesh.renderOrder = 2;
    const cloth = createPrint(256, 160, 1);
    cloth.draw((g, w, h) => drawFlag(g, w, h));
    this.flag = new Sheet(0.24, 0.15, kit.own(createPicture(cloth.texture, { lit: 0.7, twoSided: true })), 12, 3);
    kit.root.add(this.netSheet.mesh, this.flag.mesh);

    this.bubblePrint = createPrint(120, 120, 1);
    this.bubble = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.135), kit.own(createPicture(this.bubblePrint.texture, { transparent: true, twoSided: true })));
    this.bubble.visible = false;
    this.bubble.renderOrder = 8;
    // a shadow on whatever it is above
    const soft = createPrint(64, 64, 1);
    soft.draw((g) => {
      const r = g.createRadialGradient(32, 32, 3, 32, 32, 31);
      r.addColorStop(0, 'rgba(10, 14, 12, 0.62)');
      r.addColorStop(1, 'rgba(10, 14, 12, 0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
    });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.22), kit.own(createPicture(soft.texture, { transparent: true })));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = 1;
    kit.root.add(this.bubble, this.blob);
    for (const m of [this.bubble, this.blob, this.netSheet.mesh]) (m.material as THREE.Material).depthWrite = false;

    for (const n of ['word_0', 'word_1', 'word_3', 'word_4', 'dance', 'sleep']) (kit.uniforms(n).uTintColor.value as THREE.Color).set('#17B268');
    for (const n of ['jump', 'jump_lid', 'fig_band', 'fig_tail_a', 'fig_tail_b', 'play']) (kit.uniforms(n).uTintColor.value as THREE.Color).set('#26D980');

    (['sleep', 'dance', 'jump'] as Id[]).forEach((id, i) => {
      const home = new THREE.Vector3(RACK.x, 0.665 + i * 0.27, RACK.z);
      const s: Spare = {
        id, home, node: kit.get(id), p: home.clone(), aim: home.clone(), mode: 'rack', ry: 0,
        rx: new Spring(0, { frequency: 3, damping: 0.35 }),
        rz: new Spring(0, { frequency: 3, damping: 0.2 }),
      };
      this.spares.push(s);
      this.parts.push({
        meshes: [kit.get(`hit_${id}`)],
        hint: () => (this.slot === s ? 'Take it out' : 'Put it in the gap'),
        cursor: 'grab',
        liftable: true,
        click: () => (this.slot === s ? this.takeOut(s) : this.insert(s)),
        grab: (hand) => this.carry(s, hand),
      });
    });
    this.handles();
    this.settle();
    this.tick(0, this.motion);
  }

  private handles() {
    this.part('hit_fig', {
      hint: () => (this.held ? '' : 'Jump'),
      cursor: 'grab',
      liftable: true,
      click: () => this.boop(),
      grab: (hand) => this.pick(hand),
    });
    this.part('hit_0', { hint: 'Run', tint: ['play'], click: () => this.restart() });
    for (const i of [1, 3, 4])
      this.part(`hit_${i}`, {
        click: (at) => {
          this.dips[i].kick(-0.55);
          this.ctx.poke(at, 0.45);
        },
      });
    this.part('hit_2', {
      hint: 'Something is missing',
      click: () => {
        this.spares[2].rz.kick(3.4);
        this.think('?', 1.4);
      },
    });
    this.part('hit_board', { hint: 'Next language', click: () => this.speak(LANGS[(LANGS.indexOf(this.lang) + 1) % LANGS.length]) });
    const by = (id: Id) => this.spares.find((s) => s.id === id)!;
    this.actions.push(
      { id: 'jump', label: 'Put jump() in the gap', run: () => this.insert(by('jump')) },
      { id: 'dance', label: 'Put dance() in the gap', run: () => this.insert(by('dance')) },
      { id: 'sleep', label: 'Put sleep() in the gap', run: () => this.insert(by('sleep')) },
      { id: 'run', label: 'Run the program from the start', run: () => this.restart() },
      { id: 'language', label: 'Show the program in the next language', run: () => this.speak(LANGS[(LANGS.indexOf(this.lang) + 1) % LANGS.length]) },
    );
  }

  // -------------------------------------------------------------------------
  // the board
  // -------------------------------------------------------------------------

  private speak(lang: Lang) {
    if (lang === this.lang) return;
    this.lang = lang;
    this.dirty = true;
    this.ctx.say(`The same program in ${{ python: 'Python', javascript: 'JavaScript', java: 'Java', c: 'C' }[lang]}.`);
  }

  tech(id: string | null) {
    if (id && (LANGS as string[]).includes(id)) this.speak(id as Lang);
  }

  private write(note: string) {
    if (note === this.note) return;
    this.note = note;
    this.dirty = true;
  }

  private think(text: string, sec = 1.1) {
    if (text !== this.thought) {
      this.thought = text;
      this.bubblePrint.draw((g, w, h) => drawThought(g, w, h, text, this.fonts));
    }
    if (this.pop.target < 0.5) this.pop.value = 0.2;
    this.pop.target = 1;
    this.tasks.after('think', sec, () => (this.pop.target = 0));
  }

  // -------------------------------------------------------------------------
  // instructions, in and out of the hole
  // -------------------------------------------------------------------------

  private flight(s: Spare, dur: number, step: (u: number) => void, done: () => void) {
    s.mode = 'fly';
    this.tasks.run(`fly:${s.id}`, this.reduced ? 0.01 : dur, step, done);
  }

  private insert(s: Spare) {
    if (this.slot === s) return;
    if (this.slot) this.takeOut(this.slot);
    for (const o of this.spares) if (o !== s && o.mode === 'fly') this.goHome(o);
    const from = s.p.clone();
    const over = U.copy(SLOT).setY(RAIL + 0.36).clone();
    const far = from.distanceTo(SLOT);
    // from close by it only has to drop in
    const near = far < 0.3;
    this.flight(
      s,
      near ? 0.17 : 0.66,
      (u) => {
        if (near) {
          s.p.lerpVectors(from, SLOT, easeIn(u));
          s.ry *= 0.7;
          return;
        }
        if (u < 0.68) {
          const k = inOut(u / 0.68);
          s.p.lerpVectors(from, over, k);
          s.p.y += Math.sin(k * Math.PI) * 0.16;
          s.p.z += Math.sin(k * Math.PI) * 0.12;
          s.ry = Math.sin(k * Math.PI) * 0.6;
          s.rz.value = Math.sin(k * Math.PI) * -0.25;
        } else {
          s.p.lerpVectors(over, SLOT, easeIn((u - 0.68) / 0.32));
          s.ry = 0;
          s.rz.value *= 0.6;
        }
      },
      () => this.placed(s),
    );
  }

  /** it clicks into place */
  private placed(s: Spare) {
    s.mode = 'slot';
    s.p.copy(SLOT);
    s.ry = 0;
    s.rx.snap(0);
    s.rz.snap(0);
    this.slot = s;
    this.write(NOTES[s.id]);
    this.dirty = true;
    this.dips[1].kick(-0.35);
    this.dips[3].kick(-0.35);
    this.dips[2].kick(-0.5);
    this.ctx.poke(V.copy(SLOT).setY(RAIL + BH), 0.4);
    this.ctx.kick(0.35);
    for (let i = 0; i < 18; i++)
      this.fx.spawn({ x: (Math.random() - 0.5) * 0.44, y: RAIL + 0.02, z: CZ + 0.15, vx: (Math.random() - 0.5) * 1.1, vy: 0.2 + Math.random() * 0.5, vz: 0.3 + Math.random() * 0.4, life: 0.5, size: 0.9, g: 1.6, drag: 2.4 });
    this.ctx.say(
      s.id === 'jump'
        ? 'jump() is in place. The figure springs over, climbs up and reaches the finish.'
        : s.id === 'dance'
          ? 'dance() is in place. The figure dances. It is still stuck.'
          : 'sleep() is in place. The figure takes a nap.',
    );
    if (this.reduced) return this.pose();
    if (!this.here) return;
    const f = this.fig;
    if (this.held || this.sliding) return;
    if (Math.abs(f.p.x) < 0.27 && f.p.y < TOP[2] - 0.03) this.play([this.back()]);
    else if (Math.abs(f.p.x) < 0.27 && f.p.y < TOP[2] + 0.02) {
      // just in time: there is a floor under it after all
      f.p.y = TOP[2];
      this.on = 2;
      this.play([
        { dur: 0.5, start: () => (f.calm(), (f.yawTo = 0), f.gazeTo.set(0, -1), (f.eyesTo = 1.25), this.think('!', 0.7)) },
        { dur: 0.05, end: () => this.play(this.onSlot()) },
      ]);
    } else if (this.on === 1) {
      // it was waiting for this
      this.play([
        { dur: 0.22, start: () => (f.calm(), (f.yawTo = 0.5), (f.eyesTo = 1.2), this.think('!', 0.7)) },
        this.leap(() => V.copy(f.p), 0.13, 0.34),
        { dur: 0.05, end: () => this.play(this.edge()) },
      ]);
    }
  }

  private takeOut(s: Spare) {
    if (this.slot === s) this.empty();
    this.goHome(s);
  }

  /** the hole is a hole again */
  private empty() {
    this.slot = null;
    this.write(NOTES.none);
    this.dirty = true;
    this.lid.snap(0);
    if (this.reduced) return;
    if (this.on === 2 && !this.held) this.play(this.fall());
  }

  private goHome(s: Spare) {
    const from = s.p.clone();
    const spin = s.home.distanceTo(from) > 0.5 ? Math.PI * 2 : 0;
    this.flight(
      s,
      0.62,
      (u) => {
        const k = inOut(u);
        s.p.lerpVectors(from, s.home, k);
        s.p.y += Math.sin(u * Math.PI) * 0.24;
        s.p.z += Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.26;
        s.ry = spin * k;
      },
      () => {
        s.mode = 'rack';
        s.p.copy(s.home);
        s.ry = 0;
        s.rz.kick(1.2);
      },
    );
    if (this.reduced) this.pose();
  }

  /** where the pointer is on the plane through `on` that faces the viewer */
  private through(at: THREE.Vector3, on: THREE.Vector3, out: THREE.Vector3) {
    const cam = this.art.worldToLocal(C.copy(this.ctx.camera.position));
    N.copy(cam).sub(on).normalize();
    const d = N.dot(V.copy(at).sub(cam));
    const k = Math.abs(d) < 1e-3 ? 1 : N.dot(V.copy(on).sub(cam)) / d;
    return out.copy(cam).lerp(at, THREE.MathUtils.clamp(k, 0.2, 2.5));
  }

  private carry(s: Spare, hand: Hand) {
    this.tasks.stop(`fly:${s.id}`);
    if (this.slot === s) this.empty();
    s.mode = 'hand';
    const grip = s.p.clone().sub(hand.at).multiplyScalar(0.85);
    grip.z = 0;
    let near = false;
    const move = (h: Hand) => {
      this.through(h.at, SLOT, s.aim).add(grip);
      near = s.aim.distanceTo(SLOT) < 0.27;
      // the hole pulls at it
      if (near) s.aim.lerp(U.copy(SLOT).setY(RAIL + 0.055), 0.82);
    };
    move(hand);
    return {
      move,
      release: () => {
        if (near) this.insert(s);
        else this.goHome(s);
      },
    };
  }

  // -------------------------------------------------------------------------
  // the figure's day
  // -------------------------------------------------------------------------

  private play(beats: Beat[]) {
    this.beats = beats;
    this.bt = 0;
    this.sliding = false;
    this.begun();
  }

  private begun() {
    const b = this.beats[0];
    if (!b) return;
    b.start?.();
    this.bd = typeof b.dur === 'number' ? b.dur : b.dur();
  }

  private perform(dt: number) {
    let left = dt;
    for (let guard = 0; guard < 12 && this.beats.length; guard++) {
      const list = this.beats;
      const b = list[0];
      this.bt += left;
      const u = this.bd > 0 ? clamp01(this.bt / this.bd) : 1;
      b.run?.(u, Math.min(this.bt, this.bd), left);
      if (this.beats !== list) return;
      if (u < 1) return;
      left = this.bt - this.bd;
      this.bt = 0;
      list.shift();
      b.end?.();
      if (this.beats !== list) return;
      this.begun();
    }
    if (!this.beats.length) this.next();
  }

  private next() {
    if (this.fig.p.distanceTo(V.set(X[0], TOP[0], CZ)) > 0.12) this.play([this.back(), { dur: 0.3 }]);
    else this.play(this.attempt());
  }

  private restart() {
    this.runKey.kick(-30);
    this.dips[0].kick(-0.4);
    if (this.reduced) return this.pose();
    if (this.held) return;
    if (this.on === 0) this.play(this.attempt());
    else this.play([this.back(), { dur: 0.12, end: () => this.play(this.attempt()) }]);
  }

  /** the block under a place, or -1 where there is nothing */
  private under(x: number) {
    for (let i = 0; i < 5; i++) if (Math.abs(x - X[i]) <= BW / 2 + 0.006) return i === 2 && !this.slot ? -1 : i;
    return -1;
  }

  private height(i: number) {
    return TOP[i] + Math.min(0.01, this.dips[i].value * 0.05);
  }

  /** walk along the blocks */
  private go(x: number, speed = 0.36, z = CZ): Beat {
    const f = this.fig;
    let x0 = 0;
    let z0 = 0;
    return {
      dur: () => Math.max(0.1, Math.hypot(x - f.p.x, z - f.p.z) / speed),
      start: () => {
        x0 = f.p.x;
        z0 = f.p.z;
        f.calm();
        f.yawTo = Math.abs(x - x0) < 0.02 ? Math.PI * 0.92 : Math.sign(x - x0) * RIGHT;
        f.gazeTo.set(Math.sign(x - x0) * 0.6, 0);
        f.walkTo = 1;
      },
      run: (u) => {
        f.p.set(lerp(x0, x, u), f.p.y, lerp(z0, z, u));
        const i = this.under(f.p.x);
        this.on = i;
        if (i >= 0) f.p.y = this.height(i);
      },
      end: () => {
        f.walkTo = 0;
      },
    };
  }

  /** through the air to a place, `high` above where it starts */
  private leap(to: () => THREE.Vector3, high: number, dur: number, spin = 0, whirl = 0): Beat {
    const f = this.fig;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    let v = 0;
    let g = 0;
    let yaw = 0;
    return {
      dur,
      start: () => {
        a.copy(f.p);
        b.copy(to());
        const d = b.y - a.y;
        const h = Math.max(high, d + 0.06);
        v = 2 * h * (1 + Math.sqrt(Math.max(0, 1 - d / h)));
        g = (v * v) / (2 * h);
        f.calm();
        f.arms.target = 1;
        f.kick = 0.6;
        f.tall.kick(4);
        if (Math.abs(b.x - a.x) > 0.05) f.yawTo = Math.sign(b.x - a.x) * RIGHT;
        yaw = f.yaw;
        this.on = -1;
      },
      run: (u) => {
        f.p.lerpVectors(a, b, u);
        f.p.y = a.y + v * u - (g * u * u) / 2;
        f.pitch = spin * Math.PI * 2 * smooth(u);
        if (whirl) f.yaw = f.yawTo = yaw + (whirl * Math.PI * 2 - yaw) * smooth(u);
      },
      end: () => {
        f.p.copy(b);
        f.pitch = 0;
        if (whirl) f.yaw = f.yawTo = 0;
        f.kick = 0;
        f.arms.target = 0;
        this.touch(1);
      },
    };
  }

  /** its feet are on something again */
  private touch(k: number) {
    const f = this.fig;
    f.tall.kick(-8 * k);
    const i = this.under(f.p.x);
    if (f.p.y < TOP[2] - 0.05 || i < 0) return;
    this.on = i;
    this.dips[i].kick(-1.1 * k);
    for (let n = 0; n < 7; n++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.spawn({ x: f.p.x + Math.cos(a) * 0.07, y: f.p.y + 0.01, z: f.p.z + Math.sin(a) * 0.06, vx: Math.cos(a) * 0.45, vy: 0.12 + Math.random() * 0.2, vz: Math.sin(a) * 0.35, life: 0.35, size: 0.75, g: 0.5, drag: 3 });
    }
  }

  /** a somersault back to where it began */
  private back(): Beat {
    const d = Math.abs(this.fig.p.x - X[0]);
    return this.leap(() => V.set(X[0], TOP[0], CZ), 0.42 + d * 0.22, 0.6 + d * 0.22, d > 0.4 ? -1 : 0);
  }

  private look(gx: number, gy: number, dur: number, yaw?: number): Beat {
    return {
      dur,
      start: () => {
        this.fig.gazeTo.set(gx, gy);
        if (yaw !== undefined) this.fig.yawTo = yaw;
      },
    };
  }

  private attempt(): Beat[] {
    return [
      {
        dur: 0.3,
        start: () => {
          this.fig.calm();
          this.fig.yawTo = 0.35;
          this.line = 0;
          this.on = 0;
          this.flagUp.target = 0;
        },
      },
      {
        dur: 0.3,
        start: () => {
          this.tries++;
          this.dirty = true;
          this.runKey.kick(-22);
          this.fig.tall.kick(-3);
        },
      },
      ...this.toEdge(),
    ];
  }

  private toEdge(): Beat[] {
    return [this.go(X[1] - 0.12), { dur: 0, start: () => (this.line = 1) }, this.go(EDGE), { dur: 0.01, end: () => this.play(this.edge()) }];
  }

  /** it has got to where line 3 should be */
  private edge(): Beat[] {
    const f = this.fig;
    this.line = 2;
    if (this.slot) return [this.go(0, 0.4), { dur: 0.02, end: () => this.play(this.onSlot()) }];
    const way = this.turn++ % 3;
    if (way === 0)
      return [
        {
          // the ground is a habit
          dur: 0.62,
          start: () => {
            f.walkTo = 1;
            f.yawTo = RIGHT;
            this.on = -1;
          },
          run: (u) => f.p.set(lerp(EDGE, 0.01, u), TOP[1], CZ),
          end: () => (f.walkTo = 0),
        },
        this.look(0, 0, 0.42, 0),
        { dur: 0.36, start: () => f.gazeTo.set(0, -1) },
        { dur: 0.42, start: () => (f.gazeTo.set(0, 0), (f.eyesTo = 1.3), this.think('!', 0.5)) },
        ...this.fall(),
      ];
    if (way === 1)
      return [
        this.look(0.4, -1, 0.5, 0.8),
        {
          dur: 0.55,
          start: () => {
            f.sitTo = 1;
            f.yawTo = 0;
            f.gazeTo.set(0, 0);
          },
        },
        {
          dur: 1.1,
          start: () => {
            f.gazeTo.set(-1, 1);
            f.yawTo = -0.5;
            this.think('?', 2.4);
            this.spares[2].rz.kick(4.2);
          },
        },
        { dur: 0.35, start: () => (f.gazeTo.set(0, 0), (f.yawTo = 0), (f.arms.target = 0.32)) },
        { dur: 1.5, start: () => (f.arms.target = 0), run: () => (f.kick = 0.22) },
        { dur: 0.3, start: () => (f.calm(), f.tall.kick(4)) },
        this.go(X[0], 0.42),
        { dur: 0.15 },
      ];
    return [
      { dur: 0.6, start: () => ((f.leanTo = 0.42), (f.yawTo = RIGHT), f.gazeTo.set(0.4, -1)) },
      this.go(X[1] - 0.14, 0.42),
      { dur: 0.38, start: () => ((f.yawTo = RIGHT), (f.leanTo = 0.2), (f.tall.target = 0.82)), end: () => (f.tall.target = 1) },
      this.go(EDGE + 0.02, 1),
      {
        // as far as it can get by itself
        ...this.leap(() => V.set(0.132, 0.56, CZ), 0.17, 0.34),
        end: () => {
          f.pitch = 0;
          f.kick = 0;
          f.arms.target = 1;
          f.flat.kick(-9);
          this.dips[3].kick(-0.5);
          this.ctx.poke(V.set(0.22, 0.6, CZ), 0.3);
          this.think('!', 0.6);
          this.stars(0.17, 0.82);
        },
      },
      { dur: 0.3 },
      { dur: 0.55, run: (u) => (f.p.y = lerp(0.56, NET + 0.01, easeIn(u))), end: () => (f.arms.target = 0) },
      this.sink(1),
      this.back(),
      this.dizzy(),
    ];
  }

  /** down into the net, and out of it again */
  private fall(): Beat[] {
    const f = this.fig;
    let y = 0;
    let v = 0;
    return [
      {
        dur: () => Math.sqrt((2 * Math.max(0.01, f.p.y - NET)) / G),
        start: () => {
          y = f.p.y;
          this.on = -1;
          f.calm();
          f.arms.target = 1;
          f.kick = 1;
        },
        run: (_u, t) => {
          f.p.y = y - (G * t * t) / 2;
          v = G * t;
        },
      },
      this.sink(() => 0.9 + v * 0.4),
      this.back(),
      this.dizzy(),
    ];
  }

  private sink(k: number | (() => number)): Beat {
    const f = this.fig;
    return {
      dur: 0.24,
      start: () => {
        this.net.value = 0;
        this.net.velocity = -(typeof k === 'number' ? k : k());
        f.tall.kick(-3);
      },
      run: () => (f.p.y = NET + Math.min(0, this.net.value)),
    };
  }

  private stars(x: number, y: number) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      this.fx.spawn({ x, y, z: CZ + 0.05, vx: Math.cos(a) * 0.6, vy: Math.sin(a) * 0.6, vz: 0.2, life: 0.45, size: 1.3, accent: true, g: 0.2, drag: 3 });
    }
  }

  private dizzy(): Beat {
    const f = this.fig;
    return {
      dur: 0.95,
      start: () => {
        f.calm();
        f.yawTo = 0.1;
        f.eyesTo = 0.6;
        this.line = 0;
      },
      run: (u, t) => {
        f.roll = Math.sin(t * 10) * 0.2 * (1 - u);
        f.gazeTo.set(Math.cos(t * 13), Math.sin(t * 13));
        if (Math.random() < 0.35)
          this.fx.spawn({ x: f.p.x + Math.cos(t * 9) * 0.13, y: f.p.y + 0.31, z: f.p.z + Math.sin(t * 9) * 0.1, vx: 0, vy: 0.08, vz: 0, life: 0.4, size: 1.1, accent: true, g: 0, drag: 1 });
      },
      end: () => f.calm(),
    };
  }

  /** whatever the hole has been filled with is carried out */
  private onSlot(): Beat[] {
    const f = this.fig;
    const s = this.slot;
    this.on = 2;
    this.line = 2;
    if (!s) return this.fall();
    const throwOut: Beat = {
      dur: 0.3,
      start: () => {
        f.calm();
        f.yawTo = 0;
        f.gazeTo.set(0, -1);
        if (this.slot === s) {
          this.slot = null;
          this.write(NOTES.none);
          this.goHome(s);
        }
        this.on = -1;
        f.eyesTo = 1.3;
      },
      end: () => this.play(this.fall()),
    };
    const bump: Beat[] = [
      this.go(0.125, 0.5),
      {
        dur: 0.5,
        start: () => {
          f.flat.kick(-8);
          this.dips[3].kick(-0.4);
          this.stars(0.17, 0.7);
          this.think('!', 0.5);
          f.eyesTo = 0.2;
        },
        run: (u) => (f.p.x = lerp(0.125, 0.02, easeOut(u))),
      },
    ];
    if (s.id === 'dance')
      return [
        {
          dur: 2.7,
          start: () => {
            f.yawTo = 0;
            this.think('♪', 2.6);
          },
          run: (_u, t) => {
            const beat = t * 3.4 * Math.PI;
            f.p.y = this.height(2) + Math.abs(Math.sin(beat)) * 0.055;
            f.p.x = Math.sin(beat * 0.5) * 0.055;
            f.roll = Math.sin(beat * 0.5) * 0.24;
            f.yawTo = Math.sin(beat * 0.25) * 0.9;
            f.arms.target = Math.sin(beat * 0.5) > 0 ? 1 : 0.35;
            if (Math.sin(beat) < 0.08 && Math.random() < 0.3) this.dips[2].kick(-0.2);
          },
          end: () => {
            f.roll = 0;
            f.calm();
          },
        },
        ...bump,
        throwOut,
      ];
    if (s.id === 'sleep')
      return [
        { dur: 0.45, start: () => ((f.yawTo = 0.5), (f.eyesTo = 0.4), f.gazeTo.set(0, -0.6)) },
        {
          dur: 0.4,
          run: (u) => {
            f.pitch = -1.46 * smooth(u);
            f.p.x = 0.085 * smooth(u);
            f.p.y = this.height(2) - 0.062 * smooth(u);
          },
          end: () => (f.eyesTo = 0),
        },
        {
          dur: 2.9,
          run: (_u, t) => {
            f.tall.target = 1 + Math.sin(t * 3) * 0.05;
            if (Math.floor(t * 1.05) !== Math.floor((t - 0.017) * 1.05)) this.think('z', 0.6);
          },
        },
        { dur: 0.35, start: () => ((f.eyesTo = 1.35), this.think('!', 0.5), (f.tall.target = 1)) },
        {
          dur: 0.25,
          run: (u) => {
            f.pitch = -1.46 * (1 - smooth(u));
            f.p.x = 0.085 * (1 - smooth(u));
            f.p.y = this.height(2) - 0.062 * (1 - smooth(u));
          },
          end: () => ((f.pitch = 0), f.calm()),
        },
        this.look(-1, 0, 0.35, -0.6),
        this.look(1, 0, 0.35, 0.6),
        throwOut,
      ];
    // jump(): the lid gives, then lets go
    return [
      {
        dur: 0.26,
        start: () => {
          this.lid.target = -0.022;
          f.tall.target = 0.7;
          f.yawTo = RIGHT;
          f.gazeTo.set(0.6, 0.8);
        },
      },
      {
        dur: 0.02,
        start: () => {
          this.lid.target = 0;
          this.lid.value = 0.03;
          this.lid.velocity = 4.8;
          f.tall.target = 1;
          this.dips[2].kick(-1.4);
          this.ctx.poke(V.set(0, TOP[2], CZ), 0.45);
          this.ctx.kick(0.3);
        },
      },
      this.leap(() => V.set(X[3] - 0.08, TOP[3], CZ), 0.66, 0.86, 1),
      ...this.after(),
    ];
  }

  /** from the fourth block to the finish */
  private after(): Beat[] {
    const f = this.fig;
    const x0 = X[3] + BW / 2 - 0.085;
    return [
      { dur: 0.16, start: () => (this.line = 3) },
      this.go(x0, 0.4),
      {
        // up, back a little, and over
        dur: 0.85,
        start: () => {
          f.yawTo = 1.35;
          f.arms.target = 1;
          this.on = -1;
        },
        run: (u) => {
          const k = u < 0.32 ? 0.55 * easeOut(u / 0.32) : u < 0.55 ? 0.55 - 0.2 * smooth((u - 0.32) / 0.23) : 0.35 + 0.65 * smooth((u - 0.55) / 0.45);
          f.kick = u < 0.8 ? 0.9 : 0;
          f.p.y = lerp(TOP[3], TOP[4], k);
          f.p.x = x0 + 0.13 * smooth(clamp01((u - 0.55) / 0.45));
          f.leanTo = 0.25 * Math.sin(u * Math.PI);
        },
        end: () => {
          f.calm();
          this.touch(0.5);
        },
      },
      ...this.finish(),
    ];
  }

  private finish(): Beat[] {
    const f = this.fig;
    const here = () => V.set(X[4] - 0.02, TOP[4], CZ);
    return [
      { dur: 0, start: () => (this.line = 4) },
      this.go(X[4] - 0.02, 0.4),
      {
        dur: 0.12,
        start: () => {
          this.flagUp.target = 1;
          if (this.slot?.id === 'jump') this.write(NOTES.done);
          this.cheer();
          f.yawTo = 0;
        },
      },
      this.leap(here, 0.2, 0.46, 0, 1),
      this.leap(here, 0.13, 0.36),
      { dur: 0.75, start: () => ((f.arms.target = 1), (f.yawTo = 0), f.gazeTo.set(0, 0.2)), end: () => (f.arms.target = 0) },
      ...this.slide(),
    ];
  }

  private cheer() {
    this.ctx.push(V.set(0.9, 0, 1.1), 0.9, 0.4);
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.5 + Math.random() * 1.2;
      this.fx.spawn({ x: X[4], y: TOP[4] + 0.2, z: CZ, vx: Math.cos(a) * v, vy: 1.2 + Math.random() * 1.6, vz: Math.sin(a) * v * 0.8, life: 1.1 + Math.random() * 0.7, size: 1 + Math.random() * 1.1, accent: Math.random() < 0.7, g: 2.6, drag: 1.3 });
    }
  }

  /** round the back to the start */
  private slide(): Beat[] {
    const f = this.fig;
    let y0 = 0;
    return [
      this.go(X[4], 0.36, 0.22),
      { dur: 0.16, start: () => ((f.sitTo = 1), (f.yawTo = Math.PI * 0.95), (f.arms.target = 0.9)) },
      {
        dur: 1.9,
        start: () => {
          this.sliding = true;
          this.on = -1;
          y0 = f.yaw;
        },
        run: (u) => {
          const k = 0.5 * u + 0.5 * u * u;
          this.curve.getPointAt(clamp01(k), f.p);
          this.curve.getTangentAt(clamp01(k), V);
          // the way it faces goes on turning the same way round
          let yaw = Math.atan2(V.x, V.z);
          while (yaw < y0 - Math.PI) yaw += Math.PI * 2;
          while (yaw > y0 + Math.PI) yaw -= Math.PI * 2;
          y0 = yaw;
          f.yaw = f.yawTo = lerp(f.yaw, yaw, 0.35);
          f.roll = Math.sin(u * 26) * 0.03;
          f.sitTo = 1;
          f.eyesTo = 1.15;
        },
        end: () => {
          this.sliding = false;
          f.yaw = Math.atan2(Math.sin(f.yaw), Math.cos(f.yaw));
          f.yawTo = 0.3;
          f.roll = 0;
        },
      },
      this.leap(() => V.set(X[0], TOP[0], CZ), 0.12, 0.34),
      { dur: 0.7, start: () => ((this.line = 0), (this.flagUp.target = 0)) },
    ];
  }

  // -------------------------------------------------------------------------
  // the figure, in a visitor's hands
  // -------------------------------------------------------------------------

  /** a visitor can be the missing instruction */
  private boop() {
    const f = this.fig;
    if (this.held || this.sliding) return;
    if (this.reduced) return this.think('!', 1);
    if (this.on === 1 && !this.slot && f.p.x > X[1] - 0.14) {
      this.write(NOTES.hand);
      this.line = 2;
      this.ctx.say('You were the missing jump. The figure makes it to the finish.');
      this.play([this.leap(() => V.set(X[3] - 0.08, TOP[3], CZ), 0.52, 0.78, 1), ...this.after(), { dur: 0, start: () => this.write(this.slot ? NOTES[this.slot.id] : NOTES.none) }]);
      return;
    }
    if (this.up > 0.02) return;
    this.upV = 2.1;
    f.tall.kick(5);
    f.eyesTo = 1.2;
    this.tasks.after('calm', 0.4, () => (f.eyesTo = 1));
  }

  private pick(hand: Hand) {
    if (this.reduced) return null;
    const f = this.fig;
    this.play([]);
    this.held = new THREE.Vector3().copy(f.p);
    this.on = -1;
    f.calm();
    f.arms.target = 1;
    f.kick = 1;
    f.eyesTo = 1.3;
    const aim = this.held;
    const mid = U.set(f.p.x, f.p.y + 0.15, CZ).clone();
    const move = (h: Hand) => {
      this.through(h.at, mid, aim);
      aim.z = CZ;
      aim.y = Math.max(0.05, aim.y - 0.17);
    };
    move(hand);
    return {
      move,
      release: (h: Hand) => {
        this.held = null;
        this.fly.copy(h.v).multiplyScalar(0.55).clampLength(0, 2.6);
        this.fly.z = 0;
        this.play([this.airborne()]);
      },
    };
  }

  /** let go of, it lands where it lands and carries on from there */
  private airborne(): Beat {
    const f = this.fig;
    const v = this.fly;
    return {
      dur: 4,
      run: (_u, _t, dt) => {
        v.y -= G * dt;
        f.p.addScaledVector(v, dt);
        f.p.z = toward(f.p.z, CZ, 8, dt);
        f.leanTo = THREE.MathUtils.clamp(-v.x * 0.2, -0.6, 0.6);
        const i = this.under(f.p.x);
        if (i >= 0 && f.p.y <= TOP[i] && f.p.y > TOP[i] - 0.16 && v.y < 0) {
          f.p.y = TOP[i];
          f.calm();
          this.touch(Math.min(1.2, 0.4 + -v.y * 0.3));
          this.line = i;
          const then = i < 2 ? this.toEdge() : i === 2 ? [{ dur: 0.2, end: () => this.play(this.onSlot()) }] : i === 3 ? this.after() : this.finish();
          this.play([{ dur: 0.25, start: () => (f.yawTo = 0) }, ...then]);
        } else if (i < 0 && Math.abs(f.p.x) < 0.24 && f.p.y <= NET) {
          this.play([this.sink(() => Math.min(2, 0.8 - v.y * 0.4)), this.back(), this.dizzy()]);
        } else if (f.p.y <= 0) {
          f.p.y = 0;
          f.tall.kick(-7);
          this.play([{ dur: 0.35, start: () => (f.calm(), (f.eyesTo = 0.4)) }, this.back(), this.dizzy()]);
        }
      },
    };
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') return this.pose();
    if (mode === 'first') this.turn = 0;
    if (!this.beats.length) this.play(this.attempt());
  }

  /** as it is found */
  private settle() {
    const f = this.fig;
    this.beats = [];
    f.p.set(X[0], TOP[0], CZ);
    f.calm();
    f.yawTo = 0.35;
    f.snap();
    this.on = 0;
  }

  /** the same moments without the way between them */
  private pose() {
    const f = this.fig;
    this.beats = [];
    f.calm();
    this.up = 0;
    if (this.slot?.id === 'jump') {
      f.p.set(X[4] - 0.02, TOP[4], CZ);
      f.arms.target = 1;
      f.yawTo = 0;
      this.line = 4;
      this.on = 4;
      this.flagUp.target = 1;
      this.write(NOTES.done);
    } else {
      f.p.set(this.slot ? 0 : EDGE, TOP[1], CZ);
      f.yawTo = 0.45;
      f.gazeTo.set(0.6, this.slot ? 0 : -0.8);
      this.line = 2;
      this.on = this.slot ? 2 : 1;
      this.flagUp.target = 0;
      this.think(this.slot?.id === 'dance' ? '♪' : this.slot ? 'z' : '?', 1e6);
      if (this.slot?.id === 'sleep') f.eyesTo = 0;
    }
    if (this.slot?.id === 'jump') this.pop.target = 0;
    f.snap();
    f.arms.snap(f.arms.target);
  }

  leave() {
    super.leave();
    this.held = null;
  }

  protected tick(dt: number, m: Motion) {
    const { kit, fig: f } = this;
    if (dt > 0 && this.here && !this.reduced && !this.held) this.perform(dt);
    if (this.held) f.p.lerp(this.held, 1 - Math.exp(-dt * 18));
    if (this.up > 0 || this.upV > 0) {
      this.upV -= G * 1.5 * dt;
      this.up += this.upV * dt;
      if (this.up <= 0) {
        this.up = 0;
        this.upV = 0;
        this.touch(0.6);
      }
    }
    f.lift = this.up;
    f.update(dt);

    // the blocks give under its feet, and light up while they run
    this.dips.forEach((d, i) => {
      d.target = this.on === i && this.up <= 0 ? -0.24 : 0;
      d.step(dt);
      this.glow[i] = toward(this.glow[i], this.line === i && this.here ? 1 : 0, 9, dt);
    });
    for (const i of [0, 1, 3, 4]) {
      kit.get(`path_${i}`).position.y = TOP[i] - BH + Math.min(0.01, this.dips[i].value * 0.05);
      kit.tint(`word_${i}`, this.glow[i]);
    }
    this.runKey.step(dt);
    kit.get('play').position.z = 0.144 + Math.min(0.002, this.runKey.value * 0.014);

    this.lid.step(dt);
    const lift = THREE.MathUtils.clamp(this.lid.value, -0.022, 0.2);
    kit.get('jump_lid').position.y = LID + lift;
    kit.get('jump_coil').scale.y = Math.max(0.004, lift + 0.004);
    kit.get('jump_coil').visible = lift > 0.004;
    for (const s of this.spares) this.laySpare(s, dt);
    kit.get('hit_2').visible = !this.slot;

    this.net.step(dt);
    const sag = Math.min(0, this.net.value);
    this.netSheet.mesh.position.set(0, NET, CZ);
    this.netSheet.bend((x, y, out) => {
      const k = (1 - (x / 0.21) ** 2) * (1 - (y / 0.118) ** 2);
      out.set(x, (sag + (this.net.value > 0 ? this.net.value * 0.4 : 0)) * k, -y);
    });

    this.flagUp.step(dt);
    const wind = this.t * 5;
    this.flag.mesh.position.set(POLE.x, lerp(0.985, 1.31, clamp01(this.flagUp.value)), POLE.z);
    this.flag.bend((x, y, out) => {
      const far = (0.12 - x) / 0.24;
      out.set(x - 0.12, y - far * 0.02, Math.sin(wind - far * 5.5) * 0.026 * far);
    });

    this.magnet.target = lineY(this.line);
    this.magnet.step(dt);
    kit.get('magnet').position.y = BOARD_AT.y + this.magnet.value;
    if (this.dirty) {
      this.dirty = false;
      this.print.draw((g, w, h) => drawBoard(g, w, h, { lang: this.lang, slot: this.slot?.id ?? null, note: this.note, tries: Math.max(1, this.tries) }, this.fonts));
    }

    // the thought hangs over its head and faces the viewer
    this.pop.step(dt);
    const k = Math.max(0, this.pop.value);
    this.bubble.visible = k > 0.02;
    this.bubble.position.set(f.p.x + 0.1 * Math.cos(m.yaw), f.p.y + f.lift + 0.4 - f.sit * 0.06 + Math.sin(this.t * 3) * 0.006, f.p.z + 0.06 + 0.1 * Math.sin(m.yaw));
    this.bubble.rotation.y = -m.yaw;
    this.bubble.scale.setScalar(k);

    // its shadow on the block below it
    const i = this.under(f.p.x);
    const y = i < 0 ? (Math.abs(f.p.x) < 0.24 ? NET : 0) : this.height(i);
    const high = f.p.y + f.lift - y;
    this.blob.visible = !this.sliding && high > -0.09;
    this.blob.position.set(f.p.x, y + 0.004, f.p.z);
    this.blob.scale.setScalar(1 + high * 0.7);
    (this.blob.material as THREE.ShaderMaterial).uniforms.uFade.value = clamp01(1 - high * 1.5);
  }

  private laySpare(s: Spare, dt: number) {
    if (s.mode === 'hand') {
      const x = s.p.x;
      const y = s.p.y;
      s.p.lerp(s.aim, 1 - Math.exp(-dt * 20));
      const h = Math.max(dt, 1e-3);
      s.rz.target = THREE.MathUtils.clamp(((s.p.x - x) / h) * -0.14, -0.5, 0.5);
      s.rx.target = THREE.MathUtils.clamp(((s.p.y - y) / h) * 0.1, -0.4, 0.4);
      s.ry = toward(s.ry, 0, 8, dt);
    } else if (s.mode !== 'fly') {
      s.rz.target = 0;
      s.rx.target = 0;
    }
    if (s.mode !== 'fly') s.rz.step(dt);
    s.rx.step(dt);
    s.node.position.copy(s.p);
    if (s.mode === 'slot') s.node.position.y += Math.min(0.01, this.dips[2].value * 0.05);
    s.node.rotation.set(s.rx.value, s.ry, s.rz.value);
    const glow = s.mode === 'slot' ? this.glow[2] : 0;
    this.kit.tint(s.id, glow * 0.8);
    if (s.id === 'jump') this.kit.tint('jump_lid', glow * 0.8);
  }

  assemble(k: number) {
    super.assemble(k);
    if (k < 0.96) this.blob.visible = false;
  }

  shadows(pen: ShadowPen) {
    pen(0, CZ, 1.1, 0.16, 0, 0.55, 1);
    for (const x of [-0.8, -0.31, 0.74]) pen(x, -0.3, 0.035, 0.24, 0, 0.45, 1);
    for (const u of [0.24, 0.46, 0.66, 0.84]) {
      this.curve.getPoint(u, V);
      pen(V.x, V.z, 0.09, 0.09, 0, 0.35, 0);
    }
  }

  dispose() {
    super.dispose();
    this.netSheet.dispose();
    this.flag.dispose();
    this.print.texture.dispose();
    this.bubblePrint.texture.dispose();
  }
}
