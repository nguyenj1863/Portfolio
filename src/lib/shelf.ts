import { useSyncExternalStore } from 'react';
import { FEATURED, FIRST } from '@/content/albums';

/**
 * Off the Clock: which of the three things stands in the middle, and which of
 * the featured albums is out of the rack. The page's words and the stage share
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
  /** bring this to the middle */
  show(kind: Interest) {
    if (kind !== state.kind) change({ kind });
  },
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const useShelf = () => useSyncExternalStore(subscribe, () => state, () => BEGINS);
