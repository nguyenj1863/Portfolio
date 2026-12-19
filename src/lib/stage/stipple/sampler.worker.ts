/// <reference lib="webworker" />
import { samplePoints, type SampleIn } from './sample';

/** Samples stipple points off the main thread; see sample.ts. */
self.onmessage = (e: MessageEvent<{ id: number; inp: SampleIn }>) => {
  const { id, inp } = e.data;
  try {
    const out = samplePoints(inp);
    const transfer: Transferable[] = [out.position.buffer, out.normal.buffer, out.ao.buffer, out.rank.buffer];
    if (out.uv) transfer.push(out.uv.buffer);
    if (out.tone) transfer.push(out.tone.buffer);
    (self as unknown as Worker).postMessage({ id, out }, transfer);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
