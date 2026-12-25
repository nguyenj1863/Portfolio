'use client';

import { useState } from 'react';
import { find, quoted } from '@/lib/study/quotes';

/**
 * A page of notes, and questions a model could have written about it. Each
 * comes with the sentence it claims to be based on. The check is run here, on
 * these words: only what is really on the page gets through.
 */
const PAGE =
  'A deadlock happens when two or more threads each hold a lock the other needs, so none of them can continue. It takes four conditions at the same time: mutual exclusion, hold and wait, no preemption and circular wait. Break any one of them and the deadlock cannot happen.';

const ASKED = [
  { q: 'How many conditions does a deadlock need?', quote: 'It takes four conditions at the same time' },
  { q: 'Which scheduler prevents deadlocks?', quote: 'Round robin scheduling prevents deadlocks by giving every thread a turn' },
  { q: 'What do the two threads in the figure above hold?', quote: 'two or more threads each hold a lock the other needs' },
  { q: 'What did the lecture say breaks a deadlock?', quote: 'Break any one of them and the deadlock cannot happen' },
];

const MADE_UP = ASKED[1];

function verdict({ q, quote }: (typeof ASKED)[number]): string | null {
  if (/\b(figure|diagram|table|chart)\b/i.test(q)) return 'The quote is real, but the question is about a picture you can’t see when the pet asks.';
  if (/\b(lecture|slides|your notes|textbook)\b/i.test(q)) return 'The quote is real, but the question points at a lecture. A question has to make sense by itself.';
  if (!quoted(quote, PAGE)) return 'That sentence isn’t in the notes. The model made it up.';
  return null;
}

export function Evidence() {
  const [at, setAt] = useState(0);
  const it = ASKED[at];
  const why = verdict(it);
  const range = find(it.quote, PAGE);
  return (
    <figure className="fig evidence">
      <div className="ev-in">
        <ul className="ev-asked">
          {ASKED.map((a, i) => (
            <li key={a.q}>
              <button type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                {a.q}
              </button>
            </li>
          ))}
        </ul>
        <div className="ev-page" data-theme="light">
          <p className="ev-name">Operating systems notes, page 23</p>
          <p key={`page-${at}`}>
            {range ? (
              <>
                {PAGE.slice(0, range[0])}
                <mark>{PAGE.slice(...range)}</mark>
                {PAGE.slice(range[1])}
              </>
            ) : (
              PAGE
            )}
          </p>
          {/* it keeps its place on the page, so that nothing below moves when it shows */}
          <p className="ev-lost" key={range ? 'kept' : `lost-${at}`} data-on={range ? undefined : ''} aria-hidden={range ? true : undefined}>
            “{MADE_UP.quote}”
          </p>
        </div>
      </div>
      <p className="ev-verdict" aria-live="polite" data-kept={why ? undefined : ''}>
        <b>{why ? 'Thrown away' : 'Kept'}</b>
        <span>{why ?? 'The answer is right there on the page, word for word.'}</span>
      </p>
      <figcaption>Four questions a model might write. Pick one to see what the check does with it.</figcaption>
    </figure>
  );
}
