import * as THREE from 'three';
import { Kit, Sculpture, type Look } from './kit';
import { createPicture, createPrint, loadPicture, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { backOut, clamp01, inOut, lerp, smooth, win } from './motion';
import { PAGE, QUESTIONS, drawPage, passage, type Asked } from './studypet.page';
import { Card } from './studypet.card';
import { Pet } from './studypet.pet';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Study Pet: notes are open on a laptop, and the pet asks about them.
 *
 * A sentence is marked and comes out of the screen as a card with a question
 * about it. A right answer turns green and the pet dances; a wrong one can be
 * tried again. Once it is answered the card goes back into the notes, the page
 * turns, and some time later the pet asks about that one, or at once if it is
 * clicked. Nobody has to answer anything.
 */

/** in the laptop's own frame (build_studypet.py): where the pet stands */
const STAND = new THREE.Vector3(0.5, 0.045, 0.3);
const SCREEN = { w: 1.4, h: 0.8792 };
/** the pet, out in the room and on the screen (m) */
const BIG = 0.42;
const SMALL = 0.15;
const LEAP = 0.62;
const OPEN = 0.62;
const SHUT = 0.42;
/** the card's tail ends this high above the pet's feet, and on a phone it is this much larger (m) */
const HANGS = BIG + 0.045;
const LARGE = 1.62;

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const E = new THREE.Euler();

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
  /** how far the card has come out of the screen, and the pet */
  private out = 1;
  private leapt = 1;
  /** the card shakes its head; the pet hops */
  private readonly shake = new Spring(0, { frequency: 3.6, damping: 0.16 });
  private hop = 0;
  /** the screen, and where the pet stands (in the art's frame) */
  private readonly glass = new THREE.Matrix4();
  private readonly flat = new THREE.Quaternion();
  private readonly normal = new THREE.Vector3();
  private readonly stand = new THREE.Vector3();
  private readonly home = new THREE.Vector3();

  private get q() {
    return QUESTIONS[this.n];
  }

  /** as high as the card with the question */
  get tall() {
    const small = this.ctx.compact();
    this.card.fit(small);
    return this.stand.y + HANGS + this.card.rises * (small ? LARGE : 1);
  }

  async build() {
    // (`case` as it was when this was made: the housing's own quiet shading)
    const looks = { '@case': { from: 0.48, to: 0.02, soft: 0.26, pale: 0, scale: 1 }, low_pages: { ao: 0.35, from: 0.42 }, high_pages: { ao: 0.35, from: 0.42 } } as Record<string, Partial<Look>>;
    const [kit, fonts, sheet] = await Promise.all([Kit.load(this.ctx, 'studypet', looks), printFonts('--font-archivo'), loadPicture('/images/stage/study-pet/pet.webp')]);
    kit.root.updateMatrixWorld(true);
    this.glass.copy(kit.get('screen').matrixWorld);
    this.glass.decompose(V, this.flat, W);
    this.normal.set(0, 0, 1).applyQuaternion(this.flat);
    this.stand.copy(STAND).applyMatrix4(kit.get('laptop').matrixWorld);
    this.onPage(842, 566, this.home).addScaledVector(this.normal, 0.012);
    this.use(kit);
    this.fonts = fonts;
    this.page = createPrint(PAGE.w, PAGE.h, 1.2);
    kit.get('screen').material = kit.own(createPicture(this.page.texture, { gloss: 0.1 }));
    this.card = new Card(fonts, (m) => kit.own(m));
    this.pet = new Pet(sheet, (m) => kit.own(m));
    this.art.add(this.card.node, this.pet.node, this.pet.shadow);

    this.card.answers.forEach((m, i) =>
      this.parts.push({
        meshes: [m],
        cursor: 'pointer',
        hover: (on) => (this.asked.over = on ? i : this.asked.over === i ? -1 : this.asked.over),
        click: () => this.answer(i),
      }),
    );
    this.parts.push({ meshes: [this.card.body], cursor: 'grab', click: () => this.asked.known && this.shut() });
    this.parts.push({ meshes: [this.pet.body], cursor: 'pointer', click: () => this.poke(), hover: (on) => on && !this.reduced && this.pet.clip === 'idle' && this.pet.play('wave', 1, () => this.pet.play('idle')) });
    this.part(['screen'], { cursor: 'pointer', click: () => this.poke() });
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
    else this.actions.push({ id: 'ask', label: 'Have the pet ask a question', run: () => this.poke() });
    this.ctx.changed();
  }

  // -------------------------------------------------------------------------
  // asking and answering
  // -------------------------------------------------------------------------

  /** the finished picture: a question is out */
  private lay() {
    this.tasks.clear();
    this.n = 0;
    this.asked = { tried: [], known: false, over: -1 };
    this.mark = this.out = this.leapt = 1;
    this.hop = 0;
    this.shake.snap(0);
    this.pet.play('idle');
    this.write();
    this.tell();
  }

  private write() {
    this.page.draw((g, w, h) => drawPage(g, w, h, this.q, this.mark, this.asked.known, this.fonts));
  }

  /** the sentence is marked, and comes out as a card */
  private ask(wait = 0) {
    this.tasks.stop('wait');
    this.asked = { tried: [], known: false, over: -1 };
    if (this.reduced) {
      this.mark = this.out = 1;
      this.write();
      this.asks();
      return;
    }
    this.tasks.run('mark', 0.42, (u) => {
      this.mark = inOut(u);
      this.write();
    }, undefined, wait);
    this.tasks.run('card', OPEN, (u) => (this.out = Math.max(1e-3, u)), () => {
      this.out = 1;
      this.asks();
    }, wait + 0.34);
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
    this.tasks.after('shut', 3, () => this.shut());
  }

  /** back into the notes; the page turns, and the pet will ask about that one some time */
  private shut() {
    this.tasks.stop('shut');
    const next = () => {
      this.out = 0;
      this.n = (this.n + 1) % QUESTIONS.length;
      this.asked = { tried: [], known: false, over: -1 };
      this.mark = 0;
      this.write();
      this.tell();
    };
    if (this.reduced) {
      next();
      this.ask();
      return;
    }
    this.tasks.run('card', SHUT, (u) => (this.out = 1 - u), () => {
      next();
      // at a random moment, as the app does
      this.tasks.after('wait', 7 + Math.random() * 7, () => this.ask());
    });
  }

  /** the pet was clicked: it hops, and has a question if there is none */
  private poke() {
    if (this.reduced) {
      if (this.asked.known) this.shut();
      return;
    }
    if (!this.tasks.has('hop')) this.tasks.run('hop', 0.42, (u) => (this.hop = u), () => ((this.hop = 0), this.land(0.7)));
    if (this.tasks.has('card') || this.tasks.has('mark')) return;
    if (this.asked.known) this.shut();
    else if (this.out === 0) this.ask();
  }

  private land(k: number) {
    this.pet.squash.velocity -= 7 * k;
  }

  protected begin(mode: EnterMode) {
    this.lay();
    if (mode !== 'first') return;
    // it is on the screen, marks a sentence, and jumps out with a question
    this.mark = this.leapt = 0;
    this.out = 0;
    this.write();
    this.tell();
    this.ask(0.3);
    this.tasks.run('leap', LEAP, (u) => (this.leapt = u), () => this.land(1), 0.5);
  }

  protected tick(dt: number, m: Motion) {
    this.shake.step(dt);
    this.pose(dt, m);
  }

  private pose(dt: number, m: Motion) {
    const { card, pet } = this;
    const small = this.ctx.compact();
    card.fit(small);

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

    // the card: from the marked sentence to above the pet
    card.node.visible = this.out > 0;
    if (!card.node.visible) return;
    const shut = this.tasks.has('card') && this.asked.known;
    const k = shut ? inOut(this.out) : this.out < 1 ? backOut(this.out, 1.15) : 1;
    const flat = clamp01(1 - smooth(win(this.out, 0.05, 0.75)));
    const big = small ? LARGE : 1;
    const from = this.from();
    const tip = V.copy(this.stand).add(W.set(0.02, HANGS + Math.sin(this.t * 1.25) * 0.006, 0.1));
    card.node.quaternion.setFromEuler(E.set(-0.07, -m.yaw - 0.05 + this.shake.value * 0.1, 0)).slerp(this.flat, flat);
    const sx = lerp(from.sx, big, k);
    const sy = lerp(from.sy, big, k);
    card.node.scale.set(sx, sy, lerp(0.3, big, k));
    // it starts with its middle on the sentence
    const mid = W.copy(from.mid).multiply(card.node.scale).applyQuaternion(card.node.quaternion);
    from.at.sub(mid);
    card.node.position.lerpVectors(from.at, tip, k).addScaledVector(this.normal, 0.22 * Math.sin(Math.PI * clamp01(this.out)) + 0.02);
    card.node.position.x += this.shake.value * 0.02;
    card.draw(this.q, this.asked);
  }

  /** the marked sentence as the card's first shape: where its middle is, how much smaller, and the card's own middle */
  private from() {
    const { box } = passage(this.page.g, this.q, this.fonts);
    const { mid, w, h } = this.card.size;
    FROM.sx = ((box.w + 16) / PAGE.w) * SCREEN.w / w;
    FROM.sy = (box.h / PAGE.h) * SCREEN.h / h;
    FROM.mid.copy(mid);
    this.onPage(box.x + box.w / 2, box.y + box.h / 2, FROM.at);
    return FROM;
  }

  shadows(pen: ShadowPen) {
    pen(-0.2, -0.2, 0.76, 0.54, (5 * Math.PI) / 180, 0.95, 1);
  }

  dispose() {
    this.card.dispose();
    this.pet.dispose();
    this.page.texture.dispose();
    super.dispose();
  }
}

const FROM = { at: new THREE.Vector3(), mid: new THREE.Vector3(), sx: 1, sy: 1 };
