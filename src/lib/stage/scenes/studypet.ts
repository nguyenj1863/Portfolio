import * as THREE from 'three';
import { Kit, Sculpture, paper, type Look } from './kit';
import { createPicture, createPrint, loadPicture, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { backOut, clamp01, easeIn, inOut, lerp, smooth, win } from './motion';
import { PAGE, QUESTIONS, SUBJECTS, drawPage, passage, type Asked } from './studypet.page';
import { Card, HIGH, WIDE } from './studypet.card';
import { Pet, sticker } from './studypet.pet';
import type { TechId } from '@/content/tech';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Study Pet: the visitor's own books, a laptop that has read them, and a pet
 * that asks about them.
 *
 * A sentence in the notes is marked and comes out of the screen as an index
 * card in the colour of its book. A wrong answer can be tried again; a right
 * one turns green, the pet dances, and the card is filed in the box, to be
 * asked again another day. Some time later there is another one. Whoever
 * pulls out a book gets a question from it at once. Nobody has to answer
 * anything.
 */

/** in the laptop's own frame (build_studypet.py): where the pet stands */
const STAND = new THREE.Vector3(0.43, 0.034, 0.25);
const SCREEN = { w: 1.272, h: 0.7988 };
/** the pet, out in the room and on the screen (m) */
const BIG = 0.41;
const SMALL = 0.15;
const LEAP = 0.62;
/** where the card hangs, its middle (m): beside the screen and in front of it; on a phone it is larger and nearer the middle */
const HANGS = { at: new THREE.Vector3(0.79, 1.02, 0.3), size: 1, turn: -0.14 };
const HANGS_SMALL = { at: new THREE.Vector3(0.66, 1.06, 0.36), size: 1.44, turn: -0.06 };
/** s: out of the screen, back into it, and into the box */
const OPEN = 0.72;
const SHUT = 0.4;
const FILE = 0.95;
/** the box: where a subject's cards stand in it, and how large they are there (build_studypet.py) */
const slot = (i: number, out: THREE.Vector3) => out.set(0, 0.019 + 0.112, -0.115 + i * 0.071 + 0.036);
const FILED = 0.329 / WIDE;

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);

const LOOKS = (() => {
  const alu: Look = { as: 'ink', light: ['#CDD1CE', '#DDE0DD'], dark: ['#3F4743', '#666E69'], from: 0.66, to: -0.4, soft: 0.9, pale: 0.86, gloss: 0.5, edge: 0.32, ao: 0.8, scale: 1.8 };
  const oak: Look = { as: 'oil', light: ['#B98A58', '#C39664'], dark: ['#372211', '#5E4024'], second: ['#CFA474', '#D6AE80'], along: 'x', span: [0.7, 0.3], strokes: 0.45, gloss: 0.16 };
  const board = (i: number): Look => ({ as: 'ink', light: [SUBJECTS[i].color, SUBJECTS[i].color], dark: [SUBJECTS[i].deep, SUBJECTS[i].deep], from: 0.5, to: -0.4, soft: 0.85, edge: 0.15 });
  const cloth = (i: number): Look => ({ as: 'felt', light: [SUBJECTS[i].color, SUBJECTS[i].color], dark: [SUBJECTS[i].deep, SUBJECTS[i].deep], nap: 0.0045 });
  const four = (n: string, l: (i: number) => Look | string) => Object.fromEntries([0, 1, 2, 3].map((i) => [`${n}_${i}`, l(i)]));
  return {
    stitch: { as: 'ink', light: ['#E6D7B4', '#EDE0C0'], dark: ['#6E5F42', '#8E7D5B'], from: 0.5, to: -0.2, soft: 0.9, edge: 0 },
    mat: { as: 'felt', light: ['#31473D', '#54705F'], dark: ['#0E1713', '#243A2F'], nap: 0.009 },
    oak,
    chest: { ...oak, light: ['#9A6B40', '#A5764A'], dark: ['#2A180B', '#4A3019'] },
    base: alu,
    shell: alu,
    pad: { ...alu, light: ['#BCC1BD', '#CDD1CE'] },
    dark: { as: 'solid', tone: ['#1D211F', '#20241F'], spec: 0.12 },
    bezel: { as: 'solid', tone: ['#1D211F', '#20241F'], spec: 0.2 },
    keys: { as: 'solid', tone: ['#343A37', '#2C312E'], spec: 0.14 },
    ...four('cover', cloth),
    ...four('tab', board),
    ...four('pages', () => paper('x')),
    ...four('cards', () => paper('z', 0.009)),
    ...four('title', () => ({ as: 'ink', light: ['#F7EBCF', '#FBF1D9'], dark: ['#A8976F', '#B9A880'], from: 0.4, to: -0.5, soft: 1, pale: 0.9, edge: 0, ao: 0.2 })),
  } as Record<string, Partial<Look> | string>;
})();

export async function createStudyPet(ctx: SceneContext): Promise<StageScene> {
  const s = new StudyPet(ctx);
  await s.build();
  return s;
}

class StudyPet extends Sculpture {
  private fonts!: Fonts;
  private page!: Print;
  private card!: Card;
  private pet!: Pet;
  /** which question, and how it is going */
  private n = 0;
  private asked: Asked & { tried: number[] } = { tried: [], known: false, over: -1 };
  private mark = 1;
  /** how far the card has come out of the screen, and the pet; and how far the card is on its way into the box */
  private out = 1;
  private leapt = 1;
  private filed = 0;
  /** it is on its way back into the notes */
  private leaving = false;
  /** the card shakes its head; the pet hops */
  private readonly shake = new Spring(0, { frequency: 3.6, damping: 0.16 });
  private hop = 0;
  /** the books, how far each is pulled out; the dividers in the box, how far each is up */
  private readonly books: { o: THREE.Object3D; at: THREE.Vector3; on: boolean; out: Spring }[] = [];
  private readonly tabs: { o: THREE.Object3D; cards: THREE.Object3D; at: THREE.Vector3; up: Spring }[] = [];
  private readonly chest = new Spring(0, { frequency: 5.5, damping: 0.3 });
  /** s the model has been at work */
  private busy = 0;
  /** the screen, and where the pet stands (in the art's frame) */
  private readonly glass = new THREE.Matrix4();
  private readonly flat = new THREE.Quaternion();
  private readonly normal = new THREE.Vector3();
  private readonly stand = new THREE.Vector3();
  private readonly home = new THREE.Vector3();
  private readonly box = new THREE.Matrix4();

  /** on a narrow screen the labels stand above it (m) */
  readonly tall = 1.72;

  private get q() {
    return QUESTIONS[this.n];
  }

  /** the local model writes the question */
  get active(): TechId | null {
    return this.busy > 0 ? 'ollama' : null;
  }

  tech(id: TechId) {
    if (id === 'ollama') this.poke();
  }

  async build() {
    const [kit, fonts, sheet] = await Promise.all([Kit.load(this.ctx, 'studypet', LOOKS), printFonts(), loadPicture('/images/stage/study-pet/pet.webp')]);
    kit.root.updateMatrixWorld(true);
    this.glass.copy(kit.get('screen').matrixWorld);
    this.glass.decompose(V, this.flat, W);
    this.normal.set(0, 0, 1).applyQuaternion(this.flat);
    this.stand.copy(STAND).applyMatrix4(kit.get('laptop').matrixWorld);
    this.box.copy(kit.get('box').matrixWorld);
    this.onPage(842, 566, this.home).addScaledVector(this.normal, 0.012);
    this.use(kit);
    this.fonts = fonts;
    this.page = createPrint(PAGE.w, PAGE.h, 1.2);
    kit.get('screen').material = kit.own(createPicture(this.page.texture, { gloss: 0.1 }));
    this.card = new Card(fonts, (m) => kit.own(m));
    this.pet = new Pet(sheet, (m) => kit.own(m));
    this.art.add(this.card.node, this.pet.node, this.pet.shadow);
    kit.get('sticker').add(sticker(sheet, (m) => kit.own(m)));

    this.card.answers.forEach((m, i) =>
      this.parts.push({
        meshes: [m],
        cursor: 'pointer',
        hover: (on) => (this.asked.over = on ? i : this.asked.over === i ? -1 : this.asked.over),
        click: () => this.answer(i),
      }),
    );
    this.parts.push({ meshes: [this.card.slab], cursor: 'grab', click: () => this.asked.known && this.file() });
    this.parts.push({ meshes: [this.pet.body], cursor: 'pointer', click: () => this.poke(), hover: (on) => on && !this.reduced && this.pet.clip === 'idle' && this.pet.play('wave', 1, () => this.pet.play('idle')) });
    this.part(['screen'], { cursor: 'pointer', click: () => this.poke() });
    SUBJECTS.forEach((_, i) => {
      const o = kit.get(`book_${i}`) as THREE.Object3D;
      const book = { o, at: o.position.clone(), on: false, out: new Spring(0, { frequency: 2.6, damping: 0.6 }) };
      this.books.push(book);
      this.part([`cover_${i}`, `title_${i}`, `pages_${i}`], { cursor: 'pointer', hover: (on) => (book.on = on), click: () => this.pull(i) });
      const t = kit.get(`tab_${i}`) as THREE.Object3D;
      this.tabs.push({ o: t, cards: kit.get(`cards_${i}`), at: t.position.clone(), up: new Spring(0, { frequency: 3.4, damping: 0.4 }) });
      this.part([`tab_${i}`, `cards_${i}`], { cursor: 'pointer', hover: (on) => (this.tabs[i].up.target = on ? 0.02 : 0), click: () => this.pull(i) });
    });
    this.tell();
    this.lay();
  }

  /** a place on the page, in the art's frame */
  private onPage(x: number, y: number, out: THREE.Vector3) {
    return out.set((x / PAGE.w - 0.5) * SCREEN.w, (0.5 - y / PAGE.h) * SCREEN.h, 0).applyMatrix4(this.glass);
  }

  /** the same things for keyboards and screen readers */
  private tell() {
    const asking = this.out > 0 && !this.asked.known;
    this.actions.length = 0;
    if (asking) for (const [i, text] of this.q.options.entries()) this.actions.push({ id: `answer${i}`, label: `Answer: ${text}`, run: () => this.answer(i) });
    for (const [i, s] of SUBJECTS.entries()) this.actions.push({ id: `book${i}`, label: `Ask me something about ${s.name === 'Computer science' ? 'computer science' : s.name.toLowerCase()}`, run: () => this.pull(i) });
    this.ctx.changed();
  }

  // -------------------------------------------------------------------------
  // asking and answering
  // -------------------------------------------------------------------------

  /** the finished picture: a question is out */
  private lay() {
    this.tasks.clear();
    this.turn(0);
    this.mark = this.out = this.leapt = 1;
    this.hop = this.busy = 0;
    this.shake.snap(0);
    this.chest.snap(0);
    for (const { up } of this.tabs) up.snap(0);
    this.books.forEach((b, i) => {
      b.out.snap(i === this.q.subject ? 1 : 0);
      b.on = false;
    });
    this.pet.play('idle');
    this.card.settle(this.q, this.asked);
    this.write();
    this.tell();
  }

  /** the notes are turned to where this question comes from */
  private turn(n: number) {
    this.n = n;
    this.asked = { tried: [], known: false, over: -1 };
    this.out = this.mark = this.filed = 0;
    this.leaving = false;
  }

  private write() {
    this.page.draw((g, w, h) => drawPage(g, w, h, this.q, this.mark, this.asked.known, this.fonts));
  }

  /** a book is pulled out: a question from it, as soon as the one that is out is gone */
  private pull(subject: number) {
    // (the two of a subject take turns)
    const of = QUESTIONS.flatMap((q, i) => (q.subject === subject ? [i] : []));
    const n = of.find((i) => i > this.n) ?? of[0];
    this.tasks.stop('wait');
    this.tasks.stop('shut');
    const next = () => {
      this.turn(n);
      this.write();
      this.ask();
    };
    if (this.reduced || !this.out) return next();
    if (this.tasks.has('file')) return this.tasks.after('wait', FILE, next);
    this.back(next);
  }

  /** the sentence is marked, and comes out as a card */
  private ask(wait = 0) {
    this.tasks.stop('wait');
    this.asked = { tried: [], known: false, over: -1 };
    this.filed = 0;
    if (this.reduced) {
      this.mark = this.out = 1;
      this.card.settle(this.q, this.asked);
      this.write();
      this.asks();
      return;
    }
    this.tasks.after('busy', wait, () => (this.busy = 1.7));
    this.tasks.run('mark', 0.42, (u) => {
      this.mark = inOut(u);
      this.write();
    }, undefined, wait + 0.12);
    this.tasks.run('card', OPEN, (u) => (this.out = Math.max(1e-3, u)), () => {
      this.out = 1;
      this.asks();
    }, wait + 0.5);
  }

  private asks() {
    this.tell();
    this.ctx.say(`The pet asks: ${this.q.ask} ${this.q.options.join(', ')}?`);
  }

  private answer(i: number) {
    const a = this.asked;
    if (this.out < 0.9 || a.known || a.tried.includes(i)) return;
    if (i !== this.q.right) {
      a.tried.push(i);
      if (!this.reduced) {
        this.shake.velocity += 11;
        this.pet.play('stomp', 1, () => this.pet.play('idle'));
      }
      this.ctx.say(`${this.q.options[i]}: not quite. Try again.`);
      return;
    }
    a.known = true;
    this.write();
    this.tell();
    this.ctx.say(`${this.q.options[i]}: correct. ${this.q.because}`);
    if (this.reduced) return;
    this.pet.play('skip', 2, () => this.pet.play('idle'));
    this.tasks.after('shut', 2.6, () => this.file());
  }

  /** into the box, behind the divider of its subject; some time later the pet asks about something else */
  private file() {
    this.tasks.stop('shut');
    if (this.reduced || this.tasks.has('file')) return;
    const i = this.q.subject;
    this.tasks.run('file', FILE, (u) => (this.filed = u), () => {
      this.chest.velocity += 9;
      this.tabs[i].up.velocity += 0.34;
      this.turn((this.n + 1) % QUESTIONS.length);
      this.write();
      this.tell();
      // at a random moment, as the app does
      this.tasks.after('wait', 6 + Math.random() * 7, () => this.ask());
    });
  }

  /** back into the notes, unanswered */
  private back(then: () => void) {
    this.tasks.stop('mark');
    this.leaving = true;
    const from = this.out;
    this.tasks.run('card', SHUT * from, (u) => (this.out = from * (1 - u)), then);
  }

  /** the pet was clicked: it hops, and has a question if there is none */
  private poke() {
    if (this.reduced) {
      if (this.asked.known) this.pull(QUESTIONS[(this.n + 1) % QUESTIONS.length].subject);
      return;
    }
    if (!this.tasks.has('hop')) this.tasks.run('hop', 0.42, (u) => (this.hop = u), () => ((this.hop = 0), this.land(0.7)));
    if (this.tasks.has('card') || this.tasks.has('mark') || this.tasks.has('file')) return;
    if (this.asked.known) this.file();
    else if (this.out === 0) this.ask();
  }

  private land(k: number) {
    this.pet.squash.velocity -= 7 * k;
  }

  protected begin(mode: EnterMode) {
    this.lay();
    if (mode !== 'first') return;
    // it is on the screen, marks a sentence, and jumps out with a question
    this.turn(0);
    this.leapt = 0;
    this.books[this.q.subject].out.snap(0);
    this.write();
    this.tell();
    this.ask(0.3);
    this.tasks.run('leap', LEAP, (u) => (this.leapt = u), () => this.land(1), 0.7);
  }

  protected tick(dt: number, m: Motion) {
    this.shake.step(dt);
    this.busy = Math.max(0, this.busy - dt);
    this.pose(dt, m);
  }

  private pose(dt: number, m: Motion) {
    const { card, pet } = this;

    // the books: the one the question is from stands out
    const asking = this.out > 0 || this.tasks.has('mark') || this.tasks.has('card');
    this.books.forEach(({ o, at, on, out }, i) => {
      out.target = (asking && !this.filed && i === this.q.subject ? 1 : 0) + (on ? 0.3 : 0);
      out.step(dt);
      const { value: k } = out;
      o.position.copy(at).add(V.set(0, 0, 0.14 * k).applyQuaternion(o.quaternion));
    });
    this.chest.step(dt);
    this.kit.get('box').position.y = 0.016 + Math.max(0, this.chest.value * 0.02);
    this.tabs.forEach(({ o, cards, at, up }) => {
      up.step(dt);
      o.position.y = at.y + Math.max(0, up.value);
      cards.position.y = at.y + Math.max(0, up.value * 0.6);
    });

    // the pet: from the screen to the edge of the keyboard, in one leap
    const u = this.leapt;
    const e = inOut(u);
    pet.p.lerpVectors(this.home, this.stand, e);
    pet.p.y += 0.3 * Math.sin(Math.PI * e) * (1 - e * 0.3) + 0.13 * Math.sin(Math.PI * this.hop);
    pet.p.addScaledVector(this.normal, 0.12 * Math.sin(Math.PI * e));
    pet.size = lerp(SMALL, BIG, smooth(u));
    pet.flat = 1 - smooth(win(u, 0.1, 0.5));
    if (u > 0 && u < 1 && pet.clip !== 'fall') pet.play('fall');
    else if (u === 1 && pet.clip === 'fall') pet.play('idle');
    pet.update(this.reduced ? 0 : dt, m.yaw, u > 0.4 ? this.stand.y : null);

    // the card: from the marked sentence to beside the screen
    card.node.visible = this.out > 0;
    if (!card.node.visible) return;
    const hangs = this.ctx.compact() ? HANGS_SMALL : HANGS;
    const opening = this.tasks.has('card') && this.out < 1;
    const k = this.leaving ? inOut(this.out) : opening ? backOut(this.out, 1.1) : 1;
    const flat = clamp01(1 - smooth(win(this.out, 0.05, 0.7)));
    const from = this.from();
    const { node } = card;
    // (it keeps its face to the viewer)
    node.quaternion.setFromEuler(E.set(-0.05 + 0.012 * Math.sin(this.t * 0.9), -m.yaw + hangs.turn + this.shake.value * 0.1, 0.012 * Math.sin(this.t * 0.7))).slerp(this.flat, flat);
    node.scale.set(lerp(from.sx, hangs.size, k), lerp(from.sy, hangs.size, k), lerp(0.3, hangs.size, k));
    node.position.lerpVectors(from.at, hangs.at, k).addScaledVector(this.normal, 0.2 * Math.sin(Math.PI * clamp01(this.out)) + 0.012);
    node.position.x += this.shake.value * 0.02;
    node.position.y += 0.006 * Math.sin(this.t * 1.25);
    if (this.filed > 0) this.drop(node, this.filed);
    card.update(dt, this.q, this.asked, opening ? win(this.out, 0.45, 1) : 1);
  }

  /** over the box, and down into it */
  private drop(node: THREE.Object3D, u: number) {
    const go = inOut(win(u, 0, 0.62));
    const down = easeIn(win(u, 0.6, 1));
    slot(this.q.subject, V);
    V.y += 0.34 * (1 - down);
    V.applyMatrix4(this.box);
    node.position.lerp(V, go).add(W.set(0, 0.16 * Math.sin(Math.PI * go), 0.1 * Math.sin(Math.PI * go)));
    this.box.decompose(V, Q, W);
    node.quaternion.slerp(Q.multiply(QX.setFromAxisAngle(X, -0.14)), go);
    node.scale.setScalar(lerp(node.scale.x, FILED, go));
  }

  /** the marked sentence as the card's first shape: where its middle is, and how much smaller */
  private from() {
    const { box } = passage(this.page.g, this.q, this.fonts);
    FROM.sx = (((box.w + 16) / PAGE.w) * SCREEN.w) / WIDE;
    FROM.sy = ((box.h / PAGE.h) * SCREEN.h) / HIGH;
    return this.onPage(box.x + box.w / 2, box.y + box.h / 2, FROM.at) && FROM;
  }

  shadows(pen: ShadowPen) {
    pen(-0.06, -0.1, 1.36, 0.64, 0, 0.95, 1);
  }

  dispose() {
    this.card.dispose();
    this.pet.dispose();
    this.page.texture.dispose();
    super.dispose();
  }
}

const QX = new THREE.Quaternion();
const FROM = { at: new THREE.Vector3(), sx: 1, sy: 1 };
