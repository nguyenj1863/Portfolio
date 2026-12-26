'use client';

import type { ComponentType } from 'react';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { HAPPENED, STUDIES, type Note } from '@/content/studies';
import { Part } from './Part';
import { Gameplay, VisitMap } from './Shot';
import { still } from './hooks';

/**
 * A case study, after its first few lines and before its links (both are in
 * site/CaseStudy.tsx). All of them have the same parts, so that somebody who
 * has read one knows where to look in the next. Each has one figure.
 */
const FIGURES: Record<string, ComponentType> = {
  karbon: dynamic(() => import('./ScanTable')),
  kal: dynamic(() => import('./LineFlow')),
  'study-pet': dynamic(() => import('./PetDesk')),
  aasha: VisitMap,
  chromaticity: Gameplay,
  process: dynamic(() => import('./Stipple')),
};
/** a second one, for those who want to know more */
const MORE: Record<string, ComponentType> = {
  chromaticity: dynamic(() => import('./JumpLab')),
};
const FETCH: Record<string, () => Promise<unknown>> = {
  karbon: () => import('./ScanTable'),
  kal: () => import('./LineFlow'),
  'study-pet': () => import('./PetDesk'),
  process: () => import('./Stipple'),
};
const FETCH_MORE: Record<string, () => Promise<unknown>> = {
  chromaticity: () => import('./JumpLab'),
};

/** have its figure ready before it is asked for */
export const fetchFigure = (id: string) => FETCH[id]?.();

export default function Study({ id }: { id: string }) {
  const { problem, built, decisions, made, detail, results } = STUDIES[id];
  const Figure = FIGURES[id];
  return (
    <>
      <Part title={made ? 'Why I built it this way' : 'The problem'}>
        <p>{problem}</p>
      </Part>
      <Part title="What I built">
        <p>{built}</p>
      </Part>
      <Figure />
      <Part title={made ? 'Design decisions' : 'Engineering decisions'}>
        <Decisions of={decisions} />
        {!made && <Detail id={id} of={detail} />}
      </Part>
      {made && (
        <Part title="How it is made">
          <Decisions of={made} />
          <Detail id={id} of={detail} />
        </Part>
      )}
      <Part title="Results">
        <dl className="results">
          {results.map(([kind, what]) => (
            <div key={what} data-happened={(HAPPENED as readonly string[]).includes(kind) ? '' : undefined}>
              <dt>{kind}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </Part>
    </>
  );
}

function Decisions({ of }: { of: { what: string; why: string }[] }) {
  return of.map((d) => (
    <div key={d.what} className="decision">
      <h3>{d.what}</h3>
      <p>{d.why}</p>
    </div>
  ));
}

/** how long it takes to unfold (ms); `.fold` in study.css */
const FOLDS = 420;

function Detail({ id, of }: { id: string; of: Note[] }) {
  const box = useRef<HTMLDetailsElement>(null);
  const shut = useRef(0);
  const [open, setOpen] = useState(false);
  const More = MORE[id];
  const headed = of.some((n) => typeof n !== 'string');
  const near = () => void FETCH_MORE[id]?.();

  // it stays open until what is in it has folded up again
  const fold = (out: boolean) => {
    const d = box.current!;
    clearTimeout(shut.current);
    if (out) {
      d.open = true;
      d.getBoundingClientRect();
      d.dataset.out = '';
    } else {
      delete d.dataset.out;
      shut.current = window.setTimeout(() => (d.open = false), still() ? 0 : FOLDS);
    }
  };
  useEffect(() => () => clearTimeout(shut.current), []);

  return (
    <details
      ref={box}
      className="detail"
      onToggle={(e) => {
        const d = e.currentTarget;
        setOpen(d.open);
        // (a browser that has found a word in it opens it by itself)
        if (d.open && !shut.current) d.dataset.out = '';
      }}
    >
      <summary
        onPointerEnter={near}
        onFocus={near}
        onClick={(e) => {
          e.preventDefault();
          fold(box.current!.dataset.out === undefined);
        }}
      >
        More technical detail
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.5 8h11" />
          <path className="down" d="M8 2.5v11" />
        </svg>
      </summary>
      <div className="fold">
        <div>
          {headed ? (
            <div className="notes">
              {of.map((n) => (typeof n === 'string' ? <p key={n}>{n}</p> : <Headed key={n.what} {...n} />))}
            </div>
          ) : (
            <ul>
              {(of as string[]).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {open && More && <More />}
        </div>
      </div>
    </details>
  );
}

const Headed = ({ what, why }: { what: string; why: string }) => (
  <div>
    <h4>{what}</h4>
    <p>{why}</p>
  </div>
);
