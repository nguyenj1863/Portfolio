import * as THREE from 'three';
import { SpringVec, Spring, clamp } from '../motion/spring';

/**
 * Camera poses are described by what they frame, not where the camera is:
 * a target, a viewing direction (azimuth/elevation), the box that must fit
 * and how much of the viewport it may use, plus a lens shift so the subject
 * can sit off-centre without the perspective turning sideways. The distance
 * is solved every frame from the current aspect, so resizing reflows the
 * composition instantly while pose changes glide on springs.
 */
export interface CameraPose {
  target: [number, number, number];
  az: number;
  el: number;
  fov: number;
  /** box (width, height) in metres that must be visible */
  fit: [number, number];
  /** fraction of the viewport width/height the box may use */
  frac: [number, number];
  /** lens shift in NDC (positive moves the subject right/up) */
  shift: [number, number];
  roll?: number;
  /**
   * Wide layouts only: where (NDC x) the right edge of the chapter's column of
   * words sat when this framing was composed. The column stops growing on
   * wide screens while the stage keeps scaling; given this, the subject
   * follows the column instead of drifting away from it.
   */
  panelEdge?: number;
}

const DEG = Math.PI / 180;
// order of components in the spring vector
const K = { tx: 0, ty: 1, tz: 2, az: 3, el: 4, fov: 5, fw: 6, fh: 7, rw: 8, rh: 9, sx: 10, sy: 11, roll: 12 } as const;
const N = 13;

export class CameraRig {
  /** set while a leaving scene ticks: it may not shake the next scene's camera */
  hushed = false;
  readonly camera: THREE.PerspectiveCamera;
  private s: SpringVec;
  private parallax = new SpringVec(2, { frequency: 1.1, damping: 0.9 });
  private shake = new Spring(0, { frequency: 7, damping: 0.25 });
  private pointer = new THREE.Vector2();
  parallaxAmount = 1;
  /** scales every pose's height fraction (the stage sets it from the room the page's bars leave) */
  heightScale = 1;
  /**
   * The aspect wide poses were composed at (0 for none). A fit box can be
   * narrower than what floats around it (labels, the lettering), which the
   * width kept in frame there; a wider window must not bring the subject
   * closer than it was at that aspect, or its edges reach the page's bars.
   */
  composedAspect = 0;
  /** extra dolly multiplier used by transitions (1 = posed distance) */
  readonly dolly = new Spring(1, { frequency: 1.0, damping: 1 });
  private aspect = 1;
  readonly target = new THREE.Vector3();
  distance = 3;

  constructor(pose: CameraPose) {
    this.camera = new THREE.PerspectiveCamera(pose.fov, 1, 0.05, 60);
    this.s = new SpringVec(N, { frequency: 0.85, damping: 1 });
    this.jump(pose);
  }

  private vec(p: CameraPose) {
    return [p.target[0], p.target[1], p.target[2], p.az, p.el, p.fov, p.fit[0], p.fit[1], p.frac[0], p.frac[1], p.shift[0], p.shift[1], p.roll ?? 0];
  }

  /** Glide to a pose; frequency in Hz controls the travel (0.85 ≈ 1 s). */
  go(p: CameraPose, frequency = 0.85, damping = 1) {
    this.s.config = { frequency, damping };
    const v = this.vec(p);
    for (let i = 0; i < N; i++) this.s.setTarget(i, v[i]);
  }

  jump(p: CameraPose) {
    const v = this.vec(p);
    for (let i = 0; i < N; i++) this.s.snap(i, v[i]);
  }

  setPointer(x: number, y: number) {
    this.pointer.set(clamp(x, -1, 1), clamp(y, -1, 1));
  }

  kick(amount = 1) {
    if (this.hushed) return;
    this.shake.velocity += amount * 2.2;
  }

  resize(w: number, h: number) {
    this.aspect = w / Math.max(1, h);
    this.camera.aspect = this.aspect;
  }

  update(dt: number) {
    this.s.step(dt);
    this.parallax.setTarget(0, this.pointer.x * this.parallaxAmount);
    this.parallax.setTarget(1, this.pointer.y * this.parallaxAmount);
    this.parallax.step(dt);
    this.shake.step(dt);
    this.dolly.step(dt);
    const g = (k: number) => this.s.value(k);
    const fov = g(K.fov);
    const vt = Math.tan((fov * DEG) / 2);
    const ht = vt * this.aspect;
    const rw = Math.max(0.05, g(K.rw));
    const rh = Math.max(0.05, g(K.rh) * this.heightScale);
    let need = Math.max(g(K.fw) / 2 / (ht * rw), g(K.fh) / 2 / (vt * rh));
    if (this.composedAspect > 0) need = Math.max(need, g(K.fw) / 2 / (vt * this.composedAspect * rw * this.heightScale));
    const dist = need * this.dolly.value;
    this.distance = dist;
    const az = (g(K.az) + this.parallax.value(0) * 2.2) * DEG;
    const el = (g(K.el) - this.parallax.value(1) * 1.2) * DEG;
    this.target.set(g(K.tx), g(K.ty), g(K.tz));
    const cam = this.camera;
    cam.fov = fov;
    cam.position.set(
      this.target.x + Math.sin(az) * Math.cos(el) * dist,
      this.target.y + Math.sin(el) * dist,
      this.target.z + Math.cos(az) * Math.cos(el) * dist,
    );
    cam.up.set(0, 1, 0);
    cam.lookAt(this.target);
    const roll = g(K.roll) * DEG + this.shake.value * 0.004;
    if (roll) cam.rotateZ(roll);
    cam.updateProjectionMatrix();
    // lens shift
    const e = cam.projectionMatrix.elements;
    e[8] -= g(K.sx);
    e[9] -= g(K.sy) + this.shake.value * 0.003;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
  }

  get settled() {
    return this.s.settled;
  }
}
