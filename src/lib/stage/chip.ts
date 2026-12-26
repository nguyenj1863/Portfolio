import * as THREE from 'three';

/**
 * The body of a technology piece: a slim moulded housing like that of an
 * integrated circuit, with flat metal contacts along both of its long sides.
 * They come out of the middle of the edge and bend back, as on a component
 * that is about to be put on a board, so there is something to see from the
 * front, from the side and from behind.
 *
 * One mesh for all of it: `aMetal` tells the contacts from the housing (the
 * colours are in label.ts).
 */

/** at size 1 (m): the housing's height and depth, how round its corners are and what is taken off its edges */
export const CHIP = { high: 0.1, deep: 0.03, round: 0.009, bevel: 0.0045 };
/** a contact: how far apart two are, how wide it is and at its tip, how thick, how far it stands out, and how far back it reaches */
const LEG = { pitch: 0.0425, wide: 0.0165, tip: 0.0145, thick: 0.0062, out: 0.0205, back: 0.0125 };
/** no contact nearer to the ends than this */
const EDGE = 0.027;

/** how far the contacts stand out above and below the housing (m, at size 1) */
export const STANDS_OUT = LEG.out + LEG.thick / 2;

/** where the contacts are along a housing of this width: evenly, as many as fit */
export function contacts(w: number) {
  const room = w - 2 * EDGE;
  const n = Math.max(2, Math.floor(room / LEG.pitch) + 1);
  const pitch = Math.min(LEG.pitch, room / (n - 1));
  return Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * pitch);
}

function outline(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** the contacts as triangles with flat faces: a strip of metal along a bent line, once per place and side */
function legs(w: number, at: number[], normal: number[]) {
  const { high } = CHIP;
  const { wide, tip, thick, out, back } = LEG;
  // out of the edge, round the bend, and back: how far out, how far back, how wide
  const way = [
    { y: high / 2 - 0.003, z: 0, w: wide },
    { y: high / 2 + out - 0.0045, z: 0, w: wide },
    { y: high / 2 + out, z: -0.0045, w: (wide + tip) / 2 },
    { y: high / 2 + out + 0.001, z: -back, w: tip },
  ];
  // what is across the metal at each of these places, half its thickness long
  const across = way.map((p, i) => {
    const a = way[Math.max(0, i - 1)];
    const b = way[Math.min(way.length - 1, i + 1)];
    const long = Math.hypot(b.y - a.y, b.z - a.z);
    return { y: (-(b.z - a.z) / long) * (thick / 2), z: ((b.y - a.y) / long) * (thick / 2) };
  });
  const quad = (p: number[][], turned: boolean) => {
    const [a, b, c] = p.map((q) => new THREE.Vector3(...(q as [number, number, number])));
    const n = b.sub(a).cross(c.sub(a)).normalize();
    if (turned) n.negate();
    for (const i of turned ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      at.push(...p[i]);
      normal.push(n.x, n.y, n.z);
    }
  };
  for (const x of contacts(w))
    for (const s of [1, -1]) {
      // the four corners of the metal at each place, seen along it
      const ring = way.map((p, i) => {
        const d = across[i];
        return [
          [x - p.w / 2, s * (p.y + d.y), p.z + d.z],
          [x + p.w / 2, s * (p.y + d.y), p.z + d.z],
          [x + p.w / 2, s * (p.y - d.y), p.z - d.z],
          [x - p.w / 2, s * (p.y - d.y), p.z - d.z],
        ];
      });
      for (let i = 0; i + 1 < ring.length; i++) for (let k = 0; k < 4; k++) quad([ring[i][k], ring[i][(k + 1) % 4], ring[i + 1][(k + 1) % 4], ring[i + 1][k]], s < 0);
      quad(ring[ring.length - 1], s < 0);
    }
}

/** housing and contacts of a piece this wide (m, at size 1) */
export function chipGeometry(w: number) {
  const { high, deep, round, bevel } = CHIP;
  const housing = new THREE.ExtrudeGeometry(outline(w - bevel * 2, high - bevel * 2, round), {
    depth: deep - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  housing.translate(0, 0, -deep / 2 + bevel);
  const at = [...housing.getAttribute('position').array];
  const normal = [...housing.getAttribute('normal').array];
  const solid = at.length / 3;
  legs(w, at, normal);
  housing.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('aMetal', new THREE.Float32BufferAttribute(Float32Array.from({ length: at.length / 3 }, (_, i) => (i < solid ? 0 : 1)), 1));
  return geo;
}
