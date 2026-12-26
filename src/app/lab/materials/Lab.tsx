'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { LIGHTS, SHARED } from '@/lib/stage/shared';
import { ENV } from '@/lib/stage/palette';
import { setGrain } from '@/lib/stage/stipple/ink';
import { SPECIMENS } from './specimens';

/**
 * One thing at a time, from several sides, in the stage's own light and on its
 * own ground: ?show=kit&name=dessert&theme=light&yaws=0,40,90,180&zoom=1.4&y=0.5
 */
export function Lab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const theme = q.get('theme') === 'light' ? 'light' : 'dark';
    const yaws = (q.get('yaws') ?? '0,40,90,180').split(',').map(Number);
    const zoom = Number(q.get('zoom') ?? 1);
    const high = Number(q.get('y') ?? 0.5);
    const el = Number(q.get('el') ?? 11);
    const args = Object.fromEntries(q);
    const r = new THREE.WebGLRenderer({ canvas: canvas.current!, antialias: true });
    const w = innerWidth;
    const h = innerHeight;
    const dpr = devicePixelRatio;
    r.setPixelRatio(dpr);
    r.setSize(w, h);
    r.toneMapping = THREE.NoToneMapping;
    r.setClearColor(ENV[theme].bg);
    r.debug.checkShaderErrors = true;
    SHARED.uThemeA.value = SHARED.uThemeB.value = theme === 'light' ? 1 : 0;
    SHARED.uPx.value = dpr;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32.5, w / yaws.length / h, 0.1, 40);
    // as large as on the stage in a window of this height, times the zoom
    const away = 6 / zoom;
    const e = (el * Math.PI) / 180;
    cam.position.set(0, high + away * Math.sin(e), away * Math.cos(e));
    cam.lookAt(0, high, 0);
    cam.updateMatrixWorld();
    setGrain((2 * away * Math.tan((cam.fov * Math.PI) / 360)) / h);
    const V = new THREE.Vector3();
    const view = cam.matrixWorldInverse;
    for (const [u, l] of [
      [SHARED.uKeyV, LIGHTS.key],
      [SHARED.uFillV, LIGHTS.fill],
      [SHARED.uRimV, LIGHTS.rim],
      [SHARED.uSunV, LIGHTS.sun],
    ] as const)
      u.value.copy(V.copy(l).transformDirection(view));
    const turn = new THREE.Group();
    scene.add(turn);
    let gone = false;
    void SPECIMENS[q.get('show') ?? 'compare'](args).then((o) => {
      if (gone) return;
      turn.add(o);
      r.setScissorTest(true);
      yaws.forEach((yaw, i) => {
        const x = Math.round((i * w) / yaws.length);
        const wide = Math.round(w / yaws.length);
        r.setViewport(x, 0, wide, h);
        r.setScissor(x, 0, wide, h);
        turn.rotation.y = (yaw * Math.PI) / 180;
        turn.updateMatrixWorld(true);
        r.render(scene, cam);
      });
      document.documentElement.dataset.ready = '';
    });
    return () => {
      gone = true;
      r.dispose();
    };
  }, []);
  return <canvas ref={canvas} style={{ position: 'fixed', inset: 0 }} />;
}
