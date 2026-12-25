import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createPaperMaterial } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { Course, LINES } from './codeninjas.course';
import { LINE, SCREEN, drawCourse, drawLine } from './codeninjas.screen';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Code Ninjas: a program made of four blocks, and the small computer that
 * runs it. Each line is a part of the obstacle course on the screen. Pull a
 * line out and its part goes, so whoever runs the course falls; push it back
 * and they reach the flag. (The course itself: codeninjas.course.ts.)
 */

/** how far a block stands out when its line is left out (m) */
const OUT = 0.27;
const STACK = { x: -0.72, z: 0, turn: (9 * Math.PI) / 180 };
const PC = { x: 0.4, z: -0.12, turn: (-9 * Math.PI) / 180 };

interface Block {
  mesh: THREE.Mesh;
  print: Print;
  slide: Spring;
  shown: 'on' | 'off' | 'run' | null;
  held: boolean;
}

export async function createCodeNinjas(ctx: SceneContext): Promise<StageScene> {
  const s = new CodeNinjas(ctx, 0);
  await s.build();
  return s;
}

class CodeNinjas extends Sculpture {
  private fonts!: Fonts;
  private readonly course = new Course();
  private readonly blocks: Block[] = [];
  private screen!: Print;
  private lamp!: THREE.MeshBasicMaterial;
  private hovered = -1;
  private near = [0, 0, 0, 0];
  private stale = true;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.3, el: 13 } : { top: 1.36, el: 11.5 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'codeninjas'), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    this.screen = createPrint(SCREEN.w, SCREEN.h, 1);
    kit.get('screen').material = kit.own(createPicture(this.screen.texture, { gloss: 0.12 }));
    this.lamp = new THREE.MeshBasicMaterial({ color: '#16834C' });
    kit.get('lamp').material = this.lamp;
    LINES.forEach((text, i) => {
      const print = createPrint(LINE.w, LINE.h, 1);
      kit.get(`line_${i}`).material = kit.own(createPaperMaterial(print.texture, { edge: 0 }));
      const mesh = kit.get(`block_${i}`);
      const b: Block = { mesh, print, slide: new Spring(0, { frequency: 3.4, damping: 0.72 }), shown: null, held: false };
      this.blocks.push(b);
      this.part([`block_${i}`, `line_${i}`], {
        cursor: 'pointer',
        hover: (on) => (this.hovered = on ? i : this.hovered === i ? -1 : this.hovered),
        click: () => this.toggle(i),
        grab: (hand) => {
          const x0 = hand.at.x;
          const from = b.slide.value;
          b.held = true;
          return {
            move: (h) => (b.slide.target = THREE.MathUtils.clamp(from + (h.at.x - x0) / Math.cos(STACK.turn), -OUT * 1.12, 0)),
            release: () => {
              b.held = false;
              this.set(i, b.slide.target > -OUT * 0.5);
            },
          };
        },
      });
      this.actions.push({ id: `line${i}`, label: `Take out or put back the line ${text}`, run: () => this.toggle(i) });
    });
    this.settle();
  }

  private toggle(i: number) {
    this.set(i, !this.course.on[i]);
  }

  private set(i: number, on: boolean) {
    this.blocks[i].slide.target = on ? 0 : -OUT;
    if (this.course.on[i] === on) return;
    this.course.set(i, on);
    this.stale = true;
    if (this.reduced) {
      for (let k = 0; k < 400 && !this.course.still; k++) this.course.step(0.02);
      this.blocks[i].slide.snap(on ? 0 : -OUT);
    }
    const all = this.course.on.every(Boolean);
    this.ctx.say(on ? `${LINES[i]} is back in the program. ${all ? 'The runner reaches the flag.' : 'Another line is still missing.'}` : `${LINES[i]} is out of the program, and its part of the course is gone. The runner can’t finish.`);
  }

  /** the whole program, run to its end */
  private settle() {
    this.tasks.clear();
    this.course.finish();
    this.blocks.forEach((b) => {
      b.held = false;
      b.slide.snap(0);
    });
    this.stale = true;
    this.pose();
  }

  protected begin(mode: EnterMode) {
    this.settle();
    if (mode !== 'first') return;
    // the program is put together, a line at a time, and then it runs
    for (let i = 1; i < 4; i++) {
      this.course.on[i] = false;
      this.course.up[i] = 0;
      this.blocks[i].slide.snap(-OUT);
    }
    this.course.restart(Infinity);
    for (let i = 1; i < 4; i++) this.tasks.after(`in${i}`, 0.25 + i * 0.3, () => this.add(i));
  }

  private add(i: number) {
    this.blocks[i].slide.target = 0;
    this.course.on[i] = true;
    this.stale = true;
    if (i === 3) this.course.restart(0.45);
  }

  protected tick(dt: number, _m: Motion) {
    if (!this.course.still || this.stale) {
      this.course.step(dt);
      this.stale = true;
    }
    this.blocks.forEach((b, i) => {
      this.near[i] = toward(this.near[i], this.hovered === i && !b.held ? 1 : 0, 14, dt);
      b.slide.config = b.held ? HELD : FREE;
      b.slide.step(dt);
    });
    this.pose();
  }

  private pose() {
    this.blocks.forEach((b, i) => {
      // the one under the pointer gives a little
      b.mesh.position.x = b.slide.value - this.near[i] * (this.course.on[i] ? 0.022 : -0.022);
      const state = !this.course.on[i] ? 'off' : this.course.line === i && this.course.state === 'running' ? 'run' : 'on';
      if (state !== b.shown) {
        b.shown = state;
        b.print.draw((g, w, h) => drawLine(g, w, h, LINES[i], i + 1, state, this.fonts));
      }
    });
    if (this.stale) {
      this.stale = false;
      this.screen.draw((g, w, h) => drawCourse(g, w, h, this.course));
      this.lamp.color.set(this.course.on.every(Boolean) ? '#16834C' : '#C8CCC7');
    }
  }

  shadows(pen: ShadowPen) {
    pen(PC.x, PC.z, 0.44, 0.27, -PC.turn, 0.95, 1);
    pen(STACK.x, STACK.z, 0.39, 0.18, -STACK.turn, 0.95, 1);
    // what stands out throws a shadow of its own
    const out = Math.max(0, ...this.blocks.map((b) => -b.slide.value));
    if (out > 0.02) pen(STACK.x - 0.35, STACK.z + 0.04, 0.12 + out * 0.4, 0.13, -STACK.turn, out * 1.4, 1);
  }

  dispose() {
    this.lamp.dispose();
    super.dispose();
  }
}

const HELD = { frequency: 9, damping: 1 };
const FREE = { frequency: 3.4, damping: 0.72 };
