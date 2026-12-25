'use client';

import type { ComponentType } from 'react';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ENTRIES, locate, studyOf, type Entry, type Located, type Theme } from '@/content/stops';
import { TechList } from '@/content/tech';

/**
 * A case study opens over the stage in a panel from the right. The scene stays
 * where it was, moved over, dimmed and slowed down (Stage.makeRoom), and is
 * exactly there again when the panel goes. Each study has its own address and
 * is rendered on the server, so a direct link reads without JavaScript; its
 * words and figures (content/studies) load when they are about to be needed.
 */
const PAGES: Record<string, ComponentType> = {
  karbon: dynamic(() => import('@/content/studies/karbon')),
  kal: dynamic(() => import('@/content/studies/kal')),
  'study-pet': dynamic(() => import('@/content/studies/study-pet')),
  aasha: dynamic(() => import('@/content/studies/aasha')),
  chromaticity: dynamic(() => import('@/content/studies/chromaticity')),
  music: dynamic(() => import('./Albums')),
};
const FETCH: Record<string, () => Promise<unknown>> = {
  karbon: () => import('@/content/studies/karbon'),
  kal: () => import('@/content/studies/kal'),
  'study-pet': () => import('@/content/studies/study-pet'),
  aasha: () => import('@/content/studies/aasha'),
  chromaticity: () => import('@/content/studies/chromaticity'),
  music: () => import('./Albums'),
};

/** have a study ready before it is asked for */
const fetchStudy = (id: string) => void FETCH[id]?.().catch(() => {});

type How = 'first' | 'in' | 'next' | 'out';
interface View {
  key: number;
  entry: Entry;
  theme: Theme;
  /** first: it came with the page; next: another one is leaving; out: it is sliding away */
  how: How;
}

/** longer than the panel takes to leave (styles/study.css) */
const GONE = 460;
let views = 0;

export function CaseStudies({ at, close, go }: { at: Located; close: () => void; go: (path: string) => void }) {
  const open = at.study;
  const entry = open ? at.entry : null;
  /** what leads here: it has the focus again afterwards */
  const link = studyOf(at.entry);
  const { theme } = at.stop;
  const [list, setList] = useState<View[]>(() => (entry ? [{ key: 0, entry, theme, how: 'first' }] : []));

  useEffect(() => {
    setList((l) => {
      if (entry ? l.some((v) => v.entry === entry && v.how !== 'out') : !l.length) return l;
      const left = l.map((v): View => ({ ...v, how: 'out' }));
      return entry ? [...left, { key: ++views, entry, theme, how: left.length ? 'next' : 'in' }] : left;
    });
  }, [entry, theme]);
  const leaving = list.some((v) => v.how === 'out');
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setList((l) => l.filter((v) => v.how !== 'out')), GONE);
    return () => clearTimeout(t);
  }, [leaving, list]);

  // the study of the entry in view is fetched while nothing else happens, any other
  // one as soon as its link is pointed at
  const { entry: here } = at;
  useEffect(() => {
    if (!here.study) return;
    const t = setTimeout(() => fetchStudy(here.id), 1800);
    return () => clearTimeout(t);
  }, [here]);
  useEffect(() => {
    const near = (e: Event) => {
      const to = (e.target as Element).closest?.('a[href^="/"]')?.getAttribute('href');
      const there = to ? locate(to) : null;
      if (there?.study) fetchStudy(there.entry.id);
    };
    document.addEventListener('pointerover', near, { passive: true });
    document.addEventListener('focusin', near);
    return () => {
      document.removeEventListener('pointerover', near);
      document.removeEventListener('focusin', near);
    };
  }, []);

  const closing = useRef(close);
  closing.current = close;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closing.current();
      } else if (e.key === 'Tab') keepInside(e);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.querySelector<HTMLElement>(`.panel[data-current] a[href="${link}"]`)?.focus({ preventScroll: true });
    };
  }, [open, link]);

  return (
    <>
      <div className="study-shade" data-on={open ? '' : undefined} aria-hidden="true" />
      {list.map((v) => (
        <Panel key={v.key} view={v} close={close} go={go} />
      ))}
    </>
  );
}

/** Tab goes round inside the open panel */
function keepInside(e: KeyboardEvent) {
  const panel = document.querySelector<HTMLElement>('.study-view:not([inert])');
  if (!panel) return;
  const all = [...panel.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), video[controls], summary, [tabindex="0"]')].filter((el) => el.getClientRects().length > 0 && !el.closest('[inert]'));
  if (!all.length) return;
  const i = all.indexOf(document.activeElement as HTMLElement);
  const wrap = e.shiftKey ? i <= 0 : i === all.length - 1;
  if (!wrap && panel.contains(document.activeElement)) return;
  e.preventDefault();
  all[e.shiftKey ? all.length - 1 : 0].focus();
}

const STUDIES = ENTRIES.filter((e) => e.study && !e.study.at);

function Panel({ view, close, go }: { view: View; close: () => void; go: (path: string) => void }) {
  const { entry, theme, how } = view;
  const ref = useRef<HTMLDivElement>(null);
  const Page = PAGES[entry.id];
  const next = STUDIES[(STUDIES.indexOf(entry) + 1) % STUDIES.length];

  // the panel has the focus while it is open: arrow keys and Space scroll it
  useEffect(() => {
    if (how !== 'out') ref.current?.focus({ preventScroll: true });
  }, [how]);

  return (
    <div
      className="study-view"
      data-overlay=""
      data-theme={theme}
      data-how={how}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`study-${entry.id}`}
      inert={how === 'out'}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          close();
          return;
        }
        // links inside the site travel, as they do on the page itself
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = (e.target as Element).closest('a');
        const to = a?.getAttribute('href');
        if (!a || !to?.startsWith('/') || a.target || !locate(to)) return;
        e.preventDefault();
        if (to === entry.path) close();
        else go(to);
      }}
      onWheel={(e) => {
        // over the scene beside it the wheel still turns the pages of the study
        if (e.target === e.currentTarget) ref.current!.scrollTop += e.deltaMode ? e.deltaY * 32 : e.deltaY;
      }}
    >
      <div ref={ref} className="study-panel" tabIndex={-1}>
        <div className="study-bar">
          <p>{entry.title}</p>
          <a className="study-close" href={entry.path} aria-label="Close">
            Close
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </a>
        </div>
        <article className="study-page">
          <header className="study-head">
            <h1 id={`study-${entry.id}`}>{entry.study!.title}</h1>
            <p>{entry.study!.lead}</p>
          </header>
          {Page && <Page />}
          {!entry.study!.at && <footer className="study-foot">
            {entry.tech && (
              <section>
                <h2>What I used</h2>
                <TechList ids={entry.tech} className="study-tech" />
              </section>
            )}
            {entry.links && (
              <p className="study-links">
                {entry.links.map((l) => (
                  <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" data-preview={l.preview}>
                    {l.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ))}
              </p>
            )}
            <a className="study-next" href={studyOf(next)}>
              <span>Next: {next.title}</span>
              <strong>
                {next.study!.title}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5" />
                </svg>
              </strong>
            </a>
          </footer>}
        </article>
      </div>
    </div>
  );
}
