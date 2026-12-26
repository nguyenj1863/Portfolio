import * as THREE from 'three';
import { Kit, Sculpture, toward, type Look } from './kit';
import { Train } from './gears';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createInkMaterial } from '../stipple/ink';
import { Sheet } from '../stipple/sheet';
import { TECH_ACTIVE } from '../palette';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { CARD, PAGE, PAPERS, drawAnswer, drawCards, drawRaw, drawRead, drawTerminal } from './karbon.papers';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Karbon Digital: a machine that reads documents.
 *
 * A sheet leaves the pile on the left, is pulled past the green light, and
 * what the light finds pops up as cards. Ask it something and the claw takes
 * the right card to the chute: the terminal shows the answer, and the sentence
 * it comes from slides out on the right with the marker already through it.
 *
 * One number, `f`, says how far the current sheet has come; the rollers, the
 * gears, the split between scanned and read, and the cards all follow it, so
 * a visitor who pulls the paper by hand drives the whole machine.
 */

/** it stands a little askew, so that one sees it is deep (rad) */
const TILT = 0.14;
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
/** how fast a sheet travels, and how fast past the light (m/s) */
const QUICK = 1.15;
const READING = 0.36;
/** seconds between two things it does by itself */
const PAUSE = 7;

const O = { x: 0, z: 0 };
const V = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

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

/** a sheet: as it was scanned on one side of the light, read on the other */
const PASSING = /* glsl */ `
uniform sampler2D uRaw;
uniform sampler2D uRead;
uniform float uSplit;
uniform float uScan;
uniform vec3 uGreen;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  if (!gl_FrontFacing) return;
  float d = vMap.x - uSplit;
  vec3 print = mix(texture2D(uRaw, vMap).rgb, texture2D(uRead, vMap).rgb, smoothstep(-0.004, 0.004, d));
  hi *= print;
  lo *= print;
  float line = 1.0 - smoothstep(0.006, 0.016, abs(d));
  float halo = 1.0 - smoothstep(0.0, 0.17, abs(d));
  hi = mix(hi * mix(vec3(1.0), vec3(0.62, 0.92, 0.75), halo * uScan), uGreen, line * uScan);
}
`;

interface Page {
  sheet: Sheet;
  read: Print;
  asked: number | null;
  mat: THREE.ShaderMaterial;
}

export async function createKarbon(ctx: SceneContext): Promise<StageScene> {
  const s = new Karbon(ctx);
  await s.build();
  return s;
}

class Karbon extends Sculpture {
  readonly scale = 0.93;
  readonly tall = 1.36;
  private fonts!: Fonts;
  private readonly pages: Page[] = [];
  private readonly atlases: THREE.Texture[] = [];
  private readonly cards: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; up: Spring; hover: boolean; taken: boolean; paper: number }[] = [];
  private readonly train = new Train();
  private readonly back = new Train();
  private readonly fingers: THREE.Object3D[] = [];
  private terminal!: Print;
  private slip!: Print;
  private slipMesh!: THREE.Mesh;
  private glow!: THREE.ShaderMaterial;

  /** the paper on the right (or on its way there), and how far it has come */
  private at = 0;
  private f = RUN;
  private fv = 0;
  private hurry = 1;
  private held = false;
  /** what has been asked of it (a field of that paper), and what is waiting to be asked */
  private field = 0;
  private queued: number | null = null;
  /** how far the slip with the answer is out */
  private out = 1;
  private teeth = 0;
  private idle = PAUSE;
  private turns = 0;
  private said = '';
  private grip = 0;
  private light = 0;
  private readonly press = new Spring(0, { frequency: 7, damping: 0.6 });
  private readonly keys = [0, 1, 2, 3].map(() => new Spring(0, { frequency: 7, damping: 0.6 }));

  private get running() {
    return this.f < RUN;
  }

  async build() {
    // porcelain, satin silver and graphite; the dots are small and gather only toward the edges and the ground
    const porcelain: Partial<Look> = { light: ['#F1F2EE', '#FFFFFD'], dark: ['#101311', '#1B1E1C'], from: 0.6, to: -0.16, soft: 0.2, pale: 0.5, ao: 0.8, gloss: 0.3, edge: 0.35, scale: 1.7 };
    const silver: Look = { as: 'ink', tone: 1, light: ['#C4C9C5', '#D9DCD9'], dark: ['#1A1F1C', '#3A403C'], metal: 0.22, from: 0.74, to: -0.3, soft: 0.72, pale: 0.6, gloss: 0.5, edge: 0.3, ao: 0.8, scale: 1.75 };
    const looks: Record<string, Partial<Look>> = { '@body': porcelain };
    for (const n of ['cheeks', 'hopper', 'tray', 'rack', 'works']) looks[n] = silver;
    for (const n of ['gantry', 'shafts', 'gear_b', 'hub', 'train_1', 'train_3', 'train_5', 'finger_0', 'finger_1', 'finger_2']) looks[n] = { ...silver, light: ['#CDD2CE', '#C9CECA'], metal: 0.4, ...(n.startsWith('train') ? {} : { plain: true, ao: 0 }) };
    looks.folders = { ao: 0.2, plain: true, soft: 0.5, edge: 0 };
    const [kit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'karbon', looks, (k) => {
        for (const n of ['body', 'scanner', 'cheeks', 'hopper']) k.line(n, 0.7);
      }),
      printFonts('--font-archivo'),
    ]);
    this.use(kit);
    this.fonts = fonts;
    const { root } = kit;
    root.rotation.y = TILT;
    const fine = this.ctx.compact() ? 1 : 1.4;
    PAPERS.forEach((p, i) => {
      const raw = createPrint(PAGE.w, PAGE.h, fine);
      raw.draw((g) => drawRaw(g, p, fonts, i));
      const read = createPrint(PAGE.w, PAGE.h, fine);
      const mat = kit.own(
        createInkMaterial(
          { light: ['#F3F2EC', '#FFFFFF'], dark: ['#B4B8B3', '#D6D9D5'], plain: true, soft: 1, ao: 0, edge: 0, mapped: true, twoSided: true, paint: PASSING },
          { uRaw: { value: raw.texture }, uRead: { value: read.texture }, uSplit: { value: 1 }, uScan: { value: 0 }, uGreen: { value: new THREE.Color(TECH_ACTIVE) } },
        ),
      );
      const sheet = new Sheet(W, H, mat, 36);
      sheet.mesh.name = `page_${i}`;
      root.add(sheet.mesh);
      const page: Page = { sheet, read, asked: null, mat };
      this.pages.push(page);
      this.mark(page, p.first);
      const cards = createPrint(CARD.w * 4, CARD.h, fine);
      cards.draw((g) => drawCards(g, p, fonts));
      this.atlases.push(cards.texture);
    });
    SLOTS.forEach((x, i) => {
      const mat = kit.own(createPicture(this.atlases[0], { lit: 0.35, twoSided: true }));
      (mat.uniforms.uCrop.value as THREE.Vector4).set(i / 4, 0, 1 / 4, 1);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.151), mat);
      mesh.name = `card_${i}`;
      mesh.position.set(x, TOP, -0.13);
      root.add(mesh);
      this.cards.push({ mesh, mat, up: new Spring(1, { frequency: 3.4, damping: 0.5 }), hover: false, taken: false, paper: 0 });
    });

    this.terminal = createPrint(430, 145, 1.6 * fine);
    kit.get('screen').material = kit.own(createPicture(this.terminal.texture, { gloss: 0.35 }));
    this.slip = createPrint(480, 220, 1.2 * fine);
    this.slipMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.22), kit.own(createPicture(this.slip.texture, { lit: 0.25, twoSided: true })));
    this.slipMesh.name = 'slip';
    this.slipMesh.rotation.x = SLOPE;
    root.add(this.slipMesh);
    this.lamp();

    this.train.add(kit.get('gear_a')).add(kit.get('gear_b'), kit.get('gear_a'));
    const back = [0, 1, 2, 3, 4, 5, 6].map((i) => kit.get(`train_${i}`));
    back.forEach((g, i) => this.back.add(g, back[i - 1]));
    this.fingers.push(...[0, 1, 2].map((i) => kit.get(`finger_${i}`)));

    this.handles();
    this.settle();
    this.tick(0, this.motion);
  }

  /** the green light behind the window: a line, and what it does to the glass beside it */
  private lamp() {
    this.glow = new THREE.ShaderMaterial({
      name: 'stage:beam',
      transparent: true,
      depthWrite: false,
      uniforms: { uK: { value: 0 }, uAppear: { value: 1 }, uGreen: { value: new THREE.Color(TECH_ACTIVE) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform float uK; uniform float uAppear; uniform vec3 uGreen;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0;
          float core = 1.0 - smoothstep(0.02, 0.09, x);
          float halo = pow(1.0 - x, 2.6) * 0.55;
          float ends = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
          gl_FragColor = vec4(mix(uGreen * 1.5, vec3(0.72, 0.96, 0.84), core), max(core * 0.92, halo) * ends * uK * uAppear);
          #include <colorspace_fragment>
        }`,
    });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.61), this.kit.own(this.glow));
    o.name = 'light';
    o.position.set(SCAN, 0.645, TZ + 0.03);
    o.renderOrder = 2;
    this.kit.root.add(o);
  }

  /** the place on a page that holds what was asked for stands out from the others that were found */
  private mark(p: Page, field: number) {
    if (p.asked === field) return;
    p.asked = field;
    p.read.draw((g) => drawRead(g, PAPERS[this.pages.indexOf(p)], this.fonts, field));
  }

  private handles() {
    const kit = this.kit;
    this.parts.push({
      meshes: [...this.pages.map((p) => p.sheet.mesh), kit.get('hit_stack')],
      cursor: 'grab',
      liftable: true,
      click: () => this.next(),
      grab: (hand) => {
        if (!this.running) this.next();
        if (!this.running) return null;
        this.held = true;
        let x = this.into(hand.at).x;
        return {
          move: (h) => {
            const to = this.into(h.at).x;
            this.roll(Math.max(-0.05, Math.min(0.09, to - x)));
            x = to;
          },
          release: (h) => {
            this.held = false;
            this.fv = THREE.MathUtils.clamp(this.into(h.v).x, 0, 2.4);
          },
        };
      },
    });
    this.part('hit_button', {
      cursor: 'pointer',
      click: () => {
        this.press.kick(-26);
        this.next();
      },
    });
    for (let i = 0; i < 4; i++) {
      this.part(`hit_key_${i}`, {
        cursor: 'pointer',
        click: () => {
          this.keys[i].kick(-24);
          this.search(i);
        },
      });
      const c = this.cards[i];
      this.parts.push({ meshes: [c.mesh], cursor: 'pointer', hover: (on) => (c.hover = on), click: () => this.search(i) });
    }
    this.part('hit_claw', { cursor: 'pointer', click: () => this.search() });
    this.part(['hit_gears', 'hit_train'], { cursor: 'pointer', click: () => this.crank() });
    this.part('hit_pocket', { cursor: 'pointer', click: () => this.next() });
    const hub = kit.get('crank').position;
    this.part('hit_crank', {
      cursor: 'grab',
      click: () => this.crank(),
      // round and round by hand: the paper goes as fast as the crank does, and back out the other way
      grab: (hand) => {
        // the hand moves on a plane that faces the viewer; seen at a slant, the crank's circle is narrower on it
        const from = this.into(hand.at).z;
        let last = 0;
        const angle = (h: Hand) => {
          const at = this.into(h.at);
          const z = from + (at.z - from) / Math.max(0.12, Math.sin(this.motion.yaw + TILT) ** 2) - hub.z;
          const y = at.y - hub.y;
          // right on the hub it has nothing to turn
          return Math.hypot(y, z) < 0.05 ? last : Math.atan2(y, z);
        };
        last = angle(hand);
        let start = 0;
        return {
          move: (h) => {
            const a = angle(h);
            const d = Math.atan2(Math.sin(a - last), Math.cos(a - last));
            last = a;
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
    this.actions.push({ id: 'next', label: 'Read the next document', run: () => this.next() }, { id: 'search', label: 'Ask the document something', run: () => this.search() });
  }

  /** from the turntable's frame to the machine's (a copy) */
  private into(v: THREE.Vector3) {
    return V.copy(v).applyAxisAngle(Y, -TILT);
  }

  // -------------------------------------------------------------------------
  // what it can do
  // -------------------------------------------------------------------------

  /** the next sheet, please; a second press while one is running makes it hurry */
  private next() {
    this.idle = PAUSE;
    if (this.reduced) {
      this.at = (this.at + 1) % PAPERS.length;
      this.settle();
      this.tell();
      return;
    }
    if (this.running) {
      this.hurry = 2.1;
      return;
    }
    this.stopClaw();
    this.at = (this.at + 1) % PAPERS.length;
    const paper = PAPERS[this.at];
    this.f = 0;
    this.fv = 0.1;
    this.hurry = 1;
    this.queued = paper.first;
    this.mark(this.pages[this.at], paper.first);
    this.away();
    this.cards.forEach((c, i) => {
      c.up.target = 0;
      this.tasks.after(`swap${i}`, 0.3, () => {
        c.mat.uniforms.uMap.value = this.atlases[this.at];
        c.paper = this.at;
      });
    });
    this.write(paper.name, '', true);
    this.ctx.say(`Reading a ${paper.name.toLowerCase()}.`);
  }

  /** the last answer goes back in */
  private away() {
    this.tasks.run('in', 0.22, (u) => (this.out = Math.min(this.out, 1 - inOut(u))));
  }

  /** whatever it was fetching, it lets go of it and goes back up */
  private stopClaw() {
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
    if (was < RUN && this.f >= RUN) {
      this.held = false;
      this.fv = 0;
      this.idle = PAUSE;
      const q = this.queued;
      this.queued = null;
      if (q !== null) this.tasks.after('ask', 0.15, () => this.search(q));
    }
  }

  /** ask about one thing; without saying which, the one after the last */
  private search(i = (this.field + 1) % 4) {
    this.idle = PAUSE;
    if (this.running) {
      this.queued = i;
      this.hurry = 1.8;
      return;
    }
    const q = PAPERS[this.at].fields[i];
    this.field = i;
    this.mark(this.pages[this.at], i);
    if (this.reduced) {
      this.settle(i);
      this.tell();
      return;
    }
    if (this.tasks.has('claw')) this.dropCard();
    this.write(q.ask, '');
    this.away();
    const { kit } = this;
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
      this.write(q.ask, q.says);
      this.slip.draw((g, w, h) => drawAnswer(g, w, h, q, this.fonts));
      this.tasks.stop('in');
      this.tasks.run('in', 0.55, (u) => (this.out = easeOut(u)));
      this.tell();
    });
  }

  private tell() {
    const q = PAPERS[this.at].fields[this.field];
    this.ctx.say(`${q.ask} ${q.answer}`);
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

  private crank() {
    this.tasks.run('crank', 1.1, (u, _t, dt) => (this.teeth += dt * 34 * (1 - u)));
    this.next();
  }

  /** a line on the terminal, letter by letter: the question first, then what came of it */
  private write(ask: string, says: string, busy = false) {
    const line = `${ask}|${says}|${busy}`;
    if (this.said === line) return;
    const old = this.said.split('|')[0] === ask;
    this.said = line;
    const show = (a: string, b: string) => this.terminal.draw((g, w, h) => drawTerminal(g, w, h, { ask: a, says: b, busy }, this.fonts));
    if (this.reduced || busy) {
      this.tasks.stop('type');
      show(ask, says);
      return;
    }
    const typed = old ? says : ask;
    let n = -1;
    this.tasks.run('type', 0.06 + typed.length * 0.02, (u) => {
      const k = Math.ceil(u * typed.length);
      if (k === n) return;
      n = k;
      if (old) show(ask, says.slice(0, k));
      else show(ask.slice(0, k), says);
    });
  }

  // -------------------------------------------------------------------------
  // the story
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    this.turns = 0;
    if (mode === 'still') this.settle();
    else if (mode === 'first') this.tasks.after('start', 0.12, () => this.next());
    else this.idle = Math.min(this.idle, 1.2);
  }

  /** a page that has been read, with its answer out */
  private settle(field = PAPERS[this.at].first) {
    this.tasks.clear();
    this.dropCard();
    const q = PAPERS[this.at].fields[field];
    this.f = RUN;
    this.fv = 0;
    this.held = false;
    this.out = 1;
    this.grip = 0;
    this.field = field;
    this.queued = null;
    this.said = `${q.ask}|${q.says}|false`;
    this.mark(this.pages[this.at], field);
    this.terminal.draw((g, w, h) => drawTerminal(g, w, h, q, this.fonts));
    this.slip.draw((g, w, h) => drawAnswer(g, w, h, q, this.fonts));
    for (const c of this.cards) {
      c.up.snap(1);
      c.mat.uniforms.uMap.value = this.atlases[this.at];
      c.paper = this.at;
    }
    this.kit.get('carriage').position.x = REST;
    this.kit.get('claw').position.y = UP;
    this.kit.get('claw').rotation.y = 0;
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected tick(dt: number, m: Motion) {
    const { kit } = this;
    if (this.running && !this.held && dt > 0) {
      const lead = HOPPER + W / 2 + this.f;
      const tail = HOPPER - W / 2 + this.f;
      const under = lead > SCAN - 0.03 && tail < SCAN + 0.02;
      const want = Math.min((under ? READING : QUICK) * this.hurry, (RUN - this.f) * 7 + 0.08);
      this.fv = toward(this.fv, want, 8, dt);
      this.roll(this.fv * dt);
    }
    if (this.here && dt > 0 && !this.reduced && !this.running && this.tasks.idle && !m.held) {
      this.idle -= dt;
      // it asks something else about the same page first
      if (this.idle <= 0) {
        if (this.turns++ % 2 === 0) this.search();
        else this.next();
      }
    }
    // the light is on while there is paper under it
    const scanning = this.running && HOPPER + W / 2 + this.f > SCAN - 0.06 && HOPPER - W / 2 + this.f < SCAN + 0.04;
    this.light = toward(this.light, scanning ? 1 : 0, 9, Math.max(dt, this.reduced ? 1 : 0));
    this.glow.uniforms.uK.value = 0.16 + 0.84 * this.light;
    this.layPages();
    this.moveCards(dt);
    const back = (1 - this.out) * 0.35;
    this.slipMesh.position.set(0.83, 0.507 + back * Math.cos(SLOPE), 0.158 + back * Math.sin(SLOPE));
    this.slipMesh.visible = this.out > 0.02;
    this.train.turn(this.teeth);
    this.back.turn(this.teeth * 0.8);
    kit.get('crank').rotation.x = this.teeth * CRANK;

    // the claw opens and shuts
    kit.get('cable').scale.y = Math.max(0.01, -0.098 - kit.get('claw').position.y);
    for (const f of this.fingers) f.rotation.x = lerp(-0.42, 0.12, this.grip);

    // the button and the keys
    this.press.step(dt);
    kit.get('button').position.y = 0.012 + Math.min(0.004, this.press.value * 0.012 + (this.running ? -0.007 : 0));
    this.keys.forEach((k, i) => {
      k.step(dt);
      kit.get(`key_${i}`).position.y = 0.014 + Math.min(0.003, k.value * 0.012 - (this.field === i && !this.running ? 0.007 : 0));
    });
  }

  private layPages() {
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
      const u = p.mat.uniforms;
      u.uSplit.value = role === 0 ? clamp01((SCAN - (centre - W / 2)) / W) : role === n - 1 && this.f < 0.86 ? 0 : 1.1;
      u.uScan.value = role === 0 ? this.light * win(u.uSplit.value, 0, 0.02) * (1 - win(u.uSplit.value, 0.98, 1)) : 0;
      p.sheet.bend((x, y, out) => {
        way(centre + x, O);
        out.set(O.x, MID + y, O.z - deep * 0.006);
      });
    }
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

  shadows(pen: ShadowPen) {
    pen(0, 0, 1.12, 0.44, TILT, 0.7, 1);
  }

  dispose() {
    super.dispose();
    for (const t of this.atlases) t.dispose();
  }
}
