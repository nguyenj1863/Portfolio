import * as THREE from 'three';
import type { TechId } from '@/content/tech';
import { createLabelMaterial, createPlateMaterial, drawPlate, type Active, type LabelMaterial } from './label';
import { breakRows } from './rows.ts';

/**
 * The technologies behind a piece of work: small nameplates that float round
 * its sculpture, an icon and a name on each. They are the same everywhere, and
 * they say nothing else (what a technology was used for is in the case study).
 *
 * - When the visitor arrives they come out of one point of the sculpture, each
 *   on its own curve, one shortly after the other. When the visitor leaves
 *   they go back into it.
 * - They float: a few pixels up and down and a few degrees, none in step with
 *   another.
 * - Under the pointer one tilts a little. Pressed it gives way and turns green
 *   (palette.ts: TECH_ACTIVE), and it stays green for as long as it is away
 *   from its place: in the hand, let go, and all the way home. Once it has
 *   settled there it has its own colours again.
 */

export interface LabelSpot {
  /** where it floats beside the artwork, from the middle of the platform (m) */
  at: [number, number, number];
}

interface Item {
  i: number;
  id: TechId;
  group: THREE.Group;
  /** a little larger than the plate: it is easier to hit than it is big */
  hit: THREE.Mesh;
  solid: THREE.ShaderMaterial;
  print: LabelMaterial;
  /** half its width (its height is the same for all) */
  hw: number;
  /** where the scene wants it, and where it is in this window (platform frame) */
  at: THREE.Vector3;
  place: THREE.Vector3;
  phase: number;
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
  /** a finger or a button is down on it; how long it stays green after that (s); how green it is; how far it is pushed in, and its speed */
  pressed: boolean;
  glow: number;
  on: Active;
  push: number;
  pushV: number;
  /** turned about its own axes (pitch, yaw, roll), where to, and how fast */
  r: THREE.Vector3;
  to: THREE.Vector3;
  w: THREE.Vector3;
}

/** a plate at size 1 (m): height, depth, and what is rounded off */
const HIGH = 0.1;
const DEEP = 0.034;
const BEVEL = 0.0025;
const ROUND = 0.021;
/** how high a plate is on the screen (CSS px): a little more in a large window, never too small to read */
const plateHeight = (h: number) => THREE.MathUtils.clamp(15 + h * 0.0142, 25, 30);
const PLATE_COMPACT = 26;
/** each is turned a little toward the sculpture, so that its edge can be seen (radians) */
const TURNED = 0.34;
const LEAN = 0.09;
/** seconds from the sculpture to its place, and how much later the next one sets off */
const OUT = 0.62;
const AFTER = 0.035;
const IN = 0.2;
/** seconds until one that was only tapped has its own colours again, and how long either change of colour takes */
const TAP = 0.17;
const TURN_GREEN = 0.05;
const TURN_BACK = 0.13;
/** how much smaller it gets under a finger, and how it springs back (Hz, damping) */
const PUSH = 0.055;
const PUSHES = [9, 0.55] as const;
/** px of margin round a plate that still count as the plate */
const EASY = 7;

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
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/** places for n labels when a scene doesn't say: down both sides, none level with another */
function places(n: number): LabelSpot[] {
  return Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? -1 : 1;
    const rows = Math.ceil(n / 2);
    const k = Math.floor(i / 2);
    const t = rows > 1 ? k / (rows - 1) : 0.5;
    return { at: [side * (1.18 + 0.2 * Math.sin(k * 2.1 + (side > 0 ? 0.6 : 2))), 1.38 - t * 0.72 + (side < 0 ? -0.1 : 0), 0.2 - 0.3 * t] };
  });
}

function plateShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** quick away, slow into its place */
const glide = (k: number) => 1 - (1 - k) ** 3.2;

export class Labels {
  readonly group = new THREE.Group();
  /** what the pointer can hit */
  readonly bodies: THREE.Mesh[] = [];
  private readonly items: Item[] = [];
  private t = 0;
  private over: Item | null = null;
  /** the one whose technology is at work in the sculpture */
  active: TechId | null = null;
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
    const plate = new THREE.ExtrudeGeometry(plateShape(w - BEVEL * 2, HIGH - BEVEL * 2, ROUND), {
      depth: DEEP - BEVEL * 2,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelSegments: 2,
      curveSegments: 6,
    });
    plate.translate(0, 0, -DEEP / 2 + BEVEL);
    const on: Active = { value: 0 };
    const solid = createPlateMaterial(on);
    const words = createLabelMaterial(print.texture, on);
    const body = new THREE.Mesh(plate, solid);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(w, HIGH), words);
    front.position.z = DEEP / 2 + 0.0012;
    front.renderOrder = 4;
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), UNSEEN);
    hit.name = `tech:${id}`;
    const group = new THREE.Group();
    group.add(body, front, hit);
    this.group.add(group);
    const at = new THREE.Vector3(...spot.at);
    return {
      i, id, group, hit, solid, print: words, hw: w / 2, at, place: at.clone(), phase: i * 2.4 + 0.7,
      out: 0, want: 0, delay: 0, loose: false, held: false,
      p: new THREE.Vector3(), v: new THREE.Vector3(), aim: new THREE.Vector3(),
      pressed: false, glow: 0, on, push: 0, pushV: 0,
      r: new THREE.Vector3(), to: new THREE.Vector3(), w: new THREE.Vector3(),
    };
  }

  private setSize(size: number, px: number) {
    this.size = size;
    this.px = px;
    // the hit area is measured in pixels, whatever the plate's size
    for (const it of this.items) it.hit.scale.set(it.hw * 2 + (2 * EASY * px) / size, HIGH + (2 * EASY * px) / size, 1);
  }

  /**
   * A new window. `px` is the size of a CSS pixel where the labels float (m),
   * `height` the window's; `keep` moves a place until a plate of this half
   * width and half height is in the clear there. `on` says how much of the
   * sculpture such a plate would lie on.
   */
  fence(px: number, height: number, keep: (at: THREE.Vector3, hw: number, hh: number) => void, on: (x: number, y: number, hw: number, hh: number) => number = () => 0) {
    this.setSize((plateHeight(height) * px) / HIGH, px);
    this.beside = 1;
    const { items, size } = this;
    const hh = (HIGH / 2) * size + 5 * px;
    const moved: Item[] = [];
    for (const it of items) {
      it.place.copy(it.at);
      keep(it.place, it.hw * size + 4 * px, hh);
      if (it.place.distanceTo(it.at) > 0.01) moved.push(it);
    }
    // one that had to move may have come to lie on the sculpture, or on another label: it takes the nearest place that is free
    const over = (a: Item, x: number, y: number, b: Item) => Math.abs(x - b.place.x) < (a.hw + b.hw) * size + 10 * px && Math.abs(y - b.place.y) < HIGH * size + 12 * px;
    const fixed = items.filter((it) => !moved.includes(it));
    for (const it of moved) {
      const hw = it.hw * size;
      const { x: x0, y: y0 } = it.place;
      const free = (x: number, y: number, m: number, little = 0) => on(x, y, hw + m * px, hh - 5 * px + m * px) <= little && !fixed.some((b) => over(it, x, y, b));
      // (touching it is no reason to move)
      if (!free(x0, y0, 0, 2)) {
        let least = Infinity;
        for (let dy = -0.6; dy <= 0.9; dy += 0.03)
          for (let dx = -0.75; dx <= 0.75; dx += 0.03) {
            // (rather higher up than further down, where the title is)
            const cost = dx * dx + dy * dy * (dy < 0 ? 2.4 : 1);
            if (cost >= least || y0 + dy < Math.min(y0, 0.55)) continue;
            V.set(x0 + dx, y0 + dy, it.place.z);
            keep(V, hw + 4 * px, hh);
            if (Math.abs(V.x - x0 - dx) + Math.abs(V.y - y0 - dy) > 1e-6 || !free(V.x, V.y, 7)) continue;
            least = cost;
            it.place.copy(V);
          }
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
          const y = Math.abs(a.place.y - b.place.y) - HIGH * this.size - 12 * px;
          if (x >= 0 || y >= 0) continue;
          const [up, down] = a.place.y >= b.place.y ? [a, b] : [b, a];
          up.place.y += -y / 2 + 1e-4;
          down.place.y -= -y / 2 + 1e-4;
          keep(up.place, up.hw * this.size + 4 * px, hh);
          moved = true;
        }
      if (!moved) break;
    }
  }

  /**
   * A narrow screen has no room beside the artwork: they stand in a row or two
   * above it. `wide` is how much there is from side to side, `from` how high
   * up they begin (m). Returns how high they reach.
   */
  rows(wide: number, px: number, from: number) {
    const { items } = this;
    const gap = 8 * px;
    const widths = items.map((it) => it.hw * 2);
    const { size, first } = breakRows(widths, wide, gap, (PLATE_COMPACT * px) / HIGH, 0.9);
    this.setSize(size, px);
    this.beside = 0;
    const split = [items.slice(0, first), items.slice(first)].filter((row) => row.length);
    const high = HIGH * size;
    const line = high + 11 * px;
    split.forEach((row, r) => {
      const own = row.reduce((s, it) => s + widths[it.i] * size, 0);
      let x = -(own + gap * (row.length - 1)) / 2;
      for (const it of row) {
        const w = widths[it.i] * size;
        it.place.set(x + w / 2, from + high / 2 + (split.length - 1 - r) * line, 0.05);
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
    this.over = null;
  }

  /** nobody has touched it */
  private calm(it: Item) {
    it.held = it.loose = it.pressed = false;
    it.glow = it.push = it.pushV = it.on.value = 0;
  }

  /** on their way out or back */
  get flying() {
    return this.items.some((it) => it.delay > 0 || it.out !== it.want);
  }

  /** everything in its place at once, or gone (reduced motion) */
  settle(out: boolean, frame: THREE.Matrix4) {
    this.frame.copy(frame);
    this.over = null;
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
    this.over = this.items.find((it) => it.hit === o) ?? null;
    if (!this.over || !at) return;
    // it gives way where it is touched
    V.copy(at).applyMatrix4(INV.copy(this.over.group.matrixWorld).invert());
    this.over.to.set(-THREE.MathUtils.clamp(V.y / (HIGH / 2), -1, 1) * 0.16, THREE.MathUtils.clamp(V.x / this.over.hw, -1, 1) * 0.17, 0);
  }

  /** which technology this is the label of */
  tech(o: THREE.Object3D) {
    return this.items.find((x) => x.hit === o)?.id ?? null;
  }

  /** a finger or a button goes down on one, or comes up again */
  press(o: THREE.Object3D, on: boolean) {
    const it = this.items.find((x) => x.hit === o);
    if (!it || it.pressed === on) return;
    it.pressed = on;
    it.glow = TAP;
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
   * `frame` is the platform's frame in the room, `drift` how much they float
   * (0 with reduced motion).
   */
  update(dt: number, still: number, frame: THREE.Matrix4, camera: THREE.PerspectiveCamera, drift: number) {
    this.frame.copy(frame);
    this.t += still;
    const any = this.items.some((it) => it.want > 0 || it.out > 0);
    this.group.visible = any;
    if (!any || dt <= 0) return;
    camera.matrixWorld.extractBasis(RIGHT, UP, FACING);
    const { px, t } = this;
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

      // its place, a little above or below it: each at its own pace
      const own = 0.62 + ((it.i * 37) % 11) * 0.03;
      const float = 2.4 + ((it.i * 13) % 5) * 0.35;
      A.copy(it.place);
      A.y += Math.sin(t * own + it.phase) * float * px * drift;
      A.x += Math.sin(t * own * 0.53 + it.phase * 1.7) * 1.4 * px * drift;
      A.applyMatrix4(frame);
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
        // in the hand it keeps up with it; let go it glides home
        const to = it.held ? C.copy(it.aim).addScaledVector(FACING, 0.12) : A;
        const w = 2 * Math.PI * (it.held ? 9 : 1.25);
        const z = it.held ? 1 : 0.82;
        const steps = Math.max(1, Math.ceil(dt / 0.006));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          V.copy(to).sub(it.p).multiplyScalar(w * w).addScaledVector(it.v, -2 * z * w);
          it.v.addScaledVector(V, h);
          it.p.addScaledVector(it.v, h);
        }
        if (!it.held && it.p.distanceTo(A) < px * 0.5 && it.v.length() < px * 14) it.loose = false;
      } else {
        it.p.copy(A);
        it.v.set(0, 0, 0);
      }

      // green from the moment it is pressed until it has settled in its place again
      const active = it.pressed || it.loose || it.id === this.active || (it.glow -= dt) > 0;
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
      else if (it !== this.over) it.to.set(0, 0, 0);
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
      const calm = (it === this.over || it.loose ? 0.25 : 1) * drift;
      const yaw = Math.atan2(eye.x - it.p.x, eye.z - it.p.z) * 0.8;
      const pitch = -Math.atan2(eye.y - it.p.y, Math.hypot(eye.x - it.p.x, eye.z - it.p.z)) * 0.8;
      const fresh = 1 - glide(it.out);
      E.set(
        pitch + it.r.x + LEAN * this.beside + Math.sin(t * own * 0.8 + it.phase * 2.1) * 0.03 * calm,
        yaw + it.r.y - Math.sign(it.place.x) * TURNED * this.beside + Math.sin(t * own * 0.6 + it.phase * 1.3) * 0.05 * calm + fresh * (it.i % 2 ? -0.9 : 0.9),
        it.r.z + Math.sin(t * own * 0.7 + it.phase) * 0.022 * calm,
        'YXZ',
      );
      g.quaternion.copy(Q.setFromEuler(E));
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
