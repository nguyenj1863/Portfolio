import * as THREE from 'three';
import { createSolidMaterial } from '../stipple/materials';
import { createPicture, createPrint, loadPicture, rigid, type Fonts, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { TONE } from './kit';
import { POPUP, RINGS, drawBack, drawRings, popup, type Box, type Question } from './studypet.desktop';

/**
 * A question as a thing: a slab in the shape of the app's popup, tail and all.
 * Its front shows the real popup (pictures of the app: asked, an answer picked,
 * and what it says about each answer), its back the passage it was made from.
 * The node stands on the tip of the tail.
 */

/** metres per pixel of the popup */
const S = 1.08 / POPUP.w;
const EDGE = 4;
const THICK = 7;
const FRONT = (THICK / 2 + 1.4) * S;
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

export type Button = 'a' | 'b' | 'c' | 'check' | 'later' | 'skip' | 'close' | 'done';
export type Face = 'ask' | 'sel0' | 'sel1' | 'sel2' | '0' | '1' | '2';

/** the popup's outline, a little larger all round, standing on the tip of its tail */
function outline(h: number) {
  const x = POPUP.w / 2 + EDGE;
  const y0 = POPUP.tail - EDGE;
  const y1 = h + EDGE;
  const r = 12 + EDGE * 0.7;
  const s = new THREE.Shape();
  s.moveTo(-8 - EDGE, y0);
  s.lineTo(0, -EDGE * 1.5);
  s.lineTo(8 + EDGE, y0);
  s.lineTo(x - r, y0);
  s.absarc(x - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.absarc(x - r, y1 - r, r, 0, Math.PI / 2, false);
  s.absarc(-x + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

const BASE_H = 241;

export class Card {
  readonly node = new THREE.Group();
  /** catches the pointer wherever there is no button */
  readonly body: THREE.Mesh;
  readonly back: THREE.Mesh;
  readonly buttons = new Map<Button, THREE.Mesh>();
  q: Question | null = null;
  face: Face = 'ask';
  /** the popup's height in its own pixels */
  readonly tall = new Spring(BASE_H, { frequency: 5.5, damping: 0.72 });
  private readonly front: THREE.Mesh;
  private readonly slab: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly rings: Print;
  private readonly paper: Print;
  private readonly rest: Float32Array;
  private readonly pictures = new Map<string, Promise<THREE.Texture>>();
  private readonly ready = new Map<string, THREE.Texture>();
  private drawn = BASE_H;
  private over: Button | null = null;
  private glow = 0;

  constructor(
    private readonly fonts: Fonts,
    add: (m: THREE.ShaderMaterial) => THREE.ShaderMaterial,
  ) {
    const own = (m: THREE.ShaderMaterial) => add(rigid(m));
    const g = new THREE.ExtrudeGeometry(outline(BASE_H), { depth: THICK - 2, bevelThickness: 1, bevelSize: 1, bevelOffset: -1, bevelSegments: 1, curveSegments: 6 });
    g.translate(0, 0, -(THICK - 2) / 2);
    g.scale(S, S, S);
    (g.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.rest = new Float32Array(g.getAttribute('position').array);
    this.slab = new THREE.Mesh(g, own(createSolidMaterial({ face: TONE.green, side: ['#17A862', '#0E7F4A'], spec: 0.2 })));
    this.node.add(this.slab);

    this.front = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 6, 6), own(createPicture(new THREE.Texture(), { transparent: true, gloss: 0.12 })));
    this.front.renderOrder = 4;
    this.node.add(this.front);

    this.paper = createPrint(POPUP.w, POPUP.most, 2);
    this.back = new THREE.Mesh(new THREE.PlaneGeometry((POPUP.w - 6) * S, 1, 4, 4), own(createPicture(this.paper.texture, { lit: 0.35 })));
    this.back.rotation.y = Math.PI;
    this.node.add(this.back);

    this.rings = createPrint(RINGS.w, RINGS.h, 2);
    this.rings.draw((c) => drawRings(c));
    const ring = own(createPicture(this.rings.texture, { transparent: true }));
    ring.depthWrite = false;
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ring);
    this.ring.renderOrder = 5;
    this.ring.visible = false;
    this.node.add(this.ring);

    this.body = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), UNSEEN);
    this.node.add(this.body);
    for (const id of ['a', 'b', 'c', 'check', 'later', 'skip', 'close', 'done'] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), UNSEEN);
      this.buttons.set(id, m);
      this.node.add(m);
    }
    this.node.visible = false;
    this.stretch(true);
  }

  // -------------------------------------------------------------------------
  // its pictures
  // -------------------------------------------------------------------------

  private load(q: Question, face: Face) {
    const key = `${q.id}-${face}`;
    let p = this.pictures.get(key);
    if (!p) {
      p = loadPicture(`/images/stage/study-pet/${key}.webp`);
      p.then((t) => this.ready.set(key, t)).catch(() => this.pictures.delete(key));
      this.pictures.set(key, p);
    }
    return p;
  }

  /** fetch a question's popup; the rest of its pictures follow while it is being read */
  async prepare(q: Question) {
    await this.load(q, 'ask');
  }

  /** this question from now on; the pictures of the ones before are let go */
  async write(q: Question) {
    await this.prepare(q);
    this.q = q;
    this.paper.draw((g, w, h) => drawBack(g, w, h, q, this.fonts));
    this.show('ask');
    this.tall.snap(popup(!!q.tall, false).h);
    for (const [key, p] of [...this.pictures]) {
      if (key.startsWith(q.id)) continue;
      this.pictures.delete(key);
      this.ready.delete(key);
      p.then((t) => t.dispose()).catch(() => {});
    }
    for (const f of ['sel0', 'sel1', 'sel2', '0', '1', '2'] as const) this.load(q, f).catch(() => {});
  }

  show(face: Face) {
    const q = this.q;
    if (!q) return;
    this.face = face;
    const key = `${q.id}-${face}`;
    const u = (this.front.material as THREE.ShaderMaterial).uniforms;
    const t = this.ready.get(key);
    if (t) u.uMap.value = t;
    else
      this.load(q, face)
        .then((late) => {
          if (this.q === q && this.face === face) u.uMap.value = late;
        })
        .catch(() => {});
    this.tall.target = popup(!!q.tall, this.answered).h;
    this.arrange();
  }

  get answered() {
    return this.face === '0' || this.face === '1' || this.face === '2';
  }

  // -------------------------------------------------------------------------
  // its buttons
  // -------------------------------------------------------------------------

  private place(m: THREE.Mesh, [x, y, w, h]: Box, high: number, z: number) {
    m.position.set((x + w / 2 - POPUP.w / 2) * S, (high - y - h / 2) * S, z);
    m.scale.set(w * S, h * S, 1);
  }

  private arrange() {
    const spots = popup(!!this.q?.tall, this.answered);
    const live: [Button, Box][] = this.answered
      ? [['done', spots.done], ['close', spots.close]]
      : [['a', spots.options[0]], ['b', spots.options[1]], ['c', spots.options[2]], ['later', spots.later], ['skip', spots.skip], ['close', spots.close], ...(this.face !== 'ask' ? ([['check', spots.check]] as [Button, Box][]) : [])];
    for (const [id, m] of this.buttons) {
      const at = live.find((x) => x[0] === id);
      if (at) {
        m.layers.enable(0);
        this.place(m, at[1], spots.h, FRONT + 0.006);
      } else m.layers.disableAll();
    }
    this.hover(this.over && live.some((x) => x[0] === this.over) ? this.over : null);
  }

  hover(id: Button | null) {
    this.over = id;
    if (!id) return;
    const spots = popup(!!this.q?.tall, this.answered);
    const box = id === 'a' ? spots.options[0] : id === 'b' ? spots.options[1] : id === 'c' ? spots.options[2] : spots[id];
    const kind = box[2] > 200 ? 'option' : box[2] > 80 ? 'wide' : box[2] > 30 ? 'small' : 'icon';
    const [x, y, w, h] = RINGS[kind];
    const grow = 3;
    this.place(this.ring, [box[0] - grow, box[1] - grow, box[2] + grow * 2, box[3] + grow * 2], spots.h, FRONT + 0.003);
    (this.ring.material as THREE.ShaderMaterial).uniforms.uCrop.value.set(x / RINGS.w, 1 - (y + h) / RINGS.h, w / RINGS.w, h / RINGS.h);
  }

  // -------------------------------------------------------------------------
  // where it is
  // -------------------------------------------------------------------------

  /** from the tip of its tail to its middle, unscaled */
  get middle() {
    return ((this.tall.value + POPUP.tail) / 2) * S;
  }

  get width() {
    return POPUP.w * S;
  }

  /** what its front shows now */
  get picture() {
    return (this.front.material as THREE.ShaderMaterial).uniforms.uMap.value as THREE.Texture;
  }

  /** standing on its tail */
  stand(tip: THREE.Vector3, q: THREE.Quaternion, s: number) {
    this.node.position.copy(tip);
    this.node.quaternion.copy(q);
    this.node.scale.setScalar(s);
  }

  /** in flight: placed by its middle */
  fly(at: THREE.Vector3, q: THREE.Quaternion, s: number) {
    this.node.quaternion.copy(q);
    this.node.scale.setScalar(s);
    this.node.position.set(0, -this.middle * s, 0).applyQuaternion(q).add(at);
  }

  private stretch(force = false) {
    const h = this.tall.value;
    if (!force && Math.abs(h - this.drawn) < 0.05) return;
    this.drawn = h;
    const p = this.slab.geometry.getAttribute('position') as THREE.BufferAttribute;
    const up = (h - BASE_H) * S;
    const half = 120 * S;
    for (let i = 0; i < p.count; i++) {
      const y = this.rest[i * 3 + 1];
      if (y > half) p.setY(i, y + up);
    }
    p.needsUpdate = true;
    this.slab.geometry.computeBoundingSphere();
    this.front.position.set(0, (h / 2) * S, FRONT);
    this.front.scale.set(POPUP.w * S, h * S, 1);
    const low = POPUP.tail + 3;
    this.back.position.set(0, ((h - 3 + low) / 2) * S, -FRONT);
    this.back.scale.set(1, (h - 3 - low) * S, 1);
    // the paper is as long as the longest popup: what isn't needed is above the edge
    (this.back.material as THREE.ShaderMaterial).uniforms.uCrop.value.set(0, 0, 1, (h - 3 - low) / POPUP.most);
    this.body.position.set(0, (h / 2) * S, FRONT + 0.002);
    this.body.scale.set(POPUP.w * S, h * S, 1);
  }

  update(dt: number) {
    if (!this.tall.settled) this.tall.step(dt);
    this.stretch();
    const to = this.over ? 1 : 0;
    this.glow += (to - this.glow) * (1 - Math.exp(-Math.max(dt, 0.008) * 22));
    this.ring.visible = this.glow > 0.02;
    (this.ring.material as THREE.ShaderMaterial).uniforms.uFade.value = this.glow;
  }

  dispose() {
    for (const p of this.pictures.values()) p.then((t) => t.dispose()).catch(() => {});
    this.paper.texture.dispose();
    this.rings.texture.dispose();
    this.node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
}
