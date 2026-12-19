import * as THREE from 'three';
import { sampleAsync } from './pool';
import { hashString } from './sample';
import {
  addOutlineNormals,
  createHullMaterial,
  createPaperMaterial,
  createStippleMaterial,
  type StippleMaterial,
  type StippleOpts,
} from './materials';

/**
 * Turn a mesh into a dotted object. The mesh stays where it is (so animating
 * its node moves everything) and becomes the paper; the dots and the optional
 * ink hull are its children. Sampling runs in workers.
 */

export interface DotSpec extends Omit<StippleOpts, 'spacing'> {
  /** point spacing in the mesh's own units */
  spacing: number;
  /** fill the body with paper (default: yes, except glass) */
  paper?: boolean;
  /** shading under the dots, 0..0.1 */
  shade?: number;
  /** outline width in CSS px (0 = none) */
  hull?: number;
  hullAccent?: number;
  /** cap on the number of points */
  max?: number;
  /** stable seed (defaults to the mesh name) */
  seed?: string;
}

export interface Dotted {
  mesh: THREE.Mesh;
  points: THREE.Points;
  material: StippleMaterial;
  paper: THREE.ShaderMaterial | null;
  hull: THREE.Mesh | null;
  count: number;
  ms: number;
}

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });

/** spacing multiplier per device tier: fewer, slightly larger-spaced points on weaker devices */
export const TIER_SPACING = { low: 1.5, medium: 1.18, high: 1 } as const;

export async function dotMesh(mesh: THREE.Mesh, spec: DotSpec, spacingScale = 1): Promise<Dotted> {
  const geo = mesh.geometry as THREE.BufferGeometry;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  const uvA = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const toF32 = (a: THREE.BufferAttribute, comps: number) => {
    const out = new Float32Array(a.count * comps);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < comps; c++) out[i * comps + c] = a.getComponent(i, c);
    return out;
  };
  // the AO colour carries occlusion in red and, where Blender painted one, a surface tone in green
  let ao: Float32Array | null = null;
  let tone: Float32Array | null = null;
  if (col) {
    ao = new Float32Array(col.count);
    tone = new Float32Array(col.count);
    let painted = false;
    for (let i = 0; i < col.count; i++) {
      ao[i] = col.getX(i);
      tone[i] = col.getY(i);
      if (Math.abs(tone[i] - ao[i]) > 0.02) painted = true;
    }
    if (!painted) tone = null;
  }
  const index = geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : null;
  const spacing = spec.spacing * spacingScale;
  const out = await sampleAsync({
    position: toF32(pos, 3),
    normal: toF32(nrm, 3),
    index,
    ao,
    tone,
    uv: spec.map && uvA ? toF32(uvA, 2) : null,
    spacing,
    seed: hashString(spec.seed ?? mesh.name ?? 'part'),
    max: spec.max ?? 600000,
  });

  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(out.position, 3));
  pg.setAttribute('normal', new THREE.BufferAttribute(out.normal, 3));
  pg.setAttribute('aAo', new THREE.BufferAttribute(out.ao, 1));
  pg.setAttribute('aRank', new THREE.BufferAttribute(out.rank, 1));
  if (out.uv) pg.setAttribute('uv', new THREE.BufferAttribute(out.uv, 2));
  if (out.tone) pg.setAttribute('aTone', new THREE.BufferAttribute(out.tone, 1));
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  pg.boundingSphere = geo.boundingSphere!.clone();
  pg.boundingSphere.radius *= 1.05;

  const material = createStippleMaterial({ ...spec, spacing, tone: !!out.tone });
  const points = new THREE.Points(pg, material);
  points.name = `${mesh.name}:dots`;
  points.renderOrder = 2;
  mesh.add(points);

  let paper: THREE.ShaderMaterial | null = null;
  const wantsPaper = spec.paper ?? !spec.glass;
  if (wantsPaper) {
    paper = createPaperMaterial({ shade: spec.shade, side: spec.twoSided ? THREE.DoubleSide : THREE.FrontSide });
    mesh.material = paper;
  } else {
    mesh.material = HIDDEN;
  }

  let hull: THREE.Mesh | null = null;
  if (spec.hull && spec.hull > 0) {
    addOutlineNormals(geo);
    hull = new THREE.Mesh(geo, createHullMaterial(spec.hull, spec.hullAccent ?? 0));
    hull.name = `${mesh.name}:hull`;
    hull.renderOrder = 0;
    mesh.add(hull);
  }
  return { mesh, points, material, paper, hull, count: out.count, ms: out.ms };
}

/** set the assembly state of a group of dotted parts at once */
export function setAppear(parts: Dotted[], appear: number, scatter = 0) {
  for (const p of parts) {
    p.material.uniforms.uAppear.value = appear;
    p.material.uniforms.uScatter.value = scatter;
  }
}
