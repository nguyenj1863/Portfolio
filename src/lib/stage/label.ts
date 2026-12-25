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
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';
import { TECH_ACTIVE } from './palette';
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
const family = () => getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim() || 'system-ui, sans-serif';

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

/** both materials of a plate read how active it is from here: 0 at rest, 1 in the visitor's hand */
export interface Active {
  value: number;
}
const active = { value: new THREE.Color(TECH_ACTIVE) };

const PLATE_VERT = /* glsl */ `
varying vec3 vNo;
varying vec3 vNv;
void main() {
  vNo = normal;
  vNv = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLATE_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uLetterD;
uniform vec3 uLetterL;
uniform vec3 uLetterSideD;
uniform vec3 uLetterSideL;
uniform vec3 uActive;
uniform vec3 uKeyV;
uniform float uOn;
varying vec3 vNo;
varying vec3 vNv;
void main() {
  float th = envAt(gl_FragCoord.xy);
  // the front is as it was mixed, no light changes it; the edge round it has some shape
  float front = smoothstep(0.8, 0.97, vNo.z);
  float light = 0.5 + 0.62 * clamp(dot(normalize(vNv), uKeyV) * 0.75 + 0.35, 0.0, 1.0);
  vec3 face = mix(mix(uLetterD, uLetterL, th), uActive, uOn);
  vec3 side = mix(mix(uLetterSideD, uLetterSideL * 0.42, th), uActive * 0.72, uOn) * light;
  gl_FragColor = vec4(mix(side, face, front), 1.0);
  #include <colorspace_fragment>
}
`;

/** the body of a nameplate: off-white on dark ground, near black on light ground, and one green in the hand on both */
export function createPlateMaterial(on: Active) {
  return new THREE.ShaderMaterial({
    name: 'stage:plate',
    uniforms: { ...envUniforms(), ...(colorUniforms('letter', 'letterSide').uniforms as Record<string, THREE.IUniform>), uKeyV: SHARED.uKeyV, uActive: active, uOn: on },
    vertexShader: PLATE_VERT,
    fragmentShader: PLATE_FRAG,
  });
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
uniform float uOn;
varying vec2 vUv;
void main() {
  float a = texture2D(uMap, vUv).a * uOpacity;
  if (a < 0.01) discard;
  // the plate has the colour of the letters, and the print that of the page; on green it is white
  gl_FragColor = vec4(mix(mix(uBgD, uBgL, envAt(gl_FragCoord.xy)), vec3(1.0), uOn), a);
  #include <colorspace_fragment>
}
`;

export type LabelMaterial = THREE.ShaderMaterial & { uniforms: { uOpacity: { value: number }; uMap: { value: THREE.Texture } } };

export function createLabelMaterial(texture: THREE.Texture, on: Active): LabelMaterial {
  return new THREE.ShaderMaterial({
    name: 'stage:label',
    uniforms: { ...envUniforms(), ...(colorUniforms('bg').uniforms as Record<string, THREE.IUniform>), uMap: { value: texture }, uOpacity: { value: 1 }, uOn: on },
    vertexShader: LABEL_VERT,
    fragmentShader: LABEL_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }) as unknown as LabelMaterial;
}
