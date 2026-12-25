import * as THREE from 'three';
import { Kit, Sculpture, toward, type Look } from './kit';
import { createPicture, createPrint, printFonts } from '../stipple/picture';
import { createPaperMaterial, type InkOpts } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { backOut, clamp01, easeIn, easeOut, inOut, lerp, smooth, win } from './motion';
import { MARK, PAGE, STAMP, SUPPORT, drawInvoice, drawMark, drawSupport } from './karbon.page';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Karbon Digital: a typesetting machine that puts an invoice right.
 *
 * Every amount on the invoice stands one row too low: the lamps are charged
 * for the brackets, and the total says 114. That is what a table looks like to
 * a program that reads it as loose text. Pull the lever and the strips of the
 * page come apart, a comb takes hold of all the amounts at once, lifts them
 * one row and pushes them home; the total turns green and a stamp confirms it.
 *
 * The machine is a function of one time, s (seconds into the job), so any
 * moment of it can be shown, and it can run backwards.
 */

/** the job (s): what moves from when to when */
const JOB = {
  apart: [0.1, 0.44],
  reach: [0.36, 0.62],
  pull: [0.66, 0.9],
  lift: [0.94, 1.3],
  push: [1.34, 1.58],
  leave: [1.62, 1.86],
  together: [1.56, 1.84],
  flip: [1.9, 2.42],
  stamp: [2.26, 2.62],
  back: [2.76, 3.3],
} as const;
const HIT = JOB.stamp[1];
const END = JOB.back[1];
/** the lever goes down in this time, and comes back up by itself while the machine works (s; rad) */
const PULL = 0.4;
const DOWN = 1.42;
const REST = -0.2;
/** it runs backwards this much faster, from here on (what comes after it has only to fade) */
const REWIND = 3.4;
/** the comb's bar: in the amounts, and out of the way (m, across the page) */
const IN = 0.57;
const AWAY = 0.79;
/** the stamp's arm when it is swung out (rad) */
const OPEN = 2.0;
/** how each amount lies before it is put right: turned (rad), and off its place (m) */
const CROOKED = [
  [-0.058, -0.012, 0.01],
  [0.041, 0.004, -0.008],
  [-0.026, -0.022, 0.011],
  [0.062, 0.008, -0.005],
  [-0.036, -0.004, 0.006],
] as const;
/** it shows what the lever does after this long without a hand on it (s) */
const PATIENCE = 9;

/** paper is still paper when the light is behind it */
const SHEET = { light: ['#F4F1E8', '#FDFCF8'], dark: ['#4A463E', '#7F796C'], from: 0.52, to: -0.34, soft: 0.8, pale: 0.75, edge: 0.15 } satisfies Partial<InkOpts>;

const PAPER = /* glsl */ `
uniform sampler2D uFront;
uniform vec4 uType[5];
uniform vec4 uHead;
uniform vec3 uStrip;
// what stands in front of the page takes its light: the further out, the softer and the further off
float under(vec2 p, vec2 c, vec2 half_, float out_) {
  vec2 d = abs(p - c - vec2(0.42, -0.62) * out_) - half_;
  float s = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float soft_ = 0.006 + out_ * 0.42;
  return (1.0 - smoothstep(-soft_, soft_, s)) / (1.0 + out_ * 5.0);
}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  if (vFace < 0.3) return;
  hi *= texture2D(uFront, vMap).rgb;
  float c = cos(uStrip.z), s = sin(uStrip.z);
  vec2 p = mat2(c, s, -s, c) * at.xy + uStrip.xy;
  float k = 0.0;
  for (int i = 0; i < 5; i++) k = max(k, under(p, vec2(uType[i].x - uType[i].z * 0.5, uType[i].y), vec2(uType[i].z * 0.5, 0.05), uType[i].w));
  k = max(k, under(p, uHead.xy, vec2(0.052), uHead.z) * uHead.w);
  covered = 1.0 - 0.72 * k;
  hi *= 1.0 - 0.13 * k;
}
`;

export async function createKarbon(ctx: SceneContext): Promise<StageScene> {
  const s = new Karbon(ctx);
  await s.build();
  return s;
}

const V = new THREE.Vector3();

class Karbon extends Sculpture {
  private readonly type = Array.from({ length: 5 }, () => new THREE.Vector4());
  private readonly head = new THREE.Vector4();
  /** the strips and the amounts, and where each belongs */
  private strips: { o: THREE.Mesh; y: number; at: THREE.Vector3 }[] = [];
  private amounts: { o: THREE.Object3D; y: number; wide: number }[] = [];
  private mark!: THREE.Mesh;
  private pitch = 0.15;
  private right = 0.44;
  /** how far into its job the machine is, and which way it runs: 1, 0 or backwards */
  private s = 0;
  private runs: 1 | 0 | -1 = 0;
  /** how far the lever is down (0..1), by whom, and how much of it was there when a hand let go */
  private down = 0;
  private hand = false;
  private hovered = false;
  private glow = 0;
  /** the visitor has pulled it; seconds without anybody doing anything */
  private known = false;
  private idle = 0;
  /** the whole machine gives a little when the stamp comes down */
  private readonly jolt = new Spring(0, { frequency: 7, damping: 0.28 });

  async build() {
    const wood: Look = { as: 'oil', light: ['#E9CFA4', '#E9CFA4'], dark: ['#6B4A2B', '#7A5734'], second: ['#F3DFBC', '#F3DFBC'], along: 'x', span: [0.7, 0.3], strokes: 0.35, gloss: 0.16 };
    const ink: Look = { as: 'solid', tone: ['#26221D', '#26221D'], spec: 0.12 };
    const green: Look = { as: 'oil', light: ['#1F8A58', '#1A8252'], dark: ['#07351F', '#0B3F26'], along: 'x', span: [0.7, 0.3], strokes: 0.3, gloss: 0.2 };
    const cream: Look = { as: 'solid', tone: ['#FBF4E4', '#FBF4E4'], spec: 0.1 };
    const looks: Record<string, Look> = {
      board: { as: 'oil', light: ['#7A5138', '#8A5E42'], dark: ['#22140C', '#3A2417'], second: ['#8F6246', '#9C6E50'], along: 'y', span: [0.95, 0.4], strokes: 0.6, gloss: 0.12 },
      copy_0: { as: 'solid', tone: ['#CDC4AC', '#D9D0B8'], spec: 0 },
      copy_1: { as: 'solid', tone: ['#B9C2B8', '#C6CFC4'], spec: 0 },
      knob: { as: 'oil', light: ['#D9553B', '#D2502F'], dark: ['#4E130A', '#6B1C0E'], second: ['#E8745A', '#E26A4C'], along: 'y', span: [0.4, 0.3], strokes: 0.4, gloss: 0.45 },
      grip: { as: 'oil', light: ['#C89560', '#C08C57'], dark: ['#3B2414', '#5A3B22'], second: ['#DDB07C', '#D6A872'], along: 'z', span: [0.5, 0.25], strokes: 0.4, gloss: 0.3 },
      rubber: green,
    };
    for (let i = 0; i < 4; i++) {
      looks[`value_${i}`] = looks[`sort_${i}`] = wood;
      looks[`digits_${i}`] = looks[`face_${i}`] = ink;
      looks[`back_${i}`] = green;
      looks[`green_${i}`] = cream;
    }
    const fonts = await printFonts();
    const page = createPrint(PAGE.w, PAGE.h, this.ctx.compact() ? 1.1 : 1.5);
    page.draw((g) => drawInvoice(g, fonts));
    const support = createPrint(SUPPORT.w, SUPPORT.h, 0.8);
    support.draw((g) => drawSupport(g, fonts));
    const mark = createPrint(MARK.w, MARK.h, 1);
    mark.draw(drawMark);
    const kit = await Kit.load(this.ctx, 'karbon', looks, (k) => {
      k.all('strip').forEach((o) => {
        const { top, bottom } = o.userData as { top: number; bottom: number };
        crop(o, 0, 1, top, bottom);
        const at = new THREE.Vector3(o.position.x, o.position.y, 0);
        this.strips.push({ o, y: o.position.y, at });
        o.material = k.own(createPaperMaterial(page.texture, { ...SHEET, paint: PAPER }, { uType: { value: this.type }, uHead: { value: this.head }, uStrip: { value: at } }));
      });
      k.all('support').forEach((o, i) => {
        crop(o, (i * SUPPORT.each) / SUPPORT.w, ((i + 1) * SUPPORT.each) / SUPPORT.w, 0, SUPPORT.tall[i] / SUPPORT.h);
        o.material = k.own(createPaperMaterial(support.texture, SHEET));
      });
      // the mark the stamp leaves
      const decal = k.own(createPicture(mark.texture, { transparent: true, lit: 1 }));
      decal.depthWrite = false;
      this.mark = new THREE.Mesh(new THREE.PlaneGeometry(0.175, 0.175), decal);
      this.mark.name = 'mark';
      const foot = k.get('strip_6');
      this.mark.position.set(STAMP.x / PAGE.w - 0.5, 1.11 - STAMP.y / PAGE.w - foot.position.y, 0.0075);
      this.mark.raycast = () => {};
      foot.add(this.mark);
    });
    this.use(kit);
    const bed = kit.get('bed').userData as { pitch: number; right: number };
    this.pitch = bed.pitch;
    this.right = bed.right;
    for (let i = 0; i < 4; i++) this.amounts.push({ o: kit.get(`value_${i}`), y: kit.get(`value_${i}`).position.y, wide: 0.249 });
    const sum = kit.get('sum');
    this.amounts.push({ o: sum, y: sum.position.y, wide: 0.33 });
    for (let i = 0; i < 7; i++) kit.line(`strip_${i}`, 0.6);

    this.part(['lever', 'knob'], {
      cursor: 'grab',
      liftable: true,
      hover: (on) => (this.hovered = on),
      click: () => this.pull(),
      grab: (hand, p) => {
        if (this.runs || this.tasks.has('pull')) return null;
        this.hand = true;
        this.known = true;
        const from = this.down;
        const y0 = p.py;
        // (as far down as the knob goes on the window)
        const far = Math.max(60, innerHeight * 0.16);
        return {
          move: (_h, q) => {
            if (!this.hand) return;
            this.down = clamp01(from + (q.py - y0) / far);
            if (this.down > 0.93) this.let();
          },
          release: () => this.hand && this.let(),
        };
      },
    });
    this.part(['strip_1', 'strip_2', 'strip_3', 'strip_4', 'strip_5', 'comb', 'wheel', 'pinion', 'housing', ...[0, 1, 2, 3].flatMap((i) => [`value_${i}`, `sort_${i}`])], {
      cursor: 'pointer',
      hover: (on) => (this.hovered = on),
      click: () => this.pull(),
    });
    this.actions.push({ id: 'pull', label: 'Pull the lever', run: () => this.pull() });
    this.pose();
  }

  /** the lever comes down by itself, and the machine starts */
  private pull() {
    this.known = true;
    if (this.reduced) {
      this.runs = 0;
      this.s = this.s >= END ? 0 : END;
      this.tell();
      return this.pose();
    }
    if (this.runs || this.tasks.has('pull')) return;
    const from = this.down;
    this.tasks.run('pull', PULL * (1 - from) + 0.05, (u) => (this.down = lerp(from, 1, u * u * (2.2 - 1.2 * u))), () => this.start());
  }

  /** a hand lets go of it: far enough down it does its work, otherwise it springs back */
  private let() {
    this.hand = false;
    if (this.down > 0.6) this.pull();
    else {
      const from = this.down;
      this.tasks.run('spring', 0.42, (u) => (this.down = from * (1 - backOut(u, 1.2))));
    }
  }

  private start() {
    this.jolt.kick(0.5);
    this.idle = 0;
    if (this.s >= END) {
      // once more: first everything goes back to how it was read
      this.runs = -1;
      return;
    }
    this.runs = 1;
  }

  private tell() {
    this.ctx.say(this.s >= END ? 'Every amount is back in its own row. Desk lamps: $456. Total: $1,185, stamped as checked.' : 'The amounts stand one row too low. The total reads $114.');
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.runs = 0;
    this.hand = false;
    this.down = 0;
    this.idle = 0;
    this.known = false;
    this.jolt.snap(0);
    // whoever comes for the first time sees what is wrong; later, and without motion, the finished page
    this.s = mode === 'first' ? 0 : END;
    this.pose();
  }

  protected tick(dt: number) {
    const was = this.s;
    if (this.runs > 0) {
      this.s = Math.min(END, this.s + dt);
      if (was < HIT && this.s >= HIT) this.jolt.kick(-1.5);
      if (this.s >= END) {
        this.runs = 0;
        this.tell();
      }
      // the clockwork takes the lever back up
      if (!this.hand) this.down = Math.min(this.down, 1 - smooth(win(this.s, 0.35, 2.5)));
    } else if (this.runs < 0) {
      this.s = Math.max(0, Math.min(this.s, 2.5) - dt * REWIND);
      if (this.s <= 0) this.runs = 1;
    }
    if (this.here && !this.known && !this.runs && !this.reduced && dt) {
      this.idle += dt;
      // the lever stirs, and in the end it goes by itself
      if (this.idle > PATIENCE && !this.motion.held) this.pull();
      else if (!this.tasks.has('pull')) {
        const k = (this.idle - 2.4) % 3.4;
        this.down = this.idle > 2.4 && k < 0.9 ? 0.13 * Math.sin(Math.PI * clamp01(k / 0.9)) ** 2 * (1 - 0.4 * k) : 0;
      }
    }
    this.glow = toward(this.glow, this.hovered && !this.runs ? 1 : 0, 12, dt);
    this.jolt.step(dt);
    this.pose();
  }

  /** everything as it is at this moment of the job */
  private pose() {
    const { kit, s } = this;
    const { apart, reach, pull, lift, push, leave, together, flip, stamp, back } = JOB;
    kit.get('bed').rotation.x = -0.349 + this.jolt.value * 0.012;
    const lever = lerp(REST, DOWN, this.down) + this.glow * 0.05;
    kit.get('lever').rotation.x = lever;

    // the strips of the page come apart, and close again round the right amounts
    const open = easeOut(win(s, ...apart)) * (1 - inOut(win(s, ...together)));
    const clap = s > together[1] ? Math.exp(-(s - together[1]) * 13) * Math.sin((s - together[1]) * 34) * 0.5 : 0;
    this.strips.forEach(({ o, y, at }, i) => {
      const k = open * (1 + 0.1 * Math.sin(s * 9 + i));
      const side = i % 2 ? 1 : -1;
      o.position.set(side * 0.017 * k, y + (3 - i) * (0.0135 * k + 0.002 * clap), (0.012 + 0.022 * (i % 2)) * k);
      o.rotation.z = side * 0.009 * k;
      at.set(o.position.x, o.position.y, o.rotation.z);
    });

    // the comb: in, out with everything it holds, one row up, in again, and away without them
    const held = smooth(win(s, reach[1] - 0.12, reach[1]));
    const x = s < pull[0] ? lerp(AWAY, IN, inOut(win(s, ...reach))) : s < push[0] ? lerp(IN, AWAY, inOut(win(s, ...pull))) : s < leave[0] ? lerp(AWAY, IN, smooth(win(s, ...push))) : lerp(IN, AWAY, inOut(win(s, ...leave)));
    const l = win(s, ...lift);
    const up = l < 1 ? backOut(inOut(l) * 0.25 + smooth(l) * 0.75, 0.5) : 1;
    const row = (up - 1) * this.pitch;
    const comb = kit.get('comb');
    comb.position.set(x, row, 0.05 + 0.02 * open);
    kit.get('carriage').position.y = row;
    const turned = (row + this.pitch) / 0.05;
    kit.get('pinion').rotation.z = turned + 0.1;
    kit.get('wheel').rotation.z = -(turned * 10) / 23;

    const taken = s > reach[1] && s < leave[0];
    this.amounts.forEach(({ o, y, wide }, i) => {
      const [a, dx, dy] = CROOKED[i];
      const k = 1 - held;
      const off = taken ? x - IN : 0;
      o.position.set(this.right + off + dx * k, y + (s >= push[1] ? 0 : row) + dy * k, 0.036 + 0.02 * open);
      o.rotation.z = a * k;
      this.type[i].set(o.position.x, o.position.y, wide, 0.012 + 0.02 * open);
    });

    // the total turns over, one figure after another, and is green
    for (let j = 0; j < 4; j++) {
      const from = flip[0] + j * 0.085;
      const u = win(s, from, from + (flip[1] - flip[0] - 0.255));
      const o = kit.get(`sort_${j}`);
      o.rotation.x = Math.PI * (u < 1 ? inOut(u) : 1 + 0.06 * Math.exp(-(s - from - 0.265) * 16) * Math.sin((s - from - 0.265) * 40));
      o.position.z = 0.034 * Math.sin(Math.PI * u);
    }

    // the stamp swings in, bites, and swings out again
    const come = win(s, ...stamp);
    const gone = inOut(win(s, ...back));
    const swing = OPEN * (1 - easeIn(come) * 0.35 - smooth(come) * 0.65 + gone);
    const arm = kit.get('stamp');
    arm.rotation.y = -swing;
    const press = smooth(win(s, HIT - 0.06, HIT)) * (1 - smooth(win(s, back[0] - 0.1, back[0])));
    arm.position.z = 0.085 - 0.033 * press;
    // where its head is over the page
    const reachOut = 0.36;
    this.head.set(-0.6 + reachOut * Math.cos(swing), 0.085, Math.max(0.004, reachOut * Math.sin(swing) + 0.03 * (1 - press)), swing < 1.5 ? 1 : 0);
    const mark = (this.mark.material as THREE.ShaderMaterial).uniforms.uFade;
    mark.value = s >= HIT ? 1 : this.runs < 0 ? Math.max(0, mark.value - 0.12) : 0;
    this.mark.visible = mark.value > 0.01;
  }

  shadows(pen: ShadowPen) {
    pen(0.02, -0.07, 0.84, 0.44, 0, 0.62);
    for (const x of [-0.775, 0.815]) pen(x, -0.07, 0.05, 0.5, 0, 0.9, 1);
    pen(-1.135, 0.05, 0.21, 0.19, 0, 0.9, 1);
    const knob = this.kit.get('knob').getWorldPosition(V);
    this.art.worldToLocal(knob);
    pen(knob.x, knob.z, 0.09, 0.09, 0, 0.3 * clamp01(1.3 - knob.y));
  }
}

/** a sheet shows only this part of the picture: from the left, from the top (0..1) */
function crop(m: THREE.Mesh, left: number, right: number, top: number, bottom: number) {
  // (scenes share what they are made of)
  m.geometry = m.geometry.clone();
  const uv = m.geometry.getAttribute('uv');
  const own = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) {
    own[i * 2] = lerp(left, right, uv.getX(i));
    own[i * 2 + 1] = 1 - lerp(top, bottom, 1 - uv.getY(i));
  }
  m.geometry.setAttribute('uv', new THREE.BufferAttribute(own, 2));
}
