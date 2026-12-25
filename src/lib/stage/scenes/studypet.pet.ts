import * as THREE from 'three';
import { createPicture, createPrint, type Print } from '../stipple/picture';
import { Spring } from '../../motion/spring';

/**
 * The pet, as the app draws it: its own animation frames (one sheet,
 * public/images/stage/study-pet/pet.webp) on a sheet that always faces the
 * viewer. It is a drawing, and stays one when it climbs out of the screen.
 *
 * The characters are third-party artwork that the app uses; see
 * docs/ASSETS.md for where they come from.
 */

const COLS = 10;
const ROWS = 8;

export type Clip = 'stomp' | 'twirl' | 'skip' | 'idle' | 'wave' | 'fall';
interface Reel {
  /** frames on the sheet, and how long each stays (ms) */
  frames: [number, number][];
  /** the side of a cell, in pet heights */
  cell: number;
}

const range = (from: number, n: number, ms: number): [number, number][] => Array.from({ length: n }, (_, i) => [from + i, ms]);
const TWIRL = 32;
const REELS: Record<Clip, Reel> = {
  stomp: { frames: range(12, 20, 62), cell: 1.1 },
  twirl: { frames: range(TWIRL, 22, 44).map(([f, ms], i) => [f, i === 18 ? 210 : ms]), cell: 1.19 },
  skip: { frames: range(0, 12, 100), cell: 1.75 },
  idle: { frames: [[TWIRL + 18, 1500], [TWIRL + 16, 110], [TWIRL + 18, 900], [TWIRL + 16, 90], [TWIRL + 18, 70], [TWIRL + 16, 90]], cell: 1.19 },
  wave: { frames: [[TWIRL + 16, 120], [TWIRL + 17, 170], [TWIRL + 18, 170], [TWIRL + 17, 170], [TWIRL + 18, 170], [TWIRL + 17, 170], [TWIRL + 18, 900]], cell: 1.19 },
  fall: { frames: [[TWIRL + 13, 200]], cell: 1.19 },
};

/** the pet as a sticker, for the back of the laptop */
export function sticker(sheet: THREE.Texture, own: (m: THREE.ShaderMaterial) => THREE.ShaderMaterial) {
  const m = own(createPicture(sheet, { transparent: true, lit: 0.8, gloss: 0.3 }));
  const frame = TWIRL + 18;
  m.uniforms.uCrop.value.set((frame % COLS) / COLS, 1 - (Math.floor(frame / COLS) + 1) / ROWS, 1 / COLS, 1 / ROWS);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), m);
  o.name = 'pet_sticker';
  o.renderOrder = 3;
  return o;
}

/** a soft blob under it */
function drawShadow(g: CanvasRenderingContext2D, w: number, h: number) {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  r.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  r.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
}

export class Pet {
  /** at its feet */
  readonly node = new THREE.Group();
  /** what the pointer meets */
  readonly body: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  clip: Clip = 'idle';
  /** its height (m) */
  size = 0.18;
  /** 1: part of the screen, 0: out in the room, where it turns to the viewer */
  flat = 1;
  readonly squash = new Spring(1, { frequency: 4.6, damping: 0.26 });
  readonly lean = new Spring(0, { frequency: 2.2, damping: 0.22 });
  private readonly sprite: THREE.Mesh;
  private readonly blob: Print;
  private clock = 0;
  private at = 0;
  private rounds = 0;
  private then: (() => void) | null = null;
  private drawn = -1;

  constructor(
    readonly sheet: THREE.Texture,
    own: (m: THREE.ShaderMaterial) => THREE.ShaderMaterial,
  ) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, 0.5, 0);
    const m = own(createPicture(sheet, { transparent: true, twoSided: true }));
    this.sprite = new THREE.Mesh(g, m);
    this.sprite.renderOrder = 7;
    this.node.add(this.sprite);
    const b = new THREE.PlaneGeometry(0.86, 0.98);
    b.translate(0, 0.49, 0.004);
    this.body = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    this.node.add(this.body);
    this.blob = createPrint(64, 64, 1);
    this.blob.draw((c, w, h) => drawShadow(c, w, h));
    const s = own(createPicture(this.blob.texture, { transparent: true }));
    s.depthWrite = false;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), s);
    this.shadow.renderOrder = 2;
    this.draw(0);
  }

  get p() {
    return this.node.position;
  }

  /** `times` rounds of a clip and then something else; without it, the clip goes on */
  play(clip: Clip, times = 0, then?: () => void) {
    if (this.clip !== clip || times) {
      this.at = 0;
      this.clock = 0;
    }
    this.clip = clip;
    this.rounds = times;
    this.then = then ?? null;
  }

  private draw(frame: number) {
    if (frame === this.drawn) return;
    this.drawn = frame;
    (this.sprite.material as THREE.ShaderMaterial).uniforms.uCrop.value.set((frame % COLS) / COLS, 1 - (Math.floor(frame / COLS) + 1) / ROWS, 1 / COLS, 1 / ROWS);
  }

  /** `yaw` turns it to the viewer, `ground` is the height of what is under it (null: nothing) */
  update(dt: number, yaw: number, ground: number | null, rate = 1) {
    const reel = REELS[this.clip];
    this.clock += dt * 1000 * rate;
    let guard = 0;
    while (this.clock >= reel.frames[this.at][1] && guard++ < 40) {
      this.clock -= reel.frames[this.at][1];
      this.at++;
      if (this.at < reel.frames.length) continue;
      this.at = 0;
      if (this.rounds > 0 && --this.rounds === 0) {
        const then = this.then;
        this.then = null;
        if (then) {
          then();
          break;
        }
      }
    }
    this.draw(REELS[this.clip].frames[Math.min(this.at, REELS[this.clip].frames.length - 1)][0]);
    this.squash.step(dt);
    this.lean.step(dt);
    const cell = REELS[this.clip].cell * this.size;
    const s = Math.min(1.35, Math.max(0.6, this.squash.value));
    this.sprite.scale.set(cell / Math.sqrt(s), cell * s, 1);
    this.body.scale.set(this.size, this.size, 1);
    this.node.rotation.set(0, -yaw * (1 - this.flat), this.lean.value);
    const u = (this.shadow.material as THREE.ShaderMaterial).uniforms;
    if (ground === null || this.flat > 0.5) this.shadow.visible = false;
    else {
      const up = Math.max(0, this.p.y - ground);
      this.shadow.visible = up < 0.9;
      this.shadow.position.set(this.p.x, ground + 0.0035, this.p.z);
      const k = this.size * (1.05 + up * 0.7);
      this.shadow.scale.set(k, 1, k * 0.52);
      u.uFade.value = 0.85 / (1 + up * 3.4);
    }
  }

  dispose() {
    this.blob.texture.dispose();
    this.sheet.dispose();
    this.sprite.geometry.dispose();
    this.body.geometry.dispose();
    this.shadow.geometry.dispose();
  }
}
