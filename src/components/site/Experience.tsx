'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { STOPS, STUDY, locate, type Entry } from '@/content/stops';
import { GROUND, SITE } from '@/content/site';
import type { TechId } from '@/content/tech';
import { Drive } from '@/lib/stage/drive.ts';
import { WheelGesture, swipeStep, touchKind, wheelPixels } from '@/lib/stage/gesture';
import { askFor } from '@/lib/stage/models';
import { onTick } from '@/lib/motion/ticker';
import type { Stage, StageStop } from '@/lib/stage/stage';
import type { Action } from '@/lib/stage/scenes/types';
import { Sync } from './sync';
import { TopBar } from './TopBar';
import { Panels } from './Panel';
import { Dock, Timeline } from './Timeline';
import { Controls, Hint, TechCard } from './Artwork';
import { Receipt } from './Receipt';
import { CaseStudies } from './CaseStudy';
import { Preview } from './Preview';

/**
 * The whole site: one 3D stage behind plain HTML. Each stop is a full-screen
 * composition with its own URL. One deliberate gesture (a wheel or trackpad
 * swipe, a key, a touch swipe, a click on a name) travels exactly one stop, a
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
/** how long the stylesheet takes to show words that the opening has kept waiting (ms) */
const SHOW = 400;

// The stage is a chunk of its own, and its first scene has files of its own. Asking for them as
// this script starts, rather than each when the one before it has arrived, saves the visitor on a
// slow connection seconds.
if (typeof document !== 'undefined' && document.documentElement.dataset.gl === 'on') {
  import('@/lib/stage/stage').catch(() => {});
  const here = locate(location.pathname);
  if (here) askFor(here.entry.scene);
}

export type Go = (path: string) => void;

const stageStops = (): StageStop[] =>
  STOPS.map((s) => ({
    theme: s.theme,
    entries: s.entries.map((e) => ({ id: e.id, scene: e.scene, word: e.word, tech: e.tech ?? [], labels: e.labels ?? 'tag', spots: e.spots })),
  }));

const scroller = (t: EventTarget | null) => (t instanceof Element ? (t.closest('[data-scroll]') as HTMLElement | null) : null);
const canScroll = (el: HTMLElement, d: number) => (d > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0);
/** something in front of the stage with a life of its own: an index, a case study, the receipt */
const overlaid = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-overlay]');

export function Experience({ initialPath }: { initialPath: string }) {
  const [path, setPath] = useState(initialPath);
  const [announce, setAnnounce] = useState('');
  const [said, setSaid] = useState('');
  /** entries whose artwork could not be built (a model that would not load): they show the still instead */
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  /** the visitor stopped the scenes' motion (WCAG 2.2.2); <html data-paused> holds it for the tab */
  const [paused, setPaused] = useState(false);
  const [actions, setActions] = useState<readonly Action[]>([]);
  const [tech, setTech] = useState<TechId | null>(null);
  /** the page is running: the other entries' words join the one the server sent */
  const [all, setAll] = useState(false);
  const loc = locate(path)!;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const pathRef = useRef(initialPath);
  /** the entry last seen at each stop */
  const remembered = useRef(new Map<number, number>());
  const syncRef = useRef<Sync | null>(null);
  /** false while the opening plays: input is swallowed, not queued */
  const ready = useRef(true);
  const gesture = useRef(new WheelGesture());
  /** when the page last had a moment to listen (its last frame) */
  const heard = useRef(0);
  const reduced = useRef(false);
  /** a finger is moving the row itself */
  const fingers = useRef(false);
  const driveRef = useRef<Drive>(null as unknown as Drive);
  driveRef.current ??= new Drive(
    STOPS.map((s) => ({ theme: s.theme, entries: s.entries.length })),
    loc.stopIndex,
    loc.entryIndex,
  );

  const go = useCallback((to: string, how: 'push' | 'replace' | 'pop' = 'push') => {
    const next = locate(to);
    const prev = locate(pathRef.current);
    if (!next || !prev) return;
    const url = next.entry.path === '/' ? '/' : next.entry.path + (next.study ? STUDY : '');
    if (url === pathRef.current) return;
    // where it was opened from, so that closing a case study goes back instead of further on
    if (how === 'push') history.pushState({ from: pathRef.current }, '', url);
    else if (how === 'replace') history.replaceState({}, '', url);
    pathRef.current = url;
    setPath(url);
    const drive = driveRef.current;
    const stage = stageRef.current;
    if (next.entry !== prev.entry) {
      remembered.current.set(next.stopIndex, next.entryIndex);
      const html = document.documentElement;
      html.dataset.theme = next.stop.theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', GROUND[next.stop.theme]);
      setAnnounce(`${next.entry.title.replace(/\.$/, '')}. Section ${next.stopIndex + 1} of ${STOPS.length}.`);
      if (reduced.current) {
        const cut = () => drive.cut(next.stopIndex, next.entryIndex);
        if (stage) stage.cutTo(cut);
        else cut();
      } else drive.go(next.stopIndex, next.entryIndex);
      stage?.went();
    }
    document.title = next.entry.path === '/' ? SITE.title : `${next.study ? next.entry.study!.title : next.entry.title} · ${SITE.name}`;
  }, []);

  /** the panel slides away and what was behind it is where it was left */
  const closeStudy = useCallback(() => {
    const here = locate(pathRef.current);
    if (!here?.study) return;
    if ((history.state as { from?: string } | null)?.from === here.entry.path) history.back();
    else go(here.entry.path, 'replace');
  }, [go]);

  /** the entry a stop opens with: the one last seen there */
  const entryAt = useCallback((i: number): Entry => STOPS[i].entries[remembered.current.get(i) ?? 0], []);

  const step = useCallback(
    (d: number) => {
      const i = driveRef.current.row.at + d;
      if (i >= 0 && i < STOPS.length) go(entryAt(i).path);
    },
    [go, entryAt],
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

  // everything that moves, once a frame: the drive, then the page's parts (the stage draws after them)
  useEffect(() => {
    const drive = driveRef.current;
    const sync = new Sync(rootRef.current!, drive);
    const card = () => {
      const el = cardRef.current;
      const at = stageRef.current?.techAt();
      if (!el || !at) return;
      const { offsetWidth: w, offsetHeight: h } = el;
      const x = Math.max(12, Math.min(innerWidth - w - 12, at.x - w / 2));
      const under = at.y + at.hh + 14;
      const y = under + h < innerHeight - 90 ? under : at.y - at.hh - 14 - h;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${Math.max(70, y).toFixed(1)}px, 0)`;
    };
    const off = onTick((dt) => {
      heard.current = performance.now();
      if (!fingers.current) drive.row.lean(gesture.current.pull(heard.current));
      drive.update(dt);
      sync.frame();
      card();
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
    const pending = html.dataset.intro === 'pending';
    let failsafe: ReturnType<typeof setInterval> | null = null;
    // The words wait for the opening, but not for long: on a slow connection the stylesheet shows
    // them before the stage is there. From then on the page is in use, whatever the stage does.
    let early = false;
    const reveal = () => {
      if (failsafe) clearInterval(failsafe);
      failsafe = null;
      if (early || html.dataset.intro === undefined) return;
      delete html.dataset.intro;
      // the words and the bars settle into place, once
      html.dataset.settling = '';
      setTimeout(() => delete html.dataset.settling, 1400);
    };
    const done = () => {
      ready.current = true;
      // momentum from scrolling during the opening must not turn the page afterwards
      gesture.current.hold(performance.now());
    };
    const fallback = () => {
      html.dataset.gl = 'off';
      reveal();
      done();
      syncRef.current?.measure();
    };
    const bar = rootRef.current!.querySelector('.settle')!;
    const onShown = (e?: Event) => {
      if (early || (e && e.target !== bar)) return;
      early = ready.current = true;
      setTimeout(() => {
        if (html.dataset.intro === 'pending') delete html.dataset.intro;
      }, SHOW);
    };
    if (pending) {
      ready.current = false;
      if (parseFloat(getComputedStyle(bar).opacity) > 0) onShown();
      else bar.addEventListener('animationstart', onShown);
    }
    const here = locate(pathRef.current)!;
    remembered.current.set(here.stopIndex, here.entryIndex);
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
    const hint = (text: string | null, x: number, y: number) => {
      const el = hintRef.current;
      if (!el) return;
      if (text) {
        if (el.firstElementChild!.textContent !== text) el.firstElementChild!.textContent = text;
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        el.toggleAttribute('data-flip', x > innerWidth - 190);
      }
      el.toggleAttribute('data-on', !!text);
    };
    import('@/lib/stage/stage')
      .then(({ Stage }) => {
        if (!alive) return;
        // the words may have gone ahead, and the visitor too
        const intro = pending && locate(pathRef.current)!.entry.path === '/' && html.dataset.paused === undefined;
        const held = intro && !early;
        if (!intro) reveal();
        try {
          stage = new Stage(canvasRef.current!, {
            drive: driveRef.current,
            stops: stageStops(),
            reduced: mq.matches,
            intro,
            beats: (window as unknown as { __beats?: number[] }).__beats,
            onReveal: reveal,
            onIntroDone: () => held && done(),
            onBroken: () => {
              // (not in the middle of its own frame)
              setTimeout(() => {
                stage?.dispose();
                stage = stageRef.current = null;
                delete html.dataset.stage;
                fallback();
              });
            },
            onSceneError: (id) => setFailed((f) => new Set(f).add(id)),
            page: {
              start: () => (fingers.current = true),
              move: (dy) => ready.current && driveRef.current.row.drag(-dy / (innerHeight * 0.72)),
              end: (dy, v) => {
                fingers.current = false;
                driveRef.current.row.drag(0);
                const d = swipeStep(dy, v, innerHeight);
                if (d && ready.current) step(d);
              },
            },
            onHint: hint,
            onTech: (_entry, id) => setTech(id),
            onSay: (text) => setSaid(text),
            onActions: () => setActions([...(stageRef.current?.actions ?? [])]),
          });
        } catch (e) {
          if (process.env.NODE_ENV !== 'production') console.error(e);
          fallback();
          return;
        }
        stageRef.current = stage;
        if (html.dataset.paused !== undefined) stage.setPaused(true);
        if (locate(pathRef.current)!.study) stage.makeRoom(studyShare());
        if (held) {
          // the stage now says when the words come, so the stylesheet stands down; this shows the
          // page if the stage ever stops advancing before the opening ends
          html.dataset.intro = 'playing';
          let last = -1;
          failsafe = setInterval(() => {
            if (!stage || document.hidden) return;
            const t = stage.engine.time;
            if (!stage.introPlaying || t === last) {
              reveal();
              if (!ready.current) done();
            }
            last = t;
          }, 1500);
        } else done();
        html.dataset.stage = 'on';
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
      gone = setTimeout(() => (html.dataset.gl = 'off'), LOST);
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
      if (failsafe) clearInterval(failsafe);
      mq.removeEventListener('change', onMotion);
      clearTimeout(gone);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      bar.removeEventListener('animationstart', onShown);
      stage?.dispose();
      stageRef.current = null;
      delete html.dataset.stage;
    };
  }, [step]);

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
      const sc = scroller(e.target);
      if (sc && canScroll(sc, Math.sign(px))) {
        // the words scroll first; their momentum must not then turn the page
        g.hold(e.timeStamp);
        return;
      }
      e.preventDefault();
      if (!ready.current) {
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
      // what the visitor is playing with comes first
      if (!el.closest?.('a, button, summary, [role="button"]') && stageRef.current?.key(e.key)) {
        e.preventDefault();
        return;
      }
      let d = 0;
      switch (e.key) {
        case 'ArrowDown':
        case 'PageDown':
          d = 1;
          break;
        case 'ArrowUp':
        case 'PageUp':
          d = -1;
          break;
        case ' ':
          if (el.closest?.('a, button, summary, [role="button"]')) return;
          d = e.shiftKey ? -1 : 1;
          break;
        case 'ArrowRight':
        case 'ArrowLeft': {
          // between the entries of one stop
          const stop = STOPS[row.at];
          const to = driveRef.current.picks[row.at].at + (e.key === 'ArrowRight' ? 1 : -1);
          if (!ready.current || !stop.entries[to]) return;
          e.preventDefault();
          go(stop.entries[to].path);
          return;
        }
        case 'Home':
        case 'End':
          e.preventDefault();
          if (ready.current) go(e.key === 'Home' ? '/' : entryAt(STOPS.length - 1).path);
          return;
        default:
          return;
      }
      const sc = scroller(el);
      if (sc && e.key.startsWith('Arrow') && canScroll(sc, d)) return;
      e.preventDefault();
      if (!ready.current) return;
      const now = performance.now();
      if (e.repeat && now - lastKey < 320) return;
      lastKey = now;
      step(d);
    };
    // a finger on the words: they scroll while they can, then the row moves (the canvas has its own pointer handling)
    let touch: { x: number; y: number; sc: HTMLElement | null; kind: ReturnType<typeof touchKind> | 'words'; t: number; ly: number; v: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || e.target === canvasRef.current || overlaid(e.target) || covered() || !ready.current) {
        touch = null;
        return;
      }
      const t = e.touches[0];
      touch = { x: t.clientX, y: t.clientY, sc: scroller(e.target), kind: 'undecided', t: e.timeStamp, ly: t.clientY, v: 0 };
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!touch) return;
      const t = e.touches[0];
      const dy = t.clientY - touch.y;
      if (touch.kind === 'undecided') {
        touch.kind = touchKind(t.clientX - touch.x, dy);
        if (touch.kind === 'vertical' && touch.sc && canScroll(touch.sc, dy < 0 ? 1 : -1)) touch.kind = 'words';
        if (touch.kind === 'vertical') fingers.current = true;
      }
      if (touch.kind !== 'vertical') return;
      const ms = Math.max(1, e.timeStamp - touch.t);
      touch.v += ((t.clientY - touch.ly) / ms - touch.v) * Math.min(1, ms / 60);
      touch.t = e.timeStamp;
      touch.ly = t.clientY;
      row.drag(-dy / (innerHeight * 0.72));
    };
    const onTouchEnd = (e: TouchEvent) => {
      const s = touch;
      touch = null;
      if (s?.kind !== 'vertical') return;
      fingers.current = false;
      row.drag(0);
      const d = e.type === 'touchend' ? swipeStep(s.ly - s.y, e.timeStamp - s.t > 90 ? 0 : s.v, innerHeight) : 0;
      if (d) step(d);
    };
    const onPop = () => go(location.pathname, 'pop');
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('popstate', onPop);
    };
  }, [go, step, entryAt]);

  /** links inside the site travel instead of loading a page */
  const onClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a');
      const to = a?.getAttribute('href');
      if (!a || !to?.startsWith('/') || a.target || !locate(to)) return;
      e.preventDefault();
      if (ready.current) go(to);
    },
    [go],
  );

  const still = failed.has(loc.entry.id);
  return (
    <>
    {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
    <div ref={rootRef} className="site" data-stop={loc.stop.id} data-study={loc.study ? '' : undefined} data-still={still ? '' : undefined} inert={loc.study} onClick={onClick}>
      <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />
      {/* where the stage can't run (no WebGL, no JavaScript) its place holds a still of the scene */}
      <img
        key={loc.entry.scene}
        className="still"
        data-fresh={announce ? '' : undefined}
        src={`/images/stills/${loc.entry.scene}-1200.webp`}
        srcSet={`/images/stills/${loc.entry.scene}-700.webp 700w, /images/stills/${loc.entry.scene}-1200.webp 1200w`}
        sizes="(max-aspect-ratio: 21/20) 100vw, 72vw"
        alt=""
        loading="lazy"
        decoding="async"
      />
      <TopBar entry={loc.entry} theme={loc.stop.theme} />
      <main id="main" className="stage-main">
        <Panels current={loc.entry} all={all} />
        <Controls stage={stageRef} actions={actions} uses={loc.entry.tech ?? []} tech={tech} />
      </main>
      <Timeline current={loc.stopIndex} remembered={remembered.current} paused={paused} onPause={togglePause} />
      <Dock current={loc.stopIndex} entry={loc.entry} remembered={remembered.current} theme={loc.stop.theme} paused={paused} onPause={togglePause} />
      <TechCard ref={cardRef} use={tech ? (loc.entry.tech?.find((t) => t.id === tech) ?? null) : null} theme={loc.stop.theme} />
      <Hint ref={hintRef} theme={loc.stop.theme} />
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </div>
    <Receipt say={setSaid} />
    <CaseStudies at={loc} close={closeStudy} go={go} />
    <Preview where={loc.entry.id + loc.study} />
    <p className="sr-only" aria-live="polite">
      {said}
    </p>
    </>
  );
}

/** how much of the window an open case study covers (styles/study.css) */
const studyShare = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--study')) || 1;
