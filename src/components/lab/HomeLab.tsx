'use client';

import { useEffect, useRef, useState } from 'react';
import { Engine } from '@/lib/stage/engine';
import { Room } from '@/lib/stage/room';
import { SHARED } from '@/lib/stage/shared';
import { createPlinth, createLetterMaterial, Word } from '@/lib/stage/type';
import { loadGlyphs } from '@/lib/stage/assets';
import { MatchaScene, type MatchaMode } from '@/lib/stage/scenes/matcha';
import { onTick } from '@/lib/motion/ticker';

/**
 * Development bench for the homepage scene (/lab/home, not built for production).
 * Query: ?theme=light  ?mode=full|intro|finished  ?t=<seq seconds> (paused there unless &play=1)
 *        ?frame=x,y,z,fw,fh   (debug framing)
 */
export function HomeLab() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState('');

  useEffect(() => {
    const canvas = ref.current!;
    const q = new URLSearchParams(location.search);
    const theme = q.get('theme') === 'light' ? 1 : 0;
    SHARED.uThemeA.value = theme;
    SHARED.uThemeB.value = theme;
    const wide = innerWidth / innerHeight > 1.05;
    const engine = new Engine(
      canvas,
      wide
        ? { target: [0.04, 0.86, 0], az: 0, el: 7, fov: 26, fit: [3.2, 2.3], frac: [0.64, 0.88], shift: [0.2, 0.03] }
        : { target: [0, 0.8, 0], az: 0, el: 9, fov: 32, fit: [3.0, 2.3], frac: [0.94, 0.55], shift: [0, 0.18] },
    );
    engine.renderer.setClearColor(theme ? '#F3F4EF' : '#0C0F0D');
    const room = new Room();
    engine.scene.add(room.group);
    engine.scene.add(createPlinth());
    let scene: MatchaScene | null = null;
    let word: Word | null = null;
    let alive = true;
    const t0 = performance.now();
    const S = 0.0046 * engine.tier.spacing;
    Promise.all([MatchaScene.create(S), loadGlyphs()])
      .then(([sc, glyphs]) => {
        if (!alive) return;
        scene = sc;
        engine.scene.add(sc.group);
        engine.cam.jump(sc.pose(!wide));
        engine.add({ order: 0, update: (dt, t) => sc.update(dt, t) });
        word = new Word('JOHN NGUYEN', glyphs, createLetterMaterial());
        word.snap(false);
        word.setTarget(true);
        engine.scene.add(word.group);
        engine.add({ order: 1, update: (dt) => word!.update(dt) });
        const mode = (q.get('mode') as MatchaMode) || 'full';
        sc.start(mode);
        const at = q.get('t');
        if (at) {
          sc.seq = parseFloat(at);
          sc.playing = q.get('play') === '1';
        }
        setHud(`${sc.points.toLocaleString()} points, ready in ${Math.round(performance.now() - t0)} ms, tier ${engine.tier.name}`);
        (window as unknown as { __labReady: boolean }).__labReady = true;
      })
      .catch((e) => setHud(String(e)));

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    const onMove = (e: PointerEvent) => engine.cam.setPointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
    window.addEventListener('pointermove', onMove);
    const stop = onTick((dt) => engine.frame(dt), 100);
    (window as unknown as { __home: unknown }).__home = {
      engine,
      get scene() {
        return scene;
      },
      seek(t: number, play = false) {
        if (!scene) return;
        scene.seq = t;
        scene.playing = play;
      },
    };
    return () => {
      alive = false;
      stop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      scene?.dispose();
      engine.dispose();
    };
  }, []);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#0C0F0D' }}>
      <canvas ref={ref} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
      <div style={{ position: 'absolute', left: '4.2vw', top: '38vh', color: '#F3F4EF', fontFamily: 'var(--font-archivo)', maxWidth: 360 }}>
        <p style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1, margin: 0, letterSpacing: '-0.01em' }}>Software Engineer.</p>
        <p style={{ fontSize: 16, lineHeight: 1.5, margin: '14px 0 0', color: '#DADDD9' }}>
          Computer Science @ Guelph.
          <br />
          Matcha enthusiast.
        </p>
        <p style={{ fontFamily: 'var(--font-plex-mono)', fontSize: 12, margin: '28px 0 0', color: '#858A86' }}>Explore my work ↓</p>
      </div>
      <p id="hud" style={{ position: 'absolute', left: 12, bottom: 10, font: '11px monospace', color: '#555', margin: 0 }}>
        {hud}
      </p>
    </div>
  );
}
