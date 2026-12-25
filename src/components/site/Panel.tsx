import type { CSSProperties } from 'react';
import { memo, useEffect, useRef, useState } from 'react';
import { STOPS, STUDY, type Entry, type Stop } from '@/content/stops';
import { CREDITS } from '@/content/credits';
import { SOCIALS } from '@/content/site';
import { TechList } from '@/content/tech';
import { Music } from './Music';

/**
 * The words. Every entry has its article, and the drive slides the right one
 * in with its platform (sync.ts). The server renders the entry that was asked
 * for; the others join once the page is running.
 */
export function Panels({ current, all }: { current: Entry; all: boolean }) {
  return (
    <>
      {STOPS.map((stop, s) => (
        <Column key={stop.id} stop={stop} s={s} current={stop.entries.includes(current) ? current : null} all={all} />
      ))}
    </>
  );
}

/** `current`: the entry that is up, if it is one of this stop's (a step changes two stops, not all of them) */
const Column = memo(function Column({ stop, s, current, all }: { stop: Stop; s: number; current: Entry | null; all: boolean }) {
  const here = !!current;
  if (!all && !here) return null;
  return (
    <>
      {stop.entries.length > 1 && (
        <nav className="panel picker" data-stop={s} data-entry={-1} data-theme={stop.theme} data-current={here ? '' : undefined} inert={!here} aria-label={stop.label}>
          <ul>
            {stop.entries.map((e) => (
              <li key={e.id}>
                <a href={e.path} aria-current={e === current ? 'page' : undefined}>
                  {e.tab ?? e.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {stop.entries.map((e, k) =>
        all || e === current ? (
          <article
            key={e.id}
            className="panel"
            data-stop={s}
            data-entry={k}
            data-theme={stop.theme}
            data-id={e.id}
            data-grouped={stop.entries.length > 1 ? '' : undefined}
            data-current={e === current ? '' : undefined}
            inert={e !== current}
            aria-labelledby={`t-${e.id}`}
          >
            <Scroll>
              <Words entry={e} />
            </Scroll>
          </article>
        ) : null,
      )}
    </>
  );
});

const Words = memo(function Words({ entry }: { entry: Entry }) {
  return entry.path === '/' ? <Home entry={entry} /> : <Body entry={entry} />;
});

/**
 * The words scroll when they don't fit (a phone, a short window). While they
 * overflow the area is a tab stop of its own, so a keyboard can reach it and
 * scroll it with the arrow keys, which then turn the page once the words run out.
 * Words that fit need no box: they slide with their platform and nothing cuts
 * them off at the edge of the column.
 */
function Scroll({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState<boolean | null>(null);
  useEffect(() => {
    const words = ref.current?.firstElementChild as HTMLElement | undefined;
    const room = ref.current?.parentElement;
    if (!words || !room) return;
    // their own height: what the browser would scroll also counts how far the lines are away while they slide
    const check = () => setFits(words.offsetHeight <= room.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(words);
    ro.observe(room);
    check();
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="scroll" data-scroll data-fits={fits ? '' : undefined} data-overflows={fits === false ? '' : undefined} tabIndex={fits === false ? 0 : undefined}>
      {children}
    </div>
  );
}

/** the order a line comes in */
const at = (i: number) => ({ '--i': i }) as CSSProperties;

function Home({ entry }: { entry: Entry }) {
  return (
    <div className="body home">
      <h1 id={`t-${entry.id}`}>
        <span className="sr-only">{entry.title}. </span>
        <span className="display r" style={at(0)}>
          {entry.role}
        </span>
      </h1>
      <p className="lead r" style={at(1)}>
        {entry.lead}
      </p>
      {entry.points?.map((p) => (
        <p key={p} className="aside r" style={at(2)}>
          {p}
        </p>
      ))}
      <p className="r" style={at(3)}>
        <a className="cta" href={STOPS[1].entries[0].path}>
          Explore my work <span aria-hidden="true">↓</span>
        </a>
      </p>
      <p className="sr-only">Artwork: {entry.art}</p>
    </div>
  );
}

function Body({ entry }: { entry: Entry }) {
  let i = 0;
  const meta = [entry.context, entry.period].filter(Boolean) as string[];
  return (
    <div className="body">
      {entry.award && (
        <p className="award r" style={at(i++)}>
          {entry.award}
        </p>
      )}
      <h1 id={`t-${entry.id}`} className="title r" style={at(i++)}>
        {entry.title}
      </h1>
      {(entry.role || meta.length > 0) && (
        <div className="meta r" style={at(i++)}>
          {entry.role && <p className="role">{entry.role}</p>}
          {meta.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
      <p className="lead r" style={at(i++)}>
        {entry.lead}
      </p>
      {entry.points && (
        <ul className="points">
          {entry.points.map((p) => (
            <li key={p} className="r" style={at(i++)}>
              {p}
            </li>
          ))}
        </ul>
      )}
      {entry.id === 'music' && <Music i={i++} />}
      {entry.id === 'contact' && <Contact i={i++} />}
      {(entry.study || entry.links) && (
        <p className="links r" style={at(i++)}>
          {entry.study && (
            <a className="study" href={entry.path + STUDY}>
              View case study <span aria-hidden="true">↗</span>
            </a>
          )}
          {entry.links?.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" data-preview={l.preview}>
              {l.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
        </p>
      )}
      {entry.tech && <TechList uses={entry.tech} className="tech-list r" />}
      {entry.id === 'contact' && <Credits i={i++} />}
      <p className="sr-only">Artwork: {entry.art}</p>
    </div>
  );
}

function Credits({ i }: { i: number }) {
  return (
    <details className="fold credits r" style={at(i)}>
      <summary>Credits</summary>
      <dl data-scroll>
        {CREDITS.map((c) => (
          <div key={c.what}>
            <dt>{c.what}</dt>
            {c.who.map((w) => (
              <dd key={w.name}>
                {w.href ? (
                  <a href={w.href} target="_blank" rel="noopener noreferrer">
                    {w.name}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  w.name
                )}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </details>
  );
}

function Contact({ i }: { i: number }) {
  const email = SOCIALS.find((s) => s.key === 'email')!;
  return (
    <ul className="contact r" style={at(i)}>
      <li>
        <a className="contact-email" href={email.href}>
          {email.href.replace('mailto:', '')}
        </a>
      </li>
      {SOCIALS.filter((s) => s.key !== 'email').map((s) => (
        <li key={s.key}>
          <a href={s.href} target="_blank" rel="noopener noreferrer">
            {s.label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
