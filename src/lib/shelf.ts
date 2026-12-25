import { useSyncExternalStore } from 'react';
import { FEATURED, FIRST } from '@/content/albums';

/**
 * Which of the featured albums is out of the crate. The page's words and the
 * stage share this: either changes it, both follow.
 */
let now = FIRST;
const listeners = new Set<() => void>();

export const shelf = {
  get now() {
    return now;
  },
  /** take this one out (the numbers go round) */
  take(i: number) {
    const n = FEATURED.length;
    const next = ((i % n) + n) % n;
    if (next === now) return;
    now = next;
    listeners.forEach((l) => l());
  },
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const useShelf = () => useSyncExternalStore(subscribe, () => now, () => FIRST);
