import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Outline } from '../src/lib/stage/outline.ts';
import { solids } from '../src/lib/stage/solid.ts';

const box = (w, h, d, x = 0, y = 0, z = 0, name = 'box') => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
  m.position.set(x, y, z);
  m.name = name;
  return m;
};
const made = (...parts) => {
  const frame = new THREE.Group();
  const art = new THREE.Group();
  frame.add(art);
  art.add(...parts);
  return { frame, art };
};

test('an outline knows where the sculpture is, and where it is not', () => {
  const { frame, art } = made(box(0.8, 0.6, 0.02, 0.4, 0.9));
  const o = new Outline(art, frame);
  assert.ok(o.taken(0.4, 0.9, 0.1, 0.1) >= 25, 'the middle of it is full');
  assert.equal(o.taken(-0.4, 0.9, 0.2, 0.1), 0, 'and nothing is beside it');
  assert.equal(o.taken(0.4, 1.5, 0.2, 0.1), 0, 'or above it');
});

test('it stays the same however far the plate is turned, and follows its size', () => {
  const { frame, art } = made(box(0.4, 0.4, 0.4, 0.8, 0.8));
  frame.rotation.y = 1.9;
  frame.scale.setScalar(0.5);
  const o = new Outline(art, frame);
  assert.ok(o.taken(0.4, 0.42, 0.04, 0.04) > 0, 'half the size, half as far out');
  assert.equal(o.taken(0.8, 0.8, 0.1, 0.1), 0);
  assert.equal(o.taken(-0.4, 0.42, 0.1, 0.1), 0);
});

test('copies of one part count, each where it stands', () => {
  const many = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial(), 2);
  many.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-0.6, 0.5, 0));
  many.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0.6, 0.5, 0));
  const { frame, art } = made(many);
  const o = new Outline(art, frame);
  assert.ok(o.taken(-0.6, 0.5, 0.05, 0.05) > 0);
  assert.ok(o.taken(0.6, 0.5, 0.05, 0.05) > 0);
  assert.equal(o.taken(0, 0.5, 0.3, 0.1), 0);
});

test('what is only seen through a screen, second skins and stand-ins are not there', () => {
  const world = new THREE.Group();
  world.userData.behind = true;
  world.add(box(9, 9, 9, 0, 0, -6, 'cave'));
  const ghost = box(1, 1, 1, 0, 0, 0, 'catcher');
  ghost.material.visible = false;
  const off = box(1, 1, 1, 0, 0, 0, 'later');
  off.visible = false;
  const { art } = made(box(0.2, 0.2, 0.2, 0, 0, 0, 'body'), box(1, 1, 1, 0, 0, 0, 'body:hull'), box(1, 1, 1, 0, 0, 0, 'cable'), world, ghost, off);
  assert.deepEqual(solids(art).map((m) => m.name), ['body']);
});
