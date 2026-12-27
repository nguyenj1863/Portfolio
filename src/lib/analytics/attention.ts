import { PLACES, stays, type EventName, type PlaceId, type TagName } from './events.ts';

/**
 * Where a visitor really looks, and for how long. It is asked about once a
 * second and only adds up; nothing here runs with the frames of the stage.
 * Pure (tested in tests/analytics.test.mjs).
 */

/** ms an entry has to stand still in front of somebody to have been seen, and to have held them */
export const SEEN = 2000;
export const HELD = 15_000;
/** ms without any sign of a hand after which nobody may be there */
const IDLE = 60_000;
/** a case study has been read as far as this, in no less than so long, and is at least so many windows long */
export const READ = { share: 0.9, ms: 20_000, long: 1.5 };
/** no more than this counts for one look, whatever kept the page (ms) */
const LONGEST = 1500;

export interface Look {
  now: number;
  /** the tab is in the background */
  hidden: boolean;
  /** still on the way there */
  moving: boolean;
  /** a menu, the index or the receipt lies over it */
  covered: boolean;
  /** how far the open case study has been scrolled (0..1), and how many windows long it is */
  study?: { share: number; long: number } | null;
}

/** what was sent in this visit */
export interface Ledger {
  has(key: string): boolean;
  /** the entry that was seen last */
  last: string | null;
}

export class Attention {
  private readonly say: (e: EventName) => void;
  private readonly mark: (t: TagName, v: string) => void;
  private readonly ledger: Ledger;
  private place: PlaceId | null = null;
  private study = false;
  private before = 0;
  private dwell = 0;
  private seen = false;
  private inStudy = 0;
  private readonly spent = new Map<PlaceId, number>();
  private touchedAt = 0;
  private acted = false;

  constructor(say: (e: EventName) => void, mark: (t: TagName, v: string) => void, ledger: Ledger) {
    this.say = say;
    this.mark = mark;
    this.ledger = ledger;
  }

  /** the visitor has set out for this entry, or opened or closed its case study */
  at(place: PlaceId, study: boolean, now: number) {
    const opens = study && !(this.study && this.place === place);
    if (place !== this.place) {
      this.dwell = 0;
      this.seen = false;
    }
    if (!this.touchedAt) this.touchedAt = now;
    if (opens) this.inStudy = 0;
    this.place = place;
    this.study = study;
    this.before = now;
    if (opens) this.say(place === 'off-the-clock' ? 'albums_opened' : `case_study_${PLACES[place]}`);
  }

  /** a hand, on anything */
  touched(now: number) {
    this.touchedAt = now;
    this.acted = true;
  }

  /** a look: adds what has passed since the last one. False when there is nothing more to learn here */
  look(l: Look): boolean {
    const { place } = this;
    if (!place) return false;
    const dt = Math.min(LONGEST, Math.max(0, l.now - this.before));
    this.before = l.now;
    if (l.hidden) return true;
    const there = l.now - this.touchedAt < IDLE;
    if (this.study) {
      if (there) {
        this.inStudy += dt;
        this.stay(place, dt);
        const s = l.study;
        if (place !== 'off-the-clock' && s && this.inStudy >= READ.ms && s.long >= READ.long && s.share >= READ.share) this.say(`case_study_read_${PLACES[place]}`);
      }
      return true;
    }
    if (l.moving) {
      this.dwell = 0;
      return true;
    }
    if (l.covered || !there) return true;
    this.dwell += dt;
    if (!this.seen && this.dwell >= SEEN) {
      this.seen = true;
      const slug = PLACES[place];
      const { last } = this.ledger;
      if (!this.ledger.has(`view_${slug}`)) this.say(`view_${slug}`);
      else if (last && last !== place) {
        this.say('section_revisited');
        this.mark('revisited_section', slug);
      }
      this.ledger.last = place;
    }
    this.stay(place, dt);
    return !this.seen || (stays(place) && !this.ledger.has(`engaged_${PLACES[place]}_15s`));
  }

  private stay(place: PlaceId, dt: number) {
    if (!stays(place)) return;
    const all = (this.spent.get(place) ?? 0) + dt;
    this.spent.set(place, all);
    // (a page that was opened and left alone has held nobody: there has to have been a hand)
    if (all >= HELD && this.acted) this.say(`engaged_${PLACES[place]}_15s`);
  }
}

/** so many in a row, within so long (ms), is no longer how the site is meant to feel */
const TROUBLE = { times: 3, within: 10_000 };
/** a movement that small wasn't meant to lead anywhere (px) */
const TINY = 24;
/** something that was taken along by what looks like a swipe: this far (px), this straight, this quick (ms) */
const LIKE_A_SWIPE = { far: 56, straight: 1.4, ms: 350 };

/** a drag that is over: how far (px), how long (ms), and whether by a finger */
export interface Drag {
  dx: number;
  dy: number;
  ms: number;
  touch: boolean;
}

/**
 * Swipes that lead nowhere, again and again. One that springs back is part of
 * how the site moves; only a row of them is worth a word.
 */
export class Friction {
  private readonly say: (e: EventName) => void;
  private failed: number[] = [];
  private caught: number[] = [];

  constructor(say: (e: EventName) => void) {
    this.say = say;
  }

  /** a finger has let go of the page: did that turn it? */
  swipe(turned: boolean, dy: number, now: number) {
    if (turned) this.failed = this.caught = [];
    else if (Math.abs(dy) >= TINY) this.failed = this.count(this.failed, now, 'mobile_navigation_friction');
  }

  /** a finger has let go of a letter or a technology */
  drag({ dx, dy, ms, touch }: Drag, now: number) {
    const ay = Math.abs(dy);
    if (touch && ay >= LIKE_A_SWIPE.far && ay >= LIKE_A_SWIPE.straight * Math.abs(dx) && ms <= LIKE_A_SWIPE.ms) this.caught = this.count(this.caught, now, 'mobile_drag_conflict');
  }

  private count(list: number[], now: number, e: EventName) {
    const all = [...list.filter((t) => now - t < TROUBLE.within), now];
    if (all.length < TROUBLE.times) return all;
    this.say(e);
    return [];
  }
}
