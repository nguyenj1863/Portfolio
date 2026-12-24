import * as THREE from 'three';
import type { Album } from '@/content/albums';
import { createHullMaterial, createPaperMaterial, createStippleMaterial, addOutlineNormals } from '../stipple/materials';
import { createPicture, createPrint, type Fonts, type Print } from '../stipple/picture';
import type { Dotted } from '../stipple/dotted';
import { drawLabel } from './music.prints';

/**
 * A record. Its dots stand in rings, and the light falls on them as on
 * grooves: it comes back in two wedges, which stay where they are while the
 * record turns under them.
 */

const TAU = Math.PI * 2;
const PHI = 0.61803398875;
const THIN = 0.0034;

export interface Disc {
  group: THREE.Group;
  /** turns: the vinyl and its label */
  turning: THREE.Group;
  dots: Dotted;
  /** what catches the pointer */
  body: THREE.Mesh;
  label(a: Album): void;
  materials: THREE.ShaderMaterial[];
  dispose(): void;
}

/** rings of dots from one radius to another on both sides, `gap` apart, with a dot every `step` */
function rings(from: number, to: number, gap: number, step: number, spacing: number) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const rank: number[] = [];
  const tone: number[] = [];
  const count = Math.floor((to - from) / gap);
  for (const side of [1, -1])
    for (let k = 0; k <= count; k++) {
      const r = to - k * gap;
      // the bands between two songs, and the run-out next to the label, have hardly any grooves
      const quiet = k % 8 === 7 || k >= count - 1;
      const n = Math.round((TAU * r) / (quiet ? step * 1.6 : step));
      for (let i = 0; i < n; i++) {
        const a = ((i + (k % 2) * 0.5) / n) * TAU;
        const c = Math.cos(a);
        const s = Math.sin(a);
        pos.push(c * r, s * r, side * (THIN / 2));
        nrm.push(0, 0, side);
        // any share of a ring's dots is spread evenly round it
        rank.push((i * PHI + k * 0.7548776662) % 1);
        tone.push(quiet ? 0.42 : 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aRank', new THREE.Float32BufferAttribute(rank, 1));
  g.setAttribute('aAo', new THREE.Float32BufferAttribute(new Float32Array(rank.length).fill(1), 1));
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), to);
  const material = createStippleMaterial({ spacing, rim: 0, tone: true, grooves: true, size: 0.94, density: 1.7 });
  return { points: new THREE.Points(g, material), material, count: rank.length };
}

export function createDisc(R: number, middle: number, fonts: Fonts): Disc {
  const group = new THREE.Group();
  const turning = new THREE.Group();
  group.add(turning);
  const flat = new THREE.CylinderGeometry(R, R, THIN, 112, 1).rotateX(Math.PI / 2);
  const paper = createPaperMaterial({ shade: 0.05 });
  // it is so thin that, pushed back like other bodies, it would end up behind its own outline
  paper.polygonOffset = false;
  const body = new THREE.Mesh(flat, paper);
  addOutlineNormals(flat);
  const hull = new THREE.Mesh(flat, createHullMaterial(1.1));
  hull.name = 'disc:hull';
  const { points, material, count } = rings(middle + 0.013, R - 0.008, 0.0112, 0.0056, 0.0056);
  points.renderOrder = 2;
  turning.add(body, hull, points);
  const prints: Print[] = [];
  const pictures: THREE.ShaderMaterial[] = [];
  const round = new THREE.CircleGeometry(middle, 56);
  for (const side of ['A', 'B'] as const) {
    const print = createPrint(512, 512);
    const m = createPicture(print.texture, { lit: 0.3 });
    const mesh = new THREE.Mesh(round, m);
    mesh.position.z = (side === 'A' ? 1 : -1) * (THIN / 2 + 0.0009);
    if (side === 'B') mesh.rotation.y = Math.PI;
    turning.add(mesh);
    prints.push(print);
    pictures.push(m);
  }
  return {
    group,
    turning,
    body,
    dots: { mesh: body, points, material, paper, hull, count, ms: 0 },
    label(a) {
      prints.forEach((p, i) => p.draw((g) => drawLabel(g, a, i ? 'B' : 'A', fonts)));
    },
    materials: pictures,
    dispose() {
      flat.dispose();
      round.dispose();
      points.geometry.dispose();
      material.dispose();
      paper.dispose();
      (hull.material as THREE.Material).dispose();
      for (const m of pictures) m.dispose();
      for (const p of prints) p.texture.dispose();
    },
  };
}
