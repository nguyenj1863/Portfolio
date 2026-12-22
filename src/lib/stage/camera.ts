import * as THREE from 'three';
import { SpringVec, Spring, clamp } from '../motion/spring';

/**
 * The camera, described by what it frames rather than where it is. Every stop
 * has the same shape (a round platform with something standing on it), so a
 * view only says how tall the artwork is and from where it is seen. The
 * distance and the lens shift are solved from the room the page leaves
 * between its bars, whatever the window's size: the front edge of the
 * platform sits on the lower bound, the top of the artwork stays under the
 * upper one, and the platform's sides stay in the window.
 *
 * Views are blended by where the visitor is along the row; nothing here has a
 * clock of its own except the hand's parallax and a shake.
 */
export interface View {
  /** how tall the artwork is above the platform (m) */
  top: number;
  /** degrees: from the side, from above, and the lens */
  az: number;
  el: number;
  fov: number;
}

export const VIEW: View = { top: 1.62, az: 0, el: 9.5, fov: 26 };
export const VIEW_COMPACT: View = { top: 1.4, az: 0, el: 12, fov: 30 };

/** where on the window the picture belongs, in NDC */
export interface Frame {
  /** lower and upper bound for the platform and the artwork */
  low: number;
  high: number;
  /** where the platform's axis stands, and how far its sides may reach from there */
  x: number;
  reach: number;
  /** 0: the platform's front sits on the lower bound; 1: the picture is centred between the two */
  centre: number;
}

const DEG = Math.PI / 180;
/** what the camera looks at and turns around: a point over the middle of the platform */
export const PIVOT = 0.74;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  readonly target = new THREE.Vector3(0, PIVOT, 0);
  /** degrees the visitor has tipped the view, and how far it has drawn back (1 = where it belongs) */
  tip = 0;
  back = 1;
  /** sideways shift while a panel covers part of the window, NDC */
  aside = 0;
  parallax = 1;
  distance = 6;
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

  /** how far the camera stands and how far the picture is shifted up, for a view in a frame */
  solve(v: View, f: Frame, radius: number, thick: number) {
    const t = Math.tan((v.fov * DEG) / 2);
    const s = Math.sin(v.el * DEG);
    const c = Math.cos(v.el * DEG);
    // the two points that bound the picture: under the platform's front edge, and the top of the artwork
    const lowBack = (-thick - PIVOT) * s + radius * c;
    const lowUp = (-thick - PIVOT) * c - radius * s;
    const topBack = (v.top - PIVOT) * s;
    const topUp = (v.top - PIVOT) * c;
    const room = f.high - f.low;
    let near = lowBack + 0.4;
    let far = 40;
    for (let i = 0; i < 26; i++) {
      const d = (near + far) / 2;
      const tall = topUp / ((d - topBack) * t) - lowUp / ((d - lowBack) * t);
      const wide = radius / ((d - radius * 0.35 * c) * t * this.aspect);
      if (tall > room || wide > f.reach) near = d;
      else far = d;
    }
    const d = far;
    const low = lowUp / ((d - lowBack) * t);
    const top = topUp / ((d - topBack) * t);
    const onFloor = f.low - low;
    const centred = (f.low + f.high) / 2 - (low + top) / 2;
    return { distance: d, shift: onFloor + (centred - onFloor) * f.centre };
  }

  update(dt: number, v: View, f: Frame, radius: number, thick: number) {
    this.hand.setTarget(0, this.pointerX * this.parallax);
    this.hand.setTarget(1, this.pointerY * this.parallax);
    this.hand.step(dt);
    this.shake.step(dt);
    const { distance, shift } = this.solve(v, f, radius, thick);
    // seen from higher up the platform takes more room: a step back keeps its front in the window
    const d = distance * this.back * (1 + Math.abs(this.tip) * 0.0042);
    this.distance = d;
    const az = (v.az + this.hand.value(0) * 2.4) * DEG;
    const el = clamp(v.el + this.tip - this.hand.value(1) * 1.3, 1.2, 80) * DEG;
    const cam = this.camera;
    cam.fov = v.fov;
    cam.position.set(Math.sin(az) * Math.cos(el) * d, PIVOT + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.target);
    if (this.shake.value) cam.rotateZ(this.shake.value * 0.0035);
    cam.updateProjectionMatrix();
    // the picture sits off centre by shifting the lens, so the perspective stays upright
    const e = cam.projectionMatrix.elements;
    e[8] -= f.x + this.aside;
    e[9] -= shift + this.shake.value * 0.003;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
  }

  /** half the width of what is in view at a depth `z` (room frame), left and right of the platform's axis */
  sides(z: number, f: Frame) {
    const t = Math.tan((this.camera.fov * DEG) / 2) * this.aspect;
    const d = this.distance - z;
    return { left: d * t * (1 + f.x), right: d * t * (1 - f.x) };
  }
}

export function blendViews(a: View, b: View, k: number, out: View) {
  out.top = a.top + (b.top - a.top) * k;
  out.az = a.az + (b.az - a.az) * k;
  out.el = a.el + (b.el - a.el) * k;
  out.fov = a.fov + (b.fov - a.fov) * k;
  return out;
}
