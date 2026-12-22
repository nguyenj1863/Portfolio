import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import type { Kit } from './kit';
import { toward } from './kit';

/**
 * The figure: a programming block that grew legs and tied a band round its
 * eyes. This is only its body: where its limbs, eyes and band go for what it
 * is doing. What it does is the scene's business.
 */
export class Figure {
  /** its feet */
  readonly p = new THREE.Vector3();
  /** which way it faces: 0 the viewer, positive to the right */
  yaw = 0;
  yawTo = 0;
  /** about its middle: forward and sideways */
  pitch = 0;
  roll = 0;
  leanTo = 0;
  /** walking: how much, and where in the step it is */
  walk = 0;
  walkTo = 0;
  stride = 0;
  /** 0 hanging, 1 straight up */
  readonly arms = new Spring(0, { frequency: 4.5, damping: 0.5 });
  /** how tall it is: under 1 squashed, over 1 stretched */
  readonly tall = new Spring(1, { frequency: 6.5, damping: 0.3 });
  /** pressed flat against something in front of it */
  readonly flat = new Spring(1, { frequency: 4.5, damping: 0.36 });
  /** off the ground by itself, on top of where it is */
  lift = 0;
  /** legs out in front, 0..1 */
  sit = 0;
  sitTo = 0;
  /** legs kicking in the air */
  kick = 0;
  /** where it looks, -1..1 */
  readonly gaze = new THREE.Vector2();
  readonly gazeTo = new THREE.Vector2();
  /** eyes: 0 shut, 1 open, more when it is startled */
  eyes = 1;
  eyesTo = 1;
  private blink = 2;
  private flutter = 0;
  private readonly was = new THREE.Vector3();
  private readonly tail = new Spring(0.3, { frequency: 2.6, damping: 0.3 });
  private readonly sway = new Spring(0, { frequency: 2.2, damping: 0.25 });

  constructor(private readonly kit: Kit) {}

  /** straight to a pose, nothing left over from before */
  snap() {
    this.yaw = this.yawTo;
    this.walk = this.walkTo;
    this.sit = this.sitTo;
    this.eyes = this.eyesTo;
    this.gaze.copy(this.gazeTo);
    this.tall.snap(1);
    this.was.copy(this.p);
  }

  /** at rest: every limb where it belongs */
  calm() {
    this.walkTo = 0;
    this.kick = 0;
    this.sitTo = 0;
    this.leanTo = 0;
    this.pitch = 0;
    this.roll = 0;
    this.arms.target = 0;
    this.eyesTo = 1;
    this.gazeTo.set(0, 0);
  }

  update(dt: number) {
    const { kit, p } = this;
    const get = (n: string) => kit.get(n);
    const h = Math.max(dt, 1e-4);
    const vx = (p.x - this.was.x) / h;
    const vy = (p.y - this.was.y) / h;
    const vz = (p.z - this.was.z) / h;
    this.was.copy(p);
    const speed = Math.min(3, Math.hypot(vx, vz));

    // the short way round
    const turn = Math.atan2(Math.sin(this.yawTo - this.yaw), Math.cos(this.yawTo - this.yaw));
    this.yaw = toward(this.yaw, this.yaw + turn, 11, dt);
    this.walk = toward(this.walk, this.walkTo, 14, dt);
    this.sit = toward(this.sit, this.sitTo, 9, dt);
    this.gaze.lerp(this.gazeTo, 1 - Math.exp(-dt * 12));
    this.blink -= dt;
    if (this.blink < -0.11) this.blink = 1.4 + Math.random() * 3.2;
    this.eyes = toward(this.eyes, this.eyesTo, 16, dt);
    this.arms.step(dt);
    this.tall.step(dt);
    this.flat.step(dt);

    const fig = get('fig');
    fig.position.copy(p);
    fig.position.y += this.lift - this.sit * 0.064;
    fig.rotation.y = this.yaw;
    const tilt = get('fig_tilt');
    const step = Math.sin(this.stride);
    tilt.rotation.set(this.pitch + this.leanTo + this.walk * 0.1, 0, this.roll + step * 0.05 * this.walk);
    tilt.position.y = 0.145 + Math.abs(Math.cos(this.stride)) * 0.011 * this.walk;

    const s = THREE.MathUtils.clamp(this.tall.value, 0.45, 1.5);
    const body = get('fig_body');
    const d = THREE.MathUtils.clamp(this.flat.value, 0.35, 1.25);
    body.scale.set(1 / Math.sqrt(s * d), s / Math.sqrt(d), d / Math.sqrt(s));

    this.stride += dt * 15 * Math.max(this.walk, this.kick);
    const swing = step * 0.85 * this.walk;
    const kicking = Math.sin(this.stride * 1.4) * 0.9 * this.kick;
    get('fig_leg_l').rotation.x = swing + kicking - this.sit * 1.42;
    get('fig_leg_r').rotation.x = -swing - kicking - this.sit * 1.36;
    const up = this.arms.value;
    const wave = Math.sin(this.stride * 1.3) * 0.5 * this.kick;
    get('fig_arm_l').rotation.set(-swing * 0.8, 0, -0.16 - up * 2.5 - wave);
    get('fig_arm_r').rotation.set(swing * 0.8, 0, 0.16 + up * 2.5 - wave);

    const shut = this.blink < 0 ? 0.12 : 1;
    get('fig_eyes').scale.set(this.eyes > 1 ? this.eyes : 1, Math.max(0.1, Math.min(shut, this.eyes) * (this.eyes > 1 ? this.eyes : 1)), 1);
    const pupils = get('fig_pupils');
    pupils.position.x = this.gaze.x * 0.0095;
    pupils.position.y = 0.108 + this.gaze.y * 0.0095;
    pupils.scale.y = Math.max(0.1, Math.min(shut, this.eyes));

    // the ends of the band fly behind it
    this.flutter += dt * (5 + speed * 16);
    this.tail.target = THREE.MathUtils.clamp(0.28 + speed * 1.2 - vy * 0.75, -0.3, 2.5);
    this.tail.step(dt);
    this.sway.target = Math.sin(this.flutter) * (0.07 + Math.min(0.2, speed * 0.2));
    this.sway.step(dt);
    get('fig_tail_a').rotation.set(this.tail.value, 0, this.sway.value - 0.12);
    get('fig_tail_b').rotation.set(this.tail.value * 0.86 + 0.12, 0, -this.sway.value + 0.16);
  }
}
