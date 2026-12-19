import * as THREE from 'three';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import { drawLabelArt, type LabelSpec } from '../deck';
import { createMaterial, instancedPart, withMap, STYLES, type StudioMaterial } from '../materials';
import { Set, canvasTexture, popIn, sinkOut } from './set';
import { DOWN, env, placeHand, v3 } from './common';

/**
 * Track 05, contact: the B-side.
 *
 * Side A (his name, tracks 01 to 04) is nearly over when you arrive. Each
 * time round:
 *
 *   PLAY    the needle travels in towards the label while he nods along
 *   RUNOUT  it reaches the run-out groove and sticks there, ticking: four
 *           ticks, a gap, two (Morse for HI, and each tick leaves a dot in
 *           the air over the arm). The label goes grey; he stops nodding,
 *           looks at the arm, looks at you
 *   RETURN  the arm lifts and goes home by itself and the platter stops
 *   GRAB    he leans in and takes the record by its back edge
 *   FLIP    and flips it. From A to B he overdoes it: the record goes up out
 *           of the picture and stays gone. He looks up, looks at you, looks
 *           up again and flinches, and it comes down on the spindle, B side
 *           up, wobbling round like a coin before it lies flat
 *   SHOW    side B: SAY HI and the three ways to reach him. He shows it to
 *           you, then waves
 *   DROP    the needle goes down on side B, which plays for longer
 *
 * From B back to A the flip is small but turns the record over twice, so
 * B lands on top again: a double take, and a smaller flip puts A up.
 *
 * The record in the air stands in for the deck's own, which is hidden while
 * it flies: the same vinyl and label shapes, with a label on each face. The
 * art on the faces is the art the deck's label would have, so handing back
 * to the deck at either end changes nothing you can see.
 */

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const INK = '#0b0b0b';
const ORANGE = '#ff681c';
const PAPER = '#f3f2ee';
const SIDE_A: LabelSpec = { title: 'JOHN NGUYEN', side: 'SIDE A · 01–04', color: ORANGE, ink: INK };

// ------------------------------------------------------------------ layout
const TOP = 0.403;
/** the middle of the record's thickness above the platter (the vinyl runs 0.043 to 0.050 up) */
const MID = 0.0466;
const VINYL_BOTTOM = 0.043;
/** where his fingers take the record: just inside the rim, either side of the back */
const RIM_R = 0.28;
const RIM_L = Math.PI * 0.36;
const RIM_RT = Math.PI * 0.64;
/** grooves: where side A has got to when you arrive, where a side starts, and the run-out (as far in as the arm goes) */
const ARRIVE_R = 0.215;
const START_R = 0.27;
const RUNOUT_R = 0.142;
/** labels are drawn square to the camera, which looks from a little to the right */
const CAM_YAW = 8 * DEG;

// ------------------------------------------------------------------ timing
const T_PLAY_A = 2.0;
const T_PLAY_B = 6.5;
const T_RUNOUT = 3.0;
const T_RETURN = 1.1;
const T_GRAB = 0.95;
const T_REGRAB = 0.6;
const T_LAND = 1.55;
const T_SETTLE = 1.3;
const T_HUH = 1.3;
const T_SHOW_B = 2.7;
const T_SHOW_A = 0.8;
const T_DROP = 1.3;
/** the run-out groove's ticks: four, a gap, two */
const TICKS = [0.35, 0.53, 0.71, 0.89, 1.45, 1.63];
/** each tick's dot, along a line over the arm: dots for H, a space, dots for I */
const DOT_X = [-0.075, -0.052, -0.029, -0.006, 0.04, 0.063];
/** cartoon gravity (m/s²) */
const G = 7.5;

interface Flip {
  /** metres above the deck at the top of the throw */
  apex: number;
  /** half turns in the air: an odd number lands the other side up */
  half: number;
  /** the big one, out of the picture and back */
  gag: boolean;
}
const BIG: Flip = { apex: 4, half: 7, gag: true };
const TWICE: Flip = { apex: 0.36, half: 4, gag: false };
const SMALL: Flip = { apex: 0.2, half: 1, gag: false };
const airTime = (f: Flip) => 2 * Math.sqrt((2 * f.apex) / G);

/** a little higher than the other chapters, so the face of the record shows (and which side is up) */
export const CONTACT_WIDE: CameraPose = {
  target: [-0.02, 0.6, -0.12],
  az: 8,
  el: 22,
  fov: 28,
  fit: [1.71, 1.31],
  frac: [0.55, 0.8],
  shift: [0.4, 0.076],
  // on a wide screen the column of words stops growing: the deck comes back towards it
  panelEdge: -0.196,
};

export const CONTACT_COMPACT: CameraPose = {
  target: [-0.04, 0.58, -0.1],
  az: 6,
  el: 22,
  fov: 28,
  fit: [1.3, 1.0],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

// ------------------------------------------------------------------ helpers

function fontVar(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback;
  const v =
    getComputedStyle(document.body).getPropertyValue(name).trim() ||
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

/**
 * Side B: what the flip is for. Paper where side A is orange, so which side
 * is up shows from across the room. Drawn upright about the canvas centre,
 * +y towards you: the title goes in the near half, where the spindle cannot
 * stand in front of it.
 */
function drawSideB(g: CanvasRenderingContext2D, S: number) {
  const mono = fontVar('--font-plex-mono', 'ui-monospace, monospace');
  const sans = fontVar('--font-archivo', '"Arial Black", Arial, sans-serif');
  g.fillStyle = PAPER;
  g.fillRect(-S, -S, 2 * S, 2 * S);
  g.strokeStyle = INK;
  g.lineWidth = S * 0.014;
  g.beginPath();
  g.arc(0, 0, S * 0.47, 0, TAU);
  g.stroke();
  g.lineWidth = S * 0.004;
  g.beginPath();
  g.arc(0, 0, S * 0.43, 0, TAU);
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // the small print beside the spindle and behind it
  g.font = `600 ${Math.round(S * 0.05)}px ${mono}`;
  g.fillText('SIDE B', -S * 0.24, -S * 0.04);
  g.font = `500 ${Math.round(S * 0.034)}px ${mono}`;
  g.fillText('33⅓ RPM', S * 0.24, -S * 0.04);
  g.fillText('TRACK 05', 0, -S * 0.3);
  // as wide as the near half allows
  let px = Math.round(S * 0.17);
  g.font = `900 ${px}px ${sans}`;
  const w = g.measureText('SAY HI').width;
  if (w > S * 0.62) px = Math.floor((px * S * 0.62) / w);
  g.font = `900 ${px}px ${sans}`;
  g.fillStyle = ORANGE;
  g.fillText('SAY HI', 0, S * 0.16);
  g.fillStyle = INK;
  g.font = `600 ${Math.round(S * 0.034)}px ${mono}`;
  g.fillText('EMAIL  LINKEDIN  GITHUB', 0, S * 0.3);
}

/**
 * A side's label as the deck's would show it with the platter at `angle`,
 * turned square to the camera (the deck's label maps the canvas mirrored;
 * drawLabelArt mirrors on its own, side B is mirrored here).
 */
function paintSide(g: CanvasRenderingContext2D, S: number, side: number, angle: number) {
  g.save();
  g.clearRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  if (side === 1) {
    g.rotate(angle + CAM_YAW);
    g.scale(1, -1);
    drawSideB(g, S);
  } else {
    g.rotate(angle + CAM_YAW + Math.PI);
    g.translate(-S / 2, -S / 2);
    drawLabelArt(g, S, SIDE_A);
  }
  g.restore();
}

const X = v3(1, 0, 0);
const Y = v3(0, 1, 0);
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _c = new THREE.Vector3();
const _ax = new THREE.Vector3();
const _qx = new THREE.Quaternion();
const _qy = new THREE.Quaternion();
const _qt = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _q0 = new THREE.Quaternion();

type Phase = 'wait' | 'play' | 'runout' | 'return' | 'grab' | 'flip' | 'land' | 'huh' | 'show' | 'drop';

class BSide extends Set {
  phase: Phase = 'wait';
  t = 0;
  private prevT = -1e-6;
  /** 0: side A is up, 1: side B */
  side = 0;
  /** the flips that turn it over this time, and which one is under way */
  private plan: Flip[] = [BIG];
  fi = 0;
  flip: Flip = BIG;
  stillPose = false;
  private stilled = false;
  private s!: Studio;
  private lastFace = '';
  private playing = true;
  private noteT = 0;
  private yawFrom = 0;
  private yawRun = 0;

  // the record in the air
  private air!: THREE.Group;
  private topCanvas!: HTMLCanvasElement;
  private botCanvas!: HTMLCanvasElement;
  private topTex!: THREE.CanvasTexture;
  private botTex!: THREE.CanvasTexture;
  private faceMats: StudioMaterial[] = [];
  private flying = false;
  private v0 = 0;
  private tAir = 1;
  private psi0 = 0;
  private dpsi = 0;
  private theta = 0;
  private precess = 0;
  private readonly center = new THREE.Vector3();

  // the ticks' dots
  private dots!: THREE.InstancedMesh;
  private readonly dotAt = new THREE.Vector3();

  /** where his eyes go */
  readonly recordLook = new THREE.Vector3();
  readonly stylusLook = new THREE.Vector3();
  readonly upLook = new THREE.Vector3();
  readonly homeLook = new THREE.Vector3();

  protected build(s: Studio) {
    const d = s.deck!;
    d.platter.getWorldPosition(this.center);
    const g = new THREE.Group();
    const rec = d.record as THREE.Mesh;
    const vinyl = new THREE.Mesh(rec.geometry, rec.material);
    vinyl.position.y = -MID;
    vinyl.castShadow = rec.castShadow;
    vinyl.receiveShadow = rec.receiveShadow;
    g.add(vinyl);
    this.topTex = canvasTexture(512, 512, () => {});
    this.botTex = canvasTexture(512, 512, () => {});
    this.topCanvas = this.topTex.image as HTMLCanvasElement;
    this.botCanvas = this.botTex.image as HTMLCanvasElement;
    const face = (tex: THREE.CanvasTexture) => {
      const m = createMaterial('Label', { style: { ...STYLES.Label, color: '#ffffff', shade: '#b5b5b5' } });
      withMap(m, tex);
      this.faceMats.push(m);
      return m;
    };
    const lg = d.label.geometry;
    const top = new THREE.Mesh(lg, face(this.topTex));
    top.position.y = -MID;
    g.add(top);
    // the other face: turned over (which also mirrors it front to back, so it lands the right way round), just under the vinyl
    const under = lg.clone();
    under.rotateX(Math.PI);
    under.computeBoundingBox();
    under.translate(0, VINYL_BOTTOM - MID - 0.0003 - under.boundingBox!.max.y, 0);
    g.add(new THREE.Mesh(under, face(this.botTex)));
    g.visible = false;
    this.air = g;
    this.dynamic.add(g);

    this.dots = instancedPart(new THREE.SphereGeometry(0.0068, 14, 10), 'Accent', TICKS.length, { outline: 1, cast: false });
    this.dynamic.add(this.dots);
  }

  protected reset(s: Studio) {
    this.s = s;
    this.phase = 'wait';
    this.t = 0;
    this.prevT = -1e-6;
    this.side = 0;
    this.plan = [BIG];
    this.fi = 0;
    this.flip = BIG;
    this.stillPose = false;
    this.stilled = false;
    this.lastFace = '';
    this.playing = true;
    this.noteT = 0.6;
    this.ground(s);
    this.dots.count = 0;
    const d = s.deck!;
    this.yawFrom = d.playYaw(ARRIVE_R);
    this.yawRun = d.playYaw(RUNOUT_R);
  }

  protected onGone(s: Studio) {
    this.ground(s);
  }

  /** the deck's own record back where it belongs, the one in the air gone */
  private ground(s: Studio) {
    this.flying = false;
    this.air.visible = false;
    s.deck!.record.visible = true;
  }

  face(name: string) {
    if (this.isLeaving || name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor?.express(name as Parameters<Actor['express']>[0]);
  }

  private at(x: number) {
    return this.prevT < x && this.t >= x;
  }

  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
    this.prevT = -1e-6;
    const a = this.s.actor!;
    switch (p) {
      case 'runout':
        a.play(RUNOUT_CLIP, { restart: true });
        break;
      case 'return':
        a.play(RETURN_CLIP, { restart: true });
        break;
      case 'grab':
        a.play(this.fi ? REGRAB_CLIP : GRAB_CLIP, { restart: true });
        break;
      case 'flip':
        this.flip = this.plan[this.fi] ?? BIG;
        a.play(this.flip.gag ? FLIP_BIG : this.flip === TWICE ? FLIP_TWICE : FLIP_SMALL, { restart: true });
        break;
      case 'land':
        a.play(this.flip.gag ? LAND_BIG : LAND_PLAIN, { restart: true });
        break;
      case 'huh':
        a.play(HUH_CLIP, { restart: true });
        break;
      case 'show':
        a.play(this.side ? SHOW_B : SHOW_A, { restart: true });
        break;
      case 'drop':
        a.play(DROP_CLIP, { restart: true });
        break;
      default:
        break;
    }
  }

  protected tick(s: Studio, dt: number) {
    if (this.isLeaving) {
      // the next chapter has the deck: its record goes straight back, and only the dots finish
      if (this.flying || !s.deck!.record.visible) this.ground(s);
      this.placeDots(s);
      return;
    }
    if (s.reduced) {
      this.still(s);
      return;
    }
    if (this.stilled) this.unstill(s);
    this.prevT = this.t;
    this.t += dt;
    switch (this.phase) {
      case 'wait':
        if (this.live) this.go('play');
        break;
      case 'play':
        if (this.t >= (this.side ? T_PLAY_B : T_PLAY_A)) this.go('runout');
        break;
      case 'runout':
        if (this.t >= T_RUNOUT) this.go('return');
        break;
      case 'return':
        if (this.t >= T_RETURN) {
          this.plan = this.side === 0 ? [BIG] : [TWICE, SMALL];
          this.fi = 0;
          this.go('grab');
        }
        break;
      case 'grab':
        if (this.t >= (this.fi ? T_REGRAB : T_GRAB)) this.go('flip');
        break;
      case 'flip':
        if (this.t >= this.tAir) this.go('land');
        break;
      case 'land':
        if (this.t >= T_LAND) this.go(this.fi + 1 < this.plan.length ? 'huh' : 'show');
        break;
      case 'huh':
        if (this.t >= T_HUH) {
          this.fi++;
          this.go('grab');
        }
        break;
      case 'show':
        if (this.t >= (this.side ? T_SHOW_B : T_SHOW_A)) this.go('drop');
        break;
      case 'drop':
        if (this.t >= T_DROP) this.go('play');
        break;
    }
    this.beats(s, dt);
    this.placeRecord(s, dt);
    this.placeDots(s);
    this.looks(s);
  }

  /** the deck: the side plays in, sticks, comes home; the new side starts when it is down */
  private beats(s: Studio, dt: number) {
    const d = s.deck!;
    const a = s.actor!;
    switch (this.phase) {
      case 'play': {
        const T = this.side ? T_PLAY_B : T_PLAY_A;
        d.armYaw.target = mix(this.yawFrom, this.yawRun, clamp01(this.t / T));
        d.armLift.target = 0;
        this.noteT -= dt;
        if (this.noteT <= 0) {
          this.note(s);
          this.noteT = 0.85 + Math.random() * 0.5;
        }
        break;
      }
      case 'runout':
        d.armYaw.target = this.yawRun;
        if (this.at(0)) {
          s.deck!.socket('socket_stylus', this.dotAt);
          this.dotAt.add(_v.set(0.0, 0.11, -0.02));
        }
        for (const k of TICKS) {
          if (this.at(k)) {
            // the groove throws the arm back a hair every time round
            d.armYaw.velocity -= 0.3;
            s.letters?.bounce(0.14, false, 0.5);
          }
        }
        if (this.at(0.25)) d.stylusColor.target = 1;
        if (this.at(0.45)) {
          d.labelColor.target = 0.12;
          a.nod.target = 0;
          a.sway.target = 0;
        }
        break;
      case 'return':
        if (this.at(0.1)) d.armLift.target = 0.09;
        if (this.at(0.3)) {
          d.armYaw.target = 0;
          this.playing = false;
        }
        if (this.at(0.95)) d.armLift.target = 0;
        if (this.at(1.0)) d.stylusColor.target = 0;
        break;
      case 'flip':
        if (this.at(0)) this.launch(s);
        break;
      case 'land':
        if (this.at(0)) {
          s.engine.cam.kick(this.flip.gag ? 0.4 : 0.12);
          s.letters?.bounce(this.flip.gag ? 0.95 : 0.35, this.flip.gag, 0.5);
        }
        if (this.at(1.12)) s.letters?.bounce(0.12, false, 0.5);
        if (this.at(T_SETTLE)) this.settle(s);
        break;
      case 'drop':
        if (this.at(0.05)) {
          d.armLift.target = 0.09;
          d.armYaw.target = d.playYaw(START_R);
        }
        if (this.at(0.85)) d.armLift.target = 0;
        if (this.at(0.95)) {
          this.playing = true;
          d.labelColor.target = 1;
          s.letters?.bounce(0.5, false, 0.2);
          a.nod.target = 0.6;
          a.sway.target = 0.35;
          this.yawFrom = d.playYaw(START_R);
          this.noteT = 0.35;
        }
        break;
      default:
        break;
    }
    if (this.playing) {
      d.motor = true;
      d.pitch = 1;
      d.hold = 0;
    } else {
      d.motor = false;
      // braking once the arm is home; held still while it is in his hands and in the air
      d.hold = this.phase === 'return' ? 0.5 : 1;
    }
    d.scratch = 0;
  }

  /** off the deck and into the air: the record's faces take the art the deck's label has and will have */
  private launch(s: Studio) {
    const d = s.deck!;
    d.speed = 0;
    const ang = d.angle;
    this.tAir = airTime(this.flip);
    this.v0 = (G * this.tAir) / 2;
    // the record keeps its place on the platter as it turns over: it lands as if never let go
    this.psi0 = -ang;
    this.dpsi = this.flip.half % 2 ? wrap(2 * ang) : 0;
    this.precess = 0;
    const top = this.topCanvas.getContext('2d')!;
    top.clearRect(0, 0, this.topCanvas.width, this.topCanvas.height);
    top.drawImage(d.labelArt, 0, 0);
    this.topTex.needsUpdate = true;
    // underneath is always the other side
    paintSide(this.botCanvas.getContext('2d')!, this.botCanvas.width, 1 - this.side, ang);
    this.botTex.needsUpdate = true;
    d.record.visible = false;
    this.air.visible = true;
    this.flying = true;
    // the record is what he is acting on now: its label takes the colour
    d.labelColor.target = 1;
  }

  /** flat on the platter again: the deck's own record takes over, with whichever side is now up */
  private settle(s: Studio) {
    const d = s.deck!;
    if (this.flip.half % 2) {
      this.side = 1 - this.side;
      const art = this.botCanvas;
      d.drawLabel((g) => g.drawImage(art, 0, 0));
    }
    this.ground(s);
  }

  private placeRecord(s: Studio, dt: number) {
    if (!this.flying) {
      this.recordLook.set(this.center.x, this.center.y + 0.06, this.center.z);
      return;
    }
    const f = this.flip;
    let y = 0;
    let psi = this.psi0 + this.dpsi;
    let tilt = 0;
    this.theta = Math.PI * f.half;
    if (this.phase === 'flip') {
      const t = Math.min(this.t, this.tAir);
      y = this.v0 * t - 0.5 * G * t * t;
      const k = t / this.tAir;
      this.theta = Math.PI * f.half * k;
      psi = this.psi0 + this.dpsi * smooth(k);
    } else if (this.phase === 'land') {
      // Euler's disk: it rolls round on its edge, faster as it lies down
      const t = this.t;
      tilt = (f.gag ? 0.09 : 0.05) * (1 - Math.exp(-t * 30)) * Math.exp(-t * 2.2) * (1 - smooth((t - 0.9) / 0.25));
      this.precess += dt * (9 + 36 * smooth(t / 1.1));
      y = 0.296 * Math.sin(tilt) * 0.85 + (f.gag ? 0.016 : 0.006) * Math.exp(-t * 9) * Math.abs(Math.sin(t * 17));
    }
    _qy.setFromAxisAngle(Y, psi);
    _qx.setFromAxisAngle(X, this.theta);
    const q = this.air.quaternion.multiplyQuaternions(_qx, _qy);
    if (tilt > 1e-4) {
      _ax.set(Math.cos(this.precess), 0, Math.sin(this.precess));
      q.premultiply(_qt.setFromAxisAngle(_ax, tilt));
    }
    this.air.position.set(this.center.x, this.center.y + MID + y, this.center.z);
    const sat = s.deck!.labelColor.value;
    for (const m of this.faceMats) m.uniforms.uSat.value = sat;
    this.recordLook.copy(this.air.position);
  }

  /** where his fingers take the record (world): just inside the rim, by the back */
  rim(side: 'L' | 'R', out: THREE.Vector3) {
    const a = side === 'L' ? RIM_L : RIM_RT;
    out.set(Math.cos(a) * RIM_R, 0.0045, -Math.sin(a) * RIM_R);
    if (this.flying) return out.applyAxisAngle(X, this.theta).add(this.air.position);
    return out.add(_c.set(this.center.x, this.center.y + MID, this.center.z));
  }

  /** the dots the ticks leave in the air over the arm, in a line: .... .. */
  private placeDots(s: Studio) {
    const T = this.phase === 'runout' ? this.t : this.phase === 'return' ? T_RUNOUT + this.t : -1;
    if (T < 0 || s.reduced) {
      this.dots.count = 0;
      return;
    }
    _q0.identity();
    for (let i = 0; i < TICKS.length; i++) {
      const age = T - TICKS[i];
      const k = Math.max(0, popIn(age, 0.35) * sinkOut(T - 2.55, 0.3));
      _p.copy(this.dotAt).add(_v.set(DOT_X[i], 0.012 * Math.max(0, age), 0));
      _s.setScalar(Math.max(0.0001, k));
      this.dots.setMatrixAt(i, _m.compose(_p, _q0, _s));
    }
    this.dots.count = TICKS.length;
    this.dots.instanceMatrix.needsUpdate = true;
  }

  private looks(s: Studio) {
    const d = s.deck!;
    d.socket('socket_stylus', this.stylusLook);
    this.upLook.set(this.center.x, 1.9, this.center.z - 0.1);
    d.toWorld(0.42, 0.5, 0.2, this.homeLook);
  }

  private note(s: Studio) {
    s.deck!.socket('socket_stylus', _p);
    _p.y += 0.03;
    s.notes?.spawn(_p, _v.set((Math.random() - 0.5) * 0.1, 0.18 + Math.random() * 0.06, 0.05), { orange: false, life: 2 });
  }

  /** reduced motion: side B up, square to you, and a wave */
  private still(s: Studio) {
    const d = s.deck!;
    if (!this.stilled) {
      this.stilled = true;
      this.stillPose = true;
      this.ground(s);
      this.phase = 'wait';
      this.dots.count = 0;
      this.side = 1;
      d.drawLabel((g, S) => paintSide(g, S, 1, d.angle));
      d.labelColor.snap(1);
      d.stylusColor.snap(0);
      d.armYaw.snap(0);
      d.armLift.snap(0);
      const a = s.actor!;
      a.stop();
      a.lookAt(s.visitor, 9, Infinity, 1);
      this.face('delighted');
      a.nod.target = 0;
      a.sway.target = 0;
      this.playing = false;
    }
    d.motor = false;
    d.speed = 0;
    d.hold = 0;
  }

  private unstill(s: Studio) {
    this.stilled = false;
    this.stillPose = false;
    this.phase = 'wait';
    this.t = 0;
    this.prevT = -1e-6;
    this.playing = true;
    const d = s.deck!;
    this.yawFrom = d.playYaw(START_R);
    d.armYaw.target = this.yawFrom;
    s.actor?.lookAt(s.visitor, 9, 0.1, 0);
  }
}

export const bside = new BSide();

// ------------------------------------------------------------- his motion

const _h = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const _pole = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);
const UP = v3(0, 1, 0);
const FRONT = v3(0, 0, 1);

/** hands at rest on the back of the deck, either side of the record */
function restLeft(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.set(0.075, TOP + 0.002, -0.335);
  placeHand(p, a, 'L', _h, _f.set(-0.15, -0.1, 1), DOWN, pole(a, 0.75, 0.55, -0.9), w, 0.024);
  p.grip('L', 0.2, 0.3, 0.12, w);
}

function restRight(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.set(-0.1, TOP + 0.002, -0.338);
  placeHand(p, a, 'R', _h, _f.set(0.15, -0.1, 1), DOWN, pole(a, -0.75, 0.55, -0.9), w, 0.024);
  p.grip('R', 0.2, 0.3, 0.12, w);
}

/** fingers over the back edge of the record, thumbs under it */
function rimHands(p: Pose, a: Actor, pinch: number, w: number) {
  if (w <= 0.0001) return;
  bside.rim('L', _h);
  placeHand(p, a, 'L', _h, _f.set(-0.1, -0.55, 1), DOWN, pole(a, 0.85, 0.5, -0.75), w, 0.014);
  p.grip('L', 0.3 + 0.4 * pinch, 0.4 + 0.4 * pinch, 0.3 + 0.5 * pinch, w);
  bside.rim('R', _h);
  placeHand(p, a, 'R', _h, _f.set(0.1, -0.55, 1), DOWN, pole(a, -0.85, 0.5, -0.75), w, 0.014);
  p.grip('R', 0.3 + 0.4 * pinch, 0.4 + 0.4 * pinch, 0.3 + 0.5 * pinch, w);
}

/** after letting go: both hands carry on up and open out, palms up, either side of his face */
function followThrough(p: Pose, a: Actor, k: number, w: number) {
  if (w <= 0.0001) return;
  _h.set(mix(-0.03, 0.23, k), mix(0.5, 0.72, k), mix(-0.27, -0.36, k));
  placeHand(p, a, 'L', _h, _f.set(mix(-0.1, 0.45, k), mix(-0.3, 0.35, k), 1), _n.set(0, mix(-1, 1, k), mix(0.2, 0.25, k)), pole(a, 0.85, 0.4, -0.7), w, 0.016);
  p.grip('L', mix(0.6, 0.04, k), mix(0.7, 0.06, k), mix(0.7, 0.08, k), w);
  _h.set(mix(-0.29, -0.31, k), mix(0.5, 0.72, k), mix(-0.25, -0.35, k));
  placeHand(p, a, 'R', _h, _f.set(mix(0.1, -0.45, k), mix(-0.3, 0.35, k), 1), _n.set(0, mix(-1, 1, k), mix(0.2, 0.25, k)), pole(a, -0.85, 0.4, -0.7), w, 0.016);
  p.grip('R', mix(0.6, 0.04, k), mix(0.7, 0.06, k), mix(0.7, 0.08, k), w);
}

/** bracing for it: hands over his headphones */
function cover(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.set(0.2, 0.84, -0.45);
  placeHand(p, a, 'L', _h, _f.set(0, 1, -0.15), _n.set(-1, 0, 0), pole(a, 0.9, 0.5, -0.5), w, 0.02);
  p.grip('L', 0.25, 0.3, 0.2, w);
  _h.set(-0.2, 0.84, -0.45);
  placeHand(p, a, 'R', _h, _f.set(0, 1, -0.15), _n.set(1, 0, 0), pole(a, -0.9, 0.5, -0.5), w, 0.02);
  p.grip('R', 0.25, 0.3, 0.2, w);
}

/** "voila": his right hand out to the side over the record, palm up (his arms are too short to reach the label) */
function present(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.set(-0.28, 0.52, -0.3);
  placeHand(p, a, 'R', _h, _f.set(-1, 0.1, 0.35), UP, pole(a, -0.85, 0.35, -0.6), w, 0.014);
  p.grip('R', 0.04, 0.06, 0.1, w);
}

/** a wave with his right hand, palm to the front, the fingers wagging */
function wave(p: Pose, a: Actor, t: number, w: number) {
  if (w <= 0.0001) return;
  const wag = Math.sin(t * TAU * 2.4);
  _h.set(-0.33 + 0.02 * wag, 0.74, -0.38);
  placeHand(p, a, 'R', _h, _f.set(0.55 * wag, 1, 0.12), FRONT, pole(a, -0.9, 0.4, -0.6), w, 0.018);
  p.grip('R', 0.04, 0.06, 0.1, w);
}

function contactStance(p: Pose, a: Actor) {
  p.eyeLead = 0.85;
  p.add('spine', 6, 0, 0);
  p.add('chest', 4, 0, 0);
  p.add('neck', -3, 0, 0);
  restLeft(p, a, 1);
  if (bside.stillPose) {
    // a hand up, held still: the middle of the wave, fingers straight
    wave(p, a, 0, 1);
    p.add('head', 0, 0, 5);
    return;
  }
  restRight(p, a, 1);
}

// -------------------------------------------------------------------- clips

/** each tick of the groove jolts his head a little; he notices, looks at you, looks back */
const RUNOUT_CLIP: Clip = {
  name: 'contact.runout',
  duration: T_RUNOUT,
  fadeIn: 0.3,
  fadeOut: 0.4,
  secondary: 0.6,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (at(TICKS[1])) {
      a.lookAt(bside.stylusLook, 7, 1.0, 1);
      bside.face('focus');
    }
    if (at(1.8)) {
      a.lookAt(s.visitor, 8, 0.75, 1);
      bside.face('deadpan');
    }
    if (at(2.6)) {
      a.lookAt(bside.stylusLook, 6, 0.6, 1);
      bside.face('oops');
    }
  },
  pose(t, p, w) {
    let jolt = 0;
    for (const k of TICKS) jolt += env(t, k, k + 0.03, k + 0.05, k + 0.18);
    p.add('head', -2.5 * jolt, 0, 0, w);
    p.setFace('browUp', 0.5 * env(t, 0.5, 0.7, 1.6, 1.9), w);
  },
};

/** he watches the arm go home */
const RETURN_CLIP: Clip = {
  name: 'contact.return',
  duration: T_RETURN,
  fadeIn: 0.2,
  fadeOut: 0.3,
  secondary: 0.5,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (at(0.25)) a.lookAt(bside.homeLook, 6, 0.7, 1);
    if (at(0.8)) {
      a.lookAt(bside.recordLook, 6, 0.6, 1);
      bside.face('determined');
    }
  },
  pose() {},
};

function grabClip(name: string, T: number): Clip {
  return {
    name,
    duration: T,
    fadeIn: 0.12,
    fadeOut: 0.1,
    secondary: 0.25,
    events(_t, prev, a) {
      if (prev <= 0.0001) {
        a.lookAt(bside.recordLook, 8, T + 0.2, 1);
        bside.face('determined');
      }
    },
    pose(t, p, w, a) {
      const k = smooth(t / (T * 0.5));
      rimHands(p, a, smooth((t - T * 0.45) / (T * 0.2)), w * k);
      // leaning in, then down into it before the flick
      const lean = smooth(t / (T * 0.55));
      const dip = env(t, T * 0.55, T * 0.85, T, T + 0.1);
      p.root.z += 0.035 * lean * w;
      p.root.y -= 0.014 * dip * w;
      p.add('spine', 7 * lean + 4 * dip, 0, 0, w);
      p.add('chest', 4 * lean, 0, 0, w);
      // his eyes go down to the edge; his face stays up where you can see it
      p.add('neck', -9 * lean, 0, 0, w);
      p.add('head', -5 * lean, 0, 0, w);
    },
  };
}
const GRAB_CLIP = grabClip('contact.grab', T_GRAB);
const REGRAB_CLIP = grabClip('contact.regrab', T_REGRAB);

/** the flick, and what he does while it is in the air */
function flipClip(name: string, f: Flip): Clip {
  const T = airTime(f);
  const LET_GO = 0.12;
  return {
    name,
    duration: T + 0.05,
    fadeIn: 0.02,
    fadeOut: f.gag ? 0.08 : 0.3,
    secondary: 0.25,
    events(t, prev, a) {
      const s = a.ctx as Studio;
      const at = (x: number) => prev < x && t >= x;
      if (at(0.04)) {
        a.lookAt(bside.recordLook, 9, f.gag ? 0.4 : T, 1);
        bside.face(f.gag ? 'surprised' : 'focus');
      }
      if (!f.gag) return;
      if (at(0.42)) a.lookAt(bside.upLook, 8, 0.5, 1);
      if (at(0.92)) {
        a.lookAt(s.visitor, 9, 0.55, 1);
        bside.face('deadpan');
        a.blink();
      }
      if (at(1.45)) {
        a.lookAt(bside.upLook, 9, 0.35, 1);
        bside.face('surprised');
      }
      if (at(1.72)) bside.face('oops');
    },
    pose(t, p, w, a) {
      // up with the edge, let go, arms carry on up and come back down
      const hold = 1 - smooth((t - LET_GO) / 0.05);
      rimHands(p, a, 1, w * hold);
      const up = smooth((t - LET_GO) / 0.25);
      const back = smooth((t - 0.5) / 0.35);
      followThrough(p, a, up, w * (1 - hold) * (1 - back));
      const brace = f.gag ? smooth((t - 1.68) / 0.16) : 0;
      restLeft(p, a, w * (1 - hold) * back * (1 - brace));
      restRight(p, a, w * (1 - hold) * back * (1 - brace));
      cover(p, a, w * brace);
      const flick = env(t, 0, 0.06, 0.12, 0.4);
      p.root.y += 0.012 * flick * w;
      p.add('spine', -6 * flick, 0, 0, w);
      p.add('chest', -5 * flick, 0, 0, w);
      if (f.gag) {
        // looking up after it (the look alone stops short of the sky): his head goes back with his eyes
        const up = env(t, 0.38, 0.5, 0.84, 0.95) + env(t, 1.42, 1.5, 1.64, 1.7);
        p.add('neck', -10 * up, 0, 0, w);
        p.add('head', -8 * up, 0, 0, w);
        // bracing: shoulders up, head down, eyes shut
        p.addPair('shoulder', 0, 0, 7 * brace, w);
        p.add('head', 9 * brace, 0, 0, w);
        p.add('spine', 5 * brace, 0, 0, w);
        p.setFace('closed', brace, w);
      }
    },
  };
}
const FLIP_BIG = flipClip('contact.flip', BIG);
const FLIP_TWICE = flipClip('contact.flipTwice', TWICE);
const FLIP_SMALL = flipClip('contact.flipSmall', SMALL);

/** it is down: one eye open, then the other, then pleased with himself */
const LAND_BIG: Clip = {
  name: 'contact.land',
  duration: T_LAND,
  fadeIn: 0.02,
  fadeOut: 0.35,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (at(0.4)) {
      a.lookAt(bside.recordLook, 9, 0.55, 1);
      bside.face('surprised');
    }
    if (at(0.95)) {
      a.lookAt(s.visitor, 9, 0.8, 1);
      bside.face('smug');
    }
  },
  pose(t, p, w, a) {
    const brace = 1 - smooth((t - 0.3) / 0.3);
    cover(p, a, w * brace);
    restLeft(p, a, w * (1 - brace));
    restRight(p, a, w * (1 - brace));
    p.addPair('shoulder', 0, 0, 7 * brace, w);
    p.add('head', 9 * brace, 0, 0, w);
    p.add('spine', 5 * brace, 0, 0, w);
    p.setFace('closed', brace, w);
    const peek = env(t, 0.28, 0.36, 0.42, 0.5);
    p.setFace('blink', peek, w);
  },
};

const LAND_PLAIN: Clip = {
  name: 'contact.landPlain',
  duration: T_LAND,
  fadeIn: 0.1,
  fadeOut: 0.3,
  secondary: 0.4,
  events(_t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(bside.recordLook, 8, 1.2, 1);
      bside.face('focus');
    }
  },
  pose(_t, p, w, a) {
    restLeft(p, a, w);
    restRight(p, a, w);
    p.add('spine', 4, 0, 0, w);
  },
};

/** B is still on top: a look at you, a look back, a double blink */
const HUH_CLIP: Clip = {
  name: 'contact.huh',
  duration: T_HUH,
  fadeIn: 0.15,
  fadeOut: 0.2,
  secondary: 0.3,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (at(0.25)) {
      a.lookAt(s.visitor, 9, 0.4, 1);
      bside.face('deadpan');
    }
    if (at(0.7)) {
      a.lookAt(bside.recordLook, 9, 0.6, 1);
      bside.face('surprised');
      a.blink(true);
    }
  },
  pose(t, p, w, a) {
    restLeft(p, a, w);
    restRight(p, a, w);
    const tilt = env(t, 0.2, 0.35, 0.6, 0.75);
    p.add('head', 0, 0, -7 * tilt, w);
    const take = env(t, 0.68, 0.74, 0.8, 0.95);
    p.add('head', -5 * take, 0, 0, w);
    p.setFace('browUp', env(t, 0.65, 0.75, 1.1, 1.3), w);
  },
};

/** side B: "here", then a wave at you */
const SHOW_B: Clip = {
  name: 'contact.show',
  duration: T_SHOW_B,
  fadeIn: 0.25,
  fadeOut: 0.4,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(bside.recordLook, 7, 0.7, 1);
      bside.face('delighted');
    }
    if (at(0.75)) a.lookAt(s.visitor, 9, 1.9, 1);
  },
  pose(t, p, w, a) {
    const pr = env(t, 0.05, 0.35, 1.0, 1.3);
    const wv = env(t, 1.1, 1.35, 2.3, 2.65);
    restLeft(p, a, w);
    restRight(p, a, w * (1 - Math.max(pr, wv)));
    present(p, a, w * pr);
    wave(p, a, t, w * wv);
    p.add('head', 0, 0, 5 * wv, w);
    p.add('chest', -2 * pr, 4 * pr, 0, w);
  },
};

const SHOW_A: Clip = {
  name: 'contact.showA',
  duration: T_SHOW_A,
  fadeIn: 0.2,
  fadeOut: 0.3,
  secondary: 0.5,
  events(_t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(bside.recordLook, 6, 0.6, 1);
      bside.face('content');
    }
  },
  pose(_t, p, w, a) {
    restLeft(p, a, w);
    restRight(p, a, w);
  },
};

/** the needle goes down; he settles back into it */
const DROP_CLIP: Clip = {
  name: 'contact.drop',
  duration: T_DROP,
  fadeIn: 0.25,
  fadeOut: 0.4,
  secondary: 0.7,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) a.lookAt(bside.stylusLook, 6, 0.9, 1);
    if (at(0.95)) bside.face('vibing');
  },
  pose(_t, p, w, a) {
    restLeft(p, a, w);
    restRight(p, a, w);
  },
};

export const CONTACT_CLIPS: Record<string, Clip> = {
  runout: RUNOUT_CLIP,
  return: RETURN_CLIP,
  grab: GRAB_CLIP,
  flip: FLIP_BIG,
  flipLand: LAND_BIG,
  huh: HUH_CLIP,
  showB: SHOW_B,
  drop: DROP_CLIP,
};

export function contactEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = 1;
  d.hold = 0;
  d.scratch = 0;
  d.armYaw.target = d.playYaw(ARRIVE_R);
  d.armLift.target = 0;
  if (instant) {
    d.armYaw.snap(d.armYaw.target);
    d.armLift.snap(0);
  }
  d.labelColor.target = 1;
  d.stylusColor.target = 0;
  d.record.visible = true;
  d.paintLabel(SIDE_A);
  s.letters!.show('SAY HI', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => contactStance(p, a2);
  a.nod.target = 0.6;
  a.tap.target = 0;
  a.sway.target = 0.35;
  a.express('vibing');
}

export function contactExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.scratch = 0;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  d.record.visible = true;
  s.actor!.stop();
  s.actor!.express('content');
}
