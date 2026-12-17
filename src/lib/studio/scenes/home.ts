import * as THREE from 'three';
import type { Clip, Actor } from '../actor';
import type { Studio } from '../studio';
import type { Chapter } from '../chapters';
import type { Pose } from '../rig';
import { curve, env, placeHand, djStance, v3, DOWN, pick, type Key } from './common';

/**
 * Track 01: John at the decks. The primary beats (adjust the headphones, cue
 * the record, nod in) play once; after that the scene idles with secondary
 * life and, every so often, one occasional gag:
 *
 *   scratch     the record winds back and the lettering winds with it
 *   tooFast     the pitch fader creeps up, he slows it and gives you a look
 *   liftCup     he lifts one cup and leans in, as if you said something
 *   catchNote   an orange note escapes; he snatches it and puts it back
 *   bounce      he taps 45 rpm and the typography jumps
 */

const studio = (a: Actor) => a.ctx as Studio;
const W = new THREE.Vector3();
const W2 = new THREE.Vector3();
const W3 = new THREE.Vector3();
const POLE = new THREE.Vector3();

/** a pole point relative to the actor's position (world offsets) */
function pole(a: Actor, x: number, y: number, z: number) {
  return POLE.set(a.root.position.x + x, y, a.root.position.z + z);
}

/** right hand cups the right ear */
function handOnCup(p: Pose, a: Actor, w: number, press = 0) {
  if (w <= 0) return;
  a.socket('socket_ear_R', W);
  W.x -= 0.012 * press;
  placeHand(p, a, 'R', W, v3(0.15, 1, -0.35), v3(1, 0.05, 0.1), pole(a, -0.55, 0.35, 0.25), w, 0.03);
  p.grip('R', 0.15, 0.2, 0.25, w);
  p.add('head', 0, 0, 7 * w * (0.6 + 0.4 * press));
  p.add('neck', 0, 0, 3 * w);
}

/** left hand takes the tonearm by its finger lift */
function handOnTonearm(p: Pose, a: Actor, w: number) {
  if (w <= 0) return;
  const d = studio(a).deck!;
  d.socket('socket_grip', W);
  d.tonearm.getWorldPosition(W2);
  const along = W3.copy(W).sub(W2).setY(0).normalize();
  placeHand(p, a, 'L', W, along, DOWN, pole(a, 0.75, 0.5, -0.4), w, 0.02);
  p.grip('L', 0.55, 0.65, 0.5, w);
}

// ---------------------------------------------------------------- needle drop

const DROP = {
  lift: curve([
    [0.18, 0],
    [0.32, 0.1, 'out'],
    [0.62, 0.1],
    [0.74, -0.004, 'in'],
  ]),
  yaw: (target: number) =>
    curve([
      [0.3, 0],
      [0.66, target, 'inOut'],
    ]),
  lean: curve([
    [0, 0],
    [0.12, -3, 'out'],
    [0.5, 4, 'inOut'],
    [1.2, 0, 'inOut'],
  ]),
};

export const needleDrop: Clip = {
  name: 'needleDrop',
  duration: 1.3,
  fadeIn: 0.12,
  fadeOut: 0.35,
  secondary: 0.2,
  events(t, prev, a) {
    const s = studio(a);
    const d = s.deck!;
    if (prev <= 0.05 && t > 0.05) d.motor = true;
    if (t < 0.85) {
      const yaw = DROP.yaw(d.playYaw(0.284))(t);
      d.armYaw.snap(yaw);
      d.armLift.snap(DROP.lift(t));
    }
    if (prev < 0.74 && t >= 0.74) {
      // contact: the first colour in the scene appears where the stylus lands
      d.stylusColor.target = 1;
      d.labelColor.target = 1;
      d.groove = 0.284;
      s.letters?.bounce(0.35, false, 0.85);
      d.socket('socket_stylus', W);
      s.notes?.spawn(W.clone().setY(W.y + 0.04), v3(-0.05, 0.22, 0.05), { orange: true, life: 2.2 });
    }
    if (prev < 1.0 && t >= 1.0) {
      a.nod.target = 1;
      a.tap.target = 1;
    }
  },
  pose(t, p, w, a) {
    p.add('chest', DROP.lean(t), 0, 0, w);
    p.add('spine', 0, -4 * env(t, 0.1, 0.4, 0.8, 1.2), 0, w);
    handOnCup(p, a, w * env(t, 0.02, 0.26, 0.62, 0.98), env(t, 0.26, 0.36, 0.55, 0.65));
    handOnTonearm(p, a, w * env(t, 0.06, 0.26, 0.76, 1.08));
    p.setFace('closed', 0.75 * env(t, 0.3, 0.42, 0.62, 0.8), w);
    p.setFace('grin', 0.5 * env(t, 0.7, 0.85, 1.2, 1.3), w);
  },
};

// ---------------------------------------------------------------- headphones

export const adjustPhones: Clip = {
  name: 'adjustPhones',
  duration: 1.5,
  secondary: 0.6,
  pose(t, p, w, a) {
    handOnCup(p, a, w * env(t, 0, 0.35, 1.0, 1.45), env(t, 0.35, 0.5, 0.85, 1.0));
    p.setFace('closed', 0.8 * env(t, 0.4, 0.55, 0.9, 1.1), w);
    p.setFace('grin', 0.3, w);
  },
};

// ---------------------------------------------------------------- scratch

const SCR = {
  // hand angle on the record (radians, relative), back-and-forth strokes
  angle: curve([
    [0.45, 0],
    [0.62, 0.55, 'out'],
    [0.8, 0.0, 'inOut'],
    [0.95, 0.5, 'out'],
    [1.12, 0.0, 'inOut'],
    [1.22, 0.3, 'out'],
    [1.32, 0.0, 'in'],
    [1.42, 0.3, 'out'],
    [1.55, 0.0, 'in'],
  ]),
  hold: (t: number) => env(t, 0.38, 0.46, 1.55, 1.7, 'out'),
};

export const scratch: Clip = {
  name: 'scratch',
  duration: 2.6,
  secondary: 0.15,
  events(t, prev, a) {
    const d = studio(a).deck!;
    const h = SCR.hold(t);
    d.scratch = h;
    const dtt = Math.max(1e-3, t - prev);
    const vel = -(SCR.angle(t) - SCR.angle(prev)) / dtt;
    d.scratchVel = h > 0.5 ? vel : d.rpm;
    if (vel < -2 && h > 0.5) studio(a).letters?.windBack(Math.min(0.35, -vel * 0.02) * dtt * 60 * 0.1);
  },
  pose(t, p, w, a) {
    const d = studio(a).deck!;
    const h = env(t, 0.2, 0.42, 1.6, 1.95);
    // press the palm onto the vinyl, riding the stroke
    d.recordFixed(0.2, Math.PI * 0.62 + SCR.angle(t), W);
    placeHand(p, a, 'R', W, v3(0.4, -0.2, 1), DOWN, pole(a, -0.7, 0.55, -0.7), w * h, 0.02);
    p.grip('R', 0.05, 0.08, 0.2, w * h);
    p.add('chest', 5 * h, 0, 0, w);
    p.add('spine', 0, -6 * h, 0, w);
    p.add('head', 6 * h + 5 * Math.max(0, Math.sin(SCR.angle(t) * 6)), 8 * h, 0, w);
    p.setFace('browDown', 0.6 * h, w);
    p.setFace('flat', 0.4 * env(t, 0.3, 0.5, 1.5, 1.7), w);
    p.setFace('grin', 0.8 * env(t, 1.6, 1.8, 2.3, 2.6), w);
    p.setFace('happy', 0.6 * env(t, 1.65, 1.85, 2.3, 2.6), w);
  },
};

// ---------------------------------------------------------------- too fast

const FAST = {
  fader: curve([
    [0.0, 0.167],
    [0.7, 0.85, 'inOut'],
    [1.9, 0.85],
    [2.5, 0.167, 'inOut'],
  ]),
};

export const tooFast: Clip = {
  name: 'tooFast',
  duration: 4.6,
  secondary: 0.8,
  events(t, prev, a) {
    const s = studio(a);
    const d = s.deck!;
    if (t < 2.6) {
      const f = FAST.fader(t);
      d.fader.snap(f);
      d.pitch = 1 + (f - 0.167) * 1.4;
    } else d.pitch = 1;
    // the nod speeds up with the record until he notices
    a.bpm = 92 * (t < 1.25 ? d.pitch : 1);
    if (prev < 1.25 && t >= 1.25) a.nod.target = 0;
    if (prev < 3.2 && t >= 3.2) {
      a.lookAt(s.visitor, 8, 1.1);
    }
    if (prev < 4.2 && t >= 4.2) a.nod.target = 1;
  },
  pose(t, p, w, a) {
    const d = studio(a).deck!;
    // oblivious vibing, then the double-take
    const vibe = env(t, 0, 0.3, 1.15, 1.3);
    p.setFace('closed', 0.85 * vibe, w);
    p.setFace('grin', 0.4 * vibe, w);
    const take = env(t, 1.2, 1.32, 1.6, 1.8, 'out');
    p.setFace('wide', take, w);
    p.setFace('o', 0.6 * take, w);
    p.add('head', -6 * take, 0, 0, w);
    // reach for the fader (lean to his left = +x), drag it home
    const reach = env(t, 1.45, 1.75, 2.55, 2.95);
    p.root.x += 0.07 * reach * w;
    p.add('spine', 3 * reach, 8 * reach, -3 * reach, w);
    d.parts.PitchKnob.getWorldPosition(W);
    W.y += 0.018;
    placeHand(p, a, 'L', W, v3(-0.2, -0.15, 1), DOWN, pole(a, 0.8, 0.45, -0.5), w * reach, 0.03);
    p.grip('L', 0.5, 0.6, 0.6, w * reach);
    // the look
    const look = env(t, 3.0, 3.35, 4.05, 4.4);
    p.setFace('flat', 0.9 * look, w);
    p.setFace('browDown', 0.25 * look, w);
    p.setFace('happy', 0, w * look);
  },
  onEnd(a) {
    const d = studio(a).deck!;
    d.pitch = 1;
    a.bpm = 92;
    a.nod.target = 1;
  },
};

// ---------------------------------------------------------------- lift a cup

export const liftCup: Clip = {
  name: 'liftCup',
  duration: 3.1,
  secondary: 0.3,
  events(t, prev, a) {
    if (prev < 0.7 && t >= 0.7) a.lookAt(studio(a).visitor, 8, 1.9);
  },
  pose(t, p, w, a) {
    const lift = env(t, 0.15, 0.55, 2.3, 2.75);
    p.add('cup_R', 0, 0, -34 * lift, w);
    handOnCup(p, a, w * env(t, 0.05, 0.4, 2.45, 2.9), 0);
    const lean = env(t, 0.5, 0.95, 2.1, 2.7);
    p.add('spine', 5 * lean, 0, 0, w);
    p.add('chest', 4 * lean, 0, 0, w);
    p.add('head', 3 * lean, -10 * lean, 9 * lean, w);
    p.setFace('browUp', 0.7 * lean, w);
    p.setFace('wide', 0.3 * lean, w);
    p.setFace('grin', 0.5 * lean, w);
  },
};

// ---------------------------------------------------------------- catch a note

type NoteRef = NonNullable<ReturnType<NonNullable<Studio['notes']>['spawn']>>;
let escaping: NoteRef | null = null;
const escapePath = {
  x: curve([
    [0, 0],
    [0.6, 0.08, 'out'],
    [1.2, 0.3, 'inOut'],
  ]),
  y: curve([
    [0, 0],
    [0.6, 0.22, 'out'],
    [1.2, 0.3, 'inOut'],
  ]),
  z: curve([
    [0, 0],
    [1.2, 0.12, 'inOut'],
  ]),
};
const NOTE0 = new THREE.Vector3();

export const catchNote: Clip = {
  name: 'catchNote',
  duration: 3.4,
  secondary: 0.3,
  events(t, prev, a) {
    const s = studio(a);
    const notes = s.notes!;
    if (prev < 0.15 && t >= 0.15) {
      s.deck!.socket('socket_stylus', NOTE0);
      NOTE0.y += 0.03;
      escaping = notes.spawn(NOTE0, v3(0, 0, 0), { orange: true, life: 9 });
    }
    if (escaping) {
      if (t < 1.45) {
        const k = Math.max(0, t - 0.15);
        W.set(NOTE0.x + escapePath.x(k), NOTE0.y + escapePath.y(k) + Math.sin(k * 9) * 0.01, NOTE0.z + escapePath.z(k));
        notes.hold(escaping, W, Math.min(1, k * 4));
        a.lookAt(escaping.mesh.position, 9, 0.4);
      } else if (t < 2.4) {
        // in his fist
        a.socket('socket_grip_L', W);
        notes.hold(escaping, W, Math.max(0.001, 1 - (t - 1.45) * 6));
      } else if (prev < 2.4) {
        // he opens his hand over the record: the note drops back on and pops
        s.deck!.recordFixed(0.2, Math.PI * 0.2, W);
        W.y += 0.05;
        notes.hold(escaping, W, 1);
        notes.release(escaping, v3(0, -0.2, 0));
      }
      if (prev < 2.9 && t >= 2.9) {
        notes.pop(escaping);
        escaping = null;
      }
    }
    if (prev < 2.9 && t >= 2.9) a.lookAt(s.visitor, 7, 0.5);
  },
  pose(t, p, w, a) {
    const s = studio(a);
    // surprise, then the grab: a pull-back anticipation and a fast snap
    const surprise = env(t, 0.2, 0.35, 0.9, 1.2, 'out');
    p.setFace('wide', 0.8 * surprise, w);
    p.setFace('o', 0.5 * surprise, w);
    p.setFace('browUp', 0.7 * surprise, w);
    const aim = env(t, 1.0, 1.2, 1.32, 1.4);
    const grab = env(t, 1.32, 1.45, 1.95, 2.25, 'out');
    if (escaping || t < 2.4) {
      const target = W2;
      if (escaping) target.copy(escaping.mesh.position);
      else s.deck!.toWorld(0.2, 0.62, -0.05, target);
      // anticipation: hand pulls back toward the chest first
      const back = W3.copy(target).add(v3(0.05, -0.08, -0.12));
      const at = aim > 0 && grab < 0.5 ? back : target;
      placeHand(p, a, 'L', at, v3(-0.3, 0.4, 1), v3(-0.3, -0.2, 0.5), pole(a, 0.7, 0.4, -0.3), w * Math.max(aim, grab), 0.02);
      p.grip('L', grab > 0.9 ? 1 : 0.1, grab > 0.9 ? 1 : 0.1, grab > 0.9 ? 0.9 : 0.1, w);
      p.add('spine', 4 * grab, 8 * grab, 0, w);
    }
    // return the note to the record
    const put = env(t, 2.1, 2.35, 2.55, 2.9);
    if (put > 0) {
      s.deck!.recordFixed(0.2, Math.PI * 0.2, W);
      W.y += 0.06;
      placeHand(p, a, 'L', W, v3(-0.2, -0.3, 1), v3(0, -1, 0.2), pole(a, 0.7, 0.4, -0.5), w * put, 0.02);
      p.grip('L', 0.2, 0.2, 0.2, w * put);
    }
    p.setFace('grin', 0.7 * env(t, 2.5, 2.7, 3.1, 3.4), w);
    p.setFace('happy', 0.5 * env(t, 2.5, 2.7, 3.1, 3.4), w);
  },
};

// ---------------------------------------------------------------- 45 rpm bounce

export const bounce: Clip = {
  name: 'bounce',
  duration: 2.4,
  secondary: 0.4,
  events(t, prev, a) {
    const s = studio(a);
    if (prev < 0.62 && t >= 0.62) {
      s.deck!.start.velocity += 3;
      s.deck!.rpm = (45 / 60) * Math.PI * 2;
      s.letters?.bounce(1.15, true, 0);
      a.bpm = 124;
    }
    if (prev < 1.75 && t >= 1.75) {
      s.deck!.start.velocity += 3;
      s.deck!.rpm = (33.333 / 60) * Math.PI * 2;
      s.letters?.bounce(0.5, false, 1);
      a.bpm = 92;
    }
  },
  pose(t, p, w, a) {
    const s = studio(a);
    const reach = env(t, 0.1, 0.5, 1.9, 2.3);
    const tap = env(t, 0.5, 0.6, 0.66, 0.8) + env(t, 1.62, 1.72, 1.78, 1.9);
    p.root.x -= 0.18 * reach * w;
    p.add('spine', 4 * reach, -10 * reach, 4 * reach, w);
    s.deck!.parts.Speed45.getWorldPosition(W);
    W.y += 0.014 - tap * 0.006;
    placeHand(p, a, 'R', W, v3(0.1, -0.5, 1), DOWN, pole(a, -0.9, 0.5, -0.5), w * reach, 0.03);
    p.grip('R', 0.0, 0.85, 0.8, w * reach);
    p.setFace('grin', 0.6 * env(t, 0.65, 0.8, 1.6, 2.0), w);
    p.setFace('wide', 0.4 * env(t, 0.62, 0.7, 0.9, 1.1), w);
  },
  onEnd(a) {
    const s = studio(a);
    s.deck!.rpm = (33.333 / 60) * Math.PI * 2;
    a.bpm = 92;
  },
};

// ---------------------------------------------------------------- greeting

export const greet: Clip = {
  name: 'greet',
  duration: 1.9,
  secondary: 0.3,
  pose(t, p, w, a) {
    const up = env(t, 0.05, 0.4, 1.4, 1.85);
    const wave = Math.sin(Math.max(0, t - 0.4) * 14) * env(t, 0.4, 0.5, 1.25, 1.4);
    a.socket('socket_neck', W);
    W.x += 0.2 + wave * 0.02;
    W.y += 0.12;
    W.z += 0.12;
    placeHand(p, a, 'L', W, v3(0.15 + wave * 0.4, 1, 0.1), v3(0, 0, 1), pole(a, 0.6, 0.35, -0.1), w * up, 0.02);
    p.grip('L', 0, 0, 0, w * up);
    p.add('head', 0, 0, -5 * up, w);
    p.setFace('happy', 0.9 * up, w);
    p.setFace('grin', 0.9 * up, w);
  },
};

const OCCASIONAL = [scratch, tooFast, liftCup, catchNote, bounce, adjustPhones];

/** every authored home clip by name (dev tools, tests) */
export const HOME_CLIPS: Record<string, Clip> = Object.fromEntries(
  [needleDrop, greet, ...OCCASIONAL].map((c) => [c.name, c]),
);

// ---------------------------------------------------------------- chapter

interface HomeState {
  next: number;
  last: Clip | null;
  noteT: number;
  glanceT: number;
  vibeT: number;
  vibing: boolean;
  dropped: boolean;
}

const HOME_STATE: HomeState = { next: 7, last: null, noteT: 2, glanceT: 4, vibeT: 6, vibing: false, dropped: false };

export function homeEnter(ch: Chapter, s: Studio, instant: boolean) {
  const a = s.actor!;
  const d = s.deck!;
  if (!s.introPlaying) s.letters?.show('JOHN NGUYEN', { instant });
  d.paintLabel(ch.label);
  a.stance = (p, a2) => djStance(p, a2, s);
  a.lookAt(s.visitor, 1);
  HOME_STATE.next = s.chapterTime + 6 + Math.random() * 4;
  if (!s.introPlaying) {
    // returning to the decks: the record is (still) playing
    d.motor = true;
    d.stylusColor.target = 1;
    d.labelColor.target = 1;
    if (d.armYaw.target < 0.2) d.armYaw.target = d.playYaw(0.27);
    d.armLift.target = 0;
    a.nod.target = 1;
    a.tap.target = 0.6;
    if (!instant) a.play(greet);
  }
}

export function homeUpdate(s: Studio, dt: number) {
  const a = s.actor!;
  const d = s.deck!;
  if (s.introPlaying) return;
  const st = HOME_STATE;
  const t = s.chapterTime;
  // attention: the nav when it's hovered, otherwise you, with glances at the record
  if (s.hoveredNav >= 0) a.lookAt(s.navPoint, 6, 0.3);
  st.glanceT -= dt;
  if (st.glanceT <= 0) {
    st.glanceT = 5 + Math.random() * 6;
    if (!a.busy) {
      d.recordFixed(0.18, Math.random() * 6, W);
      a.lookAt(W.clone(), 3, 1.2 + Math.random());
    }
  }
  // grooves: sometimes he closes his eyes and leans into it, sometimes he just watches
  st.vibeT -= dt;
  if (st.vibeT <= 0 && !a.busy) {
    st.vibing = !st.vibing && Math.random() < 0.6;
    st.vibeT = st.vibing ? 4 + Math.random() * 4 : 6 + Math.random() * 8;
    a.express(st.vibing ? 'vibing' : 'neutral', 1.6);
    a.nod.target = st.vibing ? 1.25 : Math.random() < 0.25 ? 0.15 : 0.85;
    a.sway.target = st.vibing ? 1 : 0.2;
  }
  // notes drift off the record while it plays
  st.noteT -= dt;
  if (st.noteT <= 0 && d.motor && d.armYaw.value > 0.2) {
    st.noteT = 1.6 + Math.random() * 2.6;
    d.recordFixed(0.12 + Math.random() * 0.15, Math.random() * Math.PI * 2, W);
    W.y += 0.03;
    s.notes?.spawn(W, v3((Math.random() - 0.5) * 0.12, 0.16 + Math.random() * 0.08, 0.04 + Math.random() * 0.05), {
      orange: Math.random() < 0.25,
    });
  }
  // an occasional gag when he's free
  if (t > st.next && !a.busy && !s.reduced) {
    const clip = pick(OCCASIONAL, st.last);
    st.last = clip;
    if (st.vibing) a.express('neutral', 2);
    a.play(clip);
    st.next = t + clip.duration + 8 + Math.random() * 8;
  }
}

/** the intro's beat G: adjust the headphones and drop the needle */
export function dropTheNeedle(s: Studio) {
  const d = s.deck!;
  d.armYaw.snap(0);
  d.armLift.snap(0);
  d.motor = false;
  d.speed = 0;
  d.stylusColor.snap(0);
  d.labelColor.snap(0);
  s.actor!.nod.snap(0);
  s.actor!.tap.snap(0);
  s.actor!.play(needleDrop, { restart: true });
}

export type { Key };
