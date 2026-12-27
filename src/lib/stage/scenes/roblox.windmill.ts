import * as THREE from 'three';
import { Kit, type Look } from './kit';
import { createLamp } from '../stipple/lamp';
import { Wind } from './roblox.wind';
import type { World } from './roblox.world';

/** Windmill Island: what it looks like, and how the wind (roblox.wind.ts) moves it. */

/** the directions of build_windmill.py: along the narrow end, across it, and where the blades look */
const ALONG = new THREE.Vector3(-Math.cos(Math.PI / 6), 0, Math.sin(Math.PI / 6));
const ACROSS = new THREE.Vector3(Math.sin(Math.PI / 6), 0, Math.cos(Math.PI / 6));
const FACE = (-28 * Math.PI) / 180;
/** the wind: where the blades look, but more to the side, where one sees what it does */
export const BLOWS = new THREE.Vector3(Math.sin(FACE * 1.9), 0, Math.cos(FACE * 1.9));
/** the middle of the wide end, the height of the grass, and the point it tips about */
export const MILL = new THREE.Vector3(0.32, 0.86, -0.1);
const TIPS = new THREE.Vector3(0.2, 0.7, -0.05);

const bend = (s: number) => 0.045 * Math.sin(1.9 * s);
/** a place on the grass, by how far along the narrow end it is and how far across, in the island's own frame */
export const onIsle = (s: number, t: number, out = new THREE.Vector3()) =>
  out
    .copy(MILL)
    .addScaledVector(ALONG, s)
    .addScaledVector(ACROSS, t + bend(s))
    .sub(TIPS);

/** the clouds round it */
export const COTTON: Look = { as: 'felt', light: ['#D9D9EA', '#F3F2FA'], dark: ['#55547A', '#A7A6CB'], nap: 0.018, ao: 0.7 };

export const WINDMILL: Record<string, Look | string> = (() => {
  const wood: Look = { as: 'oil', light: ['#8F6340', '#9A6B44'], dark: ['#2A180D', '#4A2E1A'], second: ['#A87A52', '#B28357'], along: 'x', span: [0.3, 0.12], strokes: 0.5, gloss: 0.12 };
  const navy: Look = { as: 'oil', light: ['#2C4256', '#31485D'], dark: ['#0C141C', '#15222E'], second: ['#3A546B', '#3F5B73'], along: 'x', span: [0.4, 0.2], strokes: 0.45, gloss: 0.22 };
  const mustard: Look = { as: 'felt', light: ['#C89B2B', '#D2A437'], dark: ['#4A330A', '#7A5A17'], nap: 0.011 };
  const olive: Look = { as: 'felt', light: ['#A3963A', '#ABA043'], dark: ['#353010', '#5C5620'], nap: 0.008 };
  const crowns = ['', '', '', 'o', '', 'o', 'o'].map((o, i) => [`crown_${i}`, o ? olive : mustard]);
  return {
    rock: { as: 'oil', light: ['#6D7078', '#7B7E87'], dark: ['#16171B', '#2A2C33'], second: ['#868A93', '#94979F'], along: 'y', span: [0.42, 0.16], strokes: 0.75, relief: 0.8, broken: 0.4, gloss: 0.05 },
    grass: { as: 'felt', light: ['#74843A', '#81913F'], dark: ['#1F270D', '#3E4A1C'], nap: 0.013 },
    path: { as: 'oil', light: ['#D3BD93', '#DCC79F'], dark: ['#4C3E25', '#85714C'], along: 'x', span: [0.2, 0.1], strokes: 0.4 },
    red: { as: 'oil', light: ['#C63C2D', '#CC4534'], dark: ['#3E0E09', '#6E1D14'], second: ['#DB5B45', '#DF644D'], along: 'y', span: [0.5, 0.14], strokes: 0.6, gloss: 0.16 },
    white: { as: 'oil', light: ['#F2ECE0', '#FEFAF1'], dark: ['#645E54', '#A89E90'], second: ['#FAF6EC', '#FFFDF8'], along: 'y', span: [0.5, 0.14], strokes: 0.4, gloss: 0.12 },
    hat: navy,
    frames: navy,
    door: { ...wood, along: 'y' },
    axle: navy,
    blades: { ...wood, light: ['#B08152', '#BD8D5D'], dark: ['#3A2413', '#61401F'], second: ['#C49766', '#CEA374'], along: 'x' },
    hub: navy,
    fences: { ...wood, light: ['#8A5A37', '#94633D'] },
    ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`trunk_${i}`, { ...wood, along: 'y' }])),
    ...Object.fromEntries(crowns),
    bushes: { ...mustard, light: ['#D3B23C', '#DDBB45'], nap: 0.007 } as Look,
    rope: 'graphite',
    anchor: 'coal',
  };
})();

export class Windmill implements World {
  readonly root: THREE.Object3D;
  readonly shown = new THREE.Quaternion();
  readonly wind = new Wind();
  readonly settles: World['settles'];
  /** where the portal and the player stand (in the root's frame), and which way the portal looks */
  readonly gate = { at: onIsle(0.5, -0.095), turn: -0.32 };
  readonly spot = onIsle(0.6, 0.012);
  readonly names = ['rock', 'grass', 'path', 'red', 'white', 'hat', 'frames', 'door', 'panes', 'axle', 'blades', 'hub', 'trunk_0', 'crown_0', 'trunk_1', 'crown_1', 'trunk_2', 'crown_2', 'rope', 'anchor'];
  private readonly trees: THREE.Object3D[] = [];
  private readonly turns: number[] = [];

  static readonly own = (k: Kit) => {
    k.get('panes').material = k.own(createLamp('#FFD089', '#8A6432'));
    k.uniforms('panes').uOn.value = 0.7;
  };

  constructor(readonly kit: Kit) {
    this.root = kit.get('isle');
    for (let i = 0; i < 7; i++) {
      const o = kit.get(`tree_${i}`);
      this.trees.push(o);
      this.turns.push(o.rotation.y);
    }
    this.settles = [
      ...['red', 'white', 'frames', 'door', 'panes'].map((n) => ({ o: kit.get(n) as THREE.Object3D, at: 0 })),
      { o: kit.get('hat'), at: 0.24 },
      { o: kit.get('axle'), at: 0.34 },
      { o: kit.get('rotor'), at: 0.4 },
      ...this.trees.map((o, i) => ({ o, at: 0.16 + i * 0.09 })),
      { o: kit.get('fences'), at: 0.5 },
      { o: kit.get('bushes'), at: 0.4 },
      { o: kit.get('line'), at: 0.55 },
    ];
  }

  /** where the player is when they have been blown this far (m) */
  along(d: number) {
    return onIsle(0.6 + d, 0.012 * (1 - d * 2), THERE);
  }

  act() {
    this.wind.blow();
  }

  rest() {
    this.wind.rest();
  }

  step(dt: number, t: number, calm: boolean, ax: number, az: number) {
    const { wind, kit, root } = this;
    wind.hush(calm);
    // (the sculpture is turned by hand: what hangs from it stays behind)
    if (dt) wind.step(dt, (ax * ALONG.x + az * ALONG.z) * 0.5, (ax * ACROSS.x + az * ACROSS.z) * 0.5);
    const w = wind.wind;
    kit.get('blades').rotation.z = -wind.angle;
    kit.get('hub').rotation.z = -wind.angle;

    // it floats
    root.position.set(TIPS.x, TIPS.y + wind.lift + (calm ? 0 : 0.007 * Math.sin(t * 0.9)), TIPS.z);
    root.quaternion.setFromAxisAngle(ACROSS, -wind.tip - (calm ? 0 : 0.006 * Math.sin(t * 0.7 + 1))).premultiply(this.shown);

    // the line hangs down, however the island is tipped
    const line = kit.get('line');
    DIR.set(0, -Math.cos(wind.line.s) * Math.cos(wind.line.t), 0).addScaledVector(ALONG, Math.sin(wind.line.s)).addScaledVector(ACROSS, Math.sin(wind.line.t));
    line.quaternion.copy(root.quaternion).invert().multiply(Q.setFromUnitVectors(DOWN, DIR.normalize()));
    kit.get('hangs').rotation.x = 0;
    kit.get('hangs').quaternion.setFromAxisAngle(ACROSS, -wind.hang).multiply(Q.setFromAxisAngle(UP, 0.42));

    // trees bend away from the mill, and tremble
    this.trees.forEach((o, i) => {
      const near = i < 3 ? 0.35 : 1;
      const a = (0.2 * w + 0.045 * w * Math.sin(t * (23 + i * 3) + i)) * near + (calm ? 0 : 0.008 * Math.sin(t * 1.1 + i * 1.9));
      o.quaternion.setFromAxisAngle(AXIS, a).multiply(Q.setFromAxisAngle(UP, this.turns[i]));
    });
  }

  dispose() {
    this.kit.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
/** what a tree turns about when it leans away from the wind */
const AXIS = new THREE.Vector3().crossVectors(UP, BLOWS).normalize();
const DIR = new THREE.Vector3();
const THERE = new THREE.Vector3();
const Q = new THREE.Quaternion();
