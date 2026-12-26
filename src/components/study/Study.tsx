'use client';

import type { ComponentType } from 'react';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { HAPPENED, STUDIES } from '@/content/studies';
import { Part } from './Part';
import { Gameplay, VisitMap } from './Shot';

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

function Detail({ id, of }: { id: string; of: string[] }) {
  const [open, setOpen] = useState(false);
  const More = MORE[id];
  return (
    <details className="detail" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        More technical detail
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.5 8h11" />
          <path className="down" d="M8 2.5v11" />
        </svg>
      </summary>
      <ul>
        {of.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {open && More && <More />}
    </details>
  );
}
