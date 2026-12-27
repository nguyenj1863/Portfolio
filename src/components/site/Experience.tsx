'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ENTRIES, SECTIONS, locate, nameOf, studyOf } from '@/content/stops';
import { GROUND, SITE } from '@/content/site';
import { Drive } from '@/lib/stage/drive.ts';
import { WheelGesture, releaseSpeed, scroller, swipeStep, touchKind, trace, wheelPixels, wordsScroll, type Trace } from '@/lib/stage/gesture';
import { zoomed } from '@/lib/view';
import { analytics } from '@/lib/analytics/clarity';
import { INTEREST } from '@/lib/analytics/events';
import { shelf } from '@/lib/shelf';
import { askFor } from '@/lib/stage/models';
import { onTick } from '@/lib/motion/ticker';
import type { Drag } from '@/lib/analytics/attention';
import type { Stage, StageEntry, Use } from '@/lib/stage/stage';
import type { Action } from '@/lib/stage/scenes/types';
import { Sync } from './sync';
import { TopBar } from './TopBar';
import { Panels } from './Panel';
import { Dock, Timeline } from './Timeline';
import { Controls } from './Artwork';
import { Hints, type HintsHandle } from './Hints';
import { Receipt } from './Receipt';
import { CaseStudies } from './CaseStudy';
import { Preview } from './Preview';

/**
 * The whole site: one 3D stage behind plain HTML. Each entry is a full-screen
 * composition with its own URL. One deliberate gesture (a wheel or trackpad
 * swipe, a key, a touch swipe, a click on a name) travels exactly one entry, a
 * smaller one only leans toward it. Every entry's words are server-rendered,
 * so the page reads the same without JavaScript or WebGL.
 *
 * The drive (lib/stage/drive.ts) says where the visitor is. React renders what
 * there is; the drive moves it.
 */

/** how long the graphics context may be gone (ms) before the stills stand in for the stage */
const LOST = 2000;
/** sessionStorage key for the pause switch (the prepaint script in app/layout.tsx reads it too) */
const PAUSED_KEY = 'paused';

// The stage is a chunk of its own, and its first scene has files of its own. Asking for them as
// this script starts, rather than each when the one before it has arrived, saves the visitor on a
// slow connection seconds.
if (typeof document !== 'undefined' && document.documentElement.dataset.gl === 'on') {
  import('@/lib/stage/stage').catch(() => {});
  if (document.documentElement.dataset.intro !== undefined) import('@/lib/stage/opening').catch(() => {});
  const here = locate(location.pathname);
  if (here) askFor(here.entry.scene);
}

export type Go = (path: string) => void;

const stageEntries = (): StageEntry[] => ENTRIES.map((e) => ({ id: e.id, scene: e.scene, word: e.word, tech: e.tech ?? [], spots: e.spots }));

/** something in front of the stage with a life of its own: an index, a case study, the receipt */
const overlaid = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-overlay]');

/** what somebody has done with the artwork, in a word (lib/analytics) */
function used(what: Use, drag?: Drag) {
  if (what === 'letter') analytics.track('letter_dragged');
  else if (what === 'technology') analytics.track(drag ? 'technology_dragged' : 'technology_clicked');
  else if (what !== 'model') analytics.track(`${what}_interacted`);
  else {
    analytics.track('model_interacted');
    if (locate(location.pathname)?.entry.id === 'off-the-clock') analytics.track(INTEREST[shelf.kind]);
  }
  if (drag && (what === 'letter' || what === 'technology')) analytics.drag(drag);
}

export function Experience({ initialPath, photo }: { initialPath: string; photo: boolean }) {
  const [path, setPath] = useState(initialPath);
  const [announce, setAnnounce] = useState('');
  const [said, setSaid] = useState('');
  /** entries whose artwork could not be built (a model that would not load): they show the still instead */
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  /** the visitor stopped the scenes' motion (WCAG 2.2.2); <html data-paused> holds it for the tab */
  const [paused, setPaused] = useState(false);
  const [actions, setActions] = useState<readonly Action[]>([]);
  /** the way the artwork with several is looked at (an entry's `choices`) */
  const [chosen, setChosen] = useState<string>();
  /** letters lie about where the visitor left them */
  const [stray, setStray] = useState(false);
  /** the page is running: the other entries' words join the one the server sent */
  const [all, setAll] = useState(false);
  const loc = locate(path)!;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const pathRef = useRef(initialPath);
  const hints = useRef<HintsHandle>(null);
  const ringRef = useRef<HTMLElement>(null);
  const syncRef = useRef<Sync | null>(null);
  /** a name that was clicked while the opening played: that is where it goes afterwards */
  const next = useRef<string | null>(null);
  const gesture = useRef(new WheelGesture());
  /** when the page last had a moment to listen (its last frame) */
  const heard = useRef(0);
  const reduced = useRef(false);
  /** a finger is moving the row itself */
  const fingers = useRef(false);
  const driveRef = useRef<Drive>(null as unknown as Drive);
  driveRef.current ??= new Drive(
    ENTRIES.map((e) => e.theme),
    loc.at,
  );

  const go = useCallback((to: string, how: 'push' | 'replace' | 'pop' = 'push') => {
    const next = locate(to);
    const prev = locate(pathRef.current);
    if (!next || !prev) return;
    const url = next.study ? studyOf(next.entry) : next.entry.path;
    if (url === pathRef.current) return;
    // where it was opened from, so that closing a case study goes back instead of further on
    if (how === 'push') history.pushState({ from: pathRef.current }, '', url);
    else if (how === 'replace') history.replaceState({}, '', url);
    pathRef.current = url;
    setPath(url);
    const drive = driveRef.current;
    const stage = stageRef.current;
    if (next.entry !== prev.entry) {
      const { theme } = next.entry;
      document.documentElement.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', GROUND[theme]);
      setAnnounce(`${next.entry.name}. Section ${next.section + 1} of ${SECTIONS.length}.`);
      hints.current?.done('scroll');
      if (reduced.current) {
        const cut = () => drive.cut(next.at);
        if (stage) stage.cutTo(cut);
        else cut();
      } else drive.go(next.at);
      stage?.went();
    }
    document.title = next.entry.path === '/' ? SITE.title : `${next.study ? nameOf(next.entry) : next.entry.name} · ${SITE.name}`;
  }, []);

  /** the opening plays: it is short, and nothing else happens meanwhile */
  const opening = useCallback(() => !!stageRef.current?.introPlaying, []);

  /** the panel slides away and what was behind it is where it was left */
  const closeStudy = useCallback(() => {
    const here = locate(pathRef.current);
    if (!here?.study) return;
    if ((history.state as { from?: string } | null)?.from === here.entry.path) history.back();
    else go(here.entry.path, 'replace');
  }, [go]);

  const step = useCallback(
    (d: number) => {
      const to = ENTRIES[driveRef.current.row.at + d];
      if (to) go(to.path);
    },
    [go],
  );

  const choose = useCallback((id: string) => {
    stageRef.current?.choose(id);
    analytics.track('model_interacted');
  }, []);

  /** a finger has let go of the row: on to the next entry, or back where it was */
  const swiped = useCallback(
    (d: number, dy: number) => {
      if (opening()) return;
      const { at } = driveRef.current.row;
      // (there is nothing beyond the first and the last)
      if (ENTRIES[at - Math.sign(dy)]) analytics.swipe(d !== 0, dy);
      if (d) step(d);
    },
    [step, opening],
  );

  const togglePause = useCallback(() => {
    const html = document.documentElement;
    const next = html.dataset.paused === undefined;
    if (next) html.dataset.paused = '';
    else delete html.dataset.paused;
    try {
      if (next) sessionStorage.setItem(PAUSED_KEY, '1');
      else sessionStorage.removeItem(PAUSED_KEY);
    } catch {
      // storage refused (a private window): the choice still holds until the tab reloads
    }
    stageRef.current?.setPaused(next);
    setPaused(next);
  }, []);

  // what visitors look at, where that may be measured (lib/analytics)
  useEffect(() => {
    const html = document.documentElement;
    const end = analytics.begin({
      moving: () => driveRef.current.row.travelling || opening(),
      covered: () => html.dataset.overlay !== undefined || html.dataset.menu !== undefined,
    });
    if (html.dataset.intro === undefined) analytics.ready();
    return end;
  }, [opening]);
  useEffect(() => analytics.at(loc.entry.id, loc.study), [loc.entry.id, loc.study]);

  // everything that moves, once a frame: the drive, then the page's parts (the stage draws after them)
  useEffect(() => {
    const drive = driveRef.current;
    const sync = new Sync(rootRef.current!, drive);
    const off = onTick((dt) => {
      heard.current = performance.now();
      if (!fingers.current) drive.row.lean(gesture.current.pull(heard.current));
      drive.update(dt);
      sync.frame();
    }, 0);
    const measure = () => sync.measure();
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure).catch(() => {});
    syncRef.current = sync;
    return () => {
      off();
      window.removeEventListener('resize', measure);
      syncRef.current = null;
    };
  }, []);
  useEffect(() => setAll(true), []);
  useEffect(() => syncRef.current?.collect(), [all, path]);

  // the stage: created once, kept for the life of the page
  useEffect(() => {
    let alive = true;
    let stage: Stage | null = null;
    const html = document.documentElement;
    const fallback = () => {
      html.dataset.gl = 'off';
      analytics.track('rendering_fallback_used');
      analytics.ready();
      syncRef.current?.measure();
    };
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    reduced.current = mq.matches;
    const onMotion = () => {
      reduced.current = mq.matches;
      stage?.setReduced(mq.matches);
    };
    mq.addEventListener('change', onMotion);
    if (html.dataset.gl !== 'on') {
      fallback();
      return () => mq.removeEventListener('change', onMotion);
    }
    import('@/lib/stage/stage')
      .then(({ Stage }) => {
        if (!alive) return;
        // (the visitor may have gone ahead in the meantime)
        const intro = html.dataset.intro !== undefined && pathRef.current === '/' && html.dataset.paused === undefined;
        try {
          stage = new Stage(canvasRef.current!, {
            drive: driveRef.current,
            entries: stageEntries(),
            reduced: mq.matches,
            intro,
            beats: (window as unknown as { __beats?: number[] }).__beats,
            onIntro: (phase) => {
              if (phase !== 'done') {
                html.dataset.intro = phase;
                return;
              }
              if (html.dataset.intro === 'words') analytics.track('intro_completed');
              delete html.dataset.intro;
              analytics.ready();
              hints.current?.begin();
              // momentum from scrolling during the opening must not turn the page afterwards
              gesture.current.hold(performance.now());
              const to = next.current;
              next.current = null;
              if (to) setTimeout(() => go(to));
            },
            onBroken: () => {
              // (not in the middle of its own frame)
              setTimeout(() => {
                stage?.dispose();
                stage = stageRef.current = null;
                delete html.dataset.stage;
                fallback();
              });
            },
            onSceneError: (id) => {
              setFailed((f) => new Set(f).add(id));
              analytics.track('rendering_fallback_used');
            },
            page: {
              start: () => (fingers.current = true),
              move: (dy) => !opening() && driveRef.current.row.drag(-dy / (innerHeight * 0.72)),
              end: (dy, v, dx) => {
                fingers.current = false;
                driveRef.current.row.drag(0);
                swiped(swipeStep(dy, v, innerHeight, dx), dy);
              },
            },
            onStray: setStray,
            onLetter: () => hints.current?.done('letter'),
            onUse: used,
            onSay: (text) => setSaid(text),
            onActions: () => {
              setActions([...(stageRef.current?.actions ?? [])]);
              if (stageRef.current?.chosen) setChosen(stageRef.current.chosen);
            },
          });
        } catch (e) {
          if (process.env.NODE_ENV !== 'production') console.error(e);
          fallback();
          return;
        }
        stageRef.current = stage;
        if (html.dataset.paused !== undefined) stage.setPaused(true);
        if (locate(pathRef.current)!.study) stage.makeRoom(studyShare());
        html.dataset.stage = 'on';
        if (!intro) hints.current?.begin();
        (window as unknown as { __stage: unknown }).__stage = stage;
      })
      .catch((e) => {
        if (process.env.NODE_ENV !== 'production') console.error(e);
        fallback();
      });
    // The browser can take the graphics context away (a driver that crashed, a phone short of
    // memory). The stage carries on by itself when it comes back; if it doesn't, or not soon,
    // the stills stand in for as long as it is gone.
    const canvas = canvasRef.current!;
    let gone: ReturnType<typeof setTimeout> | undefined;
    const onLost = () => {
      // (in the background a phone takes it back as a matter of course)
      if (!document.hidden) analytics.track('webgl_context_lost');
      gone = setTimeout(() => {
        html.dataset.gl = 'off';
        if (!document.hidden) analytics.track('rendering_fallback_used');
      }, LOST);
    };
    const onRestored = () => {
      clearTimeout(gone);
      html.dataset.gl = 'on';
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    // paused before a reload in this tab: the prepaint script has already kept the opening back
    if (html.dataset.paused !== undefined) setPaused(true);
    return () => {
      alive = false;
      mq.removeEventListener('change', onMotion);
      clearTimeout(gone);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      stage?.dispose();
      stageRef.current = null;
      delete html.dataset.stage;
    };
  }, [swiped, go, opening]);

  // the stage makes room for a case study
  useEffect(() => {
    const room = () => stageRef.current?.makeRoom(loc.study ? studyShare() : 0);
    room();
    if (!loc.study) return;
    window.addEventListener('resize', room);
    return () => window.removeEventListener('resize', room);
  }, [loc.study]);

  // input: wheel and trackpad, keys, touch swipes on the words, the browser's back and forward
  useEffect(() => {
    const g = gesture.current;
    const row = driveRef.current.row;
    const covered = () => !!locate(pathRef.current)?.study || document.documentElement.dataset.overlay !== undefined;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || overlaid(e.target)) return;
      if (covered()) {
        e.preventDefault();
        g.hold(e.timeStamp);
        return;
      }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const px = wheelPixels(e, innerHeight);
      if (wordsScroll(e.target, Math.sign(px))) {
        // the words scroll first; their momentum must not then turn the page
        g.hold(e.timeStamp);
        return;
      }
      e.preventDefault();
      if (opening()) {
        g.hold(e.timeStamp);
        return;
      }
      // a page that was busy hears a whole piece of a swipe at once, late
      const late = performance.now() - heard.current;
      const d = g.push(px, e.timeStamp, late > 60 && late < 3000 ? late - 17 : 0);
      if (d) step(d);
    };
    let lastKey = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement;
      if (overlaid(el) || covered() || el.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      let d = 0;
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowRight':
        case 'PageDown':
          d = 1;
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
        case 'PageUp':
          d = -1;
          break;
        case ' ':
          if (el.closest?.('a, button, summary, [role="button"]')) return;
          d = e.shiftKey ? -1 : 1;
          break;
        case 'Home':
        case 'End':
          e.preventDefault();
          if (!opening()) go(ENTRIES[e.key === 'Home' ? 0 : ENTRIES.length - 1].path);
          return;
        default:
          return;
      }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && wordsScroll(el, d)) return;
      e.preventDefault();
      if (opening()) return;
      const now = performance.now();
      if (e.repeat && now - lastKey < 320) return;
      lastKey = now;
      step(d);
    };
    // a finger on the words: they scroll while they can, then the row moves (the canvas has its own pointer handling)
    let touch: { x: number; y: number; on: EventTarget | null; kind: ReturnType<typeof touchKind> | 'words'; trail: Trace[]; t: number; box: HTMLElement | null; top: number; byHand: boolean } | null = null;
    const letGo = () => {
      if (touch?.kind === 'vertical') {
        fingers.current = false;
        row.drag(0);
      }
      touch = null;
    };
    const onTouchStart = (e: TouchEvent) => {
      // (a second finger, or a page that is zoomed in: that is the browser's)
      if (e.touches.length !== 1 || zoomed() || e.target === canvasRef.current || overlaid(e.target) || covered() || opening()) return letGo();
      const t = e.touches[0];
      touch = { x: t.clientX, y: t.clientY, on: e.target, kind: 'undecided', trail: [{ t: e.timeStamp, x: t.clientX, y: t.clientY }], t: e.timeStamp, box: null, top: 0, byHand: false };
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!touch) return;
      const t = e.touches[0];
      const dy = t.clientY - touch.y;
      trace(touch.trail, e.timeStamp, t.clientX, t.clientY);
      if (touch.kind === 'undecided') {
        touch.kind = touchKind(t.clientX - touch.x, dy);
        const box = touch.kind === 'vertical' ? scroller(touch.on, dy < 0 ? 1 : -1, true) : null;
        if (box) Object.assign(touch, { kind: 'words', box, top: box.scrollTop });
        if (touch.kind === 'vertical') fingers.current = true;
      }
      if (touch.kind === 'vertical') row.drag(-dy / (innerHeight * 0.72));
      // Safari on a phone at times leaves words alone that have only just become longer than their box: then they are moved from here
      if (touch.box && !touch.byHand) touch.byHand = touch.box.scrollTop === touch.top && Math.abs(dy) > 24 && e.timeStamp - touch.t > 100;
      if (touch.box && touch.byHand) touch.box.scrollTop = touch.top - dy;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const s = touch;
      letGo();
      if (s?.kind !== 'vertical' || e.type !== 'touchend') return;
      const { x, y } = s.trail[s.trail.length - 1];
      swiped(swipeStep(y - s.y, releaseSpeed(s.trail, e.timeStamp).y, innerHeight, x - s.x), y - s.y);
    };
    const onPop = () => go(location.pathname, 'pop');
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('popstate', onPop);
    const onZoom = () => document.documentElement.toggleAttribute('data-zoomed', zoomed());
    visualViewport?.addEventListener('resize', onZoom);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('popstate', onPop);
      visualViewport?.removeEventListener('resize', onZoom);
    };
  }, [go, step, swiped, opening]);

  /** links inside the site travel instead of loading a page */
  const onClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a');
      const to = a?.getAttribute('href');
      if (!a || !to?.startsWith('/') || a.target || !locate(to)) return;
      e.preventDefault();
      if (opening()) next.current = to;
      else go(to);
    },
    [go, opening],
  );

  const still = failed.has(loc.entry.id);
  return (
    <>
    <div ref={rootRef} className="site" data-at={loc.entry.id} data-study={loc.study ? '' : undefined} data-still={still ? '' : undefined} inert={loc.study} onClick={onClick}>
      <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />
      {/* where the stage can't run (no WebGL, no JavaScript) its place holds a still of the scene */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={loc.entry.scene}
        className="still"
        data-fresh={announce ? '' : undefined}
        src={`/images/stills/${loc.entry.scene}-1200.webp`}
        srcSet={`/images/stills/${loc.entry.scene}-700.webp 700w, /images/stills/${loc.entry.scene}-1200.webp 1200w`}
        sizes="100vw"
        alt=""
        loading="lazy"
        decoding="async"
      />
      {/* a hand that isn't there (Hints.tsx) */}
      <i ref={ringRef} className="finger" aria-hidden="true" />
      <TopBar entry={loc.entry} />
      <main id="main" className="stage-main">
        <Panels current={loc.at} all={all} chosen={chosen} choose={choose} />
        <Hints ref={hints} stage={stageRef} ring={ringRef} home={loc.at === 0 && !loc.study} />
        <Controls stage={stageRef} actions={actions} />
        <button type="button" className="tidy" data-theme={loc.entry.theme} data-on={stray ? '' : undefined} inert={!stray} onClick={() => stageRef.current?.tidy()}>
          Reset letters
        </button>
      </main>
      <Timeline at={loc} paused={paused} onPause={togglePause} />
      <Dock at={loc} paused={paused} onPause={togglePause} />
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </div>
    <Receipt say={setSaid} />
    <CaseStudies at={loc} close={closeStudy} go={go} />
    <Preview where={loc.entry.id + loc.study} photo={photo} say={setSaid} />
    <p className="sr-only" aria-live="polite">
      {said}
    </p>
    </>
  );
}

/** how much of the window an open case study covers (styles/study.css) */
const studyShare = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--study')) || 1;
