import * as THREE from 'three';
import type { IconType } from 'react-icons';
import { TECH, type TechId } from '@/content/tech';
import { createLetterMaterial } from './type';
import { createLabelMaterial, drawLabel, iconSvg, techIconSvg, type LabelMaterial } from './label';

/**
 * The technologies of a scene as small physical objects that float around
 * the artwork: each a thick extruded container (a bookmark, a keycap, an SMS
 * bubble...) in the same material as the lettering, carrying its icon and
 * name. They drift on slow curved paths, keep their faces turned to the
 * viewer, pass behind the artwork where their path takes them, pause and turn
 * emerald when hovered, and fly in and out with their scene.
 *
 * The page lists the same technologies in HTML; these are the picture. A
 * keycap can also be just a key (a legend, with or without a glyph): it is
 * pressed, not spun, when clicked. Other containers can carry a legend too
 * (a collectible coin with a figure on it).
 */

export type Container = 'bookmark' | 'tag' | 'keycap' | 'block' | 'slot' | 'note' | 'card' | 'bubble' | 'pill' | 'sign' | 'tab' | 'gem' | 'coin';

export interface Placement {
  /** the technology it carries */
  id?: TechId;
  /** or a key's legend, and an optional glyph above it */
  legend?: string;
  glyph?: IconType;
  /** a smaller second line under the legend */
  sub?: string;
  /** where it floats (scene units) */
  at: [number, number, number];
  /** its place on portrait screens (default: drawn in toward the middle) */
  compact?: [number, number, number];
  /** radii of its drift (x, y, z) */
  orbit?: [number, number, number];
  speed?: number;
  /** resting roll in radians */
  tilt?: number;
  scale?: number;
  /** for containers that come in more than one shape (notes and cards) */
  kind?: Container;
  /** a sign that stands in the scene: `at` is the foot of its pole, which stays upright */
  planted?: boolean;
  /** a sign's pole, before scaling (default 0.42) */
  pole?: number;
}

const STACKED: Container[] = ['keycap', 'slot', 'note', 'gem', 'coin'];
const STILL: [number, number, number] = [0, 0, 0];

interface Item {
  p: Placement;
  kind: Container;
  group: THREE.Group;
  body: THREE.Mesh;
  label: THREE.Mesh;
  mat: LabelMaterial;
  solid: THREE.ShaderMaterial;
  at: THREE.Vector3;
  compact: THREE.Vector3;
  from: THREE.Vector3;
  phase: number;
  hover: number;
  want: number;
  spin: number;
  spinV: number;
  press: number;
}

const LH = 0.1; // row label height
const SH = 0.27; // stacked label height
const D = 0.034; // depth before bevel
const BEVEL = 0.009;

export function rrect(w: number, h: number, r: number, s = new THREE.Shape()) {
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** the container's outline, and where (x) the label's centre sits on it */
function outline(kind: Container, lw: number, lh: number, pole = 0.42): { shape: THREE.Shape; dx: number; extra?: (g: THREE.Group, m: THREE.Material) => void } {
  const px = 0.034;
  const py = 0.022;
  const w = lw + px * 2;
  const h = lh + py * 2;
  switch (kind) {
    case 'bookmark': {
      // an index ribbon with a swallowtail end
      const n = h * 0.42;
      const W = w + n;
      const s = new THREE.Shape();
      s.moveTo(-W / 2, -h / 2);
      s.lineTo(W / 2 - 0.012, -h / 2);
      s.quadraticCurveTo(W / 2, -h / 2, W / 2, -h / 2 + 0.012);
      s.lineTo(W / 2, h / 2 - 0.012);
      s.quadraticCurveTo(W / 2, h / 2, W / 2 - 0.012, h / 2);
      s.lineTo(-W / 2, h / 2);
      s.lineTo(-W / 2 + n, 0);
      s.lineTo(-W / 2, -h / 2);
      return { shape: s, dx: n / 2 };
    }
    case 'tag': {
      // an inspection tag: chamfered end with an eyelet
      const c = h * 0.38;
      const W = w + c * 1.1;
      const s = new THREE.Shape();
      s.moveTo(-W / 2 + c, -h / 2);
      s.lineTo(W / 2 - 0.012, -h / 2);
      s.quadraticCurveTo(W / 2, -h / 2, W / 2, -h / 2 + 0.012);
      s.lineTo(W / 2, h / 2 - 0.012);
      s.quadraticCurveTo(W / 2, h / 2, W / 2 - 0.012, h / 2);
      s.lineTo(-W / 2 + c, h / 2);
      s.lineTo(-W / 2, h / 2 - c);
      s.lineTo(-W / 2, -h / 2 + c);
      s.lineTo(-W / 2 + c, -h / 2);
      const hole = new THREE.Path();
      hole.absarc(-W / 2 + c * 0.72, 0, h * 0.13, 0, Math.PI * 2, true);
      s.holes.push(hole);
      return { shape: s, dx: (c * 1.1) / 2 };
    }
    case 'block': {
      // a programming block: a notch on top, a tab underneath
      const r = 0.02;
      const x0 = -w / 2;
      const y0 = -h / 2;
      const nx = x0 + 0.05;
      const nw = 0.07;
      const nd = 0.02;
      const s = new THREE.Shape();
      s.moveTo(x0 + r, y0);
      s.lineTo(nx, y0);
      s.lineTo(nx + 0.012, y0 - nd);
      s.lineTo(nx + nw - 0.012, y0 - nd);
      s.lineTo(nx + nw, y0);
      s.lineTo(x0 + w - r, y0);
      s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
      s.lineTo(x0 + w, y0 + h - r);
      s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
      s.lineTo(nx + nw, y0 + h);
      s.lineTo(nx + nw - 0.012, y0 + h - nd);
      s.lineTo(nx + 0.012, y0 + h - nd);
      s.lineTo(nx, y0 + h);
      s.lineTo(x0 + r, y0 + h);
      s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
      s.lineTo(x0, y0 + r);
      s.quadraticCurveTo(x0, y0, x0 + r, y0);
      return { shape: s, dx: 0 };
    }
    case 'bubble': {
      const s = rrect(w, h, h * 0.42);
      const tail = new THREE.Shape();
      tail.moveTo(-w / 2 + h * 0.3, -h / 2 + 0.01);
      tail.lineTo(-w / 2 + h * 0.05, -h / 2 - h * 0.32);
      tail.lineTo(-w / 2 + h * 0.75, -h / 2 + 0.01);
      return {
        shape: s,
        dx: 0,
        extra: (g, m) => {
          const tg = new THREE.ExtrudeGeometry(tail, { depth: D, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL * 0.6, bevelSegments: 2, curveSegments: 6 });
          tg.translate(0, 0, -D / 2);
          const t = new THREE.Mesh(tg, m);
          g.add(t);
        },
      };
    }
    case 'pill':
      return { shape: rrect(w + h * 0.3, h, h / 2), dx: 0 };
    case 'sign':
      return {
        shape: rrect(w, h, 0.016),
        dx: 0,
        extra: (g, m) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, pole, 14), m);
          post.position.set(0, -h / 2 - pole / 2, -D / 2 - 0.016);
          g.add(post);
        },
      };
    case 'tab': {
      // a browser tab: slanted sides, rounded top corners
      const W = w + 0.06;
      const s = new THREE.Shape();
      s.moveTo(-W / 2, -h / 2);
      s.lineTo(W / 2, -h / 2);
      s.lineTo(W / 2 - 0.03, h / 2 - 0.016);
      s.quadraticCurveTo(W / 2 - 0.034, h / 2, W / 2 - 0.05, h / 2);
      s.lineTo(-W / 2 + 0.05, h / 2);
      s.quadraticCurveTo(-W / 2 + 0.034, h / 2, -W / 2 + 0.03, h / 2 - 0.016);
      s.lineTo(-W / 2, -h / 2);
      return { shape: s, dx: 0 };
    }
    case 'gem': {
      // a cut gem: an elongated hexagon, its bevel cut as one facet all round
      const c = h * 0.34;
      const W = w + c * 1.2;
      const s = new THREE.Shape();
      s.moveTo(-W / 2 + c, -h / 2);
      s.lineTo(W / 2 - c, -h / 2);
      s.lineTo(W / 2, 0);
      s.lineTo(W / 2 - c, h / 2);
      s.lineTo(-W / 2 + c, h / 2);
      s.lineTo(-W / 2, 0);
      s.lineTo(-W / 2 + c, -h / 2);
      return { shape: s, dx: 0 };
    }
    case 'coin': {
      // a game coin: a disc with a raised rim round its face
      const r = Math.max(w, h) * 0.56;
      const s = new THREE.Shape();
      s.absarc(0, 0, r, 0, Math.PI * 2, false);
      return {
        shape: s,
        dx: 0,
        extra: (g, m) => {
          const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.9, 0.011, 8, 56), m);
          rim.position.z = (D * 1.3) / 2 + BEVEL * 1.4;
          g.add(rim);
        },
      };
    }
    case 'keycap':
    case 'slot':
    case 'note': {
      const side = Math.max(w, h);
      return { shape: rrect(side, side, kind === 'note' ? 0.006 : kind === 'keycap' ? 0.04 : 0.03), dx: 0 };
    }
    case 'card':
    default:
      return { shape: rrect(w, h, 0.012), dx: 0 };
  }
}

const V = new THREE.Vector3();

export class TechObjects {
  readonly group = new THREE.Group();
  readonly pickables: THREE.Object3D[] = [];
  private items: Item[] = [];
  private appear = 0;
  private compact = false;
  private t = 0;

  private constructor(private readonly camera: THREE.Camera) {
    this.group.name = 'tech';
  }

  static async create(kind: Container, places: Placement[], camera: THREE.Camera) {
    const o = new TechObjects(camera);
    await Promise.all(places.map((p, i) => o.add(p.kind ?? kind, p, i)));
    o.items.sort((a, b) => places.indexOf(a.p) - places.indexOf(b.p));
    return o;
  }

  private async add(kind: Container, p: Placement, i: number) {
    const stack = STACKED.includes(kind);
    const icon = p.id ? techIconSvg(p.id) : p.glyph ? iconSvg(p.glyph) : null;
    const label = await drawLabel({ text: p.id ? TECH[p.id].label : (p.legend ?? ''), sub: p.sub, icon, layout: stack ? 'stack' : 'row', px: 64 });
    // a stacked label without a glyph is one line: as tall as the text in a stacked label with one
    // (a second line makes it taller in proportion)
    const lh = (stack ? (icon ? SH : SH * 0.5) : LH) * (p.sub && stack ? 1.18 : 1);
    const lw = lh * label.aspect;
    const { shape, dx, extra } = outline(kind, lw, lh, p.pole);
    const deep = kind === 'keycap' ? D * 2.2 : kind === 'gem' ? D * 1.5 : kind === 'coin' ? D * 1.3 : kind === 'note' || kind === 'card' ? D * 0.5 : D;
    // keycaps are rounded; a gem's edge is one flat facet; a coin's is milled round
    const bevel =
      kind === 'keycap'
        ? { t: BEVEL * 2.2, s: BEVEL * 1.6, n: 4 }
        : kind === 'gem'
          ? { t: BEVEL * 2.6, s: BEVEL * 2.6, n: 1 }
          : kind === 'coin'
            ? { t: BEVEL * 1.4, s: BEVEL, n: 3 }
            : { t: BEVEL, s: BEVEL * 0.8, n: 2 };
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: deep,
      bevelEnabled: true,
      bevelThickness: bevel.t,
      bevelSize: bevel.s,
      bevelSegments: bevel.n,
      curveSegments: kind === 'coin' ? 40 : 10,
    });
    geo.translate(0, 0, -deep / 2);
    const solid = createLetterMaterial();
    const body = new THREE.Mesh(geo, solid);
    body.name = `tech:${p.id ?? p.legend}`;
    const mat = createLabelMaterial(label.texture, true);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), mat);
    plane.position.set(dx, 0, deep / 2 + bevel.t + 0.0015);
    plane.renderOrder = 4;
    const g = new THREE.Group();
    g.add(body, plane);
    extra?.(g, solid);
    if (p.planted) {
      // stand it on its foot: the group turns about the pole, and grows out of the ground
      const lift = new THREE.Vector3(0, lh / 2 + 0.022 + (p.pole ?? 0.42), D / 2 + 0.016);
      for (const c of g.children) c.position.add(lift);
    }
    g.scale.setScalar(p.scale ?? 1);
    this.group.add(g);
    const at = new THREE.Vector3(...p.at);
    const compact = p.compact ? new THREE.Vector3(...p.compact) : p.planted ? at.clone() : new THREE.Vector3(p.at[0] * 0.68, p.at[1], p.at[2]);
    // arrive from outside the composition, on the side where it floats
    const from = new THREE.Vector3(Math.sign(at.x || 1) * 0.9, 0.15, 0.3);
    this.items.push({ p, kind, group: g, body, label: plane, mat, solid, at, compact, from, phase: i * 1.7 + 0.4, hover: 0, want: 0, spin: 0, spinV: 0, press: 0 });
    this.pickables.push(body);
  }

  setCompact(c: boolean) {
    this.compact = c;
  }

  setPresence(appear: number) {
    this.appear = appear;
  }

  owns(o: THREE.Object3D) {
    return this.items.some((it) => it.body === o);
  }

  hover(o: THREE.Object3D | null) {
    for (const it of this.items) it.want = it.body === o ? 1 : 0;
  }

  /** a click: the object spins once (a keycap is pressed); returns what was clicked */
  poke(o: THREE.Object3D): Placement | null {
    const it = this.items.find((x) => x.body === o);
    if (!it) return null;
    if (it.kind === 'keycap') it.press = 1;
    else it.spinV += 14;
    return it.p;
  }

  /** keyboard focus in the page's list lights up the matching object */
  focus(id: TechId | null) {
    for (const it of this.items) it.want = it.p.id === id ? 1 : 0;
  }

  update(dt: number) {
    // the stage's own labels (labels.ts) have taken over
    this.group.visible = false;
    if (dt >= 0) return;
    this.t += dt;
    const t = this.t;
    const cam = this.camera.position;
    const n = this.items.length;
    this.items.forEach((it, i) => {
      const k = Math.min(1, Math.max(0, this.appear * (1 + n * 0.07) - i * 0.07));
      const e = 1 - Math.pow(1 - k, 3);
      it.group.visible = k > 0.002;
      if (!it.group.visible) return;
      it.hover += (it.want - it.hover) * Math.min(1, dt * 9);
      it.spinV *= Math.exp(-dt * 3);
      it.spin += it.spinV * dt;
      // settle the spin to the nearest whole turn
      const whole = Math.round(it.spin / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(it.spinV) < 1.2) it.spin += (whole - it.spin) * Math.min(1, dt * 6);
      const base = this.compact ? it.compact : it.at;
      const planted = !!it.p.planted;
      const o = planted ? STILL : (it.p.orbit ?? [0.05, 0.035, 0.06]);
      const w = (it.p.speed ?? 0.32) * (1 - it.hover * 0.85);
      const ph = it.phase;
      const still = 1 - it.hover * 0.85;
      V.set(
        base.x + Math.sin(t * w + ph) * o[0] * still,
        base.y + Math.sin(t * w * 1.37 + ph * 1.3) * o[1] * still,
        base.z + Math.cos(t * w + ph) * o[2] * still,
      );
      if (planted) it.group.position.copy(V);
      else {
        it.group.position.copy(V).addScaledVector(it.from, (1 - e) * 1.1);
        it.group.position.y -= (1 - e) * 0.25;
      }
      // face the viewer, with a little life when not hovered
      const dx = cam.x - it.group.position.x;
      const dz = cam.z - it.group.position.z;
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.atan2(it.group.position.y - cam.y, Math.hypot(dx, dz)) * 0.7;
      const wob = (1 - it.hover);
      const turn = it.spin - it.hover * 0.28 * Math.sign(it.group.position.x || 1);
      // a planted sign stays upright and only turns a little on its pole
      if (planted) it.group.rotation.set(0, yaw + Math.sin(t * 0.5 + ph * 2) * 0.07 * wob + turn, 0, 'YXZ');
      else it.group.rotation.set(
        pitch + Math.sin(t * 0.7 + ph) * 0.06 * wob,
        yaw + Math.sin(t * 0.5 + ph * 2) * 0.22 * wob + (1 - e) * 2.2 + turn,
        (it.p.tilt ?? 0) * wob + Math.sin(t * 0.8 + ph) * 0.05 * wob,
        'YXZ',
      );
      // a pressed key goes in and comes back
      if (it.press > 0) {
        it.press = Math.max(0, it.press - dt * 3.4);
        it.group.translateZ(-Math.sin(it.press * Math.PI) * 0.05);
      }
      it.group.scale.setScalar((it.p.scale ?? 1) * (planted ? e : 0.35 + 0.65 * e) * (1 + 0.08 * it.hover));
      it.mat.uniforms.uHover.value = Math.max(it.hover, Math.sin(it.press * Math.PI));
      it.mat.uniforms.uOpacity.value = Math.min(1, Math.max(0, (k - 0.25) / 0.5));
      it.solid.uniforms.uTint.value = Math.max(it.hover * 0.12, Math.sin(it.press * Math.PI) * 0.4);
    });
  }

  dispose() {
    for (const it of this.items) {
      it.group.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
      it.mat.uniforms.uMap.value.dispose();
      it.mat.dispose();
      it.solid.dispose();
    }
  }
}
