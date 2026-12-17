'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useStudio } from './StudioProvider';
import type { ChapterId } from '@/lib/studio/chapters';
import { TRACKS } from '@/content/site';

/**
 * Native scroll drives the story. Whichever [data-chapter] element crosses
 * the middle of the viewport is the chapter on stage; the record's playhead
 * (--play, 0..1) follows continuous scroll progress through the tracks. No
 * scroll is hijacked: the director only listens, and the studio reacts.
 */

interface DirectorValue {
  chapter: ChapterId;
  track: number;
  paused: boolean;
  setPaused(p: boolean): void;
  goTrack(i: number): void;
  introPlaying: boolean;
}

const Ctx = createContext<DirectorValue>({
  chapter: 'home',
  track: 0,
  paused: false,
  setPaused: () => undefined,
  goTrack: () => undefined,
  introPlaying: false,
});
export const useDirector = () => useContext(Ctx);

export function Director({ children }: { children: ReactNode }) {
  const { studio } = useStudio();
  const pathname = usePathname();
  const isHome = pathname === '/';
  const [chapter, setChapter] = useState<ChapterId>('home');
  const [track, setTrack] = useState(0);
  const [paused, setPausedState] = useState(false);
  const [introPlaying, setIntroPlaying] = useState(false);
  const hashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstChapter = useRef<ChapterId | null>(null);

  // measure on scroll / resize
  useEffect(() => {
    if (!isHome) {
      document.documentElement.style.setProperty('--play', '0');
      return;
    }
    let raf = 0;
    let lastId: string | null = null;
    const measure = () => {
      raf = 0;
      const line = window.innerHeight * 0.5;
      let active: HTMLElement | null = null;
      document.querySelectorAll<HTMLElement>('[data-chapter]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top <= line && r.bottom > line) active = el;
      });
      let play = 0;
      let current = 0;
      document.querySelectorAll<HTMLElement>('[data-track]').forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const f = Math.max(0, Math.min(1, (line - r.top) / Math.max(1, r.height)));
        play += f;
        if (r.top <= line && r.bottom > line) current = i;
      });
      document.documentElement.style.setProperty('--play', (play / TRACKS.length).toFixed(4));
      setTrack(current);
      const el = active as HTMLElement | null;
      document.querySelectorAll<HTMLElement>('[data-chapter][data-active]').forEach((x) => {
        if (x !== el) delete x.dataset.active;
      });
      if (el) {
        el.dataset.active = '1';
        const id = el.dataset.chapter as ChapterId;
        if (firstChapter.current === null) firstChapter.current = id;
        setChapter(id);
        const anchor = el.id || el.closest('[data-track]')?.id || '';
        if (anchor !== lastId) {
          lastId = anchor;
          if (hashTimer.current) clearTimeout(hashTimer.current);
          hashTimer.current = setTimeout(() => {
            const want = anchor && anchor !== 'intro' ? `#${anchor}` : window.location.pathname;
            if (want !== window.location.hash && !(want === window.location.pathname && !window.location.hash))
              history.replaceState(history.state, '', want);
          }, 400);
        }
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [isHome]);

  // drive the studio
  useEffect(() => {
    if (!studio) return;
    studio.go(isHome ? chapter : 'home', { instant: !studio.ready });
  }, [studio, chapter, isHome]);

  useEffect(() => {
    if (!studio) return;
    const off = studio.subscribe(() => setIntroPlaying(studio.introPlaying));
    return () => {
      off();
    };
  }, [studio]);

  const setPaused = useCallback(
    (p: boolean) => {
      setPausedState(p);
      studio?.setPaused(p);
      document.documentElement.dataset.paused = p ? '1' : '0';
    },
    [studio],
  );

  const goTrack = useCallback((i: number) => {
    const t = TRACKS[Math.max(0, Math.min(TRACKS.length - 1, i))];
    const el = document.getElementById(t.anchor);
    if (!el) {
      window.location.href = `/#${t.anchor}`;
      return;
    }
    history.pushState(history.state, '', t.anchor === 'intro' ? '/' : `#${t.anchor}`);
    el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const focusable = el.querySelector<HTMLElement>('h1, h2');
    focusable?.focus({ preventScroll: true });
  }, []);

  return <Ctx.Provider value={{ chapter, track, paused, setPaused, goTrack, introPlaying }}>{children}</Ctx.Provider>;
}
