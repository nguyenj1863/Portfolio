import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import { CameraRig, type CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, instancedPart, SHARED } from '../materials';
import { Set, canvasTexture } from './set';
import { DOWN, curve, env, placeHand, v3 } from './common';

/**
 * Track B5, this website: a small computer on the deck whose screen shows
 * the studio itself.
 *
 * A chunky monitor on a swivel stands at the back right of the deck with a
 * keyboard in front of it. A second camera renders the studio into a ring of
 * small render targets, so the screen shows the homepage in miniature: dark,
 * as the introduction is, with its masthead, copy and nav drawn over it, and
 * in it a small John at a small turntable beside a small monitor, whose
 * screen shows the homepage again. Each loop:
 *
 *   CODE   the monitor faces John and he types;
 *   SHOW   he hits Enter (the label lights up, as it does on the homepage)
 *          and swivels the monitor round to show you;
 *   LAG    he peeks round it to admire his work, but the feed runs 0.6 s
 *          behind: the small John is still showing it off. He stares, waves,
 *          the small John waves back late, and he looks at you;
 *   FIX    he types fast (the screen shows the line he is changing), hits
 *          Enter, and the feed catches up;
 *   SYNC   he waves again and the two of them wave together; then the
 *          screen's camera dives into the screen inside the screen, a tunnel
 *          of homepages, and comes back out;
 *   BACK   he turns the monitor back to himself.
 *
 * The recursion is controlled: the screen inside the screen shows an older
 * frame of the ring, never the one being drawn, so each level is one feed
 * frame (or the lag) older and a size smaller, and the feed runs at a fixed
 * rate (30 Hz, 15 on the low tier) from a fixed number of targets. The corner of
 * the screen shows the real frame time and draw calls. A sticky note on the
 * bezel has a doodle of the site's first, flat illustration.
 */

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

const LABEL: LabelSpec = { title: 'THIS SITE', side: 'TRACK 03 · B5', color: '#ff681c', ink: '#0b0b0b' };

/** the plinth's top */
const TOP = 0.403;

// ------------------------------------------------------------- the monitor
/** the swivel post, at the back right of the deck */
const AXIS = v3(0.265, TOP, -0.24);
const BODY_W = 0.34;
const BODY_H = 0.258;
const BODY_D = 0.075;
/** the body's bottom above the deck */
const NECK_H = 0.046;
const BODY_Y = TOP + NECK_H + BODY_H / 2;
const BODY_TOP = TOP + NECK_H + BODY_H;
/** the screen: 4:3, a little above the body's middle */
const SCR_W = 0.3;
const SCR_H = 0.225;
const SCR_Y = BODY_Y + 0.009;
const FACE_Z = BODY_D / 2;
/** turned to John, and turned to you (a little towards him, so he can peek round) */
const YAW_JOHN = -2.42;
const YAW_VIEW = -0.36;

// ------------------------------------------------------------ the keyboard
const KB = v3(0.1, TOP, -0.316);
const KB_W = 0.15;
const KB_H = 0.011;
const KB_D = 0.046;
const KEY_TOP = TOP + KB_H + 0.0045;
/** Enter: the typist's right is -x */
const ENTER_X = -0.0532;
const ENTER_Z = 0.005;
const ENTER = v3(KB.x + ENTER_X, KEY_TOP, KB.z + ENTER_Z);

// ---------------------------------------------------------------- the feed
/** how far the feed runs behind until he fixes it, in seconds */
const LAG = 0.6;

/** the homepage, as the screen's own camera frames it (4:3) */
const MINI_HOME: CameraPose = {
  target: [0.03, 0.58, -0.14],
  az: 8,
  el: 13,
  fov: 28,
  fit: [1.36, 0.98],
  frac: [0.6, 0.84],
  shift: [0.3, -0.02],
};

// from a little to the left, so the screen (turned towards him) faces you too
export const WEB_WIDE: CameraPose = {
  target: [0.1, 0.56, -0.2],
  az: -11,
  el: 15,
  fov: 28,
  fit: [1.34, 1.12],
  frac: [0.55, 0.82],
  shift: [0.29, 0.02],
};
export const WEB_COMPACT: CameraPose = {
  target: [0.1, 0.56, -0.2],
  az: -9,
  el: 17,
  fov: 28,
  fit: [1.38, 1.02],
  frac: [0.98, 0.5],
  shift: [0, 0.21],
};

type Phase = 'code' | 'show' | 'lag' | 'fix' | 'sync' | 'back';

/** one geometry out of several parts (one draw, one outline, one shadow) */
function fuse(geos: THREE.BufferGeometry[]) {
  const flat = geos.some((g) => !g.index) ? geos.map((g) => (g.index ? g.toNonIndexed() : g)) : geos;
  return mergeGeometries(flat)!;
}

/** a small seeded generator, so the typing is the same on every visit */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the page's own fonts (next/font names them), for drawing the small homepage */
function fontVar(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback;
  const v =
    getComputedStyle(document.body).getPropertyValue(name).trim() ||
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

interface Stamp {
  live: boolean;
  ms: number;
  calls: number;
}

/** what the homepage draws over its 3D: masthead, intro, the button, the nav, the name */
function drawUI(g: CanvasRenderingContext2D, w: number, h: number, st: Stamp) {
  const sans = fontVar('--font-archivo', 'Arial, sans-serif');
  const mono = fontVar('--font-plex-mono', 'monospace');
  g.clearRect(0, 0, w, h);
  // the mark: an orange record in a light ring, then the name
  g.fillStyle = '#f3f2ee';
  g.beginPath();
  g.arc(24, 24, 9, 0, TAU);
  g.fill();
  g.fillStyle = '#ff681c';
  g.beginPath();
  g.arc(24, 24, 5, 0, TAU);
  g.fill();
  g.fillStyle = '#f3f2ee';
  g.font = `800 13px ${sans}`;
  g.textBaseline = 'middle';
  g.fillText('JOHN NGUYEN', 40, 25);
  // email, LinkedIn, GitHub: three small marks at the top right
  g.strokeStyle = '#d6d6d6';
  g.lineWidth = 2;
  g.strokeRect(w - 92, 18, 16, 12);
  g.beginPath();
  g.moveTo(w - 92, 18);
  g.lineTo(w - 84, 25);
  g.lineTo(w - 76, 18);
  g.stroke();
  g.strokeRect(w - 64, 16, 15, 15);
  g.beginPath();
  g.arc(w - 29, 24, 8, 0, TAU);
  g.stroke();
  // the intro
  g.fillStyle = '#f3f2ee';
  g.font = `800 25px ${sans}`;
  g.textBaseline = 'alphabetic';
  g.fillText('Hey, I’m John.', 22, 124);
  g.fillStyle = '#8a8a8a';
  for (const [y, bw] of [
    [142, 168],
    [154, 150],
    [166, 120],
  ] as const) {
    roundRect(g, 22, y, bw, 6, 3);
    g.fill();
  }
  roundRect(g, 22, 186, 116, 26, 13);
  g.fillStyle = '#f3f2ee';
  g.fill();
  g.fillStyle = '#0b0b0b';
  g.font = `700 10px ${sans}`;
  g.fillText('Explore My Work  →', 34, 203);
  // the name in big letters, where the extruded ones stand in front of the deck
  g.font = `900 40px ${sans}`;
  g.lineJoin = 'round';
  g.lineWidth = 7;
  g.strokeStyle = '#0b0b0b';
  g.fillStyle = '#efeeea';
  g.strokeText('JOHN NGUYEN', 196, h - 40);
  g.fillText('JOHN NGUYEN', 196, h - 40);
  // the nav: a line with five stops, the first one current
  g.strokeStyle = '#777777';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(22, h - 16);
  g.lineTo(w - 22, h - 16);
  g.stroke();
  g.font = `500 8px ${mono}`;
  for (let i = 0; i < 5; i++) {
    const x = 22 + (i * (w - 44)) / 5;
    g.fillStyle = i === 0 ? '#f3f2ee' : '#8a8a8a';
    g.fillText(`0${i + 1}`, x, h - 22);
  }
  g.fillStyle = '#ff681c';
  g.beginPath();
  g.arc(22 + (w - 44) * 0.08, h - 16, 4, 0, TAU);
  g.fill();
  // the stamp: real numbers from the renderer
  g.font = `600 10px ${mono}`;
  g.textBaseline = 'middle';
  if (st.live) {
    g.fillStyle = '#ff681c';
    g.beginPath();
    g.arc(w - 150, 52, 3.5, 0, TAU);
    g.fill();
    g.fillStyle = '#f3f2ee';
    g.fillText(`LIVE  ${st.ms.toFixed(1)} ms  ${st.calls} calls`, w - 142, 53);
  } else {
    g.fillStyle = '#ff914d';
    g.fillText(`FEED ${LAG.toFixed(1)} s BEHIND`, w - 142, 53);
  }
}

/** the editor he works in; the line he fixes is the lag */
function drawCode(g: CanvasRenderingContext2D, w: number, h: number, fixed: boolean) {
  const mono = fontVar('--font-plex-mono', 'monospace');
  g.fillStyle = '#121214';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1e1e21';
  g.fillRect(0, 0, w, 30);
  g.fillStyle = '#2a2a2e';
  g.fillRect(8, 6, 112, 24);
  g.font = `500 12px ${mono}`;
  g.textBaseline = 'middle';
  g.fillStyle = '#d6d6d6';
  g.fillText('website.ts', 20, 18);
  const lines: [string, string][] = [
    ['c', '// the homepage, small, on the screen'],
    ['k', 'const ring = targets(20);'],
    ['x', `const LAG = ${fixed ? '0' : '0.6'};`],
    ['', ''],
    ['k', 'function feed(r) {'],
    ['', '  const next = (head + 1) % ring.length;'],
    ['', '  screen.src = ring[head - LAG * HZ];'],
    ['', '  r.setRenderTarget(ring[next]);'],
    ['', '  r.render(scene, smallCamera);'],
    ['', '  head = next;'],
    ['k', '}'],
  ];
  g.font = `500 14px ${mono}`;
  lines.forEach(([kind, text], i) => {
    const y = 52 + i * 26;
    if (kind === 'x') {
      g.fillStyle = 'rgba(255,104,28,0.16)';
      g.fillRect(0, y - 12, w, 24);
    }
    g.fillStyle = '#5a5a5e';
    g.fillText(String(i + 1).padStart(2, ' '), 10, y);
    g.fillStyle = kind === 'c' ? '#7a7a7e' : kind === 'k' ? '#f3f2ee' : '#c8c8c4';
    g.fillText(text, 44, y);
    if (kind === 'x') {
      const cw = g.measureText(text).width;
      g.fillStyle = '#ff681c';
      g.fillRect(44 + cw + 3, y - 9, 8, 18);
    }
  });
}

/** a sticky note with a doodle of the first site's illustration: headphones, eyes shut, a turntable */
function drawNote(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f7f6f1';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#e4e2d8';
  g.fillRect(0, 0, w, 16);
  g.strokeStyle = '#26262a';
  g.fillStyle = '#26262a';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const cx = 60;
  // head, hair, headphones
  g.beginPath();
  g.arc(cx, 58, 19, 0, TAU);
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 17, 52);
  g.lineTo(cx - 9, 40);
  g.lineTo(cx - 3, 46);
  g.lineTo(cx + 4, 38);
  g.lineTo(cx + 9, 45);
  g.lineTo(cx + 17, 48);
  g.stroke();
  g.beginPath();
  g.arc(cx, 58, 25, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  roundRect(g, cx - 30, 50, 9, 18, 4);
  g.fill();
  roundRect(g, cx + 21, 50, 9, 18, 4);
  g.fill();
  // eyes shut, a smile
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(cx - 7, 58, 3.5, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.beginPath();
  g.arc(cx + 7, 58, 3.5, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.beginPath();
  g.arc(cx, 65, 5, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();
  // shoulders and the turntable he holds
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - 26, 104);
  g.quadraticCurveTo(cx - 24, 82, cx, 80);
  g.quadraticCurveTo(cx + 24, 82, cx + 26, 104);
  g.stroke();
  roundRect(g, cx - 24, 94, 48, 18, 3);
  g.fillStyle = '#f7f6f1';
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(cx - 4, 103, 6, 0, TAU);
  g.stroke();
  // two notes
  g.fillStyle = '#26262a';
  for (const [x, y] of [
    [96, 36],
    [106, 50],
  ] as const) {
    g.beginPath();
    g.ellipse(x, y, 4, 3, -0.4, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(x + 3.5, y - 1);
    g.lineTo(x + 3.5, y - 15);
    g.lineTo(x + 9, y - 12);
    g.stroke();
  }
  g.font = '700 15px monospace';
  g.textBaseline = 'alphabetic';
  g.fillText('v1', 98, 120);
}

const SCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SCREEN_FRAG = /* glsl */ `
uniform sampler2D uFeed;
uniform sampler2D uUI;
uniform sampler2D uCode;
uniform float uMode;
uniform float uGlitch;
uniform float uTime;
varying vec2 vUv;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  // tearing while it glitches
  float row = floor(uv.y * 26.0);
  float tear = hash(row * 7.1 + floor(uTime * 24.0)) - 0.5;
  uv.x += uGlitch * tear * 0.09 * step(0.55, hash(row + floor(uTime * 18.0)));
  vec3 feed = texture2D(uFeed, uv).rgb;
  vec4 ui = texture2D(uUI, uv);
  vec3 page = mix(feed, ui.rgb, ui.a);
  vec3 code = texture2D(uCode, uv).rgb;
  vec3 col = mix(code, page, uMode);
  // a cathode's lines, a soft edge, and a little glow
  col *= 0.93 + 0.07 * sin(vUv.y * 560.0);
  float edge = smoothstep(0.78, 0.36, length((vUv - 0.5) * vec2(1.0, 0.86)));
  col *= mix(0.72, 1.04, edge);
  col += uGlitch * 0.12 * hash(row * 3.3 + floor(uTime * 30.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _sv = new THREE.Vector3();
const _pv = new THREE.Vector3();

class Site extends Set {
  s!: Studio;
  phase: Phase = 'code';
  t = 0;
  cycle = 0;
  private lastFace = '';
  /** reduced motion: everything at once, held */
  stillPose = false;
  private stilled = false;

  // the monitor, turned to `yaw`
  yaw = YAW_JOHN;
  private swivel!: THREE.Group;
  private screenMat!: THREE.ShaderMaterial;
  private jolt = 0;
  private joltV = 0;

  // the keyboard
  private keys!: THREE.InstancedMesh;
  private keyPos: { x: number; z: number; w: number }[] = [];
  private keyDip: number[] = [];
  private enterKey!: THREE.Mesh;
  enterDip = 0;
  /** how hard he is typing this frame (clips set it; it falls back to 0) */
  typing = 0;
  private typeAcc = 0;
  private rand = rng(1863);

  // the feed
  private ring: THREE.WebGLRenderTarget[] = [];
  private head = 0;
  private feedAcc = 0;
  private feedDt = 0;
  private low = false;
  private miniCam!: CameraRig;
  private uiCanvas!: HTMLCanvasElement;
  private uiTex!: THREE.CanvasTexture;
  private codeCanvas!: HTMLCanvasElement;
  private codeTex!: THREE.CanvasTexture;
  private codeFixed = false;
  private uiAcc = 0;
  private feedCalls = 0;
  /** seconds the feed runs behind */
  lag = LAG;
  /** 0 the editor, 1 the page */
  mode = 0;
  modeTarget = 0;
  glitch = 0;
  private diveT = -1;
  private lastTime = -1;

  // where he looks
  readonly screenLook = new THREE.Vector3();
  readonly peekLook = new THREE.Vector3();
  readonly kbLook = v3(KB.x, KEY_TOP, KB.z);
  readonly enterLook = ENTER.clone();

  protected build(s: Studio) {
    this.s = s;
    this.low = s.engine.tier.name === 'low';
    this.buildFeed(s);
    this.buildMonitor();
    this.buildKeyboard();
  }

  // ---------------------------------------------------------------- build

  private buildFeed(s: Studio) {
    const w = this.low ? 240 : 320;
    const h = (w * 3) / 4;
    const n = Math.ceil(LAG * (this.low ? 15 : 30)) + 2;
    for (let i = 0; i < n; i++) {
      const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, stencilBuffer: false });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      rt.texture.generateMipmaps = false;
      rt.texture.minFilter = THREE.LinearFilter;
      this.ring.push(rt);
    }
    // an unwritten frame is the homepage's dark, not noise
    const r = s.engine.renderer;
    const prev = r.getRenderTarget();
    r.getClearColor(_c);
    const alpha = r.getClearAlpha();
    r.setClearColor('#0d0d0d', 1);
    for (const rt of this.ring) {
      r.setRenderTarget(rt);
      r.clear();
    }
    r.setRenderTarget(prev);
    r.setClearColor(_c, alpha);
    this.miniCam = new CameraRig(MINI_HOME);
    this.miniCam.parallaxAmount = 0;
    this.miniCam.resize(4, 3);

    this.uiTex = canvasTexture(512, 384, (g, cw, ch) => drawUI(g, cw, ch, { live: false, ms: 16.7, calls: 0 }));
    this.uiCanvas = this.uiTex.image as HTMLCanvasElement;
    this.codeTex = canvasTexture(512, 384, (g, cw, ch) => drawCode(g, cw, ch, false));
    this.codeCanvas = this.codeTex.image as HTMLCanvasElement;
    this.screenMat = new THREE.ShaderMaterial({
      name: 'web:screen',
      uniforms: {
        uFeed: { value: this.ring[0].texture },
        uUI: { value: this.uiTex },
        uCode: { value: this.codeTex },
        uMode: { value: 0 },
        uGlitch: { value: 0 },
        uTime: SHARED.uTime,
      },
      vertexShader: SCREEN_VERT,
      fragmentShader: SCREEN_FRAG,
    });
  }

  private buildMonitor() {
    const g = new THREE.Group();
    g.position.copy(AXIS);
    // a round foot that stays put; everything above it turns
    g.add(part(new THREE.CylinderGeometry(0.05, 0.055, 0.008, 28).translate(0, 0.004, 0), 'Plastic', { outline: 1 }));
    const sw = new THREE.Group();
    sw.rotation.y = YAW_JOHN;
    this.swivel = sw;
    g.add(sw);
    sw.add(part(new THREE.CylinderGeometry(0.011, 0.015, NECK_H + 0.012, 12).translate(0, (NECK_H + 0.012) / 2, -0.012), 'Metal', { outline: 1 }));
    // a rounded front frame on a deep, rounded back: a desk computer of no particular make
    const y0 = BODY_Y - TOP;
    const shell = fuse([
      new RoundedBoxGeometry(BODY_W, BODY_H, BODY_D, 3, 0.014).translate(0, y0, 0),
      new RoundedBoxGeometry(BODY_W * 0.72, BODY_H * 0.74, 0.07, 3, 0.024).translate(0, y0 - 0.008, -BODY_D / 2 - 0.022),
    ]);
    sw.add(part(shell, 'Plastic', { outline: 1.1 }));
    // the dark surround the glass sits in, and the vents on the back
    const backZ = -BODY_D / 2 - 0.022 - 0.035 - 0.0006;
    const trim: THREE.BufferGeometry[] = [new THREE.BoxGeometry(SCR_W + 0.01, SCR_H + 0.01, 0.002).translate(0, SCR_Y - TOP, FACE_Z + 0.0004)];
    for (let k = 0; k < 5; k++) trim.push(new THREE.BoxGeometry(0.1, 0.0032, 0.0016).translate(0, y0 + 0.03 - k * 0.011, backZ));
    // a round sticker on the back: a record
    trim.push(new THREE.CylinderGeometry(0.014, 0.014, 0.0012, 20).rotateX(Math.PI / 2).translate(0.045, y0 - 0.035, backZ));
    sw.add(part(fuse(trim), 'Dark', { outline: 0, cast: false }));
    sw.add(part(new THREE.CylinderGeometry(0.0045, 0.0045, 0.0014, 12).rotateX(Math.PI / 2).translate(0.045, y0 - 0.035, backZ - 0.0004), 'Light', { outline: 0, cast: false }));
    // the glass
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(SCR_W, SCR_H), this.screenMat);
    scr.position.set(0, SCR_Y - TOP, FACE_Z + 0.0016);
    sw.add(scr);
    // the power light
    sw.add(part(new THREE.SphereGeometry(0.0032, 10, 6).translate(BODY_W / 2 - 0.022, SCR_Y - TOP - SCR_H / 2 - 0.0125, FACE_Z), 'Accent', { outline: 0, cast: false }));
    // the sticky note, over the screen's top left corner
    const note = part(new THREE.BoxGeometry(0.046, 0.046, 0.0008), 'Paper', { outline: 1, cast: false, map: canvasTexture(128, 128, drawNote) });
    note.position.set(-SCR_W / 2 + 0.012, SCR_Y - TOP + SCR_H / 2 - 0.006, FACE_Z + 0.0028);
    note.rotation.z = 0.13;
    sw.add(note);
    this.piece(g, AXIS.clone(), 'up', 0.05);
  }

  private buildKeyboard() {
    const g = new THREE.Group();
    g.position.copy(KB);
    g.add(part(new RoundedBoxGeometry(KB_W, KB_H, KB_D, 2, 0.004).translate(0, KB_H / 2, 0), 'Plastic', { outline: 1 }));
    const add = (x: number, z: number, w: number) => this.keyPos.push({ x, z, w });
    for (let i = 0; i < 12; i++) add(-0.0594 + i * 0.0108, 0.0155, 0.0095);
    // the row Enter ends (on the typist's right, -x)
    for (let i = 0; i < 10; i++) add(-0.0378 + i * 0.0108, ENTER_Z, 0.0095);
    for (let i = 0; i < 11; i++) add(-0.054 + i * 0.0108, -0.0055, 0.0095);
    add(0, -0.016, 0.058);
    for (const x of [-0.054, -0.043, 0.043, 0.054]) add(x, -0.016, 0.0095);
    this.keyDip = this.keyPos.map(() => 0);
    this.keys = instancedPart(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 'Plastic', this.keyPos.length, {
      outline: 0.9,
      cast: false,
      look: { color: '#dcdbd7', shade: '#8f8f93' },
    });
    this.keys.count = this.keyPos.length;
    g.add(this.keys);
    this.enterKey = part(new THREE.BoxGeometry(0.019, 0.0045, 0.0085).translate(0, 0.00225, 0), 'Accent', { outline: 0.9, cast: false });
    this.enterKey.position.set(ENTER_X, KB_H, ENTER_Z);
    g.add(this.enterKey);
    this.placeKeys();
    this.piece(g, KB.clone(), 'up', 0);
  }

  private placeKeys() {
    for (let i = 0; i < this.keyPos.length; i++) {
      const k = this.keyPos[i];
      _pv.set(k.x, KB_H - 0.0019 * this.keyDip[i], k.z);
      _sv.set(k.w, 0.0045, 0.0085);
      this.keys.setMatrixAt(i, _m.compose(_pv, _q.identity(), _sv));
    }
    this.keys.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------- geometry help

  /** the world point at (x, y, z) in the monitor's turning frame, turned to `yaw` */
  local(yaw: number, x: number, y: number, z: number, out: THREE.Vector3) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return out.set(AXIS.x + x * c + z * s, y, AXIS.z - x * s + z * c);
  }

  /** a direction in the monitor's turning frame, in the world */
  dir(yaw: number, x: number, y: number, z: number, out: THREE.Vector3) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return out.set(x * c + z * s, y, -x * s + z * c);
  }

  // ---------------------------------------------------------------- story

  protected reset(s: Studio) {
    this.s = s;
    this.cycle = 0;
    this.lastFace = '';
    this.stillPose = false;
    this.stilled = false;
    this.yaw = YAW_JOHN;
    this.jolt = this.joltV = 0;
    this.lag = LAG;
    this.mode = this.modeTarget = 0;
    this.glitch = 0;
    this.typing = 0;
    this.enterDip = 0;
    this.diveT = -1;
    this.lastTime = -1;
    this.miniCam.jump(MINI_HOME);
    this.setCode(false);
    this.go('code');
  }

  face(name: string) {
    if (name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor!.express(name);
  }

  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
    const a = this.s.actor!;
    switch (p) {
      case 'code':
        this.lag = LAG;
        this.modeTarget = 0;
        this.setCode(false);
        a.play(TYPE_CLIP, { restart: true });
        break;
      case 'show':
        a.play(SHOW_CLIP, { restart: true });
        break;
      case 'lag':
        a.play(LAG_CLIP, { restart: true });
        break;
      case 'fix':
        a.play(FIX_CLIP, { restart: true });
        break;
      case 'sync':
        a.play(SYNC_CLIP, { restart: true });
        break;
      case 'back':
        a.play(BACK_CLIP, { restart: true });
        break;
    }
  }

  private setCode(fixed: boolean) {
    if (this.codeFixed === fixed && this.codeTex) return;
    this.codeFixed = fixed;
    const g = this.codeCanvas.getContext('2d')!;
    drawCode(g, this.codeCanvas.width, this.codeCanvas.height, fixed);
    this.codeTex.needsUpdate = true;
  }

  /** Enter: the page builds and comes up on the screen; the label lights as it does on the homepage */
  run() {
    const s = this.s;
    this.enterDip = 1;
    this.joltV += 3.2;
    this.modeTarget = 1;
    this.glitch = 0.5;
    const d = s.deck!;
    d.labelColor.target = 1;
    d.stylusColor.target = 1;
    s.engine.cam.kick(0.18);
    s.letters?.bounce(0.6, true, 0.1);
  }

  /** he edits the lag out (the screen shows the code while he types) */
  editing(on: boolean) {
    this.modeTarget = on ? 0 : 1;
    if (on) this.glitch = Math.max(this.glitch, 0.35);
  }

  typed() {
    this.setCode(true);
  }

  /** Enter again: the feed catches up */
  fix() {
    this.enterDip = 1;
    this.joltV += 2.4;
    this.lag = 0;
    this.modeTarget = 1;
    this.glitch = 0.9;
    this.uiAcc = 1;
    this.s.engine.cam.kick(0.12);
  }

  /** the screen's camera dives into the screen inside the screen, and comes back */
  dive() {
    const deg = (this.yaw * 180) / Math.PI;
    this.miniCam.go(
      {
        target: [this.screenLook.x, this.screenLook.y, this.screenLook.z],
        az: deg,
        el: 3,
        fov: 28,
        fit: [SCR_W * 1.55, SCR_H * 1.55],
        frac: [1, 1],
        shift: [0, 0],
      },
      0.75,
    );
    this.diveT = 0;
  }

  /** the monitor turned back to him: back to work */
  parked() {
    this.modeTarget = 0;
    this.lag = LAG;
    this.setCode(false);
    const d = this.s.deck!;
    d.labelColor.target = 0;
    d.stylusColor.target = 0;
  }

  protected tick(s: Studio, dt: number) {
    this.s = s;
    const d = s.deck!;
    if (s.reduced) {
      this.still(s);
      return;
    }
    if (this.stilled) {
      this.stilled = false;
      this.stillPose = false;
      this.yaw = YAW_JOHN;
      this.go('code');
    }
    this.t += dt;
    switch (this.phase) {
      case 'code':
        if (this.live && this.t > 2.4) this.go('show');
        break;
      case 'show':
        if (this.t > 2.0) this.go('lag');
        break;
      case 'lag':
        if (this.t > 4.8) this.go('fix');
        break;
      case 'fix':
        if (this.t > 2.3) this.go('sync');
        break;
      case 'sync':
        if (this.t > 3.7) this.go('back');
        break;
      case 'back':
        if (this.t > 1.5) {
          this.cycle++;
          this.go('code');
        }
        break;
    }
    d.motor = true;
    d.pitch = 1;
    d.hold = 0;
    d.scratch = 0;
    if (this.diveT >= 0) {
      this.diveT += dt;
      if (this.diveT > 1.35) {
        this.miniCam.go(MINI_HOME, 0.7);
        this.diveT = -1;
      }
    }
    this.direct(s);
  }

  /** with no clip, he watches the screen */
  private direct(s: Studio) {
    const a = s.actor!;
    if (!a.current) a.lookAt(this.yaw < -1.5 ? this.screenLook : this.peekLook, 2, 0.3, 0.8);
  }

  /** reduced motion: the monitor turned to you, the feed in step, and both of them waving */
  private still(s: Studio) {
    const d = s.deck!;
    if (!this.stilled) {
      this.stilled = true;
      this.stillPose = true;
      this.yaw = YAW_VIEW;
      this.lag = 0;
      this.mode = this.modeTarget = 1;
      this.glitch = 0;
      this.diveT = -1;
      this.miniCam.jump(MINI_HOME);
      this.uiAcc = 1;
      const a = s.actor!;
      a.stop();
      a.lookAt(s.visitor, 9, Infinity, 1);
      this.face('delighted');
      d.labelColor.target = 1;
      d.stylusColor.target = 1;
    }
    d.motor = false;
    d.speed = 0;
  }

  /** after John has moved: the swivel, the keys, the screen, and a new frame of the feed */
  late(s: Studio) {
    if (this.gone) return;
    const now = s.engine.time;
    const dt = this.lastTime < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, now - this.lastTime));
    this.lastTime = now;
    // the monitor on its post, with a jolt when Enter lands
    this.joltV += (-this.jolt * 380 - this.joltV * 14) * dt;
    this.jolt += this.joltV * dt;
    this.swivel.rotation.y = this.yaw;
    this.swivel.position.y = 0.004 * Math.max(0, this.jolt);
    this.swivel.rotation.x = -0.05 * this.jolt;
    const c = Math.cos(this.yaw);
    const sn = Math.sin(this.yaw);
    this.screenLook.set(AXIS.x + FACE_Z * sn, SCR_Y, AXIS.z + FACE_Z * c);
    this.peekLook.copy(this.screenLook).add(_pv.set(sn * 0.03, 0, c * 0.03));
    // keys go down under his fingers
    if (this.typing > 0.01) {
      this.typeAcc += dt * (3 + 13 * this.typing);
      while (this.typeAcc > 1) {
        this.typeAcc -= 1;
        this.keyDip[Math.floor(this.rand() * this.keyPos.length)] = 1;
      }
    }
    for (let i = 0; i < this.keyDip.length; i++) this.keyDip[i] = Math.max(0, this.keyDip[i] - dt * 9);
    this.placeKeys();
    this.enterKey.position.y = KB_H - 0.0022 * this.enterDip;
    this.enterDip = Math.max(0, this.enterDip - dt * 5);
    this.typing = 0;
    // the screen
    this.glitch = Math.max(0, this.glitch - dt * 2.2);
    this.mode += (this.modeTarget - this.mode) * Math.min(1, dt * 14);
    const u = this.screenMat.uniforms;
    u.uMode.value = this.mode;
    u.uGlitch.value = this.glitch;
    this.uiAcc += dt;
    if (this.uiAcc > 0.5) {
      this.uiAcc = 0;
      const st = s.engine.stats;
      drawUI(this.uiCanvas.getContext('2d')!, this.uiCanvas.width, this.uiCanvas.height, {
        live: this.lag < 0.05,
        ms: st.frameMs,
        calls: st.calls + this.feedCalls,
      });
      this.uiTex.needsUpdate = true;
    }
    // the feed: only while the set is on stage (a leaving set keeps its last frame)
    if (this.live || (s.reduced && !this.isLeaving)) {
      const rate = s.reduced ? 4 : this.low ? 15 : 30;
      this.feedAcc += dt;
      this.feedDt += dt;
      if (this.feedAcc >= 1 / rate) {
        this.feedAcc = Math.min(this.feedAcc - 1 / rate, 1 / rate);
        this.renderFeed(s, rate);
      }
    }
  }

  private back(frames: number) {
    const n = this.ring.length;
    return this.ring[(((this.head - frames) % n) + n) % n];
  }

  private renderFeed(s: Studio, rate: number) {
    const e = s.engine;
    const r = e.renderer;
    const lagFrames = Math.min(this.ring.length - 2, Math.round(this.lag * rate));
    const next = (this.head + 1) % this.ring.length;
    this.miniCam.update(this.feedDt);
    this.feedDt = 0;
    // the screen inside the screen: the newest frame there is, minus the lag (never the one being drawn)
    const u = this.screenMat.uniforms;
    u.uFeed.value = this.back(lagFrames).texture;
    // the homepage is dark, and its word is the name, drawn over the feed
    // drawn plain (no halftone or grain): at this size they would only be noise
    const theme = SHARED.uTheme.value;
    const dpr = SHARED.uDpr.value;
    const fx = SHARED.uEffects.value;
    SHARED.uTheme.value = 0;
    SHARED.uDpr.value = 0.6;
    SHARED.uEffects.value = 0;
    r.getClearColor(_c);
    const alpha = r.getClearAlpha();
    r.setClearColor('#0d0d0d', 1);
    const letters = s.letters?.group;
    const lettersVis = letters?.visible ?? false;
    if (letters) letters.visible = false;
    const prev = r.getRenderTarget();
    const autoShadow = r.shadowMap.autoUpdate;
    // reuse this frame's shadows rather than drawing them again
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.ring[next]);
    r.render(e.scene, this.miniCam.camera);
    this.feedCalls = r.info.render.calls;
    r.setRenderTarget(prev);
    r.shadowMap.autoUpdate = autoShadow;
    if (letters) letters.visible = lettersVis;
    r.setClearColor(_c, alpha);
    SHARED.uTheme.value = theme;
    SHARED.uDpr.value = dpr;
    SHARED.uEffects.value = fx;
    this.head = next;
    // the screen as you see it: the newest frame, minus the lag
    u.uFeed.value = this.back(lagFrames).texture;
  }

  protected onGone() {
    this.typing = 0;
  }
}

export const site = new Site();

// ------------------------------------------------------------- his motion

const _h = new THREE.Vector3();
const _k = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const _pole = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);

const TYPE_L = v3(KB.x + 0.03, KEY_TOP + 0.004, KB.z - 0.002);
const TYPE_R = v3(KB.x - 0.028, KEY_TOP + 0.004, KB.z - 0.004);
const FING_L = v3(-0.2, -0.42, 0.88);
const FING_R = v3(0.2, -0.42, 0.88);
const UP = v3(0, 1, 0);
const FRONT = v3(0, 0, 1);

/** both hands over the keys; `rate` taps per second (0 rests them) */
function typeHands(p: Pose, a: Actor, t: number, w: number, rate: number) {
  if (w <= 0.0001) return;
  const tapL = rate > 0 ? Math.max(0, Math.sin(t * rate * Math.PI)) ** 4 : 0;
  const tapR = rate > 0 ? Math.max(0, Math.sin(t * rate * Math.PI + 1.9)) ** 4 : 0;
  _h.copy(TYPE_L).add(_k.set(0.008 * Math.sin(t * 2.3), 0.007 - 0.007 * tapL, 0.004 * Math.sin(t * 3.1)));
  placeHand(p, a, 'L', _h, FING_L, DOWN, pole(a, 0.8, 0.45, -0.75), w, 0.022);
  p.grip('L', 0.35 + 0.15 * tapL, 0.45, 0.2, w);
  _h.copy(TYPE_R).add(_k.set(0.008 * Math.sin(t * 2.7 + 1), 0.007 - 0.007 * tapR, 0.004 * Math.sin(t * 2.9)));
  placeHand(p, a, 'R', _h, FING_R, DOWN, pole(a, -0.8, 0.45, -0.75), w, 0.022);
  p.grip('R', 0.35 + 0.15 * tapR, 0.45, 0.2, w);
  if (rate > 0) site.typing = Math.max(site.typing, w * Math.min(1, rate / 9));
}

/** leaning round the monitor to see its screen, his left hand on its top */
function peek(p: Pose, a: Actor, k: number, w: number) {
  const ww = k * w;
  if (ww <= 0.0001) return;
  p.root.x += 0.05 * ww;
  p.add('spine', 5 * ww, 9 * ww, -7 * ww);
  p.add('chest', 6 * ww, 8 * ww, -5 * ww);
  site.local(site.yaw, -BODY_W / 2 + 0.03, BODY_TOP + 0.003, 0.004, _h);
  placeHand(p, a, 'L', _h, site.dir(site.yaw, 0.15, -0.2, 1, _f), DOWN, pole(a, 0.85, 0.5, -0.6), ww, 0.02);
  p.grip('L', 0.35, 0.4, 0.2, ww);
}

/**
 * A wave with his right hand, palm to the front, the fingers wagging. The
 * left one is on the monitor, and his head and headphones hide anything on
 * that side; on the right it shows against the wall, here and on the screen.
 */
function wave(p: Pose, a: Actor, k: number, t: number, w: number, out = 0) {
  const ww = k * w;
  if (ww <= 0.0001) return;
  const wag = Math.sin(t * TAU * 2.4);
  _h.set(-0.13 - out + 0.016 * wag, 0.79, -0.39);
  _f.set(0.55 * wag, 1, 0.12);
  placeHand(p, a, 'R', _h, _f, FRONT, pole(a, -0.9, 0.4, -0.6), ww, 0.018);
  p.grip('R', 0.04, 0.06, 0.1, ww);
}

/** his left hand on the monitor's far edge, turning it */
function turnHand(p: Pose, a: Actor, yaw: number, w: number) {
  if (w <= 0.0001) return;
  site.local(yaw, -BODY_W / 2 - 0.006, BODY_Y + 0.01, 0, _h);
  placeHand(p, a, 'L', _h, UP, site.dir(yaw, 1, 0, 0, _n), pole(a, 0.85, 0.45, -0.75), w, 0.016);
  p.grip('L', 0.45, 0.55, 0.35, w);
}

/** the right hand comes down on Enter: up high first, then the slam */
const SLAM = curve([
  [0, 0],
  [0.28, 0.075, 'out'],
  [0.36, 0.08],
  [0.44, 0, 'in'],
]);
function enterHand(p: Pose, a: Actor, t: number, w: number) {
  if (w <= 0.0001) return;
  _h.copy(ENTER).add(_k.set(0.002, 0.004 + SLAM(t), -0.006));
  placeHand(p, a, 'R', _h, v3(0.1, -0.6, 0.8), DOWN, pole(a, -0.8, 0.45, -0.7), w, 0.015);
  p.grip('R', 0.08, 0.85, 0.7, w);
}

function siteStance(p: Pose, a: Actor) {
  p.eyeLead = 0.85;
  p.root.x += 0.04;
  p.add('spine', 6, 0, 0);
  p.add('chest', 4, 0, 0);
  p.add('neck', -3, 0, 0);
  if (site.stillPose) {
    // a light lean, so his face (and the small one's) is to you
    typeHands(p, a, 0, 1, 0);
    peek(p, a, 0.45, 1);
    wave(p, a, 1, 0.1, 1, 0.07);
    return;
  }
  typeHands(p, a, a.time, 1, 0);
}

const TYPE_CLIP: Clip = {
  name: 'web.type',
  duration: 2.4,
  fadeIn: 0.25,
  fadeOut: 0.3,
  secondary: 0.3,
  events(t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(site.screenLook, 6, 2.6, 1);
      site.face('focus');
    }
    if (prev < 1.3 && t >= 1.3) site.face('content');
  },
  pose(t, p, w, a) {
    typeHands(p, a, a.time, w, 5.5);
    p.add('head', 1.5 * Math.sin(a.time * 11) * w, 0, 0);
  },
};

/** Enter, then he turns the monitor round to show you */
const TURN_OUT = curve([
  [0.78, 0],
  [1.2, 1.07, 'out'],
  [1.42, 1, 'inOut'],
]);
const SHOW_CLIP: Clip = {
  name: 'web.show',
  duration: 2.0,
  fadeIn: 0.15,
  fadeOut: 0.4,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(site.enterLook, 7, 0.4, 1);
      site.face('determined');
    }
    if (at(0.44)) site.run();
    if (at(0.5)) {
      a.lookAt(site.screenLook, 7, 0.4, 1);
      site.face('delighted');
    }
    if (at(1.3)) {
      a.lookAt(s.visitor, 7, 0.75, 1);
      site.face('smug');
    }
  },
  pose(t, p, w, a) {
    // the slam
    const r = env(t, 0, 0.12, 0.5, 0.85);
    enterHand(p, a, t, r * w);
    p.add('chest', -3 * env(t, 0.1, 0.28, 0.34, 0.42) * w + 3 * env(t, 0.4, 0.46, 0.5, 0.7) * w, 0, 0);
    // the turn
    const k = TURN_OUT(t);
    site.yaw = YAW_JOHN + (YAW_VIEW - YAW_JOHN) * k;
    const hold = env(t, 0.52, 0.78, 1.38, 1.62);
    turnHand(p, a, site.yaw, hold * w);
    p.add('spine', 0, 6 * hold * w, 0);
    // then a little "ta-da" towards the screen
    const tada = env(t, 1.45, 1.65, 1.85, 2.0);
    if (tada > 0) {
      site.local(site.yaw, -BODY_W / 2 - 0.05, SCR_Y + 0.02, 0.06, _h);
      placeHand(p, a, 'L', _h, site.dir(site.yaw, 1, 0.2, 0.3, _f), UP, pole(a, 0.8, 0.4, -0.6), tada * w, 0.02);
      p.grip('L', 0.05, 0.1, 0.05, tada * w);
    }
  },
};

/** he peeks round to admire it; the small John is late for everything */
const LAG_CLIP: Clip = {
  name: 'web.lag',
  duration: 4.8,
  fadeIn: 0.3,
  fadeOut: 0.5,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(site.peekLook, 8, 1.9, 1);
      site.face('content');
    }
    // the screen still shows him smiling at you
    if (at(0.78)) {
      site.face('surprised');
      a.blink(true);
    }
    // now the small John peeks too, late
    if (at(1.35)) site.face('focus');
    if (at(2.65)) {
      a.lookAt(s.visitor, 8, 0.8, 1);
      site.face('deadpan');
    }
    if (at(3.45)) {
      a.lookAt(site.peekLook, 8, 1, 1);
      site.face('oops');
    }
    if (at(4.2)) {
      a.lookAt(site.kbLook, 7, 0.6, 1);
      site.face('determined');
    }
  },
  pose(t, p, w, a) {
    const k = env(t, 0, 0.5, 4.1, 4.6);
    peek(p, a, k, w);
    // the double take
    const take = env(t, 0.76, 0.84, 1.0, 1.3);
    p.add('chest', -5 * take * w, 0, 0);
    p.add('head', -4 * take * w, 0, 0);
    p.setFace('wide', 0.6 * take, w);
    // suspicious
    const sus = env(t, 1.3, 1.5, 2.5, 2.7);
    p.setFace('browDown', 0.55 * sus, w);
    p.setFace('flat', 0.35 * sus, w);
    p.add('head', 0, 0, 5 * sus * w);
    // a wave at himself, then frozen mid-wave while the screen catches up
    wave(p, a, env(t, 1.6, 1.8, 2.5, 2.8), t, w);
    wave(p, a, env(t, 2.55, 2.7, 3.2, 3.5), 0.1, w);
  },
};

/** the fix: fast typing, the line on the screen, Enter */
const FIX_CLIP: Clip = {
  name: 'web.fix',
  duration: 2.3,
  fadeIn: 0.2,
  fadeOut: 0.4,
  secondary: 0.3,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(site.screenLook, 7, 1.6, 1);
      site.face('determined');
      site.editing(true);
    }
    if (at(0.85)) site.typed();
    if (at(1.69)) site.fix();
    if (at(1.75)) {
      a.lookAt(site.peekLook, 7, 0.6, 1);
      site.face('content');
    }
  },
  pose(t, p, w, a) {
    const ty = env(t, 0, 0.15, 1.3, 1.45);
    typeHands(p, a, a.time, ty * w, 9);
    p.add('head', 2 * Math.sin(a.time * 17) * ty * w, 0, 0);
    p.setFace('angry', 0.3 * ty, w);
    p.setFace('grin', 0.25 * ty, w);
    // Enter, with a flourish
    const r = env(t, 1.25, 1.35, 1.85, 2.15);
    enterHand(p, a, t - 1.25, r * w);
    const nod = env(t, 1.85, 1.95, 2.05, 2.25);
    p.add('head', 6 * nod * w, 0, 0);
  },
};

/** in step at last: they wave together, and then the screen dives into itself */
const SYNC_CLIP: Clip = {
  name: 'web.sync',
  duration: 3.7,
  fadeIn: 0.3,
  fadeOut: 0.5,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(site.peekLook, 8, 1.3, 1);
      site.face('focus');
    }
    if (at(0.95)) site.face('delighted');
    if (at(1.45)) {
      a.lookAt(s.visitor, 8, 0.5, 1);
      site.face('smug');
    }
    if (at(1.95)) {
      site.dive();
      a.lookAt(site.peekLook, 8, 1.4, 1);
      site.face('surprised');
    }
    if (at(3.3)) site.face('content');
  },
  pose(t, p, w, a) {
    peek(p, a, env(t, 0, 0.45, 3.2, 3.7), w);
    wave(p, a, env(t, 0.45, 0.6, 1.3, 1.5), t, w);
    const nod = env(t, 1.5, 1.6, 1.7, 1.85);
    p.add('head', 7 * nod * w, 0, 0);
    // the tunnel: he leans in, eyes wide
    const wow = env(t, 2.0, 2.3, 3.0, 3.3);
    p.add('chest', 4 * wow * w, 0, 0);
    p.setFace('wide', 0.5 * wow, w);
    p.setFace('o', 0.5 * wow, w);
  },
};

/** he turns the monitor back to himself */
const TURN_BACK = curve([
  [0.32, 0],
  [0.95, 1.04, 'out'],
  [1.12, 1, 'inOut'],
]);
const BACK_CLIP: Clip = {
  name: 'web.back',
  duration: 1.5,
  fadeIn: 0.2,
  fadeOut: 0.4,
  secondary: 0.4,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(site.screenLook, 6, 1.6, 1);
      site.face('content');
    }
    if (at(1.0)) site.parked();
  },
  pose(t, p, w, a) {
    const k = TURN_BACK(t);
    site.yaw = YAW_VIEW + (YAW_JOHN - YAW_VIEW) * k;
    const hold = env(t, 0.08, 0.32, 1.0, 1.3);
    turnHand(p, a, site.yaw, hold * w);
  },
};

export const WEB_CLIPS: Record<string, Clip> = {
  type: TYPE_CLIP,
  show: SHOW_CLIP,
  lag: LAG_CLIP,
  fix: FIX_CLIP,
  sync: SYNC_CLIP,
  back: BACK_CLIP,
};

export function webEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = 1;
  d.hold = 0;
  d.scratch = 0;
  d.armYaw.target = d.playYaw(0.27);
  d.armLift.target = 0;
  if (instant) {
    d.armYaw.snap(d.armYaw.target);
    d.armLift.snap(0);
  }
  d.labelColor.target = 0;
  d.stylusColor.target = 0;
  d.paintLabel(LABEL);
  s.letters!.show('THIS SITE', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => siteStance(p, a2);
  a.nod.target = 0;
  a.tap.target = 0;
  a.sway.target = 0;
  a.express('focus');
}

export function webExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.scratch = 0;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
  s.actor!.express('content');
}
