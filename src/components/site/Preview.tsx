'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { still } from '@/components/study/hooks';
import { previewOf, type Preview as Card, type Repo, type Shot } from '@/content/previews';
import type { Theme } from '@/content/stops';
import { Spring } from '@/lib/motion/spring';
import { onTick } from '@/lib/motion/ticker';

/** how long the pointer rests on a link before its preview comes up, and on the next one while one is up (ms) */
const WAIT = 170;
const NEXT = 45;
/** how long it stays without the pointer: enough to move onto it */
const LINGER = 150;
/** what it takes to leave (.pv in globals.css agrees) */
const LEAVE = 150;
/** between it and the link, and between it and the window's edge */
const GAP = 12;
const EDGE = 12;
/** at rest it leans a little */
const LEAN = -1.4;

interface Shown {
  card: Card;
  link: HTMLElement;
  /** a list it stands next to, so the list stays readable */
  beside: Element | null;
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
  return url.origin === location.origin ? null : url.hostname.replace(/^(www|open)\./, '');
};

/** the ground a card without its own stands on: the opposite of what is behind the link */
const opposite = (link: HTMLElement): Theme => (link.closest<HTMLElement>('[data-theme]')?.dataset.theme === 'light' ? 'dark' : 'light');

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
 * beside any `a[data-preview]` the pointer rests on, hangs loosely from the
 * pointer without ever covering the link, and swings a little when it is
 * moved. Tab brings it up in place. Escape, a press or leaving the link puts
 * it away. Touch goes straight to the link.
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
  const [m] = useState(() => ({
    x: new Spring(0, { frequency: 3.6, damping: 0.82 }),
    y: new Spring(0, { frequency: 3.6, damping: 0.82 }),
    size: new Spring(1, { frequency: 4.4, damping: 0.62 }),
    lean: new Spring(LEAN, { frequency: 2.3, damping: 0.34 }),
    yaw: new Spring(0, { frequency: 2.6, damping: 0.5 }),
  }));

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
      const there = Promise.all((card.shots ?? []).map((s) => picture(s.src)));
      timer = setTimeout(
        () =>
          there.then(
            () => {
              if (on !== link || !link.isConnected) return;
              setOut(false);
              setAt({ card, link, keyed, calm: still(), beside: link.closest('[data-beside]'), theme: card.theme ?? opposite(link), host: hostOf(link) });
            },
            () => {},
          ),
        up.current || performance.now() - gone < 350 ? NEXT : WAIT,
      );
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
      const t = e.target as Element;
      held.current = !!box.current?.contains(t);
      if (held.current) return clearTimeout(timer);
      const link = t.closest?.<HTMLElement>('a[data-preview]') ?? null;
      if (link !== spent) spent = null;
      if (link && !spent) want(link, false);
      else if (on && !up.current?.keyed) {
        clearTimeout(timer);
        timer = setTimeout(hide, up.current ? LINGER : 0);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
    };
    const onDown = (e: PointerEvent) => {
      if (box.current?.contains(e.target as Node)) return;
      spent = on;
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

  const was = useRef(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!at || !el) {
      was.current = false;
      return;
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    // beside a list there is room to leave the bars at the top and the foot readable
    const css = getComputedStyle(document.documentElement);
    const bars = { top: parseFloat(css.getPropertyValue('--top-h')) + 6, foot: parseFloat(css.getPropertyValue('--nav-h')) + 6 };
    /** which way is away from the link, and how much of the card swings toward it */
    let dx = 0;
    let dy = 0;
    const reach = Math.PI / 180;
    /** where it wants to be: it stays put once the link is no longer under the pointer */
    const aim = () => {
      const r = at.link.getBoundingClientRect();
      const { x, y } = pointer.current;
      if (!at.keyed && !held.current && (x < r.left - 6 || x > r.right + 6 || y < r.top - 6 || y > r.bottom + 6)) return;
      const follow = !at.keyed && !at.calm;
      const px = follow ? x : r.left + Math.min(r.width, w) / 2;
      const py = follow ? y : (r.top + r.bottom) / 2;
      if (held.current) return;
      const c = at.beside?.getBoundingClientRect();
      const right = !!c && innerWidth - c.right >= w + GAP + EDGE;
      if (c && (right || c.left >= w + GAP + EDGE)) {
        m.x.target = right ? c.right + GAP : c.left - GAP - w;
        m.y.target = clamp(py - h / 2, bars.top, Math.max(bars.top, innerHeight - bars.foot - h));
        dx = (right ? 1 : -1) * h * 0.5;
        dy = 0;
        el.style.transformOrigin = right ? '0% 50%' : '100% 50%';
      } else {
        const above = r.top - GAP - h >= EDGE || r.top > innerHeight - r.bottom;
        m.x.target = clamp(px - w / 2, EDGE, innerWidth - EDGE - w);
        m.y.target = above ? Math.max(EDGE, r.top - GAP - h) : r.bottom + GAP;
        dx = 0;
        dy = (above ? -1 : 1) * w * 0.5;
        el.style.transformOrigin = above ? '50% 100%' : '50% 0%';
      }
    };
    const draw = () => {
      // a corner that swings toward the link lifts the whole card off it
      const lift = at.calm ? 0 : Math.abs(Math.sin(m.lean.value * reach));
      const x = (m.x.value + dx * lift).toFixed(1);
      const y = (m.y.value + dy * lift).toFixed(1);
      el.style.transform = at.calm
        ? `translate3d(${x}px, ${y}px, 0)`
        : `translate3d(${x}px, ${y}px, 0) perspective(900px) rotateY(${m.yaw.value.toFixed(2)}deg) rotateZ(${m.lean.value.toFixed(2)}deg) scale(${m.size.value.toFixed(4)})`;
    };
    const { x, y } = pointer.current;
    aim();
    const fresh = !was.current;
    was.current = true;
    if (fresh || at.calm) {
      m.x.snap(m.x.target);
      m.y.snap(m.y.target);
      if (!at.calm) {
        const r = at.link.getBoundingClientRect();
        // it swings in from the side the pointer came to the link by
        const side = x > r.left + r.width / 2 || at.keyed ? 1 : -1;
        m.y.velocity = m.y.target > y ? -90 : 90;
        m.size.snap(0.86);
        m.size.target = 1;
        m.lean.snap(LEAN + 6 * side);
        m.lean.target = LEAN;
        m.yaw.snap(-14 * side);
        m.yaw.target = 0;
      }
    } else {
      // the next one takes its place: a knock, as if flipped to
      m.size.snap(0.965);
      m.size.target = 1;
      m.lean.kick(26);
    }
    draw();
    return onTick((dt) => {
      aim();
      if (at.calm) {
        m.x.snap(m.x.target);
        m.y.snap(m.y.target);
      } else {
        m.x.step(dt);
        m.y.step(dt);
        m.size.step(dt);
        // moving it swings it, like a sign on a string
        m.lean.target = LEAN + clamp(m.x.velocity * 0.008 + (at.beside ? m.y.velocity * 0.006 : 0), -9, 9);
        m.lean.step(dt);
        m.yaw.target = clamp(m.x.velocity * 0.018, -16, 16);
        m.yaw.step(dt);
      }
      draw();
    }, 50);
  }, [at, m]);

  if (!at) return null;
  const { card } = at;
  return (
    /* a copy of what the link leads to: everything in it can be read on the page or behind the link */
    /* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */
    <div
      ref={box}
      className="pv"
      data-theme={at.theme}
      data-kind={card.repo ? 'repo' : card.cover ? 'cover' : (card.shots?.length ?? 0) > 1 ? 'several' : 'shot'}
      data-out={out ? '' : undefined}
      data-overlay=""
      aria-hidden="true"
      onClick={() => {
        at.link.click();
        away();
      }}
    >
      {card.repo && <RepoCard repo={card.repo} />}
      {card.shots && (
        <div className="pv-shots">
          {card.shots.map((s) => (
            <Picture key={s.src} shot={s} moving={!at.calm} />
          ))}
        </div>
      )}
      {!card.cover && (card.lines || at.host) && (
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

function Picture({ shot, moving }: { shot: Shot; moving: boolean }) {
  const size = { width: shot.w, height: shot.h };
  return (
    <div className="pv-shot">
      {shot.clip && moving ? (
        <video {...size} src={shot.clip} poster={shot.src} muted loop autoPlay playsInline tabIndex={-1} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img {...size} src={shot.src} alt="" decoding="sync" />
      )}
      {shot.name && <span>{shot.name}</span>}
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
