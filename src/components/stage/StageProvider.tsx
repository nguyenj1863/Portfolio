'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Stage } from '@/lib/stage/stage';
import { useReducedMotion } from '@/lib/motion/reducedMotion';

type Status = 'idle' | 'loading' | 'ready' | 'failed';

interface StageContextValue {
  stage: Stage | null;
  /** WebGL stage status (point clouds) */
  status: Status;
  /** 3D character status; on failure the illustrated PNG stays */
  characterStatus: Status;
  /** true while the 3D character is actually drawn in its slot */
  characterLive: boolean;
}

const StageContext = createContext<StageContextValue>({
  stage: null,
  status: 'idle',
  characterStatus: 'idle',
  characterLive: false,
});

export const useStage = () => useContext(StageContext);

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export const CHARACTER_URL = '/models/john.glb';

export function StageProvider({ children }: { children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [characterStatus, setCharacterStatus] = useState<Status>('idle');
  const [characterLive, setCharacterLive] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('nogl') || !webglAvailable()) {
      setStatus('failed');
      setCharacterStatus('failed');
      document.documentElement.dataset.stage = 'off';
      return;
    }
    let cancelled = false;
    let instance: Stage | null = null;
    let unsub: (() => void) | undefined;
    setStatus('loading');
    setCharacterStatus('loading');
    import('@/lib/stage/stage')
      .then(({ Stage }) => {
        if (cancelled || !canvasRef.current) return;
        try {
          instance = new Stage(canvasRef.current);
        } catch (err) {
          console.warn('[stage] WebGL unavailable, keeping the illustrated fallback', err);
          setStatus('failed');
          setCharacterStatus('failed');
          document.documentElement.dataset.stage = 'off';
          return;
        }
        const s = instance;
        setStage(s);
        setStatus('ready');
        document.documentElement.dataset.stage = 'on';
        unsub = s.subscribe(() => setCharacterLive(s.character.ready && s.characterVisible));
        if (process.env.NODE_ENV !== 'production') (window as unknown as { __stage?: Stage }).__stage = s;
        // ?model=/path.glb swaps the character (testing); same-site paths only
        const override = params.get('model');
        const modelUrl = override && override.startsWith('/') && !override.startsWith('//') ? override : CHARACTER_URL;
        s.loadCharacter(modelUrl)
          .then(() => !cancelled && setCharacterStatus('ready'))
          .catch((err) => {
            console.warn('[stage] character model failed to load, keeping the illustration', err);
            if (!cancelled) setCharacterStatus('failed');
          });
      })
      .catch(() => {
        setStatus('failed');
        setCharacterStatus('failed');
      });
    return () => {
      cancelled = true;
      unsub?.();
      instance?.dispose();
    };
  }, []);

  useEffect(() => {
    stage?.setReduced(reduced);
  }, [stage, reduced]);

  return (
    <StageContext.Provider value={{ stage, status, characterStatus, characterLive }}>
      {children}
      <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />
    </StageContext.Provider>
  );
}
