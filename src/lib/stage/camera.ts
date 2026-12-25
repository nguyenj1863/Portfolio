import * as THREE from 'three';
import { SpringVec, Spring, clamp } from '../motion/spring';

/**
 * The camera, described by what it frames rather than where it is. It stands
 * in front of the plate, a little above it, and looks straight ahead: the
 * lens is shifted instead of tipped, so everything upright stays upright and
 * the lines of the room meet in one point in the middle. How far away it
 * stands is solved from the room the page leaves: the plate is as wide as it
 * should be, its foot sits on the lower bound and the artwork stays under the
 * upper one, whatever the size of the window.
 *
 * The visitor's hand tips the view, and the pointer moves it a little; both
 * turn the camera about a point over the middle of the plate.
 */
export interface View {
  /** how tall the artwork is above the plate (m) */
  top: number;
  /** degrees: how far from above the plate is seen, and the lens */
  el: number;
  fov: number;
}

export const VIEW: View = { top: 1.5, el: 11, fov: 32.5 };
export const VIEW_COMPACT: View = { top: 1.5, el: 12.5, fov: 30 };

/** where on the window the picture belongs, in NDC */
export interface Frame {
  /** lower and upper bound for the plate and the artwork */
  low: number;
  high: number;
  /** where the plate's axis stands, and how far its sides reach from there */
  x: number;
  reach: number;
  /** 0: the plate's foot sits on the lower bound; 1: the picture is centred between the two */
  centre: number;
}

/** where the camera has to be for a view in a frame */
export interface Stand {
  /** from the plate's axis, and above the plate (m) */
  distance: number;
  height: number;
  /** how far the picture is shifted up (NDC) */
  shift: number;
}

/** a smaller place on the window for the whole picture: how large (1: all of it), and its middle (NDC) */
export interface Within {
  s: number;
  x: number;
  y: number;
}

const DEG = Math.PI / 180;
/** the view turns about this point over the middle of the plate */
export const PIVOT = 0.62;

const Q = new THREE.Quaternion();
const E = new THREE.Euler();

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.1, 40);
  /** degrees the visitor has tipped the view, and how far it has drawn back (1 = where it belongs) */
  tip = 0;
  back = 1;
  parallax = 1;
  /** during the opening the picture is as small as the window one sees it through (opening.ts) */
  within: Within | null = null;
  /** where it stands now */
  readonly stand: Stand = { distance: 5, height: 1, shift: 0 };
  private readonly hand = new SpringVec(2, { frequency: 1.1, damping: 0.95 });
  private readonly shake = new Spring(0, { frequency: 7.5, damping: 0.22 });
  private pointerX = 0;
  private pointerY = 0;
  private aspect = 1;

  setPointer(x: number, y: number) {
    this.pointerX = clamp(x, -1, 1);
    this.pointerY = clamp(y, -1, 1);
  }

  kick(amount: number) {
    this.shake.velocity += clamp(amount, -3, 3) * 2;
  }

  resize(w: number, h: number) {
    this.aspect = w / Math.max(1, h);
    this.camera.aspect = this.aspect;
  }

  solve(v: View, f: Frame, radius: number, thick: number, out: Stand = { distance: 0, height: 0, shift: 0 }): Stand {
    const t = Math.tan((v.fov * DEG) / 2);
    const rise = Math.tan(v.el * DEG);
    // the two points that bound the picture: under the plate's front edge, and the top of the artwork
    const low = (d: number) => (-thick - d * rise) / ((d - radius * 0.93) * t);
    const top = (d: number) => (v.top - d * rise) / ((d - 0.2) * t);
    const wide = (d: number) => radius / Math.sqrt(d * d - radius * radius) / (t * this.aspect);
    let near = radius + 0.3;
    let far = 40;
    for (let i = 0; i < 26; i++) {
      const d = (near + far) / 2;
      if (top(d) - low(d) > f.high - f.low || wide(d) > f.reach) near = d;
      else far = d;
    }
    const d = far;
    const onFloor = f.low - low(d);
    const centred = (f.low + f.high) / 2 - (low(d) + top(d)) / 2;
    out.distance = d;
    out.height = d * rise;
    out.shift = onFloor + (centred - onFloor) * f.centre;
    return out;
  }

  update(dt: number, v: View, f: Frame, radius: number, thick: number) {
    this.hand.setTarget(0, this.pointerX * this.parallax);
    this.hand.setTarget(1, this.pointerY * this.parallax);
    this.hand.step(dt);
    this.shake.step(dt);
    const { distance, height, shift } = this.solve(v, f, radius, thick, this.stand);
    const cam = this.camera;
    cam.fov = v.fov;
    // seen from higher up the plate takes more room: a step back keeps its front in the window
    const back = distance * (this.back * (1 + Math.abs(this.tip) * 0.0042) - 1);
    const az = this.hand.value(0) * 2.2 * DEG;
    const el = clamp(this.tip - this.hand.value(1) * 1.1, -v.el + 1.5, 68) * DEG;
    // from where it stands, turned about the point over the plate
    E.set(-el, az, 0, 'YXZ');
    Q.setFromEuler(E);
    cam.position.set(0, height - PIVOT, distance + back).applyQuaternion(Q);
    cam.position.y += PIVOT;
    cam.quaternion.copy(Q);
    if (this.shake.value) cam.rotateZ(this.shake.value * 0.0035);
    cam.updateProjectionMatrix();
    // the picture sits where it belongs by shifting the lens, so the perspective stays upright
    const e = cam.projectionMatrix.elements;
    e[8] -= f.x;
    e[9] -= shift + this.shake.value * 0.003;
    if (this.within) {
      const { s, x, y } = this.within;
      for (let i = 0; i < 16; i += 4) {
        e[i] = e[i] * s + e[i + 3] * x;
        e[i + 1] = e[i + 1] * s + e[i + 3] * y;
      }
    }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
  }
}

export function blendViews(a: View, b: View, k: number, out: View) {
  out.top = a.top + (b.top - a.top) * k;
  out.el = a.el + (b.el - a.el) * k;
  out.fov = a.fov + (b.fov - a.fov) * k;
  return out;
}

export function blendFrames(a: Frame, b: Frame, k: number, out: Frame) {
  for (const p of ['low', 'high', 'x', 'reach', 'centre'] as const) out[p] = a[p] + (b[p] - a[p]) * k;
  return out;
}
