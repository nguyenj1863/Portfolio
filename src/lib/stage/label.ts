import * as THREE from 'three';
import type { ReactElement } from 'react';
import type { IconType } from 'react-icons';
import {
  SiAmazonwebservices,
  SiBlender,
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
import { CHexagon, TECH, type TechId } from '@/content/tech';

/**
 * The print of a nameplate: an icon and a name, drawn with the page's own font
 * onto a canvas, white on transparent, and used as a mask. The colour comes
 * from the theme in the shader, so it follows the halftone front like
 * everything else. All icons are one-colour, so all plates look alike.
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
  c: CHexagon,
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

/** any one-colour react-icons glyph, drawn in white */
const iconSvg = (id: TechId): string => toSvg(GLYPHS[id]({}) as ReactElement<Record<string, unknown>>);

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

/** the family next/font registered for the page */
const family = () => getComputedStyle(document.documentElement).getPropertyValue('--font-archivo').trim() || 'Archivo, system-ui, sans-serif';

async function fontsReady(font: string) {
  try {
    await document.fonts.load(font);
  } catch {
    // a fallback font still draws
  }
}

export interface Label {
  texture: THREE.CanvasTexture;
  /** width / height */
  aspect: number;
}

/**
 * The print of a nameplate: the icon and the name beside it, in the measures
 * of the plate they stand on (a plate of 27 px has an icon of 14 and letters
 * of 12), several times as large as it is ever seen.
 */
export async function drawPlate(id: TechId): Promise<Label> {
  const k = 5;
  const H = 27 * k;
  const type = 12.2 * k;
  const icon = 14 * k;
  const pad = 9 * k;
  const gap = 6.5 * k;
  const font = `640 ${type}px ${family()}`;
  const [img] = await Promise.all([svgImage(iconSvg(id)), fontsReady(font)]);
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const set = () => {
    g.font = font;
    g.fontKerning = 'normal';
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${0.004 * type}px`;
  };
  set();
  const text = TECH[id].label;
  canvas.width = Math.ceil(pad + icon + gap + g.measureText(text).width + pad * 1.08);
  canvas.height = H;
  set();
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  g.drawImage(img, pad, (H - icon) / 2, icon, icon);
  g.fillText(text, pad + icon + gap, H / 2 + type * 0.352);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  return { texture, aspect: canvas.width / canvas.height };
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
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float a = texture2D(uMap, vUv).a * uOpacity;
  if (a < 0.01) discard;
  // the plate has the colour of the letters, and the print that of the page
  gl_FragColor = vec4(mix(uBgD, uBgL, envAt(gl_FragCoord.xy)), a);
  #include <colorspace_fragment>
}
`;

export type LabelMaterial = THREE.ShaderMaterial & { uniforms: { uOpacity: { value: number }; uMap: { value: THREE.Texture } } };

export function createLabelMaterial(texture: THREE.Texture): LabelMaterial {
  return new THREE.ShaderMaterial({
    name: 'stage:label',
    uniforms: { ...envUniforms(), ...(colorUniforms('bg').uniforms as Record<string, THREE.IUniform>), uMap: { value: texture }, uOpacity: { value: 1 } },
    vertexShader: LABEL_VERT,
    fragmentShader: LABEL_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }) as unknown as LabelMaterial;
}
