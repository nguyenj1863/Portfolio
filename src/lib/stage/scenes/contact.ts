import * as THREE from 'three';
import { INK, Kit, Sculpture, Tasks, type Look } from './kit';
import { AWAKE, DOZE, Seal } from './seal';
import { Tumbler, type CubeAt } from './tumbler';
import { FLAT, PH, PW, Paper, type Bend } from './contact.paper';
import { STAMP, drawBack, drawReceipt, drawStamp } from './contact.prints';
import { createInkMaterial } from '../stipple/ink';
import { createPrint, printFonts, type Print } from '../stipple/picture';
import { FRONT } from '../veil';
import { Spring } from '../../motion/spring';
import { clamp01, easeIn, easeOut, lerp, smooth, win } from './motion';
import { hand, receipt } from '@/lib/receipt';
import { RECEIPT, SPOTS, openAt } from '@/content/receipt';
import type { View } from '../camera';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Contact: a receipt printer, and what is left of the homepage's dessert. The
 * ramekin is nearly empty, the matcha nearly finished, and the seal has moved
 * over to the warm printer.
 *
 * The receipt is the way in. Clicked or pulled, it tears off along the bar,
 * comes to the front and lies flat there while the room behind it blurs. The
 * page puts its links exactly over the print (components/site/Receipt.tsx) and
 * passes on what the hand does to the paper (lib/receipt.ts). Closed, it goes
 * back into the printer.
 */

/** how much of it hangs out of the printer (m) */
const REST = PH - 0.088;
/** the ice that is left, and how high the matcha still stands */
const ICE: CubeAt[] = [
  [0.09, 0.07, 0.05, 0],
  [-0.1, 0.02, 0.05, 0],
  [0.03, -0.11, 0.06, 0],
];
const LEVEL = 0.2;
const GLASS = { x: -0.9, z: -0.36, s: 0.8 };
const SEAL = { x: 0.0, z: 0.43, s: 0.5, turn: 0.1 };
/** the spoon leans in the ramekin: where to (rad about it, 0: to the right), how steep, how large */
const SPOON = { way: 0.7, rise: 0.66, s: 0.7 };

/** what the oven did to its top is on whatever is left of it */
const CUSTARD = /* glsl */ `
uniform float uTop;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  // a few dark patches, none of them a stripe
  vec2 q = at.xz * 23.0;
  q += 0.9 * vec2(sin(q.y * 1.3 + 1.0), sin(q.x * 1.1 + 4.0));
  float burnt = 0.5 * sin(q.x + 0.6 * q.y) + 0.5 * sin(1.7 * q.y - 0.7 * q.x + 2.0);
  float top = smoothstep(uTop - 0.012, uTop - 0.004, at.y);
  hi = mix(hi, mix(vec3(0.53, 0.225, 0.052), vec3(0.24, 0.075, 0.016), smoothstep(-0.1, 0.9, burnt)), top);
  lo = mix(lo, vec3(0.05, 0.014, 0.004), top);
  gloss = mix(gloss, 0.7, top);
}
`;

const NIGHT: Look = { as: 'ink', ...INK.coal, light: ['#8E948F', '#6E746F'], dark: ['#202421', '#1D211F'], night: true, from: 1.2, to: 0.78, soft: 0.34, edge: 0.3, gloss: 0.3, ao: 0 };

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const Q = new THREE.Quaternion();
const R = new THREE.Quaternion();
const M = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

export async function createContact(ctx: SceneContext): Promise<StageScene> {
  const s = new Contact(ctx, 0);
  await s.build();
  return s;
}

class Contact extends Sculpture {
  private sweet!: Kit;
  private seal!: Seal;
  private glass!: Tumbler;
  private printer!: THREE.Object3D;
  private readonly home = new THREE.Vector3();
  private slotAt!: [number, number, number];
  private paper!: Paper;
  private readonly prints: Print[] = [];
  private shade!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly lamp = { value: 0 };
  /** what the visitor started runs on when the scene's own motion is paused */
  private readonly mine = new Tasks();
  private readonly bend: Bend = { ...FLAT };

  /** how much of the receipt is out of the printer (m), whether it has come off, and how far the tear has run */
  private out = REST;
  private torn = false;
  private tear = 0;
  /** it is in the visitor's hand, or on its way there or back; 0 at home, 1 in front of everything */
  private held = false;
  private readonly open = new Spring(0, { frequency: 2.3, damping: 0.94 });
  private phase = 0;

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

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.42, el: 21 } : { top: 1.46, el: 20.5 };
  }

  async build() {
    const top = { value: 0 };
    const [kit, sweet, glass, fonts] = await Promise.all([
      Kit.load(this.ctx, 'contact', { '@night': NIGHT }, (k) => {
        top.value = k.get('custard').userData.top as number;
        k.get('custard').material = k.own(createInkMaterial({ light: ['#EFDCA6', '#F3E3B6'], dark: ['#8A6630', '#8F6C38'], from: 0.52, to: -0.05, soft: 0.5, edge: 0.15, gloss: 0.12, baked: true, paint: CUSTARD, uniforms: { uTop: top } }));
        k.get('pr_led').material = k.own(createInkMaterial({ light: ['#3ddc8a', '#2fd07c'], dark: ['#0b3d23', '#0b3d23'], soft: 0, edge: 0 }, { uTint: this.lamp, uTintColor: { value: new THREE.Color('#baffd9') } }));
      }),
      Kit.load(this.ctx, 'dessert', {}, (k) => (this.seal = new Seal(k))),
      Tumbler.load(this.ctx, ICE, 0.72),
      printFonts(),
    ]);
    this.use(kit);
    this.sweet = sweet;
    this.glass = glass;
    this.printer = kit.get('printer');
    this.home.copy(this.printer.position);
    this.slotAt = this.printer.userData.slot as [number, number, number];

    glass.group.position.set(GLASS.x, 0, GLASS.z);
    glass.group.scale.setScalar(GLASS.s);
    glass.kit.get('straw').visible = false;
    glass.level = LEVEL;
    glass.drink.u.uTea.value = 0.8;

    // from the homepage: the seal, and the spoon
    const cream = this.seal.body;
    cream.position.set(SEAL.x, 0.004, SEAL.z);
    cream.rotation.y = SEAL.turn;
    cream.scale.setScalar(SEAL.s);
    sweet.scaled(SEAL.s);
    this.art.add(glass.group, cream, this.laySpoon());

    this.print(fonts);
    this.handles();
    this.ctx.veil(0);
    glass.settle();
    this.tick(0, this.motion);
  }

  /** its bowl on the bottom of the ramekin, its handle over the rim */
  private laySpoon() {
    const spoon = this.sweet.get('spoon');
    const dish = this.kit.get('dish');
    const { r, h, floor } = dish.userData as { r: number; h: number; floor: number };
    const { way, rise, s } = SPOON;
    const along = V.set(Math.cos(way) * Math.cos(rise), Math.sin(rise), -Math.sin(way) * Math.cos(rise));
    const side = W.crossVectors(along, new THREE.Vector3(0, 1, 0)).normalize();
    M.makeBasis(along, new THREE.Vector3().crossVectors(side, along), side);
    spoon.quaternion.setFromRotationMatrix(M);
    spoon.scale.setScalar(s);
    // the model's middle is 0.43 behind the tip of its bowl; the handle lies on the rim
    const low = floor + 0.02;
    const inward = (h - low) / Math.tan(rise);
    const tip = r * 0.93 - inward;
    spoon.position.set(Math.cos(way) * tip, low, -Math.sin(way) * tip).addScaledVector(along, 0.43 * s).add(dish.position);
    (spoon.material as THREE.ShaderMaterial).uniforms.uUnit.value = s;
    return spoon;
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
    this.art.add(mesh);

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
      meshes: [this.paper.mesh],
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
    this.part(['hit_printer', 'pr_body', 'pr_lid', 'pr_key'], { cursor: 'pointer', hover, click: () => this.take() });
    this.parts.push({
      meshes: [this.seal.body],
      cursor: 'pointer',
      click: () => {
        this.seal.want = AWAKE;
        this.seal.tall.kick(-0.9);
        this.seal.blink();
        this.tasks.after('doze', 2.2, () => (this.seal.want = DOZE));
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
    this.tasks.stop('print');
    this.printing = false;
    this.stamps = 0;
    this.paper.u.uStampK.value = 0;
    this.mine.clear();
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

  /** it is in the printer again */
  private landed() {
    this.held = this.torn = false;
    this.tear = 0;
    this.out = REST;
    this.tip.kick(-6);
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
  // a visit
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.seal.rest();
    if (mode === 'still' || mode === 'again') {
      this.out = REST;
      if (mode === 'again') this.tip.kick(-5);
      return;
    }
    // the first time it is printed while the seal looks on
    this.out = REST * 0.42;
    this.seal.want = AWAKE;
    this.seal.nextBlink = 3;
    this.tasks.after('start', 0.3, () => {
      this.feed(REST * 0.42, 1.15);
      this.seal.turn.target = 0.55;
      this.seal.nod.target = -0.24;
    });
    this.tasks.after('look', 1.9, () => this.seal.blink());
    this.tasks.after('back', 2.5, () => {
      this.seal.turn.target = this.seal.nod.target = 0;
    });
    this.tasks.after('doze', 4.2, () => (this.seal.want = DOZE));
  }

  leave() {
    super.leave();
    receipt.close();
    this.tasks.clear();
    this.mine.clear();
    this.printing = this.touched = false;
    this.pull.set(0, 0);
    this.open.snap(0);
    this.paper.u.uTaken.value = 0;
    this.paper.mesh.layers.set(0);
    this.landed();
    this.tip.snap(1.5);
    this.seal.rest();
    this.veil(0, false);
  }

  assemble(k: number) {
    super.assemble(k);
    this.sweet?.assemble(k);
    this.glass?.kit.assemble(k);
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
    this.glass.step(slow, this.reduced ? 0 : this.t, this.now, m, this.reduced ? 0 : 1);
    this.seal.lid(slow, this.t, this.here && !this.reduced);
    this.seal.step(slow, this.t, this.reduced ? 0 : 1);

    this.buzz.step(own);
    if (this.printing && !this.reduced) this.buzz.kick((Math.random() - 0.5) * 1.4);
    this.printer.position.set(this.home.x + this.buzz.value * 0.0035, this.home.y + Math.abs(this.buzz.value) * 0.0025, this.home.z);
    this.lamp.value = this.printing ? (Math.sin(this.now * 38) > 0 ? 1 : 0) : 0.35;

    this.hang(own, dt, m);
    this.read(own);
    this.place(own);
  }

  /** the paper that hangs in the printer: it sways a little, looks up when it is pointed at, and leans to the pointer */
  private hang(own: number, dt: number, m: Motion) {
    const p = this.ctx.pointer();
    let near = 0;
    let dx = 0;
    if (p && !this.held && !this.reduced) {
      this.toView(W.setFromMatrixPosition(this.paper.mesh.matrixWorld), V);
      dx = p.x - V.x;
      near = Math.exp(-(dx * dx) / 0.05 - (p.y - V.y - 0.1) ** 2 / 0.3);
    }
    const breeze = this.reduced ? 0 : Math.sin(this.t * 0.83) * 0.01;
    this.lean.target = breeze - near * 0.04 + THREE.MathUtils.clamp(-m.az * 0.012, -0.3, 0.3) - this.pull.y * 0.35;
    this.tip.target = this.touched && !this.reduced ? -2.4 : 1.7 + breeze * 6;
    this.twist.target = near * THREE.MathUtils.clamp(dx * 2.2, -0.35, 0.35) + THREE.MathUtils.clamp(-m.ax * 0.014 - m.yawV * 0.05, -0.4, 0.4) + this.pull.x * 1.6;
    // each line it prints gives the paper a push
    if (this.printing && dt > 0) this.tip.kick(Math.sin(this.now * 60) * 2.2);
    for (const q of [this.lean, this.tip, this.twist]) q.step(own);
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
        u.uStampAt.value.set(200 + Math.sin(seed) * 8, 418 + Math.cos(seed) * 5, -0.13 + Math.sin(seed * 1.7) * 0.05);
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
    const { paper, printer, open } = this;
    const b = this.bend;
    const p = clamp01(open.value);
    const v = Math.abs(open.velocity);
    const flat = 1 - smooth(clamp01(p * 1.15));
    const at = new THREE.Vector3();
    const q = new THREE.Quaternion();

    // in the slot: its middle is where the curve puts it; on its way it flutters
    Object.assign(b, FLAT);
    b.from = Math.max(0, PH - this.out);
    b.lean = lerp(Math.PI / 2 - 0.13 + (this.lean.value + this.tip.velocity * 0.0016) * (0.3 + 0.7 * clamp01(this.out / PH)), Math.PI / 2, 1 - flat);
    b.tip = this.tip.value * flat;
    b.twist = this.twist.value * flat;
    this.phase += own * 5 * v;
    b.wave = Math.min(2.6, v * 1.1) * (1 - p * 0.55);
    b.phase = this.phase;
    b.curl = (0.62 + this.lean.value * 1.6) * flat + this.bow.value * p;
    b.cup = 0.9 * flat + 0.14 * p;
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
    pen(this.home.x, this.home.z, 0.43, 0.39, (-18 * Math.PI) / 180, 0.85, 0.9);
    const dish = this.kit.get('dish').position;
    pen(dish.x, dish.z, 0.32, 0.32, 0, 0.85);
    pen(GLASS.x, GLASS.z, 0.22, 0.22, 0, 0.75);
    pen(SEAL.x, SEAL.z, 0.19, 0.17, 0, 0.6);
  }

  dispose() {
    super.dispose();
    this.sweet.dispose();
    this.glass.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
    this.paper.dispose();
    for (const p of this.prints) p.texture.dispose();
  }
}
