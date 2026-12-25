import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import type { Stage } from '@/lib/stage/stage';

/**
 * Three small notes for somebody who is here for the first time: the letters
 * can be picked up, the sculpture turns, and there is more below. They come one
 * after another once the opening is over, each stays until the visitor has
 * done what it says (or a good while has passed), and none comes back in the
 * same tab.
 */
export type Hint = 'letter' | 'turn' | 'scroll';
export interface HintsHandle {
  /** the opening is over */
  begin(): void;
  /** the visitor has found out */
  done(what: Hint): void;
}

const KEY = 'hints';
/** ms: when the first note comes, the pause between the two on the stage, and how long one waits to be tried */
const FIRST = 900;
const PAUSE = 700;
const PATIENCE = 11000;
/** when the way on is shown */
const SCROLL = 2600;

const known = (): Set<Hint> => {
  try {
    return new Set((sessionStorage.getItem(KEY) ?? '').split(' ').filter(Boolean) as Hint[]);
  } catch {
    return new Set();
  }
};

export const Hints = forwardRef<HintsHandle, { stage: RefObject<Stage | null>; home: boolean }>(function Hints({ stage, home }, ref) {
  /** the note beside the stage, and whether the way on is shown */
  const [note, setNote] = useState<'letter' | 'turn' | null>(null);
  const [scroll, setScroll] = useState(false);
  const [at, setAt] = useState({ letter: { x: 0, y: 0 }, turn: { x: 0, y: 0 }, scroll: { x: 0, y: 0 } });
  const done = useRef<Set<Hint>>(new Set());
  const begun = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const place = useCallback(() => {
    const s = stage.current;
    if (s) setAt({ letter: s.anchor('letter'), turn: s.anchor('side'), scroll: s.anchor('edge') });
  }, [stage]);

  /** the next note that is still news */
  const next = useCallback(
    (wait: number) => {
      const to = (['letter', 'turn'] as const).find((h) => !done.current.has(h));
      if (!to) return;
      timers.current.push(
        setTimeout(() => {
          if (done.current.has(to)) return next(PAUSE);
          place();
          setNote(to);
        }, wait),
      );
    },
    [place],
  );

  const finish = useCallback(
    (what: Hint) => {
      if (done.current.has(what)) return;
      done.current.add(what);
      try {
        sessionStorage.setItem(KEY, [...done.current].join(' '));
      } catch {
        // storage refused: it is only forgotten when the tab reloads
      }
      if (what === 'scroll') setScroll(false);
      setNote((n) => (n === what ? null : n));
    },
    [],
  );

  useImperativeHandle(ref, () => ({
    begin() {
      if (begun.current) return;
      begun.current = true;
      done.current = known();
      next(FIRST);
      if (!done.current.has('scroll'))
        timers.current.push(
          setTimeout(() => {
            place();
            setScroll(!done.current.has('scroll'));
          }, SCROLL),
        );
    },
    done: finish,
  }));

  // when one is done with, the other one has its turn
  const was = useRef<typeof note>(null);
  useEffect(() => {
    if (was.current && !note) next(PAUSE);
    was.current = note;
    if (!note) return;
    const t = setTimeout(() => finish(note), PATIENCE);
    return () => clearTimeout(t);
  }, [note, next, finish]);

  useEffect(() => {
    window.addEventListener('resize', place);
    const { current } = timers;
    return () => {
      window.removeEventListener('resize', place);
      current.forEach(clearTimeout);
    };
  }, [place]);

  const spot = (p: { x: number; y: number }) => ({ transform: `translate3d(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px, 0)` });
  return (
    <div className="hints" data-theme="dark" aria-hidden="true" data-on={home ? '' : undefined}>
      <div className="hint" data-hint="letter" data-on={note === 'letter' ? '' : undefined} style={spot(at.letter)}>
        <p>
          <svg viewBox="0 0 64 56">
            <path pathLength="1" d="M60 6C40 2 17 11 12 44" />
            <path pathLength="1" d="M3.5 34.5 11.6 46 21 36.4" />
          </svg>
          Try dragging my name
        </p>
      </div>
      <div className="hint" data-hint="turn" data-on={note === 'turn' ? '' : undefined} style={spot(at.turn)}>
        <p>
          <svg viewBox="0 0 64 30">
            <path pathLength="1" d="M8 9c2 9 14 14 25 14s22-5 23-14" />
            <path pathLength="1" d="M2.5 16.5 7.6 7.4 16 14M48.5 14.4 56.3 7.2 61.5 16.2" />
          </svg>
          Drag to rotate
        </p>
      </div>
      <div className="hint" data-hint="scroll" data-on={scroll ? '' : undefined} style={spot(at.scroll)}>
        <p>
          <span className="mouse">
            <i />
          </span>
          Scroll down
        </p>
      </div>
    </div>
  );
});
