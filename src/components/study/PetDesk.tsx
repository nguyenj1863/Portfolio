'use client';

import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import { PetSprite } from './PetSprite';

/**
 * The app's own windows (rendered from its code, with sample notes) and the
 * pet, on a desktop. The question can be answered: the places that take a
 * click are where the app has them.
 */
const IMG = '/images/stage/study-pet/';
const SIZE = { ask: [324, 259], done: [324, 304] } as const;
const OPTIONS = ['Starvation', 'Deadlock', 'Paging'];
const RIGHT = 1;

const spot = (face: 'ask' | 'done', x: number, y: number, w: number, h: number): CSSProperties => {
  const [W, H] = SIZE[face];
  return { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` };
};

export default function PetDesk() {
  const [pick, setPick] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const face = checked ? 'done' : 'ask';
  const src = pick === null ? 'dead-ask' : checked ? `dead-${pick}` : `dead-sel${pick}`;
  useEffect(() => {
    // the next pictures are there before they are needed
    for (const s of pick === null ? ['dead-sel0', 'dead-sel1', 'dead-sel2'] : [`dead-${pick}`]) new Image().src = `${IMG}${s}.webp`;
  }, [pick]);
  return (
    <figure className="fig desk" data-theme="light">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="desk-library" src={`${IMG}library.webp`} width={576} height={558} alt="The study library: a set called Data structures with two PDFs in it, both ready." />
      <div className="desk-ask" role="group" aria-label="The question window of the app: Two threads each wait for a lock the other holds. What is this called?">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${IMG}${src}.webp`} width={SIZE[face][0] * 1.5} height={SIZE[face][1] * 1.5} alt="" />
          {!checked &&
            OPTIONS.map((o, i) => (
              <button key={o} type="button" aria-pressed={pick === i} style={spot('ask', 16, 110 + i * 31, 292, 28)} onClick={() => setPick(i)}>
                {o}
              </button>
            ))}
          {!checked && (
            <button type="button" disabled={pick === null} style={spot('ask', 217, 210, 91, 28)} onClick={() => setChecked(true)}>
              Check answer
            </button>
          )}
          {checked && (
            <button
              type="button"
              autoFocus
              style={spot('done', 262, 255, 46, 28)}
              onClick={() => {
                setChecked(false);
                setPick(null);
              }}
            >
              Done
            </button>
          )}
        </div>
        <p className="sr-only" aria-live="polite">
          {checked ? (pick === RIGHT ? 'Correct.' : 'Not this one. The answer is Deadlock.') : ''}
        </p>
      </div>
      <PetSprite cue={checked ? (pick === RIGHT ? 'skip' : 'twirl') : undefined} />
      <figcaption>The app’s own windows, with sample notes in them. Pick an answer.</figcaption>
    </figure>
  );
}
