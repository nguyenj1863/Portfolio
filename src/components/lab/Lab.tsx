'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Engine } from '@/lib/stage/engine';
import { Room } from '@/lib/stage/room';
import { SHARED } from '@/lib/stage/shared';
import { dotMesh, type Dotted } from '@/lib/stage/stipple/dotted';
import { createPlinth, createLetterMaterial, glyphsFrom, Word } from '@/lib/stage/type';
import { onTick } from '@/lib/motion/ticker';

/**
 * Development bench for the stipple renderer (/lab, not built for production).
 * Query: ?theme=light|dark  ?wave=<0..1>  ?spin=0
 */

function glassProfile() {
  const p: [number, number][] = [
    [0, 0],
    [0.19, 0],
    [0.205, 0.012],
    [0.212, 0.04],
    [0.235, 0.62],
    [0.236, 0.628],
    [0.23, 0.633],
    [0.224, 0.628],
    [0.2, 0.09],
    [0.19, 0.075],
    [0, 0.072],
  ];
  return p.map(([x, y]) => new THREE.Vector2(x, y));
}

function gearShape(teeth = 14, r0 = 0.2, r1 = 0.24) {
  const s = new THREE.Shape();
  const n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const ph = i % 4;
    const r = ph === 1 || ph === 2 ? r1 : r0;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.045, 0, Math.PI * 2, true);
  s.holes.push(hole);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * 0.125, Math.sin(a) * 0.125, 0.032, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  return s;
}

function paperTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 660;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  g.fillRect(40, 40, 260, 26);
  for (let i = 0; i < 9; i++) g.fillRect(40, 100 + i * 22, 300 + ((i * 53) % 120), 9);
  // a table
  g.strokeStyle = '#000';
  g.lineWidth = 5;
  for (let r = 0; r <= 5; r++) {
    g.beginPath();
    g.moveTo(40, 340 + r * 44);
    g.lineTo(472, 340 + r * 44);
    g.stroke();
  }
  for (const x of [40, 190, 330, 472]) {
    g.beginPath();
    g.moveTo(x, 340);
    g.lineTo(x, 560);
    g.stroke();
  }
  for (let r = 0; r < 5; r++) for (const x of [55, 205, 345]) g.fillRect(x, 356 + r * 44, 60 + ((r * 37 + x) % 50), 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function Lab() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState('');

  useEffect(() => {
    const canvas = ref.current!;
    const q = new URLSearchParams(location.search);
    const theme = q.get('theme') === 'light' ? 1 : 0;
    SHARED.uThemeA.value = theme;
    SHARED.uThemeB.value = theme;
    const engine = new Engine(canvas, {
      target: [0, 0.62, 0],
      az: 0,
      el: 9,
      fov: 30,
      fit: [3.3, 2.1],
      frac: [0.92, 0.9],
      shift: [0, 0],
    });
    engine.renderer.setClearColor(theme ? '#F3F4EF' : '#0C0F0D');
    const room = new Room();
    engine.scene.add(room.group);
    engine.scene.add(createPlinth());
    const parts: Dotted[] = [];
    const disposers: (() => void)[] = [];
    let word: Word | null = null;
    let alive = true;
    const spin = q.get('spin') !== '0';

    const t0 = performance.now();
    const build = async () => {
      const glass = new THREE.Mesh(new THREE.LatheGeometry(glassProfile(), 96), new THREE.MeshBasicMaterial());
      glass.name = 'glass';
      glass.position.set(-0.72, 0.02, 0.05);
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.2, 0.07, 240, 28, 2, 3), new THREE.MeshBasicMaterial());
      knot.name = 'knot';
      knot.position.set(-0.05, 0.86, -0.35);
      const gear = new THREE.Mesh(
        new THREE.ExtrudeGeometry(gearShape(), { depth: 0.07, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 6 }),
        new THREE.MeshBasicMaterial(),
      );
      gear.name = 'gear';
      gear.position.set(0.62, 0.95, -0.1);
      const pg = new THREE.PlaneGeometry(0.62, 0.8, 32, 40);
      const pp = pg.getAttribute('position');
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i);
        const y = pp.getY(i);
        pp.setZ(i, Math.sin((x + 0.31) * 2.2) * 0.06 + (y > 0.25 ? (y - 0.25) ** 2 * 0.9 : 0));
      }
      pg.computeVertexNormals();
      const paper = new THREE.Mesh(pg, new THREE.MeshBasicMaterial());
      paper.name = 'paper';
      paper.position.set(0.62, 0.42, 0.25);
      paper.rotation.set(-0.15, -0.35, 0.06);
      const ices: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.15, 0.15, 3, 0.022), new THREE.MeshBasicMaterial());
        m.name = `ice${i}`;
        m.position.set(-0.72 + [-0.05, 0.06, -0.01][i], [0.2, 0.31, 0.45][i], 0.05 + [0.04, -0.05, 0.02][i]);
        m.rotation.set(i * 0.7, i * 1.1 + 0.3, i * 0.4);
        ices.push(m);
      }
      const milk = new THREE.Mesh(new THREE.CylinderGeometry(0.218, 0.205, 0.34, 72, 8), new THREE.MeshBasicMaterial());
      milk.name = 'milk';
      milk.position.set(-0.72, 0.075 + 0.17 + 0.02, 0.05);
      engine.scene.add(glass, knot, gear, paper, milk, ...ices);
      const S = 0.0046 * engine.tier.spacing;
      const jobs: Promise<Dotted>[] = [
        dotMesh(glass, { spacing: S * 0.9, glass: true, twoSided: true, rim: 0 }),
        dotMesh(knot, { spacing: S, albedo: 0.85, rim: 0.3 }),
        dotMesh(gear, { spacing: S, albedo: 0.7, rim: 0.2, hull: 1.1 }),
        dotMesh(paper, { spacing: S * 0.85, albedo: 1, twoSided: true, map: paperTexture(), rim: 0, ao: 0 }),
        dotMesh(milk, { spacing: S, albedo: 0.95, accent: 1, rim: 0.25, paper: false, density: 0.8 }),
        ...ices.map((m) => dotMesh(m, { spacing: S * 0.9, albedo: 0.95, rim: 0.4, hull: 0.9, density: 0.8 })),
      ];
      const done = await Promise.all(jobs);
      parts.push(...done);
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/studio/letters.glb');
      if (!alive) return;
      word = new Word('JOHN NGUYEN', glyphsFrom(gltf.scene), createLetterMaterial());
      word.snap(false);
      word.setTarget(true);
      engine.scene.add(word.group);
      const total = parts.reduce((a, p) => a + p.count, 0);
      const ms = Math.round(performance.now() - t0);
      setHud(`${total.toLocaleString()} points, built in ${ms} ms (${parts.map((p) => `${p.mesh.name} ${p.count} ${Math.round(p.ms)}ms`).join(', ')})`);
      (window as unknown as { __labReady: boolean }).__labReady = true;
    };
    build().catch((e) => setHud(String(e)));

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    const onMove = (e: PointerEvent) => engine.cam.setPointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
    window.addEventListener('pointermove', onMove);
    const wave = q.get('wave');
    const setWave = (t: number) => {
      const { x: W, y: H } = SHARED.uRes.value;
      SHARED.uThemeA.value = theme;
      SHARED.uThemeB.value = 1 - theme;
      const band = 0.45 * Math.hypot(W, H);
      const dir = new THREE.Vector2(-0.82, -0.57).normalize();
      SHARED.uWaveDir.value.copy(dir);
      SHARED.uWave.value.set(W, H, t * (Math.hypot(W, H) + band), band);
      SHARED.uWaveCell.value = 22 * SHARED.uPx.value;
    };
    if (wave) setWave(parseFloat(wave));
    disposers.push(
      onTick((dt) => {
        word?.update(dt);
        if (spin) {
          const t = engine.time;
          for (const p of parts) {
            if (p.mesh.name === 'knot') p.mesh.rotation.set(t * 0.3, t * 0.45, 0);
            if (p.mesh.name === 'gear') p.mesh.rotation.z = t * 0.4;
          }
        }
        engine.frame(dt);
      }, 100),
    );
    (window as unknown as { __lab: unknown }).__lab = { engine, parts, setWave, SHARED };
    return () => {
      alive = false;
      disposers.forEach((d) => d());
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      engine.dispose();
    };
  }, []);

  return (
    <>
      <canvas ref={ref} style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', display: 'block' }} />
      <p style={{ position: 'fixed', left: 12, bottom: 10, font: '12px monospace', color: '#888', margin: 0 }}>{hud}</p>
    </>
  );
}
