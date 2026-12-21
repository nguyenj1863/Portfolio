/**
 * One requestAnimationFrame loop for the whole site. Everything that moves
 * subscribes here and advances with the same dt in the same frame; lower
 * `order` runs first (rendering is 100). A hitch or a tab switch never moves
 * time by more than 50 ms, and the loop stops while the tab is hidden.
 */
export type TickFn = (dt: number, time: number) => void;

interface Sub {
  fn: TickFn;
  order: number;
}

const subs: Sub[] = [];
let raf = 0;
let last = 0;
let time = 0;
let running = false;
let hidden = false;
const MAX_DT = 1 / 20;

function frame(now: number) {
  raf = requestAnimationFrame(frame);
  const dt = last ? Math.min((now - last) / 1000, MAX_DT) : 1 / 60;
  last = now;
  time += dt;
  for (let i = 0; i < subs.length; i++) subs[i].fn(dt, time);
}

function start() {
  if (running || hidden || typeof window === 'undefined') return;
  running = true;
  last = 0;
  raf = requestAnimationFrame(frame);
}

function stop() {
  running = false;
  cancelAnimationFrame(raf);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    if (hidden) stop();
    else if (subs.length) start();
  });
  hidden = document.hidden;
}

export function onTick(fn: TickFn, order = 0) {
  const sub = { fn, order };
  subs.push(sub);
  subs.sort((a, b) => a.order - b.order);
  start();
  return () => {
    const i = subs.indexOf(sub);
    if (i >= 0) subs.splice(i, 1);
    if (!subs.length) stop();
  };
}
