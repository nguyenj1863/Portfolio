import { analytics } from './analytics/clarity';
import { openAt } from '@/content/receipt';
import { viewSize } from './view';
import { useSyncExternalStore } from 'react';
import type { SpotId } from '@/content/receipt';

/**
 * The receipt, shared by the stage and the page. The stage holds the paper:
 * it tears it off, brings it to the front and prints what is copied on it. The
 * page lies on top of it with the real links and buttons. Either can open or
 * close it, and the page passes on what the visitor's hand does to the paper.
 */
export interface Held {
  open: boolean;
  /** how many times the address was copied since it was opened */
  copied: number;
}

const START: Held = { open: false, copied: 0 };
let now = START;
const listeners = new Set<() => void>();
const set = (next: Partial<Held>) => {
  now = { ...now, ...next };
  listeners.forEach((l) => l());
};

export const receipt = {
  get now() {
    return now;
  },
  open() {
    if (now.open) return;
    set({ open: true, copied: 0 });
    analytics.track('receipt_opened');
  },
  close() {
    hand.on = false;
    hand.spot = null;
    if (now.open) set({ open: false });
  },
  copied() {
    set({ copied: now.copied + 1 });
    analytics.track('email_copied');
  },
};

/** what the visitor does to the open receipt; written by the page, read by the stage every frame */
export const hand = {
  /** they have hold of it, where (from its middle, -0.5..0.5 of its size, y up) and how far they have pulled (CSS px, y up) */
  on: false,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  /** the pointer over it, in the same measure (null: elsewhere) */
  over: null as { x: number; y: number } | null,
  /** the link or button they are on */
  spot: null as SpotId | null,
  /** how far the page has scrolled in a low window (CSS px) */
  scroll: 0,
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const useReceipt = () => useSyncExternalStore(subscribe, () => now, () => START);

/** where it hangs when it is open, in this window */
export function openHere() {
  const { w, h } = viewSize();
  return openAt(w, h);
}
