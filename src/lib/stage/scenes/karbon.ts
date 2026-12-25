import * as THREE from 'three';
import { Kit, Sculpture, Train, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Sheet } from '../stipple/sheet';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { CARD, PAGE, PAPERS, drawAnswer, drawCards, drawDisplay, drawExcerpt, drawNote, drawRaw, drawRead } from './karbon.papers';
import type { View } from '../camera';
import type { Carry, EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Karbon Digital: a machine that reads documents.
 *
 * A sheet leaves the pile on the left, is pulled past the green light, and
 * what the light finds pops up as cards. Ask it something and the claw takes
 * the right card to the chute; the sentence that answers comes out on the
 * right with the marker already through it.
 *
 * One number, `f`, says how far the current sheet has come; the rollers, the
 * gears, the split between scanned and read, and the cards all follow it, so
 * a visitor who pulls the paper by hand drives the whole machine.
 */

const HOPPER = -0.8;
const DONE = 0.26;
const RUN = DONE - HOPPER;
const SCAN = -0.2;
const W = 0.46;
const H = 0.6;
const MID = 0.312 + H / 2;
/** the plane sheets travel in, and the roller they leave round */
const TZ = 0.1;
const TURN = 0.5;
const R = 0.063;
const PILE = 0.073;
const TOP = 0.98;
const SLOTS = [0.115, 0.35, 0.585, 0.82];
const CHUTE = 1.0;
const REST = 0.82;
const CARRY = 1.416;
/** the claw's height below its carriage: up, and at a card's edge */
const UP = -0.12;
const DOWN = -0.284;
const SLOPE = (-35 * Math.PI) / 180;
/** gear teeth to a metre of paper, and how far a tooth turns the crank: one turn, clockwise, reads one page */
const TEETH = 14;
const CRANK = -0.42;

const V = new THREE.Vector3();
const O = { x: 0, z: 0 };
const SHEET: Carry = { at: new THREE.Vector3(), w: W, h: H, edge: 'ink' };

/** where a point of a sheet is, d metres along the way */
function way(d: number, out: { x: number; z: number }) {
  if (d <= TURN) {
    out.x = d;
    out.z = TZ + PILE * (1 - smooth(clamp01((d + 0.64) / 0.2)));
  } else {
    const a = Math.min((d - TURN) / R, Math.PI / 2);
    out.x = TURN + R * Math.sin(a);
    out.z = TZ - R + R * Math.cos(a) - Math.max(0, d - TURN - (R * Math.PI) / 2);
  }
}

interface Page {
  sheet: Sheet;
  raw: THREE.Texture;
  split: { value: number };
}

export async function createKarbon(ctx: SceneContext): Promise<StageScene> {
  const s = new Karbon(ctx, 200);
  await s.build();
  return s;
}

class Karbon extends Sculpture {
  private fonts!: Fonts;
  private readonly pages: Page[] = [];
  private readonly atlases: THREE.Texture[] = [];
  private readonly cards: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; up: Spring; hover: boolean; taken: boolean; paper: number }[] = [];
  private readonly train = new Train();
  private readonly back = new Train();
  private readonly fingers: THREE.Object3D[] = [];
  private display!: Print;
  private answer!: Print;
  private answerMesh!: THREE.Mesh;
  private excerpt!: Print;
  private excerptMesh!: THREE.Mesh;

  /** the paper on the right (or on its way there), and how far it has come */
  private at = 0;
  private f = RUN;
  private fv = 0;
  private hurry = 1;
  private runs = 0;
  private held = false;
  private jammed = false;
  private jam = 0;
  /** the run that got stuck last */
  private stuck = -1;
  /** what has been asked of it (a field), and what is waiting to be asked */
  private field = 3;
  private queued: number | null = 3;
  private out = 1;
  private open = 0;
  private opened = false;
  private teeth = 0;
  private idle = 6;
  private turns = 0;
  private said = '';
  private grip = 0;
  private press = new Spring(0, { frequency: 7, damping: 0.6 });
  private keys = [0, 1, 2, 3].map(() => new Spring(0, { frequency: 7, damping: 0.6 }));

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.26 } : {};
  }

  get running() {
    return this.f < RUN;
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'karbon', { '@shell': { albedo: 1.14 }, '@mid': { albedo: 0.86 }, body: { k: 1.15 }, cheeks: { albedo: 0.5, k: 1.15 }, pane: { body: 0.05 }, folders: { depth: 0.2 } }), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    PAPERS.forEach((p, i) => {
      const raw = createPrint(PAGE.w, PAGE.h, 1);
      raw.draw((g) => drawRaw(g, p, fonts, i));
      const read = createPrint(PAGE.w, PAGE.h, 1);
      read.draw((g) => drawRead(g, p, fonts));
      const mat = kit.own(createPicture(raw.texture, { lit: 0.35, back: '#EDEBE3', second: read.texture }));
      const sheet = new Sheet(W, H, mat, 36);
      sheet.mesh.name = `page_${i}`;
      this.art.add(sheet.mesh);
      this.pages.push({ sheet, raw: raw.texture, split: mat.uniforms.uSplit as { value: number } });
      const cards = createPrint(CARD.w * 4, CARD.h, 1.5);
      cards.draw((g) => drawCards(g, p, fonts));
      this.atlases.push(cards.texture);
    });
    SLOTS.forEach((x, i) => {
      const mat = kit.own(createPicture(this.atlases[0], { lit: 0.35, back: '#EDEBE3' }));
      (mat.uniforms.uCrop.value as THREE.Vector4).set(i / 4, 0, 1 / 4, 1);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.151), mat);
      mesh.position.set(x, TOP, -0.13);
      this.art.add(mesh);
      this.cards.push({ mesh, mat, up: new Spring(1, { frequency: 3.4, damping: 0.42 }), hover: false, taken: false, paper: 0 });
    });

    this.display = createPrint(430, 145, 1.5);
    kit.get('screen').material = kit.own(createPicture(this.display.texture, { gloss: 0.3 }));
    this.answer = createPrint(480, 220, 1.5);
    this.answerMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.22), kit.own(createPicture(this.answer.texture, { lit: 0.25, back: '#EDEBE3' })));
    this.answerMesh.rotation.x = SLOPE;
    this.excerpt = createPrint(1100, 560, 1);
    this.excerptMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.56), kit.own(createPicture(this.excerpt.texture, { back: '#EDEBE3' })));
    this.excerptMesh.visible = false;
    this.art.add(this.answerMesh, this.excerptMesh);
    const note = createPrint(256, 256, 1);
    note.draw((g, w, h) => drawNote(g, w, h, fonts));
    kit.get('note').material = kit.own(createPicture(note.texture, { lit: 0.6, back: '#B9DB92' }));

    this.train.add(kit.get('gear_a')).add(kit.get('gear_b'), kit.get('gear_a'));
    const back = [0, 1, 2, 3, 4, 5, 6].map((i) => kit.get(`train_${i}`));
    back.forEach((g, i) => this.back.add(g, back[i - 1]));
    this.fingers.push(...[0, 1, 2].map((i) => kit.get(`finger_${i}`)));

    this.handles();
    this.settle();
    this.tick(0, this.motion);
  }

  private handles() {
    const kit = this.kit;
    const ask = (i: number) => PAPERS[this.at].fields[i].ask;
    this.parts.push({
      meshes: [...this.pages.map((p) => p.sheet.mesh), kit.get('hit_stack')],
      hint: () => (this.jammed ? 'Pull it free' : 'Pull'),
      cursor: 'grab',
      liftable: true,
      click: () => (this.jammed ? this.free() : this.next()),
      grab: (hand) => {
        if (!this.running) this.next();
        if (!this.running) return null;
        this.held = true;
        let x = hand.at.x;
        let pull = 0;
        return {
          move: (h) => {
            const dx = h.at.x - x;
            x = h.at.x;
            if (this.jammed) {
              // it takes a proper tug
              pull += Math.abs(dx);
              if (pull > 0.12) this.free();
              return;
            }
            this.roll(Math.max(-0.05, Math.min(0.09, dx)));
          },
          release: (h) => {
            this.held = false;
            this.fv = THREE.MathUtils.clamp(h.v.x, 0, 2.4);
          },
        };
      },
    });
    this.part('hit_button', {
      hint: () => (this.jammed ? 'Clear the jam' : 'Next page'),
      tint: [],
      click: () => {
        this.press.kick(-26);
        if (this.jammed) this.free();
        else this.next();
      },
    });
    for (let i = 0; i < 4; i++) {
      this.part(`hit_key_${i}`, {
        hint: () => ask(i),
        tint: [`key_${i}`],
        click: () => {
          this.keys[i].kick(-24);
          this.search(i);
        },
      });
      const c = this.cards[i];
      this.parts.push({ meshes: [c.mesh], hint: () => ask(i), hover: (on) => (c.hover = on), click: () => this.search(i) });
    }
    this.part('hit_claw', { hint: 'Search', tint: ['claw'], click: () => this.search() });
    this.parts.push({ meshes: [this.answerMesh, this.excerptMesh], hint: () => (this.opened ? 'Put back' : 'Read more'), click: () => this.expand() });
    this.part('hit_gears', { hint: 'Turn', tint: ['gear_a'], click: () => this.crank() });
    this.part('hit_train', { hint: 'Turn', click: () => this.crank() });
    this.part('hit_pocket', { hint: 'Next page', tint: ['folders'], click: () => this.next() });
    const hub = kit.get('crank').position;
    this.part('hit_crank', {
      hint: () => (this.jammed ? 'Clear the jam' : 'Turn'),
      cursor: 'grab',
      tint: ['crank'],
      click: () => (this.jammed ? this.free() : this.crank()),
      // round and round by hand: the paper goes as fast as the crank does, and back out the other way
      grab: (hand) => {
        // the hand moves on a plane that faces the viewer; seen at a slant, the crank's circle is narrower on it
        const from = hand.at.z;
        const angle = (h: Hand) => {
          const z = from + (h.at.z - from) / Math.max(0.12, Math.sin(this.motion.yaw) ** 2) - hub.z;
          const y = h.at.y - hub.y;
          // right on the hub it has nothing to turn
          return Math.hypot(y, z) < 0.05 ? last : Math.atan2(y, z);
        };
        let last = 0;
        last = angle(hand);
        let pull = 0;
        let start = 0;
        return {
          move: (h) => {
            const a = angle(h);
            const d = Math.atan2(Math.sin(a - last), Math.cos(a - last));
            last = a;
            if (this.jammed) {
              pull += Math.abs(d);
              if (pull > 0.9) this.free();
              return;
            }
            const by = THREE.MathUtils.clamp(-d / (CRANK * TEETH), -0.09, 0.09);
            if (!this.running) {
              // which way is it going to be: the next page, or this one again?
              start += by;
              if (Math.abs(start) < 0.012) return;
              if (start > 0) this.next();
              else this.stopClaw();
              start = 0;
            }
            this.held = true;
            this.roll(by);
          },
          release: () => {
            this.held = false;
            this.fv = 0.3;
          },
        };
      },
    });
    this.actions.push(
      { id: 'next', label: 'Read the next document', run: () => (this.jammed ? this.free() : this.next()) },
      { id: 'search', label: 'Ask the document something', run: () => this.search() },
      { id: 'expand', label: 'Show the answer on its page', run: () => this.expand() },
    );
  }

  // -------------------------------------------------------------------------
  // what it can do
  // -------------------------------------------------------------------------

  /** the next sheet, please; a second press while one is running makes it hurry */
  private next() {
    this.idle = 7;
    if (this.running) {
      this.hurry = 2.1;
      return;
    }
    this.stopClaw();
    this.runs++;
    this.at = (this.at + 1) % PAPERS.length;
    this.f = 0;
    this.fv = 0.1;
    this.hurry = 1;
    this.queued = 3;
    this.tasks.run('in', 0.22, (u) => (this.out = Math.min(this.out, 1 - inOut(u))));
    this.cards.forEach((c, i) => {
      c.up.target = 0;
      this.tasks.after(`swap${i}`, 0.3, () => {
        c.mat.uniforms.uMap.value = this.atlases[this.at];
        c.paper = this.at;
      });
    });
    this.write('Reading...');
    this.ctx.say(`Reading a ${PAPERS[this.at].name}.`);
  }

  /** whatever it was fetching, it lets go of it and goes back up */
  private stopClaw() {
    this.expand(false);
    this.tasks.stop('print');
    if (!this.tasks.has('claw')) return;
    this.dropCard();
    const carriage = this.kit.get('carriage').position;
    const claw = this.kit.get('claw');
    const was = [carriage.x, claw.position.y, claw.rotation.y, this.grip];
    this.tasks.run('claw', 0.45, (u) => {
      const k = inOut(u);
      carriage.x = lerp(was[0], REST, k);
      claw.position.y = lerp(was[1], UP, k);
      claw.rotation.y = lerp(was[2], 0, k);
      this.grip = was[3] * (1 - k);
    });
  }

  /** move the sheet by hand or by motor, and everything that hangs on it */
  private roll(d: number) {
    const was = this.f;
    this.f = Math.max(0, Math.min(RUN, this.f + d));
    const moved = this.f - was;
    this.teeth += moved * TEETH;
    for (let i = 0; i < 3; i++) {
      this.kit.get(`roller_${i}`).rotation.y += moved / (i === 2 ? 0.06 : 0.05);
      this.kit.get(`wheels_${i}`).rotation.y -= moved / 0.032;
    }
    // every few pages one gets stuck, once
    if (this.runs % 4 === 3 && this.stuck !== this.runs && was < 0.6 && this.f >= 0.6 && !this.reduced) this.stick();
    if (was < RUN && this.f >= RUN) {
      this.held = false;
      this.fv = 0;
      this.idle = 6;
      const q = this.queued;
      this.queued = null;
      if (q !== null) this.tasks.after('ask', 0.15, () => this.search(q));
    }
  }

  private stick() {
    this.jammed = true;
    this.stuck = this.runs;
    this.fv = 0;
    this.write('Paper jam', true);
    this.ctx.say('The paper is stuck. Pull it free.');
    this.tasks.run('stick', 0.35, (u) => (this.jam = easeOut(u)));
    // nobody has to do anything about it
    this.tasks.after('patience', 6.5, () => this.free());
  }

  private free() {
    if (!this.jammed) return;
    this.jammed = false;
    this.tasks.stop('patience');
    this.fv = 0.5;
    this.write('Reading...');
    this.tasks.run('stick', 0.4, (u) => (this.jam = 1 - easeOut(u)));
    this.ctx.poke(V.set(SCAN, MID, 0.2), 0.7);
    this.ctx.kick(0.25);
    for (let i = 0; i < 26; i++)
      this.fx.spawn({ x: SCAN + (Math.random() - 0.5) * 0.3, y: MID + (Math.random() - 0.5) * 0.5, z: 0.3, vx: (Math.random() - 0.5) * 1.2, vy: 0.4 + Math.random(), vz: 0.4 + Math.random() * 0.6, life: 0.8, size: 1 + Math.random(), g: 1.1, drag: 0.5 });
  }

  /** ask about one thing; without saying which, the one after the last */
  private search(i = (this.field + 1) % 4) {
    this.idle = 7;
    if (this.running) {
      this.queued = i;
      this.hurry = 1.8;
      return;
    }
    if (this.tasks.has('claw')) this.dropCard();
    this.expand(false);
    const paper = PAPERS[this.at];
    const q = paper.fields[i];
    this.field = i;
    this.write(q.ask);
    this.tasks.run('in', 0.22, (u) => (this.out = Math.min(this.out, 1 - inOut(u))));
    const kit = this.kit;
    const carriage = kit.get('carriage');
    const claw = kit.get('claw');
    const from = carriage.position.x;
    // asked again before it was done: it goes on from where it hangs
    const [low, aside, shut] = [claw.position.y - UP, claw.rotation.y, this.grip];
    const c = this.cards[i];
    const far = Math.min(1, 0.25 + Math.abs(from - SLOTS[i]));
    const t1 = 0.1 + far * 0.34;
    this.tasks.run(
      'claw',
      t1 + 2.15,
      (_u, time) => {
        const t = time - t1;
        const go = inOut(win(time, 0.05, t1));
        const over = inOut(win(t, 0.55, 1.05));
        carriage.position.x = lerp(lerp(from, SLOTS[i], go), CHUTE, over) + (REST - CHUTE) * inOut(win(t, 1.5, 2.1));
        const down = inOut(win(t, -0.06, 0.2)) - inOut(win(t, 0.32, 0.62));
        const dip = inOut(win(t, 1.0, 1.14)) * (1 - inOut(win(t, 1.26, 1.5)));
        const yet = 1 - inOut(win(time, 0, 0.22));
        claw.position.y = lerp(UP, DOWN, clamp01(down) + dip * 0.45) + low * yet;
        this.grip = smooth(win(t, 0.16, 0.3)) * (1 - smooth(win(t, 1.14, 1.24))) + shut * yet;
        claw.rotation.y = (over * Math.PI) / 2 - (inOut(win(t, 1.5, 2.1)) * Math.PI) / 2 + aside * yet;
        if (t > 0.27 && t < 1.18) {
          c.taken = true;
          c.mesh.position.set(carriage.position.x, CARRY + claw.position.y - 0.07, -0.13);
          c.mesh.rotation.set(0, claw.rotation.y, Math.sin(over * Math.PI * 2) * -0.16 * (1 - over));
        } else if (t >= 1.18 && c.taken) {
          // it lets go, and the card is swallowed
          const g = t - 1.18;
          c.mesh.position.y = CARRY + lerp(UP, DOWN, 0.45) - 0.07 - 6 * g * g;
          c.mesh.rotation.z = 0;
          if (c.mesh.position.y < TOP - 0.1) this.dropCard();
        }
        if (t > 1.3) this.teeth += 0.12;
      },
      () => (this.grip = 0),
    );
    this.tasks.after('print', t1 + 1.42, () => {
      this.answer.draw((g, w, h) => drawAnswer(g, w, h, q, this.fonts));
      this.tasks.stop('in');
      this.tasks.run('in', 0.55, (u) => (this.out = easeOut(u)));
      this.ctx.say(`${q.ask} ${q.answer}`);
    });
  }

  /** the card that was carried is back in its slot */
  private dropCard() {
    for (const c of this.cards) {
      if (!c.taken) continue;
      c.taken = false;
      c.up.value = 0;
      c.up.velocity = 0;
      c.mesh.rotation.set(0, 0, 0);
      c.up.target = this.running ? 0 : 1;
    }
  }

  /** the answer comes forward with what stands around it */
  private expand(on = !this.opened) {
    if (on === this.opened) return;
    this.idle = on ? 14 : 5;
    if (on && (this.running || this.tasks.has('claw'))) return;
    this.opened = on;
    if (on) {
      const p = PAPERS[this.at];
      const q = p.fields[this.field];
      this.excerpt.draw((g, w, h) => drawExcerpt(g, w, h, p, q, this.fonts));
      this.ctx.say(`${q.before} ${q.answer} ${q.after}`);
    }
  }

  private crank() {
    this.tasks.run('crank', 1.1, (u, _t, dt) => (this.teeth += dt * 34 * (1 - u)));
    this.next();
  }

  /** type a line on the display */
  private write(text: string, warn = false) {
    if (this.said === text) return;
    this.said = text;
    if (this.reduced) {
      this.display.draw((g, w, h) => drawDisplay(g, w, h, text, this.fonts, warn));
      return;
    }
    let n = 0;
    this.tasks.run('type', 0.06 + text.length * 0.022, (u) => {
      const k = Math.ceil(u * text.length);
      if (k === n) return;
      n = k;
      this.display.draw((g, w, h) => drawDisplay(g, w, h, text.slice(0, k), this.fonts, warn));
    });
  }

  // -------------------------------------------------------------------------
  // the story
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      this.settle();
      return;
    }
    if (mode === 'first') this.tasks.after('start', 0.12, () => this.next());
    else this.idle = Math.min(this.idle, 0.9);
  }

  private settle() {
    this.tasks.clear();
    this.dropCard();
    const p = PAPERS[this.at];
    this.f = RUN;
    this.fv = 0;
    this.jam = 0;
    this.jammed = false;
    this.held = false;
    this.out = 1;
    this.opened = false;
    this.open = 0;
    this.grip = 0;
    this.field = 3;
    this.queued = null;
    this.said = p.fields[3].ask;
    this.display.draw((g, w, h) => drawDisplay(g, w, h, this.said, this.fonts));
    this.answer.draw((g, w, h) => drawAnswer(g, w, h, p.fields[3], this.fonts));
    for (const c of this.cards) {
      c.up.value = c.up.target = 1;
      c.up.velocity = 0;
      c.mat.uniforms.uMap.value = this.atlases[this.at];
      c.paper = this.at;
    }
    this.kit.get('carriage').position.x = REST;
    this.kit.get('claw').position.y = UP;
    this.kit.get('claw').rotation.y = 0;
  }

  leave() {
    super.leave();
    this.opened = false;
    if (this.jammed) this.free();
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected tick(dt: number, m: Motion) {
    const kit = this.kit;
    if (this.running && !this.held && dt > 0) {
      const lead = HOPPER + W / 2 + this.f;
      const tail = HOPPER - W / 2 + this.f;
      const under = lead > SCAN - 0.03 && tail < SCAN + 0.02;
      const want = this.jammed ? 0 : Math.min((under ? 0.48 : 1.15) * this.hurry, (RUN - this.f) * 7 + 0.08);
      this.fv = toward(this.fv, want, this.jammed ? 30 : 8, dt);
      this.roll(this.fv * dt);
    }
    if (this.here && dt > 0 && !this.reduced && !this.running && this.tasks.idle && !this.opened) {
      this.idle -= dt;
      if (this.idle <= 0) {
        // it asks something else about the same page first
        if (this.turns++ % 2 === 0) this.search();
        else this.next();
      }
    }
    this.layPages(dt);
    this.moveCards(dt);
    this.moveAnswer(dt, m);
    this.train.turn(this.teeth);
    this.back.turn(this.teeth * 0.8);
    kit.get('crank').rotation.x = this.teeth * CRANK;

    // the claw opens and shuts
    kit.get('cable').scale.y = Math.max(0.01, -0.098 - kit.get('claw').position.y);
    for (const f of this.fingers) f.rotation.x = lerp(-0.42, 0.12, this.grip);

    // buttons, the light, the lamp
    const scanning = this.running && HOPPER + W / 2 + this.f > SCAN - 0.06 && HOPPER - W / 2 + this.f < SCAN + 0.04;
    this.press.step(dt);
    kit.get('button').position.y = 0.012 + Math.min(0.004, this.press.value * 0.012 + (this.running ? -0.007 : 0));
    this.keys.forEach((k, i) => {
      k.step(dt);
      kit.get(`key_${i}`).position.y = 0.014 + Math.min(0.003, k.value * 0.012 - (this.field === i && !this.running ? 0.007 : 0));
    });
    const t = this.reduced ? 0 : this.now;
    const blink = this.jammed ? 0.5 + 0.5 * Math.sin(t * 6) : scanning ? 1 : 0.3;
    kit.uniforms('lamp').uTintColor.value.set(this.jammed ? '#F5F4EF' : '#26E08A');
    kit.uniforms('lamp').uTint.value = blink;
    this.beam(scanning ? 1 : 0.28, t);
  }

  private glow: THREE.Mesh | null = null;
  /** the green light on the paper */
  private beam(k: number, t: number) {
    if (!this.glow) {
      const mat = new THREE.ShaderMaterial({
        name: 'stage:beam',
        transparent: true,
        depthWrite: false,
        uniforms: { uK: { value: 0 }, uAppear: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 vUv; uniform float uK; uniform float uAppear;
          void main() {
            float x = abs(vUv.x - 0.5) * 2.0;
            float core = 1.0 - smoothstep(0.0, 0.12, x);
            float halo = pow(1.0 - x, 2.4) * 0.6;
            vec3 c = mix(vec3(0.02, 0.69, 0.31), vec3(0.75, 1.0, 0.86), core);
            gl_FragColor = vec4(c, max(core * 0.95, halo) * uK * uAppear);
            #include <colorspace_fragment>
          }`,
      });
      this.glow = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.62), mat);
      this.glow.position.set(SCAN, 0.645, TZ + 0.03);
      this.glow.renderOrder = 2;
      this.kit.own(mat);
      this.art.add(this.glow);
    }
    const u = (this.glow.material as THREE.ShaderMaterial).uniforms;
    const to = this.jammed ? 0.35 + 0.3 * Math.sin(t * 9) : k;
    u.uK.value += (to - u.uK.value) * 0.18;
  }

  private layPages(dt: number) {
    const n = this.pages.length;
    for (let i = 0; i < n; i++) {
      const p = this.pages[i];
      // 0: on its way or there; 1: waiting at the front of the pile (or just leaving on the right); 2: behind it
      const role = (i - this.at + n) % n;
      let centre = HOPPER + this.f;
      let deep = 0;
      if (role === n - 1 && this.f < 0.86) centre = DONE + this.f;
      else if (role) {
        centre = HOPPER;
        // the pile moves up as the front sheet leaves
        const front = smooth(clamp01((this.f - 0.3) / 0.4));
        deep = role === 1 ? 1 - front : 2 - front;
      }
      p.split.value = role === 0 ? clamp01((SCAN - (centre - W / 2)) / W) : role === n - 1 && this.f < 0.86 ? 0 : 1;
      const jam = role === 0 ? this.jam : 0;
      const stuck = SCAN + 0.02;
      p.sheet.bend((x, y, out) => {
        const d = centre + x;
        way(d, O);
        let px = O.x;
        let pz = O.z - deep * 0.006;
        if (jam > 0.001 && d < stuck) {
          // the back of the sheet has run into its front
          const u = clamp01((stuck - d) / 0.4);
          px += 0.12 * u * jam;
          pz += Math.sin(u * Math.PI) * Math.abs(Math.sin(u * Math.PI * 3.4 + y * 1.4)) * 0.085 * jam;
        }
        out.set(px, MID + y, pz);
      });
    }
    void dt;
  }

  private moveCards(dt: number) {
    const scan = clamp01((SCAN - (HOPPER + this.f - W / 2)) / W);
    this.cards.forEach((c, i) => {
      const q = PAPERS[this.at].fields[i];
      if (this.running && c.paper === this.at && !this.tasks.has(`swap${i}`)) c.up.target = q.u > scan ? 1 : 0;
      if (c.taken) return;
      if (!this.running && !this.tasks.has(`swap${i}`)) c.up.target = 1;
      c.up.step(dt);
      const up = c.up.value + (c.hover ? 0.12 : 0);
      c.mesh.position.set(SLOTS[i], TOP - 0.086 + up * 0.17, -0.13);
      c.mesh.rotation.set(-0.05, 0, 0);
      c.mesh.visible = up > 0.03;
    });
  }

  private moveAnswer(dt: number, m: Motion) {
    const a = this.answerMesh;
    const back = (1 - this.out) * 0.35;
    a.position.set(0.83, 0.507 + back * Math.cos(SLOPE), 0.158 + back * Math.sin(SLOPE));
    a.visible = this.out > 0.02;
    // and it comes forward, square to whoever reads it
    this.open = toward(this.open, this.opened ? 1 : 0, this.reduced ? 30 : 9, dt);
    if (this.open < 0.004) this.open = 0;
    const e = this.excerptMesh;
    e.visible = this.open > 0;
    if (!e.visible) return;
    const k = smooth(this.open);
    const c = Math.cos(m.yaw);
    const s = Math.sin(m.yaw);
    const small = this.ctx.compact();
    const x = small ? 0 : 0.42;
    const z = 0.95;
    V.set(c * x - s * z, small ? 0.98 : 0.86, s * x + c * z);
    e.position.copy(a.position).lerp(V, k);
    e.rotation.set(lerp(SLOPE, -0.1, k), -m.yaw * k, 0, 'YXZ');
    e.scale.setScalar(lerp(0.44, small ? 1.15 : 1, k));
  }

  /** the page that is read next, wherever it is by now */
  handover(to: 'next' | 'prev') {
    if (to !== 'prev') return null;
    way(HOPPER + (this.running ? this.f : 0), O);
    SHEET.at.set(O.x, MID, O.z + 0.006);
    SHEET.map = this.pages[this.running ? this.at : (this.at + 1) % PAPERS.length].raw;
    return SHEET;
  }

  shadows(pen: ShadowPen) {
    pen(0, 0, 1.12, 0.44, 0, 0.62, 1);
  }

  dispose() {
    super.dispose();
    for (const t of this.atlases) t.dispose();
  }
}
