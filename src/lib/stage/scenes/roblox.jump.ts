/**
 * One jump of an obstacle course. The figure waits on the checkpoint; when it
 * is sent off it runs to the edge and jumps, always as far. The next block
 * slides to and fro, so whether the figure lands on it depends on when it was
 * sent. If it misses it falls, comes apart, and is put together again at the
 * checkpoint. If it lands it hops on to the flag.
 *
 * Pure and framework-free (tested in tests/jump.test.mjs). Metres, y up.
 */

export const CHECK = { x: -0.58, top: 0.52 };
export const MOVER = { mid: 0.19, swing: 0.27, half: 0.2, top: 0.7, period: 3.4 };
export const GOAL = { x: 1.0, top: 0.95 };
/** where it leaves the ground, and where it comes down */
export const EDGE = -0.39;
export const LAND = 0.12;
export const WIN = 0.85;

const G = 7;
/** seconds in the air: over the gap, and on to the flag */
const AIR = 0.54;
const HOP = 0.5;
const RUN = 0.2;
const RIDE = 0.34;
/** it holds on with this much of its feet beside the block; and half its width, for running into one */
const TOE = 0.02;
const BODY = 0.09;
/** how long it lies about in pieces, and takes to be put together */
export const APART = 0.62;
export const BACK = 0.62;

export type State = 'ready' | 'run' | 'jump' | 'fall' | 'apart' | 'back' | 'ride' | 'hop' | 'won';

const STEP = 1 / 240;

export class Jumper {
  state: State = 'ready';
  /** seconds in this state */
  t = 0;
  /** its feet */
  x = CHECK.x;
  y = CHECK.top;
  vx = 0;
  vy = 0;
  /** where the sliding block is on its way (0..1) */
  phase = 0;
  /** it ran into the side of a block */
  bumped = false;
  /** sent off while it was still being put together */
  private again = false;
  private off = 0;
  private rest = 0;

  /** the middle of the sliding block */
  get block() {
    return MOVER.mid + MOVER.swing * Math.cos(this.phase * Math.PI * 2);
  }

  /** sent off (or back, from the flag); in the air there is nothing it could do about it */
  go() {
    if (this.state === 'ready') this.to('run');
    else if (this.state === 'won') this.to('back');
    else if (this.state === 'back' || this.state === 'apart') this.again = true;
  }

  /** standing at the checkpoint; the block starts where a jump that is sent off in `wait` seconds fails (or lands) */
  reset(lands: boolean, wait = 0) {
    this.to('ready');
    this.x = CHECK.x;
    this.y = CHECK.top;
    this.again = false;
    this.rest = 0;
    // furthest away when it would come down, or right below it
    this.phase = (((lands ? 0.27 : 0) - (wait + RUN + AIR) / MOVER.period) % 1) + 1;
  }

  private to(s: State) {
    this.state = s;
    this.t = 0;
  }

  step(dt: number) {
    this.rest += dt;
    while (this.rest >= STEP) {
      this.rest -= STEP;
      this.tick(STEP);
    }
  }

  private tick(dt: number) {
    this.phase = (this.phase + dt / MOVER.period) % 1;
    this.t += dt;
    switch (this.state) {
      case 'run': {
        const u = Math.min(1, this.t / RUN);
        this.x = CHECK.x + (EDGE - CHECK.x) * u * (0.6 + 0.4 * u);
        if (u < 1) break;
        this.vx = (LAND - EDGE) / AIR;
        this.vy = rise(MOVER.top - CHECK.top, AIR);
        this.bumped = false;
        this.to('jump');
        break;
      }
      case 'jump':
      case 'fall': {
        const above = this.y;
        this.fly(dt);
        const off = this.x - this.block;
        if (this.state === 'jump' && this.vy < 0 && this.y <= MOVER.top) {
          if (above >= MOVER.top - 1e-6 && Math.abs(off) < MOVER.half + TOE) {
            this.y = MOVER.top;
            this.off = off;
            this.to('ride');
            break;
          }
          this.to('fall');
        }
        if (this.state === 'fall') {
          // its side catches the block
          if (!this.bumped && Math.abs(off) < MOVER.half + BODY && this.y > MOVER.top - 0.3) {
            this.bumped = true;
            this.vx = Math.sign(off) * Math.max(0.3, Math.abs(this.vx) * 0.35);
            this.vy = Math.min(this.vy, -0.6);
          }
          if (this.y <= 0) {
            this.y = 0;
            this.to('apart');
          }
        }
        break;
      }
      case 'apart':
        if (this.t >= APART) this.to('back');
        break;
      case 'back':
        this.x = CHECK.x;
        this.y = CHECK.top;
        if (this.t < BACK) break;
        this.to('ready');
        if (this.again) this.go();
        this.again = false;
        break;
      case 'ride':
        this.x = this.block + this.off;
        if (this.t < RIDE) break;
        this.vx = (WIN - this.x) / HOP;
        this.vy = rise(GOAL.top - MOVER.top, HOP);
        this.to('hop');
        break;
      case 'hop':
        this.fly(dt);
        if (this.t < HOP) break;
        this.x = WIN;
        this.y = GOAL.top;
        this.to('won');
        break;
    }
  }

  private fly(dt: number) {
    this.x += this.vx * dt;
    this.y += this.vy * dt - 0.5 * G * dt * dt;
    this.vy -= G * dt;
  }
}

/** how fast it has to leave the ground to be `dy` higher after `t` seconds */
const rise = (dy: number, t: number) => (dy + 0.5 * G * t * t) / t;
