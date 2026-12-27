import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ripple } from '../src/lib/stage/ripple.ts';
import { Swell } from '../src/lib/stage/swell.ts';

const MOST = 0.06;
const triangles = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
const surface = (g, name = '') => Object.assign(new THREE.Mesh(g, new THREE.ShaderMaterial()), { name });
const wall = (name = 'wall') => surface(new THREE.PlaneGeometry(0.8, 0.5), name);

/** a sculpture, and a ring that has just been sent through it */
function set(...parts) {
  const art = new THREE.Group();
  art.add(...parts);
  art.updateMatrixWorld(true);
  const swell = new Swell(MOST);
  const ripple = new Ripple();
  const frame = new THREE.Matrix4();
  return {
    art,
    swell,
    ripple,
    hit() {
      ripple.hit(0, 0, 0, 1);
      ripple.update(1 / 60);
      ripple.update(1 / 60);
      swell.update(ripple, art, frame);
    },
    over() {
      for (let i = 0; i < 200 && !ripple.still; i++) ripple.update(1 / 60);
      swell.update(ripple, art, frame);
    },
  };
}

test('a wall is drawn with more triangles for as long as a ring runs, and with its own before and after', () => {
  const m = wall();
  const own = m.geometry;
  const it = set(m);
  while (!it.swell.ahead(it.art, 2));
  assert.equal(m.geometry, own);
  it.hit();
  assert.ok(triangles(m) > 100, `${triangles(m)} triangles`);
  assert.ok(it.swell.uniforms.uPush.value.some((v) => v > 0));
  it.over();
  assert.equal(m.geometry, own);
  assert.ok(it.swell.uniforms.uPush.value.every((v) => v === 0));
});

test('it also works for a click that comes before the finer surfaces are there', () => {
  const it = set(wall());
  it.hit();
  assert.ok(triangles(it.art.children[0]) > 100);
});

test('it says when a ring can run without a frame waiting: as soon as all that can be seen is there', () => {
  const [near, hidden] = [wall('near'), wall('hidden')];
  hidden.visible = false;
  const it = set(near, hidden);
  assert.ok(!it.swell.fit);
  // (a little at a time: what can be seen comes first)
  let before = 0;
  while (!it.swell.fit) before += Number(!it.swell.ahead(it.art, 0.0001));
  assert.ok(before > 0);
  while (!it.swell.ahead(it.art, 2));
  assert.ok(it.swell.fit);
  it.swell.forget();
  assert.ok(!it.swell.fit);
});

test('the graphics card gets every finer surface that can be seen, once and in portions, and only then a ring can run', () => {
  const large = [1, 2, 3].map((i) => surface(new THREE.PlaneGeometry(6 + i, 6), `large ${i}`));
  const copies = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.ShaderMaterial(), 1);
  copies.setMatrixAt(0, new THREE.Matrix4());
  const hidden = wall('hidden');
  hidden.visible = false;
  const it = set(...large, copies, hidden, surface(new THREE.PlaneGeometry(0.03, 0.03), 'fine enough'), wall());
  const got = [];
  while (!it.swell.ahead(it.art, 2, (shapes) => (assert.ok(!it.swell.fit), got.push(shapes.map((s) => s.geometry)))));
  assert.ok(it.swell.fit);
  assert.ok(got.length > 1, `${got.length} portions`);
  it.hit();
  // (copies have a shader of their own: they are handed over when they are first drawn)
  const worn = it.art.children.filter((m) => m !== copies && m !== hidden && m.name !== 'fine enough').map((m) => m.geometry);
  assert.deepEqual(new Set(got.flat()), new Set(worn));
  assert.equal(got.flat().length, 4);
});

test('numbers are read the way a shader gets them: side by side with others, or as whole numbers that stand for fractions', () => {
  const plain = new THREE.PlaneGeometry(0.8, 0.5);
  const n = plain.getAttribute('position').count;
  const mixed = new THREE.InterleavedBuffer(new Int8Array(n * 4), 4);
  const normal = new THREE.InterleavedBufferAttribute(mixed, 3, 1, true);
  for (let i = 0; i < n; i++) mixed.array.set([99, 0, -128 + i, 127], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', plain.getAttribute('position'));
  g.setAttribute('normal', normal);
  g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => i * 9), 4, true));
  g.setAttribute('aNumber', new THREE.BufferAttribute(Uint16Array.from({ length: n }, (_, i) => i * 1000), 1));
  g.setIndex(plain.index);
  const m = surface(g);
  const it = set(m);
  it.hit();
  assert.notEqual(m.geometry, g);
  for (const name of ['normal', 'color', 'aNumber']) {
    const [from, to] = [g.getAttribute(name), m.geometry.getAttribute(name)];
    for (let i = 0; i < n; i++) for (let k = 0; k < from.itemSize; k++) assert.equal(to.getComponent(i, k), Math.fround(from.getComponent(i, k)), `${name} ${i} ${k}`);
  }
});

test('a ring that has not set off yet changes nothing', () => {
  const m = wall();
  const own = m.geometry;
  const it = set(m);
  it.ripple.hit(0, 0, 0, 1);
  assert.ok(!it.ripple.still);
  it.swell.update(it.ripple, it.art, new THREE.Matrix4());
  assert.equal(m.geometry, own);
});

test('drawn lines stay as they are: each is one strip, and there are thousands of them', () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 25000;
  const lines = surface(g, 'lines');
  lines.userData.strips = true;
  const it = set(lines, wall());
  it.hit();
  assert.equal(lines.geometry, g);
  assert.equal(triangles(lines), 2);
});

test('what every line on the stage is made with says that it is one', async () => {
  const { readFile } = await import('node:fs/promises');
  const wire = await readFile(new URL('../src/lib/stage/stipple/wire.ts', import.meta.url), 'utf8');
  assert.match(wire, /mesh\.userData\.strips = true;/);
});

test('a world of its own keeps out of it, and so does what is hidden or fine enough', () => {
  const [apart, hidden, small] = [wall('apart'), wall('hidden'), surface(new THREE.PlaneGeometry(0.03, 0.03), 'small')];
  apart.userData.apart = true;
  hidden.visible = false;
  const own = [apart, hidden, small].map((m) => m.geometry);
  const it = set(apart, hidden, small);
  it.hit();
  assert.deepEqual([apart, hidden, small].map((m) => m.geometry), own);
});

test('copies share what belongs to them, also after the finer one is thrown away', () => {
  const g = new THREE.PlaneGeometry(0.8, 0.5);
  const seeds = new THREE.InstancedBufferAttribute(new Float32Array([1, 2, 3]), 1);
  g.setAttribute('aSeed', seeds);
  const many = new THREE.InstancedMesh(g, new THREE.ShaderMaterial(), 3);
  for (let i = 0; i < 3; i++) many.setMatrixAt(i, new THREE.Matrix4().makeScale(0.5, 0.5, 0.5));
  const it = set(many);
  it.hit();
  assert.notEqual(many.geometry, g);
  assert.equal(many.geometry.getAttribute('aSeed'), seeds);
  it.over();
  it.swell.forget();
  assert.equal(many.geometry, g);
  assert.equal(g.getAttribute('aSeed'), seeds);
});

test('a sheet that is being bent is bent while a ring runs, too', () => {
  const m = wall();
  const at = m.geometry.getAttribute('position');
  at.setUsage(THREE.DynamicDrawUsage);
  const it = set(m);
  it.hit();
  for (let i = 0; i < at.count; i++) at.setZ(i, 0.25);
  at.needsUpdate = true;
  it.ripple.update(1 / 60);
  it.swell.update(it.ripple, it.art, new THREE.Matrix4());
  const finer = m.geometry.getAttribute('position');
  assert.ok(finer.count > at.count);
  for (let i = 0; i < finer.count; i++) assert.ok(Math.abs(finer.getZ(i) - 0.25) < 1e-6);
});

test("the step comes once after a material's own shader, which stays as it is", () => {
  const m = wall();
  const calls = [];
  m.material.onBeforeCompile = () => calls.push('own');
  m.material.customProgramCacheKey = () => 'mine';
  const it = set(m);
  it.swell.let(it.art);
  it.swell.let(it.art);
  const shader = { uniforms: {}, vertexShader: 'varying vec3 vNv;\nvoid main() { vNv = normal; gl_Position = vec4(position, 1.0); }' };
  m.material.onBeforeCompile(shader, null);
  assert.deepEqual(calls, ['own']);
  assert.equal(m.material.customProgramCacheKey(), 'mine:ring');
  assert.equal(shader.vertexShader.match(/void asItStands\(\)/g).length, 1);
  assert.equal(shader.vertexShader.match(/void main\(\)/g).length, 1);
  assert.match(shader.vertexShader, /#define HAS_FACING/);
  assert.doesNotMatch(shader.vertexShader, /#define HAS_PLACE/);
  assert.equal(shader.uniforms.uPush, it.swell.uniforms.uPush);
});
