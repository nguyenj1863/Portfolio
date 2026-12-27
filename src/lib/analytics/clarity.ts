import { Attention, Friction, type Drag, type Ledger, type Look } from './attention.ts';
import { PLACES, campaignOf, isPlace, linkEvent, often, type EventName, type TagName } from './events.ts';
import { allowed, readSwitch } from './rules.ts';

/**
 * Microsoft Clarity, and the only file that talks to it. Everybody else calls
 * `analytics.track` with a name from events.ts, at the moment something has
 * really been done. Where nothing may be measured (rules.ts) all of this does
 * nothing: no script, no timer, no listener. And whatever goes wrong here is
 * no business of the page.
 *
 * Kept in the browser: John's own switch, where he has used it, and for the
 * visit which events were sent, so that each is sent once.
 */

/** public: it is in every page that Clarity runs on */
const PROJECT = 'zzt1lto7ob';

const MUTED = 'analytics';
const SENT = 'analytics-sent';
/** Clarity ends a visit after so long without anything (ms); so does the list of what was sent */
const VISIT = 30 * 60_000;
/** the same action twice within this is one (ms) */
const TWICE = 1000;
/** how often it is looked at where the visitor is (ms) */
const BEAT = 1000;
/** the page has this long to itself first (ms) */
const PATIENCE = 3000;

type Call = (...args: unknown[]) => void;

/** what it needs of the browser: tests bring their own */
export interface Env {
  now(): number;
  session: Storage | null;
  /** load Clarity, once, and hand over the way to call it */
  load(project: string): Call;
}

export class Analytics {
  private readonly env: Env;
  private call: Call | null = null;
  private on = false;
  /** what is to be said while the page still has better things to do */
  private early: unknown[][] = [];
  private free = false;
  private readonly sent: Set<string>;
  private lastAt = 0;
  private lastPlace: string | null = null;
  private readonly times = new Map<string, number>();
  readonly attention: Attention;
  readonly friction: Friction;

  constructor(env: Env) {
    this.env = env;
    this.sent = new Set();
    const say = (e: EventName) => this.track(e);
    const self = this;
    const ledger: Ledger = {
      has: (key) => self.sent.has(key),
      get last() {
        return self.lastPlace;
      },
      set last(place) {
        self.lastPlace = place;
        self.keep();
      },
    };
    this.attention = new Attention(say, (t, v) => this.tag(t, v), ledger);
    this.friction = new Friction(say);
  }

  /** it may measure here. Clarity itself is loaded when the page is `idle` */
  allow() {
    if (this.on) return;
    this.on = true;
    this.recall();
    if (this.free) this.open();
  }

  /** the page has shown what it wanted to show first */
  idle() {
    if (this.free) return;
    this.free = true;
    if (this.on) this.open();
  }

  track(e: EventName) {
    if (!this.on) return;
    const now = this.env.now();
    if (now - this.lastAt > VISIT) this.forget();
    this.lastAt = now;
    if (often(e)) {
      if (now - (this.times.get(e) ?? -Infinity) < TWICE) return;
      this.times.set(e, now);
    } else {
      if (this.sent.has(e)) return;
      this.sent.add(e);
    }
    this.keep();
    this.send('event', e);
  }

  tag(t: TagName, v: string) {
    if (this.on) this.send('set', t, v);
  }

  private open() {
    if (this.call) return;
    try {
      this.call = this.env.load(PROJECT);
    } catch {
      this.call = () => {};
    }
    for (const args of this.early.splice(0)) this.send(...args);
  }

  private send(...args: unknown[]) {
    if (!this.call) {
      this.early.push(args);
      return;
    }
    try {
      this.call(...args);
    } catch {
      // Clarity's trouble, not the visitor's
    }
  }

  // -- what was sent in this visit, also after a reload --

  private recall() {
    try {
      const { at, sent, last } = JSON.parse(this.env.session?.getItem(SENT) ?? 'null') ?? {};
      if (!Array.isArray(sent) || !(this.env.now() - at < VISIT)) return;
      for (const e of sent) this.sent.add(e);
      this.lastAt = at;
      this.lastPlace = last ?? null;
    } catch {
      // unreadable or refused: this visit begins now
    }
  }

  private keep() {
    try {
      this.env.session?.setItem(SENT, JSON.stringify({ at: this.lastAt, sent: [...this.sent], last: this.lastPlace }));
    } catch {
      // storage refused: it holds until the page goes
    }
  }

  private forget() {
    this.sent.clear();
    this.times.clear();
    this.lastPlace = null;
  }
}

// ---------------------------------------------------------------------------
// in the browser
// ---------------------------------------------------------------------------

const visit = () => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};

/** John's switch; `set` turns it (?analytics=off, ?analytics=on) */
function muted(set: 'off' | 'on' | null) {
  try {
    if (set === 'off') localStorage.setItem(MUTED, 'off');
    else if (set === 'on') localStorage.removeItem(MUTED);
    return localStorage.getItem(MUTED) === 'off';
  } catch {
    // storage refused: it holds until the page goes
    return set === 'off';
  }
}

type ClarityWindow = Window & { clarity?: Call & { q?: unknown[] } };

/** Microsoft's own snippet, but for its last line: a blocker that keeps the script away leaves no queue that only grows */
function load(project: string): Call {
  const w = window as ClarityWindow;
  if (!w.clarity) {
    w.clarity = function () {
      // eslint-disable-next-line prefer-rest-params
      (w.clarity!.q ??= []).push(arguments);
    };
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${project}`;
    script.onerror = () => (w.clarity = () => {});
    document.head.append(script);
  }
  return (...args) => w.clarity!(...args);
}

/** there is one only where something may be measured */
let it: Analytics | null = null;
let page: { moving(): boolean; covered(): boolean } | null = null;
let beat: ReturnType<typeof setInterval> | undefined;

function look(): Look {
  const panel = document.querySelector<HTMLElement>('.study-view:not([inert]) .study-panel');
  const study = panel ? { share: (panel.scrollTop + panel.clientHeight) / panel.scrollHeight, long: panel.scrollHeight / panel.clientHeight } : null;
  return { now: performance.now(), hidden: document.hidden, moving: page!.moving(), covered: page!.covered(), study };
}

/** looks once a second while there is something to learn, and not at all in the background */
function watch() {
  clearInterval(beat);
  beat = undefined;
  if (!it || !page || document.hidden) return;
  beat = setInterval(() => {
    if (it!.attention.look(look())) return;
    clearInterval(beat);
    beat = undefined;
  }, BEAT);
}

const onTouch = () => it!.attention.touched(performance.now());
const onHidden = () => {
  // (as it goes, the time until now counts; as it comes back, the time it was away doesn't)
  if (page) it!.attention.look({ ...look(), hidden: !document.hidden });
  watch();
};
/** a link that was really followed: by a click, a key, a finger or the middle button. Pointing at it is nothing */
const onLink = (e: MouseEvent) => {
  if (e.type === 'auxclick' && e.button !== 1) return;
  const a = (e.target as Element).closest?.('a');
  if (!a) return;
  const what = linkEvent(a.href, !!a.closest('.mail-back'));
  if (!what) return;
  if (what.startsWith('project_')) {
    const at = document.querySelector<HTMLElement>('.site')?.dataset.at;
    if (at && isPlace(at)) it!.tag('project_link', PLACES[at]);
  }
  it!.track(what);
};
const HANDS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'] as const;

function listen(on: boolean) {
  const how = on ? 'addEventListener' : 'removeEventListener';
  for (const h of HANDS) window[how](h, onTouch, { passive: true });
  document[how]('visibilitychange', onHidden);
  document[how]('click', onLink as EventListener);
  document[how]('auxclick', onLink as EventListener);
}

export const analytics = {
  /** once the page runs. `of` says what it is doing; the returned function ends it */
  begin(of: { moving(): boolean; covered(): boolean }) {
    try {
      const { set, clean } = readSwitch(location.href);
      const off = muted(set);
      if (clean !== location.href) history.replaceState(history.state, '', clean);
      const measures = allowed({
        host: location.hostname,
        automated: !!navigator.webdriver,
        muted: off,
        refuses: (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true || navigator.doNotTrack === '1',
      });
      if (!measures) return () => {};
      it ??= new Analytics({ now: () => Date.now(), session: visit(), load });
      it.allow();
      for (const [t, v] of campaignOf(location.search)) it.tag(t, v);
      page = of;
      listen(true);
    } catch {
      it = null;
    }
    return () => {
      clearInterval(beat);
      if (page) listen(false);
      page = null;
    };
  },
  /** the opening is over, or there is none: Clarity may come when the page has a moment */
  ready() {
    if (!it) return;
    const go = () => it?.idle();
    if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: PATIENCE });
    else setTimeout(go, PATIENCE / 2);
  },
  track(e: EventName) {
    it?.track(e);
  },
  /** where the visitor is, or has set out for */
  at(id: string, study: boolean) {
    if (!it || !isPlace(id)) return;
    it.attention.at(id, study, performance.now());
    watch();
  },
  swipe(turned: boolean, dy: number) {
    it?.friction.swipe(turned, dy, performance.now());
  },
  drag(d: Drag) {
    it?.friction.drag(d, performance.now());
  },
};
