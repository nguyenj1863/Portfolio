import * as THREE from 'three';
import { rrect } from '../techobjects';

/** Small solid shapes the scenes share. */

/** a box with rounded edges, centred on the origin */
export function roundedBlock(w: number, h: number, d: number, r: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(rrect(w - bevel * 2, h - bevel * 2, r), {
    depth: d - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  g.translate(0, 0, -(d - bevel * 2) / 2);
  return g;
}

/** an arrow pointer facing +Z, its tip at the origin, `size` tall */
export function pointerGeometry(size = 0.22) {
  const P: [number, number][] = [
    [0, 0],
    [0, -0.17],
    [0.04, -0.133],
    [0.07, -0.198],
    [0.097, -0.186],
    [0.068, -0.122],
    [0.12, -0.122],
  ];
  const s = new THREE.Shape();
  s.moveTo(P[0][0], P[0][1]);
  for (const [x, y] of P.slice(1)) s.lineTo(x, y);
  s.lineTo(P[0][0], P[0][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -0.011);
  const k = size / 0.17;
  g.scale(k, k, k);
  return g;
}

/** a check mark facing +Z, centred, `size` wide */
export function checkGeometry(size = 0.08, depth = 0.016) {
  const s = new THREE.Shape();
  const P: [number, number][] = [
    [-0.5, 0.02],
    [-0.36, 0.16],
    [-0.14, -0.06],
    [0.36, 0.44],
    [0.5, 0.3],
    [-0.14, -0.34],
  ];
  s.moveTo(P[0][0], P[0][1]);
  for (const [x, y] of P.slice(1)) s.lineTo(x, y);
  s.lineTo(P[0][0], P[0][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0.0, -0.1);
  g.scale(size, size, depth / 0.32);
  return g;
}
