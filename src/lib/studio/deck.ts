import * as THREE from 'three';
import { stylize, type StudioMaterial } from './materials';
import { Spring } from '../motion/spring';

/**
 * The turntable: platter physics (motor, inertia, hand drag and scratch),
 * the tonearm (yaw solved so the stylus lands on a given groove radius, cue
 * lift), the transport controls, and the label, painted on a canvas so each
 * chapter gets its own side.
 *
 * Deck space (glTF): origin on the floor under the plinth centre, +Z towards
 * the camera, John stands behind the back edge (z < -0.35).
 */

const RPM33 = (33.333 / 60) * Math.PI * 2;
const _c = new THREE.Vector3();
/** fader rest position along its slot (0..1) */
const FADER0 = 0.167;
const FADER_SPAN = 0.3;

export interface LabelSpec {
  title: string;
  side: string;
  color: string;
  ink: string;
}

/** a chapter's label (colour, title on an arc, side and small print), drawn on a square canvas of size S */
export function drawLabelArt(g: CanvasRenderingContext2D, S: number, spec: LabelSpec) {
  g.fillStyle = spec.color;
  g.fillRect(0, 0, S, S);
  const cx = S / 2;
  g.save();
  g.translate(cx, cx);
  // the label's UVs run mirrored relative to the canvas
  g.scale(-1, 1);
  g.fillStyle = spec.ink;
  g.strokeStyle = spec.ink;
  // rings
  g.lineWidth = 3;
  g.globalAlpha = 0.85;
  g.beginPath();
  g.arc(0, 0, S * 0.47, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(0, 0, S * 0.16, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  // title on an arc
  const title = spec.title;
  g.font = `900 ${Math.round(S * 0.085)}px "Archivo Black", "Arial Black", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const R = S * 0.33;
  const spread = Math.min(Math.PI * 0.95, title.length * 0.15);
  for (let i = 0; i < title.length; i++) {
    const a = -Math.PI / 2 - spread / 2 + (spread * (i + 0.5)) / title.length;
    g.save();
    g.rotate(a + Math.PI / 2);
    g.translate(0, -R);
    g.fillText(title[i], 0, 0);
    g.restore();
  }
  // side + small print at the bottom
  g.font = `600 ${Math.round(S * 0.05)}px "IBM Plex Mono", ui-monospace, monospace`;
  g.fillText(spec.side, 0, S * 0.27);
  g.font = `500 ${Math.round(S * 0.032)}px "IBM Plex Mono", ui-monospace, monospace`;
  g.globalAlpha = 0.8;
  g.fillText('STEREO', -S * 0.25, 0);
  g.fillText('33⅓ RPM', S * 0.25, 0);
  g.restore();
}

export class Deck {
  readonly root: THREE.Object3D;
  readonly materials: StudioMaterial[];
  readonly platter: THREE.Object3D;
  readonly record: THREE.Object3D;
  readonly label: THREE.Mesh;
  readonly tonearm: THREE.Object3D;
  readonly lift: THREE.Object3D;
  readonly sockets: Record<string, THREE.Object3D> = {};
  readonly parts: Record<string, THREE.Object3D> = {};
  readonly armYaw0: number;
  readonly armLength: number;
  private stylusLocal = new THREE.Vector3();
  private center = new THREE.Vector3();
  private pivot = new THREE.Vector3();

  /** transition surge 0..1: the record speeds up and its grooves turn to halftone */
  surge = 0;
  private vinylMat: StudioMaterial | null = null;
  /** platter angle (rad) and angular speed (rad/s) */
  angle = 0;
  speed = 0;
  /** motor on/off and pitch (1 = nominal) */
  motor = false;
  pitch = 1;
  rpm = RPM33;
  /** 0..1: how firmly a hand is holding the record (drag) */
  hold = 0;
  /** scratch: when >0 the record angle follows `scratchTarget` */
  scratch = 0;
  scratchVel = 0;
  /** tonearm state */
  readonly armYaw = new Spring(0, { frequency: 1.4, damping: 0.85 });
  readonly armLift = new Spring(0, { frequency: 2.4, damping: 0.7 });
  /** groove radius being played (m) */
  groove = 0.284;
  /** buttons and knobs (0..1) */
  readonly start = new Spring(0, { frequency: 6, damping: 0.5 });
  readonly fader = new Spring(FADER0, { frequency: 3, damping: 0.75 });
  readonly power = new Spring(0, { frequency: 3, damping: 0.6 });
  /** label colour presence 0..1 (selective colour arrives on contact) */
  readonly labelColor = new Spring(1, { frequency: 1.6, damping: 1 });
  readonly stylusColor = new Spring(1, { frequency: 2, damping: 1 });

  private labelCanvas: HTMLCanvasElement;
  private labelTex: THREE.CanvasTexture;
  private labelMat: StudioMaterial;
  private stylusMat: StudioMaterial | null = null;
  private faderX0 = 0;
  private stylusTip: THREE.Object3D;

  constructor(scene: THREE.Object3D) {
    this.root = scene;
    this.materials = stylize(scene, { outlineWidth: 1.4 });
    const get = (n: string) => {
      const o = scene.getObjectByName(n);
      if (!o) throw new Error(`[deck] missing ${n}`);
      return o;
    };
    this.platter = get('Platter');
    this.record = get('Record');
    this.label = get('Label') as THREE.Mesh;
    this.tonearm = get('Tonearm');
    this.lift = get('TonearmLift');
    for (const n of ['socket_letters', 'socket_cable', 'socket_record', 'socket_grip', 'socket_stylus']) this.sockets[n] = get(n);
    for (const n of ['StartButton', 'Speed33', 'Speed45', 'PitchKnob', 'PowerKnob', 'Stylus', 'Arm', 'ControlsBase', 'Plinth', 'Top'])
      this.parts[n] = get(n);
    const deckNode = scene.getObjectByName('Deck');
    const ex = (deckNode?.userData ?? {}) as { armYaw?: number; armLength?: number };
    this.armYaw0 = this.tonearm.rotation.y;
    void ex;
    this.armLength = ex.armLength ?? 0.475;
    this.stylusTip = this.sockets.socket_stylus;
    this.faderX0 = this.parts.PitchKnob.position.x;

    scene.updateMatrixWorld(true);
    this.stylusLocal.copy(this.stylusTip.position).applyMatrix4(this.lift.matrix);
    this.center.copy(this.platter.position);
    this.pivot.copy(this.tonearm.position);

    // label: canvas texture
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.width = this.labelCanvas.height = 512;
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.colorSpace = THREE.SRGBColorSpace;
    this.labelTex.anisotropy = 4;
    this.labelMat = this.label.material as StudioMaterial;
    this.labelMat.uniforms.uMap = { value: this.labelTex };
    this.labelMat.defines = { ...this.labelMat.defines, HAS_MAP: '' };
    this.labelMat.uniforms.uColor.value.set('#ffffff');
    this.labelMat.uniforms.uShade.value.set('#b5b5b5');
    this.labelMat.needsUpdate = true;
    this.paintLabel({ title: 'JOHN NGUYEN', side: 'SIDE A · 33⅓', color: '#ff681c', ink: '#0b0b0b' });

    const stylus = this.parts.Stylus as THREE.Mesh;
    this.stylusMat = (stylus.material as StudioMaterial) ?? null;
    this.vinylMat = ((this.record as THREE.Mesh).material as StudioMaterial) ?? null;
  }

  paintLabel(spec: LabelSpec) {
    const g = this.labelCanvas.getContext('2d')!;
    g.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
    drawLabelArt(g, this.labelCanvas.width, spec);
    this.labelTex.needsUpdate = true;
  }

  /** what the label shows now (read only: copy it, do not draw on it) */
  get labelArt(): HTMLCanvasElement {
    return this.labelCanvas;
  }

  /**
   * Paint the label yourself (a record's own art). `fn` gets the label's
   * canvas, cleared, and its size: canvas x runs along the platter's +x and
   * canvas y (down) along its -z, so seen from the front at rest the canvas
   * shows upside down unless it is flipped.
   */
  drawLabel(fn: (g: CanvasRenderingContext2D, size: number) => void) {
    const g = this.labelCanvas.getContext('2d')!;
    const S = this.labelCanvas.width;
    g.save();
    g.clearRect(0, 0, S, S);
    fn(g, S);
    g.restore();
    this.labelTex.needsUpdate = true;
  }

  /** stylus position in deck space for a given arm yaw (rad, absolute) */
  private stylusAt(yaw: number, out: THREE.Vector3) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const x = this.stylusLocal.x;
    const z = this.stylusLocal.z;
    return out.set(this.pivot.x + x * c + z * s, 0, this.pivot.z - x * s + z * c);
  }

  /** absolute yaw that puts the stylus at groove radius r (searching from the rest position inward) */
  yawForRadius(r: number) {
    const v = new THREE.Vector3();
    const dist = (yaw: number) => {
      this.stylusAt(yaw, v);
      return Math.hypot(v.x - this.center.x, v.z - this.center.z);
    };
    let lo = this.armYaw0;
    let hi = this.armYaw0 + 1.2;
    // coarse scan for the first crossing
    let prev = dist(lo);
    for (let i = 1; i <= 48; i++) {
      const y = this.armYaw0 + (1.2 * i) / 48;
      const d = dist(y);
      if ((prev - r) * (d - r) <= 0) {
        lo = y - 1.2 / 48;
        hi = y;
        break;
      }
      prev = d;
    }
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if ((dist(lo) - r) * (dist(mid) - r) <= 0) hi = mid;
      else lo = mid;
    }
    return (lo + hi) / 2;
  }

  /** yaw offset (relative to parked) for a groove radius */
  playYaw(r = this.groove) {
    return this.yawForRadius(r) - this.armYaw0;
  }

  setFader(v: number) {
    this.fader.target = Math.max(0, Math.min(1, v));
  }

  update(dt: number) {
    // motor drives toward rpm*pitch; a hand on the record drags it
    const want = this.motor ? this.rpm * this.pitch : 0;
    const torque = this.motor ? 2.6 : 0.9;
    const drag = this.hold * 9;
    if (this.scratch > 0) {
      this.speed += (this.scratchVel - this.speed) * Math.min(1, dt * 30 * this.scratch);
    } else {
      this.speed += (want - this.speed) * Math.min(1, dt * torque);
      this.speed -= this.speed * Math.min(1, dt * drag);
    }
    this.angle += this.speed * dt * (1 + this.surge * 5);
    // records turn clockwise seen from above: a positive speed winds the platter negative about +Y
    this.platter.rotation.y = -this.angle;
    if (this.vinylMat) this.vinylMat.uniforms.uDots.value = this.surge;

    this.armYaw.step(dt);
    this.armLift.step(dt);
    this.tonearm.rotation.y = this.armYaw0 + this.armYaw.value;
    this.lift.rotation.x = this.armLift.value;
    // a playing stylus slowly tracks inward
    if (this.motor && this.armLift.value < 0.01 && this.armYaw.value > 0.2) {
      this.groove = Math.max(0.17, this.groove - dt * 0.00018);
    }

    this.start.step(dt);
    this.parts.StartButton.position.y = this.partsY('StartButton') - this.start.value * 0.004;
    this.fader.step(dt);
    this.parts.PitchKnob.position.x = this.faderX0 + (this.fader.value - FADER0) * FADER_SPAN;
    this.power.step(dt);
    this.parts.PowerKnob.rotation.y = -this.power.value * 1.4;

    this.labelColor.step(dt);
    this.labelMat.uniforms.uSat.value = this.labelColor.value;
    this.stylusColor.step(dt);
    if (this.stylusMat) this.stylusMat.uniforms.uSat.value = this.stylusColor.value;
    this.root.updateMatrixWorld(true);
  }

  private baseY = new Map<string, number>();
  private partsY(name: string) {
    let y = this.baseY.get(name);
    if (y === undefined) {
      y = this.parts[name].position.y;
      this.baseY.set(name, y);
    }
    return y;
  }

  /** deck-space point -> world */
  toWorld(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyMatrix4(this.root.matrixWorld);
  }

  /** world position of a socket */
  socket(name: string, out: THREE.Vector3) {
    return out.setFromMatrixPosition(this.sockets[name].matrixWorld);
  }

  /**
   * Angles over the record are measured in the deck's XZ plane from +X, with
   * +90° pointing at the back edge (towards John): z = centre.z - sin(a) * r.
   * The record turns clockwise from above, so a point fixed on the vinyl
   * at record angle `a` is at world angle `a - this.angle`.
   */
  worldAngle(recordAngle: number) {
    return recordAngle - this.angle;
  }

  recordAngle(worldAngle: number) {
    return worldAngle + this.angle;
  }

  /** world angle (see above) of a world point around the record centre */
  angleOf(p: THREE.Vector3) {
    const top = this.sockets.socket_record;
    const c = this.toWorld(top.position.x, top.position.y, top.position.z, _c);
    return Math.atan2(-(p.z - c.z), p.x - c.x);
  }

  /** world position of a point on the record at radius r and angle a (record space, rotates with it) */
  recordPoint(r: number, a: number, out: THREE.Vector3) {
    const top = this.sockets.socket_record;
    out.set(Math.cos(a - this.angle) * r, 0, -Math.sin(a - this.angle) * r);
    out.x += top.position.x;
    out.y = top.position.y + 0.002;
    out.z += top.position.z;
    return out.applyMatrix4(this.root.matrixWorld);
  }

  /** world position of a fixed point over the record (not rotating) */
  recordFixed(r: number, a: number, out: THREE.Vector3) {
    const top = this.sockets.socket_record;
    out.set(top.position.x + Math.cos(a) * r, top.position.y + 0.002, top.position.z - Math.sin(a) * r);
    return out.applyMatrix4(this.root.matrixWorld);
  }
}
