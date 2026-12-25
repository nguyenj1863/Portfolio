/**
 * The obstacle course on the Code Ninjas computer, and the program that builds
 * it: four lines, and each of them is one part of the course. Take a line out
 * and its part is gone, and whoever runs the course falls where it was.
 *
 * Pure and framework-free (tested in tests/course.test.mjs). Units are the
 * screen's (640 × 440, y down).
 */

export const LINES = ['ground()', 'steps(3)', 'bridge()', 'flag()'] as const;

export const GROUND = { x: 0, w: 150, y: 330 };
export const STEPS = [
  { x: 184, y: 292 },
  { x: 258, y: 252 },
  { x: 332, y: 212 },
];
export const STEP_W = 48;
export const BRIDGE = { x: 404, w: 132, y: 212 };
export const END = { x: 536, w: 104, y: 212 };
export const START: readonly [number, number] = [52, GROUND.y];
export const FLAG = 604;

interface Leg {
  to: readonly [number, number];
  /** seconds, and how high it jumps (0: it runs) */
  dur: number;
  hop: number;
  /** the line that builds what it lands on */
  line: number;
}
const LEGS: Leg[] = [
  { to: [126, GROUND.y], dur: 0.36, hop: 0, line: 0 },
  { to: [STEPS[0].x + 24, STEPS[0].y], dur: 0.32, hop: 46, line: 1 },
  { to: [STEPS[1].x + 24, STEPS[1].y], dur: 0.3, hop: 44, line: 1 },
  { to: [STEPS[2].x + 24, STEPS[2].y], dur: 0.3, hop: 44, line: 1 },
  { to: [BRIDGE.x + 22, BRIDGE.y], dur: 0.28, hop: 26, line: 2 },
  { to: [572, END.y], dur: 0.52, hop: 0, line: 2 },
  { to: [572, END.y], dur: 0.4, hop: 22, line: 3 },
];
/** px/s² */
const G = 1500;
/** below this it can't be seen any more */
const GONE = 480;

export type State = 'ready' | 'running' | 'falling' | 'done';

export class Course {
  readonly on = [true, true, true, true];
  /** how much of each part is there (0..1) */
  readonly up = [1, 1, 1, 1];
  state: State = 'done';
  /** the runner */
  x = LEGS[5].to[0];
  y = LEGS[5].to[1];
  /** the line it is on */
  line = -1;
  /** how far the flag has gone up (0..1) */
  flag = 1;
  private leg = 0;
  private t = 0;
  private wait = 0;
  private from: readonly [number, number] = START;
  private vx = 0;
  private vy = 0;

  /** a line is put in or taken out; the course is tried again */
  set(line: number, on: boolean) {
    this.on[line] = on;
    this.restart(on ? 0.32 : 0.2);
  }

  /** everything as it is when the program is complete */
  finish() {
    this.on.fill(true);
    this.up.fill(1);
    this.state = 'done';
    [this.x, this.y] = LEGS[5].to;
    this.flag = 1;
    this.line = -1;
  }

  /** the runner stands at the start and sets off after a moment */
  restart(wait = 0.3) {
    [this.x, this.y] = START;
    this.state = 'ready';
    this.wait = wait;
    this.leg = 0;
    this.t = 0;
    this.from = START;
    this.line = -1;
    this.flag = 0;
  }

  /** nothing on the screen would change */
  get still() {
    return (this.state === 'done' || (this.state === 'ready' && this.wait === Infinity)) && this.up.every((u, i) => u === (this.on[i] ? 1 : 0));
  }

  step(dt: number) {
    for (let i = 0; i < 4; i++) {
      const to = this.on[i] ? 1 : 0;
      const d = dt / (to ? 0.3 : 0.16);
      this.up[i] = to ? Math.min(1, this.up[i] + d) : Math.max(0, this.up[i] - d);
    }
    if (this.state === 'ready') {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.state = 'running';
    }
    if (this.state === 'running') this.run(dt);
    else if (this.state === 'falling') {
      this.vy += G * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.y > GONE) {
        // it stands at the start again, and waits for somebody to mend the program
        this.restart(Infinity);
        if (!this.on[0]) this.y = GONE + 40;
      }
    }
  }

  private run(dt: number) {
    const leg = LEGS[this.leg];
    this.line = leg.line;
    if (leg.line === 0 && !this.on[0]) return this.fall(0, 0);
    if (leg.line === 3 && !this.on[3]) {
      // it is there, but there is nothing to reach
      this.state = 'ready';
      this.wait = Infinity;
      this.line = -1;
      return;
    }
    this.t += dt;
    const u = Math.min(1, this.t / leg.dur);
    this.x = this.from[0] + (leg.to[0] - this.from[0]) * u;
    this.y = this.from[1] + (leg.to[1] - this.from[1]) * u - leg.hop * 4 * u * (1 - u);
    if (leg.line === 3) this.flag = u;
    if (u < 1) return;
    // is there anything to land on?
    if (!this.on[leg.line]) return this.fall((leg.to[0] - this.from[0]) / leg.dur, (leg.to[1] - this.from[1] + 4 * leg.hop) / leg.dur);
    this.from = leg.to;
    this.t = 0;
    this.leg++;
    if (this.leg === LEGS.length) {
      this.state = 'done';
      this.line = -1;
      this.flag = 1;
    }
  }

  private fall(vx: number, vy: number) {
    this.state = 'falling';
    this.vx = vx * 0.7;
    this.vy = vy;
  }
}
