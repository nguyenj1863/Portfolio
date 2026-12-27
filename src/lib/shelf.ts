import { useSyncExternalStore } from 'react';
import { analytics } from '@/lib/analytics/clarity';
import { INTEREST } from '@/lib/analytics/events';
import { FEATURED, FIRST } from '@/content/albums';

/**
 * Off the Clock: which of the three things is on the plate, and which of the
 * featured albums is out of the crate. The page's words and the stage share
 * this: either changes it, both follow.
 */

export type Interest = 'music' | 'food' | 'making';

let state: { album: number; kind: Interest } = { album: FIRST, kind: 'music' };
const BEGINS = state;
const listeners = new Set<() => void>();

function change(next: Partial<typeof state>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const shelf = {
  get now() {
    return state.album;
  },
  get kind() {
    return state.kind;
  },
  /** take this one out (the numbers go round) */
  take(i: number) {
    const n = FEATURED.length;
    const album = ((i % n) + n) % n;
    if (album !== state.album) change({ album });
  },
  /** bring this onto the plate (only a visitor does) */
  show(kind: Interest) {
    if (kind === state.kind) return;
    change({ kind });
    analytics.track(INTEREST[kind]);
  },
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const useShelf = () => useSyncExternalStore(subscribe, () => state, () => BEGINS);
