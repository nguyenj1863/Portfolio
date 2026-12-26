import * as THREE from 'three';
import { SHEET } from '@/content/albums';
import { shelf } from '../../shelf';
import { Spring } from '../../motion/spring';
import { Kit, Sculpture, type Look } from './kit';
import { loadPicture, printFonts } from '../stipple/picture';
import { Records } from './music';
import { Dessert } from './shelf.food';
import { Isle } from './shelf.isle';
import { Display, KINDS, SIDE, SIZES, type Kind, type Spot } from './shelf.places.ts';
import { WINDMILL, Windmill } from './roblox.windmill';
import type { Action, EnterMode, Motion, Part, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Off the Clock: a small personal collection. Records, a crème brûlée and an
 * island out of a game, each on a stand of its own. One of them is in the
 * middle; the other two wait at the sides, small, and change places with it
 * when they are asked to (shelf.places.ts).
 *
 * Which one it is, the page's words and the stage agree on (lib/shelf.ts).
 */

/** one of the three, in its own frame: the scene puts it where it belongs, and as large */
export interface Exhibit {
  readonly group: THREE.Group;
  /** what answers the pointer while it is in the middle */
  readonly parts: Part[];
  /** the same for a keyboard */
  readonly action: Action;
  /** a visitor has come to the page, or it has come to the middle */
  begin(mode: EnterMode): void;
  /** the visitor has gone, or it has gone to its side */
  leave(): void;
  /** `open`: how far it is unfolded, 0 at the side; `live`: it is in the middle and somebody is there */
  step(dt: number, t: number, open: number, live: boolean, m: Motion): void;
  /** on the platform, in its own frame */
  shadows(pen: ShadowPen): void;
  dispose(): void;
}

/** porcelain that is seen from near and lit from the side: its shade is a tone, with the dots only just in it */
const DISH: Partial<Look> = { light: ['#ECEDE8', '#FEFEFB'], dark: ['#343A37', '#6A706C'], from: 0.66, to: -0.3, soft: 0.9, pale: 0.66, ao: 0.6, gloss: 0.7, edge: 0.2, scale: 1.8 };
/** rods and thin plates: on something this slim dots would look like dirt */
const SLIM: Partial<Look> = { plain: true, soft: 1, from: 0.7, to: -0.35, ao: 0.45 };
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

export async function createShelf(ctx: SceneContext): Promise<StageScene> {
  const [kit, isle, sheet, fonts] = await Promise.all([Kit.load(ctx, 'shelf', { '@silver': SLIM, dish: DISH }), Kit.load(ctx, 'windmill', WINDMILL, Windmill.own), loadPicture(SHEET.url), printFonts()]);
  return new Shelf(ctx, kit, isle, new Records(ctx, kit, sheet, fonts, SIZES.music.big), new Dessert(ctx, kit));
}

/** what one of them needs to stand anywhere, at any size */
interface Place {
  it: Exhibit;
  spot: Spot;
  /** the dots of its drawn parts stay as large as everybody's, however large it is */
  units: { u: { value: number }; one: number }[];
  /** what the pointer finds while it waits */
  box: THREE.Mesh;
  near: boolean;
  lift: Spring;
}

class Shelf extends Sculpture {
  readonly tall = 1.46;
  private readonly display = new Display(shelf.kind);
  private readonly places = {} as Record<Kind, Place>;

  constructor(ctx: SceneContext, kit: Kit, isle: Kit, records: Records, dessert: Dessert) {
    super(ctx);
    this.use(kit);
    const all: Record<Kind, Exhibit> = { music: records, food: dessert, making: new Isle(ctx, isle, kit) };
    for (const kind of KINDS) {
      const it = all[kind];
      const units: Place['units'] = [];
      it.group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
        const u = m?.uniforms?.uUnit as { value: number } | undefined;
        if (u && (m!.name === 'stage:ink' || m!.name === 'stage:sugar') && !units.some((x) => x.u === u)) units.push({ u, one: u.value });
      });
      const [left, right, up, back, front] = SIZES[kind].tucked;
      const box = new THREE.Mesh(new THREE.BoxGeometry(right - left + 0.2, up + 0.1, front - back + 0.2).translate((left + right) / 2, up / 2, (back + front) / 2), UNSEEN);
      it.group.add(box);
      this.art.add(it.group);
      const place: Place = { it, spot: { x: 0, y: 0, z: 0, turn: 0, size: 1, open: 0 }, units, box, near: false, lift: new Spring(0, { frequency: 3.4, damping: 0.62 }) };
      this.places[kind] = place;
      this.parts.push({ meshes: [box], cursor: 'pointer', hover: (on) => (place.near = on), click: () => shelf.show(kind) });
      // its own parts are for when it is in the middle
      for (const p of it.parts)
        this.parts.push({
          ...p,
          click: (at) => this.live(kind) && p.click?.(this.inside(kind, at)),
          hover: (on) => p.hover?.(on && this.live(kind)),
          grab: p.grab && ((hand, pointer) => (this.live(kind) ? p.grab!(hand, pointer) : null)),
        });
    }
    this.ctx.prepare(isle.root);
    this.origin.set(0, 0.9, 0);
    this.offer();
    this.pose(0);
  }

  private live(kind: Kind) {
    return this.here && this.display.still && this.display.front === kind;
  }

  /** a point of the turntable's in this one's own frame */
  private inside(kind: Kind, at: THREE.Vector3) {
    const { group } = this.places[kind].it;
    group.updateMatrix();
    return at.clone().applyMatrix4(INV.copy(group.matrix).invert());
  }

  private offer() {
    const { front } = this.display;
    this.actions.splice(0, 9, this.places[front].it.action);
    this.ctx.changed();
  }

  private tint() {
    this.ctx.tint(this.display.front === 'music' && this.display.still ? (this.places.music.it as Records).tint : null);
  }

  assemble(k: number) {
    super.assemble(k);
    (this.places.making.it as Isle).kit.assemble(k);
  }

  protected begin(mode: EnterMode) {
    if (this.display.front !== shelf.kind || !this.display.still) {
      this.display.set(shelf.kind);
      this.offer();
    }
    const { front } = this.display;
    for (const kind of KINDS) this.places[kind].it.begin(kind === front ? mode : 'still');
    this.tint();
    this.pose(0);
  }

  leave() {
    super.leave();
    for (const kind of KINDS) {
      this.places[kind].near = false;
      this.places[kind].it.leave();
    }
  }

  protected tick(dt: number) {
    const { display } = this;
    const was = display.front;
    if (this.reduced || !dt) {
      if (display.front !== shelf.kind || !display.still) display.set(shelf.kind);
    } else {
      display.show(shelf.kind);
      display.step(dt);
    }
    if (display.front !== was) {
      this.places[was].it.leave();
      this.places[display.front].it.begin(this.reduced ? 'still' : 'again');
      this.offer();
    }
    this.tint();
    this.pose(dt);
  }

  private pose(dt: number) {
    for (const kind of KINDS) {
      const p = this.places[kind];
      const { it, spot, units, lift } = p;
      this.display.at(kind, spot);
      const waits = kind !== this.display.front && spot.open === 0;
      p.box.visible = waits;
      lift.target = waits && p.near && this.here ? 1 : 0;
      lift.step(dt || (p.near ? 1 / 60 : 0));
      const size = spot.size * (1 + 0.07 * lift.value);
      it.group.position.set(spot.x, spot.y + 0.012 * Math.max(0, lift.value), spot.z);
      it.group.rotation.y = spot.turn;
      it.group.scale.setScalar(size);
      for (const { u, one } of units) u.value = one * size;
      it.step(dt, this.t, spot.open, this.live(kind), this.motion);
    }
  }

  shadows(pen: ShadowPen) {
    for (const x of [-SIDE.x, SIDE.x]) {
      pen(x, SIDE.z, 0.125, 0.125, 0, 0.75);
      pen(x, SIDE.z + 0.02, 0.24, 0.2, 0, 0.22);
    }
    for (const kind of KINDS) {
      const { it, spot } = this.places[kind];
      // (what hangs in the air has hardly any)
      const near = 1 - Math.min(1, spot.y / 0.24);
      if (near <= 0) continue;
      const c = Math.cos(spot.turn), s = Math.sin(spot.turn), k = spot.size;
      it.shadows((x, z, rx, rz, a = 0, strength = 1, box) => pen(spot.x + (x * c + z * s) * k, spot.z + (z * c - x * s) * k, rx * k, rz * k, a + spot.turn, strength * near, box));
    }
  }

  dispose() {
    for (const kind of KINDS) this.places[kind].it.dispose();
    super.dispose();
  }
}

const INV = new THREE.Matrix4();
