'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Studio } from '@/lib/studio/studio';
import { onTick } from '@/lib/motion/ticker';
import { useReducedMotion } from '@/lib/motion/reducedMotion';

type Status = 'idle' | 'loading' | 'ready' | 'failed';

interface StudioContextValue {
  studio: Studio | null;
  status: Status;
}

const StudioContext = createContext<StudioContextValue>({ studio: null, status: 'idle' });
export const useStudio = () => useContext(StudioContext);

/**
 * The opening sequence plays once per session, only when arriving at the top
 * of the homepage (deep links go straight to their section), and never with
 * reduced motion.
 */
export function shouldPlayIntro(params = new URLSearchParams(window.location.search)) {
  if (params.has('intro')) return true;
  if (params.has('nointro')) return false;
  if (window.location.pathname !== '/' || window.location.hash) return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (window.scrollY > 40) return false;
  try {
    if (sessionStorage.getItem('studio-intro')) return false;
  } catch {
    /* storage blocked: play it */
  }
  return true;
}

/**
 * The opening sequence is about 5 s, but it holds its knot until the models are in. On a slow
 * connection that can be a long while, so the words come in on time regardless ("late", counted
 * from the start of the visit): the sequence carries on behind them and still lands on John when
 * he arrives. If even the studio's code is slow, the sequence doesn't start at all: the words
 * were held back for it, and its CSS fallback brings them in at 4.5 s (globals.css).
 */
const INTRO_COPY_MS = 5200;
const INTRO_START_BY_MS = 4000;

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

/**
 * Mounts the persistent canvas once for the whole site. The 3D studio is a
 * progressive enhancement: until it is ready (or if WebGL is missing, the
 * connection asks to save data, or ?nogl is set) the page is complete without it.
 */
export function StudioProvider({ children }: { children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [studio, setStudio] = useState<Studio | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const reduced = useReducedMotion();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (params.has('nogl') || !webglAvailable() || conn?.saveData) {
      setStatus('failed');
      document.documentElement.dataset.studio = 'off';
      document.documentElement.dataset.intro = 'done';
      return;
    }
    let cancelled = false;
    let instance: Studio | null = null;
    let untick: (() => void) | undefined;
    let onResize: (() => void) | undefined;
    let onMove: ((e: PointerEvent) => void) | undefined;
    let late: ReturnType<typeof setTimeout> | undefined;
    setStatus('loading');
    document.documentElement.dataset.studio = 'loading';
    import('@/lib/studio/studio')
      .then(async ({ Studio }) => {
        if (cancelled || !canvasRef.current) return;
        const q = params.get('quality');
        const intro = shouldPlayIntro(params) && (params.has('intro') || performance.now() < INTRO_START_BY_MS);
        const s = new Studio(canvasRef.current, { tier: q === 'low' || q === 'medium' || q === 'high' ? q : undefined, intro });
        instance = s;
        if (intro) {
          // the opening sequence renders before any model arrives
          document.documentElement.dataset.studio = 'on';
          const wait = INTRO_COPY_MS - performance.now();
          document.documentElement.dataset.intro = wait > 0 ? 'playing' : 'late';
          if (wait > 0)
            late = setTimeout(() => {
              if (s.introPlaying) document.documentElement.dataset.intro = 'late';
            }, wait);
          const skip = (e: Event) => {
            if (e instanceof KeyboardEvent && !['Escape', 'Enter', ' ', 'ArrowDown', 'PageDown', 'End', 'Tab'].includes(e.key)) return;
            s.skipIntro();
          };
          const off = () => {
            window.removeEventListener('wheel', skip);
            window.removeEventListener('touchmove', skip);
            window.removeEventListener('keydown', skip);
          };
          window.addEventListener('wheel', skip, { passive: true });
          window.addEventListener('touchmove', skip, { passive: true });
          window.addEventListener('keydown', skip);
          const unsub = s.subscribe(() => {
            if (!s.introPlaying) {
              clearTimeout(late);
              document.documentElement.dataset.intro = 'done';
              off();
              unsub();
            }
          });
        } else document.documentElement.dataset.intro = 'done';
        untick = onTick((dt) => s.engine.frame(dt), 100);
        onResize = () => {
          s.engine.resize();
          s.setCompact(window.matchMedia('(max-width: 1023.98px)').matches);
        };
        onMove = (e: PointerEvent) => {
          if (e.pointerType === 'touch') return;
          s.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('pointermove', onMove, { passive: true });
        if (process.env.NODE_ENV !== 'production') (window as unknown as { __studio?: Studio }).__studio = s;
        setStudio(s);
        await s.load();
        if (cancelled) return;
        setStatus('ready');
        document.documentElement.dataset.studio = 'on';
        if (!s.introPlaying) document.documentElement.dataset.intro = 'done';
      })
      .catch((err) => {
        console.warn('[studio] 3D unavailable, the page stays complete without it', err);
        instance?.skipIntro();
        document.documentElement.dataset.intro = 'done';
        if (!cancelled) {
          setStatus('failed');
          document.documentElement.dataset.studio = 'off';
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(late);
      untick?.();
      if (onResize) window.removeEventListener('resize', onResize);
      if (onMove) window.removeEventListener('pointermove', onMove);
      instance?.dispose();
    };
  }, []);

  useEffect(() => {
    studio?.setReduced(reduced);
  }, [studio, reduced]);

  return (
    <StudioContext.Provider value={{ studio, status }}>
      <canvas ref={canvasRef} className="studio-canvas" aria-hidden="true" />
      {children}
    </StudioContext.Provider>
  );
}
