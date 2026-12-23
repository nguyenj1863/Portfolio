import * as THREE from 'three';
import { GATHER_GLSL, PLACE_GLSL, POKE_GLSL, SHARED } from '../shared';
import { mulberry32 } from '../stipple/sample';

/**
 * The world behind the targets: a small landscape in pixels that has lost its
 * colours, as in the game. Where it is grey, each pixel is only a dot, larger
 * where it is brighter; where a shot lands it fills with its colour again.
 *
 * Every pixel belongs to one of three families (red, blue, green), because a
 * crystal gives back all of its own family at once.
 */

export const WORLD = { w: 104, h: 60 };
export type Family = 0 | 1 | 2;
/** the three crystals, in the colours of the game's title */
export const CRYSTAL = ['#FF5D5D', '#3FA3FF', '#35DB7A'] as const;

/** colours, each with its family */
const P: Record<string, [string, Family]> = {
  sky0: ['#2F47A8', 1],
  sky1: ['#3F6FD6', 1],
  sky2: ['#57A2EE', 1],
  sky3: ['#8CD0F5', 1],
  glow: ['#FFD3A1', 0],
  sun: ['#FFD23F', 0],
  sunny: ['#FFF0A6', 0],
  r1: ['#FF5D5D', 0],
  r2: ['#FF9F45', 0],
  r3: ['#FFDD45', 0],
  r4: ['#4FD477', 2],
  r5: ['#46B4FF', 1],
  r6: ['#9B6BFF', 1],
  cloud: ['#FFFFFF', 1],
  mist: ['#CFE4F8', 1],
  far0: ['#8577E6', 1],
  far1: ['#6457C4', 1],
  hill0: ['#46C98A', 2],
  hill1: ['#2FA76E', 2],
  hill2: ['#1F8656', 2],
  field0: ['#7BDD62', 2],
  field1: ['#55BE4E', 2],
  leaf: ['#1D9A5B', 2],
  leaf2: ['#38C978', 2],
  trunk: ['#8F5238', 0],
  lake: ['#2E92FF', 1],
  glint: ['#A9DBFF', 1],
  brick: ['#C8703F', 0],
  brick2: ['#F0A468', 0],
  coin: ['#FFCB2E', 0],
  coin2: ['#FFF3B8', 0],
  rose: ['#FF6E8E', 0],
  wall: ['#FFE6CF', 0],
  roof: ['#FF5D5D', 0],
  door: ['#7B3F56', 0],
};

type Paint = (x: number, y: number, w: number, h: number, c: string) => void;

/** the picture, seen at one of its two beats */
function paint(put: Paint, beat: 0 | 1) {
  const { w: W, h: H } = WORLD;
  const dot = (x: number, y: number, c: string) => put(x, y, 1, 1, c);
  const disc = (cx: number, cy: number, r: number, c: string) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.4) dot(x, y, c);
  };
  // the sky, in bands that are woven into each other
  const bands: [string, number][] = [['sky0', 0], ['sky1', 9], ['sky2', 19], ['sky3', 29], ['glow', 38]];
  bands.forEach(([c, y], i) => {
    put(0, y, W, (bands[i + 1]?.[1] ?? H) - y, c);
    if (i) for (let x = 0; x < W; x++) if (x % 2 === 0) dot(x, y - 1, c); else if (x % 4 === 1) dot(x, y - 2, c);
  });
  // the sun and its rays
  disc(82, 15, 6.4, 'sun');
  disc(81, 14, 3, 'sunny');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (beat ? Math.PI / 8 : 0);
    for (const r of [9.4, 10.6]) dot(Math.round(82 + Math.cos(a) * r), Math.round(15 + Math.sin(a) * r), 'sun');
  }
  // a rainbow from the lake to the hills
  ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'].forEach((c, i) => {
    const r = 38 - i * 1.6;
    for (let a = 0; a <= Math.PI; a += 0.008) for (const q of [0, 0.8]) dot(Math.round(44 + Math.cos(a) * (r - q) * 1.05), Math.round(48 - Math.sin(a) * (r - q)), c);
  });
  // clouds
  for (const [x, y] of [[12 + beat, 11], [58 - beat, 7], [94 + beat, 27]]) {
    put(x - 6, y, 13, 3, 'cloud');
    put(x - 3, y - 2, 7, 2, 'cloud');
    put(x - 1, y - 3, 3, 1, 'cloud');
    put(x - 6, y + 2, 13, 1, 'mist');
  }
  // mountains, hills
  const ridge = (f: (x: number) => number, c: string, top?: string) => {
    for (let x = 0; x < W; x++) {
      const y = Math.round(f(x));
      put(x, y, 1, H - y, c);
      if (top) put(x, y, 1, 2, top);
    }
  };
  ridge((x) => 41 - Math.max(0, 13 - Math.abs(x - 22) * 0.8) - Math.max(0, 9 - Math.abs(x - 46) * 0.62) - Math.max(0, 15 - Math.abs(x - 90) * 0.75), 'far1', 'far0');
  ridge((x) => 44 - 4 * Math.sin(x * 0.075 + 0.6) - 1.5 * Math.sin(x * 0.19), 'hill1', 'hill0');
  // a lake between them
  put(30, 45, 34, 6, 'lake');
  for (let i = 0; i < 7; i++) put(31 + ((i * 11 + beat * 3) % 30), 46 + (i % 4), 3, 1, 'glint');
  ridge((x) => 50 - 3 * Math.sin(x * 0.06 + 2.4) + 0.8 * Math.sin(x * 0.31), 'field1', 'field0');
  // trees
  for (const [x, y, s] of [[7, 49, 5], [15, 50, 4], [96, 47, 6], [88, 50, 4], [70, 50, 4]]) {
    put(x, y - 2, 2, 5, 'trunk');
    disc(x + 0.5, y - 3 - s, s, 'leaf');
    disc(x - 0.5, y - 4 - s, s * 0.55, 'leaf2');
  }
  // a house with a flag
  put(76, 41, 9, 9, 'wall');
  for (let i = 0; i < 6; i++) put(75 + i, 40 - i, 11 - i * 2, 1, 'roof');
  put(79, 45, 3, 5, 'door');
  put(80, 29, 1, 6, 'trunk');
  put(81, 29 + (beat ? 1 : 0), 4, 2, 'r1');
  put(81, 30, 2, 2, 'r1');
  // platforms in the air, with a coin on each
  for (const [x, y] of [[24, 31], [40, 24], [58, 30]]) {
    put(x, y, 11, 2, 'brick2');
    put(x, y + 2, 11, 2, 'brick');
    for (let i = 0; i < 3; i++) dot(x + 1 + i * 4, y + 3, 'brick2');
    const wide = beat ? 1 : 3;
    put(x + 5 - (wide >> 1), y - 6, wide, 4, 'coin');
    dot(x + 5, y - 5, 'coin2');
  }
  // flowers
  const rnd = mulberry32(11);
  for (let i = 0; i < 30; i++) {
    const x = Math.floor(rnd() * W);
    const y = 53 + Math.floor(rnd() * 6);
    dot(x, y, rnd() < 0.5 ? 'rose' : 'coin');
    dot(x, y + 1, 'hill2');
  }
}

const VERT = /* glsl */ `
${POKE_GLSL}
${PLACE_GLSL}
varying vec2 vUv;
void main() {
  vUv = uv;
  mat4 m = placeOf();
  gl_Position = projectionMatrix * viewMatrix * vec4(poked((m * vec4(position, 1.0)).xyz, normalize(mat3(m) * normal)), 1.0);
}
`;

const FRAG = /* glsl */ `
${GATHER_GLSL}
uniform sampler2D uArt;
uniform sampler2D uNext;
uniform sampler2D uMask;
uniform vec2 uSize;
uniform float uBeat;
varying vec2 vUv;
void main() {
  gather(gl_FragCoord.xy);
  vec2 px = vUv * uSize;
  vec2 wide = max(fwidth(px), vec2(1e-4));
  // hard pixels with soft edges, however large they are on the screen
  vec2 seam = floor(px + 0.5);
  vec2 at = (seam + clamp((px - seam) / wide, -0.5, 0.5)) / uSize;
  float m = texture2D(uMask, at).r;
  vec3 col = mix(texture2D(uArt, at).rgb, texture2D(uNext, at).rgb, uBeat * step(0.99, m));
  // without its colour a pixel is a dot, as large as it is bright
  float l = dot(pow(texture2D(uArt, (floor(px) + 0.5) / uSize).rgb, vec3(0.4545)), vec3(0.3, 0.59, 0.11));
  float r = 0.12 + 0.44 * l * l;
  float soft = max(wide.x, wide.y) * 0.75;
  float dot_ = 1.0 - smoothstep(r - soft, r + soft, length(fract(px) - 0.5));
  vec3 grey = vec3(0.008) + vec3(0.62, 0.63, 0.6) * dot_ * (0.28 + 0.5 * l);
  // it flares up for a moment as it turns
  vec3 c = mix(grey, col, smoothstep(0.25, 0.75, m)) + vec3(0.75) * m * (1.0 - m) * 2.4;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

export class World {
  readonly material: THREE.ShaderMaterial;
  /** how much of it has its colour, 0..1 */
  cover = 0;
  private readonly n = WORLD.w * WORLD.h;
  private readonly family = new Uint8Array(this.n);
  private readonly on = new Float32Array(this.n);
  private readonly to = new Uint8Array(this.n);
  private readonly due = new Float32Array(this.n).fill(Infinity);
  private readonly grain = new Float32Array(this.n);
  private readonly bytes = new Uint8Array(this.n);
  private readonly mask: THREE.DataTexture;
  private readonly art: THREE.Texture[];
  private clock = 0;
  private busy = false;

  constructor() {
    const { w, h } = WORLD;
    const rnd = mulberry32(5);
    for (let i = 0; i < this.n; i++) this.grain[i] = rnd();
    this.art = ([0, 1] as const).map((beat) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d')!;
      paint((x, y, a, b, c) => {
        g.fillStyle = P[c][0];
        g.fillRect(x, y, a, b);
        if (beat) return;
        for (let j = Math.max(0, y); j < Math.min(h, y + b); j++) for (let i = Math.max(0, x); i < Math.min(w, x + a); i++) this.family[j * w + i] = P[c][1];
      }, beat);
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      return t;
    });
    this.mask = new THREE.DataTexture(this.bytes, w, h, THREE.RedFormat);
    this.mask.minFilter = this.mask.magFilter = THREE.LinearFilter;
    this.mask.unpackAlignment = 1;
    this.mask.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({
      name: 'stage:world',
      uniforms: {
        uArt: { value: this.art[0] },
        uNext: { value: this.art[1] },
        uMask: { value: this.mask },
        uSize: { value: new THREE.Vector2(w, h) },
        uBeat: { value: 0 },
        uAppear: { value: 1 },
        uPoke: SHARED.uPoke,
        uPokeK: SHARED.uPokeK,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
  }

  /** what is at a point of the picture (u to the right, v up) */
  private cells(fn: (i: number, x: number, y: number) => void) {
    const { w, h } = WORLD;
    // the mask counts from the bottom, the picture from the top
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fn(y * w + x, x, y);
  }

  private recount() {
    let sum = 0;
    for (let i = 0; i < this.n; i++) sum += this.to[i];
    this.cover = sum / this.n;
    this.busy = true;
  }

  /** colour spreads from a point, `reach` pixels far */
  splash(u: number, v: number, reach: number, now = false) {
    const [cx, cy] = [u * WORLD.w, (1 - v) * WORLD.h];
    this.cells((i, x, y) => {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + this.grain[i] * 3;
      if (d > reach || this.to[i]) return;
      this.to[i] = 1;
      this.due[i] = now ? 0 : this.clock + d * 0.012;
    });
    this.recount();
  }

  /** a whole family gets its colour back, in a wave from a point */
  restore(family: Family, u: number, v: number, now = false) {
    const [cx, cy] = [u * WORLD.w, (1 - v) * WORLD.h];
    this.cells((i, x, y) => {
      if (this.family[i] !== family || this.to[i]) return;
      this.to[i] = 1;
      this.due[i] = now ? 0 : this.clock + (Math.hypot(x - cx, y - cy) + this.grain[i] * 5) * 0.0095;
    });
    this.recount();
  }

  /** and all of it goes again, from the top down */
  drain() {
    this.cells((i, _x, y) => {
      this.to[i] = 0;
      this.due[i] = this.clock + y * 0.021 + this.grain[i] * 0.45;
    });
    this.recount();
  }

  update(dt: number) {
    this.clock += dt;
    this.material.uniforms.uBeat.value = Math.floor(this.clock * 2.2) % 2;
    if (!this.busy) return;
    const { w, h } = WORLD;
    let left = false;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (this.due[i] === Infinity) continue;
        if (this.due[i] > this.clock) {
          left = true;
          continue;
        }
        const to = this.to[i];
        const step = this.due[i] === 0 ? 1 : dt * 5.5;
        const v = to ? Math.min(1, this.on[i] + step) : Math.max(0, this.on[i] - step);
        this.on[i] = v;
        this.bytes[(h - 1 - y) * w + x] = Math.round(v * 255);
        if (v === to) this.due[i] = Infinity;
        else left = true;
      }
    this.busy = left;
    this.mask.needsUpdate = true;
  }

  dispose() {
    for (const t of this.art) t.dispose();
    this.mask.dispose();
  }
}
