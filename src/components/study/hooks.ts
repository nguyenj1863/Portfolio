import { useEffect, useRef, useState } from 'react';

/** true from the moment enough of the element has been scrolled into view (and it stays true) */
export function useSeen<T extends Element>(share = 0.45) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: share });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, share]);
  return [ref, seen] as const;
}

/** true while any of the element is in view: figures only move while they can be seen */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on] as const;
}

/** the element is narrower than this (px); false until it has been measured */
export function useNarrow<T extends Element>(than: number) {
  const ref = useRef<T>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < than));
    ro.observe(el);
    return () => ro.disconnect();
  }, [than]);
  return [ref, narrow] as const;
}

/** 0 to 1, scattered, and always the same for the same n: the server and every browser agree on it */
export function scatter(n: number) {
  let t = Math.imul(n + 0x6d2b79f5, 0x9e3779b1);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** nothing should move by itself: the visitor asked for less motion, or paused the site */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.paused !== undefined;
