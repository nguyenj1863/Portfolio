import { samplePoints, type SampleIn, type SampleOut } from './sample';

/**
 * A few workers that sample stipple points (sample.ts). Jobs go to the least
 * busy worker, so a scene's parts are sampled in parallel. Without workers the
 * job runs on the main thread, after yielding a frame.
 */

interface Job {
  resolve: (o: SampleOut) => void;
  reject: (e: unknown) => void;
}

let workers: Worker[] | null = null;
const busy: number[] = [];
const jobs = new Map<number, Job>();
let seq = 0;

function start() {
  if (workers) return workers;
  workers = [];
  if (typeof Worker === 'undefined') return workers;
  const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1));
  for (let i = 0; i < n; i++) {
    try {
      const w = new Worker(new URL('./sampler.worker.ts', import.meta.url), { type: 'module' });
      const slot = i;
      w.onmessage = (e: MessageEvent<{ id: number; out?: SampleOut; error?: string }>) => {
        busy[slot] = Math.max(0, busy[slot] - 1);
        const job = jobs.get(e.data.id);
        if (!job) return;
        jobs.delete(e.data.id);
        if (e.data.out) job.resolve(e.data.out);
        else job.reject(new Error(e.data.error || 'sampling failed'));
      };
      workers.push(w);
      busy.push(0);
    } catch {
      break;
    }
  }
  return workers;
}

export function sampleAsync(inp: SampleIn): Promise<SampleOut> {
  const ws = start();
  if (!ws.length) return new Promise((r) => setTimeout(() => r(samplePoints(inp)), 0));
  let best = 0;
  for (let i = 1; i < ws.length; i++) if (busy[i] < busy[best]) best = i;
  busy[best]++;
  const id = ++seq;
  return new Promise<SampleOut>((resolve, reject) => {
    jobs.set(id, { resolve, reject });
    ws[best].postMessage({ id, inp });
  });
}

export function disposeSamplers() {
  workers?.forEach((w) => w.terminate());
  workers = null;
  jobs.clear();
}
