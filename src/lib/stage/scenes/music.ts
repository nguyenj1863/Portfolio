import * as THREE from 'three';
import { FEATURED, SHEET } from '@/content/albums';
import { shelf } from '../../shelf';
import { Spring } from '../../motion/spring';
import type { Kit } from './kit';
import { createPrint, type Fonts, type Print } from '../stipple/picture';
import { createSleeve, sleeveGeometry } from '../stipple/sleeve';
import { S, STAND, THICK, Way, inFront, inRack, rackAt } from './music.flight.ts';
import { clamp01, inOut } from './motion';
import { createDisc, type Disc } from './music.disc';
import { drawBack } from './music.prints';
import type { Exhibit } from './shelf';
import type { EnterMode, Hand, Part, SceneContext, ShadowPen } from './types';

/**
 * Off the Clock, music: eight records in a rack, one of them out.
 *
 * In the rack each sleeve is a step higher than the one before it, so every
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
const OUT = 0.62;
const BACK = 0.4;

const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();

interface Sleeve {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  up: Spring;
}

export class Records implements Exhibit {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  private readonly sleeves: Sleeve[] = [];
  private readonly disc: Disc;
  private readonly backs: Print;
  private readonly rack: THREE.Object3D;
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
  /** the rack is beside the one in front (1), or behind it (0) */
  private open = 1;

  constructor(
    private readonly ctx: SceneContext,
    kit: Kit,
    private readonly sheet: THREE.Texture,
    fonts: Fonts,
    /** how large all of this stands in the middle (shelf.places.ts) */
    private readonly size: number,
  ) {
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
      inRack(i, 0, stand.position, stand.quaternion);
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

    this.rack = kit.get('rack');
    const ledge = kit.get('ledge');
    ledge.position.set(STAND.x, 0, STAND.z);
    ledge.rotation.y = STAND.yaw;
    this.group.add(this.rack, ledge);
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

  begin(mode: EnterMode) {
    this.over = -1;
    this.near = false;
    if (mode === 'still' || this.one !== shelf.now) this.settle();
    if (mode === 'first') {
      // the first time it comes out of the rack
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

  step(dt: number, _t: number, open: number, live: boolean) {
    this.open = open;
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
    const { open, rack } = this;
    const at = rackAt(open);
    rack.position.set(at.x, 0, at.z);
    rack.rotation.y = at.yaw;
    // up out of the rack slowly, quickly across, and set down gently
    const e = inOut(clamp01(this.u));
    this.sleeves.forEach((s, i) => {
      if (i !== this.one) inRack(i, s.up.value, s.mesh.position, s.mesh.quaternion, open);
      else if (this.u >= 1) inFront(this.rock.value * 0.08, s.mesh.position, s.mesh.quaternion);
      else {
        this.way.at(e, s.mesh.position, s.mesh.quaternion);
        // (the rack may be on its way behind it at the same time)
        s.mesh.position.x += (at.x - rackAt(1).x) * (1 - e);
      }
    });
    // the shadow on each cover of the one that stands in front of it
    let edge = -9;
    this.sleeves.forEach((s, i) => {
      const f = s.mat.uniforms.uFront.value as THREE.Vector2;
      if (i === this.one && e > 0.02) {
        f.set(-9, 0);
        return;
      }
      inRack(i, s.up.value, P, Q, open);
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
    const at = rackAt(this.open);
    const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    // the ribs of the rack, and what all those sleeves keep the light from
    for (const x of [-0.3, 0.3]) pen(at.x + x * c + 0.03 * s, at.z - x * s + 0.03 * c, 0.016, 0.27, at.yaw, 0.7, 1);
    pen(at.x + 0.02 * s, at.z + 0.02 * c, 0.48, 0.28, at.yaw, 0.55, 1);
    const { mesh } = this.sleeves[this.one];
    const high = Math.max(0, mesh.position.y - S / 2 - STAND.foot);
    V.set(1, 0, 0).applyQuaternion(mesh.quaternion);
    if (this.u > 0.35) pen(mesh.position.x, mesh.position.z + 0.02, 0.5 * Math.abs(V.x) + 0.02, 0.1, Math.atan2(-V.z, V.x), 0.5 / (1 + high * 5), 0.6);
    for (const x of [-0.2, 0.2]) pen(STAND.x + x, STAND.z - 0.08, 0.012, 0.13, STAND.yaw, 0.6, 1);
  }

  dispose() {
    this.disc.dispose();
    this.sheet.dispose();
    this.backs.texture.dispose();
  }
}
