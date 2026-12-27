import * as THREE from 'three';
import { FEATURED, SHEET } from '@/content/albums';
import { shelf } from '../../shelf';
import { Spring } from '../../motion/spring';
import { INK, Kit, type Look } from './kit';
import { createPicture, createPrint, loadPicture, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createSleeve, sleeveGeometry } from '../stipple/sleeve';
import { CRATE, S, STAND, THICK, Way, inCrate, inFront } from './music.flight.ts';
import { clamp01, inOut } from './motion';
import { createDisc, type Disc } from './music.disc';
import { drawBack, drawMark } from './music.prints';
import { solid, type Exhibit } from './shelf';
import type { EnterMode, Hand, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, music: eight records in a crate, one of them out.
 *
 * In the crate each sleeve is a step higher than the one before it, so every
 * cover shows. The one under the pointer comes up a little. The one that is
 * picked comes out: first the one in front slips its record back in and goes
 * home, then this one is lifted out sideways, stands in front, and its record
 * rolls half out. Only ever one of them is on its way (music.flight.ts).
 *
 * Which one it is, the page's words and the stage agree on (lib/shelf.ts).
 */

const N = FEATURED.length;
/** a record's radius and its label's */
const DISC = 0.462;
const LABEL = 0.156;
/** how far the record is out of its sleeve: usually, under the pointer, and pulled out (m) */
const PEEK = 0.31;
const NUDGE = 0.045;
const PULLED = 0.6;
/** how far a sleeve comes up under the pointer (m) */
const UP = 0.23;
/** the way out and home (s) */
const OUT = 0.66;
const BACK = 0.42;

/** drawn like planed wood: the grain runs along each board */
const GRAIN = /* glsl */ `
float gr1(float x) { return fract(sin(x * 91.17) * 43758.5453); }
float gr(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(gr1(i), gr1(i + 1.0), f); }
uniform float uUnit;
void paint(vec3 rest, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec3 at = rest / uUnit;
  vec3 face = abs(cross(dFdx(at), dFdy(at)));
  float along = face.z > face.x ? at.x : at.z;
  float board = floor(at.y / 0.1925) * 3.0 + (face.z > face.x ? 1.0 : 2.0) * 7.0 + sign(face.z > face.x ? at.z : at.x) * 2.3;
  // lines that wander a little, and part round a knot
  float knot = (at.y - (floor(at.y / 0.1925) + 0.35 + 0.3 * gr1(board)) * 0.1925) / 0.03;
  float near = exp(-pow((along - (gr1(board + 4.0) - 0.5) * 0.7) / 0.075, 2.0) - knot * knot);
  float f = (at.y + 0.02 * (gr(along * 2.1 + board * 5.0) - 0.5) + near * 0.03 * sign(knot)) * 70.0;
  float w = fwidth(f);
  float id = floor(f);
  float there = gr(along * (3.0 + 4.0 * gr1(id + board)) + id * 17.0);
  float d = abs(fract(f) - 0.5 - 0.36 * (gr1(id * 3.0 + board) - 0.5));
  float wide = 0.03 + 0.12 * smoothstep(0.4, 0.95, there);
  float line = (1.0 - smoothstep(wide - w * 0.6, wide + w * 0.6, d)) * smoothstep(0.34, 0.5, there);
  hi = mix(hi, lo, line * 0.62 * step(face.y, max(face.x, face.z)));
}
`;
const WOOD: Look = { as: 'ink', ...INK.shell, from: 0.56, to: 0.04, soft: 0.3, edge: 0.3, ao: 0.8, paint: GRAIN };

const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();

interface Sleeve {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  up: Spring;
}

/** the crate, the covers and the fonts for what is printed on them */
export async function loadRecords(ctx: SceneContext, size: number) {
  const [kit, sheet, fonts] = await Promise.all([Kit.load(ctx, 'music', { '@wood': WOOD }), loadPicture(SHEET.url), printFonts()]);
  return new Records(ctx, kit, sheet, fonts, size);
}

export class Records implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  /** the crate, what stands in it, the one in front with its record, and the gap between them, which nobody means */
  readonly body = [
    solid(new THREE.BoxGeometry(CRATE.w, 1.44, CRATE.d), CRATE.x, 0.72, CRATE.z).rotateY(CRATE.yaw),
    solid(new THREE.BoxGeometry(S + PEEK, S + 0.06, 0.24), STAND.x + PEEK / 2, S / 2, STAND.z - 0.06).rotateY(STAND.yaw),
    solid(new THREE.BoxGeometry(0.62, 0.8, 0.12), (CRATE.x + STAND.x) / 2, 0.4, (CRATE.z + STAND.z) / 2),
  ];
  private readonly sleeves: Sleeve[] = [];
  private readonly disc: Disc;
  private readonly backs: Print;
  private readonly mark: Print;
  /** the one in front, or on its way there or home */
  private one = shelf.now;
  private way = new Way(shelf.now);
  /** where it is on that way in time, 0..1, and how fast it goes on */
  private u = 1;
  /** it rocks a little when it is put down */
  private readonly rock = new Spring(0, { frequency: 2.7, damping: 0.34 });
  /** how far the record is out of the sleeve in front */
  private readonly slide = new Spring(PEEK, { frequency: 2.1, damping: 0.8 });
  private pulled = false;
  private pulling = false;
  private near = false;
  /** the sleeve under the pointer; -1: none */
  private over = -1;
  private wait = 0;

  constructor(
    private readonly ctx: SceneContext,
    private readonly kit: Kit,
    private readonly sheet: THREE.Texture,
    fonts: Fonts,
    /** how large all of this stands on the plate */
    private readonly size: number,
  ) {
    this.group.add(kit.root);
    const { cols, rows } = SHEET;
    const px = 320;
    this.backs = createPrint(cols * px, rows * px);
    const cells = FEATURED.map((a) => [a.slot % cols, Math.floor(a.slot / cols)]);
    this.backs.draw((g) =>
      FEATURED.forEach((a, i) => {
        g.save();
        g.translate(cells[i][0] * px, cells[i][1] * px);
        g.scale(px / 640, px / 640);
        drawBack(g, a, fonts);
        g.restore();
      }),
    );
    const board = sleeveGeometry(S, THICK);
    const plane = new THREE.PlaneGeometry(S, S);
    FEATURED.forEach((a, i) => {
      const [x, y] = cells[i];
      const mat = createSleeve(sheet, this.backs.texture, new THREE.Vector4(x / cols, 1 - (y + 1) / rows, 1 / cols, 1 / rows), a.edge);
      const mesh = new THREE.Mesh(board, mat);
      this.sleeves.push({ mesh, mat, up: new Spring(0, { frequency: 2.6, damping: 0.78 }) });
      this.group.add(mesh);
      kit.own(mat);
      // what the pointer finds stays where the sleeve stands at rest: a cover that rises never slips from under it
      const stand = new THREE.Mesh(plane, UNSEEN);
      inCrate(i, 0, stand.position, stand.quaternion);
      this.group.add(stand);
      this.parts.push({
        meshes: [stand],
        cursor: 'pointer',
        hover: (on) => (this.over = on ? i : this.over === i ? -1 : this.over),
        click: () => shelf.take(this.behind(i)),
      });
    });

    this.disc = createDisc(DISC, LABEL, fonts);
    for (const m of this.disc.materials) kit.own(m);
    const front = new THREE.Mesh(plane, UNSEEN);
    inFront(0, front.position, front.quaternion);
    const record = new THREE.Mesh(new THREE.CircleGeometry(DISC, 32), UNSEEN);
    this.disc.group.add(record);
    this.group.add(front);
    const hover = (on: boolean) => (this.near = on);
    this.parts.push({ meshes: [front], cursor: 'pointer', hover, click: () => this.pull() }, { meshes: [record], cursor: 'grab', hover, click: () => this.pull(), grab: (h) => this.grab(h), liftable: true });

    this.mark = createPrint(680, 136, 1.2);
    this.mark.draw((g) => drawMark(g, fonts));
    const paint = createPicture(this.mark.texture, { transparent: true });
    paint.depthWrite = false;
    kit.get('crate_mark').material = kit.own(paint);
    kit.get('crate_mark').renderOrder = 3;
    kit.scaled(size);
    this.settle();
  }

  /** where one is missing, the cover behind it shows */
  private behind(i: number) {
    return i === this.one && this.u > 0.3 && i + 1 < N ? i + 1 : i;
  }

  /** the record comes further out, or goes back */
  private pull() {
    if (this.one !== shelf.now || this.u < 1) return;
    this.pulled = !this.pulled;
    if (this.ctx.reduced()) this.settle();
  }

  /** the record slides along its sleeve and stays out or goes back, whichever is nearer */
  private grab(hand: Hand) {
    if (this.one !== shelf.now || this.u < 1) return null;
    const along = (v: THREE.Vector3) => V.copy(v).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -STAND.yaw).x / this.size;
    const from = this.slide.value - along(hand.at);
    this.pulling = true;
    const to = (h: Hand) => {
      const x = from + along(h.at);
      return x > PULLED ? PULLED + (x - PULLED) * 0.12 : Math.max(0.12, x);
    };
    return {
      move: (h: Hand) => this.slide.snap(to(h)),
      release: (h: Hand) => {
        this.pulling = false;
        const v = along(h.v);
        this.pulled = to(h) + v * 0.12 > (PEEK + PULLED) / 2;
        this.slide.velocity = v * 0.6;
      },
    };
  }

  readonly action = { id: 'pull', label: 'Slide the record out of its sleeve', run: () => this.pull() };

  /** the colour of the one that is out */
  get tint() {
    return FEATURED[this.one].tint;
  }

  /** everything where it ends up */
  private settle() {
    this.home();
    this.one = shelf.now;
    this.way = new Way(this.one);
    this.u = 1;
    this.wait = 0;
    this.rock.snap(0);
    this.take(this.one);
    this.slide.snap(this.pulled ? PULLED : PEEK);
    for (const s of this.sleeves) s.up.snap(0);
    this.pose();
  }

  /** the disc belongs to this sleeve now */
  private take(i: number) {
    this.disc.label(FEATURED[i]);
    this.sleeves[i].mesh.add(this.disc.group);
  }

  private home() {
    this.pulled = false;
    this.pulling = false;
  }

  assemble(k: number) {
    this.kit.assemble(k);
  }

  begin(mode: EnterMode) {
    this.over = -1;
    this.near = false;
    if (mode === 'still' || this.one !== shelf.now) this.settle();
    if (mode === 'first') {
      // the first time it comes out of the crate
      this.u = 0;
      this.wait = 0.5;
      this.slide.snap(0);
    } else if (mode === 'again') this.slide.snap(0.04);
    this.pose();
  }

  leave() {
    this.over = -1;
    this.near = this.pulling = false;
  }

  aside() {
    this.leave();
    this.home();
  }

  step(dt: number, _t: number, live: boolean) {
    const want = shelf.now;
    if (this.one !== want && (this.ctx.reduced() || !dt)) {
      this.settle();
      return;
    }
    if (this.wait > 0) this.wait -= dt;
    else if (this.one === want) {
      const before = this.u;
      this.u = Math.min(1, this.u + dt / OUT);
      if (before < 1 && this.u >= 1) this.rock.kick(-0.75);
    } else if (this.slide.value < 0.05 || this.u < 1) {
      this.u -= dt / BACK;
      if (this.u <= 0) {
        // it is home: the next one can come, from as far up as it already is
        this.home();
        this.sleeves[this.one].up.snap(0);
        this.one = want;
        this.way = new Way(want, Math.max(0, this.sleeves[want].up.value));
        this.u = 0;
        this.take(want);
      }
    }
    const there = this.one === want && this.u >= 1;
    if (!this.pulling) {
      const calm = dt || (this.near || this.pulled ? 1 / 60 : 0);
      this.slide.target = !there ? 0 : this.pulled ? PULLED : PEEK + (this.near ? NUDGE : 0);
      this.slide.config.frequency = there ? 2.1 : 4.6;
      this.slide.step(calm);
    }
    this.rock.step(dt);
    const over = this.over < 0 || !live ? -1 : this.behind(this.over);
    this.sleeves.forEach((s, i) => {
      s.up.target = i === this.one ? 0 : i === want || i === over ? UP : 0;
      s.up.step(dt || (this.over >= 0 ? 1 / 60 : 0));
    });
    this.pose();
  }

  private pose() {
    // up out of the crate slowly, quickly across, and set down gently
    const e = inOut(clamp01(this.u));
    this.sleeves.forEach((s, i) => {
      if (i !== this.one) inCrate(i, s.up.value, s.mesh.position, s.mesh.quaternion);
      else if (this.u >= 1) inFront(this.rock.value * 0.08, s.mesh.position, s.mesh.quaternion);
      else this.way.at(e, s.mesh.position, s.mesh.quaternion);
    });
    // the shadow of what stands in front: the crate's own side for the first, a sleeve for all others
    let edge = CRATE.h;
    this.sleeves.forEach((s, i) => {
      const f = s.mat.uniforms.uFront.value as THREE.Vector2;
      if (i === this.one && e > 0.02) {
        f.set(0, 0);
        return;
      }
      inCrate(i, s.up.value, P, Q);
      const foot = P.y - (S / 2) * Math.cos(0.21);
      f.set((edge - foot) / S, 0.5);
      edge = foot + S * Math.cos(0.21);
    });
    const x = Math.max(0, this.slide.value);
    this.disc.group.position.x = x;
    // it rolls along the fold at the bottom of its sleeve
    this.disc.turning.rotation.z = -x / DISC;
    this.disc.group.visible = x > 0.02;
  }

  shadows(pen: ShadowPen) {
    pen(CRATE.x, CRATE.z, CRATE.w * 0.53, CRATE.d * 0.55, CRATE.yaw, 0.85, 1);
    pen(STAND.x, STAND.z, STAND.w * 0.54, STAND.d * 0.6, STAND.yaw, 0.7, 1);
    const { mesh } = this.sleeves[this.one];
    const high = Math.max(0, mesh.position.y - S / 2);
    V.set(1, 0, 0).applyQuaternion(mesh.quaternion);
    if (this.u > 0.35) pen(mesh.position.x, mesh.position.z - 0.03, 0.5 * Math.abs(V.x) + 0.02, 0.09, Math.atan2(-V.z, V.x), 0.5 / (1 + high * 5), 0.6);
  }

  dispose() {
    this.kit.dispose();
    this.disc.dispose();
    this.sheet.dispose();
    this.backs.texture.dispose();
    this.mark.texture.dispose();
  }
}
