import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { smooth, win } from './motion';
import { BOARD, LCD, REPLIES, drawBoard, drawLcd, type Row, type Tier } from './aasha.screens';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Aasha: a phone with keys, and the dashboard of a health worker.
 *
 * The phone asks how somebody feels. Press 1, 2 or 3 and the answer goes over
 * to the dashboard as a green pulse along a line of dots, where that
 * patient's row changes and takes its place in the list, most urgent first.
 */

/** the patient who holds the phone */
const HER = 7;
const DOTS = 17;
/** how long an answer is on its way (s) */
const WAY = 0.95;
/** how far a key goes down (m) */
const DEPTH = 0.017;

const V = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const C = new THREE.Color();
const PLAIN = new THREE.Color('#9AA09B');
const LIVE = new THREE.Color('#16834C');

export async function createAasha(ctx: SceneContext): Promise<StageScene> {
  const s = new Aasha(ctx, 0);
  await s.build();
  return s;
}

class Aasha extends Sculpture {
  private fonts!: Fonts;
  private lcd!: Print;
  private board!: Print;
  private lamp!: THREE.MeshBasicMaterial;
  private dotsLine!: THREE.InstancedMesh;
  private readonly spots: THREE.Vector3[] = [];
  /** answers on their way: how far, and which */
  private pulses: { u: number; reply: Tier }[] = [];
  private rows: Row[] = [];
  private readonly keys: { mesh: THREE.Mesh; z: number; down: Spring; near: number }[] = [];
  private hovered = -1;
  private flash = 0;
  private turnOf = 0;
  private stale = true;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.76, el: 11 } : { top: 1.74, el: 11 };
  }

  async build() {
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'aasha'), printFonts()]);
    kit.root.updateMatrixWorld(true);
    // from the tip of the aerial over to the lamp on the dashboard
    const from = V.set(0.225, 1.7, -0.01).applyMatrix4(kit.get('phone').matrixWorld).clone();
    const to = new THREE.Vector3().setFromMatrixPosition(kit.get('lamp').matrixWorld);
    this.use(kit);
    this.fonts = fonts;
    this.lcd = createPrint(LCD.w, LCD.h, 1);
    this.board = createPrint(BOARD.w, BOARD.h, 1);
    kit.get('lcd').material = kit.own(createPicture(this.lcd.texture, { gloss: 0.16 }));
    kit.get('screen').material = kit.own(createPicture(this.board.texture, { gloss: 0.06 }));
    this.lamp = new THREE.MeshBasicMaterial({ color: PLAIN });
    kit.get('lamp').material = this.lamp;

    const top = new THREE.Vector3(from.x + (to.x - from.x) * 0.46, Math.max(from.y, to.y) + 0.42, (from.z + to.z) / 2);
    const curve = new THREE.QuadraticBezierCurve3(from.addScaledVector(V.set(0, 1, 0), 0.045), top, to.clone().add(V.set(0, 0.06, 0)));
    this.spots.push(...curve.getSpacedPoints(DOTS - 1));
    this.dotsLine = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial(), DOTS);
    this.dotsLine.frustumCulled = false;
    this.art.add(this.dotsLine);

    for (let i = 0; i < 12; i++) {
      const mesh = kit.get(`key_${i}`);
      this.keys.push({ mesh, z: mesh.position.z, down: new Spring(0, { frequency: 7.5, damping: 0.55 }), near: 0 });
      this.part(mesh.name, { cursor: 'pointer', hover: (on) => (this.hovered = on ? i : this.hovered === i ? -1 : this.hovered), click: () => this.press(i) });
    }
    const ok = kit.get('ok');
    this.keys.push({ mesh: ok, z: ok.position.z, down: new Spring(0, { frequency: 7.5, damping: 0.55 }), near: 0 });
    this.part('ok', { cursor: 'pointer', hover: (on) => (this.hovered = on ? 12 : this.hovered === 12 ? -1 : this.hovered), click: () => this.press(12) });
    // a key is small on a phone: anywhere on this one answers too, with the next key in turn
    this.part(['case', 'frame', 'lcd', 'side'], { cursor: 'pointer', click: () => this.press(12) });
    REPLIES.forEach((r, i) => this.actions.push({ id: `reply${i}`, label: `Reply “${r.text}” on the phone`, run: () => this.press(i) }));
    this.lay();
  }

  /** nobody has answered yet */
  private lay() {
    this.tasks.clear();
    this.pulses = [];
    this.flash = 0;
    this.rows = [
      { id: 3, tier: 1, at: 0, fresh: 0 },
      { id: 12, tier: 0, at: 1, fresh: 0 },
      { id: HER, tier: null, at: 2, fresh: 0 },
    ];
    this.ask();
    this.stale = true;
    this.pose();
  }

  private ask(pick = -1) {
    this.lcd.draw((g, w, h) => drawLcd(g, w, h, false, pick, this.fonts));
  }

  // -------------------------------------------------------------------------
  // an answer
  // -------------------------------------------------------------------------

  private press(i: number) {
    this.keys[i].down.velocity += 46;
    // the green key gives the answers one after another
    const reply = i === 12 ? this.turnOf : i;
    if (reply > 2) return;
    this.turnOf = (reply + 1) % 3;
    this.send(reply as Tier);
  }

  private send(reply: Tier) {
    if (this.reduced) {
      this.lcd.draw((g, w, h) => drawLcd(g, w, h, true, -1, this.fonts));
      this.arrive(reply);
      for (const r of this.rows) r.at = this.place(r);
      return;
    }
    this.ask(reply);
    this.tasks.after('sent', 0.2, () => this.lcd.draw((g, w, h) => drawLcd(g, w, h, true, -1, this.fonts)));
    this.tasks.after('ask', 2.6, () => this.ask());
    this.tasks.after(`go${this.now.toFixed(3)}`, 0.16, () => this.pulses.push({ u: 0, reply }));
  }

  private arrive(reply: Tier) {
    const row = this.rows.find((r) => r.id === HER)!;
    row.tier = reply;
    row.fresh = 1;
    this.flash = 1;
    this.stale = true;
    this.ctx.say(`Patient ${HER} answered “${REPLIES[reply].text}”. The dashboard now shows: ${REPLIES[reply].status}.`);
  }

  /** where a row belongs: the most urgent first, whoever hasn't answered last, the newest before the others */
  private place(row: Row) {
    const rank = (r: Row) => (r.tier ?? -1) + (r.id === HER ? 0.5 : 0);
    return this.rows.filter((r) => rank(r) > rank(row)).length;
  }

  protected begin(mode: EnterMode) {
    this.lay();
    this.turnOf = 0;
    // the first time somebody answers
    if (mode === 'first') this.tasks.after('first', 0.6, () => this.press(0));
  }

  protected tick(dt: number, _m: Motion) {
    this.keys.forEach((k, i) => {
      k.near = toward(k.near, this.hovered === i ? 1 : 0, 16, dt);
      k.down.step(dt);
    });
    for (const p of this.pulses) p.u += dt / WAY;
    const there = this.pulses.filter((p) => p.u >= 1);
    this.pulses = this.pulses.filter((p) => p.u < 1);
    for (const p of there) this.arrive(p.reply);
    this.flash = Math.max(0, this.flash - dt * 0.9);
    for (const r of this.rows) {
      const to = this.place(r);
      const was = r.at + r.fresh;
      // it is read where it is, and then takes its place
      if (r.fresh < 0.86 || !this.rows.some((x) => x.fresh >= 0.86)) r.at = Math.abs(to - r.at) < 0.003 ? to : toward(r.at, to, 9, dt);
      r.fresh = Math.max(0, r.fresh - dt * 0.5);
      if (was !== r.at + r.fresh) this.stale = true;
    }
    this.pose();
  }

  private pose() {
    for (const k of this.keys) k.mesh.position.z = k.z - Math.max(-0.001, Math.min(1, k.down.value * 0.9 + k.near * 0.22)) * DEPTH;
    this.spots.forEach((at, i) => {
      const u = i / (DOTS - 1);
      let k = 0;
      // a short tail behind it
      for (const p of this.pulses) {
        const d = smooth(p.u) * 1.16 - 0.08 - u;
        k = Math.max(k, d > 0 ? 1 - win(d, 0, 0.24) : 1 - win(-d, 0, 0.06));
      }
      M.compose(at, Q, V.setScalar(0.0105 + 0.0125 * k));
      this.dotsLine.setMatrixAt(i, M);
      this.dotsLine.setColorAt(i, C.copy(PLAIN).lerp(LIVE, Math.min(1, k * 1.6)));
    });
    this.dotsLine.instanceMatrix.needsUpdate = true;
    this.dotsLine.instanceColor!.needsUpdate = true;
    this.lamp.color.copy(PLAIN).lerp(LIVE, Math.min(1, this.flash * 2));
    if (this.stale) {
      this.stale = false;
      this.board.draw((g, w, h) => drawBoard(g, w, h, this.rows, this.fonts));
    }
  }

  assemble(k: number) {
    super.assemble(k);
    this.dotsLine.visible = k > 0.9;
  }

  shadows(pen: ShadowPen) {
    pen(-0.6, -0.1, 0.45, 0.27, (-15 * Math.PI) / 180, 0.95, 1);
    pen(0.74, -0.2, 0.31, 0.21, (15 * Math.PI) / 180, 0.9, 1);
  }

  dispose() {
    this.dotsLine.geometry.dispose();
    (this.dotsLine.material as THREE.Material).dispose();
    this.dotsLine.dispose();
    this.lamp.dispose();
    this.lcd.texture.dispose();
    this.board.texture.dispose();
    super.dispose();
  }
}
