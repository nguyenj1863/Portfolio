import * as THREE from 'three';
import { shelf } from '../../shelf';
import { Spring } from '../../motion/spring';
import { Sculpture, toward } from './kit';
import { loadRecords, type Records } from './music';
import { loadIsle } from './shelf.isle';
import { loadTreats } from './shelf.turtle';
import { KINDS, NARROW, Ring, STANDS, nowhere, place, type Kind, type Place } from './shelf.ring.ts';
import type { Action, EnterMode, Hand, Motion, Part, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Off the Clock: a crate of records, a turtle that fishes in a latte, and an
 * island out of a game. All three are always there. The one that is chosen
 * stands in front, the others behind it on either side, and choosing another
 * one turns the ring they stand on (shelf.ring.ts).
 *
 * Which one it is, the page's words and the stage agree on (lib/shelf.ts).
 */

/** one of the three, in its own frame: the scene puts it on the ring, and as large as it should be */
export interface Exhibit {
  readonly group: THREE.Group;
  /** what answers the pointer while it is in front */
  readonly parts: Part[];
  /** the same for a keyboard */
  readonly action: Action;
  /** the space it takes up, as a few plain shapes nobody sees: what a pointer finds of it at the side */
  readonly body: THREE.Mesh[];
  /** how much of it is there: 1 whole, 0 nothing yet */
  assemble(k: number): void;
  /** a visitor has come to the page */
  begin(mode: EnterMode): void;
  /** the visitor has gone */
  leave(): void;
  /** it is about to go to the side: whatever has been done to it goes back */
  aside(): void;
  /** `live`: it is in front, and somebody looks at it; `near`: how much it is in front (0..1) */
  step(dt: number, t: number, live: boolean, m: Motion, near: number): void;
  /** on the platform, in its own frame */
  shadows(pen: ShadowPen): void;
  dispose(): void;
}

/** one at the side comes a little nearer under the pointer: this much larger */
const EAGER = 0.05;
/** how soon one that was turned by hand shows its front again (1/s) */
const BACK = 5;

const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
/** a shape for `Exhibit.body` */
export function solid(geometry: THREE.BufferGeometry, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geometry, UNSEEN);
  m.position.set(x, y, z);
  return m;
}

export async function createShelf(ctx: SceneContext): Promise<StageScene> {
  const [music, food, making] = await Promise.all([loadRecords(ctx, STANDS.music.size), loadTreats(ctx, STANDS.food.size), loadIsle(ctx)]);
  return new Shelf(ctx, { music, food, making });
}

interface Stand {
  readonly it: Exhibit;
  readonly at: Place;
  /** how far it is turned by hand (rad), and whether it is on its way back from that */
  own: number;
  back: boolean;
  readonly eager: Spring;
  /** what the pointer finds of it: while it is in front, and at the side */
  readonly front: Part[];
  readonly side: Part;
  /** how large it stands at the moment */
  size: number;
}

const PLACE = new THREE.Vector3();
const M = new THREE.Matrix4();

class Shelf extends Sculpture {
  readonly tall = 1.62;
  /** only the one in front turns with the visitor's hand */
  readonly turnsOne = true;
  private readonly ring = new Ring(shelf.kind);
  private readonly stands: Record<Kind, Stand>;
  /** how far the visitor's hand had turned the table in the last frame (rad), and how fast it was (rad/s) */
  private yaw = 0;
  private yawV = 0;
  /** it still runs on from a push that was for the one that has gone to the side */
  private spent = false;

  constructor(
    ctx: SceneContext,
    private readonly all: Record<Kind, Exhibit>,
  ) {
    super(ctx);
    this.stands = Object.fromEntries(KINDS.map((kind) => [kind, this.stand(kind, all[kind])])) as Record<Kind, Stand>;
    this.origin.set(0, 0.9, 0);
    this.offer();
    this.pose();
  }

  private stand(kind: Kind, it: Exhibit): Stand {
    const s: Stand = {
      it,
      at: nowhere(),
      own: 0,
      back: false,
      eager: new Spring(0, { frequency: 2.4, damping: 0.8 }),
      size: 1,
      // what it does itself is for when it is in front, and there
      front: it.parts.map((p) => ({
        ...p,
        click: p.click && ((at) => this.live(kind) && p.click!(at)),
        hover: (on) => p.hover?.(on && this.live(kind)),
        grab:
          p.grab &&
          ((hand, pointer) => {
            if (!this.live(kind)) return null;
            const g = p.grab!(this.inside(kind, hand), pointer);
            return g && { move: (h, q) => g.move(this.inside(kind, h), q), release: (h, q) => g.release(this.inside(kind, h), q) };
          }),
      })),
      side: { meshes: it.body, cursor: 'pointer', click: () => shelf.show(kind), hover: (on) => (s.eager.target = on ? 1 : 0) },
    };
    for (const m of it.body) {
      it.group.add(m);
      const { raycast } = m;
      // (what the one in front hides of it isn't there for a pointer)
      m.raycast = (ray, hits) => {
        const mine: THREE.Intersection[] = [];
        raycast.call(m, ray, mine);
        if (!mine.length || this.front === kind) return;
        const before: THREE.Intersection[] = [];
        for (const b of this.all[this.front].body) THREE.Mesh.prototype.raycast.call(b, ray, before);
        if (!before.some((b) => b.distance < mine[0].distance)) hits.push(...mine);
      };
    }
    this.art.add(it.group);
    return s;
  }

  private get front() {
    return this.ring.front;
  }

  /** it is on its way, or somebody has asked for it: nothing else should be done meanwhile that takes long */
  get moving() {
    return !this.ring.still;
  }

  /** the one on that side comes to the front */
  swipe(d: 1 | -1) {
    shelf.show(KINDS[(KINDS.indexOf(this.front) + d + KINDS.length) % KINDS.length]);
  }

  private live(kind: Kind) {
    return this.here && this.ring.still && this.front === kind;
  }

  /** a hand, as the one that stands there sees it */
  private inside(kind: Kind, hand: Hand): Hand {
    const { group } = this.all[kind];
    M.copy(group.matrix).invert();
    return { at: hand.at.clone().applyMatrix4(M), v: hand.v.clone().transformDirection(M).multiplyScalar(hand.v.length() / this.stands[kind].size) };
  }

  /** what can be done now, by hand and by keyboard */
  private offer() {
    const { front } = this;
    this.parts.splice(0, this.parts.length, ...this.stands[front].front, ...KINDS.filter((k) => k !== front).map((k) => this.stands[k].side));
    this.actions.splice(0, 9, this.all[front].action);
    this.ctx.changed();
  }

  private tint() {
    this.ctx.tint(this.front === 'music' ? (this.all.music as Records).tint : null);
  }

  assemble(k: number) {
    for (const kind of KINDS) this.all[kind].assemble(k);
  }

  protected begin(mode: EnterMode) {
    const was = this.front;
    this.ring.set(shelf.kind);
    if (was !== this.front) this.offer();
    for (const kind of KINDS) {
      const s = this.stands[kind];
      s.own = 0;
      s.back = false;
      s.eager.snap(0);
      s.it.begin(kind === this.front ? mode : 'still');
    }
    this.yaw = this.motion.yaw;
    this.tint();
    this.pose();
  }

  leave() {
    super.leave();
    for (const kind of KINDS) this.all[kind].leave();
  }

  protected tick(dt: number, m: Motion) {
    const { ring } = this;
    const was = this.front;
    if (was !== shelf.kind) {
      // (without motion it is there at once)
      if (this.reduced || !dt) ring.set(shelf.kind);
      else ring.show(shelf.kind);
      this.all[was].aside();
      for (const kind of KINDS) Object.assign(this.stands[kind], { back: true, own: wrap(this.stands[kind].own) });
      this.stands[this.front].eager.target = 0;
      this.spent = true;
      this.offer();
      this.tint();
    }
    ring.step(dt);
    const turned = m.yaw - this.yaw;
    this.yaw = m.yaw;
    if (m.held || !m.yawV || Math.abs(m.yawV) > Math.abs(this.yawV) + 1e-4) this.spent = false;
    this.yawV = m.yawV;
    const it = this.stands[this.front];
    if (turned && !this.spent) {
      it.own += turned;
      it.back = false;
    }
    for (const kind of KINDS) {
      const s = this.stands[kind];
      if (s.back) s.own = this.reduced || !dt ? 0 : toward(s.own, 0, BACK, dt);
      s.eager.step(dt);
    }
    this.pose();
    for (const kind of KINDS) this.all[kind].step(dt, this.t, this.live(kind), this.seen(kind, m), this.stands[kind].at.near);
  }

  /** how the plate moves, for one that is turned on it */
  private seen(kind: Kind, m: Motion): Motion {
    const a = this.stands[kind].at.yaw + this.stands[kind].own;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return { ...m, ax: m.ax * c - m.az * s, az: m.ax * s + m.az * c };
  }

  private pose() {
    const room = this.ctx.compact() ? NARROW : 1;
    for (const kind of KINDS) {
      const s = this.stands[kind];
      const { at } = s;
      const { x, z } = STANDS[kind];
      place(kind, this.ring.from(kind), room, at);
      s.size = at.size * (1 + EAGER * s.eager.value);
      const { group } = s.it;
      group.scale.setScalar(s.size);
      group.rotation.y = at.yaw + s.own;
      PLACE.set(-x, 0, -z).multiplyScalar(s.size).applyAxisAngle(THREE.Object3D.DEFAULT_UP, group.rotation.y);
      group.position.set(at.x + PLACE.x, 0, at.z + PLACE.z);
      group.updateMatrix();
    }
  }

  shadows(pen: ShadowPen) {
    for (const kind of KINDS) {
      const { it, size } = this.stands[kind];
      const { position: p, rotation } = it.group;
      const turn = rotation.y;
      const c = Math.cos(turn), s = Math.sin(turn);
      it.shadows((x, z, rx, rz, a = 0, strength = 1, box) => pen(p.x + (x * c + z * s) * size, p.z + (z * c - x * s) * size, rx * size, rz * size, a + turn, strength, box));
    }
  }

  dispose() {
    for (const kind of KINDS) {
      for (const m of this.all[kind].body) m.geometry.dispose();
      this.all[kind].dispose();
    }
  }
}

/** the same direction, by the shorter way (rad) */
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
