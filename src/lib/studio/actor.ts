import * as THREE from 'three';
import { Rig, Pose, FACE_CHANNELS, type FaceChannel } from './rig';
import { stylize, type StudioMaterial } from './materials';
import { Spring, SpringVec } from '../motion/spring';

/**
 * The character's behaviour, as layers composited each frame:
 *
 *   Stance     the scene's base posture (hands on the deck, leaning in...)
 *   Secondary  procedural life: breathing, nodding on the beat, finger taps,
 *              sway; scaled down while an action needs the body
 *   Primary    authored clips (adjust headphones, cue the tonearm...), one
 *              leading at a time, crossfaded and interruptible
 *   Reaction   attention: where the head and eyes go (visitor, nav, a prop),
 *              by priority, with a slow settle so looks feel deliberate
 *   Face       expression springs, automatic blinks, morph targets
 *
 * Nothing loops forever: stillness is allowed, and the scene decides when an
 * occasional gag may run.
 */

export interface Clip {
  name: string;
  /** seconds; Infinity holds until replaced */
  duration: number;
  fadeIn?: number;
  fadeOut?: number;
  /** how much secondary motion survives while this clip leads (0..1) */
  secondary?: number;
  pose(t: number, p: Pose, w: number, a: Actor): void;
  /** side effects on props; prev is the previous local time (for one-shot events) */
  events?(t: number, prev: number, a: Actor): void;
  onEnd?(a: Actor): void;
}

interface Track {
  clip: Clip;
  t: number;
  w: number;
  out: boolean;
  /** stopped from outside: it fades out but fires no more events (its onEnd clean-up still runs) */
  quiet?: boolean;
}

export interface Look {
  point: THREE.Vector3;
  priority: number;
  until: number;
  weight: number;
}

export type Expression = Partial<Record<FaceChannel, number>>;

export const EXPRESSIONS: Record<string, Expression> = {
  neutral: { grin: 0.2, happy: 0.12, browUp: 0.18 },
  content: { happy: 0.35, grin: 0.3, browUp: 0.1 },
  vibing: { closed: 0.85, grin: 0.35, browUp: 0.15 },
  focus: { browDown: 0.35, flat: 0.35, lookY: -0.3 },
  surprised: { wide: 0.9, o: 0.75, browUp: 0.9 },
  smug: { happy: 0.5, grin: 0.7, browUp: 0.25 },
  deadpan: { flat: 0.85, browDown: 0.15, happy: 0.0 },
  oops: { wide: 0.5, frown: 0.4, browUp: 0.6, sad: 0.3 },
  delighted: { happy: 1, grin: 0.9, open: 0.25, browUp: 0.5 },
  sleepy: { closed: 0.55, flat: 0.3, sad: 0.2 },
  determined: { angry: 0.35, grin: 0.3, browDown: 0.2 },
};

const tmp = new THREE.Vector3();

/**
 * glTF stores joint indices as small integers; three's shaders read them as floats. Fed integers,
 * Direct3D (ANGLE: Chrome and Edge on Windows) needs a converting variant of every skinned shader,
 * and builds it at the first draw, which stalls the page (and comes too late for a precompile).
 * As floats they fit the shaders as they are, for 1 MB more of vertex data.
 */
function floatJoints(g: THREE.BufferGeometry) {
  const a = g.getAttribute('skinIndex');
  if (!a || a.array instanceof Float32Array) return;
  const f = new Float32Array(a.count * 4);
  for (let i = 0; i < a.count; i++) {
    f[i * 4] = a.getX(i);
    f[i * 4 + 1] = a.getY(i);
    f[i * 4 + 2] = a.getZ(i);
    f[i * 4 + 3] = a.getW(i);
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(f, 4));
}

export class Actor {
  /**
   * Set while a set that is leaving the stage ticks (see Studio.hushed): it can
   * still move its own things, but no longer start clips, change his face or
   * turn his head in the chapter that replaced it.
   */
  hushed = false;
  readonly root = new THREE.Group();
  readonly rig: Rig;
  readonly pose = new Pose();
  readonly materials: StudioMaterial[];
  readonly meshes: THREE.Mesh[] = [];
  /** base layer set by the scene */
  stance: ((p: Pose, a: Actor, t: number) => void) | null = null;
  /** secondary amplitudes */
  readonly breath = new Spring(1, { frequency: 1, damping: 1 });
  readonly nod = new Spring(0, { frequency: 0.8, damping: 1 });
  readonly tap = new Spring(0, { frequency: 1, damping: 1 });
  readonly sway = new Spring(0, { frequency: 0.6, damping: 1 });
  bpm = 92;
  /** beat phase (0..1) and count, advanced only while nodding matters */
  beat = 0;
  beats = 0;
  private tracks: Track[] = [];
  private looks: Look[] = [];
  private gaze = new SpringVec(3, { frequency: 1.6, damping: 0.95 });
  private gazeW = new Spring(0, { frequency: 1.4, damping: 1 });
  private face: Record<FaceChannel, Spring>;
  private blinkT = 2;
  private blinkPhase = -1;
  private doubleBlink = false;
  time = 0;
  reduced = false;
  /** the studio (or whatever owns the props clips act on) */
  ctx: unknown = null;
  /** sockets by name (empties in the model) */
  readonly sockets = new Map<string, THREE.Object3D>();
  onBeat: ((n: number) => void) | null = null;

  constructor(model: THREE.Object3D) {
    this.root.name = 'Actor';
    this.root.add(model);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.frustumCulled = false;
        floatJoints(m.geometry);
        this.meshes.push(m);
      }
      if (o.name.startsWith('socket_')) this.sockets.set(o.name, o);
    });
    this.materials = stylize(model, { outlineWidth: 1.5 });
    for (const m of this.meshes) {
      const ol = m.userData.outline as THREE.Mesh | undefined;
      if (ol) ol.frustumCulled = false;
      // he isn't culled, but three still orders draws by each mesh's bounds, which for a skinned
      // mesh it would work out by skinning every vertex on the first frame; the bind pose's will do
      for (const o of ol ? [m, ol] : [m]) {
        const sk = o as THREE.SkinnedMesh;
        if (!sk.isSkinnedMesh) continue;
        if (!sk.geometry.boundingSphere) sk.geometry.computeBoundingSphere();
        sk.boundingSphere = sk.geometry.boundingSphere!.clone();
      }
    }
    this.rig = new Rig(this.root);
    this.face = Object.fromEntries(FACE_CHANNELS.map((c) => [c, new Spring(0, { frequency: 2.4, damping: 1 })])) as Record<
      FaceChannel,
      Spring
    >;
    this.express('neutral');
  }

  /** world position of a socket */
  socket(name: string, out: THREE.Vector3) {
    const s = this.sockets.get(name);
    return s ? out.setFromMatrixPosition(s.matrixWorld) : out.set(0, 0, 0);
  }

  /** world -> character space (for IK goals) */
  local(world: THREE.Vector3, out = new THREE.Vector3()) {
    return this.rig.toRig(world, out);
  }

  express(name: keyof typeof EXPRESSIONS | Expression, speed = 2.4) {
    if (this.hushed) return;
    const e = typeof name === 'string' ? EXPRESSIONS[name] : name;
    for (const c of FACE_CHANNELS) {
      const s = this.face[c];
      s.config = { frequency: speed, damping: 1 };
      s.target = e[c] ?? 0;
    }
  }

  play(clip: Clip, opts: { restart?: boolean } = {}): Track {
    // an inert track nobody plays: callers that keep the track still get one
    if (this.hushed) return { clip, t: 0, w: 0, out: true, quiet: true };
    const lead = this.tracks.find((t) => !t.out);
    if (lead && lead.clip === clip && !opts.restart) return lead;
    for (const t of this.tracks) t.out = true;
    const tr: Track = { clip, t: 0, w: 0, out: false };
    this.tracks.push(tr);
    return tr;
  }

  stop(clip?: Clip) {
    if (this.hushed) return;
    for (const t of this.tracks)
      if (!clip || t.clip === clip) {
        t.out = true;
        t.quiet = true;
      }
  }

  get current() {
    return this.tracks.find((t) => !t.out)?.clip ?? null;
  }

  get busy() {
    return this.tracks.some((t) => !t.out && t.clip.duration !== Infinity);
  }

  /** look at a world point (or keep following it if the vector is updated by the caller) */
  lookAt(point: THREE.Vector3, priority = 1, hold = Infinity, weight = 1) {
    if (this.hushed) return;
    const ex = this.looks.find((l) => l.priority === priority);
    if (ex) {
      ex.point = point;
      ex.until = this.time + hold;
      ex.weight = weight;
    } else this.looks.push({ point, priority, until: this.time + hold, weight });
  }

  releaseLook(priority: number) {
    this.looks = this.looks.filter((l) => l.priority !== priority);
  }

  blink(double = false) {
    if (this.blinkPhase < 0) {
      this.blinkPhase = 0;
      this.doubleBlink = double;
    }
  }

  /** advance clocks and clips, fire clip events (props move before the pose reads them) */
  step(dt: number) {
    this.time += dt;
    const prevBeat = this.beats;
    this.beat += (dt * this.bpm) / 60;
    while (this.beat >= 1) {
      this.beat -= 1;
      this.beats++;
    }
    if (this.beats !== prevBeat) this.onBeat?.(this.beats);
    for (const tr of this.tracks) {
      const c = tr.clip;
      const prev = tr.t;
      tr.t += dt;
      const fi = c.fadeIn ?? 0.25;
      const fo = c.fadeOut ?? 0.3;
      if (!tr.out && tr.t >= c.duration) tr.out = true;
      tr.w = tr.out ? Math.max(0, tr.w - dt / fo) : Math.min(1, tr.w + dt / fi);
      if (!tr.quiet && (!tr.out || tr.w > 0)) c.events?.(Math.min(tr.t, c.duration), Math.min(prev, c.duration), this);
    }
    for (const tr of this.tracks) if (tr.out && tr.w <= 0) tr.clip.onEnd?.(this);
    this.tracks = this.tracks.filter((tr) => !(tr.out && tr.w <= 0));
  }

  /** build this frame's pose from the layers and apply it to the rig */
  animate(dt: number) {
    const p = this.pose;
    p.reset();

    // 1. stance
    this.stance?.(p, this, this.time);

    // 2. primary clips, composited over the stance
    let secondaryScale = 1;
    for (const tr of this.tracks) {
      const c = tr.clip;
      const w = smooth(tr.w);
      if (w > 0) c.pose(Math.min(tr.t, c.duration), p, w, this);
      secondaryScale = Math.min(secondaryScale, 1 - w * (1 - (c.secondary ?? 1)));
    }

    // 3. secondary
    this.secondary(dt, p, secondaryScale);

    // 4. attention
    this.looks = this.looks.filter((l) => l.until > this.time);
    let best: Look | null = null;
    for (const l of this.looks) if (!best || l.priority > best.priority) best = l;
    if (best) {
      this.gaze.setTarget(0, best.point.x);
      this.gaze.setTarget(1, best.point.y);
      this.gaze.setTarget(2, best.point.z);
      this.gazeW.target = best.weight;
    } else this.gazeW.target = 0;
    this.gaze.step(dt);
    this.gazeW.step(dt);
    if (this.gazeW.value > 0.001) {
      tmp.set(this.gaze.value(0), this.gaze.value(1), this.gaze.value(2));
      // clips may have set their own look already: attention composites over at its weight
      p.attend(tmp, this.gazeW.value * (p.lookW > 0 ? 0.5 : 1));
    }

    // 5. face: expression springs under the clip's face values
    for (const c of FACE_CHANNELS) {
      const s = this.face[c];
      s.step(dt);
      const clipV = p.face[c];
      p.face[c] = s.value + clipV;
    }
    this.updateBlink(dt, p);

    const model = this.root.children[0];
    model.position.copy(p.root);
    if (p.rootYaw) p.add('hips', 0, p.rootYaw, 0);
    this.rig.jiggleOn = !this.reduced;
    this.rig.apply(p, dt);
  }

  private secondary(dt: number, p: Pose, scale: number) {
    this.breath.step(dt);
    this.nod.step(dt);
    this.tap.step(dt);
    this.sway.step(dt);
    if (this.reduced) scale *= 0.25;
    const t = this.time;
    // breathing: chest rise, shoulders follow a touch later
    const br = Math.sin(t * Math.PI * 2 * 0.24) * this.breath.value;
    p.add('chest', -1.1 * br, 0, 0);
    p.add('shoulder_L', 0, 0, 0.9 * br);
    p.add('shoulder_R', 0, 0, -0.9 * br);
    // nod: a sharp dip on the beat, eased recovery, the neck leads the head
    const nodA = this.nod.value * scale;
    if (nodA > 0.001) {
      const ph = this.beat;
      const dip = Math.pow(Math.sin(Math.min(1, ph / 0.42) * Math.PI * 0.5), 1) * (ph < 0.42 ? 1 : Math.max(0, 1 - (ph - 0.42) / 0.58));
      const k = ph < 0.42 ? Math.sin((ph / 0.42) * Math.PI * 0.5) : Math.cos(((ph - 0.42) / 0.58) * Math.PI * 0.5);
      void dip;
      p.add('neck', 5.5 * k * nodA, 0, 0);
      p.add('head', 7 * k * nodA, 0, 0);
      p.add('chest', 1.6 * k * nodA, 0, 0);
      p.root.y -= 0.004 * k * nodA;
      // the bob also shrugs the shoulders a little
      p.add('shoulder_L', 0, 0, -1.4 * k * nodA);
      p.add('shoulder_R', 0, 0, 1.4 * k * nodA);
    }
    const swayA = this.sway.value * scale;
    if (swayA > 0.001) {
      const s = Math.sin((t * Math.PI * this.bpm) / 60 / 2);
      p.add('spine', 0, 0, 1.6 * s * swayA);
      p.add('head', 0, 0, -2.2 * s * swayA);
      p.add('hips', 0, 2 * s * swayA, 0);
    }
    const tapA = this.tap.value * scale;
    if (tapA > 0.001) {
      const ph = (this.beat * 2) % 1;
      const k = ph < 0.25 ? Math.sin((ph / 0.25) * Math.PI) : 0;
      p.curl.L.index += -0.25 * k * tapA + 0.1 * tapA;
      p.curl.R.fingers += 0.12 * tapA * Math.sin(t * 2.1);
    }
  }

  private updateBlink(dt: number, p: Pose) {
    if (this.blinkPhase < 0) {
      this.blinkT -= dt;
      if (this.blinkT <= 0) {
        this.blinkPhase = 0;
        this.doubleBlink = Math.random() < 0.18;
        this.blinkT = 2.2 + Math.random() * 3.6;
      }
    }
    if (this.blinkPhase >= 0) {
      this.blinkPhase += dt;
      const d = 0.15;
      const ph = this.blinkPhase / d;
      const v = ph < 0.4 ? ph / 0.4 : Math.max(0, 1 - (ph - 0.4) / 0.6);
      p.face.blink = Math.max(p.face.blink, v);
      if (ph >= 1) {
        if (this.doubleBlink) {
          this.doubleBlink = false;
          this.blinkPhase = -0.05;
          this.blinkT = 0.06;
          this.blinkPhase = -1;
        } else this.blinkPhase = -1;
      }
    }
  }

  setReveal(v: number) {
    for (const m of this.materials) m.uniforms.uReveal.value = v;
    for (const mesh of this.meshes) {
      const ol = mesh.userData.outline as THREE.Mesh | undefined;
      if (ol) ((ol.material as THREE.ShaderMaterial).uniforms.uReveal.value = v);
    }
  }
}

export const smooth = (x: number) => x * x * (3 - 2 * x);
