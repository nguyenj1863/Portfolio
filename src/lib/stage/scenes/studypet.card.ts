import * as THREE from 'three';
import { createInkMaterial } from '../stipple/ink';
import { createPicture, createPrint, type Fonts, type Print } from '../stipple/picture';
import { CARD, drawCard, rows, type Asked, type Question } from './studypet.page';

/** A question as a thing: a slab in the shape of the app's question window, tail and all. Its node is at the tip of the tail. */

/** metres per unit of its drawing */
const S = 1.06 / CARD.w;
const TAIL = 44;
const THICK = 0.026;
const RIM = 9;
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

const SIZE = { mid: new THREE.Vector3(), w: 0, h: 0 };

/** how far left of its middle the tail is (in its own units) */
const TAIL_X = -CARD.w * 0.3;
const SMALL_X = CARD.w * 0.08;

function outline(h: number, small: boolean, rim = RIM) {
  const at = small ? SMALL_X : TAIL_X;
  const x0 = -CARD.w / 2 - at - rim;
  const x1 = CARD.w / 2 - at + rim;
  const y0 = TAIL - rim;
  const y1 = TAIL + h + rim;
  const r = 36 + rim;
  const s = new THREE.Shape();
  const tip = (RIM - rim) * 1.5;
  s.moveTo(-32 - rim * 0.4, y0);
  s.lineTo(-4, tip + 4);
  s.quadraticCurveTo(0, tip, 4, tip + 4);
  s.lineTo(32 + rim * 0.4, y0);
  s.lineTo(x1 - r, y0);
  s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

/** the drawing covers its front, but for the rim (in the tail its lowest line goes on) */
function face(h: number, small: boolean) {
  const g = new THREE.ShapeGeometry(outline(h, small, 0), 8);
  const at = small ? SMALL_X : TAIL_X;
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + at) / CARD.w + 0.5, Math.max(0.002, (p.getY(i) - TAIL) / h));
  return g;
}

export class Card {
  readonly node = new THREE.Group();
  readonly answers: THREE.Mesh[] = [];
  private readonly slab: THREE.Mesh;
  private readonly front: THREE.Mesh;
  private readonly prints: Record<'wide' | 'small', Print>;
  private readonly shapes: Record<'wide' | 'small', { slab: THREE.BufferGeometry; front: THREE.BufferGeometry }>;
  private small = false;
  private seen = '';
  private written: Question | null = null;

  constructor(
    private readonly fonts: Fonts,
    own: (m: THREE.ShaderMaterial) => THREE.ShaderMaterial,
  ) {
    const make = (small: boolean) => {
      const h = small ? CARD.small : CARD.h;
      const slab = new THREE.ExtrudeGeometry(outline(h, small), { depth: THICK / S - 6, bevelThickness: 3, bevelSize: 3, bevelOffset: -3, bevelSegments: 2, curveSegments: 10 });
      slab.translate(0, 0, -(THICK / S - 6) / 2);
      slab.scale(S, S, S);
      const front = face(h, small);
      front.scale(S, S, S);
      front.translate(0, 0, THICK / 2 + 0.0015);
      return { slab, front };
    };
    this.shapes = { wide: make(false), small: make(true) };
    this.prints = { wide: createPrint(CARD.w, CARD.h, 1), small: createPrint(CARD.w, CARD.small, 1) };
    this.slab = new THREE.Mesh(this.shapes.wide.slab, own(createInkMaterial({ light: ['#C9CEC9', '#C9CEC9'], dark: ['#4C5651', '#4C5651'], edge: 0.2 })));
    this.front = new THREE.Mesh(this.shapes.wide.front, own(createPicture(this.prints.wide.texture)));
    this.slab.name = 'card';
    this.front.name = 'card_front';
    this.node.add(this.slab, this.front);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), UNSEEN);
      m.name = `answer_${i}`;
      this.answers.push(m);
      this.node.add(m);
    }
    this.lay();
  }

  /** its middle (from the tip of the tail), and how large it is (m) */
  get size() {
    const h = this.small ? CARD.small : CARD.h;
    SIZE.mid.set(-(this.small ? SMALL_X : TAIL_X) * S, (TAIL + h / 2) * S, 0);
    SIZE.w = CARD.w * S;
    SIZE.h = h * S;
    return SIZE;
  }

  /** how far above the tip of its tail it reaches (m) */
  get rises() {
    return (TAIL + (this.small ? CARD.small : CARD.h) + RIM) * S;
  }

  /** what catches the pointer beside the answers */
  get body() {
    return this.slab;
  }

  /** a phone has another card: larger answers, and its tail in the middle */
  fit(small: boolean) {
    if (small === this.small) return;
    this.small = small;
    this.lay();
    this.seen = '';
  }

  private lay() {
    const { slab, front } = this.shapes[this.small ? 'small' : 'wide'];
    this.slab.geometry = slab;
    this.front.geometry = front;
    (this.front.material as THREE.ShaderMaterial).uniforms.uMap.value = this.prints[this.small ? 'small' : 'wide'].texture;
    const h = this.small ? CARD.small : CARD.h;
    rows(this.small).forEach((r, i) => {
      const m = this.answers[i];
      m.scale.set(r.w * S, (r.h + 10) * S, 1);
      m.position.set((r.x + r.w / 2 - CARD.w / 2 - (this.small ? SMALL_X : TAIL_X)) * S, (TAIL + h - r.y - r.h / 2) * S, THICK / 2 + 0.006);
    });
  }

  draw(q: Question, a: Asked) {
    const key = `${a.tried.join()}|${a.known}|${a.over}`;
    if (q === this.written && key === this.seen) return;
    this.written = q;
    this.seen = key;
    this.prints[this.small ? 'small' : 'wide'].draw((g, w, h) => drawCard(g, w, h, q, a, this.small, this.fonts));
  }

  dispose() {
    for (const p of Object.values(this.prints)) p.texture.dispose();
    for (const s of Object.values(this.shapes)) {
      s.slab.dispose();
      s.front.dispose();
    }
    for (const m of this.answers) m.geometry.dispose();
  }
}
