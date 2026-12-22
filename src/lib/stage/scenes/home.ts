import * as THREE from 'three';
import { Kit, Sculpture, appear, toward } from './kit';
import { createBroth, createDrink, DRINK_ICE, type Broth, type Drink } from '../stipple/glass';
import { createPicture, createPrint, printFonts } from '../stipple/picture';
import { Stream, Twister } from '../stipple/fx';
import { Spring } from '../../motion/spring';
import { backOut, clamp01, easeIn, easeOut, inOut, lerp, smooth, win } from './motion';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * The homepage: an iced matcha in the making.
 *
 * The station puts itself together, the whisk gets going, the bowl pours over
 * milk and ice, and then it all stays to be played with. Whisking builds up:
 * each click adds speed, the tea draws itself into a whirlpool, and somebody
 * who keeps at it gets matcha on the lettering.
 */

const GLASS = new THREE.Vector3(0.33, 0.112, -0.24);
const GS = 1.09;
const B = 1.56;
/** the bowl is modelled larger than it stands */
const BOWL_SCALE = 0.92;
const MILK = 0.5;
const FULL = 0.79;
const FLOOR = 0.092;
/** the whole station against its model */
const SIZE = 1.13;
/** the fastest the whisk goes round (rad/s) */
const FAST = 27;

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();
const M = new THREE.Matrix4();
const E = new THREE.Euler();

const boreAt = (y: number) => 0.247 + (y - 0.115) * 0.0503;

interface Cube {
  mesh: THREE.Mesh;
  half: THREE.Vector3;
  /** where it floats, how deep, and where it lies in an empty glass */
  x: number;
  z: number;
  deep: number;
  lie: number;
  y: number;
  vy: number;
  turn: THREE.Vector3;
  spin: THREE.Vector3;
  base: THREE.Euler;
  /** not in the glass yet */
  out: boolean;
}

export async function createHome(ctx: SceneContext): Promise<StageScene> {
  const s = new Home(ctx, 700);
  await s.build();
  return s;
}

class Home extends Sculpture {
  private glassKit!: Kit;
  private readonly glass = new THREE.Group();
  private drink!: Drink;
  private broth!: Broth;
  private readonly cubes: Cube[] = [];
  private readonly pour = new Stream({ width: 0.013, accent: 'matcha', seed: 12, local: true });
  private readonly twister = new Twister({ high: 0.62, foot: 0.13, top: 0.36, accent: 'matcha' });
  private readonly home = new Map<string, THREE.Vector3>();
  private readonly lip = new THREE.Vector3();

  // the whisk
  private speed = 0;
  private wanted = 0;
  private angle = 0;
  private swirl = 0;
  /** 0 leaning in the bowl, 1 upright and working, 2 out of the way above it */
  private readonly stand = new Spring(0, { frequency: 2.6, damping: 0.72 });
  private clicks = 0;
  private lastClick = -10;
  private splashed = -10;

  // the drink
  private level = FULL;
  private readonly leanX = new Spring(0, { frequency: 1.9, damping: 0.13 });
  private readonly leanZ = new Spring(0, { frequency: 2.05, damping: 0.13 });
  private readonly tipX = new Spring(0, { frequency: 3.1, damping: 0.16 });
  private readonly tipZ = new Spring(0, { frequency: 2.8, damping: 0.16 });
  private readonly bowlTip = new Spring(0, { frequency: 3.4, damping: 0.2 });
  /** tea in the bowl: 1 full; and dry powder still on top of it */
  private tea = 1;
  private heap = 0;
  private pouring = 0;

  // the spoon and the tin
  private readonly spoonAt = new THREE.Vector3();
  private readonly spoonTo = new THREE.Vector3();
  private readonly spoonV = new THREE.Vector3();
  private spoonTilt = 0;
  private loaded = 1;
  private held = false;
  private tin = 0;
  private nextIdle = 9;
  private staged = 1;

  async build() {
    const [kit, glassKit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'station', { tray: { albedo: 0.5, k: 1.15 } }),
      Kit.load(this.ctx, 'glass'),
      printFonts(),
    ]);
    this.use(kit);
    this.glassKit = glassKit;
    this.dots.push(...glassKit.dots);
    const g = this.glass;
    g.position.copy(GLASS);
    g.scale.setScalar(GS);
    g.add(glassKit.root);
    this.art.add(g, this.pour.points, this.twister.points);
    this.art.scale.setScalar(SIZE);
    glassKit.get('straw').visible = false;

    const tray = kit.get('tray');
    tray.position.y = -0.058;
    for (const n of ['bowl', 'whisk', 'tin', 'spoon']) {
      const o = kit.get(n);
      if (n !== 'whisk') o.position.y -= 0.058;
      this.home.set(n, o.position.clone());
    }
    const bowl = kit.get('bowl');
    bowl.scale.setScalar(BOWL_SCALE);
    const lip = bowl.userData.lip as number[];
    this.lip.set(lip[0], lip[1], lip[2]).multiplyScalar(BOWL_SCALE);
    this.spoonAt.copy(this.home.get('spoon')!);
    this.spoonTo.copy(this.spoonAt);

    this.drink = createDrink(glassKit.get('drink'), glassKit.get('surface'));
    this.drink.body.userData.pass = true;
    for (const m of [this.drink.body, this.drink.surface]) glassKit.own(m.material as THREE.ShaderMaterial);
    this.broth = createBroth(kit.get('broth'));
    kit.own(this.broth.mesh.material as THREE.ShaderMaterial);
    this.broth.u.uSpan.value = 0.2305 * B;

    // the cubes: how they float and how they lie
    const at: [number, number, number, number][] = [
      [0.11, 0.05, 0.028, 0],
      [-0.1, 0.075, 0.045, 0],
      [0.0, -0.12, 0.04, 0],
      [0.045, 0.02, 0.2, 1],
      [-0.075, -0.02, 0.235, 1],
    ];
    glassKit.all('ice').forEach((mesh, i) => {
      const half = new THREE.Vector3(...(mesh.userData.half as [number, number, number]));
      const [x, z, deep, up] = at[i];
      this.cubes.push({
        mesh,
        half,
        x,
        z,
        deep,
        lie: FLOOR + half.y + 0.004 + up * 0.165,
        y: 0,
        vy: 0,
        turn: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        base: new THREE.Euler(0.12 * Math.sin(i * 2.3), i * 1.3 + 0.4, 0.13 * Math.cos(i * 1.7)),
        out: false,
      });
      this.drink.u.uIceHalf.value[i].copy(half);
    });
    for (let i = this.cubes.length; i < DRINK_ICE; i++) this.drink.u.uIceHalf.value[i].set(0, 0, 0);

    this.prints(fonts);
    this.handles();
    this.settle();
    this.tick(0, this.motion);
  }

  /** the label round the tin, and what somebody stuck on the back of the glass */
  private prints(fonts: Awaited<ReturnType<typeof printFonts>>) {
    const label = createPrint(740, 170, 2);
    label.draw((g, w, h) => {
      g.fillStyle = '#F3F1E7';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#5E8F3E';
      g.fillRect(0, h - 34, w, 34);
      g.fillRect(0, 0, w, 7);
      g.fillStyle = '#1B1F1C';
      g.textAlign = 'center';
      g.font = fonts.sans(800, 58);
      g.fillText('MATCHA', w / 2, 88);
      g.font = fonts.mono(400, 17);
      g.fillText('stone ground, 30 g', w / 2, 118);
      g.fillStyle = '#F3F1E7';
      g.font = fonts.mono(600, 15);
      g.fillText('keep closed', w / 2, h - 12);
      // a leaf either side
      for (const s of [-1, 1]) {
        g.save();
        g.translate(w / 2 + s * 178, 72);
        g.rotate(s * 0.5);
        g.fillStyle = '#5E8F3E';
        g.beginPath();
        g.moveTo(0, -34);
        g.quadraticCurveTo(24, -6, 0, 34);
        g.quadraticCurveTo(-24, -6, 0, -34);
        g.fill();
        g.strokeStyle = '#F3F1E7';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(0, -20);
        g.lineTo(0, 40);
        g.stroke();
        g.restore();
      }
    });
    this.kit.get('label').material = this.kit.own(createPicture(label.texture, { lit: 0.7 }));
    const note = createPrint(300, 200, 2);
    note.draw((g, w, h) => {
      g.fillStyle = '#FBFAF4';
      g.beginPath();
      g.roundRect(0, 0, w, h, 26);
      g.fill();
      g.strokeStyle = '#26D980';
      g.lineWidth = 7;
      g.beginPath();
      g.roundRect(14, 14, w - 28, h - 28, 16);
      g.stroke();
      g.fillStyle = '#15191A';
      g.textAlign = 'center';
      g.font = fonts.sans(800, 34);
      g.fillText('PLEASE DO NOT', w / 2, 84);
      g.fillText('TAP THE GLASS', w / 2, 124);
      g.font = fonts.mono(400, 18);
      g.fillText('it encourages the ice', w / 2, 158);
    });
    this.glassKit.get('sticker').material = this.glassKit.own(createPicture(note.texture, { lit: 0.6, back: '#E9E8E0', transparent: true }));
  }

  private handles() {
    const kit = this.kit;
    const stir = () => this.stir();
    this.part('hit_whisk', { hint: 'Whisk', tint: ['whisk'], click: stir });
    // while the whisk is going, the bowl is part of it
    const busy = () => this.wanted > 3.5 && !this.pouring;
    this.part('hit_bowl', { hint: () => (busy() ? 'Faster' : 'Pour'), click: () => (busy() ? this.stir() : this.serve()) });
    this.part('hit_tin', { hint: 'Matcha', tint: ['lid'], click: () => this.dust() });
    this.part('hit_spoon', {
      hint: () => (this.held ? '' : 'Pick up'),
      cursor: 'grab',
      liftable: true,
      tint: ['spoon'],
      click: () => this.flip(),
      grab: (hand) => {
        this.held = true;
        const off = V.copy(this.spoonAt).sub(hand.at).clone();
        return {
          move: (h) => {
            this.spoonTo.copy(h.at).add(off);
            this.spoonTo.y = Math.max(0.16, Math.min(1.5, this.spoonTo.y));
            this.spoonTo.x = Math.max(-1.15, Math.min(1.1, this.spoonTo.x));
            // it stays in front of the bowl and the glass unless it is above them
            this.spoonTo.z = lerp(0.42, 0.08, smooth(clamp01((this.spoonTo.y - 0.32) / 0.3)));
          },
          release: () => this.letGo(),
        };
      },
    });
    const stand = this.glassKit.get('stand');
    this.parts.push({ meshes: [stand], hint: 'Do not tap', click: (at) => this.tap(at) });
    this.actions.push(
      { id: 'whisk', label: 'Whisk the matcha', run: stir },
      { id: 'pour', label: 'Pour the bowl', run: () => this.serve() },
      { id: 'tap', label: 'Tap the glass', run: () => this.tap(null) },
    );
    void kit;
  }

  // -------------------------------------------------------------------------
  // what the visitor can do
  // -------------------------------------------------------------------------

  /** one more go of the whisk: every click adds speed, and it runs down by itself */
  private stir(by = 1) {
    if (this.pouring) return;
    this.tasks.stop('auto');
    const quick = this.now - this.lastClick < 1.4;
    this.clicks = quick ? this.clicks + by : by;
    this.lastClick = this.now;
    this.wanted = Math.min(FAST, Math.max(this.wanted, 9) + (quick ? 4.6 : 2) * by);
    this.nextIdle = 9;
    const spills = this.clicks >= 6 && this.wanted > FAST * 0.85 && this.now - this.splashed > 1.6;
    if (spills && !this.tasks.has('burst')) this.tasks.after('burst', 0.5, () => this.burst());
    this.ctx.say(spills ? 'Matcha splashes onto the letters.' : 'The whisk speeds up.');
  }

  /** too fast: the tea leaves the bowl */
  private burst() {
    this.splashed = this.now;
    this.wanted = 10;
    this.clicks = 0;
    this.tea = Math.max(0.45, this.tea - 0.3);
    const b = this.home.get('bowl')!;
    for (let i = 0; i < 150; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 0.5 + Math.random() * 1.5;
      const forward = Math.random() < 0.6;
      this.fx.spawn({
        x: b.x + Math.cos(a) * 0.3,
        y: b.y + 0.36,
        z: b.z + Math.sin(a) * 0.3,
        vx: forward ? (Math.random() - 0.4) * 2 : Math.cos(a) * out,
        vy: 1.5 + Math.random() * 1.5,
        vz: forward ? 1.1 + Math.random() * 1.2 : Math.sin(a) * out,
        life: 1.5,
        size: 1.1 + Math.random() * 2.3,
        accent: 'matcha',
        g: 1.5,
        drag: 0.35,
        floor: 0.02,
      });
    }
    this.bowlTip.kick(3.2);
    this.ctx.kick(0.6);
    this.tasks.after('stain', 0.42, () => this.ctx.splash(V.set(b.x + 0.1, 0.3, 1.45), 0.75, 1));
  }

  /** the bowl over the glass and back */
  private serve() {
    if (this.pouring) return;
    this.tasks.stop('auto');
    this.nextIdle = 9;
    this.wanted = 0;
    this.pouring = 1e-3;
    const from = this.level;
    const full = from > 0.7;
    const u = this.drink.u;
    const base = this.tea;
    this.ctx.say('The bowl pours matcha into the glass.');
    this.tasks.run(
      'pour',
      2.65,
      (_k, t) => {
        this.pouring = t;
        const flow = inOut(win(t, 0.92, 1.72));
        // a full glass is drunk down a little first
        const drunk = full ? smooth(win(t, 0.05, 0.75)) : 0;
        const low = full ? lerp(from, 0.56, drunk) : from;
        this.level = lerp(low, FULL, flow);
        if (full) u.uMix.value = lerp(1, 0.55, drunk) + 0.45 * smooth(win(t, 1.3, 2.6));
        else u.uMix.value = smooth(win(t, 1.1, 2.6));
        u.uPlume.value = 0.6 * easeOut(win(t, 0.95, 1.5)) * (1 - smooth(win(t, 1.8, 2.6)));
        u.uSpread.value = full ? 1 : easeOut(win(t, 1.0, 1.75));
        this.tea = lerp(base, Math.max(0.5, base - 0.42), flow);
      },
      () => {
        this.pouring = 0;
        this.pour.set(0, 0, 0);
      },
    );
  }

  /** a tap on the glass: rings on the drink, and the ice jumps */
  private tap(at: THREE.Vector3 | null) {
    this.nextIdle = 9;
    const side = at ? Math.sign(at.x - GLASS.x) || 1 : 1;
    this.tipZ.kick(-side * 0.9);
    this.leanX.kick(side * 3.4);
    this.leanZ.kick(1.4);
    this.hop(1.05);
    this.drink.u.uRipple.value.set(side * 0.1, 0.05, this.now, 1.5);
    this.droplets(10, 0.5);
    this.ctx.say('The ice bounces.');
  }

  private hop(k: number) {
    for (const [i, c] of this.cubes.entries()) {
      if (c.out) continue;
      c.vy += k * (0.62 + 0.5 * Math.random()) * (i < 3 ? 1 : 0.5);
      c.spin.set((Math.random() - 0.5) * 7 * k, (Math.random() - 0.5) * 9 * k, (Math.random() - 0.5) * 7 * k);
    }
  }

  private droplets(n: number, k: number, x = 0, z = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      V.set(x + Math.cos(a) * 0.08, this.level + 0.01, z + Math.sin(a) * 0.08).applyMatrix4(this.glass.matrix);
      this.fx.spawn({ x: V.x, y: V.y, z: V.z, vx: Math.cos(a) * 0.35 * k, vy: (1 + Math.random()) * k, vz: Math.sin(a) * 0.35 * k, life: 0.8, size: 1 + Math.random(), accent: 'matcha', g: 1.2, drag: 0.4, floor: V.y - 0.02 });
    }
  }

  /** the tin hops open and lets some powder go */
  private dust() {
    if (this.tasks.has('tin')) return;
    this.nextIdle = 9;
    const b = this.home.get('bowl')!;
    const t0 = this.home.get('tin')!;
    this.ctx.say('Matcha powder drifts into the bowl.');
    this.tasks.run(
      'tin',
      1.5,
      (_u, t, dt) => {
        this.tin = easeOut(win(t, 0, 0.22)) * (1 - inOut(win(t, 0.95, 1.4)));
        if (t > 0.12 && t < 0.62)
          for (let i = 0; i < dt * 620; i++) {
            const f = 0.55 + Math.random() * 0.25;
            const toBowl = Math.random() < 0.7;
            const dx = b.x - t0.x + (Math.random() - 0.5) * 0.34;
            this.fx.spawn({
              x: t0.x + (Math.random() - 0.5) * 0.18,
              y: t0.y + 0.3,
              z: t0.z + (Math.random() - 0.5) * 0.12,
              vx: toBowl ? dx * 1.05 : (Math.random() - 0.5) * 0.7,
              vy: 1.5 + f,
              vz: toBowl ? (b.z - t0.z) * 1.05 + (Math.random() - 0.5) * 0.24 : (Math.random() - 0.5) * 0.5,
              life: 1.55,
              size: 1 + Math.random() * 1.3,
              accent: 'matcha',
              g: 1,
              drag: 0.2,
              floor: toBowl ? b.y + 0.3 : 0.05,
            });
          }
        if (t > 0.85) this.heap = Math.max(this.heap, 0.6 * smooth(win(t, 0.85, 1.25)));
      },
      () => (this.tin = 0),
    );
  }

  /** the spoon turns over in the air */
  private flip() {
    if (this.held || this.tasks.has('flip')) return;
    this.tasks.run('flip', 0.75, () => {});
    this.tasks.after('spill', 0.22, () => this.spill(22));
  }

  private spill(n: number) {
    const tip = this.kit.get('scoop');
    tip.updateWorldMatrix(true, false);
    V.setFromMatrixPosition(tip.matrixWorld);
    this.art.worldToLocal(V);
    const b = this.home.get('bowl')!;
    const over = Math.hypot(V.x - b.x, V.z - b.z) < 0.34;
    for (let i = 0; i < n; i++)
      this.fx.spawn({ x: V.x + (Math.random() - 0.5) * 0.1, y: V.y, z: V.z + (Math.random() - 0.5) * 0.1, vx: (Math.random() - 0.5) * 0.3, vy: -0.1 - Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.3, life: 1.2, size: 0.7 + Math.random() * 0.8, accent: 'matcha', g: 1, drag: 1.1, floor: over ? b.y + 0.28 : 0.06 });
    if (over) this.heap = Math.min(1, this.heap + 0.5);
  }

  private letGo() {
    this.held = false;
    const b = this.home.get('bowl')!;
    const over = Math.hypot(this.spoonAt.x - 0.08 - b.x, 0) < 0.4 && this.spoonAt.y > 0.45;
    const back = () => this.spoonTo.copy(this.home.get('spoon')!);
    if (over && this.loaded > 0.2) {
      // over the bowl it empties itself before it goes back
      this.tasks.run(
        'empty',
        0.7,
        (u, _t, dt) => {
          this.spoonTilt = Math.sin(Math.min(1, u * 1.35) * Math.PI) * 1.5;
          if (u > 0.25 && u < 0.75) this.spill(Math.ceil(dt * 260));
          this.loaded = 1 - smooth(win(u, 0.25, 0.75));
        },
        () => {
          this.spoonTilt = 0;
          back();
          this.tasks.run('refill', 0.5, (u) => (this.loaded = u), undefined, 1.1);
        },
      );
    } else back();
  }

  // -------------------------------------------------------------------------
  // the story
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    if (mode === 'still') {
      this.settle();
      return;
    }
    if (mode === 'again') {
      this.nextIdle = 1.1;
      return;
    }
    // milk and ice wait in the glass, powder in the bowl
    const u = this.drink.u;
    this.level = MILK;
    u.uMix.value = 0;
    u.uSpread.value = 0;
    u.uPlume.value = 0;
    u.uTea.value = 0;
    this.heap = 1;
    this.tea = 0.72;
    const arriving = mode === 'intro';
    if (arriving) {
      this.staged = 0;
      this.tasks.run('stage', 0.95, (_u, t) => (this.staged = t / 0.95), () => (this.staged = 1));
      for (const c of this.cubes) c.out = true;
      this.cubes.forEach((c, i) => this.tasks.after(`ice${i}`, 0.62 + i * 0.13, () => this.dropIce(c)));
    }
    const t = arriving ? 1.05 : 0.3;
    this.tasks.run('auto', 6, (_u, s, dt) => {
      if (s < 1.75) {
        // slowly at first
        this.wanted = lerp(8, 23, smooth(win(s, 0, 1.3)));
        this.heap = 1 - smooth(win(s, 0.2, 1.1));
        this.tea = lerp(0.72, 1, smooth(win(s, 0.25, 1.5)));
      } else if (s - dt < 1.75) this.serve();
    }, undefined, t);
  }

  /** finished and full */
  private settle() {
    const u = this.drink.u;
    this.level = FULL;
    u.uMix.value = 1;
    u.uSpread.value = 1;
    u.uPlume.value = 0;
    this.heap = 0;
    this.tea = 1;
    this.staged = 1;
    this.wanted = this.speed = 0;
    this.tasks.clear();
    this.pouring = 0;
    this.pour.set(0, 0, 0);
    for (const c of this.cubes) {
      c.out = false;
      c.y = this.rest(c);
      c.vy = 0;
    }
  }

  leave() {
    super.leave();
    this.held = false;
    this.settle();
    this.spoonTo.copy(this.home.get('spoon')!);
  }

  private dropIce(c: Cube) {
    c.out = false;
    c.y = 1.5;
    c.vy = -0.6;
    c.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 10);
  }

  private rest(c: Cube) {
    return Math.max(c.lie, this.level - c.deep + c.half.y * 0.55);
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  /** the camera steps back while the bowl is over the glass */
  view() {
    return { top: 1.56 + 0.3 * this.over, el: 13 - 1.5 * this.over };
  }
  private over = 0;

  assemble(k: number) {
    super.assemble(k);
    this.glassKit?.assemble(k);
  }

  protected tick(dt: number, m: Motion) {
    const real = Math.max(dt, 0);
    if (this.here && dt > 0 && !this.reduced) {
      this.nextIdle -= dt;
      if (this.nextIdle <= 0 && this.tasks.idle && !this.held) {
        this.nextIdle = 8 + Math.random() * 5;
        if (Math.random() < 0.55) this.stirIdle();
        else this.hop(0.45);
      }
    }
    this.moveDrink(real, m);
    this.moveBowl(real);
    this.moveWhisk(real);
    this.moveSpoon(real, m);
    this.moveTin();
    this.stageParts();
  }

  private stirIdle() {
    this.wanted = 9;
  }

  private moveDrink(dt: number, m: Motion) {
    const u = this.drink.u;
    // it leans away from the way it is pushed, and round the outside when it turns
    this.leanX.target = THREE.MathUtils.clamp(-m.ax * 0.018, -0.34, 0.34);
    this.leanZ.target = THREE.MathUtils.clamp(-m.az * 0.018 + m.yawV * 0.012, -0.34, 0.34);
    for (const s of [this.leanX, this.leanZ, this.tipX, this.tipZ, this.bowlTip]) s.step(dt);
    u.uLean.value.set(this.leanX.value, this.leanZ.value);
    u.uLevel.value = this.level;
    u.uFlow.value += dt * (0.5 + Math.abs(m.yawV) * 0.25);
    const g = this.glass;
    g.rotation.set(this.tipX.value * 0.05, 0, this.tipZ.value * 0.05);
    g.updateMatrix();
    g.updateWorldMatrix(true, false);
    M.copy(g.matrixWorld).invert();
    u.uEye.value.copy(this.ctx.camera.position).applyMatrix4(M);
    this.drink.surface.visible = this.level > 0.11;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (const [i, c] of this.cubes.entries()) {
      const want = this.rest(c);
      const lean = this.leanX.value * c.x + this.leanZ.value * c.z;
      const top = this.level + lean;
      for (let s = 0; s < steps; s++) {
        // under water it is pushed up to where it floats; above, it falls
        const wet = c.y - c.half.y < top;
        const a = wet ? -150 * (c.y - want - lean) - 9 * c.vy : -7.5;
        const was = c.vy;
        c.vy += a * h;
        c.y += c.vy * h;
        if (c.y < c.lie) {
          c.y = c.lie;
          c.vy = Math.abs(was) * 0.36;
        }
        if (wet && was < -0.75 && this.now - u.uRipple.value.z > 0.12) {
          u.uRipple.value.set(c.x, c.z, this.now, Math.min(1.6, -was * 0.7));
          this.tipZ.kick(c.x > 0 ? -0.35 : 0.35);
          this.leanX.kick((c.x > 0 ? 1 : -1) * 1.1);
          this.droplets(4, 0.45, c.x, c.z);
        }
        c.y = Math.min(c.y, 1.6);
      }
      c.spin.multiplyScalar(Math.exp(-dt * 3.2));
      c.turn.addScaledVector(c.spin, dt);
      c.turn.multiplyScalar(Math.exp(-dt * 1.1));
      const t = this.reduced ? 0 : this.t;
      const s = this.level;
      const keep = Math.min(1, (boreAt(Math.max(0.12, Math.min(0.94, c.y))) - 0.012 - Math.max(c.half.x, c.half.z) * 1.12) / Math.max(1e-3, Math.hypot(c.x, c.z)));
      c.mesh.position.set(c.x * Math.min(1, keep) + this.leanX.value * 0.05, c.y + Math.sin(t * 1.2 + i * 1.7) * 0.0035, c.z * Math.min(1, keep) + this.leanZ.value * 0.05);
      E.set(c.base.x + c.turn.x + this.leanZ.value * 0.8, c.base.y + c.turn.y + t * 0.03 * (i % 2 ? 1 : -1) + (s - FULL) * (i - 2), c.base.z + c.turn.z - this.leanX.value * 0.8);
      c.mesh.rotation.copy(E);
      c.mesh.visible = !c.out && c.mesh.position.y < 1.55;
      c.mesh.updateMatrix();
      u.uIceAt.value[i].copy(c.mesh.matrix).invert();
      u.uIceHalf.value[i].copy(c.half);
      if (c.out) u.uIceHalf.value[i].set(0, 0, 0);
    }
  }

  private moveBowl(dt: number) {
    const bowl = this.kit.get('bowl');
    const p0 = this.home.get('bowl')!;
    const t = this.pouring;
    // the lip comes to just inside the glass's rim, and the bowl tips round it
    const over = inOut(win(t, 0.12, 0.85)) * (1 - inOut(win(t, 1.9, 2.6)));
    const tilt = -(inOut(win(t, 0.5, 1.1)) * 0.74 + 0.16 * smooth(win(t, 1.1, 1.7))) * (1 - inOut(win(t, 1.72, 2.25)));
    this.over = smooth(win(t, 0.05, 0.6)) * (1 - smooth(win(t, 1.95, 2.6)));
    Q.setFromEuler(E.set(0, 0, tilt));
    const target = W.set(GLASS.x - 0.17, GLASS.y + 0.99 * GS, GLASS.z + 0.03);
    V.copy(this.lip).applyQuaternion(Q);
    target.sub(V);
    bowl.position.copy(p0).lerp(target, over);
    bowl.position.y += Math.sin(over * Math.PI) * 0.1 + Math.abs(this.bowlTip.value) * 0.008;
    bowl.quaternion.copy(Q);
    Q.setFromEuler(E.set(this.bowlTip.value * 0.04, 0, this.bowlTip.value * 0.055 + Math.sin(this.angle) * 0.012 * (this.speed / FAST)));
    bowl.quaternion.multiply(Q);

    const u = this.broth.u;
    const k = this.speed / FAST;
    u.uFunnel.value = toward(u.uFunnel.value, k * k * 0.95, 5, dt);
    u.uFroth.value = toward(u.uFroth.value, 0.55 + 0.45 * k + (this.heap > 0.4 ? -0.3 : 0), 2, dt);
    u.uSwirl.value = this.swirl;
    u.uLean.value.set(0, this.bowlTip.value * 0.03);
    const y = lerp(0.09, 0.226, this.tea);
    const inside = y > 0.18 ? lerp(0.23, 0.235, (y - 0.18) / 0.055) : y > 0.125 ? lerp(0.213, 0.23, (y - 0.125) / 0.055) : lerp(0.165, 0.213, (y - 0.075) / 0.05);
    // tipped, the tea stays level while the bowl goes round it: a bowl is near enough half a ball,
    // so what reaches the lip is a chord of a circle
    const R = 0.236 * B;
    const s = Math.sin(-tilt);
    const c = Math.cos(tilt);
    const brim = smooth(win(-tilt, 0.12, 0.6));
    u.uSpan.value = lerp(inside * B, R * c * 0.985, brim);
    this.broth.mesh.position.set(R * s * s * brim, lerp(y * B, 0.25 * B - R * s * c, brim), 0);
    this.broth.mesh.rotation.z = -tilt;
    // and out of the whirlpool a whirlwind
    const wind = clamp01((k - 0.3) / 0.6);
    const p = this.twister.points.position;
    p.copy(p0);
    p.y += y * B * BOWL_SCALE - 0.03;
    this.twister.set(this.pouring ? 0 : wind * (this.reduced ? 0.4 : 1), this.angle * 0.55);
    const heap = this.kit.get('heap');
    heap.visible = this.heap > 0.02;
    if (heap.visible) {
      const s = 0.55 + 0.55 * this.heap;
      heap.scale.set(s, this.heap * 0.9, s);
      heap.position.y = y * B - 0.008;
      heap.rotation.y = -this.swirl * 0.4;
    }

    // the stream
    if (t > 0.86 && t < 2.05) {
      bowl.updateMatrix();
      V.copy(this.lip).divideScalar(BOWL_SCALE).applyMatrix4(bowl.matrix);
      const land = W.set(-0.06, this.level, 0.02).applyMatrix4(this.glass.matrix);
      this.pour.aim(V, new THREE.Vector3(0.7, -0.35, 0).normalize(), land);
      this.pour.set(easeOut(win(t, 0.9, 1.06)), easeIn(win(t, 1.66, 1.95)), this.t * 1.7);
      this.drink.u.uImpact.value.set(-0.06, 0.02);
      if (this.now - this.drink.u.uRipple.value.z > 0.5) this.drink.u.uRipple.value.set(-0.06, 0.02, this.now, 0.5);
    } else this.pour.set(0, 0, 0);
  }

  private moveWhisk(dt: number) {
    const whisk = this.kit.get('whisk');
    const bowl = this.home.get('bowl')!;
    // it runs down by itself
    if (!this.tasks.has('auto')) this.wanted *= Math.exp(-dt * 0.62);
    if (this.wanted < 2.2 && !this.tasks.has('auto')) this.wanted = 0;
    this.speed = toward(this.speed, this.wanted, this.wanted > this.speed ? 5 : 2.4, dt);
    this.angle += this.speed * dt;
    this.swirl += this.speed * 0.42 * dt;
    if (this.speed > 7 && this.heap > 0 && dt > 0) this.heap = Math.max(0, this.heap - dt * 0.7);
    if (this.speed > 7 && dt > 0) this.tea = Math.min(1, this.tea + dt * 0.12);
    const away = this.pouring > 0 && this.pouring < 2.3;
    this.stand.target = away ? 2 : this.speed > 1.2 ? 1 : 0;
    this.stand.step(dt);
    const s = this.stand.value;
    const up = clamp01(s);
    const out = clamp01(s - 1);
    const k = this.speed / FAST;
    // leaning on the rim, or going round in the tea
    const r = lerp(0.055, 0.125, k);
    const a = this.angle;
    const x = lerp(0.075, Math.cos(a) * r, up);
    const z = lerp(0.02, Math.sin(a) * r * 0.8, up);
    whisk.position.set(bowl.x + x * (1 - out) - 0.3 * out, bowl.y + lerp(0.1, 0.1 + Math.abs(Math.sin(a)) * 0.012, up) + out * 0.3 + Math.sin(out * Math.PI) * 0.3, bowl.z + z * (1 - out) + out * 0.1);
    const leanZ = lerp(0.62, -Math.cos(a) * (0.13 + 0.2 * k), up) * (1 - out) + out * 0.34;
    const leanX = lerp(-0.12, Math.sin(a) * (0.1 + 0.16 * k), up) * (1 - out);
    whisk.quaternion.setFromEuler(E.set(leanX, -a * 0.35 * up, leanZ, 'XZY'));
    if (this.speed > 11 && dt > 0 && Math.random() < dt * (this.speed - 8) * 1.6) {
      const q = Math.random() * Math.PI * 2;
      this.fx.spawn({ x: bowl.x + Math.cos(q) * 0.25, y: bowl.y + 0.3, z: bowl.z + Math.sin(q) * 0.25, vx: Math.cos(q) * 0.4, vy: 0.7 + Math.random() * 0.6 * k, vz: Math.sin(q) * 0.4, life: 0.7, size: 0.8 + Math.random() * 0.9, accent: 'matcha', g: 1.1, drag: 0.4, floor: 0.06 });
    }
  }

  private moveSpoon(dt: number, m: Motion) {
    const spoon = this.kit.get('spoon');
    const rest = this.home.get('spoon')!;
    if (dt > 0) {
      const w = this.held ? 19 : 11;
      // a critically damped follow
      V.copy(this.spoonTo).sub(this.spoonAt).multiplyScalar(w * w).addScaledVector(this.spoonV, -2 * w * (this.held ? 0.8 : 0.78));
      const n = Math.max(1, Math.ceil(dt / 0.008));
      for (let i = 0; i < n; i++) {
        V.copy(this.spoonTo).sub(this.spoonAt).multiplyScalar(w * w).addScaledVector(this.spoonV, -2 * w * 0.8);
        this.spoonV.addScaledVector(V, dt / n);
        this.spoonAt.addScaledVector(this.spoonV, dt / n);
      }
      if (this.held && this.spoonV.length() > 2.4 && this.loaded > 0.15) {
        this.spill(2);
        this.loaded = Math.max(0, this.loaded - dt * 1.4);
        if (this.loaded < 0.16) this.tasks.run('refill', 0.5, (u) => (this.loaded = Math.max(this.loaded, u)), undefined, 1.6);
      }
    }
    const lifted = clamp01((this.spoonAt.y - rest.y) / 0.2);
    const flip = this.tasks.has('flip') ? 1 : 0;
    let hop = 0;
    let over = 0;
    if (flip) {
      const u = this.flipK += dt / 0.75;
      hop = Math.sin(Math.min(1, u) * Math.PI) * 0.34;
      over = inOut(Math.min(1, u)) * Math.PI * 2;
    } else this.flipK = 0;
    spoon.position.copy(this.spoonAt);
    spoon.position.y += hop;
    spoon.rotation.set(
      this.spoonTilt + over + THREE.MathUtils.clamp(this.spoonV.z * 0.1, -0.5, 0.5),
      lerp(0.32, 0.02, lifted),
      lerp(-0.075, 0.04, lifted) + THREE.MathUtils.clamp(-this.spoonV.x * 0.09, -0.6, 0.6) + THREE.MathUtils.clamp(this.spoonV.y * 0.05, -0.3, 0.3),
    );
    const scoop = this.kit.get('scoop');
    scoop.visible = this.loaded > 0.04 && !(flip && this.flipK > 0.3 && this.flipK < 0.98);
    scoop.scale.set(1, Math.max(0.05, this.loaded), 1);
    void m;
  }
  private flipK = 0;

  private moveTin() {
    const lid = this.kit.get('lid');
    const y0 = 0.27 - 0.028;
    lid.position.set(0.12 * this.tin, y0 + 0.3 * this.tin, -0.05 * this.tin);
    lid.rotation.set(-0.35 * this.tin, 0.5 * this.tin, -0.75 * this.tin);
  }

  /** the opening: each piece comes down onto the tray in turn */
  private stageParts() {
    const kit = this.kit;
    const s = this.staged;
    const land = (from: number, to: number) => backOut(win(s, from, to), 1.1);
    const tray = kit.get('tray');
    const done = s >= 1;
    tray.position.y = -0.058 + (done ? 0 : (1 - land(0, 0.4)) * 0.4);
    if (this.trayShown !== clamp01(win(s, 0, 0.3))) {
      this.trayShown = clamp01(win(s, 0, 0.3));
      appear(kit.dotted('tray'), this.trayShown, 0.5);
    }
    if (done) {
      for (const n of ['bowl', 'whisk', 'tin', 'spoon']) kit.get(n).visible = true;
      kit.get('tin').position.copy(this.home.get('tin')!);
      this.glass.visible = true;
      this.glass.position.y = GLASS.y;
      return;
    }
    const fall = (o: THREE.Object3D, a: number, b: number, h: number) => {
      const k = win(s, a, b);
      o.visible = k > 0;
      // falls, and bounces once
      const y = k < 0.62 ? 1 - (k / 0.62) ** 2 : Math.sin(((k - 0.62) / 0.38) * Math.PI) * 0.07;
      o.position.y += h * y;
    };
    kit.get('tin').position.copy(this.home.get('tin')!);
    fall(kit.get('bowl'), 0.18, 0.62, 1.5);
    fall(kit.get('whisk'), 0.42, 0.9, 1.6);
    fall(kit.get('tin'), 0.34, 0.8, 1.7);
    fall(kit.get('spoon'), 0.5, 0.96, 1.6);
    this.glass.position.y = GLASS.y;
    fall(this.glass, 0.24, 0.7, 1.6);
    this.glass.updateMatrix();
  }
  private trayShown = 1;

  shadows(pen: ShadowPen) {
    const lift = this.staged < 1 ? this.trayShown : 1;
    pen(0, 0, 1.04 * SIZE, 0.57 * SIZE, 0, 0.6 * lift, 1);
  }

  dispose() {
    super.dispose();
    this.glassKit.dispose();
    this.pour.dispose();
    this.twister.dispose();
  }
}
