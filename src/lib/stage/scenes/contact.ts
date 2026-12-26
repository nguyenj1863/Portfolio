import * as THREE from 'three';
import { Kit, Sculpture, Tasks, toward, type Look } from './kit';
import { Arm } from './arm';
import { BERRY, Berry } from './berry';
import { Seal } from './seal';
import { Cracks } from './dessert.cracks.ts';
import { crackTexture, createSugar } from './dessert.sugar';
import { Paper } from './contact.paper';
import { FLAT, PH, PW, Strip, type Bend } from './contact.strip.ts';
import { ARM, BACK, BEGUN, DISH, IDLE, OPEN, PRINTER, RELAXED, REST, SEAL, SHUT, SIZE, START, WHEN, berryAt, between, hang, holding, pose, type Hang } from './contact.offer.ts';
import { STAMP, drawBack, drawReceipt, drawStamp } from './contact.prints';
import { Cable } from '../stipple/cable';
import { createInkMaterial } from '../stipple/ink';
import { createPrint, printFonts, type Print } from '../stipple/picture';
import { FRONT } from '../veil';
import { Spring } from '../../motion/spring';
import { clamp01, easeIn, easeOut, lerp, smooth, win } from './motion';
import { hand, receipt } from '@/lib/receipt';
import { RECEIPT, SPOTS, openAt } from '@/content/receipt';
import type { Grasp, Joints } from './arm.reach';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Contact: what is left of the homepage's dessert, and the bill. The seal has
 * eaten a good part of its crème brûlée; the strawberry lies where the arm put
 * it down. A small printer prints a receipt with John's address on it, and the
 * arm, which has nothing else to do any more, holds it out to the visitor.
 *
 * The receipt is the way in. Clicked or pulled, the hand lets go of it, it
 * tears off along the bar, comes to the front and lies flat there while the
 * room behind it blurs. The page puts its links exactly over the print
 * (components/site/Receipt.tsx) and passes on what the hand does to the paper
 * (lib/receipt.ts). Closed, it goes back into the printer, and the arm takes
 * it again. Where everything stands is in contact.offer.ts.
 */

/** a strip of black glass */
const ONYX: Look = { as: 'ink', light: ['#262A28', '#262A28'], dark: ['#0A0C0B', '#0A0C0B'], plain: true, soft: 1, edge: 0.3, gloss: 0.9, ao: 0 };

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const Q = new THREE.Quaternion();
const R = new THREE.Quaternion();
const M = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
const grasp = (): Grasp => ({ at: new THREE.Vector3(), way: new THREE.Vector3(), side: new THREE.Vector3() });

export async function createContact(ctx: SceneContext): Promise<StageScene> {
  const s = new Contact(ctx);
  await s.build();
  return s;
}

class Contact extends Sculpture {
  readonly tall = 1.36;
  private sweet!: Kit;
  private tools!: Kit;
  private seal!: Seal;
  private berry!: Berry;
  private arm!: Arm;
  private cable!: Cable;
  private sugar!: THREE.ShaderMaterial;
  private printer!: THREE.Object3D;
  private slotAt!: [number, number, number];
  private paper!: Paper;
  /** what catches the pointer for it, wherever it is: in front it is drawn on a layer where nobody looks for it */
  private readonly catcher = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ visible: false }));
  private readonly prints: Print[] = [];
  private shade!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly led = { value: 0 };
  /** what the visitor started runs on when the scene's own motion is paused */
  private readonly mine = new Tasks();
  private readonly bend: Bend = { ...FLAT };
  private readonly hung: Hang = { out: REST, offer: 0, lean: 0, tip: 0, twist: 0 };

  /** how much of the receipt is out of the printer (m), whether it has come off, and how far the tear has run */
  private out = REST;
  private torn = false;
  private tear = 0;
  /** it is in the visitor's hand, or on its way there or back; 0 at home, 1 in front of everything */
  private held = false;
  private readonly open = new Spring(0, { frequency: 2.3, damping: 0.94 });
  private phase = 0;
  /** everything has happened once */
  private told = false;

  // the arm: how far it has come from its rest to the paper, how far its hand is drawn back from it, and its pads apart
  private go = 0;
  private back = BACK;
  private gap = IDLE;
  /** 1: the hand goes where the paper goes; 0: it waits where that will hang again */
  private follows = 0;
  /** it has hold of the paper, and how far it holds that out */
  private has = false;
  private readonly offer = new Spring(0, { frequency: 0.85, damping: 1 });
  private readonly q: Joints = [...START];
  private readonly live = grasp();
  private readonly waits = grasp();
  private readonly to = grasp();
  private readonly at = grasp();
  private readonly nominal = new Strip();
  /** how brightly the lamps of the helmet and the arm are lit, and where that is going */
  private glow = 0;
  private lit = 0;

  // while it hangs in the printer
  private readonly lean = new Spring(0, { frequency: 1.5, damping: 0.3 });
  private readonly tip = new Spring(1.5, { frequency: 2.1, damping: 0.3 });
  private readonly twist = new Spring(0, { frequency: 1.8, damping: 0.32 });
  private readonly pull = new THREE.Vector2();
  private touched = false;
  private printing = false;
  private readonly buzz = new Spring(0, { frequency: 16, damping: 0.12 });

  // while it is read
  private readonly shiftX = new Spring(0, { frequency: 3.4, damping: 0.42 });
  private readonly shiftY = new Spring(0, { frequency: 3.4, damping: 0.42 });
  private readonly rock = new Spring(0, { frequency: 2.8, damping: 0.36 });
  private readonly rollX = new Spring(0, { frequency: 3.1, damping: 0.3 });
  private readonly rollY = new Spring(0, { frequency: 3.1, damping: 0.3 });
  private readonly bow = new Spring(0, { frequency: 3.6, damping: 0.24 });
  private spotK = 0;
  private stamps = 0;
  private veiled = false;

  async build() {
    const [kit, sweet, tools, fonts] = await Promise.all([
      Kit.load(this.ctx, 'contact', { '@onyx': ONYX }, (k) => {
        // where the spoon went in the sugar has run into pieces
        const cracks = new Cracks();
        cracks.shatter(0.44, 0.1, 23);
        cracks.work();
        this.sugar = createSugar(crackTexture(cracks), SIZE);
        this.sugar.uniforms.uCrack.value = 1;
        k.get('crust').material = k.own(this.sugar);
        k.get('custard').material = k.own(createInkMaterial({ light: ['#EFDCA6', '#F3E3B6'], dark: ['#8F6C38', '#8F6C38'], from: 0.62, to: -0.3, soft: 0.9, pale: 0.7, edge: 0, gloss: 0.14, ao: 0.7, scale: 1.6, baked: true }));
        k.get('pr_led').material = k.own(createInkMaterial({ light: ['#1F8F5A', '#1F8F5A'], dark: ['#0D3D26', '#0D3D26'], soft: 0, edge: 0 }, { uTint: this.led, uTintColor: { value: new THREE.Color('#BDF0D4') } }));
      }),
      Kit.load(this.ctx, 'dessert', {}, (k) => ((this.seal = new Seal(k, SIZE)), (this.berry = new Berry(k)))),
      Kit.load(this.ctx, 'arm', {}, (k) => (this.arm = new Arm(k))),
      printFonts(),
    ]);
    this.use(kit);
    this.sweet = sweet;
    this.tools = tools;
    this.printer = kit.get('printer');
    this.printer.position.copy(PRINTER.at);
    this.printer.rotation.y = PRINTER.yaw;
    this.slotAt = this.printer.userData.slot as [number, number, number];

    const dish = kit.get('dish');
    dish.position.copy(DISH);
    dish.scale.setScalar(SIZE);
    this.seal.body.position.copy(SEAL.at);
    this.seal.body.rotation.y = SEAL.yaw;
    dish.add(this.seal.body);
    kit.get('spoon').rotation.set(-0.16, 0.35, -0.3);
    const { root } = this.berry;
    const lies = berryAt();
    root.position.copy(lies.at);
    root.quaternion.copy(lies.q);
    root.scale.setScalar(lies.size);
    this.berry.whole(false);
    tools.root.position.copy(ARM);
    this.art.add(root, tools.root);
    // the strawberry's shadow on the sugar
    V.set(0, 0.19, 0).applyQuaternion(lies.q).multiplyScalar(lies.size).add(lies.at).sub(DISH).divideScalar(SIZE);
    this.sugar.uniforms.uOver.value.set(V.x, V.z, 0.2, 0.8);

    this.cable = new Cable({ thick: 0.0115, length: 2.2, light: ['#7C827E', '#5C625E'], dark: ['#161917', '#151816'], floor: 0.0125 });
    kit.own(this.cable.material);
    this.art.add(this.cable.mesh);
    this.ctx.prepare(this.cable.mesh);

    this.print(fonts);
    this.handles();
    this.nominal.bend(hang({ out: REST, offer: 0, lean: 0, tip: 1.7, twist: 0 }, { ...FLAT }));
    holding(this.nominal, 0, this.live);
    this.ctx.veil(0);
    this.before();
    this.tick(0, this.motion);
  }

  private print(fonts: Awaited<ReturnType<typeof printFonts>>) {
    const { w, h } = RECEIPT;
    // as many dots as the open receipt can use on this screen
    const fine = Math.max(2, Math.min(3, Math.ceil((openAt(innerWidth, innerHeight).w / w) * Math.min(3, devicePixelRatio || 1) * 1.2)));
    const front = createPrint(w, h, fine);
    front.draw((g) => drawReceipt(g, w, h, fonts, new Date()));
    const back = createPrint(w, h, 1);
    back.draw((g) => drawBack(g, w, h, front.canvas));
    const stamp = createPrint(STAMP.w, STAMP.h, 3);
    stamp.draw((g) => drawStamp(g, STAMP.w, STAMP.h, fonts));
    this.prints.push(front, back, stamp);
    this.paper = new Paper({ front: front.texture, back: back.texture, stamp: stamp.texture });
    const { mesh } = this.paper;
    this.kit.own(mesh.material as THREE.ShaderMaterial);
    mesh.matrixAutoUpdate = false;
    this.catcher.geometry = mesh.geometry;
    this.catcher.matrixAutoUpdate = false;
    this.art.add(mesh, this.catcher);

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
  }

  private handles() {
    const hover = (on: boolean) => (this.touched = on);
    this.parts.push({
      meshes: [this.catcher],
      cursor: 'pointer',
      hover,
      click: () => this.take(),
      liftable: true,
      // it can be pulled off as well
      grab: (at: Hand) => {
        if (this.held) return null;
        const from = at.at.clone();
        return {
          move: (h) => {
            this.pull.set(h.at.x - from.x, h.at.y - from.y);
            if (this.pull.length() > 0.14 && !this.held) this.take();
          },
          release: () => this.pull.set(0, 0),
        };
      },
    });
    const same = { cursor: 'pointer', hover, click: () => this.take() };
    this.part(['hit_printer', 'pr_body', 'pr_lid', 'pr_glass', 'pr_key'], same);
    this.parts.push({ ...same, meshes: Arm.MESHES.map((n) => this.tools.get(n)) });
    this.parts.push({
      meshes: [this.seal.body, this.sweet.get('helm'), ...BERRY.map((n) => this.sweet.get(n))],
      cursor: 'pointer',
      rings: true,
      click: () => {
        if (this.reduced) return;
        // it has had enough, and it was very good
        this.seal.feel('proud');
        this.seal.tall.kick(-0.9);
        this.tasks.after('content', 1.9, () => this.seal.feel('happy'));
      },
    });
    this.actions.push({ id: 'receipt', label: 'Read the receipt', run: () => this.take() });
  }

  // -------------------------------------------------------------------------
  // the receipt
  // -------------------------------------------------------------------------

  /** off the printer and to the front */
  private take() {
    if (this.held && this.open.target === 1) return;
    this.pull.set(0, 0);
    if (!this.told) this.interrupt();
    this.printing = false;
    this.stamps = 0;
    this.paper.u.uStampK.value = 0;
    this.mine.clear();
    this.letGo();
    receipt.open();
    const again = this.held;
    this.held = true;
    if (this.reduced) {
      this.out = PH;
      this.tear = 0;
      this.off();
      this.open.snap(1);
      return;
    }
    if (again && this.torn) {
      // it hadn't quite gone home yet
      const low = this.out;
      this.mine.run('lift', 0.1, (u) => (this.out = lerp(low, PH, u)));
      this.off();
      return;
    }
    // the last bit of it comes out, and the tear runs across
    const from = this.out;
    this.buzz.kick(1.6);
    this.mine.run(
      'tear',
      0.13,
      (u) => {
        this.out = lerp(from, PH, easeOut(win(u, 0, 0.7)));
        this.paper.u.uTaken.value = u > 0.5 ? 1 : 0;
        this.tear = win(u, 0.45, 1);
      },
      () => this.off(),
    );
  }

  private off() {
    this.torn = true;
    this.paper.u.uTaken.value = 1;
    this.open.target = 1;
  }

  /** back where it came from */
  private putBack() {
    this.open.target = 0;
    if (this.mine.has('tear') || !this.torn) {
      // it hadn't come off yet
      const [out, tear] = [this.out, this.tear];
      this.paper.u.uTaken.value = 0;
      this.mine.stop('tear');
      this.mine.run('back', 0.16, (u) => ((this.out = lerp(out, REST, smooth(u))), (this.tear = tear * (1 - u))), () => this.landed());
    } else if (this.reduced) this.open.snap(0);
  }

  /** it is in the printer again, and the arm takes it once more */
  private landed() {
    this.held = this.torn = false;
    this.tear = 0;
    this.out = REST;
    this.tip.kick(-6);
    if (this.here) this.takeHold();
  }

  /** line by line, the way these machines do */
  private feed(from: number, dur: number) {
    const lines = Math.round((REST - from) / 0.0165);
    this.printing = true;
    this.out = from;
    this.tasks.run(
      'print',
      dur,
      (u) => {
        const f = u * lines;
        const i = Math.floor(f);
        this.out = lerp(from, REST, Math.min(1, (i + smooth(clamp01((f - i) * 1.5))) / lines));
      },
      () => {
        this.printing = false;
        this.tip.kick(-4);
      },
    );
  }

  // -------------------------------------------------------------------------
  // the hand
  // -------------------------------------------------------------------------

  /** the visitor takes it: the hand opens, draws back and waits there */
  private letGo() {
    this.has = false;
    this.lit = 0;
    this.offer.target = 0;
    const { go, back, gap, follows } = this;
    if (this.reduced) {
      Object.assign(this, { go: 1, back: BACK, gap: OPEN, follows: 0 });
      return;
    }
    this.mine.run('hand', 0.42, (u) => {
      this.gap = lerp(gap, OPEN, easeOut(win(u, 0, 0.45)));
      this.back = lerp(back, BACK, smooth(win(u, 0.12, 1)));
      this.follows = lerp(follows, 0, smooth(u));
    });
    // (it was still on its way)
    if (go < 1) this.mine.run('go', 0.3 + 0.7 * (1 - go), (u) => (this.go = lerp(go, 1, smooth(u))));
  }

  /** the paper hangs there again: it takes it as before */
  private takeHold() {
    if (this.reduced) return this.offered();
    const { go } = this;
    this.lit = 1;
    if (go < 1) this.mine.run('go', 0.3 + 0.7 * (1 - go), (u) => (this.go = lerp(go, 1, smooth(u))));
    this.mine.run(
      'hand',
      0.72,
      (u) => {
        this.follows = smooth(win(u, 0, 0.4));
        this.back = BACK * (1 - smooth(win(u, 0.1, 0.72)));
        this.gap = lerp(OPEN, SHUT, smooth(win(u, 0.7, 1)));
      },
      () => (this.has = true),
      go < 1 ? 0.6 : 0.12,
    );
    this.mine.after('rest', 1.8, () => (this.lit = 0));
  }

  /** it holds it out */
  private offered() {
    Object.assign(this, { go: 1, back: 0, gap: SHUT, follows: 1, has: true });
    this.offer.snap(1);
  }

  // -------------------------------------------------------------------------
  // a visit
  // -------------------------------------------------------------------------

  /** before anybody has been here: a bit of the receipt is out, the arm rests, and the seal has closed its eyes */
  private before() {
    this.out = REST * BEGUN;
    Object.assign(this, { go: 0, back: BACK, gap: IDLE, follows: 0, has: false });
    this.offer.snap(0);
    this.seal.rest('content');
  }

  /** after it */
  private finish() {
    this.tasks.clear();
    this.told = true;
    this.printing = false;
    this.lit = this.glow = 0;
    this.out = REST;
    this.offered();
    this.seal.rest('happy');
    this.seal.turn.snap(-0.05);
    this.seal.nextBlink = 2;
  }

  /** the visitor didn't wait for the end of it */
  private interrupt() {
    this.tasks.clear();
    this.told = true;
    this.seal.feel('happy');
    this.seal.turn.target = -0.05;
    this.seal.nod.target = 0;
  }

  protected begin(mode: EnterMode) {
    if (mode === 'still' || this.told) {
      this.finish();
      if (mode !== 'still') this.tip.kick(-3);
      return;
    }
    // the first time it is printed while the seal looks on, and then the arm holds it out
    const { tasks, seal } = this;
    this.before();
    seal.nextBlink = 3;
    tasks.after('sees', WHEN.prints, () => {
      this.feed(this.out, WHEN.printed - WHEN.prints);
      seal.feel('curious');
      seal.gaze.x = -0.9;
      seal.turn.target = -0.5;
      seal.nod.target = -0.03;
    });
    tasks.after('thinks', WHEN.thinks, () => {
      this.lit = 1;
      seal.feel('focused');
      seal.gaze.x = -0.5;
      seal.nod.target = -0.1;
    });
    tasks.run('go', WHEN.there - WHEN.goes, (u) => {
      this.go = u * u * u * (10 - 15 * u + 6 * u * u);
      this.gap = lerp(IDLE, OPEN, smooth(win(u, 0.35, 0.9)));
      this.follows = 1;
    }, undefined, WHEN.goes);
    tasks.run('near', WHEN.shuts - WHEN.there + 0.1, (u) => (this.back = BACK * (1 - smooth(u))), undefined, WHEN.there - 0.1);
    tasks.run('shuts', WHEN.has - WHEN.shuts, (u) => (this.gap = lerp(OPEN, SHUT, smooth(u))), () => (this.has = true), WHEN.shuts);
    tasks.after('offers', WHEN.offers + 0.45, () => {
      seal.feel('proud');
      seal.gaze.x = 0;
      seal.turn.target = 0.12;
      seal.nod.target = 0.02;
      seal.tall.kick(-0.5);
    });
    tasks.after('done', WHEN.done, () => {
      this.lit = 0;
      this.told = true;
    });
    tasks.after('happy', WHEN.done + 1, () => {
      seal.feel('happy');
      seal.turn.target = -0.05;
      seal.nod.target = 0;
      seal.nextBlink = 1.6;
    });
  }

  leave() {
    super.leave();
    receipt.close();
    this.mine.clear();
    this.touched = false;
    this.pull.set(0, 0);
    this.open.snap(0);
    this.paper.u.uTaken.value = 0;
    this.paper.mesh.layers.set(0);
    this.landed();
    this.tip.snap(1.5);
    // (what they didn't stay for has happened when they come back)
    this.finish();
    this.veil(0, false);
  }

  assemble(k: number) {
    super.assemble(k);
    this.sweet?.assemble(k);
    this.tools?.assemble(k);
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  protected tick(dt: number, m: Motion) {
    // what the visitor set going doesn't stop when the scene is paused
    const own = dt || 0.016;
    this.mine.update(own);
    // opened and closed by the page as well
    if (this.held && !receipt.now.open && (this.open.target === 1 || this.mine.has('tear'))) this.putBack();
    // while somebody reads, the room behind slows down
    const slow = dt * (1 - 0.8 * clamp01(this.open.value));
    this.seal.lid(slow, this.t, this.here && !this.reduced);
    this.seal.step(slow, this.t);

    this.buzz.step(own);
    if (this.printing && !this.reduced) this.buzz.kick((Math.random() - 0.5) * 1.2);
    this.printer.position.set(PRINTER.at.x + this.buzz.value * 0.003, PRINTER.at.y + Math.abs(this.buzz.value) * 0.002, PRINTER.at.z);
    this.led.value = this.printing ? (Math.sin(this.now * 38) > 0 ? 1 : 0) : 0.2;

    this.sway(own, dt, m);
    this.read(own);
    this.place(own);
    this.reachOut(own);
  }

  /** the paper that hangs in the printer: it sways a little, looks up when it is pointed at, and leans to the pointer */
  private sway(own: number, dt: number, m: Motion) {
    const p = this.ctx.pointer();
    let near = 0;
    let dx = 0;
    if (p && !this.held && !this.reduced) {
      this.toView(W.setFromMatrixPosition(this.paper.mesh.matrixWorld), V);
      dx = p.x - V.x;
      near = Math.exp(-(dx * dx) / 0.05 - (p.y - V.y - 0.1) ** 2 / 0.3);
    }
    // in the arm's hand it is quiet
    const free = this.has ? 0.22 : 1 - 0.7 * smooth(clamp01(1 - this.back / BACK)) * this.go;
    const breeze = Math.sin(this.t * 0.83) * 0.01;
    this.lean.target = (breeze - near * 0.04 + THREE.MathUtils.clamp(-m.az * 0.012, -0.3, 0.3)) * free - this.pull.y * 0.35;
    this.tip.target = this.touched && !this.reduced ? -2.4 * free : 1.7 + breeze * 6;
    this.twist.target = (near * THREE.MathUtils.clamp(dx * 2.2, -0.35, 0.35) + THREE.MathUtils.clamp(-m.ax * 0.014 - m.yawV * 0.05, -0.4, 0.4)) * free + this.pull.x * 1.6;
    // each line it prints gives the paper a push
    if (this.printing && dt > 0) this.tip.kick(Math.sin(this.now * 60) * 2.2);
    for (const q of [this.lean, this.tip, this.twist]) q.step(own);
    // it is held out, and a little further to somebody who reaches for it
    this.offer.target = this.has ? (this.touched && !this.reduced ? 1.3 : 1) : 0;
    this.offer.step(own);
  }

  /** the arm goes where its hand should be */
  private reachOut(own: number) {
    if (!this.torn) holding(this.paper.strip, this.back, this.live);
    holding(this.nominal, this.back, this.waits);
    between(this.waits, this.live, this.follows, this.to);
    pose(between(RELAXED, this.to, this.go, this.at, 0.05), this.q, this.q);
    this.arm.set(this.q, this.gap);
    this.glow = toward(this.glow, this.reduced ? 0 : this.lit, this.lit > this.glow ? 12 : 4, own);
    if (this.seal.lamp) this.seal.lamp.uniforms.uOn.value = this.glow;
    this.arm.lamp.uniforms.uOn.value = this.glow;
    // from the helmet the cable goes over the rim, falls behind the ramekin and the printer, and ends at the foot of the arm
    const { seal, arm, cable } = this;
    this.art.updateMatrixWorld();
    this.art.worldToLocal(seal.plug.getWorldPosition(cable.a));
    V.set(...(seal.plug.userData.out as [number, number, number])).transformDirection(seal.plug.parent!.matrixWorld);
    this.art.worldToLocal(seal.plug.getWorldPosition(cable.b).addScaledVector(V, 0.4));
    cable.b.x -= 0.2;
    cable.b.y -= 0.3;
    this.art.worldToLocal(arm.socket.getWorldPosition(cable.d));
    cable.c.copy(cable.d).add(V.set(0.7, 0.05, -0.7));
  }

  /** the paper in front: what the visitor's hand does to it */
  private read(own: number) {
    const still = this.reduced;
    // metres on the paper for a pixel of the hand
    const k = this.held ? PW / openAt(innerWidth, innerHeight).w : 0;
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
    if (!this.held) {
      this.veil(0, false);
      return;
    }
    this.open.step(own);
    if (this.open.value > 0.9) this.tear = 0;
    const { u } = this.paper;
    // the marker
    const spot = receipt.now.open && this.open.value > 0.9 ? SPOTS.find((x) => x.id === hand.spot) : undefined;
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
        // (between what was ordered and what it costs)
        u.uStampAt.value.set(250 + Math.sin(seed) * 2, 419 + Math.cos(seed) * 2, -0.11 + Math.sin(seed * 1.7) * 0.03);
        if (still) u.uStampK.value = 1;
        else
          this.mine.run('stamp', 0.13, (x) => (u.uStampK.value = easeIn(x)), () => {
            this.bow.kick(-9);
            this.rock.kick(0.35);
          });
      }
    }
    const v = clamp01(this.open.value);
    this.veil(smooth(win(v, 0.06, 0.94)), this.torn && (v > 0.015 || this.open.target === 1));
    if (this.torn && this.open.target === 0 && this.open.value < 0.02 && !this.mine.has('back')) {
      this.open.snap(0);
      u.uTaken.value = 0;
      this.mine.run('back', this.reduced ? 0.001 : 0.18, (x) => (this.out = lerp(PH, REST, smooth(x))), () => this.landed());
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

  /** where the receipt is now, and how it is bent there */
  private place(own: number) {
    const { paper, printer, open, hung } = this;
    const b = this.bend;
    const p = clamp01(open.value);
    const v = Math.abs(open.velocity);
    const flat = 1 - smooth(clamp01(p * 1.15));
    const at = new THREE.Vector3();
    const q = new THREE.Quaternion();

    // in the slot: its middle is where the curve puts it; on its way it flutters
    hung.out = this.out;
    hung.offer = this.offer.value;
    hung.lean = this.lean.value + this.tip.velocity * 0.0016;
    hung.tip = this.tip.value;
    hung.twist = this.twist.value;
    hang(hung, b);
    b.lean = lerp(Math.PI / 2, b.lean, flat);
    b.tip *= flat;
    b.twist *= flat;
    this.phase += own * 5 * v;
    b.wave = Math.min(2.6, v * 1.1) * (1 - p * 0.55);
    b.phase = this.phase;
    b.curl = b.curl * flat + this.bow.value * p;
    b.cup = b.cup * flat + 0.14 * p;
    b.rollX = this.rollX.value * p;
    b.rollY = this.rollY.value * p;
    paper.bend(b);
    at.set(0, this.slotAt[1] + paper.mid.y, this.slotAt[2] + paper.mid.z);
    q.setFromAxisAngle(X, paper.mid.pitch);
    if (this.tear) {
      // hanging on by one corner
      const a = -0.085 * this.tear;
      V.set(PW / 2, -PH / 2, 0);
      W.copy(V).applyAxisAngle(Z, a);
      at.add(V.sub(W).applyQuaternion(q));
      q.multiply(Q.setFromAxisAngle(Z, a));
    }
    at.applyQuaternion(printer.quaternion).add(printer.position);
    q.premultiply(printer.quaternion);

    // and on its way to the front
    if (p > 0) {
      const { art } = this;
      art.updateWorldMatrix(true, false);
      const size = art.matrixWorld.getMaxScaleOnAxis();
      const o = openAt(innerWidth, innerHeight);
      const e = this.ctx.camera.projectionMatrix.elements;
      const [vw, vh] = [innerWidth, innerHeight];
      // seen from the window: it goes straight to its place there while it grows evenly
      const from = this.toView(W.copy(at).applyMatrix4(art.matrixWorld), W);
      const near = (PW * size * (vh / 2) * e[5]) / o.w;
      const go = open.value;
      const toX = ((o.left + o.w / 2) / vw) * 2 - 1;
      const toY = 1 - ((o.top + o.h / 2 - hand.scroll) / vh) * 2;
      const up = Math.sin(p * Math.PI) * (1 - p) * 0.24;
      V.set(lerp(from.x, toX, go), lerp(from.y, toY, go) + up, 1 / lerp(1 / from.z, 1 / near, Math.pow(p, 1.25) + Math.max(0, go - 1)));
      V.x += ((this.shiftX.value / PW) * o.w * 2 * p) / vw;
      V.y += ((this.shiftY.value / PW) * o.w * 2 * p) / vh;
      this.fromView(V, at);
      at.applyMatrix4(M.copy(art.matrixWorld).invert());
      // facing the camera
      art.getWorldQuaternion(Q).invert();
      q.slerp(R.copy(this.ctx.camera.quaternion).premultiply(Q), smooth(p));
      q.multiply(Q.setFromAxisAngle(Z, this.rock.value * p - Math.sin(p * Math.PI) * 0.2 * (1 - p)));
    }
    const { mesh } = paper;
    mesh.matrix.compose(at, q, ONE);
    mesh.updateMatrixWorld(true);
    this.catcher.matrix.copy(mesh.matrix);
    this.catcher.updateMatrixWorld(true);
    const front = this.torn && (p > 0.015 || open.target === 1);
    mesh.layers.set(front ? FRONT : 0);
    paper.u.uLine.value = lerp(0.8, 0.12, p);
    this.shade.visible = front && p > 0.02;
    if (this.shade.visible) {
      V.set(0, -0.022, -0.03).applyQuaternion(q).add(at);
      this.shade.matrix.compose(V, q, ONE);
      this.shade.updateMatrixWorld(true);
      this.shade.material.uniforms.uK.value = 0.42 * smooth(p);
    }
  }

  shadows(pen: ShadowPen) {
    pen(PRINTER.at.x, PRINTER.at.z - 0.004, 0.33, 0.28, PRINTER.yaw, 0.95, 0.9);
    pen(DISH.x, DISH.z, 0.56 * SIZE, 0.56 * SIZE, 0, 0.95);
    pen(ARM.x, ARM.z, 0.135, 0.135, 0, 0.95);
  }

  dispose() {
    super.dispose();
    this.cable.dispose();
    this.sweet.dispose();
    this.tools.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
    this.catcher.material.dispose();
    this.paper.dispose();
    for (const p of this.prints) p.texture.dispose();
  }
}
