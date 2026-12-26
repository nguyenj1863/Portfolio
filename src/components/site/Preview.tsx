'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { still } from '@/components/study/hooks';
import { previewOf, type Preview as Card, type Repo } from '@/content/previews';
import type { Theme } from '@/content/stops';
import { Spring } from '@/lib/motion/spring';
import { onTick } from '@/lib/motion/ticker';
import { CARDS } from './Cards';

/** how long the pointer rests on a link before its preview comes up, and on the next one while one is up (ms) */
const WAIT = 80;
const NEXT = 20;
/** how long it stays without the pointer: enough to move onto it */
const LINGER = 150;
/** what it takes to leave (.pv in globals.css agrees) */
const LEAVE = 150;
/** between it and the link, and between it and the window's edge */
const GAP = 12;
const EDGE = 12;
/** links that stand together: the card of one doesn't lie on the others */
const ROW = '.links, .study-links, .contact';
/** what it covers only if there is no other place: the words, and (less so) the ways to other pages */
const WORDS = '.panel[data-current] .r, .study-view:not([inert]) .study-page :is(h1, h2, h3, p, dt, dd, li, summary)';
const WAYS = '.topbar a, .topbar button, .timeline li, .study-next, .study-bar';

interface Shown {
  card: Card;
  link: HTMLElement;
  /** a key led here, not the pointer */
  keyed: boolean;
  /** less motion was asked for, or the site is paused: it appears in place */
  calm: boolean;
  theme: Theme;
  /** where the link leads, if that is off the site */
  host: string | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const hostOf = (link: HTMLElement) => {
  const url = new URL((link as HTMLAnchorElement).href, location.href);
  return url.protocol === 'mailto:' || url.origin === location.origin ? null : url.hostname.replace(/^(www|open)\./, '');
};

/** the ground a card without its own stands on: the opposite of what is behind the link */
const opposite = (link: HTMLElement): Theme => (link.closest<HTMLElement>('[data-theme]')?.dataset.theme === 'light' ? 'dark' : 'light');

/** under its link, or beside or over it, whichever covers the least of what is there to read */
const SIDES = ['below', 'left', 'right', 'above'] as const;
type Side = (typeof SIDES)[number];

/** where that is, and always inside the window */
function spot(side: Side, link: DOMRect, row: DOMRect, w: number, h: number, px: number): [x: number, y: number] {
  const x = side === 'left' ? row.left - GAP - w : side === 'right' ? row.right + GAP : px - w / 2;
  const y = side === 'below' ? row.bottom + GAP : side === 'above' ? row.top - GAP - h : (link.top + link.bottom - h) / 2;
  return [clamp(x, EDGE, innerWidth - EDGE - w), clamp(y, EDGE, innerHeight - EDGE - h)];
}

function freeSide(el: HTMLElement, w: number, h: number, px: number): Side {
  // (the right column steps back for what hangs from the bar)
  if (el.closest('.topbar')) return 'below';
  const link = el.getBoundingClientRect();
  const around = el.closest(ROW) ?? el;
  const row = around.getBoundingClientRect();
  const rects = (sel: string) => [...document.querySelectorAll(sel)].filter((o) => !around.contains(o) && !o.contains(around) && !o.closest('[inert]')).map((o) => o.getBoundingClientRect());
  const [words, ways] = [rects(WORDS), rects(WAYS)];
  let best: Side = 'below';
  let least = Infinity;
  SIDES.forEach((side, i) => {
    const [x, y] = spot(side, link, row, w, h, px);
    const on = (r: DOMRect) => Math.max(0, Math.min(r.right, x + w) - Math.max(r.left, x)) * Math.max(0, Math.min(r.bottom, y + h) - Math.max(r.top, y));
    const covered = on(row) * 4 + words.reduce((s, r) => s + on(r), 0) + ways.reduce((s, r) => s + on(r), 0) * 0.35 + i * 900;
    if (covered < least) {
      best = side;
      least = covered;
    }
  });
  return best;
}

const seen = new Map<string, Promise<void>>();
/** a picture that is there and ready to draw */
function picture(src: string) {
  let p = seen.get(src);
  if (!p) {
    const img = new Image();
    img.src = src;
    p = img.decode();
    p.catch(() => seen.delete(src));
    seen.set(src, p);
  }
  return p;
}

/**
 * One card for the whole site that shows what is behind a link. It comes up
 * beside any `a[data-preview]` the pointer rests on, never over the link
 * itself, and moves along with the pointer. Tab brings it up in place. Escape,
 * a press or leaving the link puts it away. Touch goes straight to the link.
 *
 * One that hangs from the bar at the top has the right column's place, like
 * the menus there: the words step back for as long as it is up.
 */
export function Preview({ where }: { where: string }) {
  const [at, setAt] = useState<Shown | null>(null);
  const [out, setOut] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const up = useRef<Shown | null>(null);
  up.current = out ? null : at;
  const pointer = useRef({ x: 0, y: 0 });
  /** the pointer is on the card itself */
  const held = useRef(false);
  const [m] = useState(() => ({ x: new Spring(0, { frequency: 3.4, damping: 1 }), y: new Spring(0, { frequency: 3.4, damping: 1 }) }));

  const away = useCallback(() => {
    held.current = false;
    if (up.current) setOut(true);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** the link in question, one whose preview has had its turn, and when the last card went */
    let on: HTMLElement | null = null;
    let spent: HTMLElement | null = null;
    let gone = -Infinity;
    /** a link that has come to lie under a pointer at rest, as when what was over it has closed: nobody pointed at it yet */
    let under: HTMLElement | null = null;

    const hide = () => {
      clearTimeout(timer);
      on = null;
      if (up.current) gone = performance.now();
      away();
    };
    const want = (link: HTMLElement, keyed: boolean) => {
      clearTimeout(timer);
      if (link === on && up.current?.link === link) return;
      on = link;
      const card = previewOf(link.dataset.preview ?? '');
      if (!card) return hide();
      const src = card.shot?.src ?? card.picture;
      const there = Promise.all([src, card.then?.src].flatMap((s) => (s ? [picture(s)] : [])));
      timer = setTimeout(
        () =>
          there.then(
            () => {
              if (on !== link || !link.isConnected) return;
              setOut(false);
              setAt({ card, link, keyed, calm: still(), theme: card.theme ?? opposite(link), host: hostOf(link) });
            },
            () => {},
          ),
        up.current || performance.now() - gone < 350 ? NEXT : WAIT,
      );
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rests = pointer.current.x === e.clientX && pointer.current.y === e.clientY;
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
      const t = e.target as Element;
      under = null;
      held.current = !!box.current?.contains(t);
      if (held.current) return clearTimeout(timer);
      const link = t.closest?.<HTMLElement>('a[data-preview]') ?? null;
      if (link !== spent) spent = null;
      if (link && !spent && rests && !up.current) under = link;
      else if (link && !spent) want(link, false);
      else if (on && !up.current?.keyed) {
        clearTimeout(timer);
        timer = setTimeout(hide, up.current ? LINGER : 0);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (under && Math.abs(e.clientX - pointer.current.x) + Math.abs(e.clientY - pointer.current.y) > 0) {
        want(under, false);
        under = null;
      }
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
    };
    const onDown = (e: PointerEvent) => {
      if (box.current?.contains(e.target as Node)) return;
      spent = on;
      under = null;
      hide();
    };
    // a click made by a key
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.<HTMLElement>('a[data-preview]');
      if (!link) return;
      spent = link;
      hide();
    };
    const onLeave = () => hide();
    const onFocus = (e: FocusEvent) => {
      const link = (e.target as Element).closest?.<HTMLElement>('a[data-preview]');
      if (link?.matches(':focus-visible')) want(link, true);
      else if (up.current?.keyed) hide();
    };
    const onBlur = () => {
      if (up.current?.keyed || !up.current) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !up.current) return;
      // reached by key: this Escape is for the preview; with the pointer it also does what it always does
      if (up.current.keyed) {
        e.preventDefault();
        e.stopPropagation();
      }
      spent = on;
      hide();
    };

    const root = document.documentElement;
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onClick, true);
    root.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('click', onClick, true);
      root.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [away]);

  // the visitor has gone somewhere else
  useEffect(() => away(), [where, away]);

  useEffect(() => {
    if (!out) return;
    const t = setTimeout(() => {
      setAt(null);
      setOut(false);
    }, LEAVE);
    return () => clearTimeout(t);
  }, [out]);

  // (the menus of the same bar do this as well)
  const top = !!at && !out && !!at.link.closest('.topbar');
  useEffect(() => {
    if (!top) return;
    const html = document.documentElement;
    html.dataset.card = '';
    return () => void delete html.dataset.card;
  }, [top]);

  const was = useRef(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!at || !el) {
      was.current = false;
      return;
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const row = at.link.closest(ROW) ?? at.link;
    let side: Side | null = null;
    /** where it wants to be: it stays put once the link is no longer under the pointer */
    const aim = () => {
      const r = at.link.getBoundingClientRect();
      const { x, y } = pointer.current;
      if (held.current || (!at.keyed && (x < r.left - 6 || x > r.right + 6 || y < r.top - 6 || y > r.bottom + 6))) return;
      const px = at.keyed || at.calm ? r.left + Math.min(r.width, w) / 2 : x;
      side ??= freeSide(at.link, w, h, px);
      [m.x.target, m.y.target] = spot(side, r, row.getBoundingClientRect(), w, h, px);
    };
    const draw = () => {
      el.style.transform = `translate3d(${m.x.value.toFixed(1)}px, ${m.y.value.toFixed(1)}px, 0)`;
    };
    aim();
    if (!was.current || at.calm) {
      m.x.snap(m.x.target);
      m.y.snap(m.y.target);
    }
    was.current = true;
    draw();
    return onTick((dt) => {
      aim();
      if (at.calm) {
        m.x.snap(m.x.target);
        m.y.snap(m.y.target);
      } else {
        m.x.step(dt);
        m.y.step(dt);
      }
      draw();
    }, 50);
  }, [at, m]);

  if (!at) return null;
  const { card } = at;
  const Drawn = card.card && CARDS[card.card];
  return (
    /* a copy of what the link leads to: everything in it can be read on the page or behind the link */
    <div
      ref={box}
      className="pv"
      data-theme={at.theme}
      data-kind={card.card ?? (card.repo ? 'repo' : 'shot')}
      data-out={out ? '' : undefined}
      data-overlay=""
      aria-hidden="true"
      onClick={() => {
        at.link.click();
        away();
      }}
    >
      {card.repo && <RepoCard repo={card.repo} />}
      {Drawn && <Drawn />}
      {card.shot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.shot.src} width={card.shot.w} height={card.shot.h} alt="" decoding="sync" />
      )}
      {card.then && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pv-then" src={card.then.src} width={card.then.w} height={card.then.h} alt="" decoding="sync" />
      )}
      {(card.lines || at.host) && card.card !== 'email' && (
        <p className="pv-text">
          {card.lines && <strong>{card.lines[0]}</strong>}
          {card.lines?.[1] && <span>{card.lines[1]}</span>}
          {at.host && (
            <span className="pv-host">
              {at.host} <span>↗</span>
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** a repository as it is: whose it is, its main folders, what it is written in */
function RepoCard({ repo }: { repo: Repo }) {
  return (
    <div className="pv-repo">
      <p>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 .7a7.4 7.4 0 0 0-2.34 14.42c.37.07.5-.16.5-.35l-.01-1.38c-2.06.45-2.5-.87-2.5-.87-.33-.86-.82-1.09-.82-1.09-.67-.46.05-.45.05-.45.75.05 1.14.77 1.14.77.66 1.13 1.73.8 2.15.61.07-.48.26-.8.47-.99-1.64-.18-3.37-.82-3.37-3.66 0-.8.29-1.47.76-1.98-.07-.19-.33-.94.08-1.96 0 0 .62-.2 2.03.76a7 7 0 0 1 3.7 0c1.41-.96 2.03-.76 2.03-.76.4 1.02.15 1.77.07 1.96.48.51.76 1.17.76 1.98 0 2.85-1.73 3.48-3.38 3.66.27.23.5.68.5 1.37l-.01 2.03c0 .2.13.43.51.35A7.4 7.4 0 0 0 8 .7Z" />
        </svg>
        {repo.owner} / <strong>{repo.name}</strong>
      </p>
      <ul>
        {repo.parts.map(([name, what]) => (
          <li key={name}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M1.5 3.6c0-.6.4-1 1-1h3.3l1.5 1.7h6.2c.6 0 1 .4 1 1v6.9c0 .6-.4 1-1 1h-11c-.6 0-1-.4-1-1Z" />
            </svg>
            <strong>{name}</strong>
            <span>{what}</span>
          </li>
        ))}
      </ul>
      <div className="pv-langs">
        {repo.langs.map(([l, n]) => (
          <span key={l} style={{ flexGrow: n }} />
        ))}
      </div>
      <p className="pv-key">
        {repo.langs.map(([l, n]) => (
          <span key={l}>
            <i /> {l} {n}%
          </span>
        ))}
      </p>
    </div>
  );
}
