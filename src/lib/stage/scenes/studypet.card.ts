import * as THREE from 'three';
import { createInkMaterial } from '../stipple/ink';
import { createPicture, createPrint, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { CARD, QUESTIONS, STRIP, drawCard, drawStrip, tabOf, type Asked, type Question } from './studypet.page';

/**
 * A question as a thing: an index card of coloured board with the tab of its
 * subject, and three strips of paper on it, the answers. Its node is in the
 * middle of the card (the tab stands up from there).
 */

/** metres per unit of its drawing */
const S = 0.84 / CARD.w;
export const WIDE = CARD.w * S;
export const HIGH = CARD.h * S;
const THICK = 0.014;
const SLIP = 0.0085;
const R = 26;

/** the card's shape for a subject, in its own units, from its middle */
function outline(subject: number, inset = 0) {
  const { w, h, tab } = CARD;
  const t = tabOf(subject);
  const x0 = -w / 2 + inset;
  const x1 = w / 2 - inset;
  const y0 = -h / 2 + inset;
  const y1 = h / 2 - inset;
  const top = y1 + tab;
  const a = x0 + t.x;
  const b = a + t.w - inset * 2;
  const s = new THREE.Shape();
  s.moveTo(x0 + R, y0);
  s.lineTo(x1 - R, y0);
  s.absarc(x1 - R, y0 + R, R, -Math.PI / 2, 0, false);
  s.lineTo(x1, y1 - R);
  s.absarc(x1 - R, y1 - R, R, 0, Math.PI / 2, false);
  // up the side of the tab, over it and down again
  s.lineTo(b + 14, y1);
  s.quadraticCurveTo(b, y1, b - 5, y1 + 16);
  s.lineTo(b - 16, top - 22);
  s.quadraticCurveTo(b - 22, top, b - 44, top);
  s.lineTo(a + 44, top);
  s.quadraticCurveTo(a + 22, top, a + 16, top - 22);
  s.lineTo(a + 5, y1 + 16);
  s.quadraticCurveTo(a, y1, Math.max(a - 14, x0 + R), y1);
  s.lineTo(x0 + R, y1);
  s.absarc(x0 + R, y1 - R, R, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + R);
  s.absarc(x0 + R, y0 + R, R, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** the front of a shape, with the drawing on it */
function front(shape: THREE.Shape, w: number, h: number, low: number, z: number) {
  const g = new THREE.ShapeGeometry(shape, 6);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, (p.getY(i) - low) / h);
  return g.scale(S, S, S).translate(0, 0, z);
}

function board(shape: THREE.Shape, thick: number) {
  const d = thick / S - 4;
  return new THREE.ExtrudeGeometry(shape, { depth: d, bevelThickness: 2, bevelSize: 2, bevelOffset: -2, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -d / 2).scale(S, S, S);
}

export class Card {
  readonly node = new THREE.Group();
  readonly answers: THREE.Mesh[] = [];
  readonly slab: THREE.Mesh;
  private readonly front: THREE.Mesh;
  private readonly shapes: { slab: THREE.BufferGeometry; front: THREE.BufferGeometry }[];
  private readonly print: Print;
  private readonly strips: { node: THREE.Group; print: Print; up: Spring }[] = [];
  private written: Question | null = null;
  private seen = '';

  constructor(
    private readonly fonts: Fonts,
    own: (m: THREE.ShaderMaterial) => THREE.ShaderMaterial,
  ) {
    const tall = CARD.h + CARD.tab;
    this.shapes = [0, 1, 2, 3].map((i) => ({ slab: board(outline(i), THICK), front: front(outline(i, 5), CARD.w, tall, -CARD.h / 2, THICK / 2 + 0.0008) }));
    this.print = createPrint(CARD.w, tall, 1);
    const edge = own(createInkMaterial({ light: ['#D9CFBA', '#E4DBC8'], dark: ['#6E6452', '#8F846F'], from: 0.4, to: -0.4, soft: 0.8, edge: 0.1 }));
    this.slab = new THREE.Mesh(this.shapes[0].slab, edge);
    this.front = new THREE.Mesh(this.shapes[0].front, own(createPicture(this.print.texture, { lit: 0.5 })));
    this.slab.name = 'card';
    this.front.name = 'card_front';
    this.node.add(this.slab, this.front);
    const slip = new THREE.Shape();
    const [w, h, r] = [STRIP.w, STRIP.h, 12];
    slip.moveTo(-w / 2 + r, -h / 2);
    slip.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
    slip.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false);
    slip.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false);
    slip.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
    const under = board(slip, SLIP);
    const face = front(slip, w, h, -h / 2, SLIP / 2 + 0.0006);
    for (let i = 0; i < 3; i++) {
      const node = new THREE.Group();
      const print = createPrint(w, h, 1);
      const body = new THREE.Mesh(under, edge);
      body.name = `answer_${i}`;
      node.add(body, new THREE.Mesh(face, own(createPicture(print.texture, { lit: 0.35 }))));
      node.position.set((STRIP.x + w / 2 - CARD.w / 2) * S, (CARD.h / 2 - STRIP.y - h / 2 - i * (h + STRIP.gap)) * S, THICK / 2 + SLIP / 2);
      this.node.add(node);
      this.answers.push(body);
      this.strips.push({ node, print, up: new Spring(0, { frequency: 5, damping: 0.55 }) });
    }
  }

  /** `here` (0..1): how much of it is there: the answers come one after the other */
  update(dt: number, q: Question, a: Asked, here: number) {
    this.draw(q, a);
    this.strips.forEach(({ node, up }, i) => {
      const right = a.known && i === q.right;
      up.target = right ? 1.4 : a.tried.includes(i) || a.known ? -0.8 : a.over === i ? 1 : 0;
      up.step(dt);
      node.position.z = THICK / 2 + SLIP / 2 + Math.max(-SLIP * 0.8, up.value * 0.009);
      const k = Math.min(1, Math.max(0.001, here * 3 - i * 0.7));
      node.scale.set(k, k, 1);
      node.visible = k > 0.002;
    });
  }

  /** everything where it belongs, at once */
  settle(q: Question, a: Asked) {
    for (const { up } of this.strips) up.snap(0);
    this.update(0, q, a, 1);
  }

  private draw(q: Question, a: Asked) {
    const key = `${QUESTIONS.indexOf(q)}|${a.tried.join()}|${a.known}|${a.over}`;
    if (key === this.seen) return;
    const over = this.written === q && this.seen.replace(/\|-?\d+$/, '') === key.replace(/\|-?\d+$/, '');
    if (this.written?.subject !== q.subject) {
      this.slab.geometry = this.shapes[q.subject].slab;
      this.front.geometry = this.shapes[q.subject].front;
    }
    this.written = q;
    this.seen = key;
    if (!over) this.print.draw((g, w, h) => drawCard(g, w, h, q, a, this.fonts));
    this.strips.forEach((s, i) => s.print.draw((g, w, h) => drawStrip(g, w, h, q, a, i, this.fonts)));
  }

  dispose() {
    this.print.texture.dispose();
    for (const s of this.shapes) {
      s.slab.dispose();
      s.front.dispose();
    }
    this.answers[0].geometry.dispose();
    for (const s of this.strips) {
      s.print.texture.dispose();
      (s.node.children[1] as THREE.Mesh).geometry.dispose();
    }
  }
}
