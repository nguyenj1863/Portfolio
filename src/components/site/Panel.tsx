'use client';

import { useEffect, useRef, useState } from 'react';
import { STOPS, type Entry, type Stop } from '@/content/stops';
import { SOCIALS } from '@/content/site';
import { TechList } from '@/content/tech';
import { Music } from './Music';

type OnLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => void;

interface Item {
  key: string;
  stop: Stop;
  entry: Entry;
  out: boolean;
  /** mounted after the first paint: plays its entrance */
  fresh: boolean;
  /** when it came (ms) */
  since: number;
}

/** a panel's words start to show this long (ms) after it comes, like `rise` in globals.css */
const UNSEEN = 220;

/**
 * The words for the current entry. When the entry changes, the old panel
 * slides out while the new one settles in a beat later, so the text moves
 * with the scene rather than blinking.
 */
export function Panels({ stop, entry, onLink, onNext }: { stop: Stop; entry: Entry; onLink: OnLink; onNext: () => void }) {
  const [items, setItems] = useState<Item[]>([{ key: entry.id, stop, entry, out: false, fresh: false, since: -Infinity }]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const now = performance.now();
    setItems((prev) => {
      if (prev[prev.length - 1]?.key === entry.id && !prev[prev.length - 1].out) return prev;
      // stops passed through on the way somewhere else never got to show their words: they don't fade out either
      const kept = prev.filter((p) => p.key !== entry.id && now - p.since > UNSEEN).map((p) => ({ ...p, out: true }));
      return [...kept, { key: entry.id, stop, entry, out: false, fresh: true, since: now }];
    });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setItems((prev) => prev.filter((p) => !p.out)), 380);
  }, [entry, stop]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <>
      {items.map((it) => (
        <article
          key={it.key}
          className="panel"
          data-entry={it.entry.id}
          data-theme={it.stop.theme}
          data-out={it.out ? '' : undefined}
          data-fresh={it.fresh ? '' : undefined}
          aria-hidden={it.out || undefined}
          inert={it.out || undefined}
          aria-labelledby={`t-${it.entry.id}`}
        >
          <PanelScroll>
            {it.entry.path === '/' ? (
              <Home entry={it.entry} onNext={onNext} />
            ) : (
              <Body stop={it.stop} entry={it.entry} onLink={onLink} />
            )}
            {/* the stage is drawn for the eyes only; this says what it shows */}
            <p className="sr-only">Artwork: {it.entry.art}</p>
          </PanelScroll>
        </article>
      ))}
    </>
  );
}

/**
 * The panel's words, which scroll when they don't fit (a phone, a short
 * window). While they overflow the area is a tab stop of its own, so a
 * keyboard can reach it and scroll it with the arrow keys (which then
 * scroll rather than turn the page until the words run out).
 */
function PanelScroll({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    check();
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="panel-scroll" data-scroll tabIndex={overflows ? 0 : -1}>
      {children}
    </div>
  );
}

function Home({ entry, onNext }: { entry: Entry; onNext: () => void }) {
  return (
    <div className="home">
      <h1 id={`t-${entry.id}`} className="home-name">
        John Nguyen
      </h1>
      <p className="home-lead r" style={{ '--i': 1 } as React.CSSProperties}>
        Software Engineer.
      </p>
      <p className="home-sub r" style={{ '--i': 2 } as React.CSSProperties}>
        Computer Science @ Guelph.
        <br />
        Matcha enthusiast.
      </p>
      <p className="r" style={{ '--i': 3 } as React.CSSProperties}>
        <a
          className="explore"
          href={STOPS[1].entries[0].path}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNext();
          }}
        >
          Explore my work <span aria-hidden="true">↓</span>
        </a>
      </p>
    </div>
  );
}

function Body({ stop, entry, onLink }: { stop: Stop; entry: Entry; onLink: OnLink }) {
  let i = 0;
  const r = () => ({ '--i': i++ }) as React.CSSProperties;
  return (
    <div className="body">
      <p className="kicker r" style={r()}>
        <span className="kicker-n">{stop.n}</span>
        <span>{entry.kicker}</span>
      </p>
      {stop.entries.length > 1 && (
        <nav className="subnav r" style={r()} aria-label={stop.label}>
          <ul>
            {stop.entries.map((e) => (
              <li key={e.id}>
                <a href={e.path} aria-current={e.id === entry.id ? 'page' : undefined} onClick={(ev) => onLink(ev, e.path)}>
                  {e.tab ?? e.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <h1 id={`t-${entry.id}`} className="title r" style={r()}>
        {entry.title}
      </h1>
      {(entry.role || entry.context) && (
        <p className="role r" style={r()}>
          {entry.role && <strong>{entry.role}</strong>}
          {entry.role && entry.context && <span aria-hidden="true"> · </span>}
          {entry.context && <span className="context">{entry.context}</span>}
        </p>
      )}
      {(entry.period || entry.place) && (
        <p className="when r" style={r()}>
          {entry.period && <span>{entry.period}</span>} {entry.place && <span>{entry.place}</span>}
        </p>
      )}
      {entry.award && (
        <p className="award r" style={r()}>
          <span className="award-mark" aria-hidden="true" />
          {entry.award}
        </p>
      )}
      <p className="summary r" style={r()}>
        {entry.summary}
      </p>
      {entry.points && entry.points.length > 0 && (
        <ul className="points r" style={r()}>
          {entry.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {entry.note && (
        <p className="note r" style={r()}>
          {entry.note}
        </p>
      )}
      {entry.id === 'beyond' && (
        <div className="r" style={r()}>
          <Music />
        </div>
      )}
      {entry.id === 'contact' && <Contact at={(i += 2) - 2} onLink={onLink} />}
      {entry.tech && entry.tech.length > 0 && (
        <div className="tech r" style={r()}>
          <p className="label">{entry.techLabel ?? 'Built with'}</p>
          <TechList ids={entry.tech} label={entry.techLabel ?? 'Built with'} />
        </div>
      )}
      {(entry.links?.length || entry.linkNote) && (
        <p className="links r" style={r()}>
          {entry.links?.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
              {l.label}
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
          {entry.linkNote && <span className="link-note">{entry.linkNote}</span>}
        </p>
      )}
    </div>
  );
}

function Contact({ at, onLink }: { at: number; onLink: OnLink }) {
  const r = (k: number) => ({ '--i': at + k }) as React.CSSProperties;
  const email = SOCIALS.find((s) => s.key === 'email')!;
  const others = SOCIALS.filter((s) => s.key !== 'email');
  return (
    <>
      <ul className="contact r" style={r(0)}>
        <li>
          <a className="contact-email" href={email.href}>
            {email.href.replace('mailto:', '')}
          </a>
        </li>
        {others.map((s) => (
          <li key={s.key}>
            <a href={s.href} target="_blank" rel="noopener noreferrer">
              {s.label}
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="restart r" style={r(1)}>
        <a href="/" onClick={(e) => onLink(e, '/')}>
          Back to the start <span aria-hidden="true">↑</span>
        </a>
      </p>
    </>
  );
}
