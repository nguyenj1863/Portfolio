import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import type { Stage } from '@/lib/stage/stage';

/**
 * Two things for somebody who is here for the first time, each once per tab.
 *
 * - The letters can be picked up. Nothing says so: a thin ring does it once,
 *   with a real letter of the name, when the homepage has shown what it shows
 *   by itself (lib/stage/guide.ts moves the ring and the letter).
 * - There is more below.
 */
export type Hint = 'letter' | 'scroll';
export interface HintsHandle {
  /** the opening is over */
  begin(): void;
  /** the visitor has found out */
  done(what: Hint): void;
}

const KEY = 'hints';
/** ms until the way on is shown */
const SCROLL = 2600;

const known = (): Set<Hint> => {
  try {
    return new Set((sessionStorage.getItem(KEY) ?? '').split(' ').filter(Boolean) as Hint[]);
  } catch {
    return new Set();
  }
};

export const Hints = forwardRef<HintsHandle, { stage: RefObject<Stage | null>; ring: RefObject<HTMLElement | null>; home: boolean }>(function Hints({ stage, ring, home }, ref) {
  const [scroll, setScroll] = useState(false);
  const done = useRef<Set<Hint>>(new Set());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const finish = useCallback((what: Hint) => {
    if (done.current.has(what)) return;
    done.current.add(what);
    try {
      sessionStorage.setItem(KEY, [...done.current].join(' '));
    } catch {
      // storage refused: it is only forgotten when the tab reloads
    }
    if (what === 'scroll') setScroll(false);
  }, []);

  useImperativeHandle(ref, () => ({
    begin() {
      for (const h of known()) done.current.add(h);
      if (!done.current.has('letter')) stage.current?.showLetters(ring.current!);
      if (timer.current || done.current.has('scroll')) return;
      timer.current = setTimeout(() => setScroll(!done.current.has('scroll')), SCROLL);
    },
    done: finish,
  }));

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="hints" data-theme="dark" aria-hidden="true" data-on={home ? '' : undefined}>
      <p className="onward" data-on={scroll ? '' : undefined}>
        <span className="mouse">
          <i />
        </span>
        Scroll down
      </p>
    </div>
  );
});
