import { samplePoints, type SampleIn, type SampleOut } from './sample';

/**
 * A few workers that sample stipple points (sample.ts). Jobs go to the least
 * busy worker, so a scene's parts are sampled in parallel. Without workers, or
 * when a worker's script never arrives, its jobs run on the main thread, one
 * per task: slower, but the scene still builds.
 */

interface Hand {
  worker: Worker;
  busy: number;
}

interface Job {
  inp: SampleIn;
  resolve: (o: SampleOut) => void;
  reject: (e: unknown) => void;
}

let hands: Hand[] | null = null;
const jobs = new Map<number, Job & { by: Hand }>();
let seq = 0;

/** do a job on this thread */
function here({ inp, resolve, reject }: Job) {
  setTimeout(() => {
    try {
      resolve(samplePoints(inp));
    } catch (e) {
      reject(e);
    }
  }, 0);
}

/** a worker that failed (its script did not load) never answers: take its jobs back */
function retire(hand: Hand) {
  hand.worker.terminate();
  hands = hands!.filter((h) => h !== hand);
  for (const [id, job] of jobs) {
    if (job.by !== hand) continue;
    jobs.delete(id);
    here(job);
  }
}

/** Starts the workers; called as early as possible, because their script has to arrive too. */
export function start() {
  if (hands) return hands;
  hands = [];
  if (typeof Worker === 'undefined') return hands;
  const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1));
  for (let i = 0; i < n; i++) {
    try {
      const hand: Hand = { worker: new Worker(new URL('./sampler.worker.ts', import.meta.url), { type: 'module' }), busy: 0 };
      hand.worker.onmessage = (e: MessageEvent<{ id: number; out?: SampleOut; error?: string }>) => {
        hand.busy--;
        const job = jobs.get(e.data.id);
        if (!job) return;
        jobs.delete(e.data.id);
        if (e.data.out) job.resolve(e.data.out);
        else job.reject(new Error(e.data.error || 'sampling failed'));
      };
      // the worker reports its own exceptions as messages, so this is always the script itself
      hand.worker.onerror = () => retire(hand);
      hands.push(hand);
    } catch {
      break;
    }
  }
  return hands;
}

export function sampleAsync(inp: SampleIn): Promise<SampleOut> {
  return new Promise((resolve, reject) => {
    const by = start().reduce<Hand | null>((best, h) => (!best || h.busy < best.busy ? h : best), null);
    if (!by) {
      here({ inp, resolve, reject });
      return;
    }
    const id = ++seq;
    by.busy++;
    jobs.set(id, { inp, resolve, reject, by });
    by.worker.postMessage({ id, inp });
  });
}
