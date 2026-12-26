import * as THREE from 'three';
import type { TechId } from '@/content/tech';
import { Spring } from '../motion/spring.ts';
import { PRINT_AT, createChipMaterial, createLabelMaterial, drawPlate, type Active, type LabelMaterial } from './label';
import { CHIP, STANDS_OUT, chipGeometry } from './chip';
import { drift, shareOut, type Area, type Drift } from './areas.ts';
import { breakRows } from './rows.ts';

/**
 * The technologies behind a piece of work: small components that float round
 * its sculpture, an icon and a name on each (chip.ts, label.ts). They are the
 * same everywhere, and they say nothing else (what a technology was used for
 * is in the case study).
 *
 * - When the visitor arrives they come out of one point of the sculpture, each
 *   on its own curve, one shortly after the other. When the visitor leaves
 *   they go back into it.
 * - Each goes round on a small orbit of its own, in a space that belongs to it
 *   alone (areas.ts).
 * - Under the pointer one tilts a little. Pressed it gives way and turns green
 *   (palette.ts: TECH_ACTIVE). Clicked it goes over once, all the way round its
 *   long axis. It stays green for as long as it is turning or away from its
 *   place: in the hand, let go, and all the way home. Once it has settled it
 *   has its own colours again.
 */

export interface LabelSpot {
  /** where it floats beside the artwork: across from the middle of the platform, and up from it (m) */
  at: [x: number, y: number];
}

interface Item {
  i: number;
  id: TechId;
  group: THREE.Group;
  /** all that is seen of it: this goes over when it is clicked, the group and what the pointer hits stay as they are */
  body: THREE.Group;
  /** a little larger than the piece: it is easier to hit than it is big */
  hit: THREE.Mesh;
  solid: THREE.ShaderMaterial;
  print: LabelMaterial;
  /** half its width (its height is the same for all) */
  hw: number;
  /** where the scene wants it, where it belongs in this window, and the space its middle has there (platform frame) */
  at: THREE.Vector3;
  place: THREE.Vector3;
  area: Area;
  /** how far out it is: 0 inside the sculpture, 1 in its place; and when it sets off (s) */
  out: number;
  want: number;
  delay: number;
  /** away from its place because of a hand: where to, and how fast it moves (room) */
  loose: boolean;
  held: boolean;
  p: THREE.Vector3;
  v: THREE.Vector3;
  aim: THREE.Vector3;
  /** where its place on its orbit was a moment ago (room) */
  home: THREE.Vector3;
  /** a finger or a button is down on it; how long it stays green after that (s); how green it is; how far it is pushed in, and its speed */
  pressed: boolean;
  glow: number;
  on: Active;
  /** 1 while it is away from its place: it is in front of everything then */
  near: Active;
  push: number;
  pushV: number;
  /** how far it has gone over since it was clicked (rad) */
  over: Spring;
  /** turned about its own axes (pitch, yaw, roll), where to, and how fast */
  r: THREE.Vector3;
  to: THREE.Vector3;
  w: THREE.Vector3;
}

/** at size 1 (m): the housing, and all of it with its contacts */
const HIGH = CHIP.high;
const TALL = HIGH + 2 * STANDS_OUT;
/** how high the housing is on the screen (CSS px): a little more in a large window, never too small to read */
const plateHeight = (h: number) => THREE.MathUtils.clamp(15 + h * 0.0142, 25, 30);
const PLATE_COMPACT = 25;
/** each is turned a little toward the sculpture, so that its edge can be seen, and hangs a little askew (radians) */
const TURNED = 0.34;
const LEAN = 0.09;
const ASKEW = 0.035;
/** how far one may go from its place (CSS px): beside the sculpture, and in the rows above it (across: as a share of the air between two); and how much nearer it comes on the way (m) */
const ROAM = { x: 18, y: 10 };
const ROAM_ROWS = { x: 0.26, y: 2 };
const NEARER = 0.06;
/** how much it turns with that (radians) */
const SWAY = { yaw: 0.1, pitch: 0.06, roll: 0.045 };
/** the air round one that no other may be in, how near it may come to anything else, and the air between two in a row: at least, and where there is room (CSS px) */
const AIR = 6;
const CLEAR = 3;
const GAP = 8;
const GAP_WIDE = 20;
/** the room to move in that one looks for where it is crowded (CSS px), and how much further away it would go for more of it (m², in `fence`) */
const ROOMY = [[16, 0], [9, 0.012], [4, 0.04]] as const;
/** seconds from the sculpture to its place, and how much later the next one sets off */
const OUT = 0.62;
const AFTER = 0.035;
const IN = 0.2;
/** seconds until one that was only touched has its own colours again (one that answers without moving is green a little longer), and how long either change of colour takes */
const TAP = 0.1;
const SHOWN = 0.45;
const TURN_GREEN = 0.06;
const TURN_BACK = 0.24;
/** how much smaller it gets under a finger, and how it springs back (Hz, damping) */
const PUSH = 0.05;
const PUSHES = [9, 0.55] as const;
/** the way over: round once within some 0.6 s, quick at first and slower and slower (Hz, damping), a little askew in the middle of it (rad) */
const ONCE = Math.PI * 2;
const OVER = { frequency: 1.7, damping: 0.9 };
const WOBBLE = 0.07;
/** so near to the end of it, it has arrived (rad) */
const ROUND = 0.02;
/** px of margin round its contacts that still count as the piece */
const EASY = 3;

const V = new THREE.Vector3();
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const D = new THREE.Vector3();
const RIGHT = new THREE.Vector3();
const UP = new THREE.Vector3();
const FACING = new THREE.Vector3();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const INV = new THREE.Matrix4();
/** how fast a piece's place is moving */
const HOME = new THREE.Vector3();
const O: Drift = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/** places for n labels when a scene doesn't say: down both sides, none level with another */
function places(n: number): LabelSpot[] {
  return Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? -1 : 1;
    const rows = Math.ceil(n / 2);
    const k = Math.floor(i / 2);
    const t = rows > 1 ? k / (rows - 1) : 0.5;
    return { at: [side * (1.18 + 0.2 * Math.sin(k * 2.1 + (side > 0 ? 0.6 : 2))), 1.38 - t * 0.72 + (side < 0 ? -0.1 : 0)] };
  });
}

/** quick away, slow into its place */
const glide = (k: number) => 1 - (1 - k) ** 3.2;

export class Labels {
  readonly group = new THREE.Group();
  /** what the pointer can hit */
  readonly bodies: THREE.Mesh[] = [];
  private readonly items: Item[] = [];
  private t = 0;
  /** the one under the pointer */
  private under: Item | null = null;
  /** the platform's frame at the last update */
  private readonly frame = new THREE.Matrix4();
  /** where they come from (platform frame) */
  readonly origin = new THREE.Vector3(0, 0.8, 0);
  /** 1 when they float at the sides of the sculpture, 0 in rows above it */
  private beside = 1;
  /** a plate's size in this window, and the size of a CSS pixel where they float (m) */
  private size = 1;
  private px = 0.004;

  private constructor() {
    this.group.name = 'labels';
    this.group.visible = false;
  }

  static async create(tech: readonly TechId[], spots?: readonly LabelSpot[]) {
    const o = new Labels();
    const auto = places(tech.length);
    const items = await Promise.all(tech.map((id, i) => o.make(id, i, spots?.[i] ?? auto[i])));
    o.items.push(...items);
    o.bodies.push(...items.map((it) => it.hit));
    return o;
  }

  private async make(id: TechId, i: number, spot: LabelSpot): Promise<Item> {
    const print = await drawPlate(id);
    const w = HIGH * print.aspect;
    const on: Active = { value: 0 };
    const near: Active = { value: 0 };
    const solid = createChipMaterial(on, near, w);
    const words = createLabelMaterial(print.texture, on, near);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(w, HIGH), words);
    front.position.z = PRINT_AT;
    front.renderOrder = 4;
    const body = new THREE.Group();
    body.add(new THREE.Mesh(chipGeometry(w), solid), front);
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), UNSEEN);
    hit.name = `tech:${id}`;
    const group = new THREE.Group();
    group.add(body, hit);
    this.group.add(group);
    const at = new THREE.Vector3(...spot.at, 0);
    return {
      i, id, group, body, hit, solid, print: words, hw: w / 2, at, place: at.clone(), area: { x0: at.x, x1: at.x, y0: at.y, y1: at.y },
      over: new Spring(0, OVER), out: 0, want: 0, delay: 0, loose: false, held: false,
      p: new THREE.Vector3(), v: new THREE.Vector3(), aim: new THREE.Vector3(), home: new THREE.Vector3(),
      pressed: false, glow: 0, on, near, push: 0, pushV: 0,
      r: new THREE.Vector3(), to: new THREE.Vector3(), w: new THREE.Vector3(),
    };
  }

  private setSize(size: number, px: number) {
    this.size = size;
    this.px = px;
    // the hit area is measured in pixels, whatever the piece's size
    for (const it of this.items) it.hit.scale.set(it.hw * 2 + (4 * EASY * px) / size, TALL + (2 * EASY * px) / size, 1);
  }

  /**
   * A new window. `px` is the size of a CSS pixel where the labels float (m),
   * `height` the window's; `keep` moves a place until a piece of this half
   * width and half height is in the clear there. `on` says how much of the
   * sculpture such a piece would lie on.
   */
  fence(px: number, height: number, keep: (at: THREE.Vector3, hw: number, hh: number) => void, on: (x: number, y: number, hw: number, hh: number) => number = () => 0) {
    this.setSize((plateHeight(height) * px) / HIGH, px);
    this.beside = 1;
    const { items, size } = this;
    const tall = TALL * size;
    const hh = tall / 2 + CLEAR * px;
    const moved = new Set<Item>();
    for (const it of items) {
      it.place.copy(it.at);
      keep(it.place, it.hw * size + CLEAR * px, hh);
      if (it.place.distanceTo(it.at) > 0.01) moved.add(it);
    }
    // where it is crowded one may have come to lie on the sculpture, or on another one: it takes the nearest place that
    // is free, and rather one with room to move in. Those that could stay where the scene wants them choose first, then
    // the widest: it is the hardest to find a place for
    const fixed: Item[] = [];
    const meets = (it: Item, x: number, y: number, m: number) =>
      fixed.some((b) => Math.abs(x - b.place.x) < (it.hw + b.hw) * size + (2 * AIR + m) * px && Math.abs(y - b.place.y) < tall + (2 * AIR + m * 0.6) * px);
    for (const it of [...items.filter((o) => !moved.has(o)), ...[...moved].sort((a, b) => b.hw - a.hw)]) {
      const hw = it.hw * size;
      const { x: x0, y: y0 } = it.place;
      // (touching the sculpture is no reason to move)
      if (meets(it, x0, y0, ROOMY[2][0]) || on(x0, y0, hw, tall / 2) > 2) {
        let least = Infinity;
        for (const [m, less] of ROOMY)
          for (let dy = -0.6; dy <= 0.9; dy += 0.03)
            for (let dx = -0.75; dx <= 0.75; dx += 0.03) {
              // (rather higher up than further down, where the title is)
              const cost = dx * dx + dy * dy * (dy < 0 ? 2.4 : 1) + less;
              if (cost >= least || y0 + dy < Math.min(y0, 0.55)) continue;
              V.set(x0 + dx, y0 + dy, it.place.z);
              keep(V, hw + CLEAR * px, hh);
              if (Math.abs(V.x - x0 - dx) + Math.abs(V.y - y0 - dy) > 1e-6) continue;
              if (meets(it, V.x, V.y, m) || on(V.x, V.y, hw + (CLEAR + m / 2) * px, tall / 2 + (CLEAR + m * 0.3) * px) > 0) continue;
              least = cost;
              A.copy(V);
            }
        if (least < Infinity) it.place.copy(A);
      }
      fixed.push(it);
    }
    // and none of them over another
    for (let round = 0; round < 24; round++) {
      let moved = false;
      for (const a of items)
        for (const b of items) {
          if (b.i <= a.i) continue;
          const x = Math.abs(a.place.x - b.place.x) - (a.hw + b.hw) * this.size - 10 * px;
          const y = Math.abs(a.place.y - b.place.y) - tall - 10 * px;
          if (x >= 0 || y >= 0) continue;
          const [up, down] = a.place.y >= b.place.y ? [a, b] : [b, a];
          up.place.y += -y / 2 + 1e-4;
          down.place.y -= -y / 2 + 1e-4;
          keep(up.place, up.hw * this.size + CLEAR * px, hh);
          moved = true;
        }
      if (!moved) break;
    }
    // what is left round them they share out among themselves
    const pieces = items.map((it) => ({ x: it.place.x, y: it.place.y, hw: it.hw * size + AIR * px, hh: tall / 2 + AIR * px }));
    const less = (AIR - CLEAR) * px;
    const least = pieces.map((p) => on(p.x, p.y, p.hw - less, p.hh - less));
    const areas = shareOut(pieces, px, { x: ROAM.x * px, y: ROAM.y * px }, ({ x0, x1, y0, y1 }, i) => {
      const [hw, high] = [(x1 - x0) / 2, (y1 - y0) / 2];
      const [x, y] = [x0 + hw, y0 + high];
      keep(V.set(x, y, items[i].place.z), hw - less, high - less);
      return Math.abs(V.x - x) + Math.abs(V.y - y) < 1e-6 && on(x, y, hw - less, high - less) <= least[i];
    });
    items.forEach((it, i) => (it.area = areas[i]));
  }

  /**
   * A narrow screen has no room beside the artwork: they stand in a row or two
   * above it. `wide` is how much there is from side to side, `from` how high
   * up they begin (m). Returns how high they reach.
   */
  rows(wide: number, px: number, from: number) {
    const { items } = this;
    const widths = items.map((it) => it.hw * 2);
    const { size, first } = breakRows(widths, wide, GAP * px, (PLATE_COMPACT * px) / HIGH, 0.9);
    this.setSize(size, px);
    this.beside = 0;
    const split = [items.slice(0, first), items.slice(first)].filter((row) => row.length);
    const high = TALL * size;
    const line = high + 4 * px;
    const filled = (row: Item[]) => row.reduce((s, it) => s + widths[it.i] * size, 0);
    const gap = Math.max(GAP * px, Math.min(GAP_WIDE * px, ...split.map((row) => (wide - filled(row)) / Math.max(1, row.length - 1))));
    const [rx, ry] = [ROAM_ROWS.x * gap, ROAM_ROWS.y * px];
    split.forEach((row, r) => {
      let x = -(filled(row) + gap * (row.length - 1)) / 2;
      for (const it of row) {
        const w = widths[it.i] * size;
        it.place.set(x + w / 2, from + high / 2 + (split.length - 1 - r) * line, 0.05);
        it.area = { x0: it.place.x - rx, x1: it.place.x + rx, y0: it.place.y - ry, y1: it.place.y + ry };
        x += w + gap;
      }
    });
    return from + high + (split.length - 1) * line;
  }

  /** they come out of the sculpture, one after another */
  launch(delay = 0) {
    for (const it of this.items) {
      it.want = 1;
      it.delay = it.out > 0 ? 0 : delay + it.i * AFTER;
      this.calm(it);
    }
  }

  /** and go back into it */
  tuck() {
    for (const it of this.items) {
      it.want = 0;
      it.delay = 0;
      it.held = it.loose = it.pressed = false;
    }
    this.under = null;
  }

  /** nobody has touched it */
  private calm(it: Item) {
    it.held = it.loose = it.pressed = false;
    it.glow = it.push = it.pushV = it.on.value = 0;
    it.over.snap(0);
  }

  /** on their way out or back */
  get flying() {
    return this.items.some((it) => it.delay > 0 || it.out !== it.want);
  }

  /** everything in its place at once, or gone (reduced motion) */
  settle(out: boolean, frame: THREE.Matrix4) {
    this.frame.copy(frame);
    this.under = null;
    for (const it of this.items) {
      it.want = it.out = out ? 1 : 0;
      it.delay = 0;
      this.calm(it);
      it.r.set(0, 0, 0);
      it.to.set(0, 0, 0);
      it.w.set(0, 0, 0);
    }
  }

  /** the pointer is on this one (or on none), at this point of the room */
  hover(o: THREE.Object3D | null, at?: THREE.Vector3) {
    const it = (this.under = this.items.find((x) => x.hit === o) ?? null);
    if (!it || !at) return;
    // it gives way where it is touched
    V.copy(at).applyMatrix4(INV.copy(it.group.matrixWorld).invert());
    it.to.set(-THREE.MathUtils.clamp(V.y / (HIGH / 2), -1, 1) * 0.16, THREE.MathUtils.clamp(V.x / it.hw, -1, 1) * 0.17, 0);
  }

  /** it was clicked at this point of the room: it goes over once, the way it was pushed. With reduced motion its colour is the answer */
  flip(o: THREE.Object3D, at: THREE.Vector3, reduced = false) {
    const it = this.items.find((x) => x.hit === o);
    if (!it || it.out < 1 || it.loose) return;
    if (reduced) {
      it.glow = SHOWN;
      return;
    }
    const { over } = it;
    // one that is still going round has another round added to it, but never more than that
    const left = over.target - over.value;
    if (Math.abs(left) > ONCE * 0.6) return;
    const way = over.settled ? (V.copy(at).applyMatrix4(INV.copy(it.group.matrixWorld).invert()).y > 0 ? -1 : 1) : Math.sign(over.target);
    over.target += way * ONCE;
  }

  /** a finger or a button goes down on one, or comes up again */
  press(o: THREE.Object3D, on: boolean) {
    const it = this.items.find((x) => x.hit === o);
    if (!it || it.pressed === on) return;
    it.pressed = on;
    it.glow = Math.max(it.glow, TAP);
  }

  /** take one by the hand; the returned grab moves it, and lets it glide back */
  grab(o: THREE.Object3D, at: THREE.Vector3) {
    const it = this.items.find((x) => x.hit === o);
    if (!it || it.out < 1) return null;
    const off = it.p.clone().sub(at);
    it.held = it.loose = true;
    it.aim.copy(it.p);
    return {
      move: (to: THREE.Vector3) => it.aim.copy(to).add(off),
      release: () => {
        it.held = false;
        it.v.clampLength(0, 2.4);
      },
    };
  }

  /**
   * dt: real time; still: the scenes' own time (0 while they are paused).
   * `frame` is the platform's frame in the room, `alive` how much they move by
   * themselves (0 with reduced motion).
   */
  update(dt: number, still: number, frame: THREE.Matrix4, camera: THREE.PerspectiveCamera, alive: number) {
    this.frame.copy(frame);
    this.t += still;
    const any = this.items.some((it) => it.want > 0 || it.out > 0);
    this.group.visible = any;
    if (!any || dt <= 0) return;
    camera.matrixWorld.extractBasis(RIGHT, UP, FACING);
    const { px, t, beside } = this;
    const eye = camera.position;

    for (const it of this.items) {
      const g = it.group;
      if (it.delay > 0) {
        it.delay -= dt;
        g.visible = false;
        continue;
      }
      it.out = it.want ? Math.min(1, it.out + dt / OUT) : Math.max(0, it.out - dt / IN);
      g.visible = it.out > 0;
      if (!g.visible) continue;

      // its place: somewhere on its orbit
      const { area } = it;
      drift(it.i, t, O);
      A.set((area.x0 + area.x1 + (area.x1 - area.x0) * O.x * alive) / 2, (area.y0 + area.y1 + (area.y1 - area.y0) * O.y * alive) / 2, it.place.z + NEARER * O.z * beside * alive);
      A.applyMatrix4(frame);
      HOME.copy(A).sub(it.home).divideScalar(dt).clampLength(0, 60 * px);
      it.home.copy(A);
      if (it.out < 1) {
        // out of the sculpture on a curve, and back into it the short way
        const k = it.want ? glide(it.out) : it.out * it.out;
        B.copy(this.origin).applyMatrix4(frame);
        C.copy(A).sub(B);
        const far = C.length();
        // up first, then round to its side
        D.copy(B).addScaledVector(C, 0.42).addScaledVector(UP, far * (0.3 + ((it.i * 17) % 5) * 0.035));
        D.addScaledVector(RIGHT, (it.i % 2 ? -1 : 1) * far * 0.06).addScaledVector(FACING, far * 0.12);
        const m = 1 - k;
        it.p.copy(B).multiplyScalar(m * m).addScaledVector(D, 2 * m * k).addScaledVector(A, k * k);
        it.v.set(0, 0, 0);
      } else if (it.loose) {
        // in the hand it keeps up with it; let go it glides home, and into step with a home that goes on moving
        const to = it.held ? C.copy(it.aim).addScaledVector(FACING, 0.12) : A;
        if (it.held) HOME.set(0, 0, 0);
        const w = 2 * Math.PI * (it.held ? 9 : 1.25);
        const z = it.held ? 1 : 0.82;
        const steps = Math.max(1, Math.ceil(dt / 0.006));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          V.copy(to).sub(it.p).multiplyScalar(w * w).addScaledVector(it.v, -2 * z * w).addScaledVector(HOME, 2 * z * w);
          it.v.addScaledVector(V, h);
          it.p.addScaledVector(it.v, h);
        }
        if (!it.held && it.p.distanceTo(A) < px * 0.6 && it.v.distanceTo(HOME) < px * 14) it.loose = false;
      } else {
        it.p.copy(A);
        it.v.set(0, 0, 0);
      }

      it.near.value = it.loose ? 1 : 0;

      // round it goes. Where it ends is where it began
      it.over.step(dt);
      const going = Math.abs(it.over.target - it.over.value) > ROUND || Math.abs(it.over.velocity) > ROUND * 20;
      if (it.over.settled) it.over.snap(0);

      // green from the moment it is pressed until it has settled in its place again
      const active = it.pressed || it.loose || going || (it.glow -= dt) > 0;
      if (it.pressed || it.loose) it.glow = it.loose ? 0 : TAP;
      it.on.value = active ? Math.min(1, it.on.value + dt / TURN_GREEN) : Math.max(0, it.on.value - dt / TURN_BACK);
      for (let left = dt; left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        const w = 2 * Math.PI * PUSHES[0];
        it.pushV += (((it.pressed ? 1 : 0) - it.push) * w * w - 2 * PUSHES[1] * w * it.pushV) * h;
        it.push += it.pushV * h;
      }

      // how it is turned: under the pointer as it is touched, in the hand as it is moved
      if (it.loose) it.to.set(THREE.MathUtils.clamp(-it.v.dot(UP) * 0.09, -0.24, 0.24), THREE.MathUtils.clamp(it.v.dot(RIGHT) * 0.1, -0.3, 0.3), THREE.MathUtils.clamp(-it.v.dot(RIGHT) * 0.05, -0.16, 0.16));
      else if (it !== this.under || going) it.to.set(0, 0, 0);
      const wr = 2 * Math.PI * 2.6;
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        V.copy(it.to).sub(it.r).multiplyScalar(wr * wr).addScaledVector(it.w, -2 * 0.8 * wr);
        it.w.addScaledVector(V, h);
        it.r.addScaledVector(it.w, h);
      }

      g.position.copy(it.p);
      // it faces the viewer, not quite all the way, and never holds perfectly still
      const sway = (it === this.under || it.loose ? 0.25 : 1) * alive;
      const askew = ASKEW * (((it.i * 7) % 5) / 2 - 1) * beside;
      const yaw = Math.atan2(eye.x - it.p.x, eye.z - it.p.z) * 0.8;
      const pitch = -Math.atan2(eye.y - it.p.y, Math.hypot(eye.x - it.p.x, eye.z - it.p.z)) * 0.8;
      const fresh = 1 - glide(it.out);
      E.set(
        pitch + it.r.x + LEAN * beside + O.pitch * SWAY.pitch * sway,
        yaw + it.r.y - Math.sign(it.place.x) * TURNED * beside + O.yaw * SWAY.yaw * sway + fresh * (it.i % 2 ? -0.9 : 0.9),
        it.r.z + askew + O.roll * SWAY.roll * sway,
        'YXZ',
      );
      g.quaternion.copy(Q.setFromEuler(E));
      it.body.rotation.set(it.over.value, 0, Math.sin(it.over.value) * WOBBLE);
      g.scale.setScalar(this.size * Math.min(1, 0.2 + 0.8 * glide(Math.min(1, it.out * 1.5))) * (1 - PUSH * it.push));
      it.print.uniforms.uOpacity.value = Math.min(1, it.out * 2.5);
    }
  }

  dispose() {
    for (const it of this.items) {
      it.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      it.print.uniforms.uMap.value.dispose();
      it.print.dispose();
      it.solid.dispose();
    }
    this.group.removeFromParent();
  }
}
