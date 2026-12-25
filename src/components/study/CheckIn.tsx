'use client';

import { useEffect, useRef, useState } from 'react';
import { QUESTIONS, THANKS, after, type Replies } from '@/lib/study/checkin';
import { useInView } from './hooks';

/**
 * One check-in, answered on a phone with keys. The texts are the prototype's
 * own; beside the phone is what its record keeps of every reply. Nothing here
 * judges the answers.
 */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

export function CheckIn() {
  const [box, seen] = useInView<HTMLElement>();
  const [asked, setAsked] = useState(['feeling']);
  const [replies, setReplies] = useState<Replies>({});
  const [typing, setTyping] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const last = asked[asked.length - 1];
  const done = last in replies && !typing;
  const now = byId[last];
  const valid = done || typing ? 0 : now.options.length;

  useEffect(() => {
    const el = screen.current!;
    el.scrollTo({ top: el.scrollHeight, behavior: asked.length > 1 || last in replies ? 'smooth' : 'auto' });
  }, [asked, replies, typing, last]);

  const reply = (n: number) => {
    const all = { ...replies, [last]: n };
    setReplies(all);
    setTyping(true);
  };
  // the next text takes a moment to arrive
  useEffect(() => {
    if (!typing) return;
    const t = setTimeout(() => {
      const to = after(last, replies);
      if (to) setAsked((a) => [...a, to]);
      setTyping(false);
    }, 450);
    return () => clearTimeout(t);
  }, [typing, last, replies]);

  const press = (k: string) => {
    if (done || typing) return;
    const n = +k;
    if (now.options.length ? n >= 1 && n <= now.options.length : k === '0') reply(n);
  };
  const lit = (k: string) => (done || typing ? false : now.options.length ? +k >= 1 && +k <= valid : k === '0');
  /** a question that will not be asked any more: a later one already has been */
  const at = QUESTIONS.findIndex((q) => q.id === last);
  const skipped = (id: string, i: number) => !asked.includes(id) && (i < at || done);

  return (
    <figure ref={box} className="fig checkin" data-seen={seen ? '' : undefined}>
      <div className="ck-in">
        <div className="ck-phone">
          <div className="ck-screen">
            <p className="ck-top" aria-hidden="true">
              <span>AASHA</span>
              <svg viewBox="0 0 20 10">
                <path d="M1 9h2V7H1zM5 9h2V5H5zM9 9h2V3H9zM13 9h2V1h-2z" />
              </svg>
            </p>
            <div ref={screen} className="ck-thread" role="log" aria-label="The conversation on the phone" tabIndex={0}>
              {asked.map((id) => (
                <div key={id}>
                  <p className="ck-got">
                    {byId[id].ask}
                    {byId[id].options.map((o, i) => (
                      <span key={o.say}>
                        {i + 1} - {o.say}
                      </span>
                    ))}
                  </p>
                  {id in replies && <p className="ck-sent">{replies[id]}</p>}
                </div>
              ))}
              {done && <p className="ck-got">{THANKS}</p>}
            </div>
          </div>
          <div className="ck-keys" role="group" aria-label="Keys of the phone">
            {KEYS.map((k) => (
              <button key={k} type="button" data-lit={lit(k) ? '' : undefined} aria-disabled={!lit(k)} aria-label={lit(k) && now.options.length ? `${k}: ${now.options[+k - 1].say}` : k} onClick={() => press(k)}>
                {k}
              </button>
            ))}
          </div>
        </div>
        <div className="ck-record">
          <p className="ck-count">
            <b>{asked.length}</b> {asked.length === 1 ? 'text' : 'texts'}
            {done ? ', and that’s it' : ' so far'}
          </p>
          <dl>
            {QUESTIONS.map((q, i) => (
              <div key={q.id} data-is={q.id in replies ? 'known' : q.id === last ? 'asked' : skipped(q.id, i) ? 'skipped' : 'waiting'}>
                <dt>{q.name}</dt>
                <dd>{q.id in replies ? (q.options.length ? q.options[replies[q.id] - 1].note : 'Nothing') : q.id === last ? 'Asked' : skipped(q.id, i) ? 'Not needed' : ''}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            className="fig-btn"
            data-on={last in replies || asked.length > 1 ? '' : undefined}
            onClick={() => {
              setAsked(['feeling']);
              setReplies({});
              setTyping(false);
            }}
          >
            Start over
          </button>
        </div>
      </div>
      <figcaption>The prototype’s own questions. Press a key to reply.</figcaption>
    </figure>
  );
}
