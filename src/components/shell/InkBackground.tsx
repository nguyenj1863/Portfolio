'use client';

import { useEffect, useRef } from 'react';
import { onTick } from '@/lib/motion/ticker';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';

/**
 * The original homepage's drifting ink background (ported from the previous
 * layout). Soft grey ink fields drift; the pointer leaves fading splats. It now
 * runs on the shared frame loop, stops in background tabs, and holds still for
 * reduced motion.
 */
export function InkBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    type Field = { x: number; y: number; vx: number; vy: number; r: number; phase: number; speed: number };
    type Splat = { x: number; y: number; vx: number; vy: number; size: number; life: number; decay: number; seed: number };
    const fields: Field[] = [];
    const splats: Splat[] = [];
    const pointer = { x: -1, y: -1, has: false };
    let lastSplat = 0;
    let w = 0;
    let h = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!fields.length) {
        for (let i = 0; i < 6; i++) {
          fields.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.04,
            vy: (Math.random() - 0.5) * 0.04,
            r: Math.min(w, h) * (0.23 + Math.random() * 0.1),
            phase: Math.random() * Math.PI * 2,
            speed: 0.0018 + Math.random() * 0.0025,
          });
        }
      }
    };

    const splat = (x: number, y: number, vx = 0, vy = 0, force = 1) => {
      splats.push({
        x: Math.max(0, Math.min(w, x)),
        y: Math.max(0, Math.min(h, y)),
        vx,
        vy,
        size: Math.min(w, h) * (0.06 + Math.random() * 0.05) * (0.8 + force * 0.4),
        life: 1,
        decay: 0.0018 + Math.random() * 0.0012,
        seed: Math.random() * Math.PI * 2,
      });
      if (splats.length > 34) splats.splice(0, splats.length - 34);
    };

    const ink = (cx: number, cy: number, radius: number, wobble: number, rough = 1) => {
      const n = 20;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k =
          0.68 +
          0.2 * Math.sin(a * (2.5 + rough) + wobble * 1.1) +
          0.12 * Math.sin(a * (4.5 + rough) - wobble * 0.8) +
          0.08 * Math.cos(a * (6.5 + rough) + wobble * 0.4);
        const x = cx + Math.cos(a) * radius * k;
        const y = cy + Math.sin(a) * radius * k;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    // the original advanced per frame at ~60 Hz; scale by dt so speed is rate independent
    const draw = (dt: number) => {
      const k = Math.min(dt * 60, 3);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(20, 20, 20, ${1 - Math.pow(1 - 0.11, k)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'screen';
      for (const f of fields) {
        f.phase += f.speed * k;
        const cx = f.x + Math.cos(f.phase * 1.2) * f.r * 0.03;
        const cy = f.y + Math.sin(f.phase * 0.9) * f.r * 0.025;
        ctx.fillStyle = 'rgba(90, 90, 90, 0.02)';
        ink(cx, cy, f.r, f.phase, 0.8);
        ctx.fill();
        ctx.fillStyle = 'rgba(90, 90, 90, 0.012)';
        ink(cx + f.r * 0.09, cy - f.r * 0.05, f.r * 0.86, f.phase + 0.8, 1.2);
        ctx.fill();
        f.x += f.vx * k;
        f.y += f.vy * k;
        if (f.x < -f.r) f.x = w + f.r;
        if (f.x > w + f.r) f.x = -f.r;
        if (f.y < -f.r) f.y = h + f.r;
        if (f.y > h + f.r) f.y = -f.r;
      }
      for (let i = splats.length - 1; i >= 0; i--) {
        const s = splats[i];
        s.seed += 0.01 * k;
        s.x += s.vx * k;
        s.y += s.vy * k;
        s.vx *= Math.pow(0.985, k);
        s.vy *= Math.pow(0.985, k);
        s.life -= s.decay * k;
        if (s.life <= 0) {
          splats.splice(i, 1);
          continue;
        }
        const alpha = s.life * 0.045;
        ctx.fillStyle = `rgba(90, 90, 90, ${alpha * 0.55})`;
        ink(s.x, s.y, s.size * (1.08 - s.life * 0.12), s.seed, 1.8);
        ctx.fill();
        ctx.fillStyle = `rgba(90, 90, 90, ${alpha * 0.35})`;
        ink(s.x + s.size * 0.05, s.y - s.size * 0.04, s.size * 0.8, s.seed + 1.4, 2.3);
        ctx.fill();
      }
    };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const vx = pointer.has ? (e.clientX - pointer.x) * 0.08 : 0;
      const vy = pointer.has ? (e.clientY - pointer.y) * 0.08 : 0;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.has = true;
      if (now - lastSplat > 55 && !prefersReducedMotion()) {
        splat(e.clientX, e.clientY, vx, vy, Math.max(0.4, Math.min(1.6, Math.hypot(vx, vy) / 1.4)));
        lastSplat = now;
      }
    };

    resize();
    for (let i = 0; i < 4; i++) splat(w * (0.2 + Math.random() * 0.6), h * (0.2 + Math.random() * 0.6));
    // settle a still frame first (also the reduced-motion image)
    for (let i = 0; i < 90; i++) draw(1 / 60);
    const stop = onTick((dt) => {
      if (!prefersReducedMotion()) draw(dt);
    }, 1);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      stop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="ink-bg" />;
}
