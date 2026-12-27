import type { Drive } from '@/lib/stage/drive.ts';
import { viewSize } from '@/lib/view';

/**
 * Keeps the page's own parts in step with the drive, frame by frame and
 * without React: the words of the entry the visitor is at come in line by line
 * and go again, the bars take the colour of the ground under them as the room
 * turns over, and the mark on the timeline travels between the names.
 *
 * It writes to the elements that move and to nothing above them. A property
 * that others inherit would have the browser work out the style of everything
 * below it again in every frame, which on a phone costs more than drawing
 * both scenes.
 */

interface Words {
  el: HTMLElement;
  at: number;
  /** its lines, in what order they come, and whether one rises out of its own edge (a title) */
  lines: { el: HTMLElement; i: number; rises: boolean }[];
  o: number;
  /** which side it comes from: 1 from below (it is further on), -1 from above */
  side: number;
}

interface Tone {
  el: HTMLElement;
  x: number;
  y: number;
  t: number;
}

interface Name {
  el: HTMLElement;
  /** its first and its last entry */
  from: number;
  to: number;
  near: number;
}

/** how far a line still is from its place while it comes in (px) */
const RISE = 16;

const put = (el: HTMLElement, name: string, v: number, digits = 3) => el.style.setProperty(name, v.toFixed(digits));

export class Sync {
  private words: Words[] = [];
  private tones: Tone[] = [];
  /** parts that this window doesn't show */
  private readonly absent = new Set<HTMLElement>();
  private names: Name[] = [];
  /** the line, the mark on it, and where on it each entry is (px from its start) */
  private line: { mark: HTMLElement; done: HTMLElement; ticks: number[]; w: number } | null = null;
  private lineX = -1;
  private dock: HTMLElement | null = null;
  private dockAt = -1;
  private ground = '';
  private settled = false;
  private cuts = 0;

  private readonly finger = matchMedia('(pointer: coarse)');

  constructor(
    private readonly root: HTMLElement,
    private readonly drive: Drive,
  ) {
    this.collect();
    this.measure();
  }

  /** find the parts, after React has changed them; those already known stay where they are */
  collect() {
    const num = (el: HTMLElement, k: string) => Number(el.dataset[k]);
    const old = new Map(this.words.map((w) => [w.el, w]));
    this.words = [...this.root.querySelectorAll<HTMLElement>('.panel')].map((el) => {
      const lines = [...el.querySelectorAll<HTMLElement>('.r')].map((l) => ({ el: l, i: Number(l.style.getPropertyValue('--i')) || 0, rises: l.tagName === 'H1' }));
      const known = old.get(el);
      return known ? Object.assign(known, { lines }) : { el, at: num(el, 'at'), lines, o: -1, side: 0 };
    });
    const known = new Map(this.tones.map((t) => [t.el, t]));
    this.tones = [...this.root.querySelectorAll<HTMLElement>('.tone')].flatMap((el) => known.get(el) ?? (this.absent.has(el) ? [] : this.toned(el)));
    this.settled = false;
  }

  /** where the parts are: when they are new, or the window has another size */
  measure() {
    const seen = new Map(this.tones.map((t) => [t.el, t.t]));
    this.absent.clear();
    this.tones = [...this.root.querySelectorAll<HTMLElement>('.tone')].flatMap((el) => this.toned(el, seen.get(el)));
    const line = this.root.querySelector<HTMLElement>('.tl-line');
    const box = line?.getBoundingClientRect();
    const items = [...this.root.querySelectorAll<HTMLElement>('.tl-item')];
    this.line = null;
    this.names = [];
    if (line && box?.width) {
      const ticks: number[] = [];
      this.names = items.map((el) => {
        const own = [...el.querySelectorAll<HTMLElement>('[data-tick]')].map((t) => {
          const i = Number(t.dataset.tick);
          const b = t.getBoundingClientRect();
          ticks[i] = b.x + b.width / 2 - box.x;
          return i;
        });
        return { el, from: own[0], to: own[own.length - 1], near: -1 };
      });
      this.line = { mark: line.querySelector<HTMLElement>('.tl-mark')!, done: line.querySelector<HTMLElement>('.tl-done')!, ticks, w: box.width };
    }
    const dock = this.root.querySelector<HTMLElement>('.dock-line');
    this.dock = dock?.getClientRects().length ? dock : null;
    this.lineX = this.dockAt = -1;
    this.settled = false;
  }

  /** a part that takes the colour of the ground, if this window shows it */
  private toned(el: HTMLElement, t = -1): Tone[] {
    const b = el.getBoundingClientRect();
    if (b.width || b.height) return [{ el, x: b.x + b.width / 2, y: b.y + b.height / 2, t }];
    this.absent.add(el);
    return [];
  }

  frame() {
    const { drive } = this;
    const still = drive.still;
    if (still && this.settled && drive.cuts === this.cuts) return;
    this.settled = still;
    this.cuts = drive.cuts;
    const { w, h } = viewSize();
    const x = drive.row.x;

    for (const it of this.words) {
      const o = drive.words(it.at);
      if (o <= 0.002) {
        if (it.o !== 0) {
          // to a finger these words are a page: whoever comes back finds its beginning, and goes on from there with one swipe
          if (it.o > 0 && this.finger.matches) for (const el of it.el.querySelectorAll('.scroll[data-overflows]')) el.scrollTop = 0;
          it.el.style.visibility = it.el.style.contentVisibility = 'hidden';
        }
        it.o = 0;
        continue;
      }
      if (it.o <= 0) it.el.style.visibility = it.el.style.contentVisibility = 'visible';
      const side = Math.sign(it.at - x);
      if (o === it.o && side === it.side) continue;
      it.o = o;
      it.side = side;
      // one line after another; at rest they carry no style of their own
      for (const { el, i, rises } of it.lines) {
        const k = Math.min(1, Math.max(0, o * 1.75 - i * 0.068));
        const off = 1 - k;
        el.style.opacity = k >= 1 ? '' : (rises ? Math.min(1, k * 3) : k).toFixed(3);
        el.style.transform = k >= 1 ? '' : rises ? `translate3d(0, ${(side * off * 100).toFixed(1)}%, 0)` : `translate3d(0, ${(side * off * RISE).toFixed(1)}px, 0)`;
        // a title comes up from behind its own lower edge, and leaves over the upper one
        if (rises) el.style.clipPath = k >= 1 ? '' : side > 0 ? `inset(0 -10% ${(off * 100).toFixed(1)}% -10%)` : `inset(${(off * 100).toFixed(1)}% -10% 0 -10%)`;
      }
    }

    const html = document.documentElement;
    const gl = html.dataset.gl === 'on';
    const flat = drive.a + (drive.b - drive.a) * drive.k;
    // the stage draws the ground itself
    const ground = gl ? '' : `color-mix(in srgb, var(--day) ${(flat * 100).toFixed(1)}%, var(--night))`;
    if (ground !== this.ground) html.style.background = this.ground = ground;
    for (const it of this.tones) {
      const t = gl ? drive.toneAt(it.x, it.y, w, h) : flat;
      if (Math.abs(t - it.t) < 0.002) continue;
      it.t = t;
      put(it.el, '--t', t);
    }

    if (this.line) {
      const { ticks, mark, done, w: wide } = this.line;
      const i = Math.max(0, Math.min(ticks.length - 1, Math.floor(x)));
      const at = ticks[i] + (ticks[Math.min(ticks.length - 1, i + 1)] - ticks[i]) * (x - i);
      if (Math.abs(at - this.lineX) > 0.05) {
        this.lineX = at;
        mark.style.transform = `translate3d(${at.toFixed(1)}px, 0, 0)`;
        done.style.transform = `scaleX(${Math.max(0, at / wide).toFixed(4)})`;
        mark.parentElement!.dataset.placed = '';
      }
      for (const n of this.names) {
        const near = Math.round(Math.max(0, 1 - Math.max(n.from - x, x - n.to, 0) * 1.6) * 40) / 40;
        if (near === n.near) continue;
        n.near = near;
        put(n.el, '--near', near);
      }
    }
    if (this.dock) {
      const k = Math.max(0, x) / Math.max(1, drive.row.last);
      if (Math.abs(k - this.dockAt) > 0.0002) put(this.dock, '--k', (this.dockAt = k), 4);
    }
  }
}
