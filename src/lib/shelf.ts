import { useSyncExternalStore } from 'react';
import { ALBUMS, FIRST } from '@/content/albums';

/**
 * Which album was picked, and whether it is out of the crate. The page's words
 * and the stage share this: either changes it, both follow.
 */
export interface Shelf {
  at: number;
  out: boolean;
}

let now: Shelf = { at: FIRST, out: true };
const listeners = new Set<() => void>();

const set = (next: Shelf) => {
  if (next.at === now.at && next.out === now.out) return;
  now = next;
  listeners.forEach((l) => l());
};

export const shelf = {
  get now() {
    return now;
  },
  /** take this one out (the numbers go round) */
  take(i: number) {
    const n = ALBUMS.length;
    set({ at: ((i % n) + n) % n, out: true });
  },
  putBack() {
    set({ at: now.at, out: false });
  },
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const START: Shelf = { at: FIRST, out: true };

export const useShelf = () => useSyncExternalStore(subscribe, () => now, () => START);
