'use client';

import { useEffect, useRef, useState } from 'react';
import { Drive } from '@/lib/stage/drive.ts';
import { Stage } from '@/lib/stage/stage';
import { onTick } from '@/lib/motion/ticker';

/**
 * A bare platform with a title on it: the stage, the letters, their materials
 * and their physics exactly as the site has them, and nothing else that could
 * hide a fault or be mistaken for one. ?word=KARBON&theme=light shows another.
 */
export function Lab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [stray, setStray] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const theme = q.get('theme') === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    const drive = new Drive([{ theme, entries: 1 }]);
    const s = new Stage(canvas.current!, {
      drive,
      stops: [{ theme, entries: [{ id: 'lab', scene: 'empty', word: q.get('word') ?? 'JOHN NGUYEN', tech: [] }] }],
      reduced: false,
      intro: false,
      page: { start() {}, move() {}, end() {} },
      onStray: setStray,
    });
    stage.current = s;
    (window as unknown as { __stage: unknown }).__stage = s;
    const off = onTick((dt) => drive.update(dt), 0);
    return () => {
      off();
      s.dispose();
    };
  }, []);
  return (
    <div className="site">
      <canvas ref={canvas} className="stage-canvas" />
      <button type="button" className="tidy" data-on={stray ? '' : undefined} inert={!stray} onClick={() => stage.current?.tidy()}>
        Reset letters
      </button>
    </div>
  );
}
