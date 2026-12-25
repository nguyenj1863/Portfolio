import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import { createPicture, createPrint, type Fonts } from '../stipple/picture';

/**
 * A keyboard: all of its caps in one mesh, printed from one small picture. A
 * key that goes down moves its own corners, so sixty keys cost one draw call.
 */

export type CapTone = 'light' | 'grey' | 'green';

export interface KeySpec {
  /** what it types: a letter, or '\b', '\n', ' ' and so on */
  c: string;
  /** how many keys wide */
  w?: number;
  /** what is printed on it, where that isn't what it types, and a small line under that */
  text?: string;
  sub?: string;
  tone?: CapTone;
}

export interface Key {
  c: string;
  text: string;
  sub?: string;
  tone: CapTone;
  /** its middle, and its width (metres; x to the right, z toward whoever types) */
  x: number;
  z: number;
  w: number;
  /** its part of the picture: column, row and how many columns */
  cell: [number, number, number];
}

export interface Board {
  keys: Key[];
  /** from one key to the next, the gap between them, and how far they stand up */
  pitch: number;
  gap: number;
  high: number;
  cols: number;
  rows: number;
}

const TONES: Record<CapTone, { face: string; side: string; ink: string }> = {
  light: { face: '#F7F7F3', side: '#C9CBC6', ink: '#151816' },
  grey: { face: '#C3C8C3', side: '#949A95', ink: '#1C211D' },
  green: { face: '#17B268', side: '#0F7D48', ink: '#06110B' },
};
const ORDER: CapTone[] = ['light', 'grey', 'green'];
/** what these keys of the visitor's own keyboard are called here */
const CALLED: Record<string, string> = { Enter: '\n', Backspace: '\b', Escape: '\x1b' };
const PX = 64;

/** rows of keys, each centred (and moved by `shift` keys, as rows on keyboards are) */
export function layKeys(rows: { keys: KeySpec[]; shift?: number }[], pitch: number, gap: number, high: number, cols = 8): Board {
  const keys: Key[] = [];
  let n = 0;
  rows.forEach(({ keys: row, shift = 0 }, r) => {
    const all = row.reduce((a, k) => a + (k.w ?? 1), 0);
    let x = -all / 2 + shift;
    for (const k of row) {
      const w = k.w ?? 1;
      const text = k.text ?? (k.c === ' ' ? '' : k.c);
      const wide = text.length > 2 ? 2 : 1;
      if ((n % cols) + wide > cols) n += cols - (n % cols);
      keys.push({ c: k.c, text, sub: k.sub, tone: k.tone ?? 'light', x: (x + w / 2) * pitch, z: (r - (rows.length - 1) / 2) * pitch, w: w * pitch - gap, cell: [n % cols, Math.floor(n / cols), wide] });
      n += wide;
      x += w;
    }
  });
  return { keys, pitch, gap, high, cols, rows: Math.ceil(n / cols) + 1 };
}

export class Keyboard {
  readonly mesh: THREE.Mesh;
  private readonly springs: Spring[];
  private readonly rest: Float32Array;
  /** how many of the keys so far were meant to write something */
  private meant = 0;

  constructor(
    readonly board: Board,
    fonts: Fonts,
    own: (m: THREE.ShaderMaterial) => THREE.ShaderMaterial,
  ) {
    const { keys, cols, rows } = board;
    this.springs = keys.map(() => new Spring(0, { frequency: 7.5, damping: 0.55 }));
    const caps = createPrint(cols * PX, rows * PX, 1);
    caps.draw((g) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const k of keys) {
        const [c, r, wide] = k.cell;
        const t = TONES[k.tone];
        g.fillStyle = t.face;
        g.fillRect(c * PX, r * PX, wide * PX, PX);
        g.fillStyle = t.ink;
        g.font = fonts.sans(k.text.length > 2 ? 720 : 700, k.text.length > 2 ? 34 : 38);
        g.fillText(k.text, (c + wide / 2) * PX, (r + (k.sub ? 0.4 : 0.55)) * PX);
        if (!k.sub) continue;
        g.font = fonts.sans(640, 17);
        g.fillText(k.sub, (c + wide / 2) * PX, (r + 0.8) * PX);
      }
      // the last row: plain colours for the sides
      ORDER.forEach((tone, i) => {
        g.fillStyle = TONES[tone].side;
        g.fillRect(i * 2 * PX, (rows - 1) * PX, 2 * PX, PX);
      });
    });

    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], t: [number, number, number, number]) => {
      const k = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      for (let i = 0; i < 4; i++) nor.push(...n);
      // cells are counted from the top of the picture
      const [c0, r0, cw, ch] = t;
      const [u0, u1, v0, v1] = [c0 / cols, (c0 + cw) / cols, 1 - (r0 + ch) / rows, 1 - r0 / rows];
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    const inset = board.pitch * 0.087;
    for (const key of keys) {
      const w = key.w / 2;
      const d = (board.pitch - board.gap) / 2;
      const [x0, x1, z0, z1] = [key.x - w, key.x + w, key.z - d, key.z + d];
      const [a0, a1, b0, b1] = [x0 + inset, x1 - inset, z0 + inset * 0.7, z1 - inset * 1.3];
      const y = board.high;
      const b = 0.002;
      const plain: [number, number, number, number] = [ORDER.indexOf(key.tone) * 2 + 0.5, rows - 0.7, 1, 0.4];
      // a letter keeps its shape on a wide key
      const [c, r, wide] = key.cell;
      const face = (a1 - a0) / (b1 - b0) / wide;
      const m = Math.max(0, (face - 1) / 2) * wide;
      quad([a0 + (m * (b1 - b0)), y, b1], [a1 - (m * (b1 - b0)), y, b1], [a1 - (m * (b1 - b0)), y, b0], [a0 + (m * (b1 - b0)), y, b0], [0, 1, 0], [c + 0.04, r + 0.04, wide - 0.08, 0.92]);
      quad([x0, b, z1], [x1, b, z1], [a1, y, b1], [a0, y, b1], [0, 0.32, 0.95], plain);
      quad([x1, b, z0], [x0, b, z0], [a0, y, b0], [a1, y, b0], [0, 0.2, -0.98], plain);
      quad([x1, b, z1], [x1, b, z0], [a1, y, b0], [a1, y, b1], [0.95, 0.32, 0], plain);
      quad([x0, b, z0], [x0, b, z1], [a0, y, b1], [a0, y, b0], [-0.95, 0.32, 0], plain);
      // and the face goes on in its own colour to both sides of it
      const blank: [number, number, number, number] = [c + 0.03, r + 0.04, 0.03, 0.1];
      quad([a0, y, b1], [a0 + (m * (b1 - b0)), y, b1], [a0 + (m * (b1 - b0)), y, b0], [a0, y, b0], [0, 1, 0], blank);
      quad([a1 - (m * (b1 - b0)), y, b1], [a1, y, b1], [a1, y, b0], [a1 - (m * (b1 - b0)), y, b0], [0, 1, 0], blank);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    this.rest = new Float32Array(pos);
    this.mesh = new THREE.Mesh(g, own(createPicture(caps.texture, { lit: 0.9 })));
    this.mesh.name = 'caps';
  }

  /** the key nearest to a point of the board (in the mesh's own frame) */
  at(p: { x: number; z: number }) {
    let best = 0;
    let near = 9;
    this.board.keys.forEach((k, i) => {
      const d = Math.max(0, Math.abs(p.x - k.x) - k.w / 2) + Math.max(0, Math.abs(p.z - k.z) - this.board.pitch / 2);
      if (d < near) {
        near = d;
        best = i;
      }
    });
    return best;
  }

  find(c: string) {
    return this.board.keys.findIndex((k) => k.c === c);
  }

  /** a key of the visitor's own keyboard: what it types here, and the key that goes down with it (-1: this one has none like it) */
  typed(k: string): { i: number; c: string } | null {
    const c = CALLED[k] ?? (k.length === 1 ? k.toUpperCase() : '');
    return c ? { i: this.find(c), c } : null;
  }

  /**
   * A key is about to go down, by the pointer or on the visitor's own keyboard. True: what is
   * written so far goes first. A click is how people choose a keyboard, and the letter under
   * it is not how their sentence begins. Two clicks are somebody who types with the pointer.
   */
  begins(text: string, own: boolean) {
    if (!text) this.meant = 0;
    const fresh = own && this.meant < 2;
    this.meant = own ? 2 : this.meant + 1;
    return fresh && !!text;
  }

  /** a tap: it goes down and comes back by itself */
  tap(i: number, k = 1) {
    this.springs[i]?.kick(-46 * k);
  }

  update(dt: number) {
    let moved = false;
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = this.rest.length / 3 / this.springs.length;
    this.springs.forEach((s, i) => {
      if (Math.abs(s.value) < 1e-3 && Math.abs(s.velocity) < 1e-2) return;
      s.step(dt);
      moved = true;
      const d = Math.min(0.002, Math.max(-0.012, s.value * 0.012));
      for (let k = i * n; k < i * n + n; k++) pos.setY(k, Math.max(-0.002, this.rest[k * 3 + 1] + d));
    });
    if (moved) pos.needsUpdate = true;
  }

  dispose() {
    ((this.mesh.material as THREE.ShaderMaterial).uniforms.uMap.value as THREE.Texture).dispose();
  }
}
