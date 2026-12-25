import * as THREE from 'three';
import { ALBUMS, SHEET } from '@/content/albums';
import { shelf } from '../../shelf';
import { Spring, SpringVec } from '../../motion/spring';
import { Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, loadPicture, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createSleeve, sleeveGeometry } from '../stipple/sleeve';
import { rayAt } from '../pointer';
import { clamp01, lerp, smooth } from './motion';
import { createDisc, type Disc } from './music.disc';
import { drawBack, drawCard, drawMark } from './music.prints';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { Carry, EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Music: a crate of records.
 *
 * Every sleeve is a board that stands on the crate's floor and leans about its
 * foot: the ones already flipped lean to the front, the rest lean back, and
 * the one between them comes up to be seen. Where the crate is open is one
 * number (`browse`); a drag moves it, and each sleeve follows on springs of its
 * own, so a quick flick runs through them like a thumb.
 *
 * One record is out and stands in a stand beside the crate. It can be turned
 * over, its disc can be pulled out of it, and lifted high enough it goes back.
 * Which one it is, the page's words and the stage agree on (lib/shelf.ts).
 *
 * The covers keep their own colours; everything else is drawn in dots.
 */

/** a sleeve's side and thickness, a record's radius and its label's */
const S = 0.99;
const THICK = 0.0152;
const DISC = 0.473;
const LABEL = 0.16;
/** in the crate's own frame: the floor, the foot of the first sleeve, how wide it is open */
const FLOOR = 0.06;
const FIRST_Z = 0.38;
const DEEP = 0.72;
const OPENING = 0.11;
/** how far sleeves lean to the front and to the back (rad), and how far the one between them comes up (m) */
const FORWARD = 0.268;
const BACK = -0.166;
const UP = 0.48;
/** how far the middle of the disc is out of the middle of the sleeve: usually, and pulled out */
const PEEK = 0.33;
const PULLED = 0.69;
/** pixels of a drag for one sleeve */
const PX = 27;
/** the one that stands up at first */
const START = 'DeBÍ TiRAR MáS FOToS';
/** seconds in the air */
const FLIGHT = 0.66;
/**
 * The way between the crate and the stand: how far straight up out of the row,
 * where it aims before the stand (from there), and how it lies in the air.
 * Both were searched for, so that a record going home clears the crate and
 * the one that comes to take its place.
 */
const COME = { up: 1.01, before: [0.08, 1.31, 0.52], tilt: -0.47, roll: 0.09, turn: 0.64 };
const GO = { up: 1.07, before: [0.56, 1.45, 0.32], tilt: 0, roll: -0.16, turn: 0.73 };
/** the one that comes starts this much later than the one that goes (s) */
const LAG = 0.22;

interface Hero {
  /** which album it is; -1: none */
  i: number;
  /** 0 in the crate .. 1 in the stand, and which way it is going */
  u: number;
  dir: 1 | -1;
  wait: number;
  /** the stand's end of its way: the stand itself, or where the visitor let go of it */
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** half turns: 0 the cover, 1 the back */
  theta: Spring;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  back: Print;
}

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const M = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const Q = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const P = [0, 1, 2, 3].map(() => new THREE.Vector3());
const RECORD: Carry = { at: new THREE.Vector3(), q: new THREE.Quaternion(), w: DISC * 2, h: DISC * 2, label: LABEL, fresh: true };
const Q0 = new THREE.Quaternion();
const Q1 = new THREE.Quaternion();
const N = ALBUMS.length;

export async function createMusic(ctx: SceneContext): Promise<StageScene> {
  const [kit, sheet, fonts] = await Promise.all([
    Kit.load(ctx, 'music', { '@shell': { albedo: 0.92, k: 1.28, hull: 1, contrast: 1.1 }, '@mid': { albedo: 0.62, k: 1.1, contrast: 1.2 }, '@steel': { hull: 0 } }),
    loadPicture(SHEET.url),
    printFonts(),
  ]);
  return new Music(ctx, kit, sheet, fonts);
}

class Music extends Sculpture {
  readonly posts: Post[];
  private readonly crate: THREE.Object3D;
  private readonly rest: THREE.Object3D;
  private readonly restQ = new THREE.Quaternion();
  private readonly pack: THREE.InstancedMesh;
  private readonly packMat: THREE.ShaderMaterial;
  private readonly heroes: Hero[] = [];
  private readonly disc: Disc;
  private readonly card: Print;
  private readonly mark: Print;
  private readonly foot: number;
  private readonly lean: number;

  /** where each sleeve stands in the row, how it leans, how far it is up */
  private readonly rank = new SpringVec(N, { frequency: 3, damping: 1 });
  private readonly tip = new SpringVec(N, { frequency: 4.4, damping: 0.6 });
  private readonly pop = new SpringVec(N, { frequency: 3.3, damping: 0.72 });
  private readonly browse = new Spring(0, { frequency: 2.3, damping: 1 });
  /** the album that comes up */
  private aim = 0;
  private dragging: { x: number } | null = null;
  private over = false;
  private hovered = -1;

  /** the one in the stand: in the visitor's hand (0..1), how far it is lifted, how it rocks when it lands */
  private readonly hold = new Spring(0, { frequency: 2.4, damping: 0.85 });
  private readonly lift = new Spring(0, { frequency: 2.6, damping: 0.8 });
  private readonly rock = new Spring(0, { frequency: 2.6, damping: 0.3 });
  private held = 0;
  private turning = false;
  /** the record: how far it is out of its sleeve, how far it should be, how fast it turns */
  private readonly slide = new Spring(PEEK, { frequency: 2.6, damping: 0.85 });
  private out = PEEK;
  private pulling = false;
  private spin = 0;
  private in: Hero | null = null;

  private readonly covers = new Map<number, { tex: THREE.Texture | null; used: number }>();
  private uses = 0;
  private sharp = { i: -1, rest: 0 };
  private written = { i: -2, wait: 0 };
  /** the backs of the sleeves in the crate, and how many of them are printed */
  private backs: Print | null = null;
  private printed = 0;
  private seen = shelf.now;
  private freed = false;
  private busy = 0;
  private wait = 6;
  private whole = 1;

  constructor(
    ctx: SceneContext,
    kit: Kit,
    private readonly sheet: THREE.Texture,
    private readonly fonts: Fonts,
  ) {
    super(ctx, 1);
    this.crate = kit.get('crate');
    this.rest = kit.get('rest');
    this.crate.updateMatrix();
    this.rest.updateMatrix();
    this.restQ.copy(this.rest.quaternion);
    this.foot = this.rest.userData.foot as number;
    this.lean = -((this.rest.userData.lean as number) * Math.PI) / 180;

    // the sleeves in the crate
    const board = sleeveGeometry(S, THICK);
    const g = new THREE.InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'aFace']) g.setAttribute(name, board.getAttribute(name));
    g.setIndex(board.getIndex());
    const cell = new Float32Array(N * 4);
    const edge = new Float32Array(N * 3);
    const back = new Float32Array(N * 3);
    const id = new Float32Array(N);
    const col = new THREE.Color();
    ALBUMS.forEach((a, i) => {
      const [x, y] = [a.cell % SHEET.cols, Math.floor(a.cell / SHEET.cols)];
      cell.set([x / SHEET.cols, 1 - (y + 1) / SHEET.rows, 1 / SHEET.cols, 1 / SHEET.rows], i * 4);
      col.set(a.edge).toArray(edge, i * 3);
      col.set(a.back).toArray(back, i * 3);
      id[i] = i;
    });
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 4));
    g.setAttribute('aEdge', new THREE.InstancedBufferAttribute(edge, 3));
    g.setAttribute('aBack', new THREE.InstancedBufferAttribute(back, 3));
    g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 1));
    this.packMat = createSleeve(sheet, { many: true });
    this.packMat.uniforms.uDeep.value.set(0.46, 0.98);
    this.pack = new THREE.InstancedMesh(g, this.packMat, N);
    this.pack.name = 'sleeves';
    this.pack.frustumCulled = false;
    this.pack.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.75, 0), 1.6);
    this.crate.add(this.pack);
    kit.own(this.packMat);

    // the ones in the air or in the stand: one leaves while another arrives, and a third may be on its way
    for (let k = 0; k < 3; k++) {
      const print = createPrint(640, 640);
      const mat = createSleeve(sheet, { back: print.texture });
      const mesh = new THREE.Mesh(board, mat);
      mesh.visible = false;
      this.art.add(mesh);
      kit.own(mat);
      this.heroes.push({ i: -1, u: 0, dir: 1, wait: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), theta: new Spring(0, { frequency: 1.9, damping: 0.78 }), mesh, mat, back: print });
    }

    this.disc = createDisc(DISC, LABEL, fonts);
    kit.dots.push(this.disc.dots);
    for (const m of this.disc.materials) kit.own(m);
    this.disc.group.visible = false;

    this.card = createPrint(564, 132, 2);
    this.mark = createPrint(680, 136, 1.5);
    const paper = createPicture(this.card.texture, { lit: 0.3 });
    const paint = createPicture(this.mark.texture, { lit: 0.4, transparent: true });
    paint.depthWrite = false;
    kit.get('crate_card').material = paper;
    kit.get('crate_mark').material = paint;
    kit.get('crate_mark').renderOrder = 3;
    kit.own(paper);
    kit.own(paint);
    this.mark.draw((q) => drawMark(q, fonts));

    this.use(kit);
    this.origin.set(0, 0.9, 0);
    this.posts = [
      { x: -0.43, z: -0.26, r: 0.68, y0: 0, y1: 1.05 },
      { x: 0.35, z: 0.42, r: 0.17, y0: 0, y1: 1 },
      { x: 0.77, z: 0.42, r: 0.17, y0: 0, y1: 1 },
    ];

    this.build();
    this.still();
    this.aim = Math.max(0, ALBUMS.findIndex((a) => a.title === START));
    this.still();
  }

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.6, el: 18 } : { top: 1.68, el: 17.5 };
  }

  // -------------------------------------------------------------------------
  // the row of sleeves
  // -------------------------------------------------------------------------

  /** it is out, or on its way out: the others close up */
  private gone(i: number) {
    return this.heroes.some((h) => h.i === i && h.dir > 0);
  }

  private get row() {
    let n = 0;
    for (let i = 0; i < N; i++) if (!this.gone(i)) n++;
    return n;
  }

  /** which place in the row an album has, or would have */
  private place(i: number) {
    let r = i;
    for (const h of this.heroes) if (h.i >= 0 && h.dir > 0 && h.i < i) r--;
    return r;
  }

  /** the album at a place in the row */
  private albumAt(r: number) {
    let k = Math.max(0, Math.min(this.row - 1, Math.round(r)));
    for (let i = 0; i < N; i++) {
      if (this.gone(i)) continue;
      if (k-- === 0) return i;
    }
    return 0;
  }

  /** 0: it leans to the front; 1: it is still behind the opening */
  private behind(k: number) {
    return smooth(clamp01((k + 0.9) / 0.75));
  }

  /** where a sleeve in the crate is, in the crate's frame */
  private slot(i: number, out: THREE.Matrix4) {
    const r = this.rank.value(i);
    const a = this.tip.value(i);
    const up = S / 2 + this.pop.value(i);
    const z = FIRST_Z - r * (DEEP / N) - OPENING * this.behind(r - this.browse.value);
    out.makeRotationX(a);
    return out.setPosition(Math.sin(i * 12.9898) * 0.012, FLOOR + Math.cos(a) * up, z + Math.sin(a) * up);
  }

  /** every sleeve's place, lean and height for where the crate is open now */
  private aimAll() {
    const at = this.browse.value;
    const offered = this.lifted;
    for (let i = 0; i < N; i++) {
      const r = this.place(i);
      this.rank.setTarget(i, r);
      const k = this.rank.value(i) - at;
      this.tip.setTarget(i, lerp(FORWARD, BACK, this.behind(k)) + Math.sin(i * 78.233) * 0.01);
      const near = Math.max(0, 1 - Math.abs(k) / 0.8);
      const up = offered ? 0 : UP * smooth(near);
      this.pop.setTarget(i, i === this.hovered && up < 0.1 ? 0.075 : up);
    }
  }

  private step(dt: number) {
    if (this.dragging) this.browse.snap(this.dragging.x);
    else {
      this.browse.target = this.lifted ? this.place(shelf.now.at) - 0.45 : this.place(this.aim);
      this.browse.step(dt);
    }
    this.aimAll();
    this.rank.step(dt);
    this.tip.step(dt);
    this.pop.step(dt);
    for (let i = 0; i < N; i++) this.pack.setMatrixAt(i, this.heroes.some((h) => h.i === i) ? NONE : this.slot(i, M));
    this.pack.instanceMatrix.needsUpdate = true;
  }

  /** the nearest one that is in the crate */
  private open(i: number) {
    let a = Math.max(0, Math.min(N - 1, i));
    if (this.gone(a)) a = a + 1 < N ? a + 1 : a - 1;
    this.aim = a;
    this.offer();
  }

  private flip(by: number) {
    this.busy = 12;
    const to = this.albumAt(this.place(this.aim) + by);
    if (to === this.aim) return;
    this.open(to);
    this.ctx.say(`${ALBUMS[to].title}, ${ALBUMS[to].artist}`);
    if (this.reduced) this.still();
  }

  // -------------------------------------------------------------------------
  // the one that is out
  // -------------------------------------------------------------------------

  /** it stands in its stand and can be touched */
  private get standing() {
    return this.heroes.find((h) => h.i >= 0 && h.dir > 0 && h.u >= 1) ?? null;
  }

  /** the visitor holds it so high that it will go back */
  private get lifted() {
    return this.turning && this.lift.value > 0.3;
  }

  /** heroes follow the shelf: whoever is out and shouldn't be goes home, and the one that was picked comes */
  private follow(dt: number) {
    const want = shelf.now.out ? shelf.now.at : -1;
    let leaving = false;
    for (const h of this.heroes)
      if (h.i >= 0 && h.i !== want && h.dir > 0) {
        h.dir = -1;
        // the disc goes in first
        h.wait = this.in === h && this.slide.value > 0.05 ? 0.13 : 0;
        leaving = true;
        // it leaves from wherever it was; the stand is free for the next one
        this.turning = false;
        this.held = 0;
        this.hold.snap(0);
        this.lift.snap(0);
      }
    if (want >= 0) {
      const h = this.heroes.find((q) => q.i === want);
      if (h) {
        if (h.dir < 0) {
          h.dir = 1;
          this.open(this.aim);
        }
      } else {
        const free = this.heroes.find((q) => q.i < 0);
        if (this.aim !== want) this.aim = want;
        if (free && Math.abs(this.place(want) - this.browse.value) < 1.2) {
          const going = this.heroes.reduce((s, q) => (q.i >= 0 && q.dir < 0 ? Math.max(s, q.wait + q.u * LAG) : s), 0.02);
          Object.assign(free, { i: want, u: 0, dir: 1, wait: going });
          free.theta.snap(0);
          this.prepare(free);
          this.standAt(free, free.p, free.q);
          this.open(want);
          this.ctx.tint(ALBUMS[want].tint);
        }
      }
    } else if (leaving) this.ctx.tint(null);

    for (const h of this.heroes) {
      if (h.i < 0) continue;
      if (h.wait > 0) {
        h.wait -= dt;
        continue;
      }
      const u = h.u;
      h.u = clamp01(h.u + (h.dir * dt) / FLIGHT);
      if (h.dir > 0 && u < 1) {
        // called back on its way home: the end of its way moves to the stand while it comes
        const k = (h.u - u) / (1 - u);
        this.standAt(h, P[3], Q1);
        h.p.lerp(P[3], k);
        h.q.slerp(Q1, k);
      }
      if (h.dir > 0 && u < 1 && h.u >= 1) this.land(h);
      if (h.dir < 0 && h.u <= 0) {
        h.i = -1;
        h.mesh.visible = false;
        this.offer();
      }
    }
  }

  /** its own cover and back */
  private prepare(h: Hero) {
    const a = ALBUMS[h.i];
    const u = h.mat.uniforms;
    const [x, y] = [a.cell % SHEET.cols, Math.floor(a.cell / SHEET.cols)];
    u.uMap.value = this.sheet;
    u.uCrop.value.set(x / SHEET.cols, 1 - (y + 1) / SHEET.rows, 1 / SHEET.cols, 1 / SHEET.rows);
    u.uEdge.value.set(a.edge);
    h.back.draw((g) => drawBack(g, a, this.fonts));
    h.mesh.visible = true;
    const i = h.i;
    this.cover(i, (t) => {
      if (h.i !== i) return;
      u.uMap.value = t;
      u.uCrop.value.set(0, 0, 1, 1);
    });
  }

  private land(h: Hero) {
    this.rock.kick(-0.9);
    this.insert(h);
    this.slide.snap(0.02);
    this.out = PEEK;
    this.offer();
  }

  /** the disc belongs to this sleeve now */
  private insert(h: Hero) {
    this.in = h;
    h.mesh.add(this.disc.group);
    this.disc.group.visible = true;
    this.disc.label(ALBUMS[h.i]);
  }

  /** a cover at its full size; the last few are kept */
  private cover(i: number, then: (t: THREE.Texture) => void) {
    const known = this.covers.get(i);
    if (known) {
      known.used = ++this.uses;
      if (known.tex) then(known.tex);
      return;
    }
    const entry = { tex: null as THREE.Texture | null, used: ++this.uses };
    this.covers.set(i, entry);
    loadPicture(ALBUMS[i].cover)
      .then((t) => {
        if (this.freed) return t.dispose();
        entry.tex = t;
        then(t);
        const inUse = (k: number) => k === this.sharp.i || this.heroes.some((h) => h.i === k);
        const old = [...this.covers].filter(([k, c]) => c.tex && !inUse(k)).sort((a, b) => a[1].used - b[1].used);
        for (const [k, c] of old.slice(0, Math.max(0, this.covers.size - 8))) {
          c.tex!.dispose();
          this.covers.delete(k);
        }
      })
      .catch(() => this.covers.delete(i)); // the one from the sheet stays
  }

  /** where the stand holds it, with the visitor's hand on it */
  private standAt(h: Hero, p: THREE.Vector3, q: THREE.Quaternion) {
    const hold = this.in === h || h.u >= 1 ? clamp01(this.hold.value) : 0;
    const lift = this.in === h ? this.lift.value : 0;
    const a = this.lean * (1 - hold * 0.45) + (h.u >= 1 ? this.rock.value * 0.1 : 0);
    p.set(0, this.foot + (S / 2) * Math.cos(a) + hold * 0.17 + lift, (S / 2) * Math.sin(a) + hold * 0.3);
    p.applyQuaternion(this.restQ).add(this.rest.position);
    q.setFromAxisAngle(X, a).premultiply(this.restQ);
    return q.multiply(Q.setFromAxisAngle(Y, h.theta.value * Math.PI));
  }

  private putAt(h: Hero) {
    const { mesh } = h;
    if (h.u >= 1) {
      if (h.dir > 0) this.standAt(h, h.p, h.q);
      mesh.position.copy(h.p);
      mesh.quaternion.copy(h.q);
      return;
    }
    M.multiplyMatrices(this.crate.matrix, this.slot(h.i, M));
    M.decompose(P[0], Q0, V);
    const way = h.dir < 0 ? GO : COME;
    P[1].copy(P[0]).addScaledVector(U.set(0, 1, 0).applyQuaternion(Q0), way.up);
    P[2].copy(h.p).add(V.fromArray(way.before));
    // from high in the visitor's hand there is no need to go higher still
    P[2].y = Math.min(P[2].y, 2.05);
    const e = smooth(h.u);
    const c = 1 - e;
    mesh.position.set(0, 0, 0);
    mesh.position.addScaledVector(P[0], c * c * c).addScaledVector(P[1], 3 * c * c * e).addScaledVector(P[2], 3 * c * e * e).addScaledVector(h.p, e * e * e);
    mesh.quaternion.slerpQuaternions(Q0, h.q, smooth(clamp01((h.u - 0.22) / way.turn)));
    const air = Math.sin(h.u * Math.PI);
    mesh.quaternion.multiply(Q.setFromAxisAngle(X, air * air * way.tilt)).multiply(Q.setFromAxisAngle(Z, air * way.roll));
  }

  // -------------------------------------------------------------------------
  // what answers the pointer
  // -------------------------------------------------------------------------

  private build() {
    this.parts.push(
      {
        meshes: [this.disc.body],
        hint: () => (this.out > 0.5 ? 'Slide it back' : 'Pull it out'),
        cursor: 'grab',
        click: () => this.pull(),
        grab: (h) => this.grabDisc(h),
        liftable: true,
      },
      {
        meshes: this.heroes.map((h) => h.mesh),
        hint: () => (this.standing ? 'Turn it or lift it' : ''),
        cursor: 'grab',
        click: () => this.turnOver(),
        grab: (h) => this.grabSleeve(h),
        liftable: true,
      },
      {
        meshes: [this.pack, ...['crate_wood', 'crate_dark', 'crate_metal', 'crate_card'].map((n) => this.kit.get(n))],
        hint: () => {
          const i = this.under();
          return i < 0 ? 'Flip through' : ALBUMS[i].title;
        },
        cursor: 'grab',
        hover: (on) => {
          this.over = on;
          if (!on) this.hovered = -1;
        },
        click: (at) => {
          const i = this.recordAt(at);
          if (i >= 0) this.take(i);
          else this.flip(this.place(this.aim) > this.row / 2 ? -7 : 7);
        },
        grab: () => {
          this.busy = 12;
          const drag = { x: this.browse.value };
          this.dragging = drag;
          const top = this.row - 1;
          const px = this.ctx.compact() ? 19 : PX;
          return {
            move: (_q, s) => {
              const x = drag.x + (-s.dx + (s.touch ? 0 : s.dy * 0.6)) / px;
              // past either end it gives a little
              drag.x = x < 0 ? Math.max(-0.8, x - s.dx * 0.004) : Math.min(top + 0.8, x);
            },
            release: (_q, s) => {
              this.dragging = null;
              const v = (-s.vx + (s.touch ? 0 : s.vy * 0.6)) / px;
              this.browse.snap(drag.x);
              this.browse.velocity = THREE.MathUtils.clamp(v, -60, 60);
              this.open(this.albumAt(drag.x + v * 0.24));
              if (this.reduced) this.still();
            },
          };
        },
      },
    );
  }

  /** the record under the visitor's mouse */
  private under() {
    const p = this.ctx.pointer();
    if (!p || this.dragging) return -1;
    const hit = rayAt(p.x, p.y, this.ctx.camera).intersectObject(this.pack, false)[0];
    return hit?.instanceId ?? -1;
  }

  /** the record at a point of the crate (the sculpture's frame) */
  private recordAt(at: THREE.Vector3) {
    U.copy(at).applyMatrix4(INV.copy(this.crate.matrix).invert());
    for (let i = 0; i < N; i++) {
      if (this.heroes.some((h) => h.i === i)) continue;
      V.copy(U).applyMatrix4(this.slot(i, M).invert());
      if (Math.max(Math.abs(V.x) - S / 2, Math.abs(V.y) - S / 2, Math.abs(V.z) - THICK / 2) < 0.004) return i;
    }
    return -1;
  }

  private take(i: number) {
    this.busy = 14;
    shelf.take(i);
    if (this.reduced) this.still();
  }

  private putBack() {
    this.busy = 14;
    const { at } = shelf.now;
    shelf.putBack();
    this.open(at);
    this.aim = at;
    this.ctx.say(`${ALBUMS[at].title} goes back into the crate.`);
    if (this.reduced) this.still();
  }

  private turnOver() {
    const h = this.standing;
    if (!h) return;
    this.busy = 14;
    h.theta.target = Math.round(h.theta.target) + 1;
    this.hold.target = 1;
    this.held = 1.15;
    if (this.reduced) this.still();
  }

  /** take the sleeve in the hand: sideways turns it, upward lifts it */
  private grabSleeve(hand: Hand) {
    const h = this.standing;
    if (!h) return null;
    this.busy = 14;
    this.turning = true;
    this.hold.target = 1;
    const from = hand.at.clone();
    const theta0 = h.theta.value;
    const k = 1 / (S * 1.05);
    return {
      move: (q: Hand) => {
        h.theta.snap(theta0 + (q.at.x - from.x) * k);
        this.lift.target = THREE.MathUtils.clamp(q.at.y - from.y, -0.06, 0.62);
        this.lift.value = toward(this.lift.value, this.lift.target, 24, 0.016);
        this.lift.velocity = 0;
      },
      release: (q: Hand) => {
        const back = this.lifted;
        this.turning = false;
        this.lift.target = 0;
        if (back) return this.putBack();
        const v = THREE.MathUtils.clamp(q.v.x * k, -7, 7);
        h.theta.velocity = v;
        h.theta.target = Math.round(h.theta.value + v * 0.2);
        this.held = 1.3;
      },
    };
  }

  /** the disc slides along its sleeve and stays where it is left */
  private grabDisc(hand: Hand) {
    const h = this.standing;
    if (!h) return null;
    this.busy = 14;
    this.pulling = true;
    const from = hand.at.clone();
    const x0 = this.slide.value;
    const to = (q: Hand) => {
      const x = x0 + q.at.x - from.x;
      return x > PULLED ? PULLED + (x - PULLED) * 0.12 : Math.max(0.13, x);
    };
    return {
      move: (q: Hand) => this.slide.snap(to(q)),
      release: (q: Hand) => {
        this.pulling = false;
        this.out = THREE.MathUtils.clamp(to(q) + q.v.x * 0.1, 0.16, PULLED);
        this.slide.velocity = q.v.x;
        this.offer();
      },
    };
  }

  private pull() {
    const h = this.standing;
    if (!h) return;
    this.busy = 14;
    // it comes out toward the free side, so the cover has to be in front
    if (Math.abs(h.theta.target % 2) === 1) {
      h.theta.target = Math.round(h.theta.target) + 1;
      this.out = PULLED;
    } else this.out = this.out > 0.5 ? PEEK : PULLED;
    this.offer();
    if (this.reduced) this.still();
  }

  key(k: string) {
    if (k === 'ArrowRight') this.flip(1);
    else if (k === 'ArrowLeft') this.flip(-1);
    else if (k === ' ' || k === 'Enter') this.take(this.aim);
    else return false;
    return true;
  }

  private offer() {
    const list = this.actions;
    list.length = 0;
    list.push(
      { id: 'flip', label: 'Flip to the next record', run: () => this.flip(1) },
      { id: 'flip-back', label: 'Flip to the record before', run: () => this.flip(-1) },
      { id: 'take', label: `Take out ${ALBUMS[this.aim].title}`, run: () => this.take(this.aim) },
    );
    if (shelf.now.out)
      list.push(
        { id: 'over', label: 'Turn the sleeve over', run: () => this.turnOver() },
        { id: 'disc', label: this.out > 0.5 ? 'Slide the record back in' : 'Pull the record out of its sleeve', run: () => this.pull() },
        { id: 'back', label: 'Put the album back in the crate', run: () => this.putBack() },
      );
    this.ctx.changed();
  }

  // -------------------------------------------------------------------------
  // a visit
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    this.busy = 0;
    this.ctx.tint(shelf.now.out ? ALBUMS[shelf.now.at].tint : null);
    if (mode === 'still') {
      this.still();
      return;
    }
    this.wait = 5;
    // a thumb runs through them
    const home = this.aim;
    const row = this.row;
    this.aim = this.albumAt(this.place(home) > row / 2 ? 3 : row - 4);
    if (mode === 'first') this.tasks.after('home', 0.55, () => (this.aim = this.gone(home) ? this.aim : home));
    else this.aim = home;
  }

  leave() {
    super.leave();
    this.dragging = null;
    this.over = this.turning = this.pulling = false;
    this.hovered = -1;
    this.hold.target = this.lift.target = 0;
    this.tasks.clear();
  }

  /** nobody is touching it: now and then somebody seems to look through the crate */
  private perform(dt: number) {
    if (this.busy > 0) {
      this.busy -= dt;
      this.wait = 3;
      return;
    }
    if (this.over || this.turning || this.pulling) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 4.2 + Math.random() * 3;
    const r = this.place(this.aim);
    const by = 2 + Math.floor(Math.random() * 6);
    this.open(this.albumAt(r + by > this.row - 3 ? r - by : r - by < 2 ? r + by : r + (Math.random() < 0.6 ? by : -by)));
  }

  /**
   * Nobody sees the backs until the crate is turned round, so that is when they
   * are printed: a few in every frame, and sent to the graphics card together.
   */
  private printBacks(yaw: number, live: number) {
    const u = this.packMat.uniforms;
    if (this.printed >= N) {
      if (u.uBacksK.value < 1) u.uBacksK.value = Math.min(1, u.uBacksK.value + live / 0.3);
      return;
    }
    if (!this.backs && Math.cos(yaw) > 0.72) return;
    const px = this.ctx.compact() ? 144 : 208;
    const p = (this.backs ??= createPrint(SHEET.cols * px, SHEET.rows * px));
    for (const end = Math.min(N, this.printed + 4); this.printed < end; this.printed++) {
      const a = ALBUMS[this.printed];
      p.g.save();
      p.g.setTransform(px / 640, 0, 0, px / 640, (a.cell % SHEET.cols) * px, Math.floor(a.cell / SHEET.cols) * px);
      drawBack(p.g, a, this.fonts);
      p.g.restore();
    }
    if (this.printed < N) return;
    p.texture.needsUpdate = true;
    u.uBacks.value = p.texture;
  }

  protected tick(dt: number, m: Motion) {
    // what the visitor moves still moves while the scene is paused
    const live = dt || 0.016;
    this.printBacks(m.yaw, live);
    if (this.here && !this.reduced && dt) this.perform(dt);
    if (this.over && this.here) this.hovered = this.under();
    if (this.held > 0 && !this.turning) {
      this.held -= live;
      if (this.held <= 0) this.hold.target = 0;
    }
    // the page can pick a record as well
    if (this.reduced && this.seen !== shelf.now) this.still();
    this.compose(live, dt);
  }

  private compose(live = 0, dt = 0) {
    this.follow(live);
    this.step(live);
    this.hold.step(live);
    if (!this.turning) this.lift.step(live);
    this.rock.step(live);

    const one = this.in;
    if (one) {
      const leaving = one.i < 0 || one.dir < 0;
      // while the sleeve is turned, and with its back to the viewer, the disc stays in it
      const busy = this.turning || Math.abs(one.theta.value - one.theta.target) > 0.08 || Math.abs(one.theta.target % 2) === 1;
      this.slide.target = leaving ? 0 : busy ? 0.02 : this.out;
      if (!this.pulling) this.slide.step(leaving ? live * 2.6 : live);
      this.disc.group.position.x = Math.max(0, this.slide.value);
      this.disc.group.visible = this.slide.value > 0.025;
      if (leaving && this.slide.value < 0.03) {
        this.in = null;
        this.disc.group.visible = false;
      }
      this.spin = toward(this.spin, leaving || this.reduced ? 0 : this.slide.value > 0.45 ? 1.9 : 0.55, 1.6, dt);
      this.disc.turning.rotation.z -= this.spin * dt;
    }
    for (const h of this.heroes) {
      if (h.i < 0) continue;
      if (!(this.turning && h === this.standing)) h.theta.step(live);
      this.putAt(h);
    }
    this.read(live);
  }

  /** the card on the crate, and a sharper cover for the one that stands up */
  private read(live: number) {
    const i = this.lifted ? shelf.now.at : this.albumAt(this.browse.value);
    const w = this.written;
    w.wait -= live;
    if (i !== w.i && w.wait <= 0) {
      w.i = i;
      w.wait = 0.05;
      this.card.draw((g) => drawCard(g, ALBUMS[i], this.fonts));
    }
    const u = this.packMat.uniforms;
    if (this.sharp.i !== i) {
      this.sharp = { i, rest: 0 };
      u.uSharpK.value = 0;
      u.uSharpId.value = -1;
    } else if (this.sharp.rest >= 0 && this.here) {
      this.sharp.rest += live;
      // only where the one on the sheet would look soft
      if (this.sharp.rest > 0.35) {
        this.sharp.rest = -1;
        if (window.innerHeight * Math.min(2, window.devicePixelRatio) > 820 && !this.ctx.compact())
          this.cover(i, (t) => {
            if (this.sharp.i !== i) return;
            u.uSharp.value = t;
            u.uSharpId.value = i;
          });
      }
    }
    if (u.uSharpId.value === i && u.uSharpK.value < 1) u.uSharpK.value = Math.min(1, u.uSharpK.value + live / 0.25);
  }

  /** reduced motion: straight to where it ends */
  private still() {
    this.tasks.clear();
    this.seen = shelf.now;
    this.follow(0);
    for (const h of this.heroes) {
      if (h.i < 0) continue;
      h.wait = 0;
      h.u = h.dir > 0 ? 1 : 0;
      h.theta.snap(h.theta.target);
      if (h.dir < 0) {
        h.i = -1;
        h.mesh.visible = false;
        if (this.in === h) this.in = null;
      } else if (this.in !== h) this.insert(h);
    }
    // the one that was picked may have had to wait for a free place
    if (shelf.now.out && !this.standing) {
      this.browse.snap(this.place(shelf.now.at));
      this.follow(0);
      const h = this.heroes.find((q) => q.i === shelf.now.at);
      if (h) {
        h.u = 1;
        h.wait = 0;
        this.insert(h);
      }
    }
    if (!this.in) this.disc.group.visible = false;
    if (this.gone(this.aim)) this.open(this.aim);
    this.browse.snap(this.place(this.aim));
    this.hold.snap(0);
    this.lift.snap(0);
    this.rock.snap(0);
    this.held = 0;
    this.slide.snap(this.out);
    for (let i = 0; i < N; i++) this.rank.snap(i, this.place(i));
    this.aimAll();
    for (let i = 0; i < N; i++) {
      this.tip.snap(i, this.tip.target[i]);
      this.pop.snap(i, this.pop.target[i]);
    }
    this.compose();
    this.offer();
  }

  assemble(k: number) {
    this.whole = k;
    super.assemble(k);
  }

  /** the record, out of the sleeve that is up */
  handover(to: 'next' | 'prev') {
    const h = this.in;
    if (to !== 'next' || !h) return null;
    const x = this.disc.group.position.x;
    RECORD.at.set(x, 0, 0).applyQuaternion(h.mesh.quaternion).add(h.mesh.position);
    RECORD.q!.copy(h.mesh.quaternion);
    RECORD.album = ALBUMS[h.i];
    return RECORD;
  }

  shadows(pen: ShadowPen) {
    const { crate, rest } = this;
    pen(crate.position.x, crate.position.z, 0.63, 0.64, crate.rotation.y, 0.78, 1);
    pen(rest.position.x, rest.position.z, 0.41, 0.15, rest.rotation.y, 0.66, 1);
    for (const h of this.heroes) {
      if (h.i < 0 || this.whole < 0.5) continue;
      const y = Math.max(0, h.mesh.position.y - S / 2);
      V.set(1, 0, 0).applyQuaternion(h.mesh.quaternion);
      pen(h.mesh.position.x, h.mesh.position.z, 0.52 * Math.max(0.2, Math.abs(V.x)) + 0.03, 0.07 + Math.abs(V.z) * 0.5, 0, 0.42 / (1 + y * 3.4), 0.5);
    }
  }

  dispose() {
    this.freed = true;
    super.dispose();
    this.disc.dispose();
    for (const h of this.heroes) h.back.texture.dispose();
    for (const c of this.covers.values()) c.tex?.dispose();
    this.sheet.dispose();
    this.backs?.texture.dispose();
    this.card.texture.dispose();
    this.mark.texture.dispose();
  }
}
