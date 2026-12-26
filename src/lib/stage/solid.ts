import type * as THREE from 'three';

/**
 * What of a sculpture is really there, where its points say it is: for the
 * dots it falls apart into (dust.ts) and for the places round it that are free
 * (outline.ts).
 *
 * Not among it: outlines and other second copies of a surface, a cable that
 * its shader lays, stand-ins for the pointer, and what is only seen through a
 * window (`userData.behind` on its group), like the world of a game behind a
 * screen, which is far larger than the sculpture.
 */
const NOT = /(:hull|:far|:fuzz|^cable)$/;

export function solids(art: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o.userData.behind) return;
    const m = o as THREE.Mesh;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
    if (m.isMesh && mat?.visible && !NOT.test(m.name) && m.geometry?.getAttribute('position')) out.push(m);
    for (const c of o.children) walk(c);
  };
  walk(art);
  return out;
}
