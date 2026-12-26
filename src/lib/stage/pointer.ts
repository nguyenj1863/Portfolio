import * as THREE from 'three';
import { touchKind } from './gesture';

/**
 * One pointer, one owner. Whatever the visitor presses is asked, in order,
 * whether it wants the gesture: a letter, a label, a part of the sculpture,
 * and last the turntable, which takes every drag nobody else does.
 *
 * - A press that hardly moves is a click on what was under it.
 * - A press that moves past a small threshold is a drag; from then on it
 *   belongs to one thing until it ends, even when the pointer leaves it, the
 *   canvas or the window (pointer capture).
 * - On a touch screen a finger that sets off up or down turns the page. A
 *   letter or a label can still be lifted by resting on it for a moment.
 */

export interface PointerState {
  /** -1..1 across the canvas, y up */
  x: number;
  y: number;
  /** CSS pixels */
  px: number;
  py: number;
  /** pixels since the last call to the same grab */
  dx: number;
  dy: number;
  /** speed over the last moments, px per second */
  vx: number;
  vy: number;
  touch: boolean;
}

export interface Grab {
  move(p: PointerState): void;
  release(p: PointerState): void;
}

export interface Target {
  /** what is under the pointer: the same thing gives the same key */
  key: unknown;
  cursor: string;
  /** a letter of the title: it answers a passing pointer by itself (stage.ts: feel) */
  letter?: boolean;
  /** it would rather be lifted than let a finger turn the page past it */
  liftable?: boolean;
  click?(): void;
  /** a button or a finger goes down on it, and comes up again (whatever became of the press) */
  press?(on: boolean): void;
  /** take the drag; null leaves it to the turntable */
  grab?(p: PointerState): Grab | null;
  hover?(on: boolean): void;
  /** the pointer has moved and is still on it */
  rest?(): void;
}

export interface PointerHost {
  /** something of the stage is pressed: before anything is asked whether it wants it */
  down?(): void;
  /** what is at this point of the canvas */
  find(p: PointerState): Target | null;
  /** the turntable takes a drag that nothing else wanted */
  turn(p: PointerState): Grab;
  /** a finger on its way to another stop (px up is negative) */
  page: { start(): void; move(dy: number): void; end(dy: number, v: number): void };
}

const SLOP_MOUSE = 5;
const SLOP_TOUCH = 9;
/** ms a finger must rest on a liftable thing before it comes along */
const LIFT = 150;
/** ms the release speed is measured over */
const WINDOW = 80;
/** ms after which a press that never moved is no longer a click */
const LONG = 800;

export class Pointer {
  readonly at: PointerState = { x: 0, y: 0, px: 0, py: 0, dx: 0, dy: 0, vx: 0, vy: 0, touch: false };
  /** a mouse or pen is over the stage itself, not over the page's words */
  inside = false;
  /** and it is somewhere over the window at all */
  there = false;
  private stirred = false;
  private count = 0;
  private hovered: Target | null = null;
  private press: { id: number; x: number; y: number; t: number; target: Target | null; grab: Grab | null; paging: boolean; lx: number; ly: number } | null = null;
  private trail: { t: number; x: number; y: number }[] = [];
  private off: (() => void)[] = [];
  enabled = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly host: PointerHost,
  ) {
    const on = <K extends keyof WindowEventMap>(el: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, o);
      this.off.push(() => el.removeEventListener(type, fn as EventListener, o));
    };
    on(window, 'pointermove', (e) => this.move(e), { passive: true });
    on(canvas, 'pointerdown', (e) => this.down(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', (e) => this.cancel(e));
    on(window, 'blur', () => this.cancel());
    const leave = () => {
      this.inside = this.there = false;
      this.stirred = true;
    };
    document.documentElement.addEventListener('pointerleave', leave);
    this.off.push(() => document.documentElement.removeEventListener('pointerleave', leave));
  }

  /** a button or a finger is down on the stage */
  get pressed() {
    return !!this.press;
  }

  /** something has hold of the pointer */
  get dragging() {
    return !!this.press && (!!this.press.grab || this.press.paging);
  }

  /** something other than a letter is under the pointer, in front of any letter */
  get covered() {
    return !!this.hovered && !this.hovered.letter && typeof this.hovered.rest === 'function';
  }

  /** the pointer has something of the stage in its hand (not a page turn) */
  get holding() {
    return !!this.press?.grab;
  }

  private read(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const a = this.at;
    a.px = e.clientX;
    a.py = e.clientY;
    a.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    a.y = -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    a.touch = e.pointerType === 'touch';
    this.trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    while (this.trail.length > 2 && e.timeStamp - this.trail[0].t > WINDOW) this.trail.shift();
  }

  /** release speed: a hand that stopped before letting go throws nothing */
  private speed(now: number) {
    const a = this.at;
    const from = this.trail.find((s) => now - s.t <= WINDOW);
    const last = this.trail[this.trail.length - 1];
    const ms = last && from ? last.t - from.t : 0;
    a.vx = ms > 4 ? ((last.x - from!.x) / ms) * 1000 : 0;
    a.vy = ms > 4 ? ((last.y - from!.y) / ms) * 1000 : 0;
  }

  private down(e: PointerEvent) {
    if (!this.enabled || e.button !== 0 || this.press || !e.isPrimary) return;
    this.trail.length = 0;
    this.read(e);
    this.inside = true;
    this.host.down?.();
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, target: this.host.find(this.at), grab: null, paging: false, lx: e.clientX, ly: e.clientY };
    this.press.target?.press?.(true);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone: the window's listeners still see it end
    }
  }

  private move(e: PointerEvent) {
    const p = this.press;
    if (p && e.pointerId !== p.id) return;
    this.read(e);
    this.there = !this.at.touch;
    if (!p) {
      this.inside = e.pointerType !== 'touch' && e.target === this.canvas;
      this.stirred = true;
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.grab && !p.paging) {
      if (this.at.touch) {
        const kind = touchKind(dx, dy, SLOP_TOUCH);
        if (kind === 'undecided') return;
        const lifted = p.target?.liftable && (kind === 'horizontal' || e.timeStamp - p.t > LIFT);
        if (kind === 'vertical' && !lifted) {
          p.paging = true;
          this.host.page.start();
        }
      } else if (Math.hypot(dx, dy) < SLOP_MOUSE) return;
      if (!p.paging) {
        this.at.dx = this.at.dy = 0;
        this.hoverTo(null);
        p.grab = p.target?.grab?.(this.at) ?? this.host.turn(this.at);
        this.canvas.style.cursor = 'grabbing';
        document.documentElement.dataset.grabbing = '';
      }
    }
    this.at.dx = e.clientX - p.lx;
    this.at.dy = e.clientY - p.ly;
    p.lx = e.clientX;
    p.ly = e.clientY;
    if (p.paging) this.host.page.move(dy);
    else p.grab?.move(this.at);
  }

  private finish() {
    this.press?.target?.press?.(false);
    this.press = null;
    this.stirred = true;
    this.canvas.style.cursor = '';
    this.hoverTo(null);
    delete document.documentElement.dataset.grabbing;
  }

  private up(e: PointerEvent) {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    this.read(e);
    this.speed(e.timeStamp);
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (p.paging) this.host.page.end(e.clientY - p.y, this.at.vy / 1000);
    else if (p.grab) p.grab.release(this.at);
    else if (e.timeStamp - p.t < LONG && moved <= (this.at.touch ? SLOP_TOUCH : SLOP_MOUSE) + 1) {
      p.target?.click?.();
    }
    this.finish();
    if (this.at.touch) this.inside = false;
  }

  /** the gesture is taken away (a system gesture, a lost window, a change of stop) */
  cancel(e?: PointerEvent) {
    const p = this.press;
    if (!p || (e && e.pointerId !== p.id)) return;
    this.at.vx = this.at.vy = 0;
    if (p.paging) this.host.page.end(0, 0);
    else p.grab?.release(this.at);
    this.finish();
  }

  /** once a frame: things move under a pointer that rests, so it is asked again now and then */
  frame() {
    if (this.press) return;
    if (!this.stirred && (!this.inside || ++this.count % 8)) return;
    this.stirred = false;
    this.hoverTo(this.inside && this.enabled ? this.host.find(this.at) : null);
  }

  private hoverTo(t: Target | null) {
    if (t?.key !== this.hovered?.key) {
      this.hovered?.hover?.(false);
      t?.hover?.(true);
      this.canvas.style.cursor = t?.cursor ?? '';
    } else t?.rest?.();
    this.hovered = t;
  }

  dispose() {
    this.cancel();
    this.off.forEach((f) => f());
  }
}

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

/** the ray from the eye through a point of the canvas */
export function rayAt(x: number, y: number, camera: THREE.Camera) {
  ndc.set(x, y);
  ray.setFromCamera(ndc, camera);
  return ray;
}

/** whether an object and everything above it is visible */
export function shown(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}
