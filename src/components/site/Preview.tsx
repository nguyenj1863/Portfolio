'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { still } from '@/components/study/hooks';
import { previewOf, type Preview as Card, type Repo } from '@/content/previews';
import type { Theme } from '@/content/stops';
import { analytics } from '@/lib/analytics/clarity';
import { Spring } from '@/lib/motion/spring';
import { onTick } from '@/lib/motion/ticker';
import { viewSize } from '@/lib/view';
import { CARDS } from './Cards';
import { Postcard } from './Postcard';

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
const ROW = '.links, .study-links, .contact, .receipt';
/** pressed, these turn the postcard over: the visitor chooses what to write with. (Without this script they are ordinary links.) */
const MAIL = 'a[href^="mailto:"]';
/** what it covers only if there is no other place: the words, and (less so) the ways to other pages */
const WORDS = '.panel[data-current] .r, .study-view:not([inert]) .study-page :is(h1, h2, h3, p, dt, dd, li, summary)';
const WAYS = '.topbar a, .topbar button, .timeline li, .study-next, .study-bar';

interface Shown {
  card: Card;
  link: HTMLElement;
  /** a key led here, not the pointer */
  keyed: boolean;
  /** its place is by the link and not by the pointer: that is somewhere else, or there is none */
  fixed: boolean;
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

/** under its link, or beside or over it, whichever covers the least of what is there to read; of equal places the first */
type Side = 'below' | 'left' | 'right' | 'above';
const SIDES: Side[] = ['below', 'left', 'right', 'above'];
/** the receipt has its button and its arrows on the right */
const BY_RECEIPT: Side[] = ['right', 'left', 'below', 'above'];

/** where that is, and always inside the window */
function spot(side: Side, link: DOMRect, row: DOMRect, w: number, h: number, px: number): [x: number, y: number] {
  const x = side === 'left' ? row.left - GAP - w : side === 'right' ? row.right + GAP : px - w / 2;
  const y = side === 'below' ? row.bottom + GAP : side === 'above' ? row.top - GAP - h : (link.top + link.bottom - h) / 2;
  return [clamp(x, EDGE, viewSize().w - EDGE - w), clamp(y, EDGE, viewSize().h - EDGE - h)];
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
  (around.matches('.receipt') ? BY_RECEIPT : SIDES).forEach((side, i) => {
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
 * The postcard does more. Pressing any link to the address, or the card
 * itself, turns it over, and then the visitor has it in hand: it stays where it
 * is until it is turned back or put away, by Escape or a press beside it.
 *
 * One that hangs from the bar at the top has the right column's place, like
 * the menus there: the words step back for as long as it is up.
 */
export function Preview({ where, photo, say }: { where: string; photo: boolean; say: (text: string) => void }) {
  const [at, setAt] = useState<Shown | null>(null);
  const [out, setOut] = useState(false);
  const [turned, setTurned] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const up = useRef<Shown | null>(null);
  up.current = out ? null : at;
  /** the postcard is in the visitor's hand */
  const kept = useRef(false);
  kept.current = turned && !!up.current;
  const pointer = useRef({ x: 0, y: 0 });
  /** the pointer is on the card itself */
  const held = useRef(false);
  const [m] = useState(() => ({ x: new Spring(0, { frequency: 3.4, damping: 1 }), y: new Spring(0, { frequency: 3.4, damping: 1 }) }));

  const away = useCallback(() => {
    held.current = false;
    if (!up.current) return;
    // what had the focus on the card gives it back to the link
    if (box.current?.contains(document.activeElement)) up.current.link.focus({ preventScroll: true });
    setOut(true);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** the link in question, one whose preview has had its turn, and when the last card went */
    let on: HTMLElement | null = null;
    let spent: HTMLElement | null = null;
    let gone = -Infinity;
    /** a link that has come to lie under a pointer at rest, as when what was over it has closed: nobody pointed at it yet */
    let under: HTMLElement | null = null;
    /** a finger was the last to press, and the press put the postcard away and nothing else */
    let finger = false;
    let spentPress = false;

    const hide = () => {
      clearTimeout(timer);
      if (kept.current) spent = up.current!.link;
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
              setTurned(false);
              setAt({ card, link, keyed, fixed: keyed, calm: still(), theme: card.theme ?? opposite(link), host: hostOf(link) });
            },
            () => {},
          ),
        up.current || performance.now() - gone < 350 ? NEXT : WAIT,
      );
    };

    /** any link to the address: the postcard, with its back up */
    const write = (link: HTMLElement, keyed: boolean) => {
      clearTimeout(timer);
      under = null;
      // pressed again: back it goes
      if (kept.current && up.current?.link === link) return setTurned(false);
      on = link;
      if (up.current?.link !== link || keyed) {
        const card = previewOf('email')!;
        setOut(false);
        setAt({ card, link, keyed, fixed: keyed || finger, calm: still(), theme: card.theme!, host: null });
      }
      setTurned(true);
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rests = pointer.current.x === e.clientX && pointer.current.y === e.clientY;
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
      const t = e.target as Element;
      under = null;
      held.current = !!box.current?.contains(t);
      if (held.current || kept.current) return clearTimeout(timer);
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
    const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      finger = e.pointerType === 'touch';
      spentPress = false;
      if (box.current?.contains(t) || (plain(e) && t.closest?.(MAIL))) return;
      const was = kept.current;
      spent = on;
      under = null;
      hide();
      // beside the postcard, on the stage or by the receipt: that was meant for the card alone
      if (was && t.matches?.('canvas, .receipt-view, .receipt-page')) {
        spentPress = true;
        e.stopPropagation();
      }
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element;
      if (spentPress) {
        spentPress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (box.current?.contains(t)) return;
      const mail = plain(e) && t.closest?.<HTMLElement>(MAIL);
      if (mail) {
        e.preventDefault();
        // (a click made by a key has no detail)
        return write(mail, e.detail === 0);
      }
      const link = t.closest?.<HTMLElement>('a[data-preview]');
      if (!link) return;
      spent = link;
      hide();
    };
    const onLeave = () => {
      if (!kept.current) hide();
    };
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Element;
      if (box.current?.contains(t)) return;
      if (kept.current) {
        if (t === up.current!.link) return;
        // the keyboard has gone on to something else
        hide();
      }
      const link = t.closest?.<HTMLElement>('a[data-preview]') ?? null;
      if (link !== spent) spent = null;
      if (link && !spent && link.matches(':focus-visible')) want(link, true);
      else if (up.current?.keyed) hide();
    };
    const onBlur = () => {
      if (!kept.current && (up.current?.keyed || !up.current)) hide();
    };
    /** Tab goes from the link to the back of the postcard, through it, and on to what follows the link */
    const onTab = (e: KeyboardEvent) => {
      const { link } = up.current!;
      const all = [...box.current!.querySelectorAll<HTMLElement>('.mail-back :is(a, button)')];
      const now = document.activeElement as HTMLElement;
      const i = all.indexOf(now);
      const to = e.shiftKey ? (i === 0 || now === box.current ? link : null) : now === link ? all[0] : null;
      if (now !== link && !box.current!.contains(now)) return;
      // (nobody else needs to know: the receipt keeps the keyboard to itself as well)
      e.stopPropagation();
      if (to) {
        e.preventDefault();
        to.focus();
      } else if (!e.shiftKey && i === all.length - 1) link.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && kept.current) return onTab(e);
      if (e.key !== 'Escape' || !up.current) return;
      // reached by key, or in hand: this Escape is for the card; with the pointer it also does what it always does
      if (up.current.keyed || kept.current) {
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
      setTurned(false);
    }, LEAVE);
    return () => clearTimeout(t);
  }, [out]);

  // in hand, the card is something of its own: it has the focus, and its link says that it is open
  useEffect(() => {
    if (!at || !turned || out) return;
    analytics.track('email_postcard_opened');
    const { link } = at;
    link.setAttribute('aria-expanded', 'true');
    (at.keyed ? box.current?.querySelector<HTMLElement>('.mail-way') : box.current)?.focus({ preventScroll: true });
    return () => link.setAttribute('aria-expanded', 'false');
  }, [at, turned, out]);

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
    /** where it wants to be: it stays put once the link is no longer under the pointer, and once it is in hand */
    const aim = () => {
      if (kept.current && side) {
        // (the window may have become smaller)
        m.x.target = clamp(m.x.target, EDGE, Math.max(EDGE, viewSize().w - EDGE - w));
        m.y.target = clamp(m.y.target, EDGE, Math.max(EDGE, viewSize().h - EDGE - h));
        return;
      }
      const r = at.link.getBoundingClientRect();
      const { x, y } = pointer.current;
      if (held.current || (!at.fixed && (x < r.left - 6 || x > r.right + 6 || y < r.top - 6 || y > r.bottom + 6))) return;
      const px = at.fixed || at.calm ? r.left + Math.min(r.width, w) / 2 : x;
      side ??= freeSide(at.link, w, h, px);
      [m.x.target, m.y.target] = spot(side, r, row.getBoundingClientRect(), w, h, px);
    };
    /** at rest it lies on whole pixels of the screen, so that its print is sharp */
    const px = (s: Spring) => (s.settled ? Math.round(s.target * devicePixelRatio) / devicePixelRatio : s.value).toFixed(2);
    const draw = () => {
      el.style.transform = `translate3d(${px(m.x)}px, ${px(m.y)}px, 0)`;
    };
    aim();
    if (!was.current || at.calm) {
      m.x.snap(m.x.target);
      m.y.snap(m.y.target);
    }
    was.current = true;
    draw();
    return onTick((dt) => {
      // what it belongs to is gone, as when the receipt is put back
      if (!at.link.isConnected) return away();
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
  }, [at, m, away]);

  if (!at) return null;
  const { card } = at;
  const mail = card.card === 'email';
  const Drawn = card.card && card.card !== 'email' && CARDS[card.card];
  return (
    /* a copy of what the link leads to: everything in it can be read on the page or behind the link. (The back of the postcard can't) */
    <div
      ref={box}
      className="pv"
      data-theme={at.theme}
      data-kind={card.card ?? (card.repo ? 'repo' : 'shot')}
      data-out={out ? '' : undefined}
      data-overlay=""
      {...(turned ? { role: 'dialog', 'aria-label': 'Email John', tabIndex: -1 } : { 'aria-hidden': true })}
      onClick={() => {
        if (mail) {
          // (what is pressed on its back is for that alone)
          if (!turned) setTurned(true);
          return;
        }
        at.link.click();
        away();
      }}
    >
      {card.repo && <RepoCard repo={card.repo} />}
      {mail && (
        <Postcard
          turned={turned}
          calm={at.calm}
          say={say}
          back={() => {
            at.link.focus({ preventScroll: true });
            setTurned(false);
          }}
        />
      )}
      {Drawn && <Drawn photo={photo} />}
      {card.shot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.shot.src} width={card.shot.w} height={card.shot.h} alt="" decoding="sync" />
      )}
      {card.then && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pv-then" src={card.then.src} width={card.then.w} height={card.then.h} alt="" decoding="sync" />
      )}
      {(card.lines || at.host) && !mail && (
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
