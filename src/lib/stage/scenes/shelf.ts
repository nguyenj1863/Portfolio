import * as THREE from 'three';
import { shelf } from '../../shelf';
import { Spring } from '../../motion/spring';
import { RIGID, SOFT } from '../knock.ts';
import { Kit, Sculpture } from './kit';
import { loadRecords, type Records } from './music';
import { Isle } from './shelf.isle';
import { loadTreats } from './shelf.turtle';
import { KINDS, STANDS, Turns, type Kind } from './shelf.turns.ts';
import { WINDMILL, Windmill } from './roblox.windmill';
import type { Action, EnterMode, Motion, Part, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Off the Clock: a crate of records, a cake that is not pleased with a latte
 * beside it, and an island out of a game. They take turns: whichever is asked
 * for has the plate to itself (shelf.turns.ts).
 *
 * Which one it is, the page's words and the stage agree on (lib/shelf.ts).
 */

/** one of the three, in its own frame: the scene puts it on the plate, and as large as it should be */
export interface Exhibit {
  readonly group: THREE.Group;
  /** what it is made of: all of it gathers and goes together */
  readonly kit: Kit;
  /** what answers the pointer while it is there */
  readonly parts: Part[];
  /** the same for a keyboard */
  readonly action: Action;
  /** a visitor has come to the page, or it has come to the plate */
  begin(mode: EnterMode): void;
  /** the visitor has gone, or it has */
  leave(): void;
  /** `live`: it is there, and so is somebody who looks at it */
  step(dt: number, t: number, live: boolean, m: Motion): void;
  /** on the platform, in its own frame */
  shadows(pen: ShadowPen): void;
  dispose(): void;
}

export async function createShelf(ctx: SceneContext): Promise<StageScene> {
  const [music, food, isle] = await Promise.all([loadRecords(ctx, STANDS.music.size), loadTreats(ctx, STANDS.food.size), Kit.load(ctx, 'windmill', WINDMILL, Windmill.own)]);
  return new Shelf(ctx, { music, food, making: new Isle(ctx, isle) });
}

class Shelf extends Sculpture {
  readonly tall = 1.62;
  private readonly turns = new Turns(shelf.kind);
  private readonly height = new Spring(STANDS[shelf.kind].raised, { frequency: 0.8, damping: 1 });
  /** how much of the whole scene is there */
  private made = 1;

  constructor(
    ctx: SceneContext,
    private readonly all: Record<Kind, Exhibit>,
  ) {
    super(ctx);
    for (const kind of KINDS) {
      const it = all[kind];
      const { size, x, z } = STANDS[kind];
      it.group.scale.setScalar(size);
      it.group.position.set(x * size, 0, z * size);
      this.art.add(it.group);
      // its parts are for when it is there
      for (const p of it.parts)
        this.parts.push({
          ...p,
          click: p.click && ((at) => this.live(kind) && p.click!(at)),
          hover: (on) => p.hover?.(on && this.live(kind)),
          grab: p.grab && ((hand, pointer) => (this.live(kind) ? p.grab!(hand, pointer) : null)),
        });
    }
    this.origin.set(0, 0.9, 0);
    this.offer();
    this.pose();
  }

  /** the turtle and what is in the cup are looked at from higher up */
  get raised() {
    return this.height.value;
  }

  /** a cake gives way when it is knocked; a crate and an island on its rod don't */
  get bounce() {
    return this.turns.front === 'food' ? SOFT : RIGID;
  }

  private live(kind: Kind) {
    return this.here && this.turns.still && this.turns.front === kind;
  }

  private offer() {
    this.actions.splice(0, 9, this.all[this.turns.front].action);
    this.ctx.changed();
  }

  private tint() {
    this.ctx.tint(this.turns.front === 'music' ? (this.all.music as Records).tint : null);
  }

  assemble(k: number) {
    this.made = k;
    this.pose();
  }

  protected begin(mode: EnterMode) {
    if (this.turns.front !== shelf.kind || !this.turns.still) {
      this.turns.set(shelf.kind);
      this.offer();
    }
    const { front } = this.turns;
    this.height.snap(STANDS[front].raised);
    for (const kind of KINDS) this.all[kind].begin(kind === front ? mode : 'still');
    this.tint();
    this.pose();
  }

  leave() {
    super.leave();
    for (const kind of KINDS) this.all[kind].leave();
  }

  protected tick(dt: number, m: Motion) {
    const { turns } = this;
    const was = turns.front;
    const at_once = this.reduced || !dt;
    if (at_once && (was !== shelf.kind || !turns.still)) turns.set(shelf.kind);
    else turns.show(shelf.kind);
    if (turns.front !== was) {
      this.all[was].leave();
      this.all[turns.front].begin(this.reduced ? 'still' : 'again');
      this.height.target = STANDS[turns.front].raised;
      if (at_once) this.height.snap(this.height.target);
      this.offer();
      this.tint();
    }
    if (!at_once) turns.step(dt);
    this.height.step(dt);
    for (const kind of KINDS) if (turns.shown(kind) > 0) this.all[kind].step(dt, this.t, this.live(kind), m);
    this.pose();
  }

  private pose() {
    for (const kind of KINDS) {
      const { group, kit } = this.all[kind];
      const k = this.turns.shown(kind);
      group.visible = k > 0.004;
      group.rotation.y = this.turns.turned(kind);
      kit.assemble(k * this.made);
    }
  }

  shadows(pen: ShadowPen) {
    for (const kind of KINDS) {
      const there = this.turns.shown(kind);
      if (there < 0.02) continue;
      const { size, x: mx, z: mz } = STANDS[kind];
      const turn = this.turns.turned(kind);
      const c = Math.cos(turn), s = Math.sin(turn);
      this.all[kind].shadows((x, z, rx, rz, a = 0, strength = 1, box) => pen((mx + x * c + z * s) * size, (mz + z * c - x * s) * size, rx * size, rz * size, a + turn, strength * there, box));
    }
  }

  dispose() {
    for (const kind of KINDS) this.all[kind].dispose();
  }
}
