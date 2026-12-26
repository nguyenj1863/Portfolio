import * as THREE from 'three';
import { Kit, Sculpture, type Look } from './kit';
import { createLamp } from '../stipple/lamp';
import { backOut, easeIn, easeOut, inOut, lerp, smooth, win } from './motion';
import { BLOWS, MILL, WINDMILL, Windmill } from './roblox.windmill';
import { PLASTIC, Plastic } from './roblox.plastic';
import type { World, WorldId } from './roblox.world';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Roblox: the two islands of the game John began in 2017, made by hand.
 *
 * Windmill Island comes first; the other one is fetched while the visitor
 * looks at it. As in the game, a portal leads from one to the other: the
 * player jumps through it, the clouds close in and go round, the ground of
 * the new island comes up behind them, and what stands on it settles into its
 * place. The clouds are the same seven all the time.
 */

const NAMES: Record<WorldId, string> = { windmill: 'Windmill Island', plastic: 'Plastic Island' };
const other = (id: WorldId): WorldId => (id === 'windmill' ? 'plastic' : 'windmill');
/** the light in the portal: the colour of the island it leads to, as in the game's lobby */
const DOORS: Record<WorldId, [string, string]> = { windmill: ['#E0523F', '#7E1E15'], plastic: ['#43C3BC', '#14625F'] };

/** the change from one to the other (s): the clouds close in, the old one goes, the new one comes, things settle, the clouds part */
const GO = { close: [0, 0.52], out: [0.2, 0.62], in: [0.64, 1.2], settle: [0.86, 1.5], each: 0.44, part: [0.96, 1.95], jump: [0, 0.3], land: [1.34, 1.72], end: 2.0 } as const;
/** how far the clouds go round in that time (rad), and how fast they go on when the new one isn't there yet (rad/s) */
const ROUND = 2.3;

type Place = [x: number, y: number, z: number, size: number];
/** the clouds: their shape, where they are when nothing happens (size 0: gone), and their place in the round (from the right, degrees; 90 is in front) */
const CLOUDS: { shape: 'a' | 'b' | 'c'; turn: number; windmill: Place; plastic: Place; ring: [from: number, y: number, r: number] }[] = [
  { shape: 'a', turn: 0.3, windmill: [-0.8, 0.52, -0.46, 1.2], plastic: [-0.76, 1.2, -0.62, 0.9], ring: [100, 0.62, 0.56] },
  { shape: 'a', turn: 2.6, windmill: [0.9, 0.92, -0.56, 1.05], plastic: [0.86, 1.02, -0.62, 0.86], ring: [254, 0.98, 0.6] },
  { shape: 'b', turn: 0.6, windmill: [-0.36, 0.4, 0.36, 1.0], plastic: [-0.46, 1.56, -0.5, 0.68], ring: [152, 0.84, 0.62] },
  { shape: 'b', turn: 3.3, windmill: [0.98, 0.34, -0.2, 0.9], plastic: [0.66, 1.5, -0.6, 0.6], ring: [306, 0.5, 0.6] },
  { shape: 'c', turn: 1.1, windmill: [-0.5, 1.36, -0.4, 1.1], plastic: [0.12, 1.66, -0.6, 0.62], ring: [48, 1.16, 0.52] },
  { shape: 'c', turn: 4.2, windmill: [0.02, 0.28, -0.5, 1.15], plastic: [-0.2, 0.6, -0.3, 0], ring: [203, 0.72, 0.5] },
  { shape: 'c', turn: 5.2, windmill: [0.78, 1.5, -0.42, 0.85], plastic: [0.3, 0.6, -0.3, 0], ring: [357, 1.06, 0.58] },
];

const COTTON: Look = { as: 'felt', light: ['#D9D9EA', '#F3F2FA'], dark: ['#55547A', '#A7A6CB'], nap: 0.018, ao: 0.7 };
const SHARED: Record<string, Look | string> = (() => {
  const black: Look = { as: 'oil', light: ['#3A3C43', '#3E4048'], dark: ['#0E0F12', '#1A1B20'], along: 'y', span: [0.2, 0.1], strokes: 0.25, gloss: 0.2 };
  const pale: Look = { as: 'oil', light: ['#E8E2D6', '#F1ECE1'], dark: ['#5F594D', '#8F887A'], along: 'y', span: [0.2, 0.1], strokes: 0.15 };
  return {
    cloud_a: COTTON,
    cloud_b: COTTON,
    cloud_c: COTTON,
    gate: pale,
    chest: black,
    skull: pale,
    sight: 'rubber',
    cap: { as: 'oil', light: ['#A93A30', '#AE3F34'], dark: ['#380D0A', '#581A14'], along: 'x', span: [0.1, 0.05], strokes: 0.3, gloss: 0.25 },
    arm_l: black,
    arm_r: black,
    palm_l: pale,
    palm_r: pale,
    leg_l: black,
    leg_r: black,
  };
})();

export async function createRoblox(ctx: SceneContext): Promise<StageScene> {
  const s = new Roblox(ctx);
  await s.build();
  return s;
}

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
/** the shorter way round */
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const X = new THREE.Vector3(1, 0, 0);
/** the player faces the visitor at rest, and the mill when it blows */
const AHEAD = Math.atan2(-Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)) + Math.PI;

class Roblox extends Sculpture {
  readonly scale = 1.02;
  private id: WorldId = 'windmill';
  private readonly worlds: Partial<Record<WorldId, World>> = {};
  private readonly holders = {} as Record<WorldId, THREE.Group>;
  private fetching: Promise<void> | null = null;
  /** a change under way: to which island, and how long since it began (it waits in the middle until the island is there) */
  private going: { to: WorldId; s: number; from: THREE.Vector3; gate?: THREE.Vector3 } | null = null;
  /** where to go once this change is through: the visitor changed their mind too late to turn round */
  private next: WorldId | null = null;
  private round = 0;
  private gathered = 1;
  private readonly clouds: { o: THREE.Object3D; off: THREE.Vector3; v: THREE.Vector3; hold: THREE.Matrix4 }[] = [];
  private portal!: THREE.Object3D;
  private hero!: THREE.Object3D;
  private heading = 0;
  private near = 0;
  private hovered = false;
  private idle = 0;
  private known = false;
  private gone = false;

  /** on a narrow screen the labels stand above it (m) */
  readonly tall = 1.72;

  get chosen() {
    return this.next ?? this.going?.to ?? this.id;
  }

  async build() {
    const [kit, mill] = await Promise.all([
      Kit.load(this.ctx, 'roblox', SHARED, (k) => {
        k.get('light').material = k.own(createLamp(...DOORS.plastic));
        k.uniforms('light').uOn.value = 0.8;
      }),
      Kit.load(this.ctx, 'windmill', WINDMILL, Windmill.own),
    ]);
    this.use(kit);
    for (const c of CLOUDS) {
      const o = kit.get(`cloud_${c.shape}`).clone();
      o.name = 'cloud';
      this.clouds.push({ o, off: new THREE.Vector3(), v: new THREE.Vector3(), hold: new THREE.Matrix4() });
      this.art.add(o);
    }
    for (const n of ['a', 'b', 'c']) kit.get(`cloud_${n}`).visible = false;
    this.portal = kit.get('portal');
    this.hero = kit.get('hero');
    this.put('windmill', new Windmill(mill));
    this.part(['gate', 'light'], { cursor: 'pointer', hover: (on) => (this.hovered = on), click: () => this.choose(other(this.id)) });
    this.move(this.worlds.windmill!);
    this.offer();
    this.pose(0);
  }

  /** an island comes onto the stage, to be shown when it is chosen */
  private put(id: WorldId, w: World) {
    const holder = new THREE.Group();
    holder.name = id;
    holder.add(w.kit.root);
    holder.visible = id === this.id;
    this.holders[id] = holder;
    this.worlds[id] = w;
    this.art.add(holder);
    const { ctx } = this;
    this.parts.push({
      meshes: w.names.map((n) => w.kit.get(n)),
      get cursor() {
        return ctx.reduced() ? 'grab' : 'pointer';
      },
      click: () => this.act(),
    });
  }

  /** the portal and the player stand on the island */
  private move(w: World) {
    w.root.add(this.portal, this.hero);
    this.portal.position.copy(w.gate.at);
    this.portal.rotation.y = w.gate.turn;
    const [lit, dark] = DOORS[other(this.id)];
    const u = this.kit.uniforms('light');
    (u.uLit.value as THREE.Color).set(lit);
    (u.uDark.value as THREE.Color).set(dark);
  }

  private offer() {
    const act = { id: 'act', label: this.id === 'windmill' ? 'Set the windmill going' : 'Light the lighthouse', run: () => this.act() };
    // (it is nothing but motion, so whoever wants less of that isn't offered it)
    this.actions.splice(0, 9, ...(this.reduced ? [] : [act]), { id: 'portal', label: `Take the portal to ${NAMES[other(this.id)]}`, run: () => this.choose(other(this.id)) });
  }

  private act() {
    this.known = true;
    this.idle = 0;
    if (this.reduced || this.going) return;
    this.worlds[this.id]!.act();
    this.ctx.say(this.id === 'windmill' ? 'The blades pick up speed. The island lifts and tips a little, the anchor swings, and the player is blown to the edge, falls over, and walks back.' : 'The lighthouse lights up, and the ship sails once round the island.');
  }

  // -------------------------------------------------------------------------
  // from one island to the other
  // -------------------------------------------------------------------------

  /** the second island is fetched when the first one has been seen, or when somebody wants to go there */
  private fetch() {
    this.fetching ??= Kit.load(this.ctx, 'plastic', PLASTIC, Plastic.own).then((k) => {
      if (this.gone) k.dispose();
      else this.put('plastic', new Plastic(k));
    });
    // (it didn't come: the visitor stays here, and may try again)
    this.fetching.catch(() => {
      this.fetching = null;
      if (this.going && !this.worlds[this.going.to]) this.back();
    });
    return this.fetching;
  }

  choose(id: string) {
    const to = id as WorldId;
    if (!(to in NAMES) || to === this.chosen) return;
    this.known = true;
    void this.fetch();
    if (this.reduced) {
      void this.fetch().then(() => {
        if (!this.worlds[to]) return;
        this.swap(to);
        this.pose(0);
        this.ctx.changed();
        this.ctx.say(`${NAMES[to]}.`);
      });
      return;
    }
    // (changing one's mind on the way: it goes on from there, or back again as soon as it is there)
    this.next = null;
    if (this.going && this.going.s > GO.out[1]) {
      if (to !== this.going.to) this.next = to;
      this.ctx.changed();
      return;
    }
    if (this.going) {
      this.going.to = to;
      if (to === this.id) this.going.s = lerp(GO.in[1], GO.in[0], win(this.going.s, ...GO.out));
    } else this.going = { to, s: 0, from: this.hero.position.clone() };
    this.ctx.changed();
    this.ctx.say(`Through the portal to ${NAMES[to]}.`);
  }

  /** the change is called off: what has begun to go comes together again */
  private back() {
    if (!this.going) return;
    this.going.to = this.id;
    this.going.s = lerp(GO.in[1], GO.in[0], win(this.going.s, ...GO.out));
    this.ctx.changed();
    this.ctx.say(`${NAMES[other(this.id)]} could not be loaded.`);
  }

  /** the other island takes the place of this one */
  private swap(to: WorldId) {
    this.worlds[this.id]!.rest();
    const was = this.portal.getWorldPosition(new THREE.Vector3());
    this.holders[this.id].visible = false;
    this.id = to;
    const w = this.worlds[to]!;
    w.rest();
    this.holders[to].visible = true;
    this.move(w);
    // the portal stands where it stood: the world changes round it
    w.root.updateWorldMatrix(true, false);
    if (this.going) this.going.gate = w.root.worldToLocal(was);
    this.offer();
  }

  assemble(k: number) {
    this.gathered = k;
    super.assemble(k);
    this.worlds[this.id]?.kit.assemble(k);
  }

  protected begin(mode: EnterMode) {
    this.idle = 0;
    this.known = mode !== 'first';
    this.going = null;
    this.next = null;
    this.round = 0;
    const offered = this.actions.length;
    this.offer();
    if (this.actions.length !== offered) this.ctx.changed();
    for (const w of Object.values(this.worlds)) w.rest();
    for (const c of this.clouds) {
      c.off.set(0, 0, 0);
      c.v.set(0, 0, 0);
    }
    this.worlds[this.id]!.kit.assemble(this.gathered);
    this.pose(0);
    if (mode !== 'still') void this.fetch();
  }

  protected tick(dt: number) {
    if (this.here && !this.known && !this.reduced && dt) {
      this.idle += dt;
      if (this.idle > 9 && !this.motion.held) this.act();
    }
    const { going } = this;
    if (going && dt) {
      const was = going.s;
      const ready = !!this.worlds[going.to];
      going.s = !ready ? Math.min(GO.out[1], was + dt) : was + dt;
      if (going.s < GO.out[1] || ready) this.round = Math.min(ROUND, this.round + (dt * ROUND) / GO.end);
      else this.round += dt * 0.9;
      if (was < GO.out[1] && going.s >= GO.out[1] && ready && going.to !== this.id) this.swap(going.to);
      if (going.s >= GO.end) {
        this.going = null;
        this.round = 0;
        const { next } = this;
        this.next = null;
        if (next && next !== this.id) this.choose(next);
        else {
          this.ctx.changed();
          this.ctx.say(`${NAMES[this.id]}.`);
        }
      }
    }
    this.pose(dt);
  }

  private pose(dt: number) {
    const w = this.worlds[this.id]!;
    const calm = this.reduced;
    const { yaw } = this.motion;
    w.shown.setFromAxisAngle(V.set(Math.cos(yaw), 0, Math.sin(yaw)), 0.085);
    w.step(dt, this.t, calm, this.motion.ax, this.motion.az);
    const s = this.going?.s ?? GO.end;
    const leaving = !!this.going && this.going.to !== this.id;

    // the island itself: it sinks away in dots, and the other one comes up
    const holder = this.holders[this.id];
    const k = leaving ? 1 - win(s, ...GO.out) : win(s, ...GO.in);
    holder.position.y = leaving ? -0.16 * easeIn(1 - k) : -0.2 * (1 - easeOut(k));
    if (this.going) w.kit.assemble(Math.min(this.gathered, k));
    for (const { o, at, flat } of w.settles) {
      const a = GO.settle[0] + at * (GO.settle[1] - GO.settle[0]);
      const u = leaving ? 1 : win(s, a, a + GO.each);
      const size = u >= 1 ? 1 : Math.max(0.001, flat ? inOut(u) : backOut(u, 1.5));
      if (flat) o.scale.set(size, 1, size);
      else o.scale.setScalar(size);
      o.visible = u > 0;
    }
    const { gate } = w;
    this.portal.position.copy(gate.at);
    if (this.going?.gate && !leaving) {
      // (past the ground, not through it)
      const u = inOut(win(s, GO.in[0], GO.land[0]));
      this.portal.position.lerpVectors(this.going.gate, gate.at, u);
      this.portal.position.z += 0.42 * Math.sin(Math.PI * u) * Math.min(1, Math.abs(gate.at.y - this.going.gate.y) * 4);
    }
    this.sky(dt, s, leaving);
    this.play(dt, s, leaving, w);
    this.near += ((this.hovered ? 1 : 0) - this.near) * (1 - Math.exp(-12 * dt));
    this.kit.uniforms('light').uOn.value = 0.72 + 0.2 * this.near + (calm ? 0 : 0.08 * Math.sin(this.t * 2.1)) + (this.going ? 0.3 * (1 - Math.abs(win(s, 0, 0.6) * 2 - 1)) : 0);
  }

  // -------------------------------------------------------------------------
  // the clouds
  // -------------------------------------------------------------------------

  private sky(dt: number, s: number, leaving: boolean) {
    const mill = this.worlds.windmill as Windmill | undefined;
    const wind = this.id === 'windmill' && mill ? mill.wind.wind : 0;
    const going = this.going;
    const ring = going ? (leaving ? inOut(win(s, ...GO.close)) : 1 - inOut(win(s, ...GO.part))) : 0;
    this.clouds.forEach((c, i) => {
      const def = CLOUDS[i];
      const [x, y, z, size] = def[this.id];
      // blown along by the mill, more in front of it than behind, and drawn back to its place
      W.set(x, y, z).sub(MILL);
      const ahead = W.dot(BLOWS);
      const aside = Math.sqrt(Math.max(0, W.lengthSq() - ahead * ahead));
      const g = (0.3 + 0.7 * Math.exp(-((aside / 0.75) ** 2))) * (ahead > 0 ? 1 : 0.55);
      const f = 2 * Math.PI * (0.3 + 0.05 * i);
      if (dt) {
        W.copy(BLOWS).multiplyScalar(wind * 0.4 * g);
        W.y += wind * 0.07 * Math.sin(i * 2.3);
        W.sub(c.off).multiplyScalar(f * f).addScaledVector(c.v, -2 * 0.5 * f);
        const h = Math.min(dt, 0.05);
        c.v.addScaledVector(W, h);
        c.off.addScaledVector(c.v, h);
      }
      const t = this.t;
      V.set(x + 0.018 * Math.sin(t * 0.31 + i * 1.7), y + 0.012 * Math.sin(t * 0.47 + i * 2.9), z).add(c.off);
      let scale = size;
      if (ring > 0) {
        // round the island and close to it, all of them the same way
        const [slot, up, out] = def.ring;
        const a0 = Math.atan2(V.z, V.x);
        const now = this.round;
        const end = leaving ? 0 : now + (GO.end - s) * (ROUND / GO.end);
        const a = a0 + (near((slot * Math.PI) / 180 + end - a0) + now - end) * ring;
        const r = lerp(Math.hypot(V.x, V.z), out, ring);
        V.set(Math.cos(a) * r, lerp(V.y, up, ring), Math.sin(a) * r);
        scale = lerp(size, 1.6, ring);
      }
      const { o } = c;
      o.visible = scale > 0.01;
      o.position.copy(V);
      // it is drawn out along the wind, and flatter
      const pull = Math.min(0.24, c.v.length() * 0.5);
      o.scale.set(scale * (1 + pull), scale * (1 - pull * 0.5), scale);
      o.quaternion.setFromAxisAngle(UP, def.turn);
    });
  }

  // -------------------------------------------------------------------------
  // the player
  // -------------------------------------------------------------------------

  private play(dt: number, s: number, leaving: boolean, w: World) {
    const { hero, kit } = this;
    const get = (n: string) => kit.get(n);
    const on = this.id === 'windmill' ? (w as Windmill).wind.hero : null;
    let [lean, flat, run, guard, whirl, stride] = on ? [on.lean, on.flat, on.run, on.guard, on.whirl, on.stride] : [0, 0, 0, 0, 0, 0];
    // turned to the wind while it blows, and to the visitor when not
    const busy = !!on && on.mood !== 'stands';
    const to = busy ? AHEAD : -0.42;
    this.heading += (to - this.heading) * (1 - Math.exp(-(busy ? 16 : 7) * dt));
    if (!dt) this.heading = to;
    let turn = this.heading;
    let size = 1;
    let hop = 0;
    if (on && w instanceof Windmill) hero.position.copy(w.along(on.at));
    else hero.position.copy(w.spot);
    if (this.going) {
      const gate = V.copy(w.gate.at);
      if (leaving) {
        // a run, a jump, and gone
        const u = win(s, ...GO.jump);
        hero.position.lerpVectors(this.going.from, gate, u);
        turn = Math.atan2(gate.x - this.going.from.x, gate.z - this.going.from.z);
        hop = 0.055 * Math.sin(Math.PI * u);
        run = 1;
        stride = s * 24;
        size = 1 - smooth(win(u, 0.72, 1));
        lean = 0.25;
        flat = guard = whirl = 0;
      } else {
        const u = win(s, ...GO.land);
        hero.position.lerpVectors(gate, w.spot, easeOut(u));
        hop = 0.07 * Math.sin(Math.PI * u);
        size = smooth(win(u, 0, 0.3));
        guard = Math.sin(Math.PI * u) * 0.8;
        if (u >= 1) hop = 0;
      }
    }
    hero.visible = size > 0.01;
    hero.scale.setScalar(Math.max(0.01, size));
    hero.position.y += hop + 0.0035 * Math.abs(Math.sin(stride)) * run + flat * 0.012;
    hero.quaternion.setFromAxisAngle(UP, turn).multiply(Q.setFromAxisAngle(X, lean * 0.72 * (1 - flat) + flat * 1.5));
    get('hips').rotation.x = lean * 0.4 * (1 - flat);
    get('skull').rotation.x = -lean * 0.35 * (1 - flat);
    const step = Math.sin(stride) * 0.95 * run;
    get('leg_l').rotation.x = step;
    get('leg_r').rotation.x = -step;
    const spin = this.t * 19;
    const swing = Math.sin(stride) * 0.6 * run * (1 - guard);
    get('arm_l').rotation.x = -guard * 1.75 - swing - whirl * spin;
    get('arm_r').rotation.x = -guard * 1.75 + swing + whirl * spin * 0.93;
    get('arm_l').rotation.z = -flat * 0.9;
    get('arm_r').rotation.z = flat * 0.9;
  }

  shadows(pen: ShadowPen) {
    // it floats: a soft shade far below it
    const y = this.id === 'windmill' ? 0.36 : 0.9;
    pen(0.12, 0, 0.72, 0.42, 0.5, y);
  }

  dispose() {
    this.gone = true;
    for (const w of Object.values(this.worlds)) if (w) w.dispose();
    super.dispose();
  }
}
