import type { CSSProperties, ReactNode } from 'react';
import { memo, useEffect, useRef, useState } from 'react';
import { ENTRIES, SECTIONS, SECTION_OF, studyOf, type Entry } from '@/content/stops';
import { SOCIALS } from '@/content/site';
import { TechList } from '@/content/tech';
import { Captions, Interests } from './Interests';

/**
 * The words. Every entry has its article: on the left what it was, on the
 * right what John did, and the exhibition between them. On a narrow screen
 * they follow one another under the picture. The drive brings the right one in
 * (sync.ts). The server renders the entry that was asked for; the others join
 * once the page is running.
 */
export function Panels({ current, all, ...choice }: { current: number; all: boolean } & Choice) {
  return (
    <>
      {ENTRIES.map((e, i) => (all || i === current ? <Words key={e.id} entry={e} i={i} here={i === current} {...(e.choices ? choice : {})} /> : null))}
    </>
  );
}

/** the way an artwork with several is looked at, and another one */
interface Choice {
  chosen?: string;
  choose?: (id: string) => void;
}

const Words = memo(function Words({ entry: e, i, here, ...choice }: { entry: Entry; i: number; here: boolean } & Choice) {
  return (
    <article className="panel" data-at={i} data-id={e.id} data-theme={e.theme} data-current={here ? '' : undefined} inert={!here} aria-labelledby={`t-${e.id}`}>
      <Scroll>
        <div className="col-left">
          <Scroll>
            <Left entry={e} {...choice} />
          </Scroll>
        </div>
        <div className="col-right">
          <Scroll>
            <Right entry={e} />
          </Scroll>
        </div>
      </Scroll>
    </article>
  );
});

/**
 * Words scroll when they don't fit: each column by itself in a low window, all
 * of them together on a phone. While they overflow, the area is a tab stop of
 * its own, so a keyboard can reach it and scroll it with the arrow keys, which
 * then turn the page once the words run out.
 */
function Scroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState<boolean | null>(null);
  useEffect(() => {
    const words = ref.current?.firstElementChild as HTMLElement | undefined;
    const room = ref.current?.parentElement;
    if (!words || !room) return;
    // their own height: what the browser would scroll also counts how far the lines are away while they move
    const check = () => setFits(words.offsetHeight <= room.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(words);
    ro.observe(room);
    check();
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="scroll" data-scroll data-fits={fits ? '' : undefined} data-overflows={fits === false ? '' : undefined} tabIndex={fits === false ? 0 : undefined}>
      <div>{children}</div>
    </div>
  );
}

/** the order a line comes in */
const at = (i: number) => ({ '--i': i }) as CSSProperties;

/** *what stands between stars* is what matters most; and a line never ends in the middle of a word with a hyphen */
const set = (text: string) =>
  text.split(/\*([^*]+)\*/).map((part, i) => {
    const words = part.split(/(\w+(?:-\w+)+)/).map((w, k) =>
      k % 2 ? (
        <span key={k} className="nb">
          {w}
        </span>
      ) : (
        w
      ),
    );
    return i % 2 ? <b key={i}>{words}</b> : words;
  });

function Left({ entry: e, chosen, choose }: { entry: Entry } & Choice) {
  const home = e.path === '/';
  let i = 0;
  return (
    <>
      {e.award && (
        <p className="award r" style={at(i++)}>
          {e.award}
        </p>
      )}
      <h1 id={`t-${e.id}`} className={home ? 'display r' : 'title r'} style={at(i++)}>
        {home && <span className="sr-only">{e.name}. </span>}
        {e.title}
      </h1>
      {(e.role || e.period) && (
        <div className="meta r" style={at(i++)}>
          {e.role && <p className="role">{e.role}</p>}
          {e.period && <p className="fact">{e.period}</p>}
          {e.place?.map((p) => (
            <p key={p} className="fact">
              {p}
            </p>
          ))}
        </div>
      )}
      {e.lead && (
        <p className="lead r" style={at(i++)}>
          {set(e.lead)}
        </p>
      )}
      {home && (
        <>
          <p className="fact r" style={at(i++)}>
            {e.place![0]}
          </p>
          <p className="r" style={at(i++)}>
            <a className="cta" href={ENTRIES[1].path}>
              Explore my work <span aria-hidden="true">↓</span>
            </a>
          </p>
        </>
      )}
      {e.choices && (
        <div className="choices r" role="group" aria-label={e.choices.label} style={at(i++)}>
          {e.choices.of.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === (chosen ?? e.choices!.of[0].id)} onClick={() => choose?.(c.id)}>
              {c.door && <i style={{ background: c.door }} aria-hidden="true" />}
              {c.name}
            </button>
          ))}
        </div>
      )}
      {e.choices?.note && (
        <p className="note r" style={at(i++)}>
          {e.choices.note}
        </p>
      )}
      {e.interests && <Interests of={e.interests} i={i++} />}
      {e.id === 'contact' && <Contact i={i++} />}
      <Together entry={e} i={i++} />
      <p className="sr-only">Artwork: {e.art}</p>
    </>
  );
}

/** '2023–2024': the words above the list have the months */
const years = (period = '') => [...new Set(period.match(/\d{4}/g))].join('–');

/** the entries that share a section, for whoever is at one of them */
function Together({ entry, i }: { entry: Entry; i: number }) {
  const { label, entries } = SECTIONS[SECTION_OF[ENTRIES.indexOf(entry)]];
  if (entries.length < 2) return null;
  return (
    <nav className="together r" aria-label={label} style={at(i)}>
      <p className="head">{label}</p>
      <ul>
        {entries.map((e) => (
          <li key={e.id}>
            <a href={e.path} aria-current={e === entry ? 'page' : undefined}>
              <strong>{e.name}</strong>
              <span>{years(e.period)}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Right({ entry: e }: { entry: Entry }) {
  let i = 2;
  return (
    <>
      {e.path === '/' && <Best i={i++} />}
      {e.interests && <Captions of={e.interests} i={i++} />}
      {e.built && (
        <section aria-label={e.built.head}>
          <h2 className="head r" style={at(i++)}>
            {e.built.head}
          </h2>
          <ul className="points">
            {e.built.points.map((p) => (
              <li key={p} className="r" style={at(i++)}>
                {set(p)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {((e.study && !e.study.at) || e.links) && (
        <p className="links r" style={at(i++)}>
          {e.study && (
            <a className="study" href={studyOf(e)}>
              View case study <span aria-hidden="true">↗</span>
            </a>
          )}
          {e.links && (
            /* beside the button if there is room for all of them, or together on a line of their own */
            <span>
              {e.links.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" data-preview={l.preview}>
                  {l.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
            </span>
          )}
        </p>
      )}
      {e.tech && <TechList ids={e.tech} className="tech-list r" />}
    </>
  );
}

/** the homepage's right side: the strongest things there are to say, each with the way to it */
const BEST: [id: string, what: string][] = [
  ['karbon', 'Improved AI answer accuracy from *60% to 85%*.'],
  ['kal', 'Built live dashboards for *200+* factory workers.'],
  ['chromaticity', 'Won *3rd place* in Interactive & Entertainment Game Design at DandyHacks.'],
];

function Best({ i }: { i: number }) {
  return (
    <section aria-label="Highlights">
      <h2 className="head r" style={at(i)}>
        Highlights
      </h2>
      <ul className="best-of">
        {BEST.map(([id, what], k) => {
          const e = ENTRIES.find((o) => o.id === id)!;
          return (
            <li key={id} className="r" style={at(i + 1 + k)}>
              <a href={e.path}>
                <strong>{e.name}</strong>
                <span>{set(what)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Contact({ i }: { i: number }) {
  return (
    <ul className="contact r" style={at(i)}>
      {SOCIALS.map((s) => (
        <li key={s.key}>
          <a href={s.href} className={s.key === 'email' ? 'contact-email' : undefined} data-preview={s.key} {...(s.key === 'email' ? { 'aria-haspopup': 'dialog' as const } : { target: '_blank', rel: 'noopener noreferrer' })}>
            {s.key === 'email' ? s.href.replace('mailto:', '') : s.label}
            {s.key !== 'email' && <span className="sr-only"> (opens in a new tab)</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}
