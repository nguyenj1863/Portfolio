'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { STOPS, locate, type Entry, type Stop } from '@/content/stops';
import { GROUND, SITE } from '@/content/site';
import { WheelGesture, swipeDirection, wheelPixels } from '@/lib/stage/gesture';
import type { Shot, Stage } from '@/lib/stage/stage';
import type { SceneKey } from '@/content/stops';
import { TopBar } from './TopBar';
import { Panels } from './Panel';
import { PauseSwitch, Timeline } from './Timeline';

/**
 * The whole site: one persistent 3D stage behind plain HTML. Each stop is a
 * full-screen composition with its own URL; one deliberate gesture (a wheel
 * or trackpad swipe, an arrow key, a touch swipe, a click on the timeline)
 * moves exactly one stop. Every stop's words are server-rendered, so the
 * page reads the same without JavaScript or WebGL (the timeline's links
 * then load each stop as its own page).
 */

const shotOf = (stop: Stop, e: Entry): Shot => ({ scene: e.scene, word: e.word, theme: stop.theme });

/**
 * Milliseconds after navigation past which the opening would only hold the
 * words back (a slow connection or device): the words show at once and the
 * homepage assembles when it arrives. Below the stylesheet's failsafe (2.5 s
 * after the first style), so the two never disagree.
 */
const LATE = 2000;
/** how long the graphics context may be gone (ms) before the stills stand in for the stage */
const LOST = 2000;
/**
 * What stands on the room's own ground at the top and bottom of the page. Its colours turn when the
 * halftone wave is half over it: each element's --at is the delay of its colour in globals.css.
 */
const BARS = '.topbar a, .timeline a, .tl-step';
/** half the time (s) those colours take to turn */
const HALF_TURN = 0.08;
/** without the stage there is no wave: when the page's own background is half way to its new colour (s) */
const GROUND_TURNS = 0.23;

/** scenes to have ready: the stop's other entries and the stops on either side */
function neighbours(stopIndex: number, remembered: Map<string, string>): SceneKey[] {
  const out: SceneKey[] = [];
  const stop = STOPS[stopIndex];
  for (const e of stop.entries) out.push(e.scene);
  for (const d of [1, -1]) {
    const s = STOPS[stopIndex + d];
    if (!s) continue;
    const p = remembered.get(s.id);
    out.push((s.entries.find((e) => e.path === p) ?? s.entries[0]).scene);
  }
  return out;
}

/** sessionStorage key for the pause switch (the prepaint script in app/layout.tsx reads it too) */
const PAUSED_KEY = 'paused';

const scroller = (t: EventTarget | null) => (t instanceof Element ? (t.closest('[data-scroll]') as HTMLElement | null) : null);
const canScroll = (el: HTMLElement, d: number) =>
  d > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;

export function Experience({ initialPath }: { initialPath: string }) {
  const [path, setPath] = useState(initialPath);
  const [announce, setAnnounce] = useState('');
  /** scenes that could not be built (a model that would not load): their entries show the still instead */
  const [failed, setFailed] = useState<ReadonlySet<SceneKey>>(() => new Set());
  /** the visitor stopped the scenes' motion (WCAG 2.2.2); <html data-paused> holds it for the tab */
  const [paused, setPaused] = useState(false);
  const loc = locate(path)!;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const pathRef = useRef(initialPath);
  const remembered = useRef(new Map<string, string>());
  /** false while the opening plays: input is swallowed, not queued */
  const ready = useRef(true);
  const gesture = useRef(new WheelGesture());
  const turning = useRef<ReturnType<typeof setTimeout>>(undefined);

  const go = useCallback((to: string, how: 'push' | 'pop' = 'push') => {
    const next = locate(to);
    const prev = locate(pathRef.current);
    if (!next || !prev || next.entry.path === prev.entry.path) return;
    const dir = next.stopIndex > prev.stopIndex ? 1 : next.stopIndex < prev.stopIndex ? -1 : 0;
    pathRef.current = next.entry.path;
    remembered.current.set(next.stop.id, next.entry.path);
    if (how === 'push') history.pushState({}, '', next.entry.path);
    setPath(next.entry.path);
    // read before the theme changes: measuring afterwards would set the colours off at once
    const bars = [...document.querySelectorAll<HTMLElement>(BARS)].map((el) => ({ el, box: el.getBoundingClientRect() }));
    const html = document.documentElement;
    html.dataset.theme = next.stop.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', GROUND[next.stop.theme]);
    document.title = next.entry.path === '/' ? SITE.title : `${next.entry.title} · ${SITE.name}`;
    setAnnounce(`${next.stop.label}, ${Number(next.stop.n)} of ${STOPS.length}`);
    const stage = stageRef.current;
    if (stage) {
      stage.show(shotOf(next.stop, next.entry), dir as 1 | -1 | 0);
      stage.preload(neighbours(next.stopIndex, remembered.current));
    }
    for (const { el, box } of bars) {
      const s = stage ? stage.waveReaches(box.x + box.width / 2, box.y + box.height / 2) : GROUND_TURNS;
      el.style.setProperty('--at', `${Math.max(0, s - HALF_TURN).toFixed(3)}s`);
    }
    // afterwards the same transitions serve the pointer, which shouldn't have to wait
    clearTimeout(turning.current);
    turning.current = setTimeout(() => bars.forEach(({ el }) => el.style.removeProperty('--at')), 900);
  }, []);

  const step = useCallback(
    (d: 1 | -1) => {
      const cur = locate(pathRef.current);
      if (!cur) return;
      const stop = STOPS[cur.stopIndex + d];
      if (!stop) return;
      go(remembered.current.get(stop.id) ?? stop.entries[0].path);
    },
    [go],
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

  // the stage: created once, kept for the life of the page
  useEffect(() => {
    let alive = true;
    let stage: Stage | null = null;
    const html = document.documentElement;
    const pending = html.dataset.intro === 'pending';
    let failsafe: ReturnType<typeof setInterval> | null = null;
    const reveal = () => {
      if (failsafe) clearInterval(failsafe);
      failsafe = null;
      delete html.dataset.intro;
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
    };
    if (pending) ready.current = false;
    remembered.current.set(locate(pathRef.current)!.stop.id, pathRef.current);
    if (html.dataset.gl !== 'on') {
      fallback();
      return;
    }
    import('@/lib/stage/stage')
      .then(({ Stage }) => {
        if (!alive) return;
        const intro = pending && performance.now() < LATE;
        if (pending && !intro) reveal();
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        try {
          stage = new Stage(canvasRef.current!, {
            reduced,
            intro,
            beats: (window as unknown as { __beats?: number[] }).__beats,
            onReveal: reveal,
            onIntroDone: done,
            onSceneError: (key) => setFailed((f) => new Set(f).add(key)),
          });
        } catch {
          fallback();
          return;
        }
        stageRef.current = stage;
        if (html.dataset.paused !== undefined) stage.setPaused(true);
        const l = locate(pathRef.current)!;
        if (intro) {
          // the stage now runs the opening, so the stylesheet's timed failsafe stands down; this
          // one shows the page if the stage ever stops advancing before the opening ends
          html.dataset.intro = 'playing';
          let last = -1;
          failsafe = setInterval(() => {
            if (!stage || document.hidden) return;
            const t = stage.engine.time;
            if (!stage.introPlaying || t === last) {
              reveal();
              done();
            }
            last = t;
          }, 1500);
        }
        stage.show(shotOf(l.stop, l.entry), 0);
        stage.preload(neighbours(l.stopIndex, remembered.current));
        html.dataset.stage = 'on';
        if (!intro) done();
        (window as unknown as { __stage: unknown }).__stage = stage;
      })
      .catch(fallback);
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
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => stage?.setReduced(mq.matches);
    mq.addEventListener('change', onMotion);
    return () => {
      alive = false;
      if (failsafe) clearInterval(failsafe);
      mq.removeEventListener('change', onMotion);
      clearTimeout(gone);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      stage?.dispose();
      stageRef.current = null;
      delete html.dataset.stage;
    };
  }, []);

  // input: wheel and trackpad, keys, touch swipes, the browser's back and forward
  useEffect(() => {
    const g = gesture.current;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const px = wheelPixels(e, innerHeight);
      const sc = scroller(e.target);
      if (sc && canScroll(sc, Math.sign(px))) {
        // the panel scrolls first; its momentum must not then turn the page
        g.hold(e.timeStamp);
        return;
      }
      e.preventDefault();
      if (!ready.current) {
        g.hold(e.timeStamp);
        return;
      }
      const d = g.push(px, e.timeStamp);
      if (d) step(d as 1 | -1);
    };
    let lastKey = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement;
      if (el.closest?.('input, textarea, select, [contenteditable="true"]')) return;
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
        case 'Home':
        case 'End':
          e.preventDefault();
          if (ready.current) go(e.key === 'Home' ? STOPS[0].entries[0].path : STOPS[STOPS.length - 1].entries[0].path);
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
      step(d as 1 | -1);
    };
    let touch: { x: number; y: number; t: number; sc: HTMLElement | null; top: boolean; bottom: boolean } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        touch = null;
        return;
      }
      const t = e.touches[0];
      const sc = scroller(e.target);
      touch = { x: t.clientX, y: t.clientY, t: e.timeStamp, sc, top: !sc || !canScroll(sc, -1), bottom: !sc || !canScroll(sc, 1) };
    };
    const onTouchEnd = (e: TouchEvent) => {
      const s = touch;
      touch = null;
      if (!s || !ready.current) return;
      const t = e.changedTouches[0];
      const d = swipeDirection(t.clientX - s.x, t.clientY - s.y, e.timeStamp - s.t);
      if (!d) return;
      // inside a panel that scrolls, only a swipe that begins at its end turns the page
      if (s.sc && ((d > 0 && !s.bottom) || (d < 0 && !s.top))) return;
      step(d as 1 | -1);
    };
    const onPop = () => go(location.pathname, 'pop');
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('popstate', onPop);
    };
  }, [go, step]);

  const onLink = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!locate(to)) return;
      e.preventDefault();
      if (!ready.current) return;
      go(to);
    },
    [go],
  );

  return (
    <div className="site" data-stop={loc.stop.id} data-still={failed.has(loc.entry.scene) ? '' : undefined}>
      <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />
      {/* where the stage can't run (no WebGL, no JavaScript) its place holds a still of the scene; the panel describes it */}
      <img
        key={loc.entry.scene}
        className="still"
        data-scene={loc.entry.scene}
        /* the first one stands there from the start; every later one comes with a change of stop */
        data-fresh={announce ? '' : undefined}
        src={`/images/stills/${loc.entry.scene}-1200.webp`}
        srcSet={`/images/stills/${loc.entry.scene}-700.webp 700w, /images/stills/${loc.entry.scene}-1200.webp 1200w`}
        sizes="(max-aspect-ratio: 21/20) 100vw, 67vw"
        alt=""
        loading="lazy"
        decoding="async"
      />
      <TopBar onLink={onLink} />
      <main id="main" className="stage-main">
        <Panels stop={loc.stop} entry={loc.entry} onLink={onLink} onNext={() => step(1)} />
      </main>
      <Timeline current={loc.stopIndex} remembered={remembered.current} onLink={onLink} onStep={step} />
      <PauseSwitch paused={paused} onToggle={togglePause} />
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </div>
  );
}
