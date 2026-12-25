import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, loadImage, loadPicture, printFonts, rigid, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { Keyboard, layKeys, type KeySpec } from './keyboard';
import { BANK, DESKTOP, DOC, NOTE, POPUP, drawCursor, drawDesktop, drawKnown, drawNote, drawSticker, passage, type Question } from './studypet.desktop';
import { Card, type Button } from './studypet.card';
import { Pet, type Clip } from './studypet.pet';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { Carry, EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Study Pet: the pet lives on a desktop, and asks about what is open on it.
 *
 * A passage of the document is marked, the small computer beside the monitor
 * thinks (the app's language model runs on the visitor's own machine), and the
 * passage comes out of the screen as a card: on its back the passage, on its
 * front the app's real popup with a question about it. The pet has climbed out
 * to hold it. A right answer goes on the pile of things that are known; a
 * wrong one goes back into the document and is asked again soon, which is how
 * the app plans its reviews.
 */

const DY = 0.3;
const W = 1.68;
const SW = 1.62;
const SH = 0.972;
const MY = DY + 0.115 + 1.05 / 2;
const MZ = -0.2;
const TOP = MY + 1.05 / 2;
/** where the taskbar begins, in the room */
const BAR = MY + (0.5 - (DESKTOP.h - DESKTOP.bar) / DESKTOP.h) * SH;
/** the pet, on the screen and out of it */
const SMALL = 0.17;
const BIG = 0.29;
const G = 7.6;
const PC = new THREE.Vector3(-0.885, DY + 0.38, 0.05);

const ROWS: KeySpec[][] = [
  [{ c: '\x1b', text: 'Esc', tone: 'grey' }, ...[...'1234567890-='].map((c) => ({ c })), { c: '\b', text: '\u232B', w: 2, tone: 'grey' }],
  [{ c: '\t', text: 'Tab', w: 1.5, tone: 'grey' }, ...[...'QWERTYUIOP[]'].map((c) => ({ c })), { c: '\\', w: 1.5, tone: 'grey' }],
  [{ c: '', text: 'Caps', w: 1.75, tone: 'grey' }, ...[..."ASDFGHJKL;'"].map((c) => ({ c })), { c: '\n', text: 'Enter', w: 2.25, tone: 'green' }],
  [{ c: '', text: 'Shift', w: 2.25, tone: 'grey' }, ...[...'ZXCVBNM,./'].map((c) => ({ c })), { c: '', text: 'Shift', w: 2.75, tone: 'grey' }],
  [{ c: '', text: 'Ctrl', w: 1.25, tone: 'grey' }, { c: '', text: 'Fn', w: 1.25, tone: 'grey' }, { c: '', text: 'Alt', w: 1.25, tone: 'grey' }, { c: ' ', w: 6.25 }, { c: '', text: 'Alt', w: 1.25, tone: 'grey' }, { c: '', text: '\u2190', w: 1.25, tone: 'grey' }, { c: '', text: '\u2192', w: 1.25, tone: 'grey' }, { c: '', text: 'Ctrl', w: 1.25, tone: 'grey' }],
];

/**
 * rest: no question is out; think: the passage is marked; up: its card is on
 * the way; ask: waiting for an answer; turn: answered, it turns over; told:
 * right or wrong; down: it goes on the pile or back into the document
 */
type Phase = 'rest' | 'think' | 'up' | 'ask' | 'turn' | 'told' | 'down';
type Place = 'screen' | 'desk' | 'keys' | 'top' | 'floor' | 'away';

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const C = new THREE.Vector3();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const M = new THREE.Matrix4();
const ONE = new THREE.Quaternion();
/** lying in the tray: face down, the top of the writing away from the viewer */
const LYING = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI, 0, 'YXZ'));
const PILE = 9;
/** the size of a card on the pile, against the one that was held up */
const TINY = 0.15;
/** the page of notes on the screen, and the question in the hands of the pet */
const NOTES: Carry = {
  at: new THREE.Vector3(((DOC[0] + DOC[2] / 2) / DESKTOP.w - 0.5) * SW, MY + (0.5 - (DOC[1] + DOC[3] / 2) / DESKTOP.h) * SH, MZ + 0.03),
  w: (DOC[2] / DESKTOP.w) * SW,
  h: (DOC[3] / DESKTOP.h) * SH,
  crop: [DOC[0] / DESKTOP.w, 1 - (DOC[1] + DOC[3]) / DESKTOP.h, DOC[2] / DESKTOP.w, DOC[3] / DESKTOP.h],
  edge: 'ink',
};
const ASKED: Carry = { at: new THREE.Vector3(), q: new THREE.Quaternion(), w: 0.66, h: 0.5, edge: 'green' };

const curve = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, u: number, out: THREE.Vector3) => {
  const v = 1 - u;
  return out.set(a.x * v * v + 2 * b.x * v * u + c.x * u * u, a.y * v * v + 2 * b.y * v * u + c.y * u * u, a.z * v * v + 2 * b.z * v * u + c.z * u * u);
};

export async function createStudyPet(ctx: SceneContext): Promise<StageScene> {
  const s = new StudyPet(ctx, 260);
  await s.build();
  return s;
}

class StudyPet extends Sculpture {
  readonly origin = new THREE.Vector3(0, 1.05, -0.1);
  readonly posts: Post[] = [-0.66, -0.33, 0, 0.33, 0.66].map((x) => ({ x, z: MZ, r: 0.1, y0: DY + 0.1, y1: TOP }));
  private fonts!: Fonts;
  private card!: Card;
  private pet!: Pet;
  private keyboard!: Keyboard;
  private library!: CanvasImageSource;
  private pics!: { desktop: Print; note: Print; cursor: Print; known: Print };

  private phase: Phase = 'rest';
  /** until something happens by itself (s) */
  private wait = 2;
  /** the visitor asked for this question, so it isn't taken away while they think */
  private wanted = false;
  private readonly queue: Question[] = [...BANK];
  private q: Question = BANK[0];
  private picked = 0;
  private pressed: string | null = null;
  private over = false;

  // the card
  private flight: { kind: 'out' | 'turn' | 'tray' | 'page'; t: number; dur: number; done: () => void } | null = null;
  private readonly tip = { x: new Spring(0.3, { frequency: 2.6, damping: 0.5 }), y: new Spring(0.62, { frequency: 2.8, damping: 0.55 }), z: new Spring(0.3, { frequency: 2.8, damping: 0.6 }) };
  private readonly sway = new Spring(0, { frequency: 1.5, damping: 0.24 });
  private readonly nod = new Spring(0, { frequency: 1.9, damping: 0.26 });
  private swapped = false;
  private readonly from = new THREE.Vector3();

  // the pet
  private place: Place = 'screen';
  private way: 'task' | 'hand' | 'air' = 'task';
  private readonly v = new THREE.Vector3();
  private readonly held = new THREE.Vector3();
  private step = 0;
  private trick = 0;
  private lastKey = -1;

  // the desktop
  private marks!: THREE.Mesh;
  private lines: { x: number; y: number; w: number; h: number }[] = [];
  private marked = 0;
  private marking = 0;
  private text = '';
  private readonly lit = new Spring(1, { frequency: 4.4, damping: 0.62 });
  private on = true;
  private minute = '';
  private cursor!: THREE.Mesh;
  private readonly mouse = { x: 0.2, y: 0.1, home: new THREE.Vector3(), nib: new Spring(0, { frequency: 7, damping: 0.5 }) };

  // the small computer
  private think = 0;
  private spin = 2;
  private readonly button = new Spring(0, { frequency: 7, damping: 0.5 });

  // the pile
  private pile!: THREE.InstancedMesh;
  private known = 0;
  private readonly lift = new Spring(0, { frequency: 4.4, damping: 0.3 });

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.6, el: 13 } : { top: 1.62, el: 11.5 };
  }

  /** where it stands while it waits for an answer */
  private get spot() {
    return V.set(this.ctx.compact() ? 0.05 : 0.335, DY, 0.415);
  }

  async build() {
    const dir = '/images/stage/study-pet';
    const small = Object.fromEntries('mouse_l mouse_wheel board board_plate still_rubber still_graphite fan strip power still_green'.split(' ').map((n) => [n, { hull: 0 }]));
    const [kit, fonts, sheet, library] = await Promise.all([
      Kit.load(this.ctx, 'studypet', { '@mid': { albedo: 0.4 }, bezel: { hull: 0, poked: false }, ...small }),
      printFonts(),
      loadPicture(`${dir}/pet.webp`),
      loadImage(`${dir}/library.webp`),
    ]);
    this.use(kit);
    this.fonts = fonts;
    this.library = library;
    const own = (m: THREE.ShaderMaterial) => kit.own(m);

    this.pics = {
      desktop: createPrint(DESKTOP.w, DESKTOP.h, 2),
      note: createPrint(NOTE[2], NOTE[3], 2),
      cursor: createPrint(24, 32, 3),
      known: createPrint(160, 116, 1),
    };
    const screen = kit.get('screen');
    screen.material = own(rigid(createPicture(this.pics.desktop.texture, { gloss: 0.1 })));
    this.pics.cursor.draw((g) => drawCursor(g));
    this.pics.known.draw((g, w, h) => drawKnown(g, w, h));

    // what lies on the picture: the marker's lines, the typed note, the cursor
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    mg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(4 * 4 * 3).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    mg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(4 * 4 * 2), 2));
    mg.setIndex(Array.from({ length: 4 }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat());
    const ink = createPrint(4, 4, 1);
    ink.draw((g, w, h) => {
      g.fillStyle = '#A6F0BF';
      g.fillRect(0, 0, w, h);
    });
    const marker = own(rigid(createPicture(ink.texture, { transparent: true })));
    // like a real one, it darkens the paper and leaves the letters
    marker.blending = THREE.CustomBlending;
    marker.blendSrc = THREE.DstColorFactor;
    marker.blendDst = THREE.ZeroFactor;
    marker.depthWrite = false;
    this.marks = new THREE.Mesh(mg, marker);
    this.marks.frustumCulled = false;
    this.marks.renderOrder = 1;
    this.marks.position.z = 0.0035;
    screen.add(this.marks);

    const note = new THREE.Mesh(new THREE.PlaneGeometry((NOTE[2] / DESKTOP.w) * SW, (NOTE[3] / DESKTOP.h) * SH), own(rigid(createPicture(this.pics.note.texture))));
    const [nx, ny] = this.local(NOTE[0] + NOTE[2] / 2, NOTE[1] + NOTE[3] / 2);
    note.position.set(nx, ny, 0.003);
    screen.add(note);
    this.write('');

    const pointer = own(rigid(createPicture(this.pics.cursor.texture, { transparent: true })));
    pointer.depthWrite = false;
    this.cursor = new THREE.Mesh(new THREE.PlaneGeometry((24 / DESKTOP.w) * SW * 1.15, (32 / DESKTOP.h) * SH * 1.15).translate((12 / DESKTOP.w) * SW * 1.15, -(16 / DESKTOP.h) * SH * 1.15, 0), pointer);
    this.cursor.renderOrder = 8;
    this.cursor.position.z = 0.02;
    screen.add(this.cursor);

    this.keyboard = new Keyboard(layKeys(ROWS.map((keys) => ({ keys })), 0.0585, 0.0062, 0.019, 10), fonts, own);
    this.keyboard.mesh.position.y = 0.0062;
    kit.get('keys').add(this.keyboard.mesh);

    const tag = createPrint(300, 56, 1);
    tag.draw((g, w, h) => {
      g.fillStyle = '#F7F7F2';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#151816';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = fonts.sans(760, 37);
      g.fillText('Known', w / 2, h / 2 + 2);
    });
    kit.get('sheet_tray').material = own(createPicture(tag.texture, { lit: 0.6 }));

    for (let i = 0; i < 2; i++) {
      const s = createPrint(i ? 190 : 250, 250, 1);
      s.draw((g, w, h) => drawSticker(g, w, h, i, fonts));
      kit.get(`sheet_sticker_${i}`).material = own(createPicture(s.texture, { lit: 0.35, transparent: true }));
    }

    // the pile of cards
    const one = new THREE.BoxGeometry(1.08 * TINY, 0.007, 0.78 * TINY);
    const uv = one.getAttribute('uv') as THREE.BufferAttribute;
    // only the top shows the print, the sides are paper
    for (let i = 0; i < uv.count; i++) if (Math.floor(i / 4) !== 2) uv.setXY(i, 0.03, 0.97);
    this.pile = new THREE.InstancedMesh(one, own(createPicture(this.pics.known.texture, { lit: 0.8 })), PILE);
    this.pile.frustumCulled = false;
    kit.get('tray').add(this.pile);

    this.card = new Card(fonts, own);
    this.art.add(this.card.node);
    this.pet = new Pet(sheet, own);
    this.art.add(this.pet.node, this.pet.shadow);
    this.pet.size = SMALL;
    this.pet.p.set(-0.42, BAR, MZ + 0.03);
    this.pet.play('right');

    this.mouse.home.copy(kit.get('mouse').position);
    kit.uniforms('strip').uTintColor.value.set('#7DFFB9');
    this.turnTo(BANK[0]);
    this.show(0);
    this.stack();
    this.handles();
    // the first question is ready before anyone asks
    await this.card.write(BANK[0]);
    this.offer();
  }

  /** a point of the desktop, on the screen's own sheet */
  private local(x: number, y: number): [number, number] {
    return [(x / DESKTOP.w - 0.5) * SW, (0.5 - y / DESKTOP.h) * SH];
  }

  private handles() {
    const kit = this.kit;
    this.part('hit_screen', { hint: () => (this.idle ? 'Ask me something' : ''), click: (at) => (this.click(), this.idle && this.on ? this.ask(true) : this.ctx.poke(at, 0.4)) });
    this.part('hit_back', { hint: '', click: (at) => this.ctx.poke(at, 0.7) });
    this.part('hit_pc', { hint: () => (this.on ? 'The model runs in here' : 'Switched off'), tint: ['fan'], click: () => (this.click(), this.idle && this.on ? this.ask(true) : this.purr()) });
    this.part('power', { hint: () => (this.on ? 'Switch it off' : 'Switch it on'), tint: ['power'], click: () => this.power(!this.on) });
    this.part('hit_keys', {
      hint: () => (this.text ? 'Keep typing' : 'Type a note'),
      keys: true,
      press: (at) => {
        this.keyboard.begins(this.text, false);
        this.strike(this.keyboard.at(kit.get('keys').worldToLocal(this.art.localToWorld(V.copy(at)))), true);
      },
      click: () => {},
    });
    this.part('hit_mouse', { hint: '', click: () => this.click() });
    this.part('hit_tray', {
      hint: () => (this.known ? `${this.known} known so far` : 'Right answers go here'),
      click: () => this.lift.kick(1.1),
    });
    this.parts.push({
      meshes: [this.pet.body],
      hint: 'Pick it up',
      cursor: 'grab',
      liftable: true,
      click: () => this.perform(),
      grab: (hand) => this.take(hand),
    });
    // the card and its buttons
    const words: Record<Button, () => string> = {
      a: () => this.q.options[0],
      b: () => this.q.options[1],
      c: () => this.q.options[2],
      check: () => 'Check it',
      later: () => 'Ask me later',
      skip: () => 'Skip this one',
      close: () => 'Close',
      done: () => 'Next question',
    };
    for (const [id, mesh] of this.card.buttons)
      this.parts.push({
        meshes: [mesh],
        hint: words[id],
        hover: (on) => {
          this.over = on;
          this.card.hover(on ? id : null);
        },
        click: () => (this.click(), this.pushed(id)),
      });
    this.parts.push({
      meshes: [this.card.body, this.card.back],
      hint: '',
      hover: (on) => (this.over = on),
      click: (at) => {
        this.sway.kick((at.x - this.tip.x.value) * 3.4);
        this.nod.kick(-0.9);
      },
    });
  }

  // -------------------------------------------------------------------------
  // questions
  // -------------------------------------------------------------------------

  private get idle() {
    return this.phase === 'rest';
  }

  /** the document shows the page this question comes from */
  private turnTo(q: Question) {
    this.q = q;
    this.paint();
    const g = this.pics.desktop.g;
    g.save();
    this.lines = passage(g, q, this.fonts).map(({ box }) => ({ x: box[0] - 5, y: box[1] - 1, w: box[2] + 10, h: box[3] + 1 }));
    g.restore();
  }

  private paint() {
    const now = new Date();
    this.minute = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.pics.desktop.draw((g) => drawDesktop(g, this.q, this.library, this.minute, this.fonts));
  }

  /** a passage is marked and a question made of it */
  private ask(wanted = false) {
    if (this.phase !== 'rest' || !this.on) return;
    this.wanted = wanted;
    const q = this.queue[0];
    this.phase = 'think';
    if (this.reduced) {
      this.turnTo(q);
      this.marking = 1;
      this.show(1);
      void this.card.write(q).then(() => {
        this.stood();
        this.speak();
      });
      return;
    }
    const start = this.now;
    if (this.q !== q) this.turnTo(q);
    this.marked = 0;
    this.marking = 1;
    void this.card.write(q).then(
      () => {
        // the pictures may take a moment on a slow line; the marker doesn't wait for them
        this.tasks.run('leave', 0, () => {}, () => this.release(), Math.max(0, 0.85 - (this.now - start)));
      },
      () => {
        this.phase = 'rest';
        this.wait = 6;
      },
    );
    if (this.way !== 'hand') this.tasks.after('station', this.place === 'screen' ? 0.55 : 0.2, () => this.station());
    this.offer();
  }

  /** the passage leaves the page */
  private release() {
    if (this.phase !== 'think') return;
    this.phase = 'up';
    this.passageAt(this.from);
    this.card.node.visible = true;
    this.tip.x.snap(this.spot.x);
    this.tip.y.snap(this.head(this.spot.y));
    this.tip.z.snap(this.spot.z - 0.1);
    this.sway.snap(0);
    this.nod.snap(0);
    this.flight = {
      kind: 'out',
      t: 0,
      dur: 0.95,
      done: () => {
        this.stood();
        this.nod.kick(1.1);
        this.pet.squash.kick(-3.4);
      },
    };
  }

  private passageAt(out: THREE.Vector3) {
    const l = this.lines;
    const [x, y] = this.local(l[0].x + 178, (l[0].y + l[l.length - 1].y + l[0].h) / 2);
    return out.set(x, MY + y, MZ + 0.06);
  }

  /** it stands, and waits for an answer */
  private stood() {
    this.phase = 'ask';
    this.wait = this.wanted ? 60 : 20;
    this.card.node.visible = true;
    if (this.way === 'task') this.pet.play('wave', 1, () => this.pet.play('idle'));
    if (this.wanted) this.speak();
    this.offer();
  }

  private speak() {
    const { ask, options } = this.q;
    this.ctx.say(`${ask} ${options.join(', ')}.`);
  }

  private pushed(id: Button) {
    if (this.phase === 'ask') {
      const i = 'abc'.indexOf(id);
      if (i >= 0) this.choose(i);
      else if (id === 'check') this.check();
      else this.put(id === 'skip' ? 'skip' : 'later');
    } else if (this.phase === 'told') this.next();
  }

  /** an answer is picked, and a moment later checked */
  private choose(i: number) {
    this.picked = i;
    this.card.show(`sel${i as 0 | 1 | 2}`);
    this.tasks.after('check', this.reduced ? 0.05 : 0.42, () => this.check());
  }

  private check() {
    if (this.phase !== 'ask') return;
    this.tasks.stop('check');
    this.phase = 'turn';
    this.swapped = false;
    if (this.reduced) {
      this.card.show(String(this.picked) as '0' | '1' | '2');
      this.card.tall.snap(this.card.tall.target);
      this.told();
      return;
    }
    this.flight = { kind: 'turn', t: 0, dur: 0.82, done: () => this.told() };
  }

  /** right or wrong, and why */
  private told() {
    this.phase = 'told';
    this.wait = 7;
    const right = this.picked === this.q.right;
    this.ctx.say(`${right ? 'Correct.' : `Not quite. The answer is ${this.q.options[this.q.right]}.`} ${this.q.passage}`);
    if (right) this.cheer();
    else this.sulk();
    this.offer();
  }

  /** the queue: what was right goes to the end, what was wrong comes back after one other question */
  private next(wanted = true) {
    if (this.phase !== 'told') return;
    const right = this.picked === this.q.right;
    this.queue.splice(this.queue.indexOf(this.q), 1);
    if (right) this.queue.push(this.q);
    else this.queue.splice(1, 0, this.q);
    this.again = wanted;
    if (right) this.down('tray');
    else this.down('page');
  }
  /** the visitor wants the next one right away */
  private again = false;

  private put(why: 'later' | 'skip') {
    if (this.phase !== 'ask') return;
    this.tasks.stop('check');
    this.queue.splice(this.queue.indexOf(this.q), 1);
    if (why === 'skip') this.queue.push(this.q);
    else this.queue.splice(1, 0, this.q);
    this.again = why === 'skip';
    this.down('page');
  }

  private down(kind: 'tray' | 'page') {
    this.phase = 'down';
    this.over = false;
    this.card.hover(null);
    const done = () => {
      this.card.node.visible = false;
      if (kind === 'tray') {
        this.known++;
        this.lift.kick(0.5);
        this.stack();
      }
      this.marking = 0;
      this.phase = 'rest';
      this.wait = this.again ? 0.25 : 4.5;
      if (this.again) this.wanted = true;
      this.offer();
      if (this.reduced && this.again) this.ask(true);
      else if (this.way === 'task' && !this.tasks.has('pet')) this.roam();
    };
    if (this.reduced) done();
    else this.flight = { kind, t: 0, dur: kind === 'tray' ? 0.86 : 0.7, done };
    this.offer();
  }

  /** the same things for keyboards and screen readers; a pressed button keeps its place */
  private offer() {
    const list = this.actions;
    list.length = 0;
    const add = (id: string, label: string, run: () => void) =>
      list.push({
        id,
        label,
        run: () => {
          this.pressed = id;
          run();
        },
      });
    const ids = ['one', 'two', 'three'];
    if (this.phase === 'ask' || this.phase === 'up') {
      this.q.options.forEach((o, i) => add(ids[i], `Answer: ${o}`, () => this.phase === 'ask' && this.choose(i)));
      add('four', 'Skip this question', () => this.put('skip'));
    } else {
      const at = this.pressed && ['one', 'two', 'three', 'four'].includes(this.pressed) ? this.pressed : 'one';
      add(at, this.phase === 'told' ? 'Next question' : 'Ask me a question', () => (this.phase === 'told' ? this.next() : this.ask(true)));
    }
    add('pet', 'Play with the pet', () => this.perform());
    add('power', this.on ? 'Switch the computer off' : 'Switch the computer on', () => this.power(!this.on));
    this.ctx.changed();
  }

  // -------------------------------------------------------------------------
  // the desktop and what stands around it
  // -------------------------------------------------------------------------

  private write(text: string) {
    this.text = text;
    this.pics.note.draw((g, w, h) => drawNote(g, w, h, text, this.fonts));
  }

  /** the visitor types on their own keyboard */
  type(k: string) {
    const key = this.keyboard.typed(k);
    if (!key) return false;
    // what the pet stepped on goes too
    if (this.keyboard.begins(this.text, true)) this.write('');
    this.strike(key.i, true, key.c);
    return true;
  }

  /** a key goes down: the visitor's, or one the pet steps on */
  private strike(i: number, own = false, c = this.keyboard.board.keys[i].c) {
    this.keyboard.tap(i);
    if (!this.on) return;
    if (c === '\n') {
      if (own && this.phase === 'told') this.next();
      else if (own) this.ask(true);
      if (this.text) this.write('');
    } else if (c === '\x1b') {
      if (own) this.put('later');
    } else if (c === '\b') this.write(this.text.slice(0, -1));
    else if (c && c !== '\t' && this.text.length < 30) this.write(this.text + (this.text ? c.toLowerCase() : c));
  }

  /** the little mouse clicks when the visitor does */
  private click() {
    this.mouse.nib.kick(26);
  }

  /** how much of the passage is marked, line by line */
  private show(k: number) {
    this.marked = k;
    const pos = this.marks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const all = this.lines.reduce((a, l) => a + l.w, 0);
    let left = k * all;
    for (let i = 0; i < 4; i++) {
      const l = this.lines[i];
      const w = l ? Math.max(0, Math.min(l.w, left)) : 0;
      left -= l?.w ?? 0;
      const [x0, y0] = l ? this.local(l.x, l.y + l.h) : [0, 0];
      const [x1, y1] = l ? this.local(l.x + w, l.y) : [0, 0];
      pos.setXYZ(i * 4, x0, y0, 0);
      pos.setXYZ(i * 4 + 1, x1, y0, 0);
      pos.setXYZ(i * 4 + 2, x1, y1, 0);
      pos.setXYZ(i * 4 + 3, x0, y1, 0);
    }
    pos.needsUpdate = true;
    this.marks.visible = k > 0.001;
  }

  private purr() {
    this.think = Math.max(this.think, 1);
  }

  private power(on: boolean) {
    if (this.on === on) return;
    this.button.kick(-3);
    this.on = on;
    this.lit.target = on ? 1 : 0;
    this.tasks.stop('boot');
    if (on) {
      this.paint();
      this.wait = 1.6;
    } else {
      this.tasks.stop('leave');
      this.tasks.stop('check');
      this.tasks.after('boot', 5, () => this.power(true));
      if (this.phase !== 'rest') {
        // the question goes with it
        this.phase = 'rest';
        this.flight = null;
        this.card.hover(null);
        this.over = false;
        this.tasks.run('fold', 0.22, (u) => this.card.node.scale.set(1, Math.max(0.001, 1 - u), 1), () => (this.card.node.visible = false));
        this.show(0);
        this.marking = 0;
      }
      // and the pet falls out of the screen
      if (this.place === 'screen' && this.way === 'task' && !this.reduced) {
        this.tasks.stop('pet');
        this.tasks.stop('station');
        this.drop(this.v.set(0.25, 1.5, 1.5));
      } else if (this.place === 'screen' && this.reduced) this.put0();
    }
    this.offer();
  }

  /** straight to its place, without the way there */
  private put0() {
    this.tasks.stop('pet');
    this.way = 'task';
    this.place = 'desk';
    this.pet.p.copy(this.spot);
    this.pet.flat = 0;
    this.pet.size = BIG;
    this.pet.play('idle');
  }

  private stack() {
    const n = Math.min(PILE, this.known);
    this.pile.visible = n > 0;
    this.pile.count = Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const a = Math.sin(i * 12.9 + 1) * 0.16;
      const up = Math.max(0, this.lift.value) * (0.03 + i * 0.02);
      M.compose(V.set(Math.sin(i * 7.3) * 0.006, 0.0045 + i * 0.0074 + up, Math.cos(i * 5.1) * 0.006), Q.setFromEuler(E.set(0, a + up * 2, 0)), U.set(1, 1, 1));
      this.pile.setMatrixAt(i, M);
    }
    this.pile.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // the pet
  // -------------------------------------------------------------------------

  /** the height of the tail's tip over a pet that stands at y */
  private head(y: number) {
    return y + BIG * 1.03 + 0.03;
  }

  private hop(x: number, y: number, z: number, place: Place, then?: () => void, high = 0.16, dur?: number) {
    const from = this.pet.p.clone();
    const to = new THREE.Vector3(x, y, z);
    const [f0, f1] = [this.pet.flat, place === 'screen' ? 1 : 0];
    const [s0, s1] = [this.pet.size, place === 'screen' ? SMALL : BIG];
    const t = dur ?? 0.34 + from.distanceTo(to) * 0.3;
    this.way = 'task';
    this.place = 'away';
    this.pet.play(x < from.x - 0.02 ? 'left' : x > from.x + 0.02 ? 'right' : 'fall');
    this.pet.squash.kick(4);
    this.tasks.run(
      'pet',
      t,
      (u) => {
        const p = this.pet.p.lerpVectors(from, to, u);
        // over whatever is on the way
        p.y = lerp(from.y, to.y, u) + 4 * (high + Math.max(0, to.y - from.y) * 0.15) * u * (1 - u);
        this.pet.flat = lerp(f0, f1, smooth(clamp01(u * 1.6)));
        this.pet.size = lerp(s0, s1, smooth(u));
      },
      () => {
        this.place = place;
        this.pet.p.copy(to);
        this.pet.squash.kick(-5.4);
        this.pet.play('idle');
        if (then) then();
      },
    );
  }

  private walk(x: number, then?: () => void) {
    const from = this.pet.p.x;
    const way = x - from;
    const speed = this.place === 'screen' ? 0.17 : 0.24;
    this.way = 'task';
    this.pet.play(way < 0 ? 'left' : 'right');
    this.tasks.run('pet', Math.max(0.05, Math.abs(way) / speed), (u) => (this.pet.p.x = from + way * u), () => {
      this.pet.play('idle');
      if (then) then();
    });
  }

  /** to its place under the question */
  private station() {
    if (this.way === 'hand' || this.way === 'air') return;
    const { x, y, z } = this.spot;
    const p = this.pet.p;
    this.tasks.stop('roam');
    if (this.place === 'desk' && Math.abs(p.x - x) < 0.04) {
      if (this.phase === 'rest' || this.phase === 'think') this.pet.play('idle');
      return;
    }
    if (this.place === 'desk' && Math.abs(p.x - x) < 0.24) this.walk(x);
    else this.hop(x, y, z, 'desk', () => this.phase === 'ask' && this.pet.play('wave', 1, () => this.pet.play('idle')), this.place === 'top' ? 0.1 : 0.24);
  }

  /** what it does with nobody asking anything: a little of everything, in turn */
  private roam() {
    if (this.phase !== 'rest' || !this.here || this.reduced || this.way !== 'task') return;
    const on = (s = 0.7) => this.tasks.after('roam', s, () => this.roam());
    const k = this.step++ % 6;
    if (this.place === 'screen') {
      if (this.on) this.walk(this.pet.p.x > 0 ? -0.5 : 0.5, () => on(0.4));
      else this.station();
    } else if (this.place === 'top') this.walk(this.pet.p.x > 0 ? -0.35 : 0.4, () => on());
    else if (k === 1 || k === 4) {
      // over the keys, which types something
      this.hop(-0.62, DY + 0.052, 0.27, 'keys', () => this.walk(0.1, () => this.hop(this.spot.x, DY, this.spot.z, 'desk', () => on())));
    } else if (k === 3) this.hop(0.5, TOP, MZ, 'top', () => this.walk(-0.2, () => on()), 0.12, 0.8);
    else if (k === 5 && this.on) this.hop(0.3, BAR, MZ + 0.03, 'screen', () => this.walk(-0.5, () => on()));
    else this.pet.play(k === 0 ? 'skip' : 'stomp', 3, () => {
      this.pet.play('idle');
      on(0.5);
    });
  }

  private cheer() {
    if (this.reduced) return;
    if (this.way !== 'task') return;
    const p = this.pet.p;
    this.pet.play('twirl', 2, () => this.pet.play('idle'));
    this.pet.squash.kick(5);
    this.nod.kick(-1.5);
    // in front of the card, so it can be seen
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r = 0.45 + ((i * 7) % 10) / 9;
      this.fx.spawn({ x: p.x + Math.cos(a) * 0.14, y: p.y + 0.2, z: p.z + 0.08, vx: Math.cos(a) * r, vy: 1.5 + ((i * 13) % 10) * 0.13, vz: 0.1 + Math.abs(Math.sin(a)) * r * 0.4, life: 1.2 + ((i * 3) % 7) * 0.12, size: 1.8 + (i % 4) * 0.7, accent: i % 3 === 0 ? 'matcha' : i % 3 === 1, floor: DY + 0.01 });
    }
  }

  private sulk() {
    if (this.reduced) return;
    this.sway.kick(1.5);
    if (this.way === 'task') this.pet.play('stomp', 2, () => this.pet.play('idle'));
  }

  /** a click on it: another of its animations, as in the app */
  private perform() {
    if (this.way !== 'task') return;
    const list: Clip[] = this.phase === 'rest' ? ['skip', 'fire', 'twirl', 'stomp'] : ['twirl', 'skip', 'stomp'];
    const clip = list[this.trick++ % list.length];
    if (this.reduced) return;
    this.tasks.stop('pet');
    this.tasks.stop('roam');
    if (this.place === 'away') return this.drop(this.v.set(0, 0.4, 0));
    this.pet.squash.kick(4.5);
    this.pet.play(clip, clip === 'fire' ? 3 : 2, () => {
      this.pet.play('idle');
      this.tasks.after('roam', 0.8, () => this.roam());
    });
  }

  private take(hand: Hand) {
    if (this.reduced) return null;
    this.tasks.stop('pet');
    this.tasks.stop('roam');
    this.tasks.stop('station');
    this.way = 'hand';
    this.place = 'away';
    this.pet.play('held');
    this.held.copy(hand.at);
    return {
      move: (h: Hand) => void this.held.copy(h.at),
      release: (h: Hand) => {
        this.v.copy(h.v).clampLength(0, 4.2);
        this.drop(this.v);
      },
    };
  }

  /** let go in mid air */
  private drop(v: THREE.Vector3) {
    this.v.copy(v);
    this.way = 'air';
    this.place = 'away';
    this.pet.play('fall');
    this.pet.lean.kick(-v.x * 2.4);
  }

  /** what is under a point: how high, and what it is */
  private under(x: number, z: number, y: number): [number, Place] {
    if (Math.abs(x) < W / 2 && Math.abs(z - MZ) < 0.13 && y > TOP - 0.05) return [TOP, 'top'];
    if (Math.abs(x + 0.262) < 0.47 && Math.abs(z - 0.235) < 0.17 && y > DY) return [DY + 0.052, 'keys'];
    if (Math.abs(x) < 1.03 && Math.abs(z) < 0.47 && y > DY - 0.05) return [DY, 'desk'];
    return [0, 'floor'];
  }

  private fall(dt: number) {
    const p = this.pet.p;
    const v = this.v;
    v.y -= G * dt;
    v.x *= Math.exp(-0.5 * dt);
    // it comes down in front of the monitor, on the desk if it can
    if (v.y < 0 && p.y < 0.9 && Math.abs(p.x) < 1.1) p.z = toward(p.z, 0.4, 5, dt);
    v.z *= Math.exp(-2 * dt);
    p.addScaledVector(v, dt);
    this.pet.flat = toward(this.pet.flat, 0, 9, dt);
    this.pet.size = toward(this.pet.size, BIG, 9, dt);
    const r = Math.hypot(p.x, p.z);
    if (r > 1.5) {
      p.x *= 1.5 / r;
      p.z *= 1.5 / r;
      v.x *= -0.3;
    }
    const [y, place] = this.under(p.x, p.z, p.y);
    if (p.y > y || v.y > 0) return;
    p.y = y;
    const hard = Math.min(1, -v.y / 3.4);
    this.pet.squash.kick(-3 - hard * 6);
    if (v.y < -1.5) {
      // once more, lower
      v.y *= -0.28;
      v.x *= 0.5;
      v.z = 0;
      if (place === 'desk') this.ctx.poke(p, 0.35 * hard);
      if (place === 'keys') for (const dx of [-0.05, 0.05]) this.strike(this.keyboard.at({ x: p.x + dx + 0.262, z: 0.02 }));
      return;
    }
    this.way = 'task';
    this.place = place;
    this.pet.play('idle');
    if (this.phase === 'rest') this.tasks.after('roam', 0.9, () => (this.place === 'floor' ? this.station() : this.roam()));
    else if (place !== 'desk') this.tasks.after('station', 0.6, () => this.station());
  }

  // -------------------------------------------------------------------------
  // time
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      this.put0();
      this.wanted = false;
      if (this.phase === 'rest') this.ask();
      return;
    }
    if (this.phase === 'rest') {
      this.wait = mode === 'first' ? 0.7 : 1.1;
      if (this.place === 'screen' && !this.tasks.has('pet')) this.walk(0.5, () => this.tasks.after('roam', 0.4, () => this.roam()));
      else if (!this.tasks.has('pet')) this.tasks.after('roam', 0.6, () => this.roam());
    }
  }

  tech(id: string | null) {
    if (!id) return;
    if (id === 'ollama') this.purr();
    else if (id === 'qt' && this.phase === 'rest') this.ask(true);
    else this.perform();
  }

  protected tick(dt: number, m: Motion) {
    const { kit, pet, card } = this;
    const now = new Date();
    if (this.on && this.here && this.minute !== `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`) this.paint();

    // what happens by itself
    if (this.here && dt > 0 && !this.reduced) {
      const busy = this.over || this.way !== 'task';
      if (this.phase === 'rest' && this.on) {
        this.wait -= dt;
        if (this.wait <= 0 && this.way === 'task') this.ask(this.wanted && this.again);
      } else if ((this.phase === 'ask' || this.phase === 'told') && !busy) {
        this.wait -= dt;
        if (this.wait <= 0) {
          if (this.phase === 'told') this.next(false);
          else {
            this.wanted = false;
            this.put('later');
          }
        }
      }
    }

    // the marker, and the machine that makes a question of it
    if (this.marking && this.marked < 1) this.show(Math.min(1, this.marked + dt * 1.45));
    else if (!this.marking && this.marked > 0) this.show(Math.max(0, this.marked - Math.max(dt, 0.001) * 3));
    const thinks = this.on && this.phase === 'think' ? 1 : 0;
    this.think = Math.max(thinks, this.think - dt * 0.7);
    this.spin = toward(this.spin, this.on ? 2.4 + this.think * 30 : 0, this.on ? 5 : 1.1, dt);
    kit.get('fan').rotation.z -= this.spin * dt;
    kit.tint('strip', this.on ? 0.25 + this.think * (0.5 + 0.25 * Math.sin(this.t * 26)) : 0);
    if (this.think > 0.55 && this.here && Math.random() < dt * 26) this.fx.spawn({ x: PC.x + (Math.random() - 0.5) * 0.13, y: PC.y, z: PC.z + (Math.random() - 0.5) * 0.2, vx: 0.05, vy: 0.34, vz: 0, life: 0.8, size: 1.1, accent: true, g: -0.05, drag: 0.6 });
    this.button.step(dt);
    kit.get('power').position.y = DY + 0.372 + Math.min(0, this.button.value) * 0.03;

    // the picture goes out in a line, and comes back
    const screen = kit.get('screen');
    if (!this.lit.settled || !this.on) {
      this.lit.step(dt);
      const k = Math.max(0, this.lit.value);
      const line = clamp01(k * 3.2);
      screen.scale.set(0.02 + 0.98 * smooth(line), Math.max(0.004, k > 0.3 ? (k - 0.3) / 0.7 : 0.004), 1);
      screen.visible = k > 0.02;
    } else if (screen.scale.y !== 1) screen.scale.set(1, 1, 1);

    this.follow(dt);
    this.keyboard.update(dt);
    if (!this.lift.settled) {
      this.lift.step(dt);
      this.stack();
    }

    this.carry(dt, m);
    this.hold(dt, m);
    card.update(dt);
    const ground = this.way === 'hand' || this.place === 'away' || this.place === 'floor' ? this.under(pet.p.x, pet.p.z, pet.p.y)[0] : pet.p.y;
    pet.update(dt, m.yaw, ground);
  }

  /** the little mouse and its cursor do what the visitor's own does */
  private follow(dt: number) {
    const at = this.ctx.pointer();
    const o = this.mouse;
    if (at) {
      o.x = toward(o.x, THREE.MathUtils.clamp((at.x - (this.ctx.compact() ? 0 : 0.2)) / 0.62, -1, 1), 15, dt);
      o.y = toward(o.y, THREE.MathUtils.clamp((at.y - 0.05) / 0.72, -1, 1), 15, dt);
    }
    this.cursor.position.x = o.x * SW * 0.48;
    this.cursor.position.y = o.y * SH * 0.46;
    const node = this.kit.get('mouse');
    node.position.set(o.home.x + o.x * 0.085, o.home.y, o.home.z - o.y * 0.07);
    node.rotation.y = -o.x * 0.16;
    o.nib.step(dt);
    this.kit.get('mouse_l').rotation.x = Math.max(0, o.nib.value) * 0.09;
  }

  /** the pet in the hand, in the air, or on its feet */
  private carry(dt: number, m: Motion) {
    const { pet } = this;
    if (this.way === 'hand') {
      const p = pet.p;
      const x = p.x;
      p.x = toward(p.x, this.held.x, 22, dt);
      p.y = toward(p.y, Math.max(0.02, this.held.y - pet.size * 0.72), 22, dt);
      p.z = toward(p.z, Math.max(this.held.z, 0.22), 14, dt);
      pet.flat = toward(pet.flat, 0, 12, dt);
      pet.size = toward(pet.size, BIG, 10, dt);
      if (dt > 0) pet.lean.target = THREE.MathUtils.clamp(((p.x - x) / dt) * -0.22, -0.7, 0.7);
      return;
    }
    pet.lean.target = this.place === 'screen' ? 0 : THREE.MathUtils.clamp(-m.ax * 0.02, -0.25, 0.25);
    if (this.way === 'air') {
      const n = Math.max(1, Math.ceil(dt / 0.012));
      for (let i = 0; i < n && this.way === 'air'; i++) this.fall(dt / n);
      return;
    }
    // each step presses a key
    if (this.place === 'keys') {
      const k = Math.floor((pet.p.x + 1) / 0.062);
      if (k !== this.lastKey) {
        this.lastKey = k;
        this.strike(this.keyboard.at({ x: pet.p.x + 0.262, z: 0.03 + ((k * 7) % 3) * 0.02 }));
      }
    }
  }

  /** the card: above the pet, or on its way */
  private hold(dt: number, m: Motion) {
    const { card, pet, tip } = this;
    if (!card.node.visible || this.tasks.has('fold')) return;
    const wide = this.ctx.compact() ? 0.3 : 0.55;
    tip.x.target = THREE.MathUtils.clamp(this.way === 'task' && this.place === 'away' ? this.spot.x : pet.p.x, -wide, wide + 0.06);
    tip.y.target = THREE.MathUtils.clamp(this.head(pet.p.y), this.head(DY), this.head(DY) + 0.16);
    tip.z.target = this.spot.z - 0.1;
    for (const s of [tip.x, tip.y, tip.z]) s.step(dt);
    this.sway.target = THREE.MathUtils.clamp(tip.x.velocity * 0.22 - m.ax * 0.03, -0.4, 0.4);
    this.nod.target = THREE.MathUtils.clamp(m.az * 0.025, -0.2, 0.2);
    this.sway.step(dt);
    this.nod.step(dt);
    const size = this.ctx.compact() ? 1.5 : 1;
    const at = C.set(tip.x.value, tip.y.value + Math.sin(this.t * 1.7) * 0.004, tip.z.value);
    // leaning back a little, to the viewer's eyes
    Q.setFromEuler(E.set(-0.06 + this.nod.value * 0.3, this.sway.value * 0.6, -this.sway.value * 0.16, 'YXZ'));
    const f = this.flight;
    if (!f) return card.stand(at, Q, size);

    f.t += dt;
    const u = clamp01(f.t / f.dur);
    const mid = card.middle;
    if (f.kind === 'turn') {
      const a = inOut(u) * Math.PI * 2;
      if (a > Math.PI / 2 && !this.swapped) {
        // it changes while only its edge can be seen
        this.swapped = true;
        card.show(String(this.picked) as '0' | '1' | '2');
      }
      at.y += Math.sin(u * Math.PI) * 0.05;
      card.stand(at, Q.multiply(QA.setFromAxisAngle(UP, a)), size);
    } else {
      const home = U.set(0, mid * size, 0).applyQuaternion(Q).add(at);
      if (f.kind === 'tray') {
        const tray = this.kit.get('tray').position;
        const end = V.set(tray.x, tray.y + 0.01 + Math.min(PILE, this.known) * 0.0074, tray.z);
        const over = OVER.set((home.x + end.x) / 2 + 0.12, home.y + 0.35, home.z + 0.05);
        const k = smooth(u);
        curve(home.clone(), over, end, k, AT);
        card.fly(AT, Q.slerp(LYING, smooth(win(u, 0.08, 0.86))), lerp(size, TINY, easeOut(win(u, 0.05, 0.95))));
      } else {
        const page = this.passageAt(V);
        const over = OVER.set(lerp(page.x, home.x, 0.4), Math.max(page.y, home.y) + 0.06, 0.52);
        // out of the page: the passage first, then it turns to the question
        const k = f.kind === 'out' ? smooth(u) : 1 - smooth(u);
        curve(page, over, home.clone(), k, AT);
        const a = Math.PI * (1 - inOut(win(k, 0.22, 0.95)));
        card.fly(AT, Q.slerp(ONE, 1 - k).multiply(QA.setFromAxisAngle(UP, f.kind === 'out' ? -a : a)), lerp(0.58, size, easeOut(win(k, 0, 0.9))));
      }
    }
    if (u >= 1) {
      this.flight = null;
      f.done();
    }
  }

  assemble(k: number) {
    super.assemble(k);
    this.marks.visible = k > 0.98 && this.marked > 0.001;
  }

  /** it takes in the page that is open on the screen, and gives the question about it */
  handover(to: 'next' | 'prev') {
    if (to === 'prev') {
      NOTES.map = this.pics.desktop.texture;
      return NOTES;
    }
    const { card } = this;
    ASKED.map = card.picture;
    ASKED.fresh = !card.node.visible;
    if (card.node.visible) {
      ASKED.w = card.width * card.node.scale.x;
      ASKED.at.set(0, card.middle, 0.02).multiply(card.node.scale).applyQuaternion(card.node.quaternion).add(card.node.position);
      ASKED.q!.copy(card.node.quaternion);
    } else {
      ASKED.w = 0.66;
      ASKED.at.set(0.24, MY + 0.05, 0.05);
      ASKED.q!.identity();
    }
    ASKED.h = (ASKED.w * card.tall.value) / POPUP.w;
    return ASKED;
  }

  shadows(pen: ShadowPen) {
    pen(0, 0, 1.02, 0.46, 0, 0.4, 1);
    pen(-0.86, 0, 0.05, 0.4, 0, 0.35, 1);
    pen(0.86, 0, 0.05, 0.4, 0, 0.35, 1);
  }

  dispose() {
    super.dispose();
    this.card.dispose();
    this.pet.dispose();
    this.keyboard.dispose();
    for (const p of Object.values(this.pics)) p.texture.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const QA = new THREE.Quaternion();
const OVER = new THREE.Vector3();
const AT = new THREE.Vector3();
