import type * as THREE from 'three';

/**
 * Gears that mesh. The first one leads; each of the others is given the one it
 * touches, and turns with it, tooth in gap. Teeth come with the model
 * (extras.teeth), and a gear is built with a tooth at angle 0.
 */
export class Train {
  private readonly gears: { mesh: THREE.Object3D; teeth: number; at: number; k: number }[] = [];

  /** they face the viewer (a gear on the back turns the same way, seen from the front) */
  add(mesh: THREE.Object3D, touches?: THREE.Object3D) {
    const teeth = mesh.userData.teeth as number;
    const a = touches && this.gears.find((g) => g.mesh === touches);
    if (!a) this.gears.push({ mesh, teeth, at: 0, k: 1 / teeth });
    else {
      const phi = Math.atan2(mesh.position.y - a.mesh.position.y, mesh.position.x - a.mesh.position.x);
      const pitch = ((((phi - a.at) * a.teeth) / (Math.PI * 2)) % 1) + 1;
      this.gears.push({ mesh, teeth, at: phi + Math.PI - ((0.5 - pitch) * Math.PI * 2) / teeth, k: -Math.sign(a.k) / teeth });
    }
    return this;
  }

  /** how many teeth have gone by */
  turn(teeth: number) {
    for (const g of this.gears) g.mesh.rotation.z = g.at + teeth * g.k * Math.PI * 2;
  }
}
