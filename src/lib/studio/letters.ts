import * as THREE from 'three';
import { createMaterial, createOutline, addOutlineNormals, adoptAO, type StudioMaterial } from './materials';
import { Spring } from '../motion/spring';

/**
 * Extruded, bevelled lettering that lives in the slot at the front of the
 * turntable. A word is a row of glyph meshes (shared geometry per character)
 * clipped by the ledge, so letters rise out of the deck instead of fading in.
 * Every letter has its own springs: words can flip in or out at any moment,
 * bounce when a control is nudged, or wind backwards when the record is
 * scratched, and a new word can interrupt an old one mid-flight.
 */

const NAMES: Record<string, string> = { '-': 'dash', '&': 'amp', "'": 'apos', '.': 'dot', '!': 'excl', '?': 'quest' };
const TRACK = 0.07;
const SPACE = 0.3;
const SHADE = new THREE.Color('#8e8d8b');
const SHADE_LIT = new THREE.Color('#c4420c');

interface Glyph {
  geo: THREE.BufferGeometry;
  advance: number;
}

class Letter {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly mat: StudioMaterial;
  readonly hull: THREE.Mesh;
  /** 0 = below the ledge, 1 = standing */
  readonly rise = new Spring(0, { frequency: 1.5, damping: 0.62 });
  /** rotation about Y in turns */
  readonly spin = new Spring(0, { frequency: 1.3, damping: 0.7 });
  /** tip about X (radians) */
  readonly tip = new Spring(0, { frequency: 1.8, damping: 0.55 });
  /** vertical bounce (cap heights) */
  readonly hop = new Spring(0, { frequency: 3.2, damping: 0.35 });
  readonly color = new Spring(0, { frequency: 2.5, damping: 1 });
  delay = 0;
  queued: (() => void) | null = null;
  constructor(glyph: Glyph, mat: StudioMaterial, outline: THREE.ShaderMaterial, readonly x: number, readonly width: number) {
    this.mat = mat;
    this.mesh = new THREE.Mesh(glyph.geo, mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.hull = new THREE.Mesh(glyph.geo, outline);
    this.mesh.add(this.hull);
    // pivot at the glyph's centre bottom
    this.mesh.position.x = -width / 2;
    this.group.add(this.mesh);
  }
}

export class Lettering {
  /** set while a set that is leaving ticks: the word now belongs to the next chapter */
  hushed = false;
  readonly group = new THREE.Group();
  private glyphs = new Map<string, Glyph>();
  private words: { letters: Letter[]; text: string; leaving: boolean; age: number }[] = [];
  readonly clip: THREE.Plane;
  private accent = new THREE.Color('#ff681c');
  private base = new THREE.Color('#efeeea');
  /** cap height in metres and the widest a word may be */
  cap = 0.13;
  maxWidth = 1.34;
  visible = true;

  constructor(gltfScene: THREE.Object3D, readonly surfaceY: number) {
    gltfScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const ch = (m.userData.char as string) ?? m.name.replace(/^G_/, '');
      const geo = m.geometry;
      adoptAO(geo);
      addOutlineNormals(geo);
      this.glyphs.set(ch, { geo, advance: (m.userData.advance as number) ?? 0.8 });
    });
    // clip everything below the ledge top (world plane updated in update())
    this.clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    // One letter of each kind, never shown. Words are built as they are shown, so without these
    // the studio's precompile (Engine.precompile) would find no letters, and a word's first
    // appearance would wait for its shaders; these also keep the shaders alive between words.
    const kinds = new Map<string, Glyph>();
    for (const g of this.glyphs.values()) kinds.set(Object.keys(g.geo.attributes).sort().join(), g);
    for (const g of kinds.values()) {
      const probe = this.letter(g, 0, g.advance);
      probe.group.visible = false;
      this.group.add(probe.group);
    }
  }

  private letter(g: Glyph, x: number, w: number) {
    const mat = createMaterial('Letter', { ao: !!g.geo.getAttribute('aoAttr') });
    mat.clippingPlanes = [this.clip];
    const ol = createOutline({ smoothNormals: true, width: 1.5 });
    ol.clippingPlanes = [this.clip];
    return new Letter(g, mat, ol, x, w);
  }

  private glyph(ch: string) {
    return this.glyphs.get(ch) ?? this.glyphs.get(NAMES[ch] ?? '') ?? null;
  }

  private build(text: string) {
    const chars = [...text.toUpperCase()];
    let width = 0;
    const items: { ch: string; x: number; w: number; g: Glyph | null }[] = [];
    for (const ch of chars) {
      if (ch === ' ') {
        width += SPACE;
        continue;
      }
      const g = this.glyph(ch);
      const w = g?.advance ?? 0.6;
      items.push({ ch, x: width, w, g });
      width += w + TRACK;
    }
    width -= TRACK;
    const scale = Math.min(this.cap, this.maxWidth / Math.max(0.1, width));
    const letters: Letter[] = [];
    for (const it of items) {
      if (!it.g) continue;
      const L = this.letter(it.g, it.x, it.w);
      L.group.position.x = (it.x + it.w / 2 - width / 2) * scale;
      L.group.scale.setScalar(scale);
      this.group.add(L.group);
      letters.push(L);
    }
    return letters;
  }

  /**
   * Replace the current word. Old letters tip back into the slot while the
   * new ones flip up, staggered from the centre outward (or left to right).
   */
  show(text: string, opts: { stagger?: number; from?: 'left' | 'center'; spin?: number; delay?: number; instant?: boolean } = {}) {
    if (this.hushed) return;
    const current = this.words.find((w) => !w.leaving);
    if (current && current.text === text) return;
    for (const w of this.words) {
      if (w.leaving) continue;
      w.leaving = true;
      w.letters.forEach((L, i) => {
        L.delay = opts.instant ? 0 : i * 0.025;
        L.queued = () => {
          L.rise.target = 0;
          L.tip.target = -0.9;
          L.rise.config = { frequency: 2.2, damping: 0.9 };
        };
      });
    }
    const letters = this.build(text);
    const n = letters.length;
    const stagger = opts.stagger ?? 0.045;
    letters.forEach((L, i) => {
      const order = opts.from === 'left' ? i : Math.abs(i - (n - 1) / 2);
      L.delay = opts.instant ? 0 : (opts.delay ?? 0.12) + order * stagger;
      L.spin.snap(opts.spin ?? -0.5);
      L.tip.snap(0.6);
      L.rise.snap(opts.instant ? 1 : 0);
      if (opts.instant) {
        L.spin.snap(0);
        L.tip.snap(0);
      }
      L.queued = () => {
        L.rise.target = 1;
        L.spin.target = 0;
        L.tip.target = 0;
      };
    });
    this.words.push({ letters, text, leaving: false, age: 0 });
  }

  /** remove every word at once (the intro rebuilds it) */
  clear() {
    for (const w of this.words) {
      for (const L of w.letters) {
        this.group.remove(L.group);
        L.mat.dispose();
        (L.hull.material as THREE.Material).dispose();
      }
    }
    this.words = [];
  }

  /** the scratch gag: letters wind backwards with the record, then spring home */
  windBack(amount: number) {
    const w = this.words.find((x) => !x.leaving);
    if (!w) return;
    w.letters.forEach((L, i) => {
      L.spin.velocity -= amount * (0.9 + 0.25 * Math.sin(i * 1.7));
    });
  }

  /** a bounce travelling along the word; optional accent flash */
  bounce(strength = 1, accent = false, from = 0) {
    if (this.hushed) return;
    const w = this.words.find((x) => !x.leaving);
    if (!w) return;
    const n = w.letters.length;
    w.letters.forEach((L, i) => {
      const d = Math.abs(i - from * (n - 1));
      L.delay = Math.max(L.delay, d * 0.05);
      L.queued = () => {
        L.hop.velocity += 2.6 * strength;
        if (accent) {
          L.color.value = 1;
          L.color.target = 0;
        }
      };
    });
  }

  /** tint one letter (used when the character points at the typography) */
  highlight(i: number, v: number) {
    if (this.hushed) return;
    const w = this.words.find((x) => !x.leaving);
    const L = w?.letters[i];
    if (L) L.color.target = v;
  }

  get letters() {
    return this.words.find((x) => !x.leaving)?.letters ?? [];
  }

  setReveal(v: number) {
    for (const w of this.words) for (const L of w.letters) L.mat.uniforms.uReveal.value = v;
  }

  update(dt: number) {
    this.group.updateMatrixWorld(true);
    // ledge plane in world space
    const p = new THREE.Vector3(0, this.surfaceY, 0).applyMatrix4(this.group.parent?.matrixWorld ?? new THREE.Matrix4());
    this.clip.set(new THREE.Vector3(0, 1, 0), -p.y + 0.0005);
    for (const w of this.words) {
      w.age += dt;
      let alive = false;
      for (const L of w.letters) {
        if (L.delay > 0) {
          L.delay -= dt;
          if (L.delay <= 0 && L.queued) {
            L.queued();
            L.queued = null;
          }
        } else if (L.queued) {
          L.queued();
          L.queued = null;
        }
        L.rise.step(dt);
        L.spin.step(dt);
        L.tip.step(dt);
        L.hop.step(dt);
        L.color.step(dt);
        const r = L.rise.value;
        L.group.position.y = (r - 1) * 1.25 * L.group.scale.y + L.hop.value * 0.18 * L.group.scale.y;
        L.mesh.rotation.set(0, 0, 0);
        L.group.rotation.set(L.tip.value * (1 - Math.min(1, r)) + L.tip.value * 0.25, L.spin.value * Math.PI * 2, 0);
        const c = L.color.value;
        L.mat.uniforms.uColor.value.copy(this.base).lerp(this.accent, c);
        L.mat.uniforms.uShade.value.copy(SHADE).lerp(SHADE_LIT, c);
        L.group.visible = this.visible && (r > -0.05 || L.queued !== null);
        if (!w.leaving || r > 0.01 || L.delay > 0) alive = true;
      }
      if (w.leaving && !alive) {
        for (const L of w.letters) {
          this.group.remove(L.group);
          L.mat.dispose();
          (L.hull.material as THREE.Material).dispose();
        }
        w.letters.length = 0;
      }
    }
    this.words = this.words.filter((w) => w.letters.length > 0 || !w.leaving);
  }
}
