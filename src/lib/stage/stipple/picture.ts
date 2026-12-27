import * as THREE from 'three';
import { ENV_GLSL, GATHER_GLSL, SHARED, envUniforms } from '../shared';

/**
 * Pictures in their own colours: album covers, screens, printed paper and
 * labels. No dots, no theme, no filter; at most a little of the room's light
 * on something that is a sheet of paper rather than a lit screen.
 */

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  vUv = uv;
  vNv = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform sampler2D uMap;
uniform vec4 uCrop;
uniform float uLit;
uniform float uGloss;
uniform float uDark;
uniform float uFade;
uniform vec3 uKeyV;
varying vec2 vUv;
varying vec3 vNv;
varying vec3 vPv;
PAINT_GLSL
void main() {
  gather(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  if (!gl_FrontFacing) n = -n;
  vec4 tex = texture2D(uMap, uCrop.xy + vUv * uCrop.zw);
  if (tex.a < 0.01) discard;
  vec3 col = tex.rgb;
  PAINT_IT
  float k = 0.5 + 0.5 * dot(n, uKeyV);
  col *= mix(1.0, 0.72 + 0.36 * k, uLit);
  // a paper label in a dark room is a little less than white
  col *= mix(mix(1.0, 0.9, uDark), 1.0, envAt(gl_FragCoord.xy));
  vec3 v = normalize(-vPv);
  vec3 h = normalize(uKeyV + v);
  col += (pow(max(dot(n, h), 0.0), 50.0) * 0.25 + pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.12) * uGloss;
  gl_FragColor = vec4(col, tex.a * uFade);
  #include <colorspace_fragment>
}
`;

export interface PictureOpts {
  /** paper takes some light and shade (0: a lit screen) */
  lit?: number;
  /** a sheen, for lacquered covers and glass screens */
  gloss?: number;
  twoSided?: boolean;
  transparent?: boolean;
  /** GLSL with `void paint(vec2 at, inout vec3 col)`: something lies on the picture (at: its place on it, 0..1), and `uniforms` of the scene's own for that */
  paint?: string;
  uniforms?: Record<string, THREE.IUniform>;
}

export function createPicture(map: THREE.Texture, o: PictureOpts = {}) {
  return new THREE.ShaderMaterial({
    name: 'stage:picture',
    uniforms: {
      ...envUniforms(),
      uMap: { value: map },
      uCrop: { value: new THREE.Vector4(0, 0, 1, 1) },
      uLit: { value: o.lit ?? 0 },
      uGloss: { value: o.gloss ?? 0 },
      uDark: { value: o.lit ? 1 : 0 },
      uFade: { value: 1 },
      uAppear: { value: 1 },
      uKeyV: SHARED.uKeyV,
      ...o.uniforms,
    },
    vertexShader: VERT,
    fragmentShader: FRAG.replace('PAINT_GLSL', o.paint ?? '').replace('PAINT_IT', o.paint ? 'paint(vUv, col);' : ''),
    side: o.twoSided ? THREE.DoubleSide : THREE.FrontSide,
    transparent: !!o.transparent,
  });
}

/** what a texture is made of is decoded elsewhere, unless this browser would leave it upside down (Safari before 17) */
let apart: Promise<boolean> | null = null;
async function decodesApart() {
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 2;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 1, 1);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok));
    const turned = await createImageBitmap(blob!, AS_IS);
    g.clearRect(0, 0, 1, 2);
    g.drawImage(turned, 0, 0);
    return g.getImageData(0, 1, 1, 1).data[3] > 128;
  } catch {
    return false;
  }
}
const AS_IS: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

/** a picture file, ready for the shader: the page doesn't stop to decode it when it is first drawn */
export async function loadPicture(url: string): Promise<THREE.Texture> {
  let t: THREE.Texture;
  if (await (apart ??= decodesApart())) {
    const file = await fetch(url);
    if (!file.ok) throw new Error(`${url}: ${file.status}`);
    t = new THREE.Texture(await createImageBitmap(await file.blob(), AS_IS));
    t.flipY = false;
    t.needsUpdate = true;
  } else t = await new THREE.TextureLoader().loadAsync(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface Print {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  /** draw again and send it to the graphics card */
  draw(fn: (g: CanvasRenderingContext2D, w: number, h: number) => void): void;
}

/** a canvas to print on; sizes are in its own units, `scale` pixels each */
export function createPrint(w: number, h: number, scale = 1): Print {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const g = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return {
    canvas,
    g,
    texture,
    draw(fn) {
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, w, h);
      g.save();
      fn(g, w, h);
      g.restore();
      texture.needsUpdate = true;
    },
  };
}

/** the page's fonts, for canvases (resolved once they are loaded) */
export async function printFonts() {
  const cs = getComputedStyle(document.documentElement);
  const sans = cs.getPropertyValue('--font-text').trim() || 'sans-serif';
  const mono = cs.getPropertyValue('--font-label').trim() || 'monospace';
  try {
    await Promise.race([
      Promise.all([`800 40px ${sans}`, `600 40px ${sans}`, `400 40px ${mono}`, `600 40px ${mono}`].map((f) => document.fonts.load(f))),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch {
    // a missing font only changes the lettering
  }
  return {
    sans: (weight: number, px: number) => `${weight} ${px}px ${sans}`,
    mono: (weight: number, px: number) => `${weight} ${px}px ${mono}`,
  };
}
export type Fonts = Awaited<ReturnType<typeof printFonts>>;
