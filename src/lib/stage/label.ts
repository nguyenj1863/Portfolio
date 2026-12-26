import * as THREE from 'three';
import type { ReactElement } from 'react';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';
import { TECH_ACTIVE, TECH_METAL } from './palette';
import { CHIP } from './chip';
import { TECH, type TechId } from '@/content/tech';

/**
 * What a technology piece looks like (its shape: chip.ts). The print on it, an
 * icon and a name, is drawn with the page's own monospaced font onto a canvas,
 * white on transparent, and used as a mask. The colours come from the theme in
 * the shader, so a piece changes with the room behind it. All icons are
 * one-colour, so all pieces look alike.
 */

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
const iconSvg = (id: TechId): string => toSvg(TECH[id].Icon({}) as ReactElement<Record<string, unknown>>);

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

/** the monospaced family next/font registered for the page */
const family = () => getComputedStyle(document.documentElement).getPropertyValue('--font-plex-mono').trim() || 'ui-monospace, monospace';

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
 * The print: the icon and the name beside it, in the measures of the housing
 * they stand on (one of 27 px has an icon of 14 and letters of 11.6), several
 * times as large as it is ever seen.
 */
export async function drawPlate(id: TechId): Promise<Label> {
  const k = 5;
  const H = 27 * k;
  const type = 11.6 * k;
  const icon = 14 * k;
  const pad = 9.5 * k;
  const gap = 6 * k;
  const font = `500 ${type}px ${family()}`;
  const [img] = await Promise.all([svgImage(iconSvg(id)), fontsReady(font)]);
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const set = () => {
    g.font = font;
    g.fontKerning = 'normal';
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${-0.018 * type}px`;
  };
  set();
  const text = TECH[id].label;
  canvas.width = Math.ceil(pad + icon + gap + g.measureText(text).width + pad);
  canvas.height = H;
  set();
  g.fillStyle = g.strokeStyle = '#fff';
  g.textBaseline = 'alphabetic';
  g.drawImage(img, pad, (H - icon) / 2, icon, icon);
  const at = [pad + icon + gap, H / 2 + type * 0.345] as const;
  g.fillText(text, ...at);
  // (a little bolder than the weight the page has, or it would look thin at this size)
  g.lineWidth = type * 0.034;
  g.lineJoin = 'round';
  g.strokeText(text, ...at);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  return { texture, aspect: canvas.width / canvas.height };
}

/** both materials of a piece read how active it is from here: 0 at rest, 1 in the visitor's hand */
export interface Active {
  value: number;
}
const active = { value: new THREE.Color(TECH_ACTIVE) };
/**
 * The green travels along the piece instead of fading in: half way between
 * white on green and black on white there would be nothing to read. `along`:
 * 0 at its left end, 1 at its right.
 */
const ON_GLSL = /* glsl */ `
uniform float uOn;
float greenAt(float along) {
  return smoothstep(0.0, 0.2, uOn * 1.2 - along);
}
`;
const metal = { value: new THREE.Color(TECH_METAL) };

/**
 * `uNear` 1: in front of everything, wherever it is taken, a sculpture's inside
 * included. Its own parts keep their order among themselves.
 */
const NEAR_GLSL = /* glsl */ `
uniform float uNear;
vec4 nearer(vec4 p) {
  return vec4(p.xy, mix(p.z, (p.z + p.w) * 0.7 - p.w, uNear), p.w);
}
`;

const CHIP_VERT = /* glsl */ `
${NEAR_GLSL}
attribute float aMetal;
varying vec3 vPo;
varying vec3 vNo;
varying vec3 vNv;
varying float vMetal;
void main() {
  vPo = position;
  vNo = normal;
  vMetal = aMetal;
  vNv = normalize(normalMatrix * normal);
  gl_Position = nearer(projectionMatrix * modelViewMatrix * vec4(position, 1.0));
}
`;

const CHIP_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uLetterD;
uniform vec3 uLetterL;
uniform vec3 uLetterSideD;
uniform vec3 uLetterSideL;
uniform vec3 uActive;
uniform vec3 uMetal;
uniform vec3 uKeyV;
uniform float uHalf;
${ON_GLSL}varying vec3 vPo;
varying vec3 vNo;
varying vec3 vNv;
varying float vMetal;
void main() {
  vec3 n = normalize(vNv);
  float lit = clamp(dot(n, uKeyV) * 0.75 + 0.35, 0.0, 1.0);
  vec3 col;
  if (vMetal > 0.5) {
    // tinned: bright where the light falls, with a soft shine
    float shine = pow(max(dot(n, normalize(uKeyV + vec3(0.0, 0.0, 1.0))), 0.0), 10.0);
    col = uMetal * (0.52 + 0.62 * lit) + 0.2 * shine;
  } else {
    float th = envAt(gl_FragCoord.xy);
    float on = greenAt(vPo.x / uHalf * 0.5 + 0.5);
    // front and back are as they were mixed, no light changes them unless they turn away; what is round them has some shape
    float flat_ = smoothstep(0.8, 0.97, abs(vNo.z));
    vec3 face = mix(mix(uLetterD, uLetterL, th), uActive, on);
    vec3 side = mix(mix(uLetterSideD, uLetterSideL * 0.42, th), uActive * 0.72, on) * (0.5 + 0.62 * lit);
    // the line where the two halves of the mould met
    side *= 1.0 - 0.34 * (1.0 - smoothstep(0.0004, 0.0016, abs(vPo.z)));
    float away = 1.0 - smoothstep(0.2, 0.7, abs(n.z));
    // the mark at the end where a circuit's first contact is; behind, two of the mould's own
    float mark = vNo.z > 0.0 ? 1.0 - smoothstep(0.0112, 0.0126, length(vec2(vPo.x + uHalf, vPo.y))) : 1.0 - smoothstep(0.0, 0.0012, abs(length(vec2(abs(vPo.x) - uHalf * 0.55, vPo.y)) - 0.016));
    col = mix(side, mix(face, side, mark * 0.6) * (1.0 - 0.3 * away), flat_);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** housing and contacts. The housing is off-white on dark ground, near black on light ground, and one green in the hand on both; `w`: its width (m, at size 1) */
export function createChipMaterial(on: Active, near: Active, w: number) {
  return new THREE.ShaderMaterial({
    name: 'stage:chip',
    uniforms: { ...envUniforms(), ...(colorUniforms('letter', 'letterSide').uniforms as Record<string, THREE.IUniform>), uKeyV: SHARED.uKeyV, uActive: active, uMetal: metal, uOn: on, uNear: near, uHalf: { value: w / 2 } },
    vertexShader: CHIP_VERT,
    fragmentShader: CHIP_FRAG,
  });
}

/** where the print is: a hair in front of the housing */
export const PRINT_AT = CHIP.deep / 2 + 0.0012;

const LABEL_VERT = /* glsl */ `
${NEAR_GLSL}
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = nearer(projectionMatrix * modelViewMatrix * vec4(position, 1.0));
}
`;

const LABEL_FRAG = /* glsl */ `
${ENV_GLSL}
uniform sampler2D uMap;
uniform vec3 uBgD;
uniform vec3 uBgL;
uniform float uOpacity;
${ON_GLSL}
varying vec2 vUv;
void main() {
  float a = texture2D(uMap, vUv).a * uOpacity;
  if (a < 0.01) discard;
  // the housing has the colour of the title's letters, and the print that of the page; on green it is white
  gl_FragColor = vec4(mix(mix(uBgD, uBgL, envAt(gl_FragCoord.xy)), vec3(1.0), greenAt(vUv.x)), a);
  #include <colorspace_fragment>
}
`;

export type LabelMaterial = THREE.ShaderMaterial & { uniforms: { uOpacity: { value: number }; uMap: { value: THREE.Texture } } };

export function createLabelMaterial(texture: THREE.Texture, on: Active, near: Active): LabelMaterial {
  return new THREE.ShaderMaterial({
    name: 'stage:label',
    uniforms: { ...envUniforms(), ...(colorUniforms('bg').uniforms as Record<string, THREE.IUniform>), uMap: { value: texture }, uOpacity: { value: 1 }, uOn: on, uNear: near },
    vertexShader: LABEL_VERT,
    fragmentShader: LABEL_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }) as unknown as LabelMaterial;
}
