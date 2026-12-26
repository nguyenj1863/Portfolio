import * as THREE from 'three';
import { GUIDE, holds, ringAt, type Ring } from './guide.times.ts';
import type { Letter, Word } from './letters';

/**
 * Shows once that the letters can be picked up: a ring does what a visitor's
 * hand would do, with a real letter of the title (guide.times.ts has the way of
 * it and the times). The letter answers as it answers anybody: it tilts when it
 * is touched, hangs from the point it is held by, and goes home when it is let
 * go, whether that is the end of it or the visitor wants something else.
 *
 * The ring is an element of the page (Hints.tsx); this moves it.
 */

/** where it takes the letter: across from the middle (of its half width), and up from its foot (of its height) */
const TAKES = { u: -0.24, v: 0.84 };
/** s: how fast the ring is gone when something else happens */
const GONE = 0.16;

const P = new THREE.Vector3();
const RAY = new THREE.Ray();
const R: Ring = { x: 0, y: 0, seen: 0, shut: 0 };

export class LetterGuide {
  private t = 0;
  /** it was told to stop: how much of the ring is still seen */
  private left = 1;
  private stopped = false;
  private held = false;
  private last: number | null = null;

  constructor(
    private readonly word: Word,
    private readonly letter: Letter,
    private readonly ring: HTMLElement,
  ) {}

  /** the letter it has in its hand, if it has one */
  get holding() {
    return this.held;
  }

  /** once a frame, before the letters move; false: it is over */
  update(dt: number, camera: THREE.PerspectiveCamera, size: { w: number; h: number }): boolean {
    const { word, letter, ring } = this;
    if (this.stopped) this.left -= dt / GONE;
    else this.t += dt;
    if (this.left <= 0 || this.t >= GUIDE.over) {
      this.end();
      return false;
    }
    ringAt(this.t, R);
    const { cap } = word;
    word.front(letter, TAKES.u * letter.hw + R.x * cap, (TAKES.v + R.y) * cap, P);
    RAY.origin.setFromMatrixPosition(camera.matrixWorld);
    RAY.direction.copy(P).sub(RAY.origin).normalize();
    P.project(camera);
    const x = ((P.x + 1) / 2) * size.w;
    const y = ((1 - P.y) / 2) * size.h;
    if (!this.stopped) this.move(x);
    ring.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    ring.style.opacity = (R.seen * this.left).toFixed(3);
    ring.style.setProperty('--shut', R.shut.toFixed(3));
    ring.dataset.on = '';
    return true;
  }

  /** what the letter gets to feel of it */
  private move(x: number) {
    const { word, letter } = this;
    const way = this.last === null ? 0 : x - this.last;
    this.last = x;
    if (holds(this.t)) {
      if (!this.held) {
        const hit = word.pick(RAY);
        word.grab(letter, hit?.letter === letter ? hit.point : word.front(letter, TAKES.u * letter.hw, TAKES.v * word.cap, P));
        this.held = true;
      }
      word.carry(letter, RAY);
    } else if (this.held) this.drop();
    else if (this.t < GUIDE.takes) {
      const hit = word.pick(RAY);
      if (hit?.letter === letter) word.lean(letter, hit.point, way);
    }
  }

  private drop() {
    if (!this.held) return;
    this.held = false;
    this.word.bring(this.letter);
  }

  /** the visitor does something: the letter goes home from where it is, and the ring is gone at once */
  stop() {
    this.stopped = true;
    this.drop();
  }

  /** nothing of it is left on the page */
  end() {
    this.drop();
    delete this.ring.dataset.on;
    this.ring.style.opacity = '0';
  }
}
