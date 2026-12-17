'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { messageFor } from '@/content/site';
import { Spring, SPRINGS } from '@/lib/motion/spring';
import { onTick } from '@/lib/motion/ticker';
import { useIsCompact, useReducedMotion } from '@/lib/motion/reducedMotion';
import { useStage } from '@/components/stage/StageProvider';
import { InkBackground } from './InkBackground';
import { Nameplate, NavLinks, SocialLinks } from './Column';
import { SpeechBubble } from './SpeechBubble';
import { CharacterSlot } from './CharacterSlot';
import { MobileMenu } from './MobileMenu';
import { FrozenRouter } from './FrozenRouter';

/**
 * The page frame. On the homepage the column (nameplate, links, bubble,
 * character) sits in the middle of the screen; inside, the same elements glide
 * into the left sidebar while the content panel slides in. One spring per
 * layer drives plain CSS transforms, so the glide is interruptible at any
 * frame (click Home halfway and it simply turns around) and never blocks
 * navigation: the new page is already rendered underneath.
 */
export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === '/';
  const compact = useIsCompact();
  const reduced = useReducedMotion();
  const { stage } = useStage();

  // keep the last interior page on screen while it glides out (its route tree is frozen)
  const lastInterior = useRef('');
  if (!isHome) lastInterior.current = pathname;
  const [exited, setExited] = useState(isHome);
  const contentPath = isHome ? (exited ? '' : lastInterior.current) : pathname;

  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const panelBgRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef(isHome);
  homeRef.current = isHome;

  const springs = useRef<{ top: Spring; bottom: Spring; panel: Spring } | null>(null);
  if (!springs.current) {
    const v = isHome ? 0 : 1;
    springs.current = {
      top: new Spring(v, SPRINGS.layout),
      bottom: new Spring(v, SPRINGS.layoutTrail),
      panel: new Spring(v, SPRINGS.layout),
    };
  }

  useEffect(() => {
    const s = springs.current!;
    const t = isHome ? 0 : 1;
    s.top.target = t;
    s.bottom.target = t;
    s.panel.target = t;
    if (reduced) {
      s.top.snap(t);
      s.bottom.snap(t);
      s.panel.snap(t);
    }
    if (!isHome) setExited(false);
  }, [isHome, reduced]);

  // heading home: the cloud flies straight back to the record while the page glides out
  useEffect(() => {
    stage?.setHome(isHome);
  }, [stage, isHome]);

  // after arriving inside, the character glances at the content it introduces
  const prevHome = useRef(isHome);
  useEffect(() => {
    if (prevHome.current && !isHome && stage && !compact) {
      const id = setTimeout(() => stage.character.present(1), 520);
      prevHome.current = isHome;
      return () => clearTimeout(id);
    }
    prevHome.current = isHome;
  }, [isHome, stage, compact]);

  // write transforms on the shared frame loop
  const stageRef = useRef(stage);
  const dirty = useRef(true);
  useEffect(() => {
    stageRef.current = stage;
    dirty.current = true;
  }, [stage]);
  useEffect(() => {
    const s = springs.current!;
    const onResize = () => {
      dirty.current = true;
    };
    window.addEventListener('resize', onResize);
    const stop = onTick((dt) => {
      const moving = !(s.top.settled && s.bottom.settled && s.panel.settled);
      if (!moving && !dirty.current) return;
      dirty.current = false;
      s.top.step(dt);
      s.bottom.step(dt);
      s.panel.step(dt);
      const vw = window.innerWidth / 100;
      const narrow = window.innerWidth < 1024;
      const top = s.top.value;
      const bottom = s.bottom.value;
      const panel = s.panel.value;
      let tx: number;
      let bx: number;
      let px: number;
      if (narrow) {
        tx = -top * 28 * vw;
        bx = -bottom * 28 * vw;
        px = (1 - panel) * 100 * vw;
      } else {
        tx = (1 - top) * 35 * vw;
        bx = (1 - bottom) * 35 * vw;
        px = (1 - panel) * 70 * vw;
      }
      const t = topRef.current;
      const b = bottomRef.current;
      const m = mainRef.current;
      const bg = panelBgRef.current;
      // small screens: the column slides aside and fades out completely (nothing ghosts behind the text)
      const fadeStyle = (el: HTMLElement, p: number) => {
        const o = narrow ? Math.max(0, 1 - p * 1.15) : 1;
        el.style.opacity = narrow ? o.toFixed(3) : '';
        el.style.visibility = narrow && o <= 0.001 ? 'hidden' : '';
      };
      if (t) {
        t.style.transform = `translate3d(${tx.toFixed(2)}px,0,0)`;
        fadeStyle(t, top);
      }
      if (b) {
        b.style.transform = `translate3d(${bx.toFixed(2)}px,0,0)`;
        fadeStyle(b, bottom);
      }
      if (m) m.style.transform = `translate3d(${px.toFixed(2)}px,0,0)`;
      if (bg) bg.style.transform = `translate3d(${px.toFixed(2)}px,0,0)`;
      // small screens: the character dissolves with the column instead of floating over the text
      stageRef.current?.setCharacterFade(narrow ? Math.min(1, Math.max(0, 1 - bottom * 1.6)) : 1);
      if (homeRef.current && panel < 0.002) setExited(true);
    }, 0);
    return () => {
      stop();
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // scroll position: top for new pages, restored for back/forward, anchors honoured
  const scrollMemory = useRef(new Map<string, number>());
  const popNav = useRef(false);
  const firstRoute = useRef(true);
  useEffect(() => {
    const onPop = () => {
      popNav.current = true;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const m = mainRef.current;
    if (!m) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!homeRef.current) scrollMemory.current.set(window.location.pathname, m.scrollTop);
      });
    };
    m.addEventListener('scroll', onScroll, { passive: true });
    return () => m.removeEventListener('scroll', onScroll);
  }, []);
  useLayoutEffect(() => {
    if (isHome) {
      firstRoute.current = false;
      return;
    }
    const m = mainRef.current;
    if (!m) return;
    const hash = window.location.hash.slice(1);
    const target = hash ? document.getElementById(decodeURIComponent(hash)) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else m.scrollTop = popNav.current ? scrollMemory.current.get(pathname) ?? 0 : 0;
    popNav.current = false;
    if (!firstRoute.current) m.focus({ preventScroll: true });
    firstRoute.current = false;
  }, [pathname, isHome]);

  // speech bubble
  const [replay, setReplay] = useState(0);
  const [talking, setTalking] = useState(false);
  const onTyping = useCallback((t: boolean) => setTalking(t), []);

  const inside = !isHome;
  const columnHidden = inside && compact;
  return (
    <div className="shell" data-home={isHome ? '1' : '0'}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <InkBackground />
      <p className="credit" aria-hidden={columnHidden || undefined}>
        Built with Love
        <br />
        by <span className="font-bold tracking-tighter neon-glow">John Nguyen</span>
      </p>
      <div ref={panelBgRef} className="panel-bg" aria-hidden="true" />
      <aside className="column" aria-label="John Nguyen" inert={columnHidden}>
        <div ref={topRef} className="column-top column-part">
          <Nameplate heading={isHome} />
          <SocialLinks />
          <NavLinks pathname={pathname} />
        </div>
        <div ref={bottomRef} className="column-bottom column-part">
          <SpeechBubble message={messageFor(pathname)} replay={replay} onTyping={onTyping} />
          <CharacterSlot talking={talking} onPoke={() => setReplay((r) => r + 1)} />
        </div>
      </aside>
      <main id="main" ref={mainRef} tabIndex={-1} className="panel" inert={isHome} aria-hidden={isHome || undefined}>
        <div className="panel-inner">
          <div key={contentPath} className="content-enter">
            {contentPath ? <FrozenRouter>{children}</FrozenRouter> : null}
          </div>
        </div>
      </main>
      <MobileMenu pathname={pathname} hidden={!compact || isHome} />
    </div>
  );
}
