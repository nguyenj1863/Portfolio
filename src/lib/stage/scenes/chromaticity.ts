import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import { printFonts } from '../stipple/picture';
import { Kit, Sculpture, toward, type Look } from './kit';
import { backOut, clamp01, sight, smooth, win } from './motion';
import { Cave, EYE as CAMERA } from './chromaticity.cave';
import { GEMS, Gem } from './chromaticity.gem';
import { Readout } from './chromaticity.hud';
import { LANDS, LEAVES, Player } from './chromaticity.player';
import { BURNED, FOLLOWS, JUMPS, Runner, SHOTS, SPEED, STAND, burns, passed, until } from './chromaticity.run';
import { Wire } from './chromaticity.wire';
import type { EnterMode, Motion, Part, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Chromaticity: the controller, and a window into the game it was built for.
 *
 * Whoever plays runs. A figure of wire stands in front of the camera, bent
 * through the points the game finds on a body. While it runs on the spot, the
 * runner in the game runs through the cave, step for step; when it jumps, the
 * lamp beside the lens goes on and the runner jumps the gap.
 *
 * By itself all of this is one lap of 9.6 s, which ends as it began: a crystal
 * comes nearer, the arm goes up, the controller fires; another one; the gap.
 * As soon as somebody aims or shoots themselves, the shots are theirs: the
 * controller points where they do, and the crystal waits for them.
 */

/** the window, and how deep the cave behind it is (build_chromaticity.py) */
const OPEN = { w: 1.36, h: 0.862 };
const DEEP = 0.4;
const CY = 0.566;
/** the crystals float beside the way, to the right of it and over it (the game's units) */
const SPOTS = [
  [2.7, 2.35],
  [1.5, 2.85],
  [2.95, 1.75],
] as const;
/** how far from the game's camera one is when the demonstration hits it, and where it waits for somebody who aims */
const HIT_AT = 7;
const WAITS = 5.1;
/** a crystal is drawn larger than it is in the game: 1 of its size is this much of a metre there */
const LARGE = 4.35;
/** how near a shot has to come (m) */
const NEAR = 0.15;
/** how long a shot is on its way (s) */
const FLIGHT = 0.075;
/** where the lens is, from the point the controller turns about */
const MUZZLE = new THREE.Vector3(0, 0.0107, 0.475);
/** which way the player looks: at the set (rad) */
const FACING = (-124 * Math.PI) / 180;
/** the arm goes up this long before the demonstration fires (s), and comes down this long after a shot */
const RAISES = 0.85;
const LOWERS = 0.45;
/** the demonstration goes on when nobody has done anything for this long (s) */
const CALM = 2.6;

const DARK = new THREE.Color('#2B302D');
const GLASS = new THREE.Color('#1A1F1D');
const WHITE = new THREE.Color('#FFFFFF');
const LIT = new THREE.Color('#65D994');

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const EYE = new THREE.Vector3();
const INV = new THREE.Matrix4();
const NDC = new THREE.Vector2();
const RAY = new THREE.Raycaster();
const FORWARD = new THREE.Vector3(0, 0, 1);

export async function createChromaticity(ctx: SceneContext): Promise<StageScene> {
  const s = new Chromaticity(ctx);
  await s.build();
  return s;
}

class Chromaticity extends Sculpture {
  /** everything behind the window, from the middle of the opening */
  private readonly view3 = new THREE.Group();
  private cave!: Cave;
  private readonly gem = new Gem();
  private readonly runner = new Runner();
  private readonly player = new Player();
  private wire!: Wire;
  private readout!: Readout;
  private kcal: number = BURNED.from;
  private readonly catcher = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.68, 12), new THREE.MeshBasicMaterial({ visible: false }));
  private readonly toArt = new THREE.Matrix4();
  private window!: Part;
  private pips!: THREE.MeshBasicMaterial[];
  private eye!: THREE.MeshBasicMaterial;
  private band!: THREE.MeshBasicMaterial;
  private lamp!: THREE.MeshBasicMaterial;
  private bolt!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private kind = 0;
  private spot = 0;
  private hits = 0;
  /** how far from the game's camera the crystal is, and how much of it is there */
  private far = WAITS;
  private there = 1;
  /** it can be hit */
  private live = false;
  private flash = 0;
  /** the visitor points into the window, and where they did last */
  private pointing = false;
  private readonly last = new THREE.Vector2(9, 9);
  /** how long nobody has aimed or fired (s), and how long ago the last shot was */
  private quiet = 99;
  private fired = 9;
  private aims = 0;
  private readonly aim = new THREE.Vector3(0.3, 0.1, -0.2);
  /** a shot that waits for the controller to come round; `mine`: the visitor's, not the demonstration's */
  private order: { at: THREE.Vector3 | null; wait: number; mine: boolean } | null = null;
  private shot: { from: THREE.Vector3; to: THREE.Vector3; t: number; hit: boolean; mine: boolean } | null = null;
  private onRunner = false;
  private held = false;
  private lifted = false;
  private near = 0;
  private readonly yaw = new Spring(0, { frequency: 2.6, damping: 0.86 });
  private readonly pitch = new Spring(0, { frequency: 2.6, damping: 0.86 });
  private readonly kick = new Spring(0, { frequency: 3.4, damping: 0.42 });
  private readonly pull = new Spring(0, { frequency: 7, damping: 0.8 });
  private readonly nudge = new Spring(0, { frequency: 4.6, damping: 0.3 });
  private readonly cup = new Spring(0, { frequency: 3.1, damping: 0.16 });
  private readonly off = [0, 1, 2].map(() => new Spring(0, { frequency: 2.1, damping: 0.5 }));
  private readonly home = new THREE.Vector3();

  async build() {
    // smooth shades with few dots: they are looked at from close by
    const calm: Partial<Look> = { soft: 0.85, pale: 0.72, scale: 1.75 };
    const [fonts, kit] = await Promise.all([printFonts(), Kit.load(this.ctx, 'chromaticity', {
      gun_body: { ...calm, light: ['#E6E8E3', '#F6F6F2'], dark: ['#343A37', '#59605B'], from: 0.66, to: -0.34, gloss: 0.45, edge: 0.25, ao: 0.7 } as Partial<Look>,
      shell: { ...calm, light: ['#E2E4DF', '#F6F6F2'], dark: ['#343A37', '#59605B'], from: 0.6, to: -0.3, edge: 0.25 } as Partial<Look>,
      cup: { ...calm, dark: ['#4E2C14', '#4A2A12'], from: 0.66, to: -0.4, ao: 0.4, gloss: 0.7 } as Partial<Look>,
      grip: { ...calm, night: false, light: ['#4A504C', '#5B615D'], dark: ['#121513', '#1B1F1D'], from: 0.75, to: -0.2 } as Partial<Look>,
      rim: { ...calm, night: false, light: ['#3E4440', '#4A504C'], dark: ['#121513', '#1B1F1D'], from: 0.75, to: -0.2 } as Partial<Look>,
      trigger: { plain: true, ao: 0.4 } as Partial<Look>,
      pad: { plain: true, ao: 0.3 } as Partial<Look>,
    })]);
    this.use(kit);
    const set = kit.get('set');
    this.view3.position.set(0, CY, 0);
    set.add(this.view3);
    // (it is seen through the screen: its size says nothing about the sculpture's)
    this.view3.userData.behind = this.view3.userData.apart = true;
    this.cave = new Cave(OPEN.w, OPEN.h, DEEP, 0.036);
    this.cave.mesh.position.z = -0.03;
    this.readout = new Readout(fonts);
    this.view3.add(this.cave.mesh, this.gem.group, this.readout.mesh);

    kit.get('inside').material = new THREE.MeshBasicMaterial({ color: '#03050A' });
    this.eye = new THREE.MeshBasicMaterial({ color: GLASS });
    kit.get('eye').material = this.eye;
    this.band = new THREE.MeshBasicMaterial();
    kit.get('band').material = this.band;
    this.lamp = new THREE.MeshBasicMaterial({ color: DARK });
    kit.get('lamp').material = this.lamp;
    this.pips = kit.all('pip').map((m) => {
      const mat = new THREE.MeshBasicMaterial({ color: DARK });
      m.material = mat;
      return mat;
    });
    this.bolt = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.15, 4, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial());
    this.bolt.visible = false;
    this.art.add(this.bolt);

    this.wire = new Wire(kit);
    this.wire.group.position.set(0, 0.026, 0);
    this.wire.group.rotation.y = FACING;
    this.wire.group.scale.setScalar(1.1);
    this.catcher.position.y = 0.34;
    kit.get('pad').add(this.wire.group, this.catcher);
    this.parts.push({ meshes: [this.catcher, kit.get('pad')], cursor: 'pointer', click: () => this.jump() });

    kit.root.updateMatrixWorld(true);
    this.toArt.copy(this.view3.matrixWorld);
    this.home.copy(kit.get('gun').position);

    this.window = this.part('glass', {
      cursor: 'crosshair',
      hover: (on) => (this.pointing = on),
      click: (at) => this.pressed(at),
    });
    this.part(['shell', 'rim', 'lens', 'cup'], { cursor: 'grab' });
    this.part(['gun_body', 'grip', 'trigger', 'eye', 'band', 'pip_0', 'pip_1', 'pip_2'], {
      cursor: 'grab',
      hover: (on) => (this.near = on ? 1 : 0),
      click: () => this.fire(),
      grab: (hand) => {
        const from = hand.at.clone();
        this.held = true;
        this.lifted = false;
        return {
          move: (h) => {
            const [x, y, z] = this.off;
            V.copy(h.at).sub(from);
            x.target = THREE.MathUtils.clamp(V.x, -0.22, 0.26);
            y.target = THREE.MathUtils.clamp(V.y, -0.16, 0.42);
            z.target = THREE.MathUtils.clamp(V.z, -0.2, 0.2);
            // whoever lifts it far enough has jumped
            if (!this.lifted && y.target > 0.13) {
              this.lifted = true;
              this.jump();
            } else if (y.target < 0.04) this.lifted = false;
          },
          release: () => {
            this.held = false;
            for (const s of this.off) s.target = 0;
          },
        };
      },
    });
    this.actions.push({ id: 'shoot', label: 'Shoot the crystal', run: () => this.fire() }, { id: 'jump', label: 'Jump the gap', run: () => this.jump() });
    this.ctx.prepare(this.view3);
    this.arrange();
  }

  /** everything where it belongs, without a way there */
  private arrange() {
    this.gem.paint(GEMS[this.kind].color);
    this.runner.ready();
    this.far = this.reduced ? WAITS : HIT_AT + until(SHOTS, this.runner.way);
    this.there = 1;
    this.float();
    this.live = true;
    this.aim.copy(this.gem.at);
    this.aims = this.reduced ? 1 : 0;
    this.face(true);
    this.pose(0);
  }

  /** the crystal where it is in the cave, as large as it looks from here */
  private float() {
    const [x, y] = SPOTS[this.spot];
    this.cave.gem.set(x, y + Math.sin(this.t * 1.3) * 0.05, CAMERA.z - this.far);
    this.gem.size = Math.max(0, this.there) * this.cave.at(this.cave.gem, this.gem.at) * LARGE;
    this.gem.at.z += this.cave.mesh.position.z;
  }

  // ---------------------------------------------------------------------------
  // aiming and shooting
  // ---------------------------------------------------------------------------

  /** where the line of sight through a place in the opening comes to where the crystal is (both in the window's frame) */
  private through(p: THREE.Vector3, out: THREE.Vector3) {
    EYE.copy(this.ctx.camera.position).applyMatrix4(INV.copy(this.view3.matrixWorld).invert());
    if (EYE.z < 0.05) return out.copy(this.gem.at);
    return sight(EYE, out.copy(p), this.gem.at.z);
  }

  /** the pointer in the opening (the window's frame), if it is there */
  private seen(out: THREE.Vector3) {
    const p = this.ctx.pointer();
    if (!p) return null;
    RAY.setFromCamera(NDC.set(p.x, p.y), this.ctx.camera);
    const ray = RAY.ray.applyMatrix4(INV.copy(this.view3.matrixWorld).invert());
    if (ray.direction.z > -0.05) return null;
    return ray.at(-ray.origin.z / ray.direction.z, out);
  }

  /** is this place in the opening in front of the runner? */
  private atRunner(p: THREE.Vector3) {
    EYE.copy(this.ctx.camera.position).applyMatrix4(INV.copy(this.view3.matrixWorld).invert());
    const k = this.cave.at(V.set(STAND.x, this.runner.y - this.runner.rise + 1.15, STAND.z), W);
    W.z += this.cave.mesh.position.z;
    sight(EYE, W, 0);
    return Math.abs(p.x - W.x) < 0.62 * k && Math.abs(p.y - W.y) < 1.25 * k;
  }

  private pressed(at: THREE.Vector3) {
    const p = W.copy(at).applyMatrix4(this.art.matrixWorld).applyMatrix4(INV.copy(this.view3.matrixWorld).invert()).clone();
    if (this.atRunner(p)) return void this.jump();
    this.fire(this.through(p, new THREE.Vector3()));
  }

  /** fire at this place in the window; at the crystal, when none is given */
  private fire(at: THREE.Vector3 | null = null, mine = true) {
    if (this.reduced) return this.swap();
    if (mine) this.quiet = 0;
    // one shot at a time, and what somebody asks for replaces what happens by itself
    if (!mine && (this.order || this.shot)) return;
    this.order = at || this.live ? { at, wait: 0, mine } : null;
  }

  /** without the way there: the next crystal is simply there */
  private swap() {
    this.count(true);
    this.next();
    this.arrange();
  }

  private next() {
    if (this.hits >= GEMS.length) this.hits = 0;
    this.kind = (this.kind + 1) % GEMS.length;
    this.spot = (this.spot + 1) % SPOTS.length;
  }

  private count(aloud: boolean) {
    this.hits++;
    if (!aloud) return;
    const now = GEMS[this.kind].name;
    const then = GEMS[(this.kind + 1) % GEMS.length].name;
    this.ctx.say(this.hits >= GEMS.length ? `Hit. All three crystals are found. The next one is ${then}.` : `Hit. The ${now} crystal breaks, and a ${then} one takes its place.`);
  }

  private shoot(at: THREE.Vector3, mine: boolean) {
    const gun = this.kit.get('gun');
    gun.updateMatrix();
    const from = MUZZLE.clone().applyMatrix4(gun.matrix);
    const hit = this.live && Math.hypot(at.x - this.gem.at.x, at.y - this.gem.at.y) < NEAR;
    const to = (hit ? this.gem.at.clone() : at.clone()).applyMatrix4(this.toArt);
    this.shot = { from, to, t: 0, hit, mine };
    if (hit) this.live = false;
    this.fired = 0;
    this.kick.velocity += mine ? 17 : 13;
    this.pull.velocity += 30;
    this.bolt.material.color.copy(this.gem.color).lerp(WHITE, 0.62);
  }

  private smash() {
    const push = V.copy(this.shot!.to).sub(this.shot!.from).normalize().multiplyScalar(2.6).clone();
    // into the window's frame (it is only turned)
    push.transformDirection(INV.copy(this.toArt).invert()).multiplyScalar(2.6);
    const { mine } = this.shot!;
    // what happens by itself, again and again, stays small and in the window
    this.gem.burst(push, !mine);
    this.there = 0;
    this.flash = mine ? 1 : 0.7;
    this.count(mine);
    this.nudge.velocity += mine ? 1 : 0.4;
    this.cup.velocity += mine ? 3.2 : 1.1;
    this.tasks.after('next', 0.62, () => {
      this.next();
      this.gem.paint(GEMS[this.kind].color);
      // for somebody who shoots the next one is near; the demonstration sees it coming from afar
      this.far = mine ? WAITS + 4 : HIT_AT + until(SHOTS, this.runner.way, SPEED * 1.8);
      this.tasks.run('come', 0.42, (u) => (this.there = Math.max(0.002, backOut(u, 1.5))), () => (this.live = true));
    });
  }

  /** somebody jumps in front of the camera, and so whoever is in the game does */
  private jump(aloud = true) {
    if (this.tasks.has('follow') || this.tasks.has('land') || !this.player.jump()) return;
    if (aloud) this.ctx.say('The player jumps, and so does the runner in the game.');
    if (!this.reduced) return void this.tasks.after('follow', FOLLOWS, () => this.runner.jump());
    // without the way there: both in the air for a moment, then back in their stride
    this.runner.ready(JUMPS);
    this.runner.jump();
    while (this.runner.over < 0.5) this.runner.step(1 / 60);
    this.player.step((LEAVES + LANDS) / 2, this.runner.phase);
    this.tasks.after('land', 1.1, () => {
      this.runner.ready();
      this.player.step(2, this.runner.phase);
    });
  }

  // ---------------------------------------------------------------------------
  // the scene
  // ---------------------------------------------------------------------------

  assemble(k: number) {
    super.assemble(k);
    this.view3.visible = k > 0.9;
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.order = this.shot = null;
    this.bolt.visible = false;
    this.gem.broken = 9;
    this.hits = 0;
    this.flash = 0;
    this.quiet = 99;
    this.fired = 9;
    if (mode === 'first' || this.kcal > BURNED.to) this.kcal = BURNED.from;
    this.player.step(9, 0);
    this.kind = this.spot = 0;
    this.arrange();
  }

  /** what happens by itself between two places of the lap */
  private show(from: number, to: number) {
    if (passed(JUMPS, from, to)) this.jump(false);
    if (this.quiet > CALM && SHOTS.some((s) => passed(s, from, to))) this.fire(null, false);
  }

  protected tick(dt: number, _m: Motion) {
    const run = !!dt && !this.reduced;
    if (run) {
      const { way } = this.runner;
      this.runner.step(dt);
      this.far = Math.max(WAITS, this.far - this.runner.speed * dt * smooth(clamp01((this.far - WAITS) / 1.9)));
      this.kcal += burns(dt);
      if (this.kcal > BURNED.to) this.kcal = BURNED.from;
      this.quiet += dt;
      this.fired += dt;
      if (this.here) this.show(way, this.runner.way);
    }
    if (this.there > 0) this.float();

    // where the visitor points; when they have stopped, the controller looks for the crystal itself again
    this.onRunner = false;
    const p = this.pointing && !this.held ? this.seen(W) : null;
    if (p) {
      this.onRunner = this.atRunner(p.clone());
      this.window.cursor = this.onRunner ? 'pointer' : 'crosshair';
      const at = this.ctx.pointer()!;
      if (Math.hypot(at.x - this.last.x, at.y - this.last.y) > 0.003) {
        this.last.set(at.x, at.y);
        this.quiet = 0;
      }
    }
    if (this.held) this.quiet = 0;
    const theirs = this.quiet < CALM;
    if (p && theirs) this.through(this.seen(W)!, this.aim);
    else if (this.live || this.order) this.aim.lerp(this.gem.at, 1 - Math.exp(-dt * 5));
    if (this.order) this.aim.copy(this.order.at ?? this.gem.at);
    const up = this.fired < LOWERS || !!this.order || (theirs ? !!p && !this.onRunner : this.live && until(SHOTS, this.runner.way) < RAISES * SPEED);
    this.aims = this.reduced ? 1 : toward(this.aims, up ? 1 : 0, up ? 9 : 6, dt);
    if (dt) {
      this.face(false, dt);
      for (const s of [this.kick, this.pull, this.nudge, this.cup, ...this.off]) s.step(dt);
      if (this.order) {
        this.order.wait += dt;
        const off = Math.abs(this.yaw.target - this.yaw.value) + Math.abs(this.pitch.target - this.pitch.value);
        if (off < 0.09 || this.order.wait > 0.22) {
          this.shoot(this.order.at ?? this.gem.at, this.order.mine);
          this.order = null;
        }
      }
      if (this.shot) {
        this.shot.t += dt;
        if (this.shot.t >= FLIGHT) {
          if (this.shot.hit) this.smash();
          this.shot = null;
        }
      }
    }
    this.flash = Math.max(0, this.flash - dt * 1.9);
    this.pose(dt);
  }

  /** the controller turns to where it aims */
  private face(at_once: boolean, dt = 0) {
    V.copy(this.aim).applyMatrix4(this.toArt).sub(W.copy(this.home).add(EYE.set(this.off[0].value, this.off[1].value, this.off[2].value)));
    this.yaw.target = Math.atan2(V.x, V.z);
    this.pitch.target = -Math.atan2(V.y, Math.hypot(V.x, V.z));
    // it comes round faster when a shot waits for it
    const f = this.order ? 5.2 : 2.6;
    this.yaw.config.frequency = this.pitch.config.frequency = f;
    if (at_once) {
      this.yaw.snap(this.yaw.target);
      this.pitch.snap(this.pitch.target);
    } else {
      this.yaw.step(dt);
      this.pitch.step(dt);
    }
  }

  private pose(dt: number) {
    const { kit, gem } = this;
    // the controller
    const gun = kit.get('gun');
    const kick = this.kick.value;
    gun.rotation.set(this.pitch.value - kick * 0.13, this.yaw.value, -this.off[0].value * 0.5, 'YXZ');
    gun.position.copy(this.home);
    gun.position.x += this.off[0].value;
    gun.position.y += this.off[1].value + Math.sin(this.t * 1.35) * 0.007;
    gun.position.z += this.off[2].value;
    gun.position.addScaledVector(V.copy(FORWARD).applyEuler(gun.rotation), -kick * 0.055);
    kit.get('trigger').rotation.x = -this.pull.value * 0.42 - this.near * 0.08;
    // the set takes the hit, and so does the cup on it
    kit.get('set').position.z = 0.02 - this.nudge.value * 0.012;
    kit.get('prize').rotation.z = this.cup.value * 0.09;

    // the crystal, and what its light does to the cave
    gem.step(dt, this.t, -CY);
    const u = this.cave.uniforms;
    const glow = clamp01(gem.size);
    this.cave.gemColor.copy(gem.color);
    u.uGemK.value = 3.1 * glow + 9 * smooth(this.flash);
    this.eye.color.copy(GLASS).lerp(gem.color, 0.28 + 0.6 * clamp01(Math.abs(kick) * 1.6));
    this.band.color.copy(DARK).lerp(gem.color, 0.25 + 0.75 * glow);
    this.pips.forEach((m, i) => {
      if (i < this.hits) m.color.set(GEMS[i].color);
      else m.color.copy(DARK);
    });
    const { player, runner } = this;
    player.aims = this.aims;
    player.kick = clamp01(kick * 1.7);
    player.step(this.reduced ? 0 : dt, runner.phase);
    const seen = player.seen;
    this.lamp.color.copy(DARK).lerp(LIT, seen);
    this.wire.bend(player, seen);
    this.wire.glow.uTint.value = seen;
    this.cave.pose(runner, player);
    this.readout.show(this.kcal, this.ctx.compact(), OPEN.w / 2, OPEN.h / 2, 0.034);

    // the shot
    const s = this.shot;
    this.bolt.visible = !!s;
    if (s) {
      const k = win(s.t, 0, FLIGHT);
      this.bolt.position.lerpVectors(s.from, s.to, k);
      this.bolt.lookAt(V.copy(s.to).applyMatrix4(this.art.matrixWorld));
    }
  }

  shadows(pen: ShadowPen) {
    pen(-0.44, -0.23, 0.76, 0.27, 0.17, 1, 1);
    const [x, y, z] = this.off;
    pen(this.home.x + x.value - 0.03, this.home.z + z.value, 0.33, 0.12, this.yaw.value - Math.PI / 2, 0.36 - y.value * 0.5);
    pen(0.62, 0.06, 0.18, 0.18, 0, 0.9);
  }

  dispose() {
    super.dispose();
    this.cave.dispose();
    this.readout.dispose();
    this.wire.dispose();
    this.catcher.geometry.dispose();
    this.catcher.material.dispose();
    this.gem.dispose();
    this.bolt.geometry.dispose();
    this.bolt.material.dispose();
  }
}

