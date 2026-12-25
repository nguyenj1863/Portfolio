import { wordsAt, type Drive } from '@/lib/stage/drive.ts';

/**
 * Keeps the page's own parts in step with the drive, frame by frame and
 * without React: the words of the stop the visitor is at slide with its
 * platform, the bars take the colour of the ground under them as the halftone
 * front passes, and the mark on the timeline travels between the names.
 *
 * It writes to the elements that move and to nothing above them. A property
 * that others inherit would have the browser work out the style of everything
 * below it again in every frame, which on a phone costs more than drawing
 * both scenes.
 */

interface Words {
  el: HTMLElement;
  stop: number;
  entry: number;
  /** its lines, and how far down each one is */
  lines: { el: HTMLElement; i: number }[];
  o: number;
  x: number;
  y: number;
}

interface Tone {
  el: HTMLElement;
  x: number;
  y: number;
  t: number;
}

interface Name {
  el: HTMLElement;
  /** its place on the timeline (px from the line's start) */
  x: number;
  near: number;
}

/** steps between a name's two weights: each one is a font the browser has to make */
const WEIGHTS = 8;

const put = (el: HTMLElement, name: string, v: number, digits = 3) => el.style.setProperty(name, v.toFixed(digits));

export class Sync {
  private words: Words[] = [];
  private tones: Tone[] = [];
  /** parts that this window doesn't show */
  private readonly absent = new Set<HTMLElement>();
  private names: Name[] = [];
  private line: { done: HTMLElement; mark: HTMLElement; w: number } | null = null;
  private lineX = -1;
  private dock: HTMLElement | null = null;
  private dockAt = -1;
  private ground = '';
  private settled = false;
  private cuts = 0;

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
      const lines = (el.classList.contains('picker') ? [el] : [...el.querySelectorAll<HTMLElement>('.r')]).map((l) => ({ el: l, i: Number(l.style.getPropertyValue('--i')) || 0 }));
      const known = old.get(el);
      return known ? Object.assign(known, { lines }) : { el, stop: num(el, 'stop'), entry: num(el, 'entry'), lines, o: -1, x: NaN, y: NaN };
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
    this.line = line && box?.width ? { done: line.querySelector<HTMLElement>('.tl-done')!, mark: line.querySelector<HTMLElement>('.tl-mark')!, w: box.width } : null;
    this.names = this.line ? [...this.root.querySelectorAll<HTMLElement>('.tl-item')].map((el) => ({ el, x: el.getBoundingClientRect().x - box!.x, near: -1 })) : [];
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
    const w = innerWidth;
    const h = innerHeight;
    const x = drive.row.x;

    for (const it of this.words) {
      const d = it.stop - x;
      // a stop's picker (-1) stays while its entries change
      const e = it.entry < 0 ? 0 : it.entry - drive.picks[it.stop].x;
      const o = wordsAt(d) * wordsAt(e);
      if (o <= 0.002) {
        if (it.o !== 0) it.el.style.visibility = it.el.style.contentVisibility = 'hidden';
        it.o = 0;
        continue;
      }
      if (it.o <= 0) it.el.style.visibility = it.el.style.contentVisibility = 'visible';
      // they go with their platform, a little less far
      const px = d * Math.min(w * 0.34, 520);
      const py = e * 90;
      if (o === it.o && px === it.x && py === it.y) continue;
      it.o = o;
      it.x = px;
      it.y = py;
      // the lower lines a little further behind; at rest they carry no style of their own
      for (const { el, i } of it.lines) {
        const k = Math.max(0, o * 1.6 - i * 0.055);
        el.style.opacity = k >= 1 ? '' : k.toFixed(3);
        el.style.transform = px || py ? `translate3d(${(px * (1 + i * 0.09)).toFixed(1)}px, ${(py * (1 + i * 0.06)).toFixed(1)}px, 0)` : '';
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

    if (this.line && this.names.length) {
      const i = Math.max(0, Math.min(this.names.length - 1, Math.floor(x)));
      const a = this.names[i].x;
      const b = this.names[Math.min(this.names.length - 1, i + 1)].x;
      const at = a + (b - a) * (x - i);
      if (Math.abs(at - this.lineX) > 0.05) {
        this.lineX = at;
        this.line.done.style.transform = `scaleX(${((at + 4) / this.line.w).toFixed(5)})`;
        this.line.mark.style.transform = `translate3d(${at.toFixed(1)}px, 0, 0)`;
        this.line.mark.parentElement!.dataset.placed = '';
      }
      this.names.forEach((n, k) => {
        const near = Math.round(Math.max(0, 1 - Math.abs(k - x)) * WEIGHTS) / WEIGHTS;
        if (near === n.near) return;
        n.near = near;
        put(n.el, '--near', near);
      });
    }
    if (this.dock) {
      const k = Math.max(0, x) / Math.max(1, drive.picks.length - 1);
      if (Math.abs(k - this.dockAt) > 0.0002) put(this.dock, '--k', (this.dockAt = k), 4);
    }
  }
}
