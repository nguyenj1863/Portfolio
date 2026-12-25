import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createPaperMaterial } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, smooth } from './motion';
import { PAGE, PASSAGES, SLIP, drawPage, drawSlip } from './karbon.page';
import { createLens, createMarks, createPage, type Cast, type Marks } from './karbon.lens';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Karbon Digital: a scanned page under an oversized magnifying glass.
 *
 * The glass leans on the page with the end of its handle on the platform, and
 * slides and swings as it is moved. When it passes something that answers a
 * question, the marker runs over it, a line leads to the edge of the page, and
 * the slip with the answer comes out there, level with its source.
 */

// the page (build_karbon.py has the same numbers)
const W = 0.98;
const H = 1.268;
const LEAN = (12 * Math.PI) / 180;
const FLAT = 0.03;
const ARC = 0.1;
const FOOT = FLAT + ARC * (Math.PI / 2 - LEAN);
const AT = new THREE.Vector3(-0.16, 0, -0.12);
const STACK = { x: -0.92, z: -0.06 };
/** the whole of it against its model */
const SIZE = 1.2;
const RIM = 0.285;
/** from the middle of the lens to the end of the handle, and how thick that is */
const LONG = 0.97;
const THICK = 0.047;
/** how far the lens is from the page, and where on the platform its handle ends (z) */
const OFF = 0.115;
const END_Z = 0.2;
/** how far across and up the page its middle can go (from the middle of the page, and from where it stands up) */
const REACH = { x: 0.4, low: 0.215, high: 0.83 };
/** how near the middle of the lens has to come to something (m), and stay (s), before it is found */
const NEAR = 0.15;
const STAY = 0.09;
/** where the slip begins when it is out and when it is not (on the page, from its middle), and how much further it can go to stay clear of the lens */
const SLIP_OUT = W / 2 - 0.165;
const SLIP_IN = W / 2 - 0.69;
const FURTHER = 0.13;
/** how it follows a hand, and how it goes by itself */
const HELD = { frequency: 7, damping: 0.95 };
const FREE = { frequency: 1.5, damping: 0.9 };

const V = new THREE.Vector3();
const D = new THREE.Vector3();
const N = new THREE.Vector3();
const S = new THREE.Vector3();
const M = new THREE.Matrix4();
/** the page's own directions: out of it, and up along it */
const OUT = new THREE.Vector3(0, Math.sin(LEAN), Math.cos(LEAN));
const UP = new THREE.Vector3(0, Math.cos(LEAN), -Math.sin(LEAN));

/** a place in the print's units, on the page (m from its middle, m from where it stands up) */
const onPage = (x: number, y: number): [number, number] => [(x / PAGE.w - 0.5) * W, (1 - y / PAGE.h) * H - FOOT];
const LOOK = PASSAGES.map((p) => {
  const [x, y] = onPage(...p.look);
  return { x, y: Math.max(REACH.low, y), true: y };
});
/** the height of each on the page: the slip comes out level with it */
const LEVEL = PASSAGES.map((p) => onPage(0, (p.box[1] + p.box[3]) / 2)[1]);

export async function createKarbon(ctx: SceneContext): Promise<StageScene> {
  const s = new Karbon(ctx);
  await s.build();
  return s;
}

class Karbon extends Sculpture {
  private fonts!: Fonts;
  /** the page's frame: x across, y up along it, z out of it; its origin is where the page stands up */
  private readonly page = new THREE.Group();
  private readonly glass = new THREE.Group();
  private readonly all = new THREE.Group();
  private lens!: THREE.ShaderMaterial;
  private marks!: Marks;
  private readonly cast: Cast = { uAt: { value: new THREE.Vector4() }, uCast: { value: 1 } };
  private slipPrint!: Print;
  /** the middle of the lens on the page, and the end of its handle along the platform */
  private readonly x = new Spring(LOOK[0].x, FREE);
  private readonly y = new Spring(LOOK[0].y, FREE);
  private readonly swing = new Spring(0, { frequency: 2.3, damping: 0.42 });
  private held = false;
  private hovered = false;
  private lift = 0;
  /** what has been found, and how far its slip is out (1) */
  private found = -1;
  private out = 0;
  private further = 0;
  /** what the lens is over, and for how long */
  private over = -1;
  private stayed = 0;
  /** the visitor has moved the glass themselves */
  private touched = false;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.46, el: 13 } : { top: 1.5, el: 11 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'karbon'), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    const size = { w: W, h: H, foot: FOOT, rim: RIM };
    const text = createPrint(PAGE.w, PAGE.h, this.ctx.compact() ? 1 : 1.35);
    text.draw((g) => drawPage(g, fonts));
    text.texture.colorSpace = THREE.NoColorSpace;
    this.marks = createMarks(PASSAGES, PAGE);
    kit.get('page').material = kit.own(createPage(text.texture, this.marks, this.cast, size));

    this.page.position.set(AT.x, ARC * (1 - Math.sin(LEAN)), AT.z);
    this.page.rotation.x = -LEAN;
    this.lens = createLens(text.texture, this.marks, { ...size, rim: RIM - 0.008 });
    for (const n of ['lens', 'back']) kit.get(n).material = this.lens;
    kit.own(this.lens);
    kit.get('lens').renderOrder = 6;
    kit.get('back').renderOrder = 5;
    for (const n of ['rim', 'lens', 'back', 'grip', 'cap']) this.glass.add(kit.get(n));

    this.slipPrint = createPrint(SLIP.w, SLIP.h, 1.6);
    const slip = kit.get('slip');
    slip.material = kit.own(createPaperMaterial(this.slipPrint.texture));
    this.page.add(slip);
    kit.line('page', 0.9);
    kit.line('slip', 0.9);
    this.all.add(kit.root, this.page, this.glass);
    this.all.scale.setScalar(SIZE);
    kit.scaled(SIZE);
    this.art.add(this.all);

    this.part(['rim', 'lens', 'grip', 'cap'], {
      cursor: 'grab',
      liftable: true,
      hover: (on) => (this.hovered = on),
      grab: (hand) => {
        this.held = this.touched = true;
        this.tasks.stop('tour');
        const from = hand.at.clone();
        const x0 = this.x.value;
        const y0 = this.y.value;
        return {
          move: (h) => {
            V.copy(h.at).sub(from).divideScalar(SIZE);
            this.aim(x0 + V.x, y0 + V.dot(UP) / Math.max(0.5, UP.y));
          },
          release: () => (this.held = false),
        };
      },
    });
    // a press on the page brings the glass there
    this.part('page', {
      cursor: 'pointer',
      click: (at) => {
        this.touched = true;
        V.copy(at).divideScalar(SIZE).sub(this.page.position);
        this.aim(V.x, V.dot(UP));
      },
    });
    PASSAGES.forEach((p, i) =>
      this.actions.push({
        id: p.id,
        label: { table: 'Read the table', figure: 'Read the figure', finding: 'Read the findings' }[p.id],
        run: () => {
          this.touched = true;
          this.aim(LOOK[i].x, LOOK[i].y);
          if (this.reduced) this.settle(i);
          // what lies under the lens already isn't found a second time
          if (this.found === i) this.tell(i);
        },
      }),
    );
    this.settle(0);
  }

  /** where the middle of the lens should go; it stays on the page */
  private aim(x: number, y: number) {
    this.x.target = THREE.MathUtils.clamp(x, -REACH.x, REACH.x);
    this.y.target = THREE.MathUtils.clamp(y, REACH.low, REACH.high);
  }

  /** the lens over something, with its answer beside it */
  private settle(i: number) {
    this.tasks.clear();
    this.x.snap(LOOK[i].x);
    this.y.snap(LOOK[i].y);
    this.x.target = LOOK[i].x;
    this.y.target = LOOK[i].y;
    this.swing.snap(0);
    PASSAGES.forEach((_, j) => (this.marks.uMark.value[j] = this.marks.uLink.value[j] = j === i ? 1 : 0));
    this.found = i;
    this.print(i);
    this.out = 1;
    this.pose();
  }

  private print(i: number) {
    this.slipPrint.draw((g) => drawSlip(g, PASSAGES[i], this.fonts));
  }

  /** something under the lens answers a question */
  private find(i: number) {
    if (i === this.found) return;
    const { uMark, uLink } = this.marks;
    const was = this.found;
    this.found = i;
    this.tasks.stop('mark');
    this.tasks.stop('slip');
    const from = { mark: uMark.value.slice(), link: uLink.value.slice(), out: this.out };
    // the last one goes, and its slip with it
    this.tasks.run('gone', 0.2, (u) => {
      for (let j = 0; j < PASSAGES.length; j++) {
        if (j === this.found) continue;
        uLink.value[j] = from.link[j] * (1 - u);
        uMark.value[j] = u < 1 ? from.mark[j] : 0;
      }
      this.out = from.out * (1 - inOut(u));
    });
    this.tasks.run('mark', 0.34, (u) => (uMark.value[i] = Math.max(from.mark[i], easeOut(u))), undefined, was < 0 ? 0 : 0.06);
    this.tasks.run(
      'slip',
      0.62,
      (u) => {
        if (this.out < 0.02 && u < 0.1) this.level = LEVEL[i];
        uLink.value[i] = smooth(clamp01(u / 0.38));
        this.out = u < 0.3 ? 0 : easeOut((u - 0.3) / 0.7);
      },
      undefined,
      0.24,
    );
    this.tasks.after('print', 0.21, () => {
      this.level = LEVEL[i];
      this.print(i);
    });
    this.tell(i);
  }
  private level = LEVEL[0];

  private tell(i: number) {
    const p = PASSAGES[i];
    this.ctx.say(`${p.ask} ${p.answer}. ${p.from}.`);
  }

  protected begin(mode: EnterMode) {
    this.settle(0);
    if (mode !== 'first') return;
    // it comes across the page once, by itself
    this.marks.uMark.value.fill(0);
    this.marks.uLink.value.fill(0);
    this.found = -1;
    this.out = 0;
    this.x.snap(REACH.x);
    this.y.snap(REACH.low + 0.12);
    this.aim(REACH.x, REACH.low + 0.12);
    this.tasks.after('tour', 0.3, () => this.aim(LOOK[0].x, LOOK[0].y));
  }

  protected tick(dt: number, _m: Motion) {
    this.x.config = this.y.config = this.held ? HELD : FREE;
    this.x.step(dt);
    this.y.step(dt);
    // the handle comes after
    this.swing.target = THREE.MathUtils.clamp(-this.x.velocity * 0.09, -0.16, 0.16);
    this.swing.step(dt);
    this.lift = toward(this.lift, this.held ? 1 : this.hovered ? 0.45 : 0, 12, dt);
    this.look(dt);
    // the lens never lies on the answer
    const dy = this.y.value - this.level;
    const edge = Math.abs(dy) < RIM + 0.06 ? this.x.value + Math.sqrt(Math.max(0, (RIM + 0.03) ** 2 - dy * dy)) - 0.17 : -1;
    this.further = toward(this.further, THREE.MathUtils.clamp(edge - SLIP_OUT, 0, FURTHER), 9, dt);
    this.pose();
  }

  /** is there anything under the lens? */
  private look(dt: number) {
    if (!this.here || this.tasks.has('tour')) return;
    let best = -1;
    let near = NEAR;
    LOOK.forEach((p, i) => {
      const d = Math.hypot((this.x.value - p.x) * 0.8, this.y.value - p.y);
      if (d < near) {
        near = d;
        best = i;
      }
    });
    this.stayed = best === this.over ? this.stayed + dt : 0;
    this.over = best;
    if (best >= 0 && this.stayed >= STAY) this.find(best);
  }

  private pose() {
    const x = this.x.value;
    const y = this.y.value;
    // the middle of the lens in front of the page, and the end of the handle on the platform
    V.copy(this.page.position).addScaledVector(UP, y).addScaledVector(OUT, OFF + this.lift * 0.045);
    V.x += x;
    const ey = THICK + this.lift * 0.03;
    const ez = END_Z;
    const dy = ey - V.y;
    const dz = ez - V.z;
    const dx = Math.sqrt(Math.max((LONG * 0.24) ** 2, LONG * LONG - dy * dy - dz * dz));
    D.set(dx, dy, dz).normalize();
    // it swings about the lens as it is moved
    const a = this.swing.value;
    D.set(D.x * Math.cos(a) - D.y * Math.sin(a), D.x * Math.sin(a) + D.y * Math.cos(a), D.z).normalize();
    N.copy(OUT).addScaledVector(D, -OUT.dot(D)).normalize();
    S.crossVectors(N, D);
    this.glass.position.copy(V);
    this.glass.quaternion.setFromRotationMatrix(M.makeBasis(D, S, N));

    // its shadow on the page: the light comes from the upper left
    const gap = OFF + this.lift * 0.045;
    const at = this.cast.uAt.value;
    const sx = x + gap * 0.62;
    const sy = y - gap * 0.66;
    at.set(sx, sy, sx + D.x * LONG, sy + D.dot(UP) * LONG);
    this.cast.uCast.value = 1 - this.lift * 0.3;

    const slip = this.kit.get('slip');
    slip.visible = this.out > 0.01;
    slip.position.set(lerp(SLIP_IN, SLIP_OUT + this.further, this.out), this.level, -0.11);
    slip.rotation.z = -0.012 * (1 - this.out);

    this.page.updateWorldMatrix(true, false);
    (this.lens.uniforms.uPage.value as THREE.Matrix4).copy(this.page.matrixWorld).invert();
  }

  shadows(pen: ShadowPen) {
    const k = SIZE;
    pen(AT.x * k, (AT.z + 0.03) * k, (W / 2 + 0.02) * k, 0.12 * k, 0, 0.85, 1);
    pen(STACK.x * k, STACK.z * k, 0.235 * k, 0.3 * k, -0.25, 0.9, 1);
    const e = this.glass.position;
    const end = V.set(1, 0, 0).applyQuaternion(this.glass.quaternion).multiplyScalar(LONG - 0.06).add(e);
    pen((end.x - 0.05) * k, end.z * k, 0.15 * k, 0.055 * k, 0, 0.8 * (1 - this.lift * 0.4));
  }
}
