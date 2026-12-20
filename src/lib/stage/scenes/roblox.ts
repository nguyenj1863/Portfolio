import * as THREE from 'three';
import type { IconType } from 'react-icons';
import { LuMusic, LuMusic2, LuPlay, LuUsers } from 'react-icons/lu';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS, createLetterMaterial } from '../type';
import { DotTrail } from '../annotate';
import { backIn, backOut, clamp01, easeOut, inOut, smooth } from './motion';
import { TechObjects, rrect, type Placement } from '../techobjects';
import { createLabelMaterial, drawLabel, iconSvg, type Label, type LabelMaterial } from '../label';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Roblox: a musical obstacle course, built while it is being played.
 *
 * A tiny block of a player with headphones spawns on top of an oversized
 * speaker, drops onto a jump-pad speaker that launches them up a run of
 * piano keys, reaches a floating checkpoint, bounces off a drum onto an amp
 * where a drumstick spins, hops over it, and jumps for the next platform,
 * which is not there yet: a dotted outline in the air. They hang for a
 * moment, then fall, and the big green editor cursor clicks a platform into
 * being under them. Along a guitar neck (the strings shiver) and down onto a
 * stage with a microphone: the lights come on.
 *
 * Then the cursor edits: drags the platform up into its place, stretches the
 * drumstick, and carries the player back to the checkpoint. The longer stick
 * sweeps them off the amp; they respawn at the checkpoint, try again, make it.
 * The cursor puts the course back as it was (deletes the platform, shrinks
 * the stick) and the run starts over.
 *
 * Everything here is a function of the loop's time: the player's moves are a
 * list of segments (stands, hops, falls, a walk, a carry), the cursor's a list
 * of keys, and the course reacts to both. Short-lived things (notes, rings)
 * are fired as the time passes them.
 */

/** the course's scale and place on the plinth (set back from the lettering at its front) */
const WS = 1;
const WX = 0;
const WZ = -0.12;

/** one turn of the drumstick, in seconds of spinning */
const TURN = 3.0;
const OMEGA = (2 * Math.PI) / TURN;
/** the drumstick's length once the cursor has stretched it */
const LONG = 1.45;
/** its half length (to the tip) at rest, in its own units */
const STICK = 0.19;
const PAD_H = 0.012;
/** strings over the fretboard, and where feet go on them */
const STRING_Y = 0.008;
const FEET_Y = 0.011;
/** the player's size (modelled about 0.1 tall) */
const PS = 1.2;
/** from the player's feet to the top of their headphones, where the cursor holds them */
const HANG = 0.118 * PS;
/** where the cursor's tip takes hold of the platform (from its top centre) */
const GRAB = new THREE.Vector3(0.035, 0, 0.06);
/** the cursor is drawn this much nearer the eye than where it points */
const PUSH = 0.45;
const RAMP = 0.25;

const TECH: Placement[] = [
  { id: 'lua', at: [-0.6, 1.16, -0.6], compact: [-0.5, 1.32, -0.5], tilt: 0.05, scale: 0.86 },
  { id: 'robloxstudio', at: [0.3, 1.22, -0.66], compact: [0.36, 1.4, -0.55], tilt: -0.04, scale: 0.86 },
  { legend: '10,000+', sub: 'plays', glyph: LuPlay, kind: 'coin', at: [-1.2, 1.06, -0.3], compact: [-0.86, 1.06, -0.1], tilt: -0.06, scale: 0.78 },
  { legend: '3 games', sub: 'multiplayer', glyph: LuUsers, kind: 'coin', at: [1.24, 1.12, -0.36], compact: [0.88, 1.16, -0.15], tilt: 0.05, scale: 0.78 },
];

// looking down a little more than the other stops: the course is low and long, and the lettering in front would hide its feet
const POSE_WIDE: CameraPose = { target: [0.08, 0.44, -0.08], az: 0, el: 19, fov: 26, fit: [2.85, 1.66], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.04, 0.46, -0.05], az: 0, el: 20, fov: 32, fit: [2.95, 2.1], frac: [0.98, 0.42], shift: [0, 0.4] };

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------
// the script
// ---------------------------------------------------------------------------

type Move = 'stand' | 'hop' | 'fall' | 'walk' | 'carry' | 'swept' | 'gone' | 'spawn' | 'poof' | 'hang';

interface Seg {
  k: Move;
  t0: number;
  t1: number;
  a: THREE.Vector3;
  b: THREE.Vector3;
  /** a hop's apex above its higher end */
  h: number;
  /** what the player stands on during it */
  on: string | null;
}

interface CKey {
  t: number;
  p: THREE.Vector3;
  /** how high the move there bows */
  arc: number;
}

type BeatKind = 'note' | 'big' | 'chord' | 'ring' | 'wide' | 'face' | 'click' | 'pluck' | 'drum' | 'pad';

interface Beat {
  t: number;
  k: BeatKind;
  p: THREE.Vector3;
}

interface Anchors {
  spawn: THREE.Vector3;
  pad: THREE.Vector3;
  keys: THREE.Vector3[];
  check: THREE.Vector3;
  drum: THREE.Vector3;
  amp1: THREE.Vector3;
  amp2: THREE.Vector3;
  pivot: THREE.Vector3;
  slot: THREE.Vector3;
  low: THREE.Vector3;
  g0: THREE.Vector3;
  g1: THREE.Vector3;
  stage: THREE.Vector3;
  floor: THREE.Vector3;
  home: THREE.Vector3;
  mic: THREE.Vector3;
}

interface Script {
  segs: Seg[];
  cursor: CKey[];
  beats: Beat[];
  /** windows when the drumstick is held still (it is being edited) */
  freezes: [number, number][];
  /** the cursor holds its button down */
  press: [number, number][];
  /** each surface: when the player stands on it */
  contacts: Record<string, [number, number][]>;
  /** the player walking the strings */
  walks: [number, number][];
  lights: [number, number][];
  selPlatform: [number, number][];
  selStick: [number, number][];
  grow: [number, number, number, number][];
  m: {
    made: number;
    drag0: number;
    drag1: number;
    del: number;
    ghostBack: number;
    flagUp: number;
    flagDown: number;
    hang: number;
    still: number;
  };
  len: number;
  /** the checkpoint's turn, so it comes round whole in a loop */
  disc: number;
}

/** how much spinning a freeze [a, b] has taken away by time x (it slows over RAMP, stops, starts again over RAMP) */
function lost(a: number, b: number, x: number) {
  if (x <= a) return 0;
  const r = RAMP;
  if (x <= a + r) return ((x - a) * (x - a)) / (2 * r);
  if (x <= b - r) return r / 2 + (x - a - r);
  const full = r / 2 + (b - r - (a + r));
  if (x >= b) return full + r / 2;
  const y = b - x;
  return full + (r * r - y * y) / (2 * r);
}

function spinTime(x: number, freezes: [number, number][]) {
  let e = x;
  for (const [a, b] of freezes) e -= lost(a, b, x);
  return e;
}

/** a hop from a to b whose apex is h above the higher end (u: 0..1) */
function arc(a: THREE.Vector3, b: THREE.Vector3, h: number, u: number, out: THREE.Vector3) {
  const H = Math.max(a.y, b.y) + h;
  const A = Math.sqrt(Math.max(0, H - a.y));
  const B = Math.sqrt(Math.max(0, H - b.y));
  const v0 = 2 * A * (A + B);
  const g = 2 * (A + B) * (A + B);
  out.lerpVectors(a, b, u);
  out.y = a.y + v0 * u - 0.5 * g * u * u;
  return out;
}

/**
 * The loop must close on a whole turn of the drumstick (and of the checkpoint).
 * The time that takes is spent on the stage at the end of the second run, not
 * on an empty course: build once to measure it, then again with it.
 */
function buildScript(A: Anchors): Script {
  const first = buildRun(A, 0);
  return first.pad > 0.02 ? buildRun(A, first.pad) : first;
}

function buildRun(A: Anchors, encore: number): Script & { pad: number } {
  const segs: Seg[] = [];
  const cursor: CKey[] = [{ t: 0, p: A.home.clone(), arc: 0 }];
  const beats: Beat[] = [];
  const freezes: [number, number][] = [];
  const press: [number, number][] = [];
  const walks: [number, number][] = [];
  const lights: [number, number][] = [];
  const selPlatform: [number, number][] = [];
  const selStick: [number, number][] = [];
  const grow: [number, number, number, number][] = [];
  const m = { made: 0, drag0: 0, drag1: 0, del: 0, ghostBack: 0, flagUp: 0, flagDown: 0, hang: 0, still: 0 };
  let t = 0;
  const p = A.spawn.clone();
  let on: string | null = 'spawn';

  const push = (k: Move, d: number, b: THREE.Vector3, h = 0) => {
    const grounded = k === 'stand' || k === 'spawn' || k === 'poof' || k === 'hang' || k === 'walk';
    segs.push({ k, t0: t, t1: t + d, a: p.clone(), b: b.clone(), h, on: grounded ? on : null });
    t += d;
    p.copy(b);
  };
  const stand = (d: number) => d > 1e-4 && push('stand', d, p);
  const until = (x: number) => stand(x - t);
  const hop = (b: THREE.Vector3, d: number, h: number, land: string) => {
    push('hop', d, b, h);
    on = land;
  };
  const beat = (k: BeatKind, at: THREE.Vector3, when = t) => beats.push({ t: when, k, p: at.clone() });

  // the cursor: hold where it is until t0, then go to q by t1
  const go = (t0: number, t1: number, q: THREE.Vector3, bow = 1) => {
    const last = cursor[cursor.length - 1];
    if (t0 > last.t + 1e-4) cursor.push({ t: t0, p: last.p.clone(), arc: 0 });
    const dist = last.p.distanceTo(q);
    cursor.push({ t: t1, p: q.clone(), arc: Math.min(0.14, dist * 0.18) * bow });
  };
  const click = (when: number, at: THREE.Vector3) => beats.push({ t: when, k: 'click', p: at.clone() });

  // when the drumstick next lies along the player's line across the amp (either arm)
  const nextPass = (x: number) => {
    const half = TURN / 2;
    const e0 = spinTime(x, freezes);
    const target = Math.ceil(e0 / half - 1e-9) * half;
    let y = x + (target - e0);
    for (let i = 0; i < 60; i++) {
      const d = target - spinTime(y, freezes);
      if (d < 1e-6) break;
      y += d;
    }
    return y;
  };
  const stickAt = (x: number) => OMEGA * spinTime(x, freezes);
  /** the near end of the drumstick at angle th and stretch s (the arm nearer the viewer) */
  const stickEnd = (th: number, s: number, sign?: number) => {
    const e = sign ?? (-Math.sin(th) >= 0 ? 1 : -1);
    return { p: vec(A.pivot.x + e * Math.cos(th) * STICK * s, A.pivot.y, A.pivot.z - e * Math.sin(th) * STICK * s), e };
  };

  // the amp: land just before the stick comes round, hop over it, cross the hub while it lies square to the path
  const TO_AMP = 0.4 + 0.08 + 0.55;
  const toAmp = () => {
    hop(A.drum, 0.4, 0.04, 'drum');
    beat('drum', A.drum);
    stand(0.08);
    hop(A.amp1, 0.55, 0.2, 'amp');
  };
  const acrossAmp = (pass: number) => {
    until(pass - 0.17);
    hop(A.amp1, 0.34, 0.1, 'amp');
    until(pass + TURN / 4 - 0.18);
    hop(A.amp2, 0.36, 0.11, 'amp');
    stand(0.12);
  };
  const waitFor = (lead: number) => {
    // on the turning checkpoint, until a hop from it reaches the amp `lead` before the stick does
    const pass = nextPass(t + 0.3 + TO_AMP + lead);
    until(pass - lead - TO_AMP);
    return pass;
  };

  // --- the first run ------------------------------------------------------------
  push('spawn', 0.4, p);
  beat('ring', A.spawn, 0);
  stand(0.45);
  hop(A.pad, 0.42, 0.05, 'pad');
  beat('pad', A.pad);
  stand(0.1);
  hop(A.keys[0], 0.55, 0.12, 'key0');
  beat('note', A.keys[0]);
  for (let i = 1; i < 5; i++) {
    stand(0.1);
    hop(A.keys[i], 0.24, 0.05, `key${i}`);
    beat('note', A.keys[i]);
  }
  stand(0.12);
  hop(A.check, 0.36, 0.07, 'check');
  m.flagUp = t;
  beat('wide', A.check);
  beat('note', A.check);
  let pass = waitFor(0.45);
  toAmp();
  acrossAmp(pass);
  // the next platform is not there
  hop(A.slot, 0.34, 0.07, 'air');
  m.hang = t;
  push('hang', 0.3, p);
  // the cursor saw it coming: it swoops in (round them, not across them) and clicks a platform into being under them as they fall
  go(m.hang - 0.34, m.hang + 0.06, V1.copy(A.slot).add(V2.set(0.3, -0.12, 0.2)), 0.3);
  go(m.hang + 0.06, m.hang + 0.32, V1.copy(A.low).add(GRAB), 0);
  m.made = m.hang + 0.36;
  click(m.made, V1);
  push('fall', 0.26, A.low);
  on = 'built';
  beat('ring', A.low);
  go(t + 0.25, t + 0.85, A.home);
  stand(0.25);
  hop(A.g0, 0.36, 0.06, 'guitar');
  beat('pluck', A.g0);
  walks.push([t, t + 0.75]);
  push('walk', 0.75, A.g1);
  beat('note', V1.copy(A.g0).lerp(A.g1, 0.3), t - 0.5);
  beat('note', V1.copy(A.g0).lerp(A.g1, 0.8), t - 0.15);
  stand(0.08);
  hop(A.stage, 0.45, 0.06, 'stage');
  const lit1 = t;
  beat('chord', A.mic);
  beat('ring', A.stage);
  stand(0.14);
  hop(A.stage, 0.3, 0.08, 'stage');
  beat('note', A.mic);
  stand(0.1);
  hop(A.stage, 0.3, 0.08, 'stage');
  beat('note', A.mic);

  // --- the cursor edits -------------------------------------------------------
  // the platform: select it, drag it up into the gap, let go
  let e = lit1 + 0.55;
  go(e, e + 0.55, V1.copy(A.low).add(GRAB));
  const sel1 = e + 0.6;
  click(sel1, V1);
  m.drag0 = e + 0.75;
  m.drag1 = e + 1.35;
  go(m.drag0, m.drag1, V1.copy(A.slot).add(GRAB), 0.4);
  press.push([m.drag0 - 0.05, m.drag1]);
  click(m.drag1 + 0.12, V1);
  selPlatform.push([sel1, m.drag1 + 0.15]);
  m.still = m.drag1 + 0.35;

  // the drumstick: select it (it stops), stretch it, let go (it spins again)
  const stretch = (a: number, from: number, to: number) => {
    const th = stickAt(a);
    const at = stickEnd(th, from);
    go(a - 0.55, a, at.p);
    click(a, at.p);
    freezes.push([a, a + 1.3]);
    const thStop = stickAt(a + RAMP + 0.01);
    go(a + 0.02, a + 0.3, stickEnd(thStop, from, at.e).p, 0);
    go(a + 0.35, a + 0.85, stickEnd(thStop, to, at.e).p, 0);
    press.push([a + 0.3, a + 0.85]);
    grow.push([a + 0.35, a + 0.85, from, to]);
    click(a + 0.95, stickEnd(thStop, to, at.e).p);
    selStick.push([a, a + 0.95]);
  };
  const a1 = m.drag1 + 0.15 + 0.3 + 0.6;
  stretch(a1, 1, LONG);

  // the player: picked up off the stage and put back on the checkpoint
  const c1 = a1 + 1.55;
  const head = V2.copy(A.stage).add(V3.set(0, HANG, 0)).clone();
  go(a1 + 1.05, c1, head);
  click(c1, head);
  lights.push([lit1, c1 + 0.12]);
  until(c1);
  const drop = A.check.clone().add(V3.set(0, HANG + 0.12, 0));
  go(c1 + 0.08, c1 + 1.0, drop, 1.6);
  press.push([c1, c1 + 1.0]);
  push('carry', 1.05, V3.copy(drop).sub(V1.set(0, HANG, 0)));
  click(c1 + 1.05, drop);
  push('fall', 0.22, A.check);
  on = 'check';
  beat('ring', A.check);
  go(c1 + 1.2, c1 + 1.8, A.home);

  // --- the second run: swept off by the longer stick --------------------------------
  pass = waitFor(0.03);
  toAmp();
  until(pass);
  beat('face', V1.copy(A.amp1).add(V3.set(0, 0.06, 0.02)));
  push('swept', 0.62, A.floor, 0.08);
  on = 'floor';
  beat('ring', A.floor);
  stand(0.3);
  push('poof', 0.25, p);
  beat('ring', A.floor);
  on = null;
  push('gone', 0.3, A.check);
  on = 'check';
  push('spawn', 0.35, A.check);
  beat('ring', A.check, t - 0.35);
  // and again, from the checkpoint
  pass = waitFor(0.45);
  toAmp();
  acrossAmp(pass);
  hop(A.slot, 0.3, 0.05, 'built');
  beat('note', A.slot);
  stand(0.08);
  hop(A.g0, 0.3, 0.05, 'guitar');
  beat('pluck', A.g0);
  walks.push([t, t + 0.7]);
  push('walk', 0.7, A.g1);
  beat('note', V1.copy(A.g0).lerp(A.g1, 0.5), t - 0.35);
  stand(0.08);
  hop(A.stage, 0.45, 0.06, 'stage');
  const lit2 = t;
  beat('chord', A.mic);
  beat('ring', A.stage);
  stand(0.14);
  hop(A.stage, 0.3, 0.08, 'stage');
  beat('note', A.mic);
  if (encore > 0.9) {
    // time to spare: another jump for joy
    stand(encore / 2 - 0.15);
    hop(A.stage, 0.3, 0.08, 'stage');
    beat('note', A.mic);
    stand(encore / 2 - 0.15);
  } else stand(encore);

  // --- the cursor puts the course back ------------------------------------------------
  e = t + 0.35;
  const grabAt = V1.copy(A.slot).add(GRAB).clone();
  go(e, e + 0.55, grabAt);
  const sel3 = e + 0.6;
  click(sel3, grabAt);
  m.del = e + 0.9;
  click(m.del, grabAt);
  selPlatform.push([sel3, m.del + 0.3]);
  m.ghostBack = m.del + 0.25;
  const a2 = m.del + 0.9;
  stretch(a2, LONG, 1);
  const off = a2 + 1.05;
  lights.push([lit2, off]);
  m.flagDown = off;
  go(off, off + 0.6, A.home);
  until(off + 0.1);
  push('poof', 0.25, p);
  beat('ring', A.stage);
  on = null;
  const end = t + 0.4;
  // the loop closes when the drumstick has come round to where it started
  const e0 = spinTime(end, freezes);
  const len = end + (Math.ceil(e0 / TURN - 1e-6) * TURN - e0);
  push('gone', len - t, A.spawn);
  cursor.push({ t: len, p: A.home.clone(), arc: 0 });

  const contacts: Record<string, [number, number][]> = {};
  for (const s of segs) {
    if (!s.on || s.k === 'walk') continue;
    const list = (contacts[s.on] ??= []);
    const last = list[list.length - 1];
    if (last && Math.abs(last[1] - s.t0) < 1e-4) last[1] = s.t1;
    else list.push([s.t0, s.t1]);
  }
  beats.sort((x, y) => x.t - y.t);
  const turns = Math.max(1, Math.round((0.42 * len) / (2 * Math.PI)));
  return { segs, cursor, beats, freezes, press, contacts, walks, lights, selPlatform, selStick, grow, m, len, disc: (turns * 2 * Math.PI) / len, pad: len - end };
}

// ---------------------------------------------------------------------------
// pieces built here
// ---------------------------------------------------------------------------

function roundedBlock(w: number, h: number, d: number, r: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(rrect(w - bevel * 2, h - bevel * 2, r), {
    depth: d - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  g.translate(0, 0, -(d - bevel * 2) / 2);
  return g;
}

/** an arrow pointer, its tip at the origin */
function pointerGeometry() {
  const P: [number, number][] = [
    [0, 0],
    [0, -0.17],
    [0.04, -0.133],
    [0.07, -0.198],
    [0.097, -0.186],
    [0.068, -0.122],
    [0.12, -0.122],
  ];
  const s = new THREE.Shape();
  s.moveTo(P[0][0], P[0][1]);
  for (const [x, y] of P.slice(1)) s.lineTo(x, y);
  s.lineTo(P[0][0], P[0][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -0.011);
  g.scale(1.3, 1.3, 1.3);
  return g;
}

type Eyes = 'open' | 'blink' | 'wide' | 'happy' | 'shut';

/** the player's eyes, white on transparent (the label shader colours them) */
function eyeTexture(kind: Eyes) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 9;
  [38, 90].forEach((x, i) => {
    g.beginPath();
    if (kind === 'open') {
      g.roundRect(x - 8, 13, 16, 38, 8);
      g.fill();
    } else if (kind === 'blink') {
      g.moveTo(x - 10, 34);
      g.lineTo(x + 10, 34);
      g.stroke();
    } else if (kind === 'wide') {
      g.lineWidth = 6;
      g.arc(x, 32, 15, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(x, 32, 5, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 'happy') {
      g.moveTo(x - 12, 40);
      g.quadraticCurveTo(x, 14, x + 12, 40);
      g.stroke();
    } else {
      const s = i === 0 ? 1 : -1;
      g.moveTo(x - 9 * s, 20);
      g.lineTo(x + 9 * s, 32);
      g.lineTo(x - 9 * s, 44);
      g.stroke();
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

async function iconTexture(Icon: IconType) {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(Icon));
  });
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  c.getContext('2d')!.drawImage(img, 8, 8, 112, 112);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** the edges of a box (centre, size) as polylines */
function boxPaths(cx: number, cy: number, cz: number, w: number, h: number, d: number) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const rect = (y: number) => [vec(x0, y, z0), vec(x1, y, z0), vec(x1, y, z1), vec(x0, y, z1), vec(x0, y, z0)];
  return [rect(y1), rect(y0), [vec(x0, y0, z0), vec(x0, y1, z0)], [vec(x1, y0, z0), vec(x1, y1, z0)], [vec(x1, y0, z1), vec(x1, y1, z1)], [vec(x0, y0, z1), vec(x0, y1, z1)]];
}

function circlePath(n = 48) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push(vec(Math.cos(a), 0, Math.sin(a)));
  }
  return out;
}

const within = (t: number, list: [number, number][]) => list.some(([a, b]) => t >= a && t < b);

interface Player {
  root: THREE.Group;
  body: THREE.Group;
  block: THREE.Mesh;
  eyes: THREE.Mesh;
  eyeMat: LabelMaterial;
  eyeTex: Record<Eyes, THREE.Texture>;
  feet: THREE.Mesh[];
}

interface Note {
  mesh: THREE.Mesh;
  mat: LabelMaterial;
  t: number;
  p: THREE.Vector3;
  vx: number;
  big: number;
}

interface Ring {
  trail: DotTrail;
  accent: boolean;
  t: number;
  p: THREE.Vector3;
  r: number;
  dur: number;
  face: boolean;
}

interface StringLine {
  mesh: THREE.Mesh;
  base: Float32Array;
  len: number;
  f: number;
  ph: number;
}

export async function createRoblox(ctx: SceneContext): Promise<StageScene> {
  const s = new RobloxScene(ctx);
  await s.build();
  return s;
}

class RobloxScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  /** the course on the plinth; everything below is in its units */
  private world = new THREE.Group();
  /** what is drawn solid (shown once the dots have gathered) */
  private solids = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private A!: Anchors;
  private S!: Script;
  private letter!: THREE.ShaderMaterial;
  private emerald!: THREE.ShaderMaterial;
  private player!: Player;
  private cursor!: { group: THREE.Group; mesh: THREE.Mesh };
  private flag!: { group: THREE.Group; dark: THREE.Mesh; lit: THREE.Mesh; top: THREE.Vector3 };
  private strings: StringLine[] = [];
  private stringsMoved = false;
  private ghost!: DotTrail;
  private selP!: DotTrail;
  private selS!: DotTrail;
  private handles: THREE.Mesh[] = [];
  private beams: Dotted[] = [];
  private notes: Note[] = [];
  private noteN = 0;
  private rings: Ring[] = [];
  private bang!: { mesh: THREE.Mesh; mat: LabelMaterial; label: Label };
  private noteTex: THREE.Texture[] = [];
  private tech!: TechObjects;
  private keyRest: number[] = [];
  private padY = 0;
  private headY = 0;
  private builtRest = new THREE.Vector3();
  /** how far the platform gives under the player */
  private builtGive = 0;

  seq = 0;
  private prev = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private lit = 0;
  private yaw = 0.2;
  private tip = new THREE.Vector3();
  private camLocal = new THREE.Vector3();
  private seg = 0;
  /** clicks by the visitor (clock times) */
  private poke = { hop: -9, click: -9, mic: -9, drum: -9, pad: -9, pluck: -9, keys: [-9, -9, -9, -9, -9] };
  private pluckT = -9;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing / WS;
    const gltf = await loadGLB('/models/stage/roblox.glb');
    const meshes = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = meshes.get(n);
      if (!x) throw new Error(`roblox.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:roblox';
    this.world.scale.setScalar(WS);
    this.world.position.set(WX, 0, WZ);
    this.group.add(this.world);
    this.world.add(this.solids);

    const KEYS = [0, 1, 2, 3, 4].map((i) => `key_${i}`);
    const NAMES = ['speaker_L', 'pad', 'pad_cone', ...KEYS, 'keys_black', 'checkpoint', 'drum', 'drum_head', 'amp', 'spin_bar', 'built', 'guitar', 'stage', 'mic', 'rig', 'light_L', 'light_R', 'beam_L', 'beam_R'];
    for (const n of NAMES) this.world.add(get(n));
    const n = this.node;
    this.keyRest = KEYS.map((k) => n[k].rotation.x);
    this.padY = n.pad_cone.position.y;
    this.headY = n.drum_head.position.y;
    this.builtRest.copy(n.built.position);

    const prop = (mesh: THREE.Mesh, f: number, hull = 0.8, albedo = 0.9) => dotMesh(mesh, { spacing: S * f, albedo, rim: 0.3, hull });
    const beam = (mesh: THREE.Mesh) => dotMesh(mesh, { spacing: S * 0.85, glass: true, haze: 0.06, twoSided: true, rim: 0, hull: 0 });
    const jobs: Promise<Dotted>[] = [
      prop(n.speaker_L, 1),
      prop(n.pad, 0.9),
      prop(n.pad_cone, 0.75, 0.6),
      ...KEYS.map((k) => prop(n[k], 0.85, 0.7, 0.97)),
      prop(n.keys_black, 0.8, 0.6),
      prop(n.checkpoint, 0.8, 0.7),
      prop(n.drum, 0.9),
      prop(n.drum_head, 0.8, 0.6, 0.97),
      prop(n.amp, 0.95),
      prop(n.spin_bar, 0.7, 0.6),
      prop(n.built, 0.85),
      prop(n.guitar, 0.75, 0.6),
      prop(n.stage, 1),
      prop(n.mic, 0.7, 0.6),
      prop(n.rig, 0.8, 0.6),
      prop(n.light_L, 0.75, 0.6),
      prop(n.light_R, 0.75, 0.6),
    ];
    const [done, beams, tech] = await Promise.all([Promise.all(jobs), Promise.all([beam(n.beam_L), beam(n.beam_R)]), TechObjects.create('gem', TECH, this.ctx.camera)]);
    for (const d of [...done, ...beams]) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.beams = beams;
    this.tech = tech;
    this.group.add(tech.group);

    this.letter = createLetterMaterial();
    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], spec: 0.3 });
    this.anchors();
    this.S = buildScript(this.A);
    this.player = this.buildPlayer();
    this.solids.add(this.player.root);
    this.buildCursor();
    this.buildFlag();
    this.buildStrings();
    this.buildMarks();
    await this.buildNotes();

    this.pickables = [this.player.block, this.cursor.mesh, ...KEYS.map((k) => n[k]), n.drum, n.drum_head, n.pad, n.pad_cone, n.speaker_L, n.mic, n.stage, n.guitar, ...tech.pickables];
    this.enter('still');
  }

  /** where things happen, from the model */
  private anchors() {
    const n = this.node;
    const amp = n.amp.position;
    const g = n.guitar;
    const L = (g.userData.length as number) ?? 0.3;
    const key = (i: number) => {
      const k = n[`key_${i}`];
      return k.position.clone().add(vec(0, 0, (k.userData.land as number) ?? 0.22));
    };
    const stage = vec(1.03, n.stage.position.y, 0.22);
    this.A = {
      spawn: n.speaker_L.position.clone().add(vec(0, PAD_H, 0)),
      pad: n.pad_cone.position.clone().add(vec(0, -0.014, 0)),
      keys: [0, 1, 2, 3, 4].map(key),
      check: n.checkpoint.position.clone(),
      drum: n.drum_head.position.clone(),
      amp1: amp.clone().add(vec(-0.1, 0, 0)),
      amp2: amp.clone().add(vec(0.105, 0, 0)),
      pivot: n.spin_bar.position.clone(),
      slot: n.built.position.clone(),
      low: n.built.position.clone().add(vec(0, -0.18, 0)),
      g0: g.position.clone().add(vec(0.04, FEET_Y, 0)),
      g1: g.position.clone().add(vec(L - 0.05, FEET_Y, 0)),
      stage,
      floor: vec(0.3, 0, 0.16),
      home: vec(0.56, 0.98, 0.16),
      mic: n.mic.position.clone().add(vec(-0.03, 0.38, 0)),
    };
  }

  private buildPlayer(): Player {
    const mat = this.letter;
    const root = new THREE.Group();
    root.name = 'player';
    const body = new THREE.Group();
    body.scale.setScalar(PS);
    root.add(body);
    const by = 0.017 + 0.039;
    const block = new THREE.Mesh(roundedBlock(0.082, 0.078, 0.07, 0.014, 0.008), mat);
    block.name = 'player:block';
    block.position.y = by;
    body.add(block);
    const eyeTex: Record<Eyes, THREE.Texture> = {
      open: eyeTexture('open'),
      blink: eyeTexture('blink'),
      wide: eyeTexture('wide'),
      happy: eyeTexture('happy'),
      shut: eyeTexture('shut'),
    };
    const eyeMat = createLabelMaterial(eyeTex.open, true);
    const eyes = new THREE.Mesh(new THREE.PlaneGeometry(0.058, 0.029), eyeMat);
    eyes.position.set(0, by + 0.008, 0.0365);
    eyes.renderOrder = 4;
    body.add(eyes);
    // headphones
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.0062, 8, 28, Math.PI), mat);
    band.position.set(0, by + 0.004, 0);
    body.add(band);
    for (const s of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.015, 18), mat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(s * 0.048, by + 0.004, 0);
      body.add(cup);
    }
    const feet = [-1, 1].map((s) => {
      const f = new THREE.Mesh(roundedBlock(0.028, 0.017, 0.036, 0.006, 0.004), mat);
      f.position.set(s * 0.021, 0.0085, 0.004);
      body.add(f);
      return f;
    });
    return { root, body, block, eyes, eyeMat, eyeTex, feet };
  }

  private buildCursor() {
    const group = new THREE.Group();
    group.name = 'cursor';
    const mesh = new THREE.Mesh(pointerGeometry(), this.emerald);
    mesh.name = 'cursor:arrow';
    group.add(mesh);
    this.solids.add(group);
    this.cursor = { group, mesh };
  }

  private buildFlag() {
    const c = this.node.checkpoint;
    const top = new THREE.Vector3(...((c.userData.pole as [number, number, number] | undefined) ?? [0.058, 0.17, -0.058]));
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.07, -0.022);
    s.lineTo(0, -0.044);
    s.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
    geo.translate(0.007, 0, -0.003);
    const group = new THREE.Group();
    group.position.copy(top);
    c.add(group);
    const dark = new THREE.Mesh(geo, this.letter);
    const lit = new THREE.Mesh(geo, this.emerald);
    group.add(dark, lit);
    this.flag = { group, dark, lit, top };
  }

  private buildStrings() {
    const g = this.node.guitar;
    const L = (g.userData.length as number) ?? 0.3;
    const W = (g.userData.width as number) ?? 0.092;
    const len = L - 0.008;
    for (let i = 0; i < 6; i++) {
      const r = 0.0012 + (5 - i) * 0.00022;
      const geo = new THREE.CylinderGeometry(r, r, len, 5, 18, true);
      geo.rotateZ(-Math.PI / 2);
      geo.translate(len / 2, 0, 0);
      const mesh = new THREE.Mesh(geo, this.letter);
      const z = -W * 0.36 + (i * W * 0.72) / 5;
      mesh.position.set(g.position.x + 0.01, g.position.y + STRING_Y, g.position.z + z);
      this.solids.add(mesh);
      const base = Float32Array.from((geo.getAttribute('position') as THREE.BufferAttribute).array as ArrayLike<number>);
      this.strings.push({ mesh, base, len, f: 5.5 + i * 0.9, ph: i * 1.3 });
    }
  }

  /** the editor's marks: the outline of the missing platform, selections, handles, rings */
  private buildMarks() {
    const A = this.A;
    this.ghost = new DotTrail(200, 2.2);
    this.ghost.set(boxPaths(A.slot.x, A.slot.y - 0.025, A.slot.z, 0.18, 0.05, 0.18), 0.011);
    this.solids.add(this.ghost.points);
    // the selections ride with what they select
    this.selP = new DotTrail(200, 2.2);
    this.selP.set(boxPaths(0, -0.026, 0, 0.21, 0.075, 0.21), 0.012);
    this.node.built.add(this.selP.points);
    this.selS = new DotTrail(160, 2.0);
    this.selS.set(boxPaths(0, 0, 0, STICK * 2 + 0.03, 0.04, 0.04), 0.011);
    this.node.spin_bar.add(this.selS.points);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), this.emerald);
      h.position.set(s * (STICK + 0.015), 0, 0);
      h.visible = false;
      this.node.spin_bar.add(h);
      this.handles.push(h);
    }
    const circle = circlePath();
    for (let i = 0; i < 7; i++) {
      const accent = i >= 4;
      const trail = new DotTrail(56, accent ? 2.4 : 2.0, accent ? 'accent' : 'ink');
      trail.set([circle], 0.12);
      trail.draw = 1;
      trail.fade = 0;
      this.solids.add(trail.points);
      this.rings.push({ trail, accent, t: -9, p: new THREE.Vector3(), r: 0.1, dur: 0.5, face: false });
    }
  }

  private async buildNotes() {
    this.noteTex = await Promise.all([iconTexture(LuMusic2), iconTexture(LuMusic)]);
    for (let i = 0; i < 12; i++) {
      const mat = createLabelMaterial(this.noteTex[i % 2], false);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.solids.add(mesh);
      this.notes.push({ mesh, mat, t: -9, p: new THREE.Vector3(), vx: 0, big: 0 });
    }
    const label = await drawLabel({ text: '!', font: 'sans', weight: 800, px: 96 });
    const mat = createLabelMaterial(label.texture, false);
    const h = 0.15;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * label.aspect, h), mat);
    mesh.visible = false;
    mesh.renderOrder = 5;
    this.solids.add(mesh);
    this.bang = { mesh, mat, label };
  }

  // -------------------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? this.S.m.still : 0;
    // the spawn at the very start is an event too
    this.prev = this.seq - 1e-3;
    for (const r of this.rings) r.t = -9;
    for (const x of this.notes) x.t = -9;
    this.seg = 0;
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.tech.hover(o && this.tech.owns(o) ? o : null);
  }

  pick(o: THREE.Object3D) {
    if (this.tech.owns(o)) {
      this.tech.poke(o);
      return;
    }
    const n = this.node;
    const now = this.clock;
    if (o === this.player.block) {
      this.poke.hop = now;
      this.note(V1.copy(this.player.root.position).add(V2.set(0, 0.14, 0)));
    } else if (o === this.cursor.mesh) {
      this.poke.click = now;
      this.ring(true, this.tip, 0.07, true);
    } else if (o === n.drum || o === n.drum_head) {
      this.poke.drum = now;
      this.ring(false, this.A.drum, 0.2, false, 0.55);
      this.note(V1.copy(this.A.drum).add(V2.set(0, 0.06, 0)), 1);
    } else if (o === n.pad || o === n.pad_cone || o === n.speaker_L) {
      this.poke.pad = now;
      const at = o === n.speaker_L ? this.A.spawn : this.A.pad;
      this.ring(false, at, 0.13, false);
      this.note(V1.copy(at).add(V2.set(0, 0.06, 0)));
    } else if (o === n.mic || o === n.stage) {
      this.poke.mic = now;
      for (let i = 0; i < 3; i++) this.note(V1.copy(this.A.mic).add(V2.set((i - 1) * 0.05, 0, 0)), i === 1 ? 1 : 0, (i - 1) * 0.08);
    } else if (o === n.guitar) {
      this.pluckT = now;
      this.note(V1.copy(this.A.g0).lerp(this.A.g1, 0.5).add(V2.set(0, 0.05, 0)));
    } else {
      const i = [0, 1, 2, 3, 4].find((k) => o === n[`key_${k}`]);
      if (i !== undefined) {
        this.poke.keys[i] = now;
        this.note(V1.copy(this.A.keys[i]).add(V2.set(0, 0.05, 0)));
      }
    }
  }

  update(dt: number) {
    if (this.playing) {
      this.seq += dt;
      if (this.seq >= this.S.len) this.seq -= this.S.len;
    }
    this.clock += dt;
    this.apply(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------

  private apply(dt: number) {
    const t = this.seq;
    this.group.updateMatrixWorld(true);
    this.camLocal.copy(this.ctx.camera.position);
    this.world.worldToLocal(this.camLocal);
    this.events(this.prev, t);
    this.prev = t;
    this.cursorAt(t, this.tip);
    this.course(t);
    this.perform(t, dt);
    this.placeCursor(t);
    this.effects(t);
  }

  private events(a: number, b: number) {
    if (a === b) return;
    const fire = (x0: number, x1: number) => {
      for (const e of this.S.beats) if (e.t > x0 && e.t <= x1) this.fire(e);
    };
    if (b > a) fire(a, b);
    else {
      fire(a, this.S.len);
      fire(-1, b);
    }
  }

  private fire(e: Beat) {
    if (this.reduced) return;
    const up = V1.copy(e.p).add(V2.set(0, 0.07, 0));
    switch (e.k) {
      case 'note':
        this.note(up);
        break;
      case 'big':
        this.note(up, 1);
        break;
      case 'chord':
        for (let i = 0; i < 3; i++) this.note(V3.copy(e.p).add(V2.set((i - 1) * 0.055, 0, 0)), i === 1 ? 1 : 0, (i - 1) * 0.09);
        break;
      case 'ring':
        this.ring(false, e.p, 0.12, false);
        break;
      case 'wide':
        this.ring(false, e.p, 0.17, false, 0.6);
        break;
      case 'face':
        this.ring(false, e.p, 0.09, true, 0.4);
        break;
      case 'click':
        this.ring(true, e.p, 0.065, true, 0.42);
        break;
      case 'pluck':
        this.pluckT = this.clock;
        break;
      case 'drum':
        this.ring(false, e.p, 0.21, false, 0.55);
        this.note(up, 1);
        break;
      case 'pad':
        this.ring(false, e.p, 0.13, false);
        this.note(up);
        break;
    }
  }

  private note(p: THREE.Vector3, big = 0, vx?: number) {
    const it = this.notes[this.noteN++ % this.notes.length];
    it.t = this.clock;
    it.p.copy(p);
    it.vx = vx ?? ((this.noteN * 0.618) % 1 - 0.5) * 0.12;
    it.big = big;
  }

  private ring(accent: boolean, p: THREE.Vector3, r: number, face: boolean, dur = 0.5) {
    let it: Ring | null = null;
    for (const x of this.rings) if (x.accent === accent && (!it || x.t < it.t)) it = x;
    if (!it) return;
    it.t = this.clock;
    it.p.copy(p);
    it.r = r;
    it.face = face;
    it.dur = dur;
  }

  // --- the course -------------------------------------------------------------

  /** how far a surface is pressed: 1 while the player stands on it, springing back after */
  private load(tag: string, t: number) {
    const list = this.S.contacts[tag];
    if (!list) return 0;
    let v = 0;
    for (const [a, b] of list) {
      if (t < a) break;
      if (t <= b) return smooth(clamp01((t - a) / 0.06));
      const r = t - b;
      v = r < 0.6 ? Math.exp(-r * 8) * Math.cos(r * 24) : 0;
    }
    return v;
  }

  private spring(since: number) {
    return since >= 0 && since < 0.7 ? Math.exp(-since * 7) * Math.cos(since * 22) : 0;
  }

  /** how far the player sinks with what they stand on */
  private dip(on: string | null, t: number) {
    if (!on) return 0;
    if (on.startsWith('key')) {
      const i = Number(on.slice(3));
      const k = this.node[`key_${i}`];
      return -Math.sin(k.rotation.x - this.keyRest[i]) * ((k.userData.land as number) ?? 0.22);
    }
    if (on === 'pad') return this.node.pad_cone.position.y - this.padY;
    if (on === 'drum') return this.node.drum_head.position.y - this.headY;
    if (on === 'built') return this.builtGive;
    if (on === 'check') return this.node.checkpoint.position.y - this.A.check.y;
    return 0;
  }

  private stickAngle(t: number) {
    return OMEGA * spinTime(t, this.S.freezes);
  }

  private course(t: number) {
    const n = this.node;
    const S = this.S;
    const now = this.clock;
    for (let i = 0; i < 5; i++) {
      const press = Math.max(this.load(`key${i}`, t), this.spring(now - this.poke.keys[i]));
      n[`key_${i}`].rotation.x = this.keyRest[i] + 0.075 * press;
    }
    n.pad_cone.position.y = this.padY - 0.012 * this.load('pad', t) - 0.01 * this.spring(now - this.poke.pad);
    n.drum_head.position.y = this.headY - 0.008 * this.load('drum', t) - 0.007 * this.spring(now - this.poke.drum);
    const drumK = this.spring(now - this.poke.drum);
    n.drum.scale.set(1 + 0.02 * drumK, 1 - 0.015 * drumK, 1 + 0.02 * drumK);

    // the checkpoint turns, whole turns in a loop; its flag goes up when it is reached
    const disc = S.disc * t;
    n.checkpoint.rotation.y = disc;
    n.checkpoint.position.y = this.A.check.y - 0.006 * this.load('check', t) + Math.sin(this.clock * 1.6) * 0.004;
    const up = t >= S.m.flagUp && t < S.m.flagDown ? smooth(clamp01((t - S.m.flagUp) / 0.35)) : t >= S.m.flagDown ? 1 - smooth(clamp01((t - S.m.flagDown) / 0.3)) : 0;
    const f = this.flag;
    f.group.position.y = f.top.y - 0.1 + 0.1 * up;
    f.lit.visible = up > 0.5;
    f.dark.visible = !f.lit.visible;
    f.group.scale.setScalar(1 + 0.25 * Math.sin(Math.PI * clamp01(up * 1.2)) * (up < 1 ? 1 : 0));
    f.group.rotation.y = Math.sin(this.clock * 3.2) * 0.18;

    // the drumstick, and its length
    const bar = n.spin_bar;
    bar.rotation.y = this.stickAngle(t);
    let len = 1;
    for (const [a, b, from, to] of S.grow) {
      if (t >= b) len = to;
      else if (t >= a) len = from + (to - from) * inOut((t - a) / (b - a));
    }
    if (S.grow.length && t < S.grow[0][0]) len = 1;
    bar.scale.x = len;
    const selS = this.selection(t, S.selStick);
    this.selS.draw = Math.min(1, selS * 2);
    this.selS.fade = selS * this.markK();
    for (const h of this.handles) {
      h.visible = selS > 0.5 && this.appear > 0.75;
      h.scale.set(1 / len, 1, 1);
    }

    // the platform: made under the falling player, dragged up into its place, deleted at the end
    const b = n.built;
    const m = S.m;
    let scale = 1;
    let show = true;
    this.builtGive = -0.006 * this.load('built', t);
    if (t < m.made) show = false;
    else if (t < m.drag0) {
      b.position.copy(this.A.low);
      scale = backOut(clamp01((t - m.made) / 0.16), 2.2);
    } else if (t < m.drag1) {
      b.position.copy(this.tip).sub(GRAB);
    } else if (t < m.del) {
      b.position.copy(this.builtRest);
      // it lands in place with a little settle, and gives a little under the player
      const s = t - m.drag1;
      b.position.y += 0.012 * Math.exp(-s * 9) * Math.cos(s * 26) + this.builtGive;
    } else if (t < m.del + 0.3) {
      b.position.copy(this.builtRest);
      scale = 1 - backIn(clamp01((t - m.del) / 0.3));
    } else show = false;
    if (t >= m.made && t < m.drag0) b.position.y += this.builtGive;
    b.visible = show && scale > 0.002;
    b.scale.setScalar(Math.max(0.001, scale));
    const selP = this.selection(t, S.selPlatform);
    this.selP.draw = Math.min(1, selP * 2);
    this.selP.fade = selP * this.markK();

    // the outline of the platform that is not there yet
    const gone = t >= m.drag1 - 0.1 && t < m.ghostBack;
    const ghostIn = t >= m.ghostBack ? clamp01((t - m.ghostBack) / 0.5) : 1;
    const ghostOut = t >= m.drag1 - 0.1 && t < m.drag1 + 0.1 ? 1 - (t - (m.drag1 - 0.1)) / 0.2 : gone ? 0 : 1;
    this.ghost.draw = ghostIn;
    this.ghost.fade = (gone ? Math.max(0, ghostOut) : 1) * (0.75 + 0.25 * Math.sin(this.clock * 3)) * this.markK();

    // the lights over the stage
    let lit = 0;
    for (const [a, z] of S.lights) lit = Math.max(lit, clamp01((t - a) / 0.2) * clamp01((z - t) / 0.3));
    const micK = now - this.poke.mic;
    if (micK >= 0 && micK < 1.2) lit = Math.max(lit, Math.sin(Math.PI * clamp01(micK / 1.2)));
    this.lit = lit;
    for (const d of this.beams) d.material.uniforms.uAppear.value = this.appear * lit;
  }

  /** 0..1: how present a selection is (drawn in when made, faded when let go) */
  private selection(t: number, list: [number, number][]) {
    let v = 0;
    for (const [a, b] of list) {
      if (t < a || t > b + 0.2) continue;
      v = Math.max(v, Math.min(clamp01((t - a) / 0.15), 1 - clamp01((t - b) / 0.2)));
    }
    return v;
  }

  private markK() {
    return clamp01((this.appear - 0.75) / 0.25);
  }

  // --- the player ---------------------------------------------------------------

  private segAt(t: number) {
    const segs = this.S.segs;
    let i = Math.min(this.seg, segs.length - 1);
    if (t < segs[i].t0) i = 0;
    while (i < segs.length - 1 && t >= segs[i].t1) i++;
    this.seg = i;
    return i;
  }

  private perform(t: number, dt: number) {
    const P = this.player;
    const segs = this.S.segs;
    const i = this.segAt(t);
    const s = segs[i];
    const prev = i > 0 ? segs[i - 1] : segs[segs.length - 1];
    const next = segs[(i + 1) % segs.length];
    const u = clamp01((t - s.t0) / Math.max(1e-6, s.t1 - s.t0));
    const pos = V1;
    let yaw = 0.2;
    let tumble = 0;
    let scale = 1;
    let sq = 0;
    let eyes: Eyes = 'open';
    let feet = 0; // 0 standing, 1 walking, 2 tucked, 3 paddling
    let sway = 0;
    const toward = (a: THREE.Vector3, b: THREE.Vector3) => {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      return Math.hypot(dx, dz) > 0.02 ? Math.max(-0.8, Math.min(0.8, Math.atan2(dx, dz) * 0.45)) : 0.2;
    };
    const landed = prev.k === 'hop' || prev.k === 'fall' || prev.k === 'swept';
    switch (s.k) {
      case 'stand':
      case 'hang':
      case 'spawn':
      case 'poof': {
        pos.copy(s.a);
        pos.y += this.dip(s.on, t);
        const since = t - s.t0;
        if (landed && since < 0.14) sq = 0.24 * (1 - since / 0.14);
        const left = s.t1 - t;
        if (next.k === 'hop' && left < 0.08) sq = Math.max(sq, 0.12 * (1 - left / 0.08));
        if (s.on === 'check') yaw = 0.2 + this.S.disc * (t - s.t0);
        if (s.on === 'stage') eyes = 'happy';
        if (s.on === 'floor') {
          tumble = -1.5 * Math.PI;
          eyes = 'shut';
        }
        if (s.k === 'hang') {
          eyes = 'wide';
          feet = 3;
          yaw = 0;
          sq = -0.05 * Math.sin(u * Math.PI);
        }
        if (s.k === 'spawn') scale = backOut(u, 2.2);
        if (s.k === 'poof') {
          scale = 1 - smooth(u);
          sq = -0.25 * Math.sin(u * Math.PI);
          eyes = 'shut';
          if (s.on === 'floor') tumble = -1.5 * Math.PI;
        }
        // a hop of its own when clicked
        const hk = (this.clock - this.poke.hop) / 0.36;
        if (s.k === 'stand' && hk >= 0 && hk < 1) {
          pos.y += 0.07 * Math.sin(Math.PI * hk);
          eyes = 'happy';
        }
        break;
      }
      case 'hop':
        arc(s.a, s.b, s.h, u, pos);
        yaw = toward(s.a, s.b);
        sq = u < 0.25 ? -0.16 * (1 - smooth(u / 0.25)) : -0.04;
        feet = 2;
        break;
      case 'fall':
        pos.lerpVectors(s.a, s.b, u);
        pos.y = s.a.y + (s.b.y - s.a.y) * u * u;
        sq = -0.08;
        eyes = 'wide';
        feet = 3;
        yaw = 0;
        break;
      case 'walk': {
        pos.lerpVectors(s.a, s.b, u);
        const steps = 7;
        pos.y += Math.abs(Math.sin(u * steps * Math.PI)) * 0.007;
        yaw = toward(s.a, s.b);
        feet = 1;
        break;
      }
      case 'carry': {
        // hanging from the cursor by the headphones, legs going
        const tip = this.tip;
        const back = this.cursorAt(Math.max(0, t - 0.06), V2);
        sway = Math.max(-0.5, Math.min(0.5, -(tip.x - back.x) * 9));
        pos.set(tip.x + Math.sin(sway) * HANG, tip.y - Math.cos(sway) * HANG, tip.z);
        eyes = 'wide';
        feet = 3;
        yaw = 0;
        break;
      }
      case 'swept':
        arc(s.a, s.b, s.h, u, pos);
        tumble = -1.5 * Math.PI * smooth(u);
        eyes = 'shut';
        feet = 3;
        yaw = 0;
        break;
      case 'gone':
        pos.copy(s.b);
        scale = 0;
        break;
    }
    if (tumble) pos.y += 0.042 * PS * Math.abs(Math.sin(tumble));
    // blinking, now and then
    if (eyes === 'open' && this.clock % 3.3 < 0.12) eyes = 'blink';

    const k = dt > 0 ? 1 - Math.exp(-dt * 10) : 1;
    this.yaw += (yaw - this.yaw) * k;
    P.root.position.copy(pos);
    P.root.rotation.set(0, this.yaw, tumble + sway, 'YXZ');
    P.root.visible = scale > 0.01;
    const sc = Math.max(0.001, scale) * PS;
    P.body.scale.set(sc * (1 + sq * 0.5), sc * (1 - sq), sc * (1 + sq * 0.5));
    const tex = P.eyeTex[eyes];
    if (P.eyeMat.uniforms.uMap.value !== tex) P.eyeMat.uniforms.uMap.value = tex;
    const c = this.clock;
    P.feet.forEach((f, j) => {
      const ph = j === 0 ? 0 : Math.PI;
      let lift = 0;
      let fz = 0;
      if (feet === 1) lift = Math.max(0, Math.sin(u * 7 * Math.PI + ph)) * 0.011;
      else if (feet === 2) lift = 0.006;
      else if (feet === 3) {
        lift = 0.004 + Math.sin(c * 26 + ph) * 0.006;
        fz = Math.cos(c * 26 + ph) * 0.008;
      }
      f.position.y = 0.0085 + lift;
      f.position.z = 0.004 + fz;
    });

    // "!" over their head as they find nothing under their feet
    const bang = this.bang;
    const bk = (t - this.S.m.hang) / 0.5;
    bang.mesh.visible = bk >= 0 && bk < 1 && !this.reduced;
    if (bang.mesh.visible) {
      bang.mesh.position.copy(pos).add(V2.set(0.014, 0.2 * PS, 0));
      bang.mesh.quaternion.copy(this.ctx.camera.quaternion);
      bang.mesh.scale.setScalar(Math.max(0.001, backOut(clamp01(bk / 0.25), 3)));
      bang.mat.uniforms.uOpacity.value = (1 - smooth(clamp01((bk - 0.75) / 0.25))) * this.labelK();
    }
  }

  // --- the cursor ---------------------------------------------------------------

  private cursorAt(t: number, out: THREE.Vector3) {
    const k = this.S.cursor;
    if (t <= k[0].t) return out.copy(k[0].p);
    if (t >= k[k.length - 1].t) return out.copy(k[k.length - 1].p);
    let lo = 0;
    let hi = k.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (k[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const k0 = k[lo];
    const k1 = k[hi];
    const u = inOut(clamp01((t - k0.t) / Math.max(1e-6, k1.t - k0.t)));
    out.lerpVectors(k0.p, k1.p, u);
    if (k1.arc) {
      const b = Math.sin(Math.PI * u) * k1.arc;
      out.y += b;
      out.z += b * 0.4;
    }
    return out;
  }

  private placeCursor(t: number) {
    const g = this.cursor.group;
    // a little drift while it waits at home
    const rest = clamp01(1 - this.tip.distanceTo(this.A.home) / 0.05);
    V2.set(Math.sin(this.clock * 0.9) * 0.03, Math.sin(this.clock * 1.3 + 1) * 0.02, 0).multiplyScalar(rest);
    V3.copy(this.tip).add(V2);
    // drawn nearer the eye along the line of sight, so it is in front of what it points at
    const d = V3.distanceTo(this.camLocal);
    g.position.copy(this.camLocal).lerp(V3, 1 - PUSH / d);
    g.quaternion.copy(this.ctx.camera.quaternion);
    g.rotateZ(0.08 + 0.05 * Math.sin(this.clock * 0.7) * rest);
    let dip = 0;
    for (const e of this.S.beats) {
      if (e.k !== 'click') continue;
      const x = (t - e.t) / 0.18;
      if (x >= 0 && x < 1) dip = Math.max(dip, Math.sin(Math.PI * x));
    }
    const pk = (this.clock - this.poke.click) / 0.25;
    if (pk >= 0 && pk < 1) dip = Math.max(dip, Math.sin(Math.PI * pk));
    const held = within(t, this.S.press) ? 0.06 : 0;
    g.scale.setScalar(((d - PUSH) / d) * (1 - 0.14 * dip - held));
  }

  // --- short-lived things ---------------------------------------------------------

  private effects(t: number) {
    const camQ = this.ctx.camera.quaternion;
    const lk = this.labelK();
    for (const it of this.notes) {
      const u = (this.clock - it.t) / 1.1;
      if (u < 0 || u >= 1) {
        it.mesh.visible = false;
        continue;
      }
      it.mesh.visible = true;
      it.mesh.position.set(it.p.x + it.vx * u + Math.sin(u * 9 + it.t) * 0.012, it.p.y + 0.24 * easeOut(u), it.p.z);
      it.mesh.quaternion.copy(camQ);
      it.mesh.scale.setScalar(Math.max(0.001, (1 + it.big * 0.5) * backOut(clamp01(u / 0.18), 2.5)));
      it.mat.uniforms.uOpacity.value = (1 - smooth(clamp01((u - 0.55) / 0.45))) * lk;
    }
    const mk = this.markK();
    for (const r of this.rings) {
      const u = (this.clock - r.t) / r.dur;
      if (u < 0 || u >= 1) {
        r.trail.fade = 0;
        continue;
      }
      const pts = r.trail.points;
      pts.position.copy(r.p);
      pts.scale.setScalar(r.r * (0.3 + 0.7 * easeOut(u)));
      if (r.face) pts.quaternion.setFromUnitVectors(UP, V2.copy(this.camLocal).sub(r.p).normalize());
      else pts.quaternion.identity();
      r.trail.fade = (1 - u) * mk;
    }
    // the strings shiver while they are walked on (or plucked)
    let env = Math.exp(-Math.max(0, this.clock - this.pluckT) * 4);
    for (const [a, b] of this.S.walks) {
      if (t >= a && t < b) env = Math.max(env, 1);
      else if (t >= b && t < b + 1.2) env = Math.max(env, Math.exp(-(t - b) * 4));
    }
    if (this.reduced) env = 0;
    this.vibrate(env);
  }

  private vibrate(env: number) {
    if (env < 0.01 && !this.stringsMoved) return;
    for (const s of this.strings) {
      const pos = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const amp = env < 0.01 ? 0 : 0.0032 * env * Math.sin(this.clock * s.f * Math.PI * 2 + s.ph);
      for (let i = 0; i < pos.count; i++) {
        const x = s.base[i * 3];
        arr[i * 3 + 1] = s.base[i * 3 + 1] + Math.sin(Math.PI * clamp01(x / s.len)) * amp;
      }
      pos.needsUpdate = true;
    }
    this.stringsMoved = env >= 0.01;
  }

  private labelK() {
    return clamp01((this.appear - 0.6) / 0.4);
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    for (const d of this.parts) {
      // the beams come and go with the lights, fading where they are
      const beam = this.beams.includes(d);
      d.material.uniforms.uAppear.value = beam ? appear * this.lit : appear;
      d.material.uniforms.uScatter.value = beam ? 0.06 : scatter;
      if (d.paper) d.paper.visible = appear > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = appear > 0.95;
    }
    this.tech.setPresence(appear);
    const solid = appear > 0.75;
    this.solids.visible = solid;
    this.flag.group.visible = solid;
    this.selP.points.visible = solid;
    this.selS.points.visible = solid;
    const lk = this.labelK();
    this.player.eyeMat.uniforms.uOpacity.value = lk;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const at = (x: number) => WX + x * WS;
    const n = this.node;
    const z = (v: number) => WZ + v * WS;
    sh[0].set(at(n.speaker_L.position.x), z(n.speaker_L.position.z), 0.24 * WS, 0.45 * strength);
    sh[1].set(at(0.3), z(-0.14), 0.34 * WS, 0.4 * strength);
    sh[2].set(at(n.stage.position.x), z(n.stage.position.z), 0.24 * WS, 0.4 * strength);
    sh[3].set(at(n.pad.position.x), z(n.pad.position.z), 0.14 * WS, 0.35 * strength);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    for (const t of Object.values(this.player.eyeTex)) t.dispose();
    for (const t of this.noteTex) t.dispose();
    this.bang.label.texture.dispose();
    this.tech.dispose();
  }
}
