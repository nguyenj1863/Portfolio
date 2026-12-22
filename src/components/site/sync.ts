import { wordsAt, type Drive } from '@/lib/stage/drive.ts';

/**
 * Keeps the page's own parts in step with the drive, frame by frame and
 * without React: the words of the stop the visitor is at slide with its
 * platform, the bars take the colour of the ground under them as the halftone
 * front passes, and the mark on the timeline travels between the names.
 */

interface Words {
  el: HTMLElement;
  stop: number;
  entry: number;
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

const put = (el: HTMLElement, name: string, v: number, digits = 3) => el.style.setProperty(name, v.toFixed(digits));

export class Sync {
  private words: Words[] = [];
  private tones: Tone[] = [];
  private names: Name[] = [];
  private line: HTMLElement | null = null;
  private lineX = -1;
  private tone = -1;
  private settled = false;
  private cuts = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly drive: Drive,
  ) {
    this.collect();
  }

  /** find the parts (after React has changed them) and where they are */
  collect() {
    const num = (el: HTMLElement, k: string) => Number(el.dataset[k]);
    const old = new Map(this.words.map((w) => [w.el, w]));
    this.words = [...this.root.querySelectorAll<HTMLElement>('.panel')].map((el) => old.get(el) ?? { el, stop: num(el, 'stop'), entry: num(el, 'entry'), o: -1, x: NaN, y: NaN });
    this.line = this.root.querySelector<HTMLElement>('.tl-line');
    this.measure();
  }

  measure() {
    const seen = new Map(this.tones.map((t) => [t.el, t.t]));
    this.tones = [...this.root.querySelectorAll<HTMLElement>('.tone')].map((el) => {
      const b = el.getBoundingClientRect();
      return { el, x: b.x + b.width / 2, y: b.y + b.height / 2, t: seen.get(el) ?? -1 };
    });
    const from = this.line?.getBoundingClientRect().x ?? 0;
    this.names = [...this.root.querySelectorAll<HTMLElement>('.tl-item')].map((el) => {
      const b = el.getBoundingClientRect();
      return { el, x: b.x - from, near: -1 };
    });
    this.lineX = -1;
    this.settled = false;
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
        if (it.o !== 0) it.el.style.visibility = 'hidden';
        it.o = 0;
        continue;
      }
      if (it.o <= 0) it.el.style.visibility = 'visible';
      if (o !== it.o) put(it.el, '--o', o);
      // they go with their platform, a little less far
      const px = d * Math.min(w * 0.34, 520);
      const py = e * 90;
      if (px !== it.x) put(it.el, '--x', px, 1);
      if (py !== it.y) put(it.el, '--y', py, 1);
      it.o = o;
      it.x = px;
      it.y = py;
    }

    const gl = document.documentElement.dataset.gl === 'on';
    const flat = drive.a + (drive.b - drive.a) * drive.k;
    if (Math.abs(flat - this.tone) > 0.001) {
      this.tone = flat;
      put(document.documentElement, '--tone', flat);
    }
    for (const it of this.tones) {
      const t = gl ? drive.toneAt(it.x, it.y, w, h) : flat;
      if (Math.abs(t - it.t) < 0.002) continue;
      it.t = t;
      put(it.el, '--t', t);
    }

    if (this.names.length) {
      const i = Math.max(0, Math.min(this.names.length - 1, Math.floor(x)));
      const a = this.names[i].x;
      const b = this.names[Math.min(this.names.length - 1, i + 1)].x;
      const at = a + (b - a) * (x - i);
      if (this.line && Math.abs(at - this.lineX) > 0.05) {
        this.lineX = at;
        put(this.line, '--at', at, 1);
      }
      this.names.forEach((n, k) => {
        const near = Math.max(0, 1 - Math.abs(k - x));
        if (Math.abs(near - n.near) < 0.002) return;
        n.near = near;
        put(n.el, '--near', near);
      });
    }
    const dock = this.root.querySelector<HTMLElement>('.dock-line');
    if (dock) put(dock, '--k', Math.max(0, x) / Math.max(1, drive.picks.length - 1));
  }
}
