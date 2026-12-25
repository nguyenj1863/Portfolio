/**
 * The runner in the game. They wait before the first gap, jump it when asked,
 * run on over the slabs until the cave is too dark to see them, and come in
 * again from the side. Everything is in the game's own units; ahead is -z.
 */

export type RunState = 'wait' | 'crouch' | 'leap' | 'away' | 'gone' | 'in';

/** the gap: where the ground ends, and where it goes on */
export const GAP = { from: -14.32, to: -15.68 } as const;
/** the ground before it, and the slabs behind it: from where on, how high */
const GROUND = 0.2;
const SLABS = [
  [-16.2, 0.42],
  [-19.7, 0.47],
  [-23.6, 0.77],
  [-27.2, 1.07],
  [-30.8, 1.27],
  [-34.5, 0.77],
] as const;
/** where they wait, where they land, and where one can't see them any more */
export const WAIT = { x: -1.15, z: -13.62 } as const;
export const LAND = -17.1;
const LOST = -36;
/** they come in from here */
const SIDE = -5.4;

const CROUCH = 0.13;
const LEAP = 0.64;
/** from the press until they are half way over the gap (s) */
export const OVER = CROUCH + LEAP / 2;
/** the pull downwards, and how fast they leave the ground */
const G = 21;
const UP = (SLABS[0][1] - GROUND) / LEAP + (G * LEAP) / 2;
const COME = 0.95;

export function groundAt(z: number) {
  let y = z > GAP.from ? GROUND : z > GAP.to ? -3 : GROUND;
  for (const [from, h] of SLABS) if (z <= from) y = h;
  return y;
}

export class Runner {
  state: RunState = 'wait';
  /** since the state began (s) */
  t = 0;
  x: number = WAIT.x;
  y: number = GROUND;
  z: number = WAIT.z;
  /** which way they look (rad): 0 ahead, a quarter turn to the right is 1.57 */
  heading = 0;
  speed = 0;
  /** the phase of the stride (rad) */
  stride = 0;

  /** they stand ready */
  ready() {
    this.state = 'wait';
    this.t = this.speed = this.heading = 0;
    this.x = WAIT.x;
    this.y = GROUND;
    this.z = WAIT.z;
  }

  /** they are still to come */
  enter() {
    this.go('in');
    this.place(0);
  }

  /** ask for a jump; false while they are at something else */
  jump() {
    if (this.state !== 'wait') return false;
    this.go('crouch');
    return true;
  }

  private go(s: RunState) {
    this.state = s;
    this.t = 0;
  }

  private place(u: number) {
    // fast at first, and slowing down to where they stop
    const k = 1 - (1 - u) * (1 - u);
    this.x = SIDE + (WAIT.x - SIDE) * k;
    this.y = GROUND;
    this.z = WAIT.z;
    this.speed = ((WAIT.x - SIDE) * 2 * (1 - u)) / COME;
    const turn = Math.max(0, (u - 0.62) / 0.38);
    this.heading = (Math.PI / 2) * (1 - turn * turn * (3 - 2 * turn));
  }

  step(dt: number) {
    // long frames in small steps: the same way at any rate
    let left = dt;
    while (left > 0) {
      const d = Math.min(left, 1 / 120);
      this.move(d);
      left -= d;
    }
  }

  private move(dt: number) {
    this.t += dt;
    this.stride += dt * (this.state === 'away' || this.state === 'in' ? 3.5 + this.speed * 2 : 0);
    switch (this.state) {
      case 'crouch':
        if (this.t >= CROUCH) this.go('leap');
        break;
      case 'leap': {
        const t = Math.min(this.t, LEAP);
        this.z = WAIT.z + ((LAND - WAIT.z) * t) / LEAP;
        this.y = GROUND + UP * t - (G / 2) * t * t;
        // toward the middle of the slab
        this.x = WAIT.x * (1 - 0.35 * (t / LEAP));
        this.speed = (WAIT.z - LAND) / LEAP;
        if (this.t >= LEAP) this.go('away');
        break;
      }
      case 'away': {
        this.speed = 5 + Math.min(5.5, this.t * 6);
        this.z -= this.speed * dt;
        this.x += (-0.2 - this.x) * Math.min(1, dt * 1.6);
        const y = groundAt(this.z - 0.4);
        this.y += (y - this.y) * Math.min(1, dt * 16);
        if (this.z <= LOST) this.go('gone');
        break;
      }
      case 'gone':
        this.speed = 0;
        if (this.t >= 0.12) this.enter();
        break;
      case 'in':
        this.place(Math.min(1, this.t / COME));
        if (this.t >= COME) this.ready();
        break;
      default:
        this.speed = 0;
    }
  }
}
