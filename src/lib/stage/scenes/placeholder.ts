import * as THREE from 'three';
import { dotMesh, type Dotted } from '../stipple/dotted';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Stand-in for a scene that has not been built yet: a dotted form on the
 * plinth, so navigation can be exercised end to end.
 */
const POSE: CameraPose = { target: [0.04, 0.86, 0], az: 0, el: 7, fov: 26, fit: [3.2, 2.3], frac: [0.64, 0.88], shift: [0.2, 0.03] };
const POSE_C: CameraPose = { target: [0.02, 0.78, 0], az: 0, el: 9, fov: 32, fit: [3.1, 2.55], frac: [0.98, 0.42], shift: [0, 0.38] };

export async function createPlaceholder(ctx: SceneContext, seed: number): Promise<StageScene> {
  const group = new THREE.Group();
  const geo = new THREE.TorusKnotGeometry(0.42, 0.13, 260, 28, 2 + (seed % 3), 3 + (seed % 4));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  mesh.name = `placeholder${seed}`;
  mesh.position.set(0.05, 0.95, -0.1);
  group.add(mesh);
  const d: Dotted = await dotMesh(mesh, { spacing: ctx.spacing, albedo: 0.85, rim: 0.3 });
  let t = 0;
  return {
    group,
    parts: [d],
    points: d.count,
    pose: (compact) => (compact ? POSE_C : POSE),
    enter(_m: EnterMode) {},
    setPresence(appear, scatter) {
      d.material.uniforms.uAppear.value = appear;
      d.material.uniforms.uScatter.value = scatter;
      if (d.paper) d.paper.visible = appear > 0.9;
    },
    update(dt) {
      t += dt;
      mesh.rotation.set(t * 0.2, t * 0.3, 0);
    },
    dispose() {
      geo.dispose();
      d.points.geometry.dispose();
      d.material.dispose();
      d.paper?.dispose();
    },
  };
}
