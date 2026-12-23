import * as THREE from 'three';
import type { ReactElement } from 'react';
import type { IconType } from 'react-icons';
import {
  SiAmazonwebservices,
  SiBlender,
  SiC,
  SiClaude,
  SiCmake,
  SiCplusplus,
  SiDocker,
  SiEspressif,
  SiFastapi,
  SiFlask,
  SiGooglecloud,
  SiGooglegemini,
  SiJavascript,
  SiLua,
  SiMapbox,
  SiNextdotjs,
  SiOllama,
  SiPandas,
  SiPostgresql,
  SiPython,
  SiPytorch,
  SiQt,
  SiRaspberrypi,
  SiReact,
  SiRobloxstudio,
  SiTensorflow,
  SiThreedotjs,
  SiTwilio,
  SiTypescript,
} from 'react-icons/si';
import { FaFileExcel, FaJava, FaKey, FaMicrosoft } from 'react-icons/fa6';
import { ENV_GLSL, envUniforms, colorUniforms } from './shared';
import type { TechId } from '@/content/tech';

/**
 * Crisp words in the 3D scenes: icons and names drawn with the page's own
 * fonts onto a canvas, white on transparent, and used as a mask. The colour
 * comes from the theme in the shader (it follows the halftone wave like
 * everything else), and turns emerald when the object is hovered.
 *
 * Icons here are one-colour (Simple Icons and Lucide via react-icons), so
 * every technology object shares one treatment.
 */

const GLYPHS: Record<TechId, IconType> = {
  python: SiPython,
  flask: SiFlask,
  react: SiReact,
  typescript: SiTypescript,
  textract: SiAmazonwebservices,
  docker: SiDocker,
  postgresql: SiPostgresql,
  pytorch: SiPytorch,
  pandas: SiPandas,
  java: FaJava,
  javascript: SiJavascript,
  c: SiC,
  lua: SiLua,
  robloxstudio: SiRobloxstudio,
  cpp20: SiCplusplus,
  qt: SiQt,
  ollama: SiOllama,
  fastapi: SiFastapi,
  claude: SiClaude,
  nextjs: SiNextdotjs,
  tensorflow: SiTensorflow,
  threejs: SiThreedotjs,
  gemini: SiGooglegemini,
  blender: SiBlender,
  cmake: SiCmake,
  googlecloud: SiGooglecloud,
  raspberrypi: SiRaspberrypi,
  twilio: SiTwilio,
  espressif: SiEspressif,
  mapbox: SiMapbox,
  excel: FaFileExcel,
  office: FaMicrosoft,
  mfa: FaKey,
};

/** React's camelCase SVG props as attributes (strokeWidth -> stroke-width); viewBox stays as it is */
const kebab = (k: string) => (k === 'viewBox' ? k : k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()));

/** an icon component's element tree as SVG markup, drawn in white */
function toSvg(el: ReactElement<Record<string, unknown>>): string {
  const walk = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) return node.map(walk).join('');
    const e = node as ReactElement<Record<string, unknown>>;
    if (typeof e.type !== 'string') return walk(e.props?.children);
    const attrs = Object.entries(e.props ?? {})
      .filter(([k, v]) => k !== 'children' && v != null && typeof v !== 'object')
      .map(([k, v]) => `${kebab(k)}="${String(v).replace(/currentColor/g, '#fff')}"`)
      .join(' ');
    return `<${e.type} ${attrs}>${walk(e.props?.children)}</${e.type}>`;
  };
  const attr = (el.props.attr ?? {}) as Record<string, string>;
  const root = Object.entries(attr)
    .map(([k, v]) => `${kebab(k)}="${String(v).replace(/currentColor/g, '#fff')}"`)
    .join(' ');
  const fill = attr.fill === 'none' ? '' : ' fill="#fff"';
  return `<svg xmlns="http://www.w3.org/2000/svg" ${root}${fill} width="256" height="256">${walk(el.props.children)}</svg>`;
}

export function techIconSvg(id: TechId): string {
  return iconSvg(GLYPHS[id]);
}

/** any one-colour react-icons glyph, drawn in white */
export function iconSvg(Icon: IconType): string {
  return toSvg(Icon({}) as ReactElement<Record<string, unknown>>);
}

const images = new Map<string, Promise<HTMLImageElement>>();
function svgImage(svg: string) {
  let p = images.get(svg);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    images.set(svg, p);
  }
  return p;
}

let families: { sans: string; mono: string } | null = null;
/** the families next/font registered for the page (falling back to generic ones) */
export function fontFamilies() {
  if (!families) {
    const cs = getComputedStyle(document.documentElement);
    families = {
      sans: cs.getPropertyValue('--font-archivo').trim() || 'Archivo, system-ui, sans-serif',
      mono: cs.getPropertyValue('--font-plex-mono').trim() || 'ui-monospace, monospace',
    };
  }
  return families;
}

async function fontsReady(font: string) {
  try {
    await document.fonts.load(font);
  } catch {
    // a fallback font still draws
  }
}

export interface LabelSpec {
  text: string;
  /** a second, smaller line (stack layout) or a prefix in mono (row layout) */
  sub?: string;
  /** its size against the main text (default 0.5) */
  subScale?: number;
  icon?: string | null;
  layout?: 'row' | 'stack' | 'coin';
  font?: 'sans' | 'mono';
  weight?: number;
  /** text size in canvas pixels */
  px?: number;
}

export interface Label {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  /** width / height */
  aspect: number;
}

function fontsOf(spec: LabelSpec) {
  const px = spec.px ?? 64;
  const fam = fontFamilies();
  const family = spec.font === 'mono' ? fam.mono : fam.sans;
  const weight = spec.weight ?? (spec.font === 'mono' ? 500 : 700);
  return { px, font: `${weight} ${px}px ${family}`, subFont: `500 ${Math.round(px * (spec.subScale ?? 0.5))}px ${fam.mono}` };
}

/** draw a label (white on transparent) into a texture, once its fonts and icon have loaded */
export async function drawLabel(spec: LabelSpec, into?: Label): Promise<Label> {
  const { font, subFont } = fontsOf(spec);
  await Promise.all([fontsReady(font), spec.sub ? fontsReady(subFont) : null]);
  const img = spec.icon ? await svgImage(spec.icon) : null;
  return paintLabel(spec, img, into);
}

/**
 * Draw a label now (its fonts already loaded by an earlier drawLabel). Into an
 * existing label the canvas must keep its size: the texture's storage is fixed
 * once uploaded (counters use monospaced digits of a fixed count).
 */
export function paintLabel(spec: LabelSpec, img: HTMLImageElement | null, into?: Label): Label {
  const { px, font, subFont } = fontsOf(spec);
  const canvas = into?.canvas ?? document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  g.font = font;
  const tw = Math.ceil(g.measureText(spec.text).width);
  g.font = subFont;
  const sw = spec.sub ? Math.ceil(g.measureText(spec.sub).width) : 0;
  const pad = Math.round(px * 0.32);
  let w: number;
  let h: number;
  const coin = spec.layout === 'coin';
  const stack = spec.layout === 'stack';
  const icon = img ? Math.round(px * (stack ? 1.5 : 1.1)) : 0;
  const gap = img ? Math.round(px * 0.34) : 0;
  if (coin) w = h = px * 6.2;
  else if (stack) {
    w = Math.max(icon, tw, sw) + pad * 2;
    h = pad + icon + (img ? gap : 0) + px + (spec.sub ? px * 0.75 : 0) + pad;
  } else {
    const subW = spec.sub ? sw + Math.round(px * 0.3) : 0;
    w = pad + icon + gap + subW + tw + pad;
    h = Math.round(px * 1.7);
  }
  if (!into) {
    canvas.width = Math.ceil(w);
    canvas.height = Math.ceil(h);
  }
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  if (coin) {
    // always the same size: a long name is set smaller
    const size = px * 1.62;
    if (img) g.drawImage(img, (canvas.width - size) / 2, canvas.height * 0.17, size, size);
    g.font = font.replace(`${px}px`, `${Math.min(px, (px * canvas.width * 0.9) / tw)}px`);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(spec.text, canvas.width / 2, canvas.height * 0.665);
  } else if (stack) {
    let y = pad;
    if (img) {
      g.drawImage(img, (canvas.width - icon) / 2, y, icon, icon);
      y += icon + gap;
    }
    g.font = font;
    g.textAlign = 'center';
    g.fillText(spec.text, canvas.width / 2, y + px * 0.8);
    if (spec.sub) {
      g.font = subFont;
      g.globalAlpha = 0.7;
      g.fillText(spec.sub, canvas.width / 2, y + px * 0.8 + px * 0.72);
      g.globalAlpha = 1;
    }
  } else {
    let x = pad;
    const mid = canvas.height / 2;
    if (img) {
      g.drawImage(img, x, mid - icon / 2, icon, icon);
      x += icon + gap;
    }
    if (spec.sub) {
      g.font = subFont;
      g.globalAlpha = 0.7;
      g.textAlign = 'left';
      g.fillText(spec.sub, x, mid + px * 0.18);
      g.globalAlpha = 1;
      x += sw + Math.round(px * 0.3);
    }
    g.font = font;
    g.textAlign = 'left';
    g.fillText(spec.text, x, mid + px * 0.35);
  }
  let texture = into?.texture;
  if (texture) texture.needsUpdate = true;
  else {
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 4;
  }
  return { canvas, texture, aspect: canvas.width / canvas.height };
}

const LABEL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const LABEL_FRAG = /* glsl */ `
${ENV_GLSL}
uniform sampler2D uMap;
uniform vec3 uBgD;
uniform vec3 uBgL;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform float uOnLight;
uniform float uHover;
uniform vec3 uDeep;
uniform vec3 uBright;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float th = envAt(gl_FragCoord.xy);
  float a = texture2D(uMap, vUv).a * uOpacity;
  if (a < 0.01) discard;
  // on an object the colour of the letters (light on dark pages) the words take the page's colour;
  // straight on the page (uOnLight = 0) they take the ink's
  vec3 onObject = mix(uBgD, uBgL, th);
  vec3 onPage = mix(uInkD, uInkL, th);
  vec3 col = mix(onPage, onObject, uOnLight);
  // emerald when hovered: the deep one on light objects, the bright one on dark ones
  vec3 hov = mix(mix(uAccentD, uAccentL, th), mix(uDeep, uBright, th), uOnLight);
  col = mix(col, hov, uHover);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

export type LabelMaterial = THREE.ShaderMaterial & { uniforms: { uHover: { value: number }; uOpacity: { value: number }; uMap: { value: THREE.Texture } } };

/** words on an object (`onObject`, the default) or straight on the page */
export function createLabelMaterial(texture: THREE.Texture, onObject = true): LabelMaterial {
  const cu = colorUniforms('bg', 'ink', 'accent');
  return new THREE.ShaderMaterial({
    name: 'stage:label',
    uniforms: {
      ...envUniforms(),
      ...cu.uniforms,
      uMap: { value: texture },
      uOnLight: { value: onObject ? 1 : 0 },
      uDeep: { value: new THREE.Color('#0B7A48') },
      uBright: { value: new THREE.Color('#26D980') },
      uHover: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: LABEL_VERT,
    fragmentShader: LABEL_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }) as LabelMaterial;
}
