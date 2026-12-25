import * as THREE from 'three';
import type { SceneContext } from '@/lib/stage/scenes/types';
import { Seal, type MoodName } from '@/lib/stage/cast/seal';
import { Kit } from '@/lib/stage/scenes/kit';
import { Opening } from '@/lib/stage/opening';
import { createOil } from '@/lib/stage/stipple/oil';
import { createFelt, coat } from '@/lib/stage/stipple/felt';
import { createInkMaterial } from '@/lib/stage/stipple/ink';

/** what a scene asks of the stage, for things that stand here alone */
export const CTX = { reduced: () => false, compact: () => false, prepare() {}, pointer: () => null, tint() {}, veil() {}, say() {}, changed() {} } as unknown as SceneContext;

/** what the materials' test page can show */
export const SPECIMENS: Record<string, (args: Record<string, string>) => Promise<THREE.Object3D>> = {
  async seal(q) {
    const s = await Seal.load(CTX);
    s.feels((q.mood as MoodName) ?? 'rest', true);
    if (q.look) s.look(...(q.look.split(',').map(Number) as [number, number]));
    for (const k of [s.turn, s.nod]) k.snap(k.target);
    s.step(0, 0);
    return s.group;
  },
  /** one part of a model, or all of it: ?show=kit&name=home&parts=arm&at=0,0,0 */
  async kit(q) {
    const kit = await Kit.load(CTX, q.name);
    const g = new THREE.Group();
    for (const n of q.parts ? q.parts.split(',') : kit.root.children.map((c) => c.name)) g.add(kit.get(n));
    g.scale.setScalar(Number(q.size ?? 1));
    return g;
  },
  /** the opening's restaurant: &t=1.2 */
  async restaurant(q) {
    const o = await Opening.load(CTX);
    o.at(Number(q.t ?? 1.2));
    const g = new THREE.Group();
    g.add(...o.scene.children.slice(1));
    return g;
  },
  /** the same shapes in every material */
  async compare() {
    const g = new THREE.Group();
    const shapes = [new THREE.SphereGeometry(0.2, 64, 40), new THREE.TorusGeometry(0.15, 0.07, 32, 64), new THREE.CylinderGeometry(0.14, 0.17, 0.36, 64, 1)];
    const felt = createFelt({ light: ['#F8F0E2', '#F3E8D7'], dark: ['#4E4036', '#86705D'] });
    const green = createFelt({ light: ['#4F7F4C', '#4A7847'], dark: ['#142416', '#1F3520'] });
    const rows = [
      { mat: felt.wool, fuzz: felt.fuzz },
      { mat: green.wool, fuzz: green.fuzz },
      { mat: createInkMaterial({ light: ['#E4E6E1', '#F6F7F3'], dark: ['#171C1A', '#1D221F'], from: 1.02, to: -0.02, soft: 0.5, gloss: 0.4, edge: 0.45 }) },
      { mat: createOil({ light: ['#C89560', '#C08C57'], dark: ['#3B2414', '#5A3B22'], second: ['#DDB07C', '#D6A872'], along: 'x', span: [0.8, 0.42], strokes: 0.5, gloss: 0.18 }) },
      { mat: createOil({ light: ['#D9694B', '#D0603F'], dark: ['#3F1512', '#6B2A22'], second: ['#F0A070', '#E8956A'] }) },
      { mat: createOil({ light: ['#7C8794', '#76828F'], dark: ['#1B2230', '#343D4C'], second: ['#A58F86', '#A08A80'] }) },
    ];
    rows.forEach((r, i) =>
      shapes.forEach((s, j) => {
        const m = new THREE.Mesh(s, r.mat);
        if ('fuzz' in r && r.fuzz) coat(m, r.fuzz);
        m.position.set((i - 2.5) * 0.52, 0.95 - j * 0.46, 0);
        if (j === 1) m.rotation.x = 0.5;
        g.add(m);
      }),
    );
    return g;
  },
  /** all of its moods side by side */
  async moods() {
    const row = new THREE.Group();
    const all: MoodName[] = ['rest', 'curious', 'focus', 'surprised', 'glad', 'proud'];
    for (const [i, m] of all.entries()) {
      const s = await Seal.load(CTX);
      s.feels(m, true);
      s.step(0, 0);
      s.group.position.x = (i - 2.5) * 0.92;
      row.add(s.group);
    }
    return row;
  },
};
