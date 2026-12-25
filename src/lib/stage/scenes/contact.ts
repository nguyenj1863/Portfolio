import * as THREE from 'three';
import { Kit, Sculpture, Tasks, toward } from './kit';
import { Tumbler, type CubeAt } from './tumbler';
import { FLAT, PH, PW, Paper, type Bend, type Prints } from './contact.paper';
import { STAMP, drawBack, drawFilm, drawPanel, drawPlate, drawReceipt, drawStamp } from './contact.prints';
import { createPicture, createPrint, printFonts } from '../stipple/picture';
import { FRONT } from '../veil';
import { Spring } from '../../motion/spring';
import { backOut, clamp01, easeIn, easeOut, inOut, lerp, smooth, win } from './motion';
import { hand, receipt } from '@/lib/receipt';
import { NOTE, RECEIPT, SPOTS, openAt } from '@/content/receipt';
import type { Post } from '../physics';
import type { Carry, EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Contact: the matcha from the first scene, nearly finished, beside a thermal
 * printer with a receipt hanging out of it.
 *
 * The receipt is the way in. Clicked (or pulled), it advances, tears along the
 * bar, flies to the front and lies flat there while the room blurs behind it;
 * the page puts its links exactly over the print (components/site/Receipt.tsx),
 * and passes on what the hand does to the paper (lib/receipt.ts). Closed, the
 * same sheet goes back where it came from.
 *
 * The printer prints one more for whoever presses it. The old one flutters to
 * the platform, and after a handful the roll is empty and has to be changed.
 */

/** how much of it hangs out of the printer (m), and how fast it is fed */
const REST = PH - 0.088;
const STUB = 0.016;
/** receipts on a roll, and how many may lie about */
const ROLL = 6;
const PILE = 4;
/** the ice that is left */
const ICE: CubeAt[] = [
  [0.1, 0.06, 0.05, 0],
  [-0.09, 0.05, 0.05, 0],
  [0.02, -0.11, 0.06, 0],
  [0.03, 0.03, 0.1, 1],
];
const LEVEL = 0.235;
/** the two ways the straw leans (rad about the glass, 0: to the right) */
const STRAW = [3.5, 2.8] as const;

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const Q = new THREE.Quaternion();
const R = new THREE.Quaternion();
const COASTER: Carry = { at: new THREE.Vector3(-0.5, 0.012, -0.36), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), w: 0.79, h: 0.79 };
const M = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

/** one sheet and where it is */
class Slip {
  home: 'slot' | 'floor' = 'slot';
  /** how much of it is out of the printer (m) */
  out = 0;
  /** it has come off; how far the tear has run (it still hangs askew by that much) */
  torn = false;
  tear = 0;
  /** 0 where it belongs, 1 in front of everything */
  readonly open = new Spring(0, { frequency: 1.42, damping: 0.9 });
  /** which side is up */
  readonly over = new Spring(0, { frequency: 1.5, damping: 0.82 });
  /** on its way down (0) or lying on the platform (1), and where */
  fall = 0;
  readonly lies = { x: 0, z: 0, turn: 0, y: 0, curl: -1 };
  seed = 0;
  /** nobody is using it */
  spare = true;
  readonly at = new THREE.Vector3();
  readonly q = new THREE.Quaternion();
  constructor(readonly paper: Paper) {}

  reset() {
    this.home = 'slot';
    this.out = 0;
    this.torn = false;
    this.tear = 0;
    this.open.snap(0);
    this.over.snap(0);
    this.fall = 0;
    this.paper.u.uTaken.value = 0;
    this.paper.u.uStampK.value = 0;
    this.paper.u.uFade.value = 1;
    this.paper.mesh.layers.set(0);
  }
}

export async function createContact(ctx: SceneContext): Promise<StageScene> {
  const s = new Contact(ctx, 160);
  await s.build();
  return s;
}

class Contact extends Sculpture {
  readonly posts: Post[] = [
    { x: 0.4, z: -0.03, r: 0.5, y0: 0, y1: 0.56 },
    { x: -0.5, z: -0.36, r: 0.36, y0: 0, y1: 1.15 },
  ];
  /** how much larger the printer stands than it is modelled */
  private size = 1;
  private glass!: Tumbler;
  private readonly slips: Slip[] = [];
  /** the one in the printer, the blank start of the next one, those on the platform, and the one being read */
  private slot: Slip | null = null;
  private stub!: Slip;
  private readonly pile: Slip[] = [];
  private held: Slip | null = null;
  private shade!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** what the visitor started runs on when the scene's own motion is paused */
  private readonly mine = new Tasks();
  private readonly bend: Bend = { ...FLAT };

  // the paper in the printer
  private readonly lean = new Spring(0, { frequency: 1.5, damping: 0.22 });
  private readonly tip = new Spring(1.5, { frequency: 2.1, damping: 0.24 });
  private readonly twist = new Spring(0, { frequency: 1.8, damping: 0.26 });
  private touched = false;
  private pull = new THREE.Vector2();
  private phase = 0;

  // the paper in the hand
  private readonly shiftX = new Spring(0, { frequency: 3.4, damping: 0.42 });
  private readonly shiftY = new Spring(0, { frequency: 3.4, damping: 0.42 });
  private readonly rock = new Spring(0, { frequency: 2.8, damping: 0.36 });
  private readonly rollX = new Spring(0, { frequency: 3.1, damping: 0.3 });
  private readonly rollY = new Spring(0, { frequency: 3.1, damping: 0.3 });
  private readonly bow = new Spring(0, { frequency: 3.6, damping: 0.24 });
  private spotK = 0;
  private stamps = 0;
  private veiled = false;

  // the printer
  private used = 0;
  private printing = false;
  private dry = false;
  private readonly buzz = new Spring(0, { frequency: 16, damping: 0.12 });
  private readonly knob = new Spring(0, { frequency: 7, damping: 0.5 });
  private lid = 0;
  private rollTurn = 0;
  private readonly rollAt = new THREE.Vector3();
  private thud = false;
  private fed = 0;

  // the glass
  private readonly straw = new Spring(STRAW[0], { frequency: 1.1, damping: 0.32 });
  private drips: { mesh: THREE.Object3D; a: number; y: number; wait: number; v: number; big: number }[] = [];
  private nextIdle = 6;

  async build() {
    const [kit, glass, fonts, note] = await Promise.all([
      Kit.load(this.ctx, 'contact', {
        '@shell': { albedo: 1.12, k: 0.86 },
        '@mid': { albedo: 0.72, k: 0.86 },
        coaster: { albedo: 0.86, k: 1 },
      }),
      Tumbler.load(this.ctx, ICE, 0.8),
      printFonts(),
      this.note(),
    ]);
    this.use(kit);
    this.glass = glass;
    this.dots.push(...glass.kit.dots);
    const printer = kit.get('printer');
    this.size = printer.userData.s as number;
    printer.scale.setScalar(this.size);
    this.rollAt.copy(kit.get('pr_roll').position);
    const spot = kit.get('glass_at');
    glass.group.position.copy(spot.position);
    glass.group.scale.setScalar(spot.userData.s as number);
    this.art.add(glass.group);
    glass.group.add(kit.get('wet'));
    glass.level = LEVEL;
    glass.drink.u.uTea.value = 0.8;
    glass.onPlop = (x, z) => this.droplets(x, z);

    this.print(fonts, note);
    kit.uniforms('pr_led_0').uTintColor.value.set('#26D980');
    kit.uniforms('pr_led_1').uTintColor.value.set('#26D980');
    this.drips = kit.all('drip').map((mesh, i) => ({ mesh, a: [0.35, -0.75, 1.15, -0.2][i] ?? 0, y: 0.62 - i * 0.13, wait: 1.5 + i * 2.7, v: 0, big: 1 }));
    this.handles();
    this.ctx.veil(0);
    // half a receipt is out already; the rest comes when somebody arrives
    this.slot = this.fresh(REST * 0.6);
    this.stub = this.fresh(0);
    glass.settle();
    this.tick(0, this.motion);
  }

  /** the handwriting; without it the back of the receipt is only blank */
  private async note() {
    const img = new Image();
    img.src = NOTE.src;
    try {
      await img.decode();
      return img;
    } catch {
      return null;
    }
  }

  private print(fonts: Awaited<ReturnType<typeof printFonts>>, note: HTMLImageElement | null) {
    const { w, h } = RECEIPT;
    // as many dots as the open receipt can use on this screen
    const fine = Math.max(2, Math.min(3, Math.ceil((openAt(innerWidth, innerHeight).w / w) * Math.min(3, devicePixelRatio || 1) * 1.2)));
    const front = createPrint(w, h, fine);
    front.draw((g) => drawReceipt(g, w, h, fonts, new Date()));
    const back = createPrint(w, h, 2);
    back.draw((g) => drawBack(g, w, h, front.canvas, note));
    const stamp = createPrint(STAMP.w, STAMP.h, 3);
    stamp.draw((g) => drawStamp(g, STAMP.w, STAMP.h, fonts));
    const prints: Prints = { front: front.texture, back: back.texture, stamp: stamp.texture };
    for (let i = 0; i < PILE + 3; i++) {
      const paper = new Paper(prints);
      this.kit.own(paper.sheet.mesh.material as THREE.ShaderMaterial);
      const slip = new Slip(paper);
      paper.mesh.name = `receipt_${i}`;
      paper.mesh.matrixAutoUpdate = false;
      paper.mesh.visible = false;
      this.slips.push(slip);
      this.art.add(paper.mesh);
    }

    // what the open receipt throws on the room behind it
    this.shade = new THREE.Mesh(
      new THREE.PlaneGeometry(PW * 1.7, PH * 1.5),
      new THREE.ShaderMaterial({
        name: 'stage:receipt-shade',
        uniforms: { uK: { value: 0 }, uHalf: { value: new THREE.Vector2(PW / 2, PH / 2) } },
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK; uniform vec2 uHalf; varying vec2 vP;
          void main() { vec2 d = max(abs(vP) - uHalf + 0.05, 0.0); gl_FragColor = vec4(0.0, 0.0, 0.0, exp(-dot(d, d) / 0.0055) * uK); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shade.layers.set(FRONT);
    this.shade.matrixAutoUpdate = false;
    this.shade.visible = false;
    this.shade.renderOrder = 0;
    this.art.add(this.shade);

    const panel = createPrint(300, 100, 2);
    panel.draw((g, pw, ph) => drawPanel(g, pw, ph, fonts));
    this.kit.get('pr_panel').material = this.kit.own(createPicture(panel.texture, { lit: 0.5, transparent: true }));
    const plate = createPrint(170, 76, 3);
    plate.draw((g, pw, ph) => drawPlate(g, pw, ph, fonts));
    this.kit.get('pr_plate').material = this.kit.own(createPicture(plate.texture, { lit: 0.6, transparent: true }));
    const film = createPrint(840, 300, 1.2);
    film.draw((g, fw, fh) => drawFilm(g, fw, fh));
    const m = this.kit.own(createPicture(film.texture, { transparent: true, twoSided: true }));
    m.depthWrite = false;
    const stain = this.kit.get('film');
    stain.material = m;
    stain.renderOrder = 4;
  }

  private handles() {
    for (const s of this.slips)
      this.parts.push({
        meshes: [s.paper.mesh],
        hint: () => (this.held ? '' : 'Read it'),
        hover: (on) => {
          this.touched = on && s === this.slot;
          if (s.home === 'floor' && on && !this.reduced) s.lies.curl = -1.5;
          else if (s.home === 'floor') s.lies.curl = -1;
        },
        click: () => this.take(s),
        liftable: true,
        // it can be pulled off as well
        grab: (at) => {
          if (s !== this.slot || this.held) return null;
          const from = at.at.clone();
          return {
            move: (h) => {
              this.pull.set(h.at.x - from.x, h.at.y - from.y);
              if (this.pull.length() > 0.16 && !this.held) this.take(s);
            },
            release: () => this.pull.set(0, 0),
          };
        },
      });
    const feed = () => this.another();
    this.part(['hit_printer', 'pr_lid', 'pr_body'], { hint: () => (this.dry ? 'Out of paper' : 'Print another'), tint: ['pr_button'], click: feed });
    this.part(['pr_button', 'pr_panel'], { hint: () => (this.dry ? 'Out of paper' : 'Print another'), click: feed });
    const stand = this.glass.kit.get('stand');
    this.parts.push({ meshes: [stand], hint: 'Do not tap', click: (at) => this.tap(at) });
    this.actions.push(
      { id: 'receipt', label: 'Read the receipt', run: () => this.take(this.slot ?? this.pile[this.pile.length - 1]) },
      { id: 'print', label: 'Print another receipt', run: feed },
      { id: 'tap', label: 'Tap the glass', run: () => this.tap(null) },
    );
  }

  /** a sheet nobody uses, with this much of it out of the printer */
  private fresh(out: number) {
    const s = this.slips.find((x) => x.spare) ?? this.slips[0];
    s.reset();
    s.spare = false;
    s.out = out;
    s.paper.mesh.visible = true;
    return s;
  }

  private free(s: Slip) {
    s.spare = true;
    s.paper.mesh.visible = false;
  }

  // -------------------------------------------------------------------------
  // the receipt
  // -------------------------------------------------------------------------

  /** off the printer and to the front */
  private take(s: Slip | undefined) {
    if (!s || (this.held && this.held !== s)) return;
    this.held = s;
    this.stamps = 0;
    this.pull.set(0, 0);
    this.mine.stop('back');
    if (s === this.slot) {
      this.tasks.stop('print');
      this.printing = false;
    }
    receipt.open();
    const off = () => {
      s.torn = true;
      s.open.target = 1;
    };
    if (this.reduced) {
      s.out = PH;
      s.tear = 0;
      off();
      s.open.snap(1);
      return;
    }
    if (s.home !== 'slot' || s.torn) {
      const low = s.out;
      this.mine.run('lift', 0.2, (u) => (s.out = lerp(low, PH, smooth(u))));
      off();
      return;
    }
    // it advances to the end, and then the tear runs across it
    const from = s.out;
    const long = Math.max(0.14, Math.min(0.42, (PH - from) / 1.3));
    this.knob.kick(-4);
    this.mine.run(
      'tear',
      long + 0.2,
      (_u, t) => {
        s.out = lerp(from, PH, smooth(win(t, 0, long)));
        s.paper.u.uTaken.value = t > long ? 1 : 0;
        s.tear = win(t, long, long + 0.2) ** 1.6;
        if (t > long && this.stub.out < STUB) this.stub.out = STUB;
      },
      () => {
        this.buzz.kick(0.8);
        this.dust();
        off();
      },
    );
  }

  /** back where it came from */
  private putBack() {
    const s = this.held;
    if (!s) return;
    s.open.target = 0;
    s.over.target = 0;
    if (this.mine.has('tear')) {
      // it hadn't come off yet
      this.mine.stop('tear');
      const [out, tear] = [s.out, s.tear];
      s.paper.u.uTaken.value = 0;
      this.stub.out = 0;
      this.mine.run('back', 0.25, (u) => ((s.out = lerp(out, REST, smooth(u))), (s.tear = tear * (1 - u))), () => (this.held = null));
      return;
    }
    if (this.reduced) {
      s.open.snap(0);
      s.over.snap(0);
    }
  }

  /** it has come home: into the slot, or onto the platform */
  private landed(s: Slip) {
    if (s.home === 'floor') {
      this.held = null;
      return;
    }
    if (this.mine.has('back')) return;
    const stub = this.stub.out;
    this.mine.run(
      'back',
      this.reduced ? 0.001 : 0.26,
      (u) => {
        s.out = lerp(PH, REST, smooth(u));
        this.stub.out = stub * (1 - u);
      },
      () => {
        this.held = null;
        this.tip.kick(-9);
        this.stub.out = 0;
      },
    );
  }

  /** a few specks of paper where it tore */
  private dust() {
    if (this.reduced) return;
    this.kit.get('printer').updateWorldMatrix(true, false);
    for (let i = 0; i < 16; i++) {
      V.set((Math.random() - 0.5) * 0.5, 0.445, 0.13).applyMatrix4(this.kit.get('printer').matrix);
      this.fx.spawn({ x: V.x, y: V.y, z: V.z, vx: (Math.random() - 0.5) * 0.6, vy: 0.4 + Math.random() * 0.7, vz: 0.2 + Math.random() * 0.5, life: 0.7, size: 0.8 + Math.random() * 0.8, accent: false, g: 0.8, drag: 1.4, floor: 0.01 });
    }
  }

  // -------------------------------------------------------------------------
  // the printer
  // -------------------------------------------------------------------------

  /** one more: the one that hangs there comes off and flutters down, and the printer starts again */
  private another() {
    if (this.held || this.mine.has('roll')) return;
    this.nextIdle = 9;
    this.knob.kick(-9);
    this.buzz.kick(2.4);
    const old = this.slot;
    if (old && !this.mine.has('drop')) {
      this.tasks.stop('print');
      this.mine.stop('new');
      const from = old.out;
      this.printing = false;
      const long = this.reduced ? 0.001 : Math.max(0.1, (PH - from) / 1.8);
      this.slot = null;
      this.mine.run(
        'drop',
        long + 0.14,
        (_u, t) => {
          old.out = lerp(from, PH, smooth(win(t, 0, long)));
          old.tear = win(t, long, long + 0.14);
          old.paper.u.uTaken.value = t > long ? 1 : 0;
          if (t > long && !this.dry) this.stub.out = Math.max(this.stub.out, STUB);
        },
        () => {
          this.toFloor(old);
          this.next();
        },
      );
      return;
    }
    if (!old) this.next();
  }

  /** the next one, if there is any paper left */
  private next() {
    if (this.used >= ROLL) {
      this.runDry();
      return;
    }
    this.used++;
    const s = this.stub;
    s.out = Math.max(STUB, s.out);
    this.slot = s;
    this.stub = this.fresh(0);
    this.ctx.say('Another receipt comes out of the printer.');
    this.feed(s, REST, 1.15, this.mine);
  }

  /** line by line, the way these machines do */
  private feed(s: Slip, to: number, dur: number, by: Tasks) {
    const from = s.out;
    if (this.reduced) {
      s.out = to;
      return;
    }
    const lines = Math.max(4, Math.round((to - from) / 0.0165));
    this.printing = true;
    by.run(
      by === this.mine ? 'new' : 'print',
      dur,
      (u) => {
        // it takes a breath between the blocks
        const f = u * lines;
        const i = Math.floor(f);
        s.out = lerp(from, to, Math.min(1, (i + smooth(clamp01((f - i) * 1.5))) / lines));
      },
      () => {
        this.printing = false;
        this.tip.kick(-5);
      },
    );
  }

  /** down it goes, from side to side, onto the platform in front of the printer */
  private toFloor(s: Slip) {
    s.torn = true;
    s.home = 'floor';
    s.fall = 0;
    s.seed = Math.random();
    // a loose heap: each a little further round
    const n = this.pile.length;
    const spots = [
      [-0.46, 0.36, 1.32],
      [-0.4, 0.42, 1.9],
      [-0.52, 0.34, 1.05],
      [-0.42, 0.4, 1.6],
    ];
    const [x, z, turn] = spots[(this.count++) % spots.length];
    Object.assign(s.lies, { x: x + (Math.random() - 0.5) * 0.06, z: z + (Math.random() - 0.5) * 0.05, turn: turn + (Math.random() - 0.5) * 0.2, y: 0.004 + n * 0.012, curl: -1 });
    this.pile.push(s);
    if (this.pile.length > PILE) {
      const gone = this.pile.shift()!;
      this.mine.run(`fade${this.count}`, 0.4, (u) => (gone.paper.u.uFade.value = 1 - u), () => this.free(gone));
      this.pile.forEach((p, i) => (p.lies.y = 0.004 + i * 0.012));
    }
    if (this.reduced) s.fall = 1;
    else this.mine.run(`fall${this.count}`, 1.15, (u) => (s.fall = u));
  }
  private count = 0;

  /** nothing left: it says so, and then somebody has to change the roll */
  private runDry() {
    this.dry = true;
    this.stub.out = 0;
    this.ctx.say('The printer is out of paper.');
    const kit = this.kit;
    const roll = kit.get('pr_roll');
    const core = kit.get('pr_core');
    const { y: ry, z: rz } = this.rollAt;
    const quick = this.reduced;
    this.mine.run(
      'roll',
      quick ? 0.2 : 3.4,
      (_u, t) => {
        if (quick) return;
        // the lid springs open, the empty tube hops out, a new roll drops in, and it shuts
        this.lid = backOut(win(t, 1.1, 1.5), 1.4) * (1 - easeIn(win(t, 2.75, 2.98)));
        const go = win(t, 1.45, 2.05);
        core.position.y = ry + Math.sin(go * Math.PI * 0.62) * 0.75;
        core.position.z = rz - go * 0.75;
        core.rotation.x = -go * 9;
        core.visible = go < 0.98 || t > 2.05;
        if (t > 2.05) {
          core.rotation.x = 0;
          const k = win(t, 2.05, 2.62);
          const y = k < 0.62 ? 1 - (k / 0.62) ** 2 : Math.sin(((k - 0.62) / 0.38) * Math.PI) * 0.09;
          roll.position.y = core.position.y = ry + y * 0.95;
          core.position.z = rz;
          this.used = 0;
          if (k > 0.62 && !this.thud) {
            this.thud = true;
            this.buzz.kick(3);
            this.ctx.kick(0.4);
          }
        }
        if (t > 2.98 && this.thud) {
          this.thud = false;
          this.buzz.kick(2.4);
        }
      },
      () => {
        this.used = 0;
        this.reload();
        this.ctx.say('There is a new roll in the printer.');
        this.next();
      },
    );
  }

  /** the roll lies in its trough and the lid is shut */
  private reload() {
    for (const n of ['pr_roll', 'pr_core']) this.kit.get(n).position.copy(this.rollAt);
    this.kit.get('pr_core').visible = true;
    this.lid = 0;
    this.dry = this.thud = false;
  }

  // -------------------------------------------------------------------------
  // the glass
  // -------------------------------------------------------------------------

  private tap(at: THREE.Vector3 | null) {
    this.nextIdle = 9;
    const side = at ? Math.sign(at.x - this.glass.group.position.x) || 1 : 1;
    this.glass.knock(side);
    this.glass.hop(1.5);
    this.glass.ripple(side * 0.1, 0.05, 1.4, this.now);
    this.straw.target = this.straw.target === STRAW[0] ? STRAW[1] : STRAW[0];
    this.droplets(0, 0);
    this.ctx.say('The last of the ice rattles in the glass.');
  }

  private droplets(x: number, z: number) {
    if (this.reduced) return;
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      V.set(x + Math.cos(a) * 0.05, this.glass.level + 0.01, z + Math.sin(a) * 0.05).applyMatrix4(this.glass.group.matrix);
      this.fx.spawn({ x: V.x, y: V.y, z: V.z, vx: Math.cos(a) * 0.12, vy: 0.5 + Math.random() * 0.5, vz: Math.sin(a) * 0.12, life: 0.5, size: 0.9 + Math.random() * 0.8, accent: 'matcha', g: 1.2, drag: 0.4, floor: V.y - 0.02 });
    }
  }

  // -------------------------------------------------------------------------
  // the story
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    const s = this.slot;
    if (!s) return;
    if (mode === 'still') {
      s.out = REST;
      return;
    }
    if (s.out < REST - 0.01) {
      this.tasks.after('start', 0.22, () => {
        if (this.slot === s && !this.held) this.feed(s, REST, 1.0, this.tasks);
      });
      this.buzz.kick(1.2);
    } else this.tip.kick(-6);
    this.tasks.after('clink', 0.5, () => this.glass.hop(0.8));
  }

  leave() {
    super.leave();
    receipt.close();
    this.tasks.clear();
    this.mine.clear();
    this.printing = this.touched = false;
    const s = this.held;
    this.held = null;
    if (s) {
      s.open.snap(0);
      s.over.snap(0);
      s.tear = 0;
      s.paper.mesh.layers.set(0);
    }
    this.pull.set(0, 0);
    this.used = Math.min(this.used, ROLL - 1);
    this.reload();
    if (!this.slot) {
      this.slot = this.stub;
      this.stub = this.fresh(0);
    }
    this.slot.out = REST;
    if (!this.slot.torn) this.slot.paper.u.uTaken.value = 0;
    this.stub.out = 0;
    for (const p of this.pile) p.fall = 1;
    // whatever was on its way somewhere
    for (const x of this.slips) if (x !== this.slot && x !== this.stub && !this.pile.includes(x)) this.free(x);
    this.glass.settle();
    this.veil(0, false);
  }

  view(compact: boolean) {
    return compact ? { top: 1.46, el: 16 } : { top: 1.5, el: 15.5 };
  }

  assemble(k: number) {
    super.assemble(k);
    this.glass?.kit.assemble(k);
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected tick(dt: number, m: Motion) {
    // what the visitor set going doesn't stop when the scene is paused
    const own = dt || 0.016;
    const held = this.held;
    const front = held ? held.open.value : 0;
    // while somebody reads, the room behind slows down
    const slow = dt * (1 - 0.7 * clamp01(front));
    if (this.here && dt > 0 && !this.reduced && !held) {
      this.nextIdle -= dt;
      if (this.nextIdle <= 0 && this.mine.idle) {
        this.nextIdle = 7 + Math.random() * 6;
        if (Math.random() < 0.5) this.glass.hop(0.55);
        else this.tip.kick(-6);
      }
    }
    this.mine.update(own);
    // closed from the page
    if (held && !receipt.now.open && held.open.target === 1) this.putBack();
    else if (held && !receipt.now.open && this.mine.has('tear')) this.putBack();
    else if (held && receipt.now.open && held.open.target === 0 && held.torn && !this.mine.has('tear')) this.take(held);
    this.moveGlass(slow, m);
    this.movePrinter(own);
    this.moveSlot(own, dt, m);
    this.moveHeld(own);
    for (const s of this.slips) if (!s.spare) this.place(s, own);
  }

  private moveGlass(dt: number, m: Motion) {
    const g = this.glass;
    g.step(dt, this.reduced ? 0 : this.t, this.now, m, this.reduced ? 0 : 1);
    this.straw.step(dt);
    const straw = g.kit.get('straw');
    // it stands on the bottom and leans on the rim
    const a = this.straw.value;
    const lean = 0.4;
    const foot = 0.13;
    straw.position.set(-Math.cos(a) * foot, 0.098, Math.sin(a) * foot);
    straw.quaternion.setFromAxisAngle(Y, a).multiply(Q.setFromAxisAngle(Z, -lean + g.leanX.value * 0.05));
    // beads that got too heavy
    for (const d of this.drips) {
      if (dt > 0 && !this.reduced) {
        d.wait -= dt;
        if (d.y < 0.05) {
          d.y = 0.5 + Math.random() * 0.24;
          d.a = (Math.random() - 0.5) * 2.6;
          d.wait = 2 + Math.random() * 6;
          d.big = 0;
        }
        d.big = Math.min(1, d.big + dt * 0.8);
        // it runs, stops, and runs again
        const to = d.wait > 0 ? 0 : 0.05 + 0.16 * Math.max(0, Math.sin(this.t * 2.1 + d.a * 9) + 0.35);
        d.v = toward(d.v, to, 5, dt);
        d.y -= d.v * dt;
      }
      const r = 0.259 + (d.y - 0.04) * 0.0473;
      d.mesh.position.set(Math.sin(d.a) * r, d.y, Math.cos(d.a) * r);
      d.mesh.rotation.y = d.a;
      d.mesh.scale.set(d.big * (1 - d.v), d.big * (1 + d.v * 3), d.big);
    }
  }

  private movePrinter(dt: number) {
    const kit = this.kit;
    this.knob.step(dt);
    this.buzz.step(dt);
    if (this.printing && !this.reduced) this.buzz.kick((Math.random() - 0.5) * 1.4);
    const printer = kit.get('printer');
    this.home ??= printer.position.clone();
    printer.position.set(this.home.x + this.buzz.value * 0.004, this.home.y + Math.abs(this.buzz.value) * 0.003, this.home.z);
    const b = kit.get('pr_button');
    this.buttonAt ??= b.position.clone();
    // into the slope it sits on
    b.position.copy(this.buttonAt).addScaledVector(V.set(0, 0.956, 0.292), Math.max(-0.008, Math.min(0.002, this.knob.value * 0.02)));
    kit.get('pr_lid').rotation.x = -this.lid * 1.25;
    // the paper that comes out comes off the roll
    const out = (this.slot?.out ?? 0) + (this.slot ? 0 : this.stub.out);
    const fed = this.slot && !this.slot.torn ? out - this.fed : 0;
    this.fed = out;
    const k = lerp(1, 0.4, clamp01((this.used + 0.4 * clamp01(out / PH)) / (ROLL + 0.4)));
    if (fed > 0 && fed < 0.1) this.rollTurn += fed / (0.15 * this.size * k);
    const roll = kit.get('pr_roll');
    roll.scale.set(1, k, k);
    roll.rotation.x = this.rollTurn;
    // used up, only the tube is left
    roll.visible = !this.dry || this.used < ROLL;
    if (!this.mine.has('roll')) kit.get('pr_core').rotation.x = this.rollTurn;
    // the lights: on, and what the paper is doing
    kit.tint('pr_led_0', 1);
    const blink = this.dry ? (Math.sin(this.now * 16) > 0 ? 1 : 0) : this.printing ? (Math.sin(this.now * 38) > 0 ? 1 : 0.1) : 1;
    kit.uniforms('pr_led_1').uTintColor.value.set(this.dry ? '#151816' : '#26D980');
    kit.tint('pr_led_1', blink);
  }
  private home?: THREE.Vector3;
  private buttonAt?: THREE.Vector3;

  /** the paper that hangs in the printer: it sways, looks up when it is pointed at, and leans to the pointer */
  private moveSlot(own: number, dt: number, m: Motion) {
    const s = this.slot;
    const still = this.reduced;
    const p = this.ctx.pointer();
    let near = 0;
    let dx = 0;
    if (p && s && !this.held && !still) {
      this.toView(W.setFromMatrixPosition(s.paper.mesh.matrixWorld), V);
      dx = p.x - V.x;
      near = Math.exp(-(dx * dx) / 0.05 - (p.y - V.y - 0.1) ** 2 / 0.3);
    }
    const t = still ? 0 : this.t;
    const breeze = Math.sin(t * 0.83) * 0.014 + Math.sin(t * 1.47 + 1) * 0.009;
    this.lean.target = breeze - near * 0.05 + THREE.MathUtils.clamp(-m.az * 0.012, -0.3, 0.3) - this.pull.y * 0.35;
    this.tip.target = this.touched && !still ? -2.6 : 1.7 + breeze * 6;
    this.twist.target = near * THREE.MathUtils.clamp(dx * 2.2, -0.4, 0.4) + THREE.MathUtils.clamp(-m.ax * 0.014 - m.yawV * 0.05, -0.4, 0.4) + this.pull.x * 1.6;
    // each line it prints gives the paper a push
    if (this.printing && dt > 0) this.tip.kick(Math.sin(this.now * 60) * 2.5);
    for (const q of [this.lean, this.tip, this.twist]) q.step(own);
  }

  /** the paper in front: what the visitor's hand does to it */
  private moveHeld(own: number) {
    const s = this.held;
    const still = this.reduced;
    const px = s ? openAt(innerWidth, innerHeight).w : 400;
    // metres on the paper for a pixel of the hand
    const k = PW / px;
    const dx = hand.on ? hand.dx * k : 0;
    const dy = hand.on ? hand.dy * k : 0;
    const soft = (v: number, most: number) => most * Math.tanh(v / most);
    this.shiftX.target = soft(dx * 0.55, 0.13);
    this.shiftY.target = soft(dy * 0.55, 0.13);
    // pulled off its middle it turns; pushed toward its middle it rolls over
    const gx = hand.x * PW;
    const gy = hand.y * PH;
    this.rock.target = still ? 0 : soft((gx * dy - gy * dx) * 2.4, 0.28);
    const far = Math.hypot(gx, gy);
    const inward = far > 0.02 ? -(dx * gx + dy * gy) / far : 0;
    const roll = still || far < 0.06 ? 0 : Math.max(0, inward) * 17 * smooth(clamp01((far - 0.06) / 0.16));
    this.rollX.target = far > 0.02 ? (gx / far) * Math.min(5.2, roll) : 0;
    this.rollY.target = far > 0.02 ? (gy / far) * Math.min(5.2, roll) : 0;
    // its ends trail behind the hand
    this.bow.target = still ? 0 : soft((this.shiftY.velocity * 0.5 + Math.abs(this.shiftX.velocity) * 0.2) * 1.6, 1.4);
    for (const q of [this.shiftX, this.shiftY, this.rock, this.rollX, this.rollY, this.bow]) {
      if (still) q.snap(q.target);
      else q.step(own);
    }
    if (!s) {
      this.veil(0, false);
      return;
    }
    if (!s.open.settled || s.open.value !== s.open.target) s.open.step(own);
    s.over.target = receipt.now.back && receipt.now.open ? 1 : 0;
    if (still) s.over.snap(s.over.target);
    else s.over.step(own);
    if (s.open.value > 0.9) s.tear = 0;
    const u = s.paper.u;
    // the marker
    const spot = receipt.now.open && s.open.value > 0.9 ? SPOTS.find((x) => x.id === hand.spot) : undefined;
    if (spot && (u.uSpot.value as THREE.Vector4).y !== spot.box[1]) {
      u.uSpot.value.set(...spot.box);
      this.spotK = 0;
    }
    this.spotK = spot ? (still ? 1 : Math.min(1, this.spotK + own / 0.16)) : Math.max(0, this.spotK - own / 0.1);
    u.uSpotK.value = spot ? easeOut(this.spotK) : this.spotK;
    // the stamp
    if (receipt.now.copied !== this.stamps) {
      this.stamps = receipt.now.copied;
      if (this.stamps) {
        const seed = this.stamps * 2.4;
        u.uStampAt.value.set(192 + Math.sin(seed) * 8, 417 + Math.cos(seed) * 6, -0.15 + Math.sin(seed * 1.7) * 0.05);
        if (still) u.uStampK.value = 1;
        else
          this.mine.run('stamp', 0.13, (x) => (u.uStampK.value = easeIn(x)), () => {
            this.bow.kick(-9);
            this.rock.kick(0.35);
          });
      }
    }
    const v = clamp01(s.open.value);
    this.veil(smooth(win(v, 0.06, 0.94)), s.torn && (v > 0.015 || s.open.target === 1));
    if (s.torn && s.open.target === 0 && s.open.value < 0.02) {
      s.open.snap(0);
      this.landed(s);
    }
  }

  private veil(k: number, front: boolean) {
    if (!k && !front && !this.veiled) return;
    this.veiled = k > 0 || front;
    this.ctx.veil(k, front);
  }

  /** a point of the room as the window sees it: where (-1..1), and how far away */
  private toView(at: THREE.Vector3, out: THREE.Vector3) {
    const cam = this.ctx.camera;
    const e = cam.projectionMatrix.elements;
    out.copy(at).applyMatrix4(cam.matrixWorldInverse);
    const d = -out.z;
    return out.set((e[0] * out.x) / d - e[8], (e[5] * out.y) / d - e[9], d);
  }

  private fromView(v: THREE.Vector3, out: THREE.Vector3) {
    const cam = this.ctx.camera;
    const e = cam.projectionMatrix.elements;
    return out.set(((v.x + e[8]) * v.z) / e[0], ((v.y + e[9]) * v.z) / e[5], -v.z).applyMatrix4(cam.matrixWorld);
  }

  /** where a sheet is now, and how it is bent there */
  private place(s: Slip, own: number) {
    const { paper } = s;
    const b = this.bend;
    const p = clamp01(s.open.value);
    const v = Math.abs(s.open.velocity);
    const flat = 1 - smooth(clamp01(p * 1.15));
    Object.assign(b, FLAT);
    paper.mesh.visible = s.out > 0.0005 || p > 0;
    if (!paper.mesh.visible) return;

    // where it belongs
    if (s.home === 'slot') {
      b.from = Math.max(0, PH - s.out);
      b.lean = Math.PI / 2 - 0.13 + (this.lean.value + this.tip.velocity * 0.0016) * (0.3 + 0.7 * clamp01(s.out / PH));
      b.curl = 0.62 * flat + this.lean.value * 1.6 * flat;
      b.tip = this.tip.value * flat;
      b.twist = this.twist.value * flat;
      b.cup = 0.9 * flat;
    } else {
      b.curl = (s.lies.curl + Math.sin(s.fall * 13) * 1.6 * (1 - s.fall)) * flat;
      b.cup = 0.4 * flat;
    }
    // on its way it flutters
    this.phase += own * 5 * v;
    b.wave = Math.min(3.4, v * 1.5) * (1 - p * 0.55) + (s.home === 'floor' ? 2.2 * Math.sin(s.fall * Math.PI) * (1 - p) : 0);
    b.phase = this.phase + s.fall * 11;
    if (p > 0) {
      b.lean = lerp(b.lean, Math.PI / 2, 1 - flat);
      b.rollX = this.rollX.value * p;
      b.rollY = this.rollY.value * p;
      b.curl += this.bow.value * p;
      b.cup += 0.14 * p;
    }
    paper.bend(b);

    const { at, q } = s;
    const printer = this.kit.get('printer');
    if (s.home === 'slot' || s.fall < 1) {
      // out of the slot: its middle is where the curve puts it
      const lift = Math.max(0, s.out - PH);
      at.set(0, printer.userData.slot[1] * this.size + paper.mid.y + lift, printer.userData.slot[2] * this.size + paper.mid.z);
      q.setFromAxisAngle(X, paper.mid.pitch);
      if (s.tear) {
        // hanging on by one corner
        const a = -0.085 * s.tear;
        V.set(PW / 2, -PH / 2, 0);
        W.copy(V).applyAxisAngle(Z, a);
        at.add(V.sub(W).applyQuaternion(q));
        q.multiply(Q.setFromAxisAngle(Z, a));
      }
      at.applyQuaternion(printer.quaternion).add(printer.position);
      q.premultiply(printer.quaternion);
    }
    if (s.home === 'floor') {
      const l = s.lies;
      R.setFromAxisAngle(Y, l.turn).multiply(Q.setFromAxisAngle(X, -Math.PI / 2));
      if (s.fall >= 1) {
        at.set(l.x, l.y, l.z);
        q.copy(R);
      } else {
        // it slides out, then swings from side to side as it sinks
        const u = s.fall;
        const down = inOut(win(u, 0.02, 1));
        const swing = Math.sin(u * 8.2 + s.seed) * (1 - u) * win(u, 0, 0.2);
        const y = at.y;
        at.lerp(V.set(l.x, l.y, l.z), easeOut(win(u, 0, 0.92)));
        at.y = lerp(y + Math.sin(u * Math.PI) * 0.06, l.y, down);
        at.x += swing * 0.16;
        at.z += Math.cos(u * 6.1) * (1 - u) * 0.1 * win(u, 0, 0.25);
        q.slerp(R, smooth(win(u, 0, 0.85))).multiply(Q.setFromAxisAngle(Y, swing * 0.75)).multiply(Q.setFromAxisAngle(X, Math.cos(u * 8.2 + s.seed) * 0.35 * (1 - u) * win(u, 0, 0.2)));
      }
    }

    // and on its way to the front
    const art = this.art;
    if (p > 0) {
      art.updateWorldMatrix(true, false);
      const size = art.matrixWorld.getMaxScaleOnAxis();
      const o = openAt(innerWidth, innerHeight);
      const e = this.ctx.camera.projectionMatrix.elements;
      const [vw, vh] = [innerWidth, innerHeight];
      // seen from the window: it goes straight to its place there while it grows evenly
      const from = this.toView(W.copy(at).applyMatrix4(art.matrixWorld), W);
      const near = (PW * size * (vh / 2) * e[5]) / o.w;
      const go = s.open.value;
      const toX = ((o.left + o.w / 2) / vw) * 2 - 1;
      const toY = 1 - ((o.top + o.h / 2 - hand.scroll) / vh) * 2;
      const up = Math.sin(clamp01(go) * Math.PI) * (1 - clamp01(go)) * 0.24;
      V.set(lerp(from.x, toX, go), lerp(from.y, toY, go) + up, 1 / lerp(1 / from.z, 1 / near, Math.pow(clamp01(go), 1.25) + Math.max(0, go - 1)));
      V.x += ((this.shiftX.value / PW) * o.w * 2 * p) / vw;
      V.y += ((this.shiftY.value / PW) * o.w * 2 * p) / vh;
      this.fromView(V, at);
      M.copy(art.matrixWorld).invert();
      at.applyMatrix4(M);
      // facing the camera, on whichever side is wanted
      art.getWorldQuaternion(Q).invert();
      R.copy(this.ctx.camera.quaternion);
      const roll = Math.sin(clamp01(go) * Math.PI) * 0.2 * (1 - clamp01(go));
      q.slerp(R.premultiply(Q), smooth(p));
      q.multiply(Q.setFromAxisAngle(Z, -roll + this.rock.value * p)).multiply(Q.setFromAxisAngle(Y, Math.PI * s.over.value));
    }
    const mesh = paper.mesh;
    mesh.matrix.compose(at, q, ONE);
    mesh.updateMatrixWorld(true);
    const front = s.torn && s === this.held && (p > 0.015 || s.open.target === 1);
    mesh.layers.set(front ? FRONT : 0);
    paper.u.uLine.value = lerp(0.8, 0.12, p);
    paper.u.uShade.value = 1;
    if (s === this.held) {
      this.shade.visible = front && p > 0.02;
      if (this.shade.visible) {
        // always behind it, whichever way it is turned
        const c = Math.cos(Math.PI * s.over.value);
        V.set(0, -0.022, 0).applyQuaternion(R.copy(q).multiply(Q.setFromAxisAngle(Y, -Math.PI * s.over.value)));
        W.set(0, 0, -0.03).applyQuaternion(R);
        this.shade.matrix.compose(V.add(at).add(W), R, W.set(Math.max(0.25, Math.abs(c)), 1, 1));
        this.shade.updateMatrixWorld(true);
        this.shade.material.uniforms.uK.value = 0.42 * smooth(p);
      }
    }
    if (!this.held) this.shade.visible = false;
  }

  /** a record ends up as the coaster under the glass */
  handover(to: 'next' | 'prev') {
    return to === 'prev' ? COASTER : null;
  }

  shadows(pen: ShadowPen) {
    pen(0.4, -0.03, 0.37 * this.size, 0.36 * this.size, (-20 * Math.PI) / 180, 0.62, 0.9);
    pen(-0.5, -0.36, 0.44, 0.44, 0, 0.6);
    for (const s of this.pile) {
      const k = s.fall * (1 - clamp01(s.open.value));
      if (k > 0.02) pen(s.lies.x, s.lies.z, PW * 0.52, PH * 0.5, s.lies.turn, 0.34 * k * (s.paper.u.uFade.value as number), 0.8);
    }
  }

  dispose() {
    super.dispose();
    this.glass.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
    for (const s of this.slips) s.paper.dispose();
  }
}
