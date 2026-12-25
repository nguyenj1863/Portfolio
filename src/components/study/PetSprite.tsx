'use client';

import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { still, useInView } from './hooks';

/** The pet itself, from the app's own frames: ten to a row on one sheet. Clicking it makes it do something. */
const COLS = 10;
const ROWS = 8;

type Reel = { cell: number; frames: [frame: number, ms: number][] };
const run = (from: number, n: number, ms: number) => Array.from({ length: n }, (_, i): [number, number] => [from + i, ms]);
const REELS = {
  wave: { cell: 1.19, frames: [[48, 120], [49, 170], [50, 170], [49, 170], [50, 170], [49, 170], [50, 700]] },
  twirl: { cell: 1.19, frames: [...run(32, 18, 44), [50, 210], ...run(51, 3, 44), [50, 60]] },
  skip: { cell: 1.75, frames: run(0, 12, 100) },
  fire: { cell: 1.7, frames: run(54, 24, 40) },
} satisfies Record<string, Reel>;
export type PetClip = keyof typeof REELS;
/** what a click gets, one after the other */
const TRICKS: PetClip[] = ['twirl', 'fire', 'skip', 'wave'];
const TIMES: Record<PetClip, number> = { wave: 2, twirl: 1, skip: 3, fire: 2 };

const at = (frame: number) => `${((frame % COLS) / (COLS - 1)) * 100}% ${(Math.floor(frame / COLS) / (ROWS - 1)) * 100}%`;

/** plays `clip` whenever `cue` changes; the first time it comes into view it waves */
export function PetSprite({ cue }: { cue?: PetClip }) {
  const [box, seen] = useInView<HTMLButtonElement>();
  const pet = useRef<HTMLSpanElement>(null);
  const trick = useRef(0);

  const play = useCallback((clip: PetClip) => {
    const el = pet.current;
    if (!el || still()) return;
    const { cell, frames } = REELS[clip];
    const all = frames.reduce((sum, [, ms]) => sum + ms, 0);
    let t = 0;
    const keys: Keyframe[] = frames.map(([f, ms]) => {
      const key = { offset: t / all, backgroundPosition: at(f), easing: 'steps(1, end)' };
      t += ms;
      return key;
    });
    keys.push({ offset: 1, backgroundPosition: at(frames[frames.length - 1][0]) });
    for (const a of el.getAnimations()) a.cancel();
    el.style.setProperty('--cell', String(cell));
    const going = el.animate(keys, { duration: all, iterations: TIMES[clip] });
    // and back to how it stands
    going.onfinish = () => el.style.removeProperty('--cell');
  }, []);

  useEffect(() => {
    if (seen) play('wave');
  }, [seen, play]);
  useEffect(() => {
    if (cue) play(cue);
  }, [cue, play]);

  return (
    <button ref={box} type="button" className="pet" aria-label="The pet. It does a trick when you click it." onClick={() => play(TRICKS[trick.current++ % TRICKS.length])}>
      <span ref={pet} style={{ backgroundPosition: at(50) } as CSSProperties} />
    </button>
  );
}
